"""El aviso al panel: qué se envía, a quién y qué pasa cuando algo falla."""

import json
import os
import subprocess
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

from karuma_vision.config import interpretar
from karuma_vision.servicio import ServicioVision

AVISAR = Path(__file__).resolve().parents[1] / "deploy/avisar.py"
CLAVE = "c" * 43


class Panel(HTTPServer):
    def __init__(self, codigo=200, destino=None):
        super().__init__(("127.0.0.1", 0), Peticion)
        self.codigo, self.destino, self.recibido = codigo, destino, []
        threading.Thread(target=self.serve_forever, daemon=True).start()

    def cerrar(self):
        self.shutdown()
        self.server_close()

    @property
    def url(self):
        return f"http://127.0.0.1:{self.server_port}/api/vision/estado"


class Peticion(BaseHTTPRequestHandler):
    def do_POST(self):
        cuerpo = self.rfile.read(int(self.headers["Content-Length"]))
        self.server.recibido.append((self.headers["Authorization"], json.loads(cuerpo)))
        self.send_response(self.server.codigo)
        if self.server.destino:
            self.send_header("Location", self.server.destino)
        self.end_headers()

    do_GET = do_POST

    def log_message(self, *args):
        pass


class Aviso(unittest.TestCase):
    def setUp(self):
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        self.d = Path(d.name)
        (self.d / "panel_token").write_text(CLAVE)
        self.config = self.d / "config.toml"
        self.config.write_text("[servicio]\npuerto = 1\n")  # nadie escucha ahí

    def panel(self, **k):
        p = Panel(**k)
        self.addCleanup(p.cerrar)
        return p

    def avisar(self, url):
        entorno = {k: v for k, v in os.environ.items() if not k.lower().endswith("_proxy")}
        r = subprocess.run(["/usr/bin/python3", "-I", str(AVISAR)], capture_output=True, text=True,
                           timeout=40, env={**entorno, "CREDENTIALS_DIRECTORY": str(self.d),
                                            "VISION_CONFIG": str(self.config), "VISION_PANEL": url})
        self.assertNotIn(CLAVE, r.stdout + r.stderr)
        return r

    def test_envia_solo_lo_previsto(self):
        c = interpretar({"camara": [{"id": "sim-2", "tipo": "simulada"}]})
        object.__setattr__(c.servicio, "puerto", 0)
        s = ServicioVision(c)
        s.iniciar()
        self.addCleanup(s.detener)
        self.config.write_text(f"[servicio]\npuerto = {s.http.server_port}\n")
        p = self.panel()
        self.assertEqual(self.avisar(p.url).returncode, 0)
        [(autorizacion, datos)] = p.recibido
        self.assertEqual(autorizacion, f"Bearer {CLAVE}")
        self.assertEqual(set(datos), {"servicio", "sano", "version", "camaras"})
        self.assertEqual(set(datos["camaras"][0]), {"id", "simulada", "estado", "imagen"})
        self.assertTrue(datos["servicio"] and datos["camaras"][0]["simulada"])

    def test_servicio_parado_tambien_se_avisa(self):
        p = self.panel()
        self.assertEqual(self.avisar(p.url).returncode, 0)
        self.assertEqual(p.recibido[0][1],
                         {"servicio": False, "sano": False, "version": None, "camaras": []})

    def test_no_sigue_redirecciones(self):
        otro = self.panel()
        p = self.panel(codigo=307, destino=otro.url)
        self.assertEqual(self.avisar(p.url).returncode, 1)
        self.assertEqual(otro.recibido, [], "la clave no debe llegar a otra dirección")

    def test_fallos(self):
        r = self.avisar(self.panel(codigo=401).url)
        self.assertEqual((r.returncode, r.stderr.strip()), (1, "el panel respondió 401"))
        self.assertEqual(self.avisar("http://127.0.0.1:1/").returncode, 1)
        r = self.avisar("http://karuma.example/")
        self.assertEqual(r.returncode, 1)
        self.assertIn("ValueError", r.stderr, "sin https no se envía nada")


if __name__ == "__main__":
    unittest.main()
