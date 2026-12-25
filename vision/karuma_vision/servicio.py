"""Une las cámaras, el estado por HTTP y el aviso a systemd."""

from __future__ import annotations

import logging
import os
import signal
import socket
import threading
import time

from . import __version__
from .captura import EN_LINEA, HiloCamara, PuertaGrabador
from .config import Config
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
    def __init__(self, config: Config):
        self.config = config
        del_grabador = PuertaGrabador()
        self.camaras = [
            HiloCamara(c, config, del_grabador if c.tipo == "rtsp" else PuertaGrabador())
            for c in config.camaras]
        self._inicio = time.monotonic()
        self._parar = threading.Event()
        self.http = ServidorSalud(config.servicio.puerto, self.estado)

    def estado(self) -> dict:
        camaras = [c.resumen() for c in self.camaras]
        en_linea = sum(c["estado"] == EN_LINEA for c in camaras)
        return {
            "version": __version__,
            "activo_desde_hace_s": round(time.monotonic() - self._inicio),
            "sano": all(c.vivo() for c in self.camaras),
            "listo": en_linea == len(camaras),
            "en_linea": en_linea,
            "camaras": camaras,
        }

    def iniciar(self) -> None:
        for c in self.camaras:
            c.start()
        threading.Thread(target=self.http.serve_forever, name="http", daemon=True).start()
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
            e = self.estado()
            # Sin este aviso systemd reinicia el servicio. Una cámara caída no
            # cuenta: reiniciar no la arregla.
            aviso = f"STATUS={e['en_linea']}/{len(e['camaras'])} cámaras en línea"
            avisar_systemd(aviso + ("\nWATCHDOG=1" if e["sano"] else ""))
            if time.monotonic() >= proximo:
                proximo += cada
                log.info("resumen: %s", "; ".join(
                    f"{c['id']} {c['estado']} fotogramas={c['fotogramas']} "
                    f"reintentos={c['reintentos']}" for c in e["camaras"]))
        avisar_systemd("STOPPING=1")
        log.info("deteniendo")
        self.detener()
