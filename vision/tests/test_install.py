"""install.sh con averías provocadas.

Se ejecuta el guion real en una carpeta aparte, con el servicio real detrás. Solo
se sustituyen las órdenes del sistema (systemctl, useradd, sleep...), y a algunas
se les hace fallar.
"""

import json
import os
import re
import shutil
import signal
import socket
import subprocess
import tarfile
import tempfile
import threading
import time
import unittest
from pathlib import Path
from unittest import mock

from tests.rtsp_falso import GrabadorFalso

VISION = Path(__file__).resolve().parents[1]

SYSTEMCTL = r"""#!/bin/bash
# FALLAR="orden" falla siempre; FALLAR="orden:1" solo la primera vez.
# FALLAR="stop-mudo": «stop» dice que bien, pero no para nada.
d=$KARUMA_VISION_RAIZ/systemctl; mkdir -p "$d"
echo "$1" >> "$d/orden"
veces=$(( $(cat "$d/$1" 2>/dev/null || echo 0) + 1 )); echo $veces > "$d/$1"
[[ $FALLAR == "$1" || $FALLAR == "$1:$veces" ]] && exit 1
pid=$(cat "$d/pid" 2>/dev/null)
vivo() { [[ -n $pid ]] && kill -0 "$pid" 2>/dev/null; }
parar() { vivo && kill "$pid"; while vivo; do /bin/sleep 0.1; done; rm -f "$d/pid"; }
case $1 in
  restart)
    parar
    # La configuración que diga la unidad instalada: ha cambiado entre versiones.
    config=$(sed -n 's/^ExecStart=.*--config //p' \
      "$KARUMA_VISION_RAIZ/etc/systemd/system/karuma-vision.service")
    STATE_DIRECTORY=$KARUMA_VISION_RAIZ/var/lib/karuma-vision \
    PYTHONPATH=$KARUMA_VISION_RAIZ/opt/karuma-vision \
    CREDENTIALS_DIRECTORY=$KARUMA_VISION_RAIZ/etc/karuma-vision \
      setsid /usr/bin/python3 -P -m karuma_vision run \
      --config "$KARUMA_VISION_RAIZ$config" >"$d/log" 2>&1 </dev/null &
    pid=$!; echo $pid > "$d/pid"; /bin/sleep 1; vivo ;;
  stop) [[ $FALLAR == stop-mudo ]] || parar; true ;;
  show) case $* in
      *MainPID*) vivo && echo "$pid" || echo 0 ;;
      *ActiveState*) vivo && echo active || echo inactive ;;
    esac ;;
  is-active) vivo ;;
esac
"""
# Falla la primera vez que el destino coincide con $FALLAR_DESTINO.
CON_DESTINO = r"""#!/bin/bash
if [[ -n $FALLAR_DESTINO && ${@: -1} == *$FALLAR_DESTINO \
      && ! -e $KARUMA_VISION_RAIZ/ya-fallo ]]; then
  touch "$KARUMA_VISION_RAIZ/ya-fallo"; exit 1
fi
exec /usr/bin/ORDEN "$@"
"""


