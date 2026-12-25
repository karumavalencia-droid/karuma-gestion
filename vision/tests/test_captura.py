"""Pruebas de extremo a extremo: ffmpeg real contra un grabador RTSP falso."""

import json
import logging
import subprocess
import time
import unittest
import urllib.error
import urllib.request
from pathlib import Path

from karuma_vision.captura import CLAVE_RECHAZADA, EN_LINEA, REINTENTANDO
from karuma_vision.config import interpretar
from karuma_vision.servicio import ServicioVision
from tests.rtsp_falso import GrabadorFalso

CLAVE = "p@ss:w/o'rd %41ñ"


class Base(unittest.TestCase):
    def arrancar(self, camaras, grabador=None, clave="", **reconexion):
        datos = {
            "captura": {"ancho": 320, "alto": 180, "fps": 5.0,
                        "conexion_segundos": 6, "congelado_segundos": 2},
            "reconexion": {"inicial_segundos": 0.2, "maxima_segundos": 1,
                           "estable_segundos": 1, **reconexion},
            "camara": camaras,
        }
        if grabador:
            datos["grabador"] = {"host": "127.0.0.1", "puerto": grabador.puerto,
                                 "usuario": "vision"}
        config = interpretar(datos, clave)
        # Puerto 0: el sistema elige uno libre (la configuración no lo permite).
        object.__setattr__(config.servicio, "puerto", 0)
        s = ServicioVision(config)
        s.iniciar()
        self.addCleanup(s.detener)
        return s

    def esperar(self, condicion, segundos=20, que=""):
        limite = time.monotonic() + segundos
        while time.monotonic() < limite:
            if condicion():
                return
            time.sleep(0.05)
        self.fail(f"no ocurrió en {segundos} s: {que}")

    def pedir(self, s, ruta):
        abrir = urllib.request.build_opener(urllib.request.ProxyHandler({})).open
        try:
            with abrir(f"http://127.0.0.1:{s.http.server_port}{ruta}", timeout=5) as r:
                return r.status, json.load(r)
        except urllib.error.HTTPError as e:
            with e:
                return e.code, json.load(e)


class Simulada(Base):
    def test_entrega_imagenes_y_estado(self):
        s = self.arrancar([{"id": "a", "tipo": "simulada"}, {"id": "b", "tipo": "simulada"}])
        self.esperar(lambda: self.pedir(s, "/readyz")[0] == 200, que="cámaras en línea")
        cam = s.camaras[0]
        uno = cam.ultimo_fotograma()
        self.assertEqual(len(uno.rgb), 320 * 180 * 3)
        self.assertGreater(len(set(uno.rgb)), 50, "la imagen está vacía")
        self.esperar(lambda: cam.ultimo_fotograma().numero >= uno.numero + 10)
        self.assertNotEqual(cam.ultimo_fotograma().rgb, uno.rgb)
        self.assertEqual(self.pedir(s, "/healthz")[0], 200)
        estado = self.pedir(s, "/status")[1]
        self.assertAlmostEqual(estado["camaras"][0]["fps"], 5, delta=1)
        self.assertEqual(self.pedir(s, "/snapshot")[0], 404)

    def test_se_recupera_si_ffmpeg_muere(self):
        s = self.arrancar([{"id": "a", "tipo": "simulada"}])
        cam = s.camaras[0]
        self.esperar(cam.ultimo_fotograma, que="primera imagen")
        antes = cam.resumen()["fotogramas"]
        hijos = subprocess.run(["pgrep", "-f", "testsrc2=size=704x576:rate=10 -map"],
                               capture_output=True, text=True).stdout.split()
        self.assertEqual(len(hijos), 1)
        subprocess.run(["kill", "-9", hijos[0]], check=True)
        self.esperar(lambda: cam.resumen()["reintentos"] == 1, que="detectar la caída")
        self.esperar(lambda: cam.ultimo_fotograma() and cam.resumen()["fotogramas"] > antes + 3,
                     que="volver a recibir")


