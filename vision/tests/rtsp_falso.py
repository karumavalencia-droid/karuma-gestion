"""Grabador RTSP de mentira para las pruebas (sin cámaras ni imágenes reales).

Habla RTSP sobre TCP con autenticación Digest, como el Dahua, y emite un vídeo
H.264 sintético generado por ffmpeg. Permite provocar averías: apagar el
grabador, congelar el flujo o rechazar la contraseña.
"""

from __future__ import annotations

import hashlib
import re
import socket
import struct
import subprocess
import tempfile
import threading
import time
from pathlib import Path

REALM = "Login to FALSO"
NONCE = "0123456789abcdef"


def _md5(texto: str) -> str:
    return hashlib.md5(texto.encode()).hexdigest()


class GrabadorFalso:
    def __init__(self, usuario: str = "vision", clave: str = "clave",
                 direccion: str = "127.0.0.1"):
        self.direccion = direccion
        self.usuario = usuario
        self.clave = clave
        self.puerto = 0
        self.congelado = False
        self.canales_caidos: set[int] = set()
        self.fallos_clave = 0
        self.rutas: list[str] = []
        self.mantenimientos = 0  # peticiones para mantener viva la sesión
        self.conectando = 0
        self.max_conectando = 0
        self._oyente: socket.socket | None = None
        self._clientes: set[socket.socket] = set()
        self._emitiendo: set[socket.socket] = set()
        self._candado = threading.Lock()
        self._cerrado = False

        self._udp = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        self._udp.setsockopt(socket.SOL_SOCKET, socket.SO_RCVBUF, 4 << 20)
        self._udp.bind(("127.0.0.1", 0))
        self._dir = tempfile.TemporaryDirectory()
        sdp = Path(self._dir.name) / "flujo.sdp"
        self._ffmpeg = subprocess.Popen(
            ["ffmpeg", "-hide_banner", "-loglevel", "error", "-nostdin", "-re",
             "-f", "lavfi", "-i", "testsrc2=size=704x576:rate=10",
             "-c:v", "libx264", "-preset", "ultrafast", "-tune", "zerolatency",
             "-pix_fmt", "yuv420p", "-g", "10", "-bsf:v", "dump_extra",
             "-f", "rtp", "-sdp_file", str(sdp),
             f"rtp://127.0.0.1:{self._udp.getsockname()[1]}?pkt_size=1200"],
            stdout=subprocess.DEVNULL,
        )
        limite = time.monotonic() + 10
        while not (sdp.exists() and "a=fmtp" in sdp.read_text()):
            if time.monotonic() > limite:
                raise RuntimeError("ffmpeg no generó el SDP de prueba")
            time.sleep(0.05)
        lineas = [l for l in sdp.read_text().splitlines()
                  if l.startswith(("m=", "a=rtpmap", "a=fmtp"))]
        lineas[0] = re.sub(r"m=video \d+", "m=video 0", lineas[0])
        self._sdp = "\r\n".join(
            ["v=0", "o=- 0 0 IN IP4 127.0.0.1", "s=falso", "c=IN IP4 0.0.0.0",
             "t=0 0", *lineas, "a=control:trackID=0", ""])
        threading.Thread(target=self._repartir, daemon=True).start()

    # --- control de averías -------------------------------------------------

    def encender(self) -> "GrabadorFalso":
        oyente = socket.socket()
        oyente.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        oyente.bind((self.direccion, self.puerto))
        oyente.listen()
        self.puerto = oyente.getsockname()[1]
        self._oyente = oyente
        threading.Thread(target=self._aceptar, args=(oyente,), daemon=True).start()
        return self

    def apagar(self) -> None:
        if self._oyente:
            # shutdown despierta el accept() pendiente; close solo no basta.
            try:
                self._oyente.shutdown(socket.SHUT_RDWR)
            except OSError:
                pass
            self._oyente.close()
            self._oyente = None
        with self._candado:
            clientes = list(self._clientes)
        for c in clientes:
            try:
                c.shutdown(socket.SHUT_RDWR)
            except OSError:
                pass

    def cerrar(self) -> None:
        self._cerrado = True
        self.apagar()
        self._ffmpeg.kill()
        self._ffmpeg.wait()
        self._udp.close()
        self._dir.cleanup()

    # --- servidor -----------------------------------------------------------

    def _repartir(self) -> None:
        while not self._cerrado:
            try:
                paquete = self._udp.recv(65535)
            except OSError:
                return
            if self.congelado:
                continue
            with self._candado:
                destinos = list(self._emitiendo)
            for c in destinos:
                try:
                    c.sendall(b"$\x00" + struct.pack(">H", len(paquete)) + paquete)
                except OSError:
                    with self._candado:
                        self._emitiendo.discard(c)

    def _aceptar(self, oyente: socket.socket) -> None:
        while True:
            try:
                c, _ = oyente.accept()
            except OSError:
                return
            with self._candado:
                self._clientes.add(c)
                self.conectando += 1
                self.max_conectando = max(self.max_conectando, self.conectando)
            threading.Thread(target=self._atender, args=(c,), daemon=True).start()

    def _autorizado(self, metodo: str, cabeceras: str) -> bool:
        m = re.search(r"^Authorization: Digest (.*)$", cabeceras, re.M | re.I)
        if not m:
            return False
        campos = dict(re.findall(r'(\w+)="([^"]*)"', m.group(1)))
        ha1 = _md5(f"{self.usuario}:{REALM}:{self.clave}")
        ha2 = _md5(f"{metodo}:{campos.get('uri', '')}")
        if (campos.get("username") == self.usuario
                and campos.get("response") == _md5(f"{ha1}:{NONCE}:{ha2}")):
            return True
        self.fallos_clave += 1
        return False

    def _atender(self, c: socket.socket) -> None:
        espera = True
        buf = b""
        try:
            while True:
                while b"\r\n\r\n" not in buf:
                    datos = c.recv(4096)
                    if not datos:
                        return
                    buf += datos
                    while buf[:1] == b"$" and len(buf) >= 4:  # RTCP del cliente
                        largo = 4 + struct.unpack(">H", buf[2:4])[0]
                        if len(buf) < largo:
                            break
                        buf = buf[largo:]
                crudo, buf = buf.split(b"\r\n\r\n", 1)
                texto = crudo.decode()
                metodo, url, _ = texto.splitlines()[0].split(" ", 2)
                cseq = re.search(r"^CSeq: (\d+)", texto, re.M | re.I).group(1)
                estado, extra, cuerpo = "200 OK", [], ""
                if not espera and metodo != "TEARDOWN":
                    self.mantenimientos += 1
                if metodo == "OPTIONS":
                    extra = ["Public: OPTIONS, DESCRIBE, SETUP, PLAY, TEARDOWN"]
                elif not self._autorizado(metodo, texto):
                    estado = "401 Unauthorized"
                    extra = [f'WWW-Authenticate: Digest realm="{REALM}", nonce="{NONCE}"']
                elif metodo == "DESCRIBE":
                    self.rutas.append(re.sub(r"rtsp://[^/]+", "", url))
                    canal = re.search(r"channel=(\d+)", url)
                    if canal and int(canal.group(1)) in self.canales_caidos:
                        estado = "404 Not Found"
                    else:
                        cuerpo = self._sdp
                        extra = ["Content-Type: application/sdp", f"Content-Base: {url}/"]
                elif metodo == "SETUP":
                    extra = ["Transport: RTP/AVP/TCP;unicast;interleaved=0-1",
                             "Session: 1;timeout=4"]
                elif metodo == "PLAY":
                    extra = ["Session: 1"]
                respuesta = "\r\n".join(
                    [f"RTSP/1.0 {estado}", f"CSeq: {cseq}", *extra,
                     f"Content-Length: {len(cuerpo)}", "", cuerpo])
                c.sendall(respuesta.encode())
                if metodo == "PLAY":
                    with self._candado:
                        self._emitiendo.add(c)
                        if espera:
                            espera = False
                            self.conectando -= 1
                if metodo == "TEARDOWN":
                    return
        except OSError:
            pass
        finally:
            with self._candado:
                self._clientes.discard(c)
                self._emitiendo.discard(c)
                if espera:
                    self.conectando -= 1
            c.close()
