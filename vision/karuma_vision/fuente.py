"""Construye la orden de ffmpeg para cada tipo de cámara.

Todas las fuentes entregan lo mismo por la salida estándar: fotogramas RGB sin
comprimir, de tamaño fijo. Así el resto del servicio no distingue una cámara
real de una simulada.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from urllib.parse import quote

from .config import Camara, Captura, Grabador


@dataclass(frozen=True)
class Orden:
    argumentos: list[str]
    # Se envía por la entrada estándar. Contiene la contraseña: en la línea de
    # órdenes la vería cualquier usuario del equipo con «ps».
    entrada: bytes = field(default=b"", repr=False)


def _url(camara: Camara, g: Grabador) -> str:
    return (f"rtsp://{quote(g.usuario, safe='')}:{quote(g.clave, safe='')}@{g.host}:{g.puerto}"
            f"/cam/realmonitor?channel={camara.canal}&subtype={camara.subtipo}")


def crear_orden(camara: Camara, captura: Captura, grabador: Grabador | None) -> Orden:
    base = ["ffmpeg", "-hide_banner", "-loglevel", "error", "-nostdin"]
    w, h = captura.ancho, captura.alto
    salida = ["-map", "0:v:0", "-an", "-sn", "-dn",
              "-vf", (f"fps={captura.fps},"
                      f"scale={w}:{h}:force_original_aspect_ratio=decrease,"
                      f"pad={w}:{h}:-1:-1"),
              "-pix_fmt", "rgb24", "-f", "rawvideo", "pipe:1"]

    if camara.tipo == "simulada":
        return Orden([*base, "-re", "-f", "lavfi", "-i", "testsrc2=size=704x576:rate=10", *salida])

    assert grabador is not None
    plazo = int(captura.conexion_segundos * 1_000_000)
    lista = (f"ffconcat version 1.0\nfile '{_url(camara, grabador)}'\n"
             f"option rtsp_transport tcp\noption timeout {plazo}\n")
    return Orden(
        # La hora de llegada evita ráfagas de fotogramas repetidos cuando el
        # grabador corrige su reloj.
        [*base, "-use_wallclock_as_timestamps", "1",
         "-f", "concat", "-safe", "0", "-protocol_whitelist", "pipe,rtsp,rtp,udp,tcp",
         "-i", "pipe:0", *salida],
        lista.encode())


def ocultar_secretos(texto: str, grabador: Grabador | None) -> str:
    """ffmpeg escribe la URL completa, con contraseña, en sus errores."""
    texto = re.sub(r"(\w+://)\S*@", r"\1***@", texto)
    if grabador and grabador.clave:
        for secreto in (quote(grabador.clave, safe=""), grabador.clave):
            texto = texto.replace(secreto, "***")
    return texto
