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
from typing import Callable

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
_RECHAZO = re.compile(r"(?:returned|failed:)\s*(?P<a>40[13])"
                      r"|\b(?P<b>40[13])\s*(?:Unauthorized|Forbidden)"
                      r"|(?P<c401>authorization failed)|(?P<c403>access denied)", re.I)
_MOTIVO_RECHAZO = {
    401: "el grabador rechazó el usuario o la contraseña",
    403: "el grabador niega el acceso: cuenta bloqueada o sin permiso para ver",
}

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


class SalidaErrores(threading.Thread):
    """Lee los errores de ffmpeg mientras funciona.

    El rechazo de la contraseña se busca en la línea original: al ocultar
    secretos, una contraseña como «401» borraría justo lo que se busca. Se
    anota aparte para que no lo desplacen los mensajes posteriores.

    «al_rechazar» se llama en el acto, sin esperar a que ffmpeg termine: las
    demás cámaras no deben probar la contraseña mientras tanto.
    """

    def __init__(self, tuberia, grabador, al_rechazar: Callable[[str], None]):
        super().__init__(daemon=True)
        self._tuberia = tuberia
        self._grabador = grabador
        self._al_rechazar = al_rechazar
        self._lineas: deque[str] = deque(maxlen=20)
        self.rechazo: int | None = None
        self.start()

    def run(self) -> None:
        with self._tuberia:
            for cruda in self._tuberia:
                linea = cruda.decode("utf-8", "replace").strip()
                # Sin las direcciones: la contraseña que contienen no es un aviso.
                m = _RECHAZO.search(re.sub(r"\w+://\S*", "", linea))
                if m and self.rechazo is None:
                    self.rechazo = int(m["a"] or m["b"] or (401 if m["c401"] else 403))
                    self._al_rechazar(_MOTIVO_RECHAZO[self.rechazo])
                self._lineas.append(ocultar_secretos(linea, self._grabador))

    def lineas(self) -> tuple[str, ...]:
        return tuple(self._lineas)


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
        self._con_turno = False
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
                self._cambiar(CLAVE_RECHAZADA, f"{self._puerta.motivo}; en espera")
                self._parar.wait(_PASO)
        return False

    def _sesion(self) -> None:
        if not self._tomar_turno():
            return
        self._con_turno = True
        try:
            self._cambiar(CONECTANDO, None)
            self._conectar()
        finally:
            self._soltar_turno()

    def _soltar_turno(self) -> None:
        if self._con_turno:
            self._con_turno = False
            self._puerta.turno.release()

    def _conectar(self) -> None:
        orden = crear_orden(self.camara, self._cfg.captura, self._cfg.grabador)
        try:
            proceso = subprocess.Popen(
                orden.argumentos, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                stderr=subprocess.PIPE, env={"PATH": os.environ.get("PATH", os.defpath)})
        except OSError as e:
            raise ErrorFlujo(f"no se puede ejecutar ffmpeg: {e.strerror}") from None
        errores = SalidaErrores(proceso.stderr, self._cfg.grabador, self._puerta.rechazar)
        motivo = None
        try:
            self._recibir(proceso, orden.entrada)
        except ErrorFlujo as e:
            motivo = str(e)
        finally:
            # En cualquier salida se termina de leer antes de ceder el turno:
            # nadie prueba la contraseña si acaba de llegar un rechazo.
            self._terminar(proceso)
            errores.join(timeout=2)
        if errores.rechazo:
            raise ErrorClave(_MOTIVO_RECHAZO[errores.rechazo])
        if not self._parar.is_set():
            raise ErrorFlujo(motivo or self._motivo(errores.lineas()))

    def _recibir(self, proceso: subprocess.Popen, entrada: bytes) -> None:
        try:
            proceso.stdin.write(entrada)
            proceso.stdin.close()
        except BrokenPipeError:
            pass  # ffmpeg ya terminó; el motivo está en su salida de error
        c = self._cfg.captura
        for rgb in self._fotogramas(proceso, time.monotonic()):
            ahora = time.monotonic()
            with self._candado:
                self._total += 1
                self._instante_ultimo = ahora
                self._ultimo = Fotograma(self._total, ahora, time.time(), c.ancho, c.alto, rgb)
                self._recientes.append(ahora)
            if self._con_turno:
                self._soltar_turno()
                self._cambiar(EN_LINEA, None)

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
        proceso.terminate()
        try:
            proceso.wait(timeout=2)
        except subprocess.TimeoutExpired:
            proceso.kill()
            proceso.wait()
        proceso.stdout.close()
