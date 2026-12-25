"""Protege la cuenta del grabador frente a contraseñas erróneas repetidas."""

from __future__ import annotations

import json
import logging
import os
import threading
import time
from pathlib import Path

from .config import Grabador

log = logging.getLogger("karuma_vision")


class PuertaGrabador:
    """Compartida por todas las cámaras del mismo grabador.

    Solo una cámara a la vez intenta entrar. Si la contraseña falla, ninguna
    otra la prueba hasta que pase la espera: un único fallo en vez de uno por
    cámara. El bloqueo se guarda en disco para que reiniciar el servicio o el
    equipo no lo salte. «install.sh --password» borra ese fichero.
    """

    def __init__(self, espera: float, grabador: Grabador | None = None,
                 fichero: Path | None = None):
        self.turno = threading.Lock()
        self._espera = espera
        # Otra cuenta u otro grabador no hereda el bloqueo. La contraseña no se
        # guarda aquí en ninguna forma.
        self._cuenta = f"{grabador.usuario}@{grabador.host}:{grabador.puerto}" if grabador else ""
        self._fichero = fichero
        self._hasta = time.monotonic() + self._pendiente()

    def _pendiente(self) -> float:
        if not self._fichero:
            return 0
        try:
            datos = json.loads(self._fichero.read_text(encoding="utf-8"))
            if datos["cuenta"] != self._cuenta:
                return 0
            falta = float(datos["hasta"]) - time.time()
        except FileNotFoundError:
            return 0
        except (OSError, ValueError, KeyError, TypeError):
            # Ante la duda se protege la cuenta.
            log.warning("bloqueo guardado ilegible; se espera el plazo completo")
            return self._espera
        # El tope evita una espera enorme si el reloj del equipo ha cambiado.
        return min(max(falta, 0), self._espera)

    def bloqueada(self) -> bool:
        return time.monotonic() < self._hasta

    def rechazar(self) -> None:
        self._hasta = time.monotonic() + self._espera
        if not self._fichero:
            return
        temporal = self._fichero.with_suffix(".tmp")
        try:
            with open(temporal, "w", encoding="utf-8") as f:
                json.dump({"cuenta": self._cuenta, "hasta": time.time() + self._espera}, f)
                f.flush()
                os.fsync(f.fileno())
            os.replace(temporal, self._fichero)
        except OSError as e:
            log.error("no se pudo guardar el bloqueo de la cuenta: %s", e.strerror)
