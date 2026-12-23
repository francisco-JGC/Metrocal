"""Servicio interno de conversion HTML -> PDF con Chromium headless.

Expone un unico endpoint POST /pdf que recibe el HTML y devuelve el PDF.
Vive solo en la red interna de la plataforma (sin puerto publicado) y exige
el token interno compartido, igual que el motor de calculo.
"""

import os
import subprocess
import tempfile
from http.server import BaseHTTPRequestHandler, HTTPServer

TOKEN = os.environ.get("PDF_INTERNAL_TOKEN", "")
MAX_BYTES = 16 * 1024 * 1024


class Handler(BaseHTTPRequestHandler):
    def do_POST(self):  # noqa: N802 (nombre exigido por BaseHTTPRequestHandler)
        if self.path != "/pdf":
            self.send_error(404)
            return
        if TOKEN and self.headers.get("Authorization") != f"Bearer {TOKEN}":
            self.send_error(401)
            return
        length = int(self.headers.get("Content-Length", "0"))
        if length <= 0 or length > MAX_BYTES:
            self.send_error(413)
            return
        html = self.rfile.read(length)
        with tempfile.TemporaryDirectory() as workdir:
            source = os.path.join(workdir, "documento.html")
            target = os.path.join(workdir, "documento.pdf")
            with open(source, "wb") as handle:
                handle.write(html)
            result = subprocess.run(
                [
                    "chromium", "--headless", "--no-sandbox", "--disable-gpu",
                    "--disable-dev-shm-usage", "--no-pdf-header-footer",
                    f"--print-to-pdf={target}", source,
                ],
                capture_output=True,
                timeout=60,
            )
            if result.returncode != 0 or not os.path.exists(target):
                self.send_error(500, "chromium no genero el PDF")
                return
            with open(target, "rb") as handle:
                pdf = handle.read()
        self.send_response(200)
        self.send_header("Content-Type", "application/pdf")
        self.send_header("Content-Length", str(len(pdf)))
        self.end_headers()
        self.wfile.write(pdf)

    def do_GET(self):  # noqa: N802
        if self.path == "/healthz":
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(b'{"status":"ok","service":"metrocal-pdf"}')
        else:
            self.send_error(404)

    def log_message(self, format, *args):  # noqa: A002
        # Sin registro de cuerpos: solo linea de acceso minima.
        pass


if __name__ == "__main__":
    HTTPServer(("0.0.0.0", 9300), Handler).serve_forever()
