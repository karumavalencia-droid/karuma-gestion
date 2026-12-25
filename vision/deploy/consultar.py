"""Pregunta al servicio en marcha, sea de la versión que sea. Lo usa install.sh.

    consultar.py <configuración que usa el servicio>

Escribe las cámaras con imagen, una por línea. Termina con 0 si todas la tienen, 3
si falta alguna, 4 si el servicio se declara en mal estado y 2 si no responde.

Va con el instalador, no con el servicio: al actualizar o volver atrás, el que está
en marcha es de otra versión. Solo depende de /status, que existe desde la primera.
"""

import json
import sys
import tomllib
import urllib.request

try:
    with open(sys.argv[1], "rb") as f:
        puerto = tomllib.load(f).get("servicio", {}).get("puerto", 8787)
    # Sin proxy: la dirección es siempre este mismo equipo.
    abrir = urllib.request.build_opener(urllib.request.ProxyHandler({})).open
    with abrir(f"http://127.0.0.1:{puerto}/status", timeout=5) as r:
        estado = json.load(r)
    # Las primeras versiones no daban «imagen_vigente».
    con_imagen = [c["id"] for c in estado["camaras"]
                  if c.get("imagen_vigente", c["estado"] == "en_linea")]
    codigo = 4 if not estado["sano"] else 0 if len(con_imagen) == len(estado["camaras"]) else 3
except (OSError, ValueError, KeyError, TypeError, AttributeError) as e:
    print(f"el servicio no responde bien: {type(e).__name__}", file=sys.stderr)
    sys.exit(2)
print("\n".join(con_imagen))
sys.exit(codigo)
