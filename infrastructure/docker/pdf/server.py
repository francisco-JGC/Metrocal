"""Servicio interno de conversion HTML -> PDF con Chromium (CDP).

Expone un unico endpoint POST /pdf que recibe el HTML y devuelve el PDF.
Vive solo en la red interna de la plataforma (sin puerto publicado) y exige
el token interno compartido, igual que el motor de calculo.

El documento puede declarar cabecera y pie repetidos por pagina incluyendo
en su HTML:

    <template id="pdf-header"> ...solo estilos en linea... </template>
    <template id="pdf-footer"> ... </template>
    <meta name="pdf-margins" content="2in 0.4in 1in 0.4in">

Sin esas marcas el comportamiento es el clasico: una pagina carta con
margenes uniformes y sin cabecera repetida.
"""

import asyncio
import base64
import json
import os
import re
import subprocess
import tempfile
import time
import urllib.request
from http.server import BaseHTTPRequestHandler, HTTPServer

import websockets

TOKEN = os.environ.get("PDF_INTERNAL_TOKEN", "")
MAX_BYTES = 16 * 1024 * 1024

TEMPLATE_RE = {
    "header": re.compile(r"<template id=\"pdf-header\">(.*?)</template>", re.S),
    "footer": re.compile(r"<template id=\"pdf-footer\">(.*?)</template>", re.S),
}
MARGINS_RE = re.compile(r"<meta name=\"pdf-margins\" content=\"([^\"]+)\">")


def inches(token: str) -> float:
    """Convierte `2in`/`18mm` a pulgadas; CDP trabaja en pulgadas."""
    token = token.strip()
    if token.endswith("mm"):
        return float(token[:-2]) / 25.4
    if token.endswith("in"):
        return float(token[:-2])
    return float(token)


def print_options(html: str) -> dict:
    """Opciones de Page.printToPDF declaradas por el propio documento."""
    options = {
        "printBackground": True,
        "paperWidth": 8.5,
        "paperHeight": 11.0,
        "marginTop": 0.5,
        "marginBottom": 0.5,
        "marginLeft": 0.4,
        "marginRight": 0.4,
    }
    if match := MARGINS_RE.search(html):
        parts = match.group(1).split()
        if len(parts) == 4:
            options["marginTop"] = inches(parts[0])
            options["marginRight"] = inches(parts[1])
            options["marginBottom"] = inches(parts[2])
            options["marginLeft"] = inches(parts[3])
    header = TEMPLATE_RE["header"].search(html)
    footer = TEMPLATE_RE["footer"].search(html)
    if header or footer:
        options["displayHeaderFooter"] = True
        options["headerTemplate"] = header.group(1) if header else "<span></span>"
        options["footerTemplate"] = footer.group(1) if footer else "<span></span>"
    return options


async def render(source_url: str, options: dict, port: int) -> bytes:
    """Dirige Chromium por CDP: esperar la carga e imprimir."""
    with urllib.request.urlopen(f"http://127.0.0.1:{port}/json", timeout=10) as response:
        targets = json.loads(response.read())
    page = next(t for t in targets if t.get("type") == "page")
    async with websockets.connect(page["webSocketDebuggerUrl"], max_size=MAX_BYTES * 2) as ws:
        counter = 0

        async def call(method: str, params: dict | None = None) -> dict:
            nonlocal counter
            counter += 1
            await ws.send(json.dumps({"id": counter, "method": method, "params": params or {}}))
            while True:
                message = json.loads(await ws.recv())
                if message.get("id") == counter:
                    if "error" in message:
                        raise RuntimeError(message["error"].get("message", "error CDP"))
                    return message.get("result", {})

        await call("Page.enable")
        await call("Page.navigate", {"url": source_url})
        # Esperar el evento de carga completa.
        deadline = time.monotonic() + 30
        while time.monotonic() < deadline:
            message = json.loads(await asyncio.wait_for(ws.recv(), timeout=30))
            if message.get("method") == "Page.loadEventFired":
                break
        result = await call("Page.printToPDF", options)
        return base64.b64decode(result["data"])


def to_pdf(html: bytes) -> bytes:
    """Convierte el HTML recibido en PDF con un Chromium propio y efimero."""
    options = print_options(html.decode("utf-8", errors="replace"))
    with tempfile.TemporaryDirectory() as workdir:
        source = os.path.join(workdir, "documento.html")
        with open(source, "wb") as handle:
            handle.write(html)
        process = subprocess.Popen(
            [
                "chromium", "--headless=new", "--no-sandbox", "--disable-gpu",
                "--disable-dev-shm-usage", "--remote-debugging-port=0",
                f"--user-data-dir={workdir}/perfil", "about:blank",
            ],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        try:
            port_file = os.path.join(workdir, "perfil", "DevToolsActivePort")
            deadline = time.monotonic() + 20
            port = 0
            while time.monotonic() < deadline:
                if os.path.exists(port_file):
                    with open(port_file, encoding="utf-8") as handle:
                        port = int(handle.readline().strip())
                    break
                time.sleep(0.05)
            if not port:
                raise RuntimeError("chromium no publico su puerto de depuracion")
            return asyncio.run(render(f"file://{source}", options, port))
        finally:
            process.terminate()
            try:
                process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                process.kill()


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
        try:
            pdf = to_pdf(html)
        except Exception as error:  # noqa: BLE001 — el detalle va al log interno
            self.log_error("conversion fallida: %s", error)
            self.send_error(500, "chromium no genero el PDF")
            return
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
