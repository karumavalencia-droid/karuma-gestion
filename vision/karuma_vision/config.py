"""Lectura y validación de la configuración (TOML).

La contraseña del grabador nunca va en este fichero: systemd la entrega aparte
mediante LoadCredential (ver deploy/karuma-vision.service).
"""

from __future__ import annotations

import os
import re
import tomllib
from dataclasses import dataclass, field, fields
from pathlib import Path


class ErrorConfig(Exception):
    pass


@dataclass(frozen=True)
class Servicio:
    puerto: int = 8787
    resumen_minutos: float = 15


@dataclass(frozen=True)
class Captura:
    ancho: int = 640
    alto: int = 360
    fps: float = 1.0
    # Tiempo máximo desde que se abre la conexión hasta el primer fotograma.
    conexion_segundos: float = 30
    # Sin fotogramas durante este tiempo, el flujo se da por congelado.
    congelado_segundos: float = 15


@dataclass(frozen=True)
class Reconexion:
    inicial_segundos: float = 1
    maxima_segundos: float = 60
    # Un flujo que aguanta este tiempo se considera sano y reinicia la espera.
    estable_segundos: float = 60
    # Los Dahua bloquean la cuenta tras varias contraseñas erróneas.
    clave_rechazada_segundos: float = 1800


@dataclass(frozen=True)
class Grabador:
    host: str
    usuario: str
    puerto: int = 554
    clave: str = field(default="", repr=False)


@dataclass(frozen=True)
class Camara:
    id: str
    tipo: str  # "simulada" | "rtsp"
    canal: int = 1
    subtipo: int = 1  # 0 = flujo principal, 1 = secundario (menos carga)


@dataclass(frozen=True)
class Config:
    camaras: tuple[Camara, ...]
    servicio: Servicio = Servicio()
    captura: Captura = Captura()
    reconexion: Reconexion = Reconexion()
    grabador: Grabador | None = None


_TIPOS = {"int": (int,), "float": (int, float), "str": (str,)}


def _construir(clase, datos, seccion: str):
    if not isinstance(datos, dict):
        raise ErrorConfig(f"[{seccion}] debe ser una sección")
    permitidos = {f.name: f for f in fields(clase) if f.name != "clave"}
    for nombre, valor in datos.items():
        if nombre not in permitidos:
            pista = " (la contraseña no va en este fichero)" if nombre in ("clave", "password") else ""
            raise ErrorConfig(f"[{seccion}] opción desconocida: {nombre}{pista}")
        esperado = permitidos[nombre].type
        if isinstance(valor, bool) or not isinstance(valor, _TIPOS[esperado]):
            raise ErrorConfig(f"[{seccion}] {nombre} debe ser {esperado}")
    try:
        return clase(**datos)
    except TypeError as e:
        raise ErrorConfig(f"[{seccion}] falta una opción obligatoria: {e}") from None


def _exigir(condicion: bool, mensaje: str) -> None:
    if not condicion:
        raise ErrorConfig(mensaje)


def leer_clave() -> str:
    carpeta = os.environ.get("CREDENTIALS_DIRECTORY")
    if not carpeta:
        return ""
    fichero = Path(carpeta) / "rtsp_password"
    try:
        return fichero.read_text(encoding="utf-8").rstrip("\r\n")
    except FileNotFoundError:
        return ""
    except (OSError, UnicodeDecodeError) as e:
        raise ErrorConfig(f"no se puede leer la contraseña del grabador: {type(e).__name__}") from None


def interpretar(datos: dict, clave: str = "") -> Config:
    sobrantes = set(datos) - {"servicio", "captura", "reconexion", "grabador", "camara"}
    _exigir(not sobrantes, f"secciones desconocidas: {', '.join(sorted(sobrantes))}")

    servicio = _construir(Servicio, datos.get("servicio", {}), "servicio")
    captura = _construir(Captura, datos.get("captura", {}), "captura")
    reconexion = _construir(Reconexion, datos.get("reconexion", {}), "reconexion")
    lista = datos.get("camara", [])
    _exigir(isinstance(lista, list) and lista, "hace falta al menos una [[camara]]")
    camaras = tuple(_construir(Camara, c, "camara") for c in lista)

    _exigir(1024 <= servicio.puerto <= 65535, "[servicio] puerto fuera de rango (1024-65535)")
    _exigir(servicio.resumen_minutos > 0, "[servicio] resumen_minutos debe ser mayor que 0")
    _exigir(64 <= captura.ancho <= 1920 and 64 <= captura.alto <= 1080,
            "[captura] tamaño fuera de rango (64x64 a 1920x1080)")
    _exigir(0.1 <= captura.fps <= 10, "[captura] fps fuera de rango (0.1-10)")
    _exigir(captura.conexion_segundos > 0, "[captura] conexion_segundos debe ser mayor que 0")
    _exigir(captura.congelado_segundos >= 2 / captura.fps,
            "[captura] congelado_segundos debe cubrir al menos dos fotogramas")
    _exigir(0 < reconexion.inicial_segundos <= reconexion.maxima_segundos,
            "[reconexion] inicial_segundos debe ser mayor que 0 y no superar maxima_segundos")
    _exigir(reconexion.estable_segundos >= 0 and reconexion.clave_rechazada_segundos > 0,
            "[reconexion] tiempos no válidos")

    ids = [c.id for c in camaras]
    _exigir(len(ids) == len(set(ids)), "hay identificadores de cámara repetidos")
    for c in camaras:
        _exigir(re.fullmatch(r"[a-z0-9][a-z0-9-]{0,31}", c.id) is not None,
                f"identificador de cámara no válido: {c.id!r} (minúsculas, números y guiones)")
        _exigir(c.tipo in ("simulada", "rtsp"), f"{c.id}: tipo debe ser 'simulada' o 'rtsp'")
        _exigir(1 <= c.canal <= 256, f"{c.id}: canal fuera de rango")
        _exigir(0 <= c.subtipo <= 2, f"{c.id}: subtipo fuera de rango")

    grabador = None
    if any(c.tipo == "rtsp" for c in camaras):
        _exigir("grabador" in datos, "las cámaras rtsp necesitan la sección [grabador]")
        g = _construir(Grabador, datos["grabador"], "grabador")
        _exigir(re.fullmatch(r"[A-Za-z0-9.-]+", g.host) is not None,
                "[grabador] host debe ser solo una IP o un nombre, sin rtsp:// ni usuario")
        _exigir(1 <= g.puerto <= 65535, "[grabador] puerto fuera de rango")
        _exigir(bool(g.usuario), "[grabador] falta el usuario")
        _exigir(bool(clave), "falta la contraseña del grabador (sudo ./install.sh --password)")
        grabador = Grabador(g.host, g.usuario, g.puerto, clave)
    return Config(camaras, servicio, captura, reconexion, grabador)


def cargar(ruta: str | Path) -> Config:
    try:
        with open(ruta, "rb") as f:
            datos = tomllib.load(f)
    except OSError as e:
        raise ErrorConfig(f"no se puede abrir {ruta}: {e.strerror}") from None
    except (tomllib.TOMLDecodeError, UnicodeDecodeError) as e:
        raise ErrorConfig(f"{ruta} no es TOML válido: {e}") from None
    return interpretar(datos, leer_clave())
