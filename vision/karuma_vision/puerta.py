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
        # Distinto de «turno»: quien rechaza puede tener el turno o no. Dentro
        # no se pide ningún otro candado, así que no puede haber interbloqueo.
        self._escritura = threading.Lock()
        self._espera = espera
        # Otra cuenta u otro grabador no hereda el bloqueo. La contraseña no se
        # guarda aquí en ninguna forma.
        self._cuenta = f"{grabador.usuario}@{grabador.host}:{grabador.puerto}" if grabador else ""
        self._fichero = fichero
        self.motivo = "el grabador rechazó la cuenta"
        # Si no es None, el bloqueo no sobreviviría a un reinicio.
        self.error_guardado: str | None = None
        self._hasta = time.monotonic() + self._pendiente()

    def _pendiente(self) -> float:
        if not self._fichero:
            return 0
        try:
            datos = json.loads(self._fichero.read_text(encoding="utf-8"))
            if datos["cuenta"] != self._cuenta:
                return 0
            falta = float(datos["hasta"]) - time.time()
            self.motivo = str(datos["motivo"])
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

    def rechazar(self, motivo: str) -> None:
        with self._escritura:
            # Nunca acorta un bloqueo que ya estuviera en marcha.
            self._hasta = max(self._hasta, time.monotonic() + self._espera)
            self.motivo = motivo
            if not self._fichero:
                return
            try:
                self._guardar(time.time() + self._hasta - time.monotonic())
                self.error_guardado = None
            except OSError as e:
                self.error_guardado = e.strerror or type(e).__name__
                log.error("no se pudo guardar el bloqueo de la cuenta (%s): "
                          "no reiniciar el servicio", self.error_guardado)

    def _guardar(self, hasta: float) -> None:
        temporal = self._fichero.with_suffix(".tmp")
        try:
            with open(temporal, "w", encoding="utf-8") as f:
                json.dump({"cuenta": self._cuenta, "hasta": hasta, "motivo": self.motivo}, f)
                f.flush()
                os.fsync(f.fileno())
            os.replace(temporal, self._fichero)
        except OSError:
            temporal.unlink(missing_ok=True)
            raise
        # El cambio de nombre solo es duradero cuando se sincroniza la carpeta.
        carpeta = os.open(self._fichero.parent, os.O_RDONLY | os.O_DIRECTORY)
        try:
            os.fsync(carpeta)
        finally:
            os.close(carpeta)