class Rtsp(Base):
    def setUp(self):
        self.g = GrabadorFalso(clave=CLAVE).encender()
        self.addCleanup(self.g.cerrar)

    def camaras(self, *canales):
        return [{"id": f"cam{n}", "tipo": "rtsp", "canal": n} for n in canales]

    def test_tres_canales_entran_de_uno_en_uno(self):
        s = self.arrancar(self.camaras(2, 4, 8), self.g, CLAVE)
        self.esperar(lambda: self.pedir(s, "/readyz")[0] == 200, que="tres cámaras en línea")
        self.assertEqual(sorted(self.g.rutas), [
            f"/cam/realmonitor?channel={n}&subtype=1" for n in (2, 4, 8)])
        self.assertEqual(self.g.max_conectando, 1)
        # El grabador cierra las sesiones que no dan señales de vida.
        self.esperar(lambda: self.g.mantenimientos >= 3, que="mantener viva la sesión")

    def test_grabador_apagado_y_encendido(self):
        s = self.arrancar(self.camaras(2), self.g, CLAVE)
        cam = s.camaras[0]
        self.esperar(cam.ultimo_fotograma, que="primera imagen")
        self.g.apagar()
        self.esperar(lambda: cam.resumen()["estado"] == REINTENTANDO, que="detectar el corte")
        self.assertIsNone(cam.ultimo_fotograma(), "no debe entregar una imagen vieja")
        self.assertEqual(self.pedir(s, "/readyz")[0], 503)
        self.assertEqual(self.pedir(s, "/healthz")[0], 200, "una cámara caída no es un fallo nuestro")
        self.esperar(lambda: cam.resumen()["reintentos"] >= 3, que="seguir intentándolo")
        self.g.encender()
        self.esperar(cam.ultimo_fotograma, que="recuperarse")
        self.assertEqual(self.pedir(s, "/readyz")[0], 200)

    def test_flujo_congelado(self):
        s = self.arrancar(self.camaras(2), self.g, CLAVE)
        cam = s.camaras[0]
        self.esperar(cam.ultimo_fotograma, que="primera imagen")
        self.g.congelado = True  # la conexión sigue abierta, sin imágenes
        self.esperar(lambda: cam.resumen()["ultimo_error"] == "flujo congelado",
                     que="detectar el congelado")
        self.g.congelado = False
        self.esperar(cam.ultimo_fotograma, que="recuperarse")

    def test_clave_erronea_solo_se_prueba_una_vez(self):
        with self.assertLogs("karuma_vision", logging.INFO) as registro:
            s = self.arrancar(self.camaras(2, 4, 8), self.g, "clave-mala",
                              clave_rechazada_segundos=600)
            self.esperar(lambda: all(c.resumen()["estado"] == CLAVE_RECHAZADA
                                     for c in s.camaras), que="clave rechazada")
            time.sleep(2)
        self.assertEqual(self.g.fallos_clave, 1)
        self.assertNotIn("clave-mala", "\n".join(registro.output) + json.dumps(s.estado()))
        self.assertTrue(s.estado()["sano"])

    def test_clave_se_vuelve_a_probar_tras_la_espera(self):
        s = self.arrancar(self.camaras(2), self.g, "nueva", clave_rechazada_segundos=2)
        cam = s.camaras[0]
        self.esperar(lambda: cam.resumen()["estado"] == CLAVE_RECHAZADA, que="clave rechazada")
        self.g.clave = "nueva"
        self.esperar(cam.ultimo_fotograma, que="entrar con la clave corregida")

    def test_corte_largo_no_llena_el_registro(self):
        self.g.apagar()
        with self.assertLogs("karuma_vision", logging.WARNING) as registro:
            s = self.arrancar(self.camaras(2), self.g, CLAVE)
            self.esperar(lambda: s.camaras[0].resumen()["reintentos"] >= 5)
        self.assertEqual(len(registro.output), 1, registro.output)


class Apagado(Base):
    def test_no_deja_procesos(self):
        s = self.arrancar([{"id": "a", "tipo": "simulada"}])
        self.esperar(s.camaras[0].ultimo_fotograma)
        s.detener()
        self.assertFalse(any(c.is_alive() for c in s.camaras))
        self.assertEqual(subprocess.run(
            ["pgrep", "-f", "testsrc2=size=704x576:rate=10 -map"],
            capture_output=True).returncode, 1)
        s.detener = lambda: None


if __name__ == "__main__":
    unittest.main()
