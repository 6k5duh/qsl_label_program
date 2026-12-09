"""Serve QSL Press at its existing loopback origin. Wavelog requests come from the browser."""
import argparse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent
STATIC_FILES = {
    "index.html": "text/html", "style.css": "text/css", "sheet.css": "text/css",
    "calibration.css": "text/css", "wavelog.css": "text/css",
    "app.js": "text/javascript", "adif.js": "text/javascript", "sheet.js": "text/javascript",
    "calibration.js": "text/javascript", "issues.js": "text/javascript",
    "wavelog-api.js": "text/javascript", "wavelog-ui.js": "text/javascript",
}


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.headers.get_all("Host") != [f"127.0.0.1:{self.server.server_port}"]:
            self.send_error(403)
            return
        path = urlsplit(self.path).path
        name = "index.html" if path == "/" else path.removeprefix("/")
        if name not in STATIC_FILES:
            self.send_error(404)
            return
        body = (ROOT / name).read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", STATIC_FILES[name] + "; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Security-Policy", "default-src 'self'; connect-src https://wavelog.ymsh.synology.me; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
        self.end_headers()
        self.wfile.write(body)


def make_server(port=8765):
    return ThreadingHTTPServer(("127.0.0.1", port), Handler)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="QSL Press 로컬 작업실")
    parser.add_argument("--port", type=int, default=8765)
    args = parser.parse_args()
    if not 1 <= args.port <= 65535:
        parser.error("--port는 1~65535 사이의 정수로 입력하세요.")
    try:
        with make_server(args.port) as server:
            print(f"브라우저에서 http://127.0.0.1:{server.server_port}/ 를 여세요. 종료하려면 Ctrl+C를 누르세요.", flush=True)
            server.serve_forever()
    except OSError:
        parser.exit(1, "로컬 포트를 열 수 없습니다. 사용 중인 작업실이 있는지 확인하세요.\n")
    except KeyboardInterrupt:
        pass
