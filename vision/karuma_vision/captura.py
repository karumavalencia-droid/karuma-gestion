"""Un hilo por cámara: abre el flujo, guarda el último fotograma y reconecta."""

from __future__ import annotations

import logging
import os
import random
import re
import select
import subprocess
import threading
import time
from collections import deque
from dataclasses import dataclass

from .config import Camara, Config
from .fuente import crear_orden, ocultar_secretos
from .puerta import PuertaGrabador

log = logging.getLogger("karuma_vision")

CONECTANDO = "conectando"
EN_LINEA = "en_linea"
REINTENTANDO = "reintentando"
CLAVE_RECHAZADA = "clave_rechazada"
DETENIDA = "detenida"

# Formas en que ffmpeg informa de un 401 o 403 del grabador.
_RECHAZO = re.compile(r"\b40[13]\s*(?:Unauthorized|Forbidden)|(?:returned|failed:)\s*40[13]\b|"
                      r"authorization failed|access denied", re.I)

_PASO = 0.5  # segundos entre latidos mientras se espera


class ErrorFlujo(Exception):
    pass


class ErrorClave(ErrorFlujo):
    pass


@dataclass(frozen=True)
class Fotograma:
    numero: int
    instante: float  # time.monotonic()
    hora: float  # time.time()
    ancho: int
    alto: int
    rgb: bytes


