"""Local read-only Cloudlog import for QSL Press. Run python cloudlog.py."""
from __future__ import annotations

import argparse
import getpass
import json
import os
import re
import ssl
import sys
from contextlib import contextmanager
from dataclasses import dataclass, field
from datetime import date, timedelta
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent
STATIC_FILES = {
    "index.html": "text/html", "style.css": "text/css", "sheet.css": "text/css",
    "calibration.css": "text/css", "cloudlog.css": "text/css",
    "issues.js": "text/javascript", "app.js": "text/javascript", "adif.js": "text/javascript", "sheet.js": "text/javascript",
    "calibration.js": "text/javascript", "cloudlog-ui.js": "text/javascript",
    "CLOUDLOG.md": "text/plain",
}
MAX_CONTACTS = 5000


class BridgeError(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


def positive_id(value):
    if not re.fullmatch(r"[0-9]{1,10}", str(value)) or not 0 < int(value) <= 2147483647:
        raise ValueError("무선국 또는 사용자 ID는 양의 정수여야 합니다.")
    return int(value)


def table_name(key, default):
    value = os.getenv(key, default)
    if not re.fullmatch(r"[A-Za-z0-9_]{1,64}", value):
        raise ValueError(f"{key}에는 영문, 숫자, 밑줄로 구성된 테이블 이름을 입력하세요.")
    return value


@dataclass(frozen=True)
class Config:
    host: str
    port: int
    database: str
    user: str
    password: str = field(repr=False)
    contacts: str
    stations: str
    owner: int | None
    ca_file: str | None

    @classmethod
    def from_env(cls):
        port_text = os.getenv("CLOUDLOG_DB_PORT", "3306")
        if not port_text.isascii() or not port_text.isdigit() or not 0 < int(port_text) < 65536:
            raise ValueError("CLOUDLOG_DB_PORT는 1~65535 사이의 정수로 입력하세요.")
        owner = os.getenv("CLOUDLOG_USER_ID")
        return cls(
            host=os.getenv("CLOUDLOG_DB_HOST", "127.0.0.1"),
            port=int(port_text), database=os.getenv("CLOUDLOG_DB_NAME", "cloudlog"),
            user=os.getenv("CLOUDLOG_DB_USER", "qsl_reader"),
            password=os.getenv("CLOUDLOG_DB_PASSWORD", ""),
            contacts=table_name("CLOUDLOG_CONTACTS_TABLE", "TABLE_HRD_CONTACTS_V01"),
            stations=table_name("CLOUDLOG_STATIONS_TABLE", "station_profile"),
            owner=positive_id(owner) if owner else None,
            ca_file=os.getenv("CLOUDLOG_DB_SSL_CA") or None,
        )


def validate_query(payload):
    if not isinstance(payload, dict):
        raise ValueError("조회할 무선국과 날짜를 선택하세요.")
    station = positive_id(payload.get("stationId"))
    try:
        values = [payload.get(key) for key in ("start", "end")]
        if any(not isinstance(v, str) or not re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", v) for v in values):
            raise ValueError
        start, end = map(date.fromisoformat, values)
    except ValueError:
        raise ValueError("시작일과 종료일은 YYYY-MM-DD 형식의 날짜로 입력하세요.") from None
    if end < start or end == date.max:
        raise ValueError("종료일은 시작일 이후이며 9999-12-31보다 앞서야 합니다.")
    return station, start, end


def build_adif(rows):
    lines = ["QSL Press Cloudlog export", "<ADIF_VER:5>3.1.4<EOH>"]
    for row in rows:
        fields = []
        for key, value in row.items():
            if value is not None and str(value).strip():
                value = str(value).strip()
                fields.append(f"<{key}:{len(value)}>{value}")
        lines.append("".join(fields) + "<EOR>")
    return "\n".join(lines) + "\n"


def database_error(exc):
    code = exc.args[0] if exc.args else None
    messages = {
        1044: "DB 사용자에게 데이터베이스 조회 권한이 있는지 확인하세요.",
        1045: "DB 사용자 이름, 암호, 허용된 접속 위치를 확인하세요.",
        1049: "Cloudlog 데이터베이스 이름을 확인하세요.",
        1054: "Cloudlog 테이블의 열 구성이 지원되는 버전과 다릅니다.",
        1142: "DB 계정에 교신 및 무선국 테이블의 SELECT 권한이 필요합니다.",
        1146: "Cloudlog 교신 및 무선국 테이블 이름 설정을 확인하세요.",
        2026: "DB TLS 연결에 실패했습니다. 인증서와 호스트 이름을 확인하세요.",
    }
    return BridgeError(502, messages.get(code, "DB 연결 또는 조회에 실패했습니다. 주소, 포트, TLS·SSH 및 접근 권한을 확인하세요."))


@contextmanager
def read_cursor(config):
    try:
        import pymysql
    except ImportError:
        raise BridgeError(503, "requirements-cloudlog.txt의 Python 패키지를 설치하세요.") from None

    try:
        # Explicit SSLContext requires TLS and verifies the hostname, including
        # when system trust is used without a private CA file.
        tls = None
        if config.ca_file or config.host not in {"127.0.0.1", "::1", "localhost"}:
            tls = ssl.create_default_context(cafile=config.ca_file)
        with pymysql.connect(
            host=config.host, port=config.port, user=config.user,
            password=config.password.encode("utf-8"), database=config.database,
            charset="utf8mb4", cursorclass=pymysql.cursors.DictCursor,
            autocommit=False, connect_timeout=7, read_timeout=20, write_timeout=10,
            ssl=tls, ssl_disabled=tls is None,
        ) as connection:
            with connection.cursor() as cursor:
                cursor.execute("START TRANSACTION READ ONLY")
                yield cursor
            # Closing an uncommitted read-only transaction releases its snapshot.
    except (pymysql.MySQLError, OSError, RuntimeError) as exc:
        raise database_error(exc) from None


def station_owner(cursor, config):
    if config.owner:
        return config.owner
    cursor.execute(f"SELECT DISTINCT user_id FROM `{config.stations}` WHERE user_id IS NOT NULL LIMIT 2")
    owners = cursor.fetchall()
    if len(owners) > 1:
        raise BridgeError(409, "여러 사용자의 무선국이 있습니다. CLOUDLOG_USER_ID에 본인의 Cloudlog 사용자 ID를 설정하고 다시 실행하세요.")
    return owners[0]["user_id"] if owners else None


def load_stations(config):
    with read_cursor(config) as cursor:
        owner = station_owner(cursor, config)
        cursor.execute(f"""
            SELECT station_id, station_profile_name, station_callsign
            FROM `{config.stations}` WHERE user_id = %s
            ORDER BY station_callsign, station_profile_name, station_id
        """, (owner,))
        return [
            {"id": row["station_id"],
             "name": " · ".join(filter(None, (row["station_callsign"], row["station_profile_name"]))) or str(row["station_id"])}
            for row in cursor.fetchall()
        ]


def load_contacts(config, station_id, start, end):
    with read_cursor(config) as cursor:
        owner = station_owner(cursor, config)
        cursor.execute(f"SELECT station_id FROM `{config.stations}` WHERE user_id = %s AND station_id = %s", (owner, station_id))
        if not cursor.fetchone():
            raise BridgeError(404, "이 사용자에게 속한 무선국을 선택하세요.")
        cursor.execute(f"""
            SELECT q.COL_CALL AS `CALL`,
                   DATE_FORMAT(q.COL_TIME_ON, '%%Y%%m%%d') AS QSO_DATE,
                   DATE_FORMAT(q.COL_TIME_ON, '%%H%%i%%s') AS TIME_ON,
                   q.COL_BAND AS BAND,
                   NULLIF(q.COL_FREQ, 0) * 0.000001 AS FREQ,
                   q.COL_MODE AS MODE, q.COL_SUBMODE AS SUBMODE,
                   q.COL_RST_SENT AS RST_SENT, q.COL_RST_RCVD AS RST_RCVD,
                   COALESCE(NULLIF(q.COL_STATION_CALLSIGN, ''), s.station_callsign) AS STATION_CALLSIGN,
                   q.COL_OPERATOR AS OPERATOR
            FROM `{config.contacts}` q
            JOIN `{config.stations}` s ON s.station_id = q.station_id
            WHERE q.station_id = %s AND s.user_id = %s
              AND q.COL_TIME_ON >= %s AND q.COL_TIME_ON < %s
            ORDER BY q.COL_TIME_ON, q.COL_PRIMARY_KEY
            LIMIT %s
        """, (station_id, owner, start, end + timedelta(days=1), MAX_CONTACTS + 1))
        rows = cursor.fetchall()
        if len(rows) > MAX_CONTACTS:
            raise BridgeError(422, f"교신이 {MAX_CONTACTS:,}건을 초과합니다. 날짜 범위를 줄여 다시 조회하세요.")
        return rows


class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        pass

    def respond(self, status, mimetype, body):
        self.send_response(status)
        self.send_header("Content-Type", mimetype + "; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
        self.end_headers()
        self.wfile.write(body)

    def json_response(self, status, obj):
        self.respond(status, "application/json", json.dumps(obj, ensure_ascii=False).encode("utf-8"))

    def allow_request(self):
        host = f"127.0.0.1:{self.server.server_port}"
        origin = self.headers.get_all("Origin", [])
        if (self.headers.get_all("Host") != [host]
                or (origin and origin != [f"http://{host}"])
                or (self.command == "POST" and not origin)
                or self.headers.get("Sec-Fetch-Site", "none") not in {"same-origin", "none"}):
            self.json_response(403, {"error": "이 PC의 QSL Press 주소에서 다시 열어 주세요."})
            return False
        return True

    def do_GET(self):
        if not self.allow_request():
            return
        path = urlsplit(self.path).path
        if path == "/api/cloudlog/status":
            self.json_response(200, {"available": True})
        elif path == "/api/cloudlog/stations":
            try:
                self.json_response(200, {"stations": load_stations(self.server.config)})
            except BridgeError as exc:
                self.json_response(exc.status, {"error": str(exc)})
        else:
            name = "index.html" if path == "/" else path[1:]
            if name not in STATIC_FILES or not (ROOT / name).is_file():
                self.json_response(404, {"error": "요청한 페이지를 찾을 수 없습니다."})
                return
            self.respond(200, STATIC_FILES[name], (ROOT / name).read_bytes())

    def do_POST(self):
        if not self.allow_request():
            return
        if self.path != "/api/cloudlog/contacts":
            self.json_response(404, {"error": "조회 경로를 확인하세요."})
            return
        if self.headers.get_content_type() != "application/json":
            self.json_response(415, {"error": "JSON 조회 형식이 필요합니다."})
            return
        try:
            length = self.headers.get("Content-Length", "")
            if not re.fullmatch(r"[0-9]{1,4}", length) or not 0 < int(length) <= 4096:
                raise BridgeError(400, "조회 조건의 크기가 올바르지 않습니다.")
            try:
                payload = json.loads(self.rfile.read(int(length)))
            except (ValueError, RecursionError):
                raise BridgeError(400, "조회 조건의 JSON 형식을 확인하세요.") from None
            try:
                station_id, start, end = validate_query(payload)
            except ValueError as exc:
                raise BridgeError(400, str(exc)) from None
            rows = load_contacts(self.server.config, station_id, start, end)
            self.json_response(200, {"adif": build_adif(rows), "count": len(rows)})
        except BridgeError as exc:
            self.json_response(exc.status, {"error": str(exc)})


def make_server(config, port=8765):
    server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    server.config = config
    return server


def main():
    from dataclasses import replace
    from importlib.util import find_spec

    parser = argparse.ArgumentParser(description="QSL Press Cloudlog 로컬 연결")
    parser.add_argument("--port", type=int, default=8765, help="로컬 웹 화면 포트 (기본 8765)")
    args = parser.parse_args()
    if not 1 <= args.port <= 65535:
        parser.error("--port는 1~65535 사이의 정수로 입력하세요.")
    if not find_spec("pymysql"):
        parser.exit(1, "먼저 python -m pip install -r requirements-cloudlog.txt를 실행하세요.\n")
    try:
        config = Config.from_env()
        if not config.password:
            config = replace(config, password=getpass.getpass("Cloudlog DB 암호: "))
        with make_server(config, args.port) as server:
            print(f"브라우저에서 http://127.0.0.1:{server.server_port}/ 를 여세요. 종료하려면 Ctrl+C를 누르세요.", flush=True)
            server.serve_forever()
    except ValueError as exc:
        sys.exit(str(exc))
    except OSError:
        sys.exit("로컬 포트를 열 수 없습니다. --port로 다른 포트를 지정하세요.")
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
