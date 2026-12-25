"""Pruebas de extremo a extremo: ffmpeg real contra un grabador RTSP falso."""

import json
import logging
import os
import stat
import subprocess
import tempfile
import threading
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


class Rechazo(Base):
    """Un ffmpeg de mentira, para provocar mensajes y momentos concretos."""

    def con_ffmpeg(self, guion, camaras=1, clave=CLAVE, estado=None):
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        falso = Path(d.name) / "ffmpeg"
        falso.write_text("#!/bin/bash\n" + guion)
        falso.chmod(0o755)
        p = mock.patch.dict(os.environ, PATH=f"{d.name}:{os.environ['PATH']}")
        p.start()
        self.addCleanup(p.stop)
        return self.arrancar(
            [{"id": f"c{n}", "tipo": "rtsp", "canal": n + 1} for n in range(camaras)],
            mock.Mock(puerto=554), clave, estado=estado, captura={"conexion_segundos": 1})

    def rechazadas(self, s):
        return all(c.resumen()["estado"] == CLAVE_RECHAZADA for c in s.camaras)

    def test_rechazo_seguido_de_silencio(self):
        """ffmpeg informa del rechazo pero no termina: manda el plazo de conexión."""
        s = self.con_ffmpeg("echo 'method DESCRIBE failed: 401Unauthorized' >&2; exec sleep 60")
        self.esperar(lambda: self.rechazadas(s))

    def test_403_tiene_su_propio_motivo(self):
        s = self.con_ffmpeg("echo 'Server returned 403 Forbidden (access denied)' >&2")
        self.esperar(lambda: self.rechazadas(s))
        self.assertIn("sin permiso", s.camaras[0].resumen()["error"])

    def test_la_contrasena_no_oculta_el_rechazo(self):
        for clave, linea in (("401", "401 Unauthorized"), ("403", "403 Forbidden"),
                             ("Unauthorized", "401 Unauthorized"),
                             ("returned", "Server returned 401")):
            with self.subTest(clave):
                s = self.con_ffmpeg(f"echo '{linea}' >&2", clave=clave)
                self.esperar(lambda: self.rechazadas(s))
                s.detener()

    def test_rechazo_seguido_de_muchas_lineas(self):
        s = self.con_ffmpeg("echo '401 Unauthorized' >&2; for i in {1..500}; do echo ruido; done >&2")
        self.esperar(lambda: self.rechazadas(s))

    def test_rechazo_solo_con_texto(self):
        for texto, motivo in (("authorization failed", "rechazó"), ("Access denied", "sin permiso")):
            with self.subTest(texto):
                s = self.con_ffmpeg(f"echo '[rtsp] {texto}' >&2; exit 1")
                self.esperar(lambda: self.rechazadas(s))
                self.assertIn(motivo, s.camaras[0].resumen()["error"])
                s.detener()

    def test_el_bloqueo_no_espera_a_que_termine_ffmpeg(self):
        with tempfile.TemporaryDirectory() as d:
            # La cámara 1 sigue emitiendo tras el aviso; la 2 falla y reintenta.
            s = self.con_ffmpeg(
                f"if grep -q channel=2; then echo x >> {d}/intentos; exit 1; fi\n"
                f"while :; do head -c {320 * 180 * 3} /dev/zero; sleep 0.2; "
                f"if [ -e {d}/ya ]; then rm {d}/ya; echo '401 Unauthorized' >&2; fi; done",
                camaras=2)
            una, otra = s.camaras
            self.esperar(lambda: una.ultimo_fotograma() and otra.resumen()["reintentos"] >= 2)
            (Path(d) / "ya").touch()
            self.esperar(lambda: otra.resumen()["estado"] == CLAVE_RECHAZADA, 3, "bloqueo inmediato")
            self.assertEqual(una.resumen()["estado"], EN_LINEA, "su ffmpeg no ha terminado")
            intentos = (Path(d) / "intentos").read_text()
            time.sleep(3)
            self.assertEqual((Path(d) / "intentos").read_text(), intentos, "nadie más lo intenta")

    def test_una_contrasena_parecida_a_un_rechazo_no_bloquea(self):
        s = self.con_ffmpeg(
            "echo \"Impossible to open 'rtsp://v:401Unauthorized@1.2.3.4/'\" >&2",
            clave="401Unauthorized")
        self.esperar(lambda: s.camaras[0].resumen()["reintentos"] >= 2)
        self.assertFalse(s._puerta.bloqueada())
        self.assertEqual(s.camaras[0].resumen()["estado"], REINTENTANDO)

    def test_detener_durante_el_rechazo_lo_guarda(self):
        with tempfile.TemporaryDirectory() as d:
            s = self.con_ffmpeg("echo '401 Unauthorized' >&2; exec sleep 60", estado=Path(d))
            time.sleep(0.5)
            s.detener()
            self.assertTrue((Path(d) / "bloqueo.json").exists())

    def test_varias_camaras_en_linea_rechazadas_a_la_vez(self):
        with tempfile.TemporaryDirectory() as d:
            s = self.con_ffmpeg(
                f"head -c {320 * 180 * 3} /dev/zero; "
                f"while [ ! -e {d}/ya ]; do head -c {320 * 180 * 3} /dev/zero; sleep 0.2; done; "
                "echo '401 Unauthorized' >&2", camaras=4, estado=Path(d))
            self.esperar(lambda: s.estado()["en_linea"] == 4)
            with self.assertNoLogs("karuma_vision", logging.ERROR):
                (Path(d) / "ya").touch()
                self.esperar(lambda: self.rechazadas(s))
                # El bloqueo vale en memoria desde el primer instante; el disco va detrás.
                self.esperar((Path(d) / "bloqueo.json").exists, que="guardar el bloqueo")
            self.assertIsNone(s.estado()["error_bloqueo"])
            self.assertGreater(json.loads((Path(d) / "bloqueo.json").read_text())["hasta"],
                               time.time() + 1700)

    def test_real_con_contrasena_401(self):
        g = GrabadorFalso(clave="buena").encender()
        self.addCleanup(g.cerrar)
        s = self.arrancar([{"id": "a", "tipo": "rtsp", "canal": 2}], g, "401")
        self.esperar(lambda: self.rechazadas(s))
        self.assertEqual(g.fallos_clave, 1)