class Instalador(unittest.TestCase):
    def setUp(self):
        t = tempfile.TemporaryDirectory()
        self.addCleanup(t.cleanup)
        self.raiz = Path(t.name) / "raiz"
        self.bin = Path(t.name) / "bin"
        self.fuente = Path(t.name) / "vision"
        for d in (self.bin, self.raiz / "etc/systemd/system", self.raiz / "etc/karuma-vision",
                  self.raiz / "opt", self.raiz / "usr/local/bin",
                  self.raiz / "var/lib/karuma-vision"):
            d.mkdir(parents=True)
        shutil.copytree(VISION, self.fuente, ignore=shutil.ignore_patterns("__pycache__"))
        ordenes = {"systemctl": SYSTEMCTL, "sleep": "#!/bin/sh\nexec /bin/sleep ${ESPERA:-0.05}\n",
                   "install": CON_DESTINO.replace("ORDEN", "install"),
                   "mv": CON_DESTINO.replace("ORDEN", "mv"),
                   **{n: "#!/bin/sh\nexit 0\n" for n in ("journalctl", "useradd")}}
        for nombre, texto in ordenes.items():
            (self.bin / nombre).write_text(texto)
            (self.bin / nombre).chmod(0o755)
        self.app = self.raiz / "opt/karuma-vision"
        self.etc = self.raiz / "etc/karuma-vision"
        self.unidad = self.raiz / "etc/systemd/system/karuma-vision.service"
        self.red = Path(f"{self.unidad}.d/red.conf")
        # Un puerto distinto del habitual: la comprobación debe leer el configurado.
        with socket.socket() as s:
            s.bind(("127.0.0.1", 0))
            self.puerto = s.getsockname()[1]
        self.addCleanup(self.matar)

    def pid(self):
        f = self.raiz / "systemctl/pid"
        return int(f.read_text()) if f.exists() else None

    def matar(self):
        if pid := self.pid():
            try:
                os.killpg(pid, signal.SIGKILL)
            except ProcessLookupError:
                pass

    def guion(self, *argumentos, entrada="", fuente=None, **entorno):
        for f in (self.raiz / "systemctl").glob("*"):
            if f.name not in ("pid", "log"):
                f.unlink()
        (self.raiz / "ya-fallo").unlink(missing_ok=True)
        return subprocess.run(
            ["bash", str((fuente or self.fuente) / "deploy/install.sh"), *argumentos],
            input=entrada, capture_output=True, text=True, timeout=120,
            env={**os.environ, "PATH": f"{self.bin}:{os.environ['PATH']}",
                 "KARUMA_VISION_RAIZ": str(self.raiz), "FALLAR": "", "FALLAR_DESTINO": "",
                 **entorno})

    def configurar(self, ip=None, puerto=9, usuario="v", canales=(2,)):
        texto = f"[servicio]\npuerto = {self.puerto}\n"
        if ip:  # nadie escucha en ese puerto: cámaras caídas, servicio sano
            texto += (f'[grabador]\nhost = "{ip}"\npuerto = {puerto}\nusuario = "{usuario}"\n'
                      + "".join(f'[[camara]]\nid = "cam{n}"\ntipo = "rtsp"\ncanal = {n}\n'
                                for n in canales))
        else:
            texto += '[[camara]]\nid = "a"\ntipo = "simulada"\n'
        (self.etc / "config.toml").write_text(texto)
        if not (self.etc / "rtsp_password").exists():
            (self.etc / "rtsp_password").write_text("clave")

    def cambiar(self, fichero, buscar, poner):
        f = self.fuente / fichero
        texto = f.read_text()
        self.assertIn(buscar, texto)
        f.write_text(texto.replace(buscar, poner, 1))

    def instalado(self):
        """Todo lo que tiene que volver atrás junto."""
        return {f.name: f.read_text() for f in (
            self.unidad, self.red, self.etc / "config.aplicada.toml", self.etc / "rtsp_password")}

    def instalar_anterior(self):
        """Deja una versión 0.1.0 funcionando con la IP .1 y prepara una 9.9.9 con la .2."""
        self.configurar("127.0.0.1")
        r = self.guion()
        self.assertEqual(r.returncode, 0, r.stderr)
        self.antes = self.instalado()
        self.assertIn("IPAddressAllow=127.0.0.1\n", self.antes["red.conf"])
        self.assertIn('host = "127.0.0.1"', self.antes["config.aplicada.toml"])
        self.configurar("127.0.0.2")
        version = re.search(r'__version__ = .*',
                            (self.fuente / "karuma_vision/__init__.py").read_text()).group(0)
        self.cambiar("karuma_vision/__init__.py", version, '__version__ = "9.9.9"')
        self.cambiar("deploy/karuma-vision.service", "[Unit]", "# version 9.9.9\n[Unit]")

    def consultar(self):
        with socket.create_connection(("127.0.0.1", self.puerto), timeout=5) as s:
            s.sendall(b"GET /status HTTP/1.0\r\n\r\n")
            datos = b""
            while trozo := s.recv(65536):
                datos += trozo
        return json.loads(datos.split(b"\r\n\r\n", 1)[1])

    def version_activa(self):
        return self.consultar()["version"]

    def comprobar_anterior_intacta(self):
        self.assertEqual(self.instalado(), self.antes)
        self.assertIn('host = "127.0.0.2"', (self.etc / "config.toml").read_text(),
                      "el borrador de la persona no se pierde")
        self.assertNotIn("9.9.9", (self.app / "karuma_vision/__init__.py").read_text())
        self.assertNotEqual(self.version_activa(), "9.9.9")

    # --- casos --------------------------------------------------------------

    def test_instalacion_y_actualizacion_correctas(self):
        self.configurar()
        r = self.guion()
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertFalse(self.red.exists(), "en modo simulado no se abre ninguna IP")
        self.instalar_anterior()
        r = self.guion()
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual(self.version_activa(), "9.9.9")
        self.assertIn("9.9.9", self.unidad.read_text())
        self.assertIn("IPAddressAllow=127.0.0.2\n", self.red.read_text())
        self.assertIn('host = "127.0.0.2"', self.instalado()["config.aplicada.toml"])
        self.assertIn("ATENCIÓN: hay cámaras sin imagen", r.stdout, "no se da por buena")
        orden = (self.raiz / "systemctl/orden").read_text().split()
        self.assertLess(orden.index("stop"), orden.index("daemon-reload"),
                        "con el filtro nuevo el grabador no recibiría la despedida")

    def test_primera_instalacion_fallida_no_deja_restos(self):
        for fallo in ({"FALLAR_DESTINO": ".karuma-vision.service.nuevo"},
                      {"FALLAR": "daemon-reload:1"}, {"FALLAR": "enable"}, {"FALLAR": "restart"}):
            with self.subTest(fallo):
                self.configurar("127.0.0.1")
                r = self.guion(**fallo)
                self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
                self.assertNotIn("Instalado", r.stdout)
                for ruta in (self.unidad, self.red, self.app, self.etc / "config.aplicada.toml"):
                    self.assertFalse(ruta.exists(), ruta)

    def test_actualizacion_fallida_vuelve_atras(self):
        self.instalar_anterior()
        for fallo in ({"FALLAR_DESTINO": ".karuma-vision.service.nuevo"},
                      {"FALLAR_DESTINO": "karuma-vision.service.d/red.conf"},
                      {"FALLAR": "daemon-reload:1"}, {"FALLAR": "enable:1"},
                      {"FALLAR": "restart:1"}, {"FALLAR": "stop:1"},
                      {"FALLAR": "is-active:2"}):
            with self.subTest(fallo):
                r = self.guion(**fallo)
                self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
                self.assertNotIn("Instalado", r.stdout)
                self.assertIn("Se ha vuelto a lo anterior. El servicio funciona, pero", r.stderr)
                self.comprobar_anterior_intacta()

    def test_version_nueva_defectuosa_vuelve_atras(self):
        self.instalar_anterior()
        casos = {
            "/status da un error": (
                "karuma_vision/salud.py", "        estado = self.server.estado()",
                "        raise RuntimeError\n        estado = self.server.estado()"),
            "servicio en marcha pero no sano": (
                "karuma_vision/servicio.py", "sano = all(", "sano = not all("),
            "no llega a arrancar": (
                "karuma_vision/servicio.py", "        self.iniciar()\n", "        raise RuntimeError\n"),
        }
        for nombre, (fichero, buscar, poner) in casos.items():
            with self.subTest(nombre):
                self.cambiar(fichero, buscar, poner)
                r = self.guion()
                self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
                self.assertIn("Se ha vuelto a lo anterior. El servicio funciona, pero", r.stderr)
                self.comprobar_anterior_intacta()
                self.cambiar(fichero, poner, buscar)

    def test_fallos_previos_no_tocan_lo_que_funciona(self):
        self.instalar_anterior()
        pid = self.pid()
        casos = {
            "no se obtiene la IP": ('    if a.orden == "red":\n', '    if a.orden == "red":\n        return 1\n'),
            "IP con basura": ('print(config.grabador.host', 'print("0.0.0.0/0"'),
        }
        for nombre, (buscar, poner) in casos.items():
            with self.subTest(nombre):
                original = (self.fuente / "karuma_vision/__main__.py").read_text()
                self.cambiar("karuma_vision/__main__.py", buscar, poner)
                r = self.guion()
                self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
                self.assertIn("No se ha cambiado nada", r.stderr)
                (self.fuente / "karuma_vision/__main__.py").write_text(original)
                self.comprobar_anterior_intacta()
                self.assertEqual(self.pid(), pid, "el servicio ni se ha reiniciado")

    def test_tampoco_arranca_la_anterior(self):
        self.instalar_anterior()
        r = self.guion(FALLAR="restart")
        self.assertEqual(r.returncode, 2, r.stdout + r.stderr)
        self.assertIn("Tampoco funciona", r.stderr)
        self.assertNotIn("Se ha vuelto", r.stderr)

    def test_aplicar_con_fallo_vuelve_atras(self):
        self.instalar_anterior()
        for fallo in ({"FALLAR_DESTINO": "config.aplicada.toml"}, {"FALLAR_DESTINO": "red.conf"},
                      {"FALLAR": "restart:1"}):
            with self.subTest(fallo):
                r = self.guion("--aplicar", **fallo)
                self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
                self.comprobar_anterior_intacta()
        r = self.guion("--aplicar", FALLAR="restart")
        self.assertEqual(r.returncode, 2, "parado: debe avisar de que es grave")
        r = self.guion("--aplicar")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("IPAddressAllow=127.0.0.2\n", self.red.read_text())

    # --- con vídeo de verdad: ¿vuelve la imagen? ------------------------------

    def instalar_con_video(self):
        g = GrabadorFalso(clave="clave").encender()
        p = mock.patch.dict(os.environ, ESPERA="0.7")
        p.start()
        self.addCleanup(p.stop)
        self.addCleanup(g.cerrar)
        self.configurar("127.0.0.1", g.puerto, "vision")
        self.assertEqual(self.guion().returncode, 0)
        limite = time.monotonic() + 30
        while self.estado() != 0:
            self.assertLess(time.monotonic(), limite, "la cámara no llegó a dar imagen")
            time.sleep(0.5)
        self.antes = self.instalado()
        # El grabador solo está en .1: con la configuración nueva no hay imagen.
        self.configurar("127.0.0.2", g.puerto, "vision")
        return g

    def estado(self):
        return subprocess.run(
            ["/usr/bin/python3", "-m", "karuma_vision", "status", "--config",
             str(self.etc / "config.aplicada.toml")],
            cwd=VISION, capture_output=True).returncode

    def test_cambio_de_ip_fallido_recupera_la_imagen(self):
        self.instalar_con_video()
        for orden in ((), ("--aplicar",)):
            with self.subTest(orden):
                r = self.guion(*orden, FALLAR="restart:1")
                self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
                self.assertIn("Todas las cámaras tienen imagen", r.stderr)
                self.assertEqual(self.estado(), 0)
                self.comprobar_anterior_intacta()

    def test_vuelta_atras_con_solo_algunas_camaras(self):
        """2 de 3 con imagen antes: el código de estado es 3 tanto con 2 como con 0."""
        casos = {
            "vuelven las mismas": ({8}, 1, "sin imagen, como antes", ()),
            "no vuelve ninguna": ({2, 4, 8}, 2, "tenían imagen y ya no", ("cam2", "cam4")),
            "vuelven dos, pero no las mismas": ({4}, 2, "tenían imagen y ya no", ("cam4",)),
        }
        g = GrabadorFalso(clave="clave").encender()
        self.addCleanup(g.cerrar)
        g.canales_caidos = {8}
        self.configurar("127.0.0.1", g.puerto, "vision", canales=(2, 4, 8))
        self.assertEqual(self.guion(ESPERA="1").returncode, 0)
        for nombre, (caidos, codigo, mensaje, perdidas) in casos.items():
            with self.subTest(nombre):
                g.canales_caidos = {8}
                self.esperar_imagen({"cam2", "cam4"})
                hilo = self.al_reiniciar(lambda: setattr(g, "canales_caidos", caidos))
                r = self.guion("--aplicar", FALLAR="restart:1", ESPERA="1.3")
                hilo.join()
                self.assertEqual(r.returncode, codigo, r.stdout + r.stderr)
                ultima = r.stderr.strip().splitlines()[-1]
                self.assertIn(mensaje, ultima)
                self.assertEqual(set(re.findall(r"cam\d", ultima)), set(perdidas))

    def probar_desde(self, version, casos):
        """Instala una versión antigua de verdad, con su propio instalador, y le
        pone encima la actual fallando a mitad."""
        carpeta = self.raiz.parent / version
        with tarfile.open(VISION / f"tests/versiones/{version}.tar.gz") as t:
            t.extractall(carpeta, filter="data")
        antigua = carpeta / "vision"
        g = GrabadorFalso(clave="clave").encender()
        self.addCleanup(g.cerrar)
        g.canales_caidos = {8}
        self.configurar("127.0.0.1", g.puerto, "vision", canales=(2, 4, 8))
        r = self.guion(fuente=antigua, ESPERA="1")
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)

        def huella():
            return {f.relative_to(self.raiz).as_posix(): f.read_bytes()
                    for d in (self.app, self.etc, self.unidad.parent)
                    for f in d.rglob("*") if f.is_file()}
        antes = huella()
        for nombre, (caidos, codigo, mensaje, perdidas) in casos.items():
            with self.subTest(version=version, caso=nombre):
                g.canales_caidos = {8}
                self.esperar_imagen({"cam2", "cam4"})
                hilo = self.al_reiniciar(lambda: setattr(g, "canales_caidos", caidos))
                r = self.guion(FALLAR="restart:1", ESPERA="1.3")
                hilo.join()
                self.assertEqual(r.returncode, codigo, r.stdout + r.stderr)
                ultima = r.stderr.strip().splitlines()[-1]
                self.assertIn(mensaje, ultima)
                self.assertEqual(set(re.findall(r"cam\d", ultima)), set(perdidas))
                self.assertEqual(huella(), antes, "vuelve la versión antigua, entera")
        with self.subTest(version=version, caso="actualización correcta"):
            g.canales_caidos = {8}
            self.esperar_imagen({"cam2", "cam4"})
            r = self.guion(ESPERA="1.3")
            self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
            self.esperar_imagen({"cam2", "cam4"})
            self.assertTrue((self.etc / "config.aplicada.toml").exists())

    def test_actualizar_desde_00cfaee(self):
        self.probar_desde("00cfaee", {
            "vuelven las mismas": ({8}, 1, "sin imagen, como antes", ()),
            "se pierde una": ({4, 8}, 2, "tenían imagen y ya no", ("cam4",)),
            "se pierden todas": ({2, 4, 8}, 2, "tenían imagen y ya no", ("cam2", "cam4")),
        })

    def test_actualizar_desde_52dd2c9(self):
        self.probar_desde("52dd2c9", {
            "vuelven las mismas": ({8}, 1, "sin imagen, como antes", ()),
            "se pierde una": ({4, 8}, 2, "tenían imagen y ya no", ("cam4",)),
        })

    def al_reiniciar(self, accion):
        """Hace algo justo cuando el guion intenta reiniciar el servicio."""
        marca = self.raiz / "systemctl/restart"
        marca.unlink(missing_ok=True)

        def vigilar():
            while not marca.exists():
                time.sleep(0.02)
            accion()
        hilo = threading.Thread(target=vigilar, daemon=True)
        hilo.start()
        return hilo

    def esperar_imagen(self, camaras):
        limite = time.monotonic() + 60
        while {c["id"] for c in self.consultar()["camaras"] if c["imagen_vigente"]} != camaras:
            self.assertLess(time.monotonic(), limite, "no llegó la imagen esperada")
            time.sleep(0.5)

    def test_si_la_imagen_no_vuelve_no_se_da_por_recuperado(self):
        g = self.instalar_con_video()
        hilo = self.al_reiniciar(g.apagar)
        r = self.guion("--aplicar", FALLAR="restart:1")
        hilo.join()
        self.assertEqual(r.returncode, 2, r.stdout + r.stderr)
        self.assertIn("tenían imagen y ya no", r.stderr)
        self.assertEqual(self.instalado(), self.antes)

    # --- contraseña -----------------------------------------------------------

    def test_contrasena(self):
        self.instalar_anterior()
        bloqueo = self.raiz / "var/lib/karuma-vision/bloqueo.json"
        bloqueo.write_text("{}")
        pid = self.pid()
        borrador = (self.etc / "config.toml").read_text()

        with self.subTest("configuración errónea: ni siquiera se para"):
            (self.etc / "config.toml").write_text(borrador + "xx = 1\n")
            r = self.guion("--password", entrada="nu'eva $1\n")
            self.assertEqual(r.returncode, 1)
            self.assertIn("No se ha cambiado nada", r.stderr)
            (self.etc / "config.toml").write_text(borrador)
            self.comprobar_anterior_intacta()
            self.assertEqual(self.pid(), pid)

        for fallo in ({"FALLAR": "stop:1"}, {"FALLAR": "restart:1"},
                      {"FALLAR_DESTINO": "rtsp_password"}):
            with self.subTest(fallo):
                r = self.guion("--password", entrada="nu'eva $1\n", **fallo)
                self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
                self.comprobar_anterior_intacta()
                self.assertTrue(bloqueo.exists(), "la contraseña de antes sigue bloqueada")

        r = self.guion("--password", entrada="nu'eva $1\n")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertEqual((self.etc / "rtsp_password").read_text(), "nu'eva $1")
        self.assertEqual((self.etc / "rtsp_password").stat().st_mode & 0o777, 0o600)
        self.assertFalse(bloqueo.exists())
        self.assertNotIn("eva $1", r.stdout + r.stderr)
        copias = [f for f in self.raiz.rglob("*password*") if f != self.etc / "rtsp_password"]
        self.assertEqual(copias, [], "no quedan copias de la contraseña")

    def test_primera_contrasena(self):
        """Tras instalar en modo simulado, la contraseña está vacía."""
        (self.etc / "rtsp_password").write_text("")
        self.configurar()
        self.assertEqual(self.guion().returncode, 0)
        self.configurar("127.0.0.1")
        r = self.guion("--password", entrada="clave\n")
        self.assertEqual(r.returncode, 0, r.stderr)
        self.assertIn("IPAddressAllow=127.0.0.1\n", self.red.read_text())

    # --- desinstalar ----------------------------------------------------------

    def test_desinstalar_sin_poder_parar_no_quita_nada(self):
        self.instalar_anterior()
        pid = self.pid()
        for fallo in ("stop", "stop-mudo"):
            with self.subTest(fallo):
                r = self.guion("--uninstall", FALLAR=fallo)
                self.assertEqual(r.returncode, 1, r.stdout + r.stderr)
                self.assertNotIn("Servicio quitado", r.stdout)
                self.assertEqual(self.pid(), pid)
                self.comprobar_anterior_intacta()

    def test_desinstalar_a_medias_se_puede_repetir(self):
        self.instalar_anterior()
        r = self.guion("--uninstall", FALLAR="disable")
        self.assertEqual(r.returncode, 2, r.stdout + r.stderr)
        self.assertNotIn("Servicio quitado", r.stdout)
        r = self.guion("--uninstall")
        self.assertEqual(r.returncode, 0, r.stderr)
        for ruta in (self.unidad, self.red, self.app, self.etc / "config.aplicada.toml"):
            self.assertFalse(ruta.exists(), ruta)
        self.assertTrue((self.etc / "config.toml").exists())
        with self.assertRaises(OSError):
            socket.create_connection(("127.0.0.1", self.puerto), timeout=1)


if __name__ == "__main__":
    unittest.main()
