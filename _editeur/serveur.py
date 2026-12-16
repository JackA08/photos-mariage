"""Atelier O&G. Lecture seule sur le dépôt, bibliothèque standard Python."""
import base64
import functools
import io
import json
import re
import webbrowser
import zipfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
HOST = '127.0.0.1:8765'
ORIGIN = 'http://' + HOST
POLICY = ("default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
          "img-src 'self' data: blob:; frame-src 'self'; frame-ancestors 'self'; "
          "font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'")
FILES = {'/': HERE/'atelier.html', '/atelier.css': HERE/'atelier.css',
         '/atelier.js': HERE/'atelier.js', '/demo.js': HERE/'demo.js',
         '/style.css': ROOT/'style.css', '/gallery-ui.js': ROOT/'gallery-ui.js'}
for asset in (ROOT/'assets').rglob('*'):
    if asset.suffix in {'.svg', '.png', '.ttf', '.webp'} and not asset.is_symlink():
        FILES['/' + asset.relative_to(ROOT).as_posix()] = asset


def front():
    html = (ROOT/'index.html').read_text(encoding='utf8')
    html = re.sub(r' *<(?:meta name="og-[^>]+|link rel="manifest"[^>]+)>', '', html)
    # Liste fermée des scripts exécutés, même si index.html évolue.
    html = re.sub(r'<script\b.*?</script>', '', html, flags=re.S | re.I)
    return html.replace('</body>', '<script src="/gallery-ui.js"></script>'
                        '<script src="/demo.js"></script></body>').encode()


@functools.lru_cache(maxsize=8)
def photo(i):
    # Fenêtres sur les huit photos de la planche du dépôt.
    x, y, h = [(282,154,70),(389,154,74),(282,233,73),(389,238,79),
               (282,315,75),(389,326,64),(282,399,77),(389,399,77)][i]
    data = base64.b64encode(next((ROOT/'references').glob('01_*.png')).read_bytes()).decode()
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="198" height="{2*h}" '
            f'viewBox="{2*x} {2*y} 198 {2*h}"><image width="1536" height="1024" '
            f'href="data:image/png;base64,{data}"/></svg>').encode()


def archive(project):
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, 'w', zipfile.ZIP_DEFLATED) as z:
        z.writestr('projet.json', json.dumps(project, ensure_ascii=False, indent=2))
        z.writestr('propositions.css', project['css'])
        z.writestr('differences.txt', project['diff'])
        for name, url in project['assets'].items():
            if not re.fullmatch(r'image-\d+\.(png|jpeg|webp|svg)', name):
                raise ValueError()
            z.writestr(name, base64.b64decode(url.split(',', 1)[1], validate=True))
    return buffer.getvalue()


class Handler(BaseHTTPRequestHandler):
    def reply(self, body, mime):
        self.send_response(200)
        self.send_header('Content-Type', mime)
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Content-Security-Policy', POLICY)
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Cache-Control', 'private, max-age=3600' if self.path.startswith('/photo/') else 'no-store')
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.headers.get('Host') != HOST:
            return self.send_error(403)
        if self.path == '/front':
            return self.reply(front(), 'text/html; charset=utf-8')
        if re.fullmatch('/photo/[0-7]', self.path):
            return self.reply(photo(int(self.path[-1])), 'image/svg+xml')
        file = FILES.get(self.path)
        if not file:
            return self.send_error(404)
        self.reply(file.read_bytes(), {'.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html',
                                       '.svg': 'image/svg+xml', '.ttf': 'font/ttf', '.png': 'image/png',
                                       '.webp': 'image/webp'}[file.suffix])

    def do_POST(self):
        if (self.path != '/zip' or self.headers.get('Host') != HOST or
                self.headers.get('Origin') != ORIGIN or self.headers.get('Content-Type') != 'application/json'):
            return self.send_error(403)
        try:
            size = int(self.headers['Content-Length'])
            if not 0 < size <= 128*1024**2:
                return self.send_error(413)
            data = archive(json.loads(self.rfile.read(size)))
        except (ValueError, KeyError, TypeError, IndexError, AttributeError):
            return self.send_error(400)
        self.reply(data, 'application/zip')


if __name__ == '__main__':
    with ThreadingHTTPServer(('127.0.0.1', 8765), Handler) as server:
        print(ORIGIN, '— Ctrl+C pour quitter')
        webbrowser.open(ORIGIN)
        server.serve_forever()
