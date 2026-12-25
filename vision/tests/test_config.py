import tomllib
import unittest
from pathlib import Path

from karuma_vision.config import ErrorConfig, interpretar
from karuma_vision.fuente import crear_orden, ocultar_secretos

RAIZ = Path(__file__).resolve().parents[1]
RTSP = {"grabador": {"host": "192.168.1.10", "usuario": "vision"},
        "camara": [{"id": "sala", "tipo": "rtsp", "canal": 2}]}
SIM = {"camara": [{"id": "sala", "tipo": "simulada"}]}


class Config(unittest.TestCase):
    def test_ejemplos_del_repositorio(self):
        for nombre in ("config.simulada.toml", "config.rtsp.example.toml"):
            datos = tomllib.loads((RAIZ / "deploy" / nombre).read_text())
            self.assertTrue(interpretar(datos, "x").camaras)

    def test_rechaza_configuraciones_erroneas(self):
        casos = {
            "sin cámaras": {},
            "opción desconocida": {**SIM, "servicio": {"purto": 1}},
            "puerto": {**SIM, "servicio": {"puerto": 80}},
            "tipo de dato": {**SIM, "captura": {"fps": "1"}},
            "congelado menor que un fotograma": {**SIM, "captura": {"fps": 0.1}},
            "ids repetidos": {"camara": SIM["camara"] * 2},
            "id con espacios": {"camara": [{"id": "Sala 1", "tipo": "simulada"}]},
            "rtsp sin grabador": {"camara": RTSP["camara"]},
            "contraseña en el fichero": {**RTSP, "grabador": {**RTSP["grabador"], "clave": "x"}},
            "contraseña en el host": {**RTSP, "grabador": {"host": "u:p@h", "usuario": "u"}},
        }
        for nombre, datos in casos.items():
            with self.subTest(nombre), self.assertRaises(ErrorConfig):
                interpretar(datos, "clave")

    def test_rtsp_exige_clave(self):
        with self.assertRaisesRegex(ErrorConfig, "contraseña"):
            interpretar(RTSP, "")


class Secretos(unittest.TestCase):
    CLAVE = "p@ss:w/o'rd %41ñ"

    def test_la_clave_no_aparece_en_la_linea_de_ordenes(self):
        c = interpretar(RTSP, self.CLAVE)
        orden = crear_orden(c.camaras[0], c.captura, c.grabador)
        juntos = " ".join(orden.argumentos)
        self.assertNotIn("p@ss", juntos)
        self.assertNotIn("p%40ss", juntos)
        self.assertIn(b"p%40ss", orden.entrada)
        self.assertNotIn(self.CLAVE, repr(c))

    def test_se_oculta_en_los_errores_de_ffmpeg(self):
        c = interpretar(RTSP, self.CLAVE)
        url = crear_orden(c.camaras[0], c.captura, c.grabador).entrada.decode()
        for texto in (url, f"fallo con {self.CLAVE}"):
            limpio = ocultar_secretos(texto, c.grabador)
            self.assertNotIn("p@ss", limpio)
            self.assertNotIn("p%40ss", limpio)


if __name__ == "__main__":
    unittest.main()
