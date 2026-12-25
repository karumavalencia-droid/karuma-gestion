"""karuma-vision run | check | status | imagenes | red"""

from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.error
import urllib.request
from pathlib import Path

from . import __version__
from .config import ErrorConfig, cargar, cargar_puerto
from .registro import configurar
from .servicio import ServicioVision

# La última configuración aplicada con éxito; la escribe install.sh.
CONFIG = "/etc/karuma-vision/config.aplicada.toml"
SALIDA_CONFIG = 78  # EX_CONFIG: systemd no reintenta con este código
# Códigos de «status». El 1 no se usa: es el de cualquier fallo de Python.
NO_RESPONDE, SIN_CAMARAS, SERVICIO_MAL = 2, 3, 4


def _estado(puerto: int, solo_imagenes: bool = False) -> int:
    # Sin proxy: la dirección es siempre este mismo equipo.
    abrir = urllib.request.build_opener(urllib.request.ProxyHandler({})).open
    try:
        with abrir(f"http://127.0.0.1:{puerto}/status", timeout=5) as r:
            e = json.load(r)
    except (urllib.error.URLError, OSError, ValueError):
        print("El servicio no responde.", file=sys.stderr)
        return NO_RESPONDE
    codigo = SERVICIO_MAL if not e["sano"] else 0 if e["listo"] else SIN_CAMARAS
    if solo_imagenes:
        print("\n".join(c["id"] for c in e["camaras"] if c["imagen_vigente"]))
        return codigo
    print(f"KARUMA Vision {e['version']}: {e['en_linea']}/{len(e['camaras'])} cámaras en línea")
    for c in e["camaras"]:
        hace = c["ultimo_fotograma_hace_s"]
        print(f"  {c['id']:<12} {c['tipo']:<9} {c['estado']:<16} "
              f"última imagen: {'nunca' if hace is None else f'hace {hace} s'}  "
              f"reintentos: {c['reintentos']}"
              + (f"  error: {c['error']}" if c["error"] else ""))
    if e["error_bloqueo"]:
        print(f"ATENCIÓN: no se pudo guardar el bloqueo de la cuenta ({e['error_bloqueo']}). "
              "No reiniciar: volvería a probar la contraseña.")
    return codigo


def main() -> int:
    p = argparse.ArgumentParser(prog="karuma-vision")
    p.add_argument("--version", action="version", version=__version__)
    p.add_argument("orden", choices=["run", "check", "status", "imagenes", "red"],
                   help="«imagenes»: cámaras con imagen reciente, con el código de «status»; "
                        "«red»: IP que necesita la configuración")
    p.add_argument("--config", default=CONFIG)
    p.add_argument("--port", type=int, help="puerto de «status» (por defecto, el configurado)")
    a = p.parse_args()
    try:
        if a.orden in ("status", "imagenes"):
            return _estado(a.port or cargar_puerto(a.config), a.orden == "imagenes")
        config = cargar(a.config)
    except ErrorConfig as e:
        print(f"Configuración no válida: {e}", file=sys.stderr)
        return SALIDA_CONFIG
    if a.orden == "check":
        print(f"Configuración correcta: {len(config.camaras)} cámara(s)")
        return 0
    if a.orden == "red":
        print(config.grabador.host if config.grabador else "")
        return 0
    configurar(config.grabador)
    carpeta = os.environ.get("STATE_DIRECTORY")  # la crea systemd
    ServicioVision(config, Path(carpeta) if carpeta else None).ejecutar()
    return 0


if __name__ == "__main__":
    sys.exit(main())
