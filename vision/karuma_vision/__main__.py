"""karuma-vision run | check | status"""

from __future__ import annotations

import argparse
import json
import logging
import sys
import urllib.error
import urllib.request

from . import __version__
from .config import ErrorConfig, cargar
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
              + (f"  último error: {c['ultimo_error']}" if c["ultimo_error"] else ""))
    return 0 if e["sano"] and e["listo"] else 1


def main() -> int:
    p = argparse.ArgumentParser(prog="karuma-vision")
    p.add_argument("--version", action="version", version=__version__)
    p.add_argument("orden", choices=["run", "check", "status"])
    p.add_argument("--config", default=CONFIG)
    p.add_argument("--port", type=int, default=8787, help="puerto de «status»")
    a = p.parse_args()
    if a.orden == "status":
        return _estado(a.port)

    logging.basicConfig(level=logging.INFO, stream=sys.stderr, format="%(levelname)s %(message)s")
    try:
        config = cargar(a.config)
    except ErrorConfig as e:
        print(f"Configuración no válida: {e}", file=sys.stderr)
        return SALIDA_CONFIG
    if a.orden == "check":
        print(f"Configuración correcta: {len(config.camaras)} cámara(s)")
        return 0
    ServicioVision(config).ejecutar()
    return 0


if __name__ == "__main__":
    sys.exit(main())
