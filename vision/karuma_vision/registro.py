"""Registro sin contraseñas: todo lo que se escribe pasa por el mismo filtro."""

from __future__ import annotations

import logging
import sys
import threading

from .config import Grabador
from .fuente import ocultar_secretos

log = logging.getLogger("karuma_vision")


class FormatoSeguro(logging.Formatter):
    """Oculta la contraseña en el mensaje ya montado, incluida la traza."""

    def __init__(self, grabador: Grabador | None = None):
        super().__init__("%(levelname)s %(message)s")
        self._grabador = grabador

    def format(self, record: logging.LogRecord) -> str:
        return ocultar_secretos(super().format(record), self._grabador)


def configurar(grabador: Grabador | None) -> None:
    salida = logging.StreamHandler(sys.stderr)
    salida.setFormatter(FormatoSeguro(grabador))
    logging.basicConfig(level=logging.INFO, handlers=[salida], force=True)
    # Sin esto, Python escribiría las excepciones no capturadas sin filtrar.
    sys.excepthook = lambda t, e, tb: log.critical("error no controlado", exc_info=(t, e, tb))
    threading.excepthook = lambda a: log.critical(
        "error no controlado en un hilo", exc_info=(a.exc_type, a.exc_value, a.exc_traceback))