class HiloCamara(threading.Thread):
    def __init__(self, camara: Camara, config: Config, puerta: PuertaGrabador):
        super().__init__(name=f"camara-{camara.id}", daemon=True)
        self.camara = camara
        self._cfg = config
        self._puerta = puerta
        self._parar = threading.Event()
        self._candado = threading.Lock()
        self._estado = CONECTANDO
        self._error: str | None = None
        self._error_registrado: str | None = None
        self._ultimo_corte: str | None = None
        self._ultimo: Fotograma | None = None
        self._instante_ultimo: float | None = None
        self._total = 0
        self._reintentos = 0
        self._recientes: deque[float] = deque(maxlen=30)
        self._latido = time.monotonic()

    # --- lectura desde otros hilos ------------------------------------------

    def ultimo_fotograma(self) -> Fotograma | None:
        """Punto de entrada para el análisis de versiones posteriores.

        Devuelve None si no hay una imagen reciente. Quien la use debe tratar
        ese None como «desconocido», nunca como «mesa vacía».
        """
        with self._candado:
            return self._ultimo if self._vigente() else None

    def _vigente(self) -> bool:
        return (self._estado == EN_LINEA and self._ultimo is not None
                and time.monotonic() - self._ultimo.instante
                <= self._cfg.captura.vigencia_segundos)

    def vivo(self, margen: float = 30) -> bool:
        return self.is_alive() and time.monotonic() - self._latido < margen

    def resumen(self) -> dict:
        with self._candado:
            r, ultimo = self._recientes, self._instante_ultimo
            fps = (len(r) - 1) / (r[-1] - r[0]) if len(r) > 1 and r[-1] > r[0] else None
            return {
                "id": self.camara.id,
                "tipo": self.camara.tipo,
                "estado": self._estado,
                "imagen_vigente": self._vigente(),
                "ultimo_fotograma_hace_s": (
                    round(time.monotonic() - ultimo, 1) if ultimo is not None else None),
                "fps": round(fps, 2) if fps and self._estado == EN_LINEA else None,
                "fotogramas": self._total,
                "reintentos": self._reintentos,
                "error": self._error,
                "ultimo_corte": self._ultimo_corte,
            }

    # --- ciclo de vida ------------------------------------------------------

    def detener(self) -> None:
        self._parar.set()

    def run(self) -> None:
        r = self._cfg.reconexion
        espera = r.inicial_segundos
        while not self._parar.is_set():
            inicio = time.monotonic()
            try:
                self._sesion()
            except ErrorClave as e:
                self._cambiar(CLAVE_RECHAZADA, str(e))
                continue  # la puerta ya impone la espera larga
            except ErrorFlujo as e:
                self._cambiar(REINTENTANDO, str(e))
            except Exception as e:  # un fallo inesperado no debe matar el hilo
                log.exception("%s: error interno", self.camara.id)
                self._cambiar(REINTENTANDO, f"error interno: {type(e).__name__}")
            if self._parar.is_set():
                break
            with self._candado:
                self._reintentos += 1
                llego = self._instante_ultimo
            if llego is not None and llego - inicio >= r.estable_segundos:
                espera = r.inicial_segundos
            # El azar evita que todas las cámaras llamen a la vez.
            self._dormir(espera * random.uniform(0.8, 1.2))
            espera = min(espera * 2, r.maxima_segundos)
        self._cambiar(DETENIDA, None)

    def _dormir(self, segundos: float) -> None:
        fin = time.monotonic() + segundos
        while (falta := fin - time.monotonic()) > 0 and not self._parar.is_set():
            self._latido = time.monotonic()
            self._parar.wait(min(falta, _PASO))

    def _cambiar(self, estado: str, error: str | None) -> None:
        with self._candado:
            anterior, self._estado = self._estado, estado
            if error:
                self._error = self._ultimo_corte = error
            if estado == EN_LINEA:
                self._error = None
            else:
                self._ultimo = None  # sin conexión no se conserva ninguna imagen
                self._recientes.clear()
        # Un grabador apagado toda la noche deja una línea, no una por intento.
        if error and error != self._error_registrado:
            self._error_registrado = error
            log.warning("%s: %s (%s)", self.camara.id, estado, error)
        elif estado in (EN_LINEA, DETENIDA) and estado != anterior:
            self._error_registrado = None
            log.info("%s: %s", self.camara.id, estado)

    # --- una conexión -------------------------------------------------------

    def _tomar_turno(self) -> bool:
        while not self._parar.is_set():
            self._latido = time.monotonic()
            if self._puerta.turno.acquire(timeout=_PASO):
                if not self._puerta.bloqueada():
                    return True
                self._puerta.turno.release()
                self._cambiar(CLAVE_RECHAZADA, "el grabador rechazó la contraseña; en espera")
                self._parar.wait(_PASO)
        return False

    def _sesion(self) -> None:
        if not self._tomar_turno():
            return
        con_turno = True
        proceso = None
        errores: deque[str] = deque(maxlen=20)
        lector = None
        try:
            self._cambiar(CONECTANDO, None)
            orden = crear_orden(self.camara, self._cfg.captura, self._cfg.grabador)
            try:
                proceso = subprocess.Popen(
                    orden.argumentos, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                    stderr=subprocess.PIPE, env={"PATH": os.environ.get("PATH", os.defpath)})
            except OSError as e:
                raise ErrorFlujo(f"no se puede ejecutar ffmpeg: {e.strerror}") from None
            lector = threading.Thread(target=self._leer_errores, args=(proceso.stderr, errores),
                                      daemon=True)
            lector.start()
            try:
                proceso.stdin.write(orden.entrada)
                proceso.stdin.close()
            except BrokenPipeError:
                pass  # ffmpeg ya terminó; el motivo está en su salida de error

            c = self._cfg.captura
            inicio = time.monotonic()
            for rgb in self._fotogramas(proceso, inicio):
                ahora = time.monotonic()
                with self._candado:
                    self._total += 1
                    self._instante_ultimo = ahora
                    self._ultimo = Fotograma(self._total, ahora, time.time(), c.ancho, c.alto, rgb)
                    self._recientes.append(ahora)
                if con_turno:
                    self._puerta.turno.release()
                    con_turno = False
                    self._cambiar(EN_LINEA, None)
            if self._parar.is_set():
                return
            raise ErrorFlujo(None)
        except ErrorFlujo as e:
            # También tras un plazo agotado o un corte a mitad de emisión: el
            # rechazo de la contraseña puede ser el motivo de fondo.
            if proceso is None:
                raise
            self._terminar(proceso)
            lector.join(timeout=2)
            lineas = tuple(errores)  # copia: el lector podría seguir escribiendo
            if any(_RECHAZO.search(l) for l in lineas):
                self._puerta.rechazar()
                raise ErrorClave("el grabador rechazó el usuario o la contraseña") from None
            raise ErrorFlujo(e.args[0] or self._motivo(lineas)) from None
        finally:
            if proceso:
                self._terminar(proceso)
            if lector:
                lector.join(timeout=2)
            if con_turno:
                self._puerta.turno.release()

    def _fotogramas(self, proceso: subprocess.Popen, inicio: float):
        """Entrega fotogramas completos; termina si ffmpeg cierra la salida."""
        c = self._cfg.captura
        tamano = c.ancho * c.alto * 3
        fd = proceso.stdout.fileno()
        buf, lleno = bytearray(tamano), 0
        limite, motivo = inicio + c.conexion_segundos, "sin imagen tras conectar"
        while not self._parar.is_set():
            self._latido = time.monotonic()
            if self._latido > limite:
                raise ErrorFlujo(motivo)
            if not select.select([fd], [], [], _PASO)[0]:
                continue
            leido = os.readv(fd, [memoryview(buf)[lleno:]])
            if leido == 0:
                return
            lleno += leido
            if lleno == tamano:
                yield bytes(buf)
                lleno = 0
                limite, motivo = time.monotonic() + c.congelado_segundos, "flujo congelado"

    def _leer_errores(self, tuberia, errores: deque[str]) -> None:
        with tuberia:
            for linea in tuberia:
                errores.append(ocultar_secretos(linea.decode("utf-8", "replace").strip(),
                                                self._cfg.grabador))

    @staticmethod
    def _motivo(errores: tuple[str, ...]) -> str:
        for linea in errores:
            m = re.search(r"Connection refused|Connection timed out|No route to host|"
                          r"Network is unreachable|Name or service not known|"
                          r"Server returned \d+[^(]*|404 Not Found", linea)
            if m:
                return m.group(0).strip()
        return "flujo cortado"

    @staticmethod
    def _terminar(proceso: subprocess.Popen) -> None:
        if proceso.stdout.closed:
            return  # ya se terminó antes
        proceso.terminate()
        try:
            proceso.wait(timeout=2)
        except subprocess.TimeoutExpired:
            proceso.kill()
            proceso.wait()
        proceso.stdout.close()
