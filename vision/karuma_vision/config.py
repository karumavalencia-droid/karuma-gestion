"""Lectura y validación de la configuración (TOML).

La contraseña del grabador nunca va en este fichero: systemd la entrega aparte
mediante LoadCredential (ver deploy/karuma-vision.service).
"""

from __future__ import annotations

import ipaddress
import math
import os
import re
import tomllib
from dataclasses import dataclass, field, fields
from pathlib import Path


class ErrorConfig(Exception):
    pass


MAX_CAMARAS = 8
_REDES_LOCALES = [ipaddress.ip_network(r) for r in
                  ("127.0.0.0/8", "10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16")]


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
    # Una imagen más vieja que esto no se entrega: la situación es «desconocida».
    vigencia_segundos: float = 5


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
        if isinstance(valor, float) and not math.isfinite(valor):
            raise ErrorConfig(f"[{seccion}] {nombre} debe ser un número finito")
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
    _exigir(1 <= servicio.resumen_minutos <= 1440,
            "[servicio] resumen_minutos fuera de rango (1-1440)")
    _exigir(64 <= captura.ancho <= 1920 and 64 <= captura.alto <= 1080,
            "[captura] tamaño fuera de rango (64x64 a 1920x1080)")
    _exigir(0.1 <= captura.fps <= 10, "[captura] fps fuera de rango (0.1-10)")
    _exigir(0 < captura.conexion_segundos <= 120,
            "[captura] conexion_segundos fuera de rango (hasta 120)")
    _exigir(2 / captura.fps <= captura.vigencia_segundos <= captura.congelado_segundos <= 300,
            "[captura] debe cumplirse: dos fotogramas <= vigencia_segundos <= "
            "congelado_segundos <= 300")
    _exigir(0 < reconexion.inicial_segundos <= reconexion.maxima_segundos <= 3600,
            "[reconexion] debe cumplirse: 0 < inicial_segundos <= maxima_segundos <= 3600")
    _exigir(0 <= reconexion.estable_segundos <= 3600
            and 0 < reconexion.clave_rechazada_segundos <= 86400,
            "[reconexion] tiempos no válidos")

    _exigir(len(camaras) <= MAX_CAMARAS, f"demasiadas cámaras (máximo {MAX_CAMARAS})")
    ids = [c.id for c in camaras]
    _exigir(len(ids) == len(set(ids)), "hay identificadores de cámara repetidos")
    canales = [c.canal for c in camaras if c.tipo == "rtsp"]
    _exigir(len(canales) == len(set(canales)), "hay canales del grabador repetidos")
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
        # Una IP fija y privada: con ella se construye el filtro de red.
        try:
            ip = ipaddress.IPv4Address(g.host)
        except ValueError:
            ip = None
        _exigir(ip is not None and any(ip in red for red in _REDES_LOCALES),
                "[grabador] host debe ser la IP local del grabador, por ejemplo 192.168.1.108")
        _exigir(1 <= g.puerto <= 65535, "[grabador] puerto fuera de rango")
        _exigir(bool(g.usuario), "[grabador] falta el usuario")
        _exigir(bool(clave), "falta la contraseña del grabador (sudo ./install.sh --password)")
        grabador = Grabador(g.host, g.usuario, g.puerto, clave)
    return Config(camaras, servicio, captura, reconexion, grabador)


def cargar(ruta: str | Path) -> Config:
    return interpretar(_leer(ruta), leer_clave())


def cargar_puerto(ruta: str | Path) -> int:
    """Solo el puerto: «status» no necesita la contraseña ni permisos de root."""
    return _construir(Servicio, _leer(ruta).get("servicio", {}), "servicio").puerto


def _leer(ruta: str | Path) -> dict:
    try:
        with open(ruta, "rb") as f:
            return tomllib.load(f)
    except OSError as e:
        raise ErrorConfig(f"no se puede abrir {ruta}: {e.strerror}") from None
    except (tomllib.TOMLDecodeError, UnicodeDecodeError) as e:
        raise ErrorConfig(f"{ruta} no es TOML válido: {e}") from None
