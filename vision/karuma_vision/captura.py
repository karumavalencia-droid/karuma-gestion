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

log = logging.getLogger("karuma_vision")

CONECTANDO = "conectando"
EN_LINEA = "en_linea"
REINTENTANDO = "reintentando"
CLAVE_RECHAZADA = "clave_rechazada"
DETENIDA = "detenida"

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


class PuertaGrabador:
    """Compartida por todas las cámaras del mismo grabador.

    Solo una cámara a la vez intenta entrar. Si la contraseña falla, ninguna
    otra la prueba hasta que pase la espera: un único fallo en vez de uno por
    cámara, para no bloquear la cuenta del grabador.
    """

    def __init__(self) -> None:
        self.turno = threading.Lock()
        self.bloqueada_hasta = 0.0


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
        self._ultimo: Fotograma | None = None
        self._total = 0
        self._reintentos = 0
        self._recientes: deque[float] = deque(maxlen=30)
        self._latido = time.monotonic()

    # --- lectura desde otros hilos ------------------------------------------

    def ultimo_fotograma(self) -> Fotograma | None:
        """Punto de entrada para el análisis de versiones posteriores.

        Devuelve None si no hay imagen actual: nunca una imagen vieja.
        """
        with self._candado:
            return self._ultimo if self._estado == EN_LINEA else None

    def vivo(self, margen: float = 30) -> bool:
        return self.is_alive() and time.monotonic() - self._latido < margen

    def resumen(self) -> dict:
        with self._candado:
            f, r = self._ultimo, self._recientes
            fps = (len(r) - 1) / (r[-1] - r[0]) if len(r) > 1 and r[-1] > r[0] else None
            return {
                "id": self.camara.id,
                "tipo": self.camara.tipo,
                "estado": self._estado,
                "ultimo_fotograma_hace_s": round(time.monotonic() - f.instante, 1) if f else None,
                "fps": round(fps, 2) if fps and self._estado == EN_LINEA else None,
                "fotogramas": self._total,
                "reintentos": self._reintentos,
                "ultimo_error": self._error,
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
                llego = self._ultimo.instante if self._ultimo else 0.0
            if llego > inicio and llego - inicio >= r.estable_segundos:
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
                self._error = error
            if estado != EN_LINEA:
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
                if time.monotonic() >= self._puerta.bloqueada_hasta:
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
                    self._ultimo = Fotograma(self._total, ahora, time.time(), c.ancho, c.alto, rgb)
                    self._recientes.append(ahora)
                if con_turno:
                    self._puerta.turno.release()
                    con_turno = False
                    self._cambiar(EN_LINEA, None)
            if self._parar.is_set():
                return
            lector.join(timeout=2)
            texto = "\n".join(errores)
            if con_turno and re.search(r"\b40[13]\s*(Unauthorized|Forbidden)", texto, re.I):
                self._puerta.bloqueada_hasta = (
                    time.monotonic() + self._cfg.reconexion.clave_rechazada_segundos)
                raise ErrorClave("el grabador rechazó el usuario o la contraseña")
            raise ErrorFlujo(self._motivo(errores))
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
    def _motivo(errores: deque[str]) -> str:
        for linea in errores:
            m = re.search(r"Connection refused|Connection timed out|No route to host|"
                          r"Network is unreachable|Name or service not known|"
                          r"Server returned \d+[^(]*|404 Not Found", linea)
            if m:
                return m.group(0).strip()
        return "flujo cortado"

    @staticmethod
    def _terminar(proceso: subprocess.Popen) -> None:
        proceso.terminate()
        try:
            proceso.wait(timeout=2)
        except subprocess.TimeoutExpired:
            proceso.kill()
            proceso.wait()
        proceso.stdout.close()
