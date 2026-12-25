"""Envía al panel del propietario qué cámaras funcionan. Lo lanza systemd cada minuto.

Va aparte del servicio de cámaras a propósito. Aquel ve las imágenes y no puede
salir a internet; este sale a internet y no puede ver imágenes, ni la contraseña del
grabador, ni la red del restaurante. Solo lee /status y envía los campos de «informe».
"""

import json
import os
import sys
import tomllib
import urllib.error
import urllib.request
from pathlib import Path
from urllib.parse import urlsplit

CONFIG = "/etc/karuma-vision/config.aplicada.toml"


class SinRedireccion(urllib.request.HTTPRedirectHandler):
    """Seguir una redirección enviaría la clave a otra dirección."""

    def redirect_request(self, *args, **kwargs):
        return None


def informe(estado: dict | None) -> dict:
    if estado is None:  # el equipo funciona, pero el servicio de cámaras no
        return {"servicio": False, "sano": False, "version": None, "camaras": []}
    return {
        "servicio": True,
        "sano": estado["sano"],
        "version": estado["version"],
        "camaras": [{"id": c["id"], "simulada": c["tipo"] == "simulada", "estado": c["estado"],
                     "imagen": c["imagen_vigente"]} for c in estado["camaras"]],
    }


def leer_estado(config: str) -> dict | None:
    abrir = urllib.request.build_opener(urllib.request.ProxyHandler({})).open
    try:
        with open(config, "rb") as f:
            puerto = tomllib.load(f).get("servicio", {}).get("puerto", 8787)
        with abrir(f"http://127.0.0.1:{puerto}/status", timeout=5) as r:
            return json.load(r)
    except (OSError, ValueError):
        return None


def enviar(panel: str, clave: str, datos: dict) -> None:
    destino = urlsplit(panel)
    if destino.scheme != "https" and destino.hostname != "127.0.0.1":
        raise ValueError("el panel debe usar https")
    peticion = urllib.request.Request(
        panel, data=json.dumps(datos).encode(), method="POST",
        headers={"Authorization": f"Bearer {clave}", "Content-Type": "application/json"})
    with urllib.request.build_opener(SinRedireccion).open(peticion, timeout=15):
        pass


def main() -> int:
    clave = (Path(os.environ["CREDENTIALS_DIRECTORY"]) / "panel_token").read_text().strip()
    try:
        datos = informe(leer_estado(os.environ.get("VISION_CONFIG", CONFIG)))
        enviar(os.environ["VISION_PANEL"], clave, datos)
    except urllib.error.HTTPError as e:
        print(f"el panel respondió {e.code}", file=sys.stderr)
        return 1
    except (OSError, ValueError, KeyError, TypeError) as e:
        print(f"no se pudo avisar al panel: {type(e).__name__}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
