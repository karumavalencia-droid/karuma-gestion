"""Dice si una IP responde desde donde se ejecuta. Lo usa install.sh --probar-red."""

import socket
import sys

for puerto in (80, 443, 53, 22):
    with socket.socket() as s:
        s.settimeout(3)
        try:
            s.connect((sys.argv[1], puerto))
        except ConnectionRefusedError:
            pass  # rechazar también es responder
        except OSError:
            continue
        print("responde")
        sys.exit(0)
print("sin respuesta")