class Bloqueo(unittest.TestCase):
    def setUp(self):
        d = tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        self.f = Path(d.name) / "bloqueo.json"

    def puerta(self, usuario="vision", espera=600):
        return PuertaGrabador(espera, Grabador("192.168.1.10", usuario), self.f)

    def test_recuperacion_tras_reinicio(self):
        self.assertFalse(self.puerta().bloqueada())
        self.puerta().rechazar("motivo")
        self.assertTrue(self.puerta().bloqueada())
        self.assertEqual(self.puerta().motivo, "motivo")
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

    def test_rechazos_simultaneos(self):
        with self.assertNoLogs("karuma_vision", logging.ERROR):
            for _ in range(50):
                p = self.puerta()
                salida = threading.Barrier(8)
                hilos = [threading.Thread(target=lambda: (salida.wait(), p.rechazar("m")))
                         for _ in range(8)]
                for h in hilos:
                    h.start()
                for h in hilos:
                    h.join(10)
                    self.assertFalse(h.is_alive(), "interbloqueo")
                self.assertIsNone(p.error_guardado)
                self.assertTrue(self.puerta().bloqueada())
        self.assertEqual([x.name for x in self.f.parent.iterdir()], ["bloqueo.json"])

    def test_un_segundo_rechazo_no_acorta(self):
        p = self.puerta()
        p.rechazar("m")
        hasta, guardado = p._hasta, json.loads(self.f.read_text())["hasta"]
        p._espera = 1
        p.rechazar("m")
        self.assertEqual(p._hasta, hasta)
        self.assertAlmostEqual(json.loads(self.f.read_text())["hasta"], guardado, delta=1)

    def test_fallos_de_disco(self):
        for funcion in ("os.fsync", "os.replace", "os.open"):
            with self.subTest(funcion):
                p = self.puerta(espera=1200)
                with (mock.patch(f"karuma_vision.puerta.{funcion}",
                                 side_effect=OSError(28, "No space left on device")),
                      self.assertLogs("karuma_vision", logging.ERROR)):
                    p.rechazar("m")
                self.assertTrue(p.bloqueada(), "en memoria sigue protegida")
                self.assertEqual(p.error_guardado, "No space left on device")
                self.assertFalse(self.f.with_suffix(".tmp").exists())
                p.rechazar("m")
                self.assertIsNone(p.error_guardado, "al guardarse, el aviso desaparece")

    def test_la_carpeta_se_sincroniza_despues_del_cambio(self):
        pasos = []
        fsync, replace = os.fsync, os.replace
        with (mock.patch("karuma_vision.puerta.os.fsync", side_effect=lambda fd: (
                pasos.append("carpeta" if stat.S_ISDIR(os.fstat(fd).st_mode) else "fichero"),
                fsync(fd))),
              mock.patch("karuma_vision.puerta.os.replace", side_effect=lambda *a: (
                  pasos.append("cambio"), replace(*a)))):
            self.puerta().rechazar("m")
        self.assertEqual(pasos, ["fichero", "cambio", "carpeta"])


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
