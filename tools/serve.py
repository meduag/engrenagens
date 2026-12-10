"""Servidor local do webapp (somente 127.0.0.1).

Uso (na pasta engrenagens-helicoidais):
    python tools/serve.py            -> http://127.0.0.1:8770/
    python tools/serve.py 9000       -> outra porta

Além de servir os arquivos, aceita PUT em /tests/output/<nome>.step|.json, usado pela
página de testes para gravar os STEP gerados e depois conferi-los no FreeCAD
(tests/freecad_check.py). Nada além dessa pasta pode ser gravado.
"""
import http.server
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, "tests", "output")
MAX_BYTES = 200 * 1024 * 1024


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".js": "text/javascript; charset=utf-8",
        ".mjs": "text/javascript; charset=utf-8",
        ".wasm": "application/wasm",
        ".step": "application/step",
    }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def do_PUT(self):
        m = re.fullmatch(r"/tests/output/([A-Za-z0-9_.\-]+\.(step|json))", self.path)
        if not m or self.client_address[0] not in ("127.0.0.1", "::1"):
            self.send_error(403, "gravacao permitida apenas em /tests/output/*.step|json a partir de localhost")
            return
        length = int(self.headers.get("Content-Length", "0"))
        if length <= 0 or length > MAX_BYTES:
            self.send_error(413, "tamanho invalido")
            return
        os.makedirs(OUT_DIR, exist_ok=True)
        data = self.rfile.read(length)
        with open(os.path.join(OUT_DIR, m.group(1)), "wb") as f:
            f.write(data)
        self.send_response(201)
        self.end_headers()


def main():
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8770
    server = http.server.ThreadingHTTPServer(("127.0.0.1", port), Handler)
    print(f"Servindo {ROOT} em http://127.0.0.1:{port}/  (Ctrl+C para parar)", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
