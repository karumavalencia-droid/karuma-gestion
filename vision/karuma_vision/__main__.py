"""karuma-vision run | check | status | red"""

from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.error
import urllib.request
from pathlib import Path

from . import __version__
from .config import ErrorConfig, cargar
from .registro import configurar
from .servicio import ServicioVision

CONFIG = "/etc/karuma-vision/config.toml"
SALIDA_CONFIG = 78  # EX_CONFIG: systemd no reintenta con este código


def _estado(puerto: int) -> int:
    # Sin proxy: la dirección es siempre este mismo equipo.
    abrir = urllib.request.build_opener(urllib.request.ProxyHandler({})).open
    try:
        with abrir(f"http://127.0.0.1:{puerto}/status", timeout=5) as r:
            e = json.load(r)
    except (urllib.error.URLError, OSError, ValueError):
        print("El servicio no responde.", file=sys.stderr)
        return 2
    print(f"KARUMA Vision {e['version']}: {e['en_linea']}/{len(e['camaras'])} cámaras en línea")
    for c in e["camaras"]:
        hace = c["ultimo_fotograma_hace_s"]
        print(f"  {c['id']:<12} {c['tipo']:<9} {c['estado']:<16} "
              f"última imagen: {'nunca' if hace is None else f'hace {hace} s'}  "
              f"reintentos: {c['reintentos']}"
              + (f"  error: {c['error']}" if c["error"] else ""))
    return 0 if e["sano"] and e["listo"] else 1


def main() -> int:
    p = argparse.ArgumentParser(prog="karuma-vision")
    p.add_argument("--version", action="version", version=__version__)
    p.add_argument("orden", choices=["run", "check", "status", "red"],
                   help="«red» muestra las direcciones que necesita la configuración")
    p.add_argument("--config", default=CONFIG)
    p.add_argument("--port", type=int, default=8787, help="puerto de «status»")
    a = p.parse_args()
    if a.orden == "status":
        return _estado(a.port)

    try:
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
