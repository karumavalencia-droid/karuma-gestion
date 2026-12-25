"""Une las cámaras, el estado por HTTP y el aviso a systemd."""

from __future__ import annotations

import logging
import os
import signal
import socket
import threading
import time
from pathlib import Path

from . import __version__
from .captura import EN_LINEA, HiloCamara
from .config import Config
from .puerta import PuertaGrabador
from .salud import ServidorSalud

log = logging.getLogger("karuma_vision")


def avisar_systemd(mensaje: str) -> None:
    destino = os.environ.get("NOTIFY_SOCKET")
    if not destino:
        return
    if destino.startswith("@"):
        destino = "\0" + destino[1:]
    with socket.socket(socket.AF_UNIX, socket.SOCK_DGRAM) as s:
        try:
            s.sendto(mensaje.encode(), destino)
        except OSError as e:
            log.warning("no se pudo avisar a systemd: %s", e.strerror)


class ServicioVision:
    def __init__(self, config: Config, carpeta_estado: Path | None = None):
        self.config = config
        espera = config.reconexion.clave_rechazada_segundos
        self._puerta = del_grabador = PuertaGrabador(
            espera, config.grabador, carpeta_estado and carpeta_estado / "bloqueo.json")
        self.camaras = [
            HiloCamara(c, config, del_grabador if c.tipo == "rtsp" else PuertaGrabador(espera))
            for c in config.camaras]
        self._inicio = time.monotonic()
        self._parar = threading.Event()
        self.http = ServidorSalud(config.servicio.puerto, self.estado)

    def estado(self) -> dict:
        camaras = [c.resumen() for c in self.camaras]
        en_linea = sum(c["estado"] == EN_LINEA for c in camaras)
        vigentes = sum(c["imagen_vigente"] for c in camaras)
        sano = all(c.vivo() for c in self.camaras)
        return {
            "version": __version__,
            "activo_desde_hace_s": round(time.monotonic() - self._inicio),
            "sano": sano,
            "listo": sano and vigentes == len(camaras),
            "en_linea": en_linea,
            "imagen_vigente": vigentes,
            "error_bloqueo": self._puerta.error_guardado,
            "camaras": camaras,
        }

    def aviso(self) -> str:
        """Mensaje periódico para systemd.

        Sin WATCHDOG=1 systemd reinicia el servicio. Una cámara caída no lo
        impide: reiniciar no la arregla.
        """
        e = self.estado()
        texto = f"STATUS={e['en_linea']}/{len(e['camaras'])} cámaras en línea"
        return texto + ("\nWATCHDOG=1" if e["sano"] and self.http.responde() else "")

    def iniciar(self) -> None:
        for c in self.camaras:
            c.start()
        self.http.iniciar()
        log.info("KARUMA Vision %s: %d cámara(s), estado en http://127.0.0.1:%d/status",
                 __version__, len(self.camaras), self.http.server_port)

    def detener(self) -> None:
        for c in self.camaras:
            c.detener()
        for c in self.camaras:
            c.join(timeout=8)
        self.http.shutdown()
        self.http.server_close()

    def ejecutar(self) -> None:
        for s in (signal.SIGTERM, signal.SIGINT):
            signal.signal(s, lambda *_: self._parar.set())
        self.iniciar()
        avisar_systemd("READY=1")
        cada = self.config.servicio.resumen_minutos * 60
        proximo = time.monotonic() + cada
        while not self._parar.wait(5):
            avisar_systemd(self.aviso())
            if time.monotonic() >= proximo:
                proximo += cada
                log.info("resumen: %s", "; ".join(
                    f"{c['id']} {c['estado']} fotogramas={c['fotogramas']} "
                    f"reintentos={c['reintentos']}" for c in self.estado()["camaras"]))
        avisar_systemd("STOPPING=1")
        log.info("deteniendo")
        self.detener()
