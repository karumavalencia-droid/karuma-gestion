"""Pruebas de extremo a extremo: ffmpeg real contra un grabador RTSP falso."""

import json
import logging
import os
import subprocess
import tempfile
import time
import unittest
import urllib.error
import urllib.request
from pathlib import Path
from unittest import mock

from karuma_vision.captura import CLAVE_RECHAZADA, EN_LINEA, REINTENTANDO
from karuma_vision.config import Grabador, interpretar
from karuma_vision.puerta import PuertaGrabador
from karuma_vision.servicio import ServicioVision
from tests.rtsp_falso import GrabadorFalso

CLAVE = "p@ss:w/o'rd %41ñ"


class Base(unittest.TestCase):
    def arrancar(self, camaras, grabador=None, clave="", estado=None, captura=None, **reconexion):
        datos = {
            "captura": {"ancho": 320, "alto": 180, "fps": 5.0,
                        "conexion_segundos": 6, "vigencia_segundos": 1,
                        "congelado_segundos": 4, **(captura or {})},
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
        s = ServicioVision(config, estado)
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
        self.esperar(lambda: cam.ultimo_fotograma() is None, 3, "dejar de dar la imagen vieja")
        self.assertEqual(cam.resumen()["estado"], EN_LINEA, "aún no se ha detectado el corte")
        self.assertEqual(self.pedir(s, "/readyz")[0], 503)
        self.assertEqual(self.pedir(s, "/healthz")[0], 200)
        self.esperar(lambda: cam.resumen()["ultimo_corte"] == "flujo congelado",
                     que="detectar el congelado")
        self.assertIsNone(cam._ultimo, "sin conexión no se conserva la imagen")
        self.g.congelado = False
        self.esperar(cam.ultimo_fotograma, que="recuperarse")
        self.assertIsNone(cam.resumen()["error"], "recuperada: ya no hay error actual")
        self.assertEqual(cam.resumen()["ultimo_corte"], "flujo congelado")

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
        self.assertIn("WATCHDOG=1", s.aviso(), "reiniciar no arregla una contraseña")

    def test_reiniciar_no_salta_el_bloqueo(self):
        with tempfile.TemporaryDirectory() as d:
            estado = Path(d)
            for _ in range(3):
                s = self.arrancar(self.camaras(2), self.g, "clave-mala", estado=estado,
                                  clave_rechazada_segundos=600)
                self.esperar(lambda: s.camaras[0].resumen()["estado"] == CLAVE_RECHAZADA)
                s.detener()
            self.assertEqual(self.g.fallos_clave, 1)
            guardado = (estado / "bloqueo.json").read_text()
            self.assertNotIn("clave-mala", guardado)
            # Lo que hace «install.sh --password»: borrar el bloqueo.
            (estado / "bloqueo.json").unlink()
            s = self.arrancar(self.camaras(2), self.g, CLAVE, estado=estado)
            self.esperar(s.camaras[0].ultimo_fotograma, que="entrar con la clave buena")

    def test_clave_cambiada_con_la_camara_en_linea(self):
        s = self.arrancar(self.camaras(2, 4), self.g, CLAVE, clave_rechazada_segundos=600)
        self.esperar(lambda: s.estado()["listo"], que="dos cámaras en línea")
        self.g.clave = "otra"
        self.g.apagar()
        self.g.encender()
        self.esperar(lambda: all(c.resumen()["estado"] == CLAVE_RECHAZADA for c in s.camaras),
                     que="bloqueo de las dos")
        self.assertEqual(self.g.fallos_clave, 1)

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


class RechazoSinSalir(Base):
    def test_rechazo_seguido_de_silencio(self):
        """ffmpeg informa del 401 pero no termina: manda el plazo de conexión."""
        for mensaje in ("method DESCRIBE failed: 401Unauthorized",
                        "Server returned 403 Forbidden (access denied)"):
            with self.subTest(mensaje), tempfile.TemporaryDirectory() as d:
                falso = Path(d) / "ffmpeg"
                falso.write_text(f"#!/bin/sh\necho '{mensaje}' >&2\nexec sleep 60\n")
                falso.chmod(0o755)
                g = mock.Mock(puerto=554)
                with mock.patch.dict(os.environ, PATH=f"{d}:{os.environ['PATH']}"):
                    s = self.arrancar([{"id": "a", "tipo": "rtsp", "canal": 2}], g, CLAVE,
                                      captura={"conexion_segundos": 1})
                    self.esperar(lambda: s.camaras[0].resumen()["estado"] == CLAVE_RECHAZADA)
                    s.detener()


class Bloqueo(unittest.TestCase):
    def setUp(self):
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        self.f = Path(d.name) / "bloqueo.json"

    def puerta(self, usuario="vision"):
        return PuertaGrabador(600, Grabador("192.168.1.10", usuario), self.f)

    def test_casos(self):
        self.assertFalse(self.puerta().bloqueada())
        self.puerta().rechazar()
        self.assertTrue(self.puerta().bloqueada())
        self.assertFalse(self.puerta("otro").bloqueada(), "otra cuenta no hereda el bloqueo")
        datos = json.loads(self.f.read_text())
        self.f.write_text(json.dumps({**datos, "hasta": time.time() - 1}))
        self.assertFalse(self.puerta().bloqueada(), "bloqueo caducado")
        self.f.write_text(json.dumps({**datos, "hasta": time.time() + 1e9}))
        self.assertLessEqual(self.puerta()._pendiente(), 600, "reloj cambiado")
        for roto in ("", "[]", json.dumps({"cuenta": datos["cuenta"]})):
            self.f.write_text(roto)
            with self.assertLogs("karuma_vision", logging.WARNING):
                self.assertTrue(self.puerta().bloqueada(), "ante la duda, se protege")


class Salud(Base):
    def setUp(self):
        self.s = self.arrancar([{"id": "a", "tipo": "simulada"}])
        self.esperar(lambda: self.s.estado()["listo"])

    def test_todo_bien(self):
        self.assertIn("WATCHDOG=1", self.s.aviso())

    def test_http_parado(self):
        self.s.http.shutdown()
        self.assertTrue(self.s.estado()["sano"], "las cámaras siguen bien")
        self.assertNotIn("WATCHDOG=1", self.s.aviso())

    def test_hilo_de_camara_atascado(self):
        with mock.patch.object(self.s.camaras[0], "vivo", return_value=False):
            self.assertEqual(self.pedir(self.s, "/healthz")[0], 503)
            self.assertEqual(self.pedir(self.s, "/readyz")[0], 503)
            self.assertNotIn("WATCHDOG=1", self.s.aviso())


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
