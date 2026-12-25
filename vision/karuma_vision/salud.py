"""Estado del servicio por HTTP, accesible solo desde el propio equipo.

/healthz  el servicio funciona (aunque haya cámaras caídas)
/readyz   además, todas las cámaras tienen una imagen reciente
/status   detalle por cámara, en JSON

No hay ninguna ruta que devuelva imágenes.
"""

from __future__ import annotations

import json
import logging
import threading
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Callable


log = logging.getLogger("karuma_vision")


class ServidorSalud(ThreadingHTTPServer):
    daemon_threads = True

    def __init__(self, puerto: int, estado: Callable[[], dict]):
        self.estado = estado
        super().__init__(("127.0.0.1", puerto), _Peticion)
        self._hilo = threading.Thread(target=self.serve_forever, name="http", daemon=True)

    def iniciar(self) -> None:
        self._hilo.start()

    def responde(self) -> bool:
        """Se hace una petición real a sí mismo: un hilo vivo puede no atender."""
        abrir = urllib.request.build_opener(urllib.request.ProxyHandler({})).open
        try:
            with abrir(f"http://127.0.0.1:{self.server_port}/healthz", timeout=3):
                return True
        except urllib.error.HTTPError as e:
            e.close()
            return True  # un 503 también es una respuesta
        except OSError:
            return False

    def handle_error(self, request, client_address) -> None:
        log.warning("petición HTTP interrumpida", exc_info=True)


class _Peticion(BaseHTTPRequestHandler):
    server: ServidorSalud
    timeout = 10

    def do_GET(self) -> None:
        estado = self.server.estado()
        if self.path == "/healthz":
            self._responder(200 if estado["sano"] else 503, {"sano": estado["sano"]})
        elif self.path == "/readyz":
            self._responder(200 if estado["listo"] else 503,
                            {"listo": estado["listo"], "en_linea": estado["en_linea"],
                             "imagen_vigente": estado["imagen_vigente"],
                             "camaras": len(estado["camaras"])})
        elif self.path == "/status":
            self._responder(200, estado)
        else:
            self._responder(404, {"error": "no existe"})

    def _responder(self, codigo: int, cuerpo: dict) -> None:
        datos = json.dumps(cuerpo, ensure_ascii=False).encode()
        self.send_response(codigo)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(datos)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(datos)

    def log_message(self, *args) -> None:
        pass  # las consultas periódicas llenarían el registro
