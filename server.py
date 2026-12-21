#!/usr/bin/env python3
"""Server Ruang Tulis (surat menyurat): menyajikan halaman web dan API dengan database SQLite.

Hanya memakai pustaka bawaan Python 3.8+, tanpa instalasi tambahan.

    python server.py            # http://localhost:8000
    python server.py --port 9000

Database tersimpan di data/ruangtulis.db (tidak ikut Git).
"""
import argparse
import hashlib
import hmac
import json
import mimetypes
import os
import re
import secrets
import socket
import sqlite3
import sys
import threading
import time
from email.utils import formatdate
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

ROOT = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.path.join(ROOT, "data")
DB_PATH = os.path.join(DATA_DIR, "ruangtulis.db")

SESSION_COOKIE = "rt_session"
SESSION_DAYS = 14
MAX_BODY = 40 * 1024 * 1024  # 40 MB (dokumen panjang dengan banyak gambar)
PBKDF2_ROUNDS = 200_000

# Hanya berkas ini yang boleh diambil dari browser (database dan kode server tidak).
STATIC_PAGES = {"index.html", "workspace.html", "admin.html", "login.html"}
STATIC_DIRS = ("css/", "js/", "fonts/")

USERNAME_RE = re.compile(r"^[a-z0-9._-]{3,32}$")
DOC_ID_RE = re.compile(r"^[a-z0-9]{6,40}$")

_db_lock = threading.Lock()
_login_fail = {}  # ip -> [jumlah gagal, waktu mulai]


# ---------------------------------------------------------------- database
def db():
    conn = sqlite3.connect(DB_PATH, timeout=10)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def init_db():
    os.makedirs(DATA_DIR, exist_ok=True)
    with db() as conn:
        conn.execute("PRAGMA journal_mode = WAL")
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
              id INTEGER PRIMARY KEY AUTOINCREMENT,
              username TEXT NOT NULL UNIQUE,
              name TEXT NOT NULL DEFAULT '',
              nim TEXT NOT NULL DEFAULT '',
              prodi TEXT NOT NULL DEFAULT '',
              role TEXT NOT NULL CHECK (role IN ('admin', 'mahasiswa')),
              pw_salt TEXT NOT NULL,
              pw_hash TEXT NOT NULL,
              created_at INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS sessions (
              token_hash TEXT PRIMARY KEY,
              user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              expires_at INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS documents (
              id TEXT PRIMARY KEY,
              user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
              data TEXT NOT NULL,
              updated_at INTEGER NOT NULL
            );
            CREATE INDEX IF NOT EXISTS documents_user ON documents(user_id);
            CREATE TABLE IF NOT EXISTS settings (
              key TEXT PRIMARY KEY,
              value TEXT NOT NULL
            );
            """
        )
        # NIP pengguna tidak dipakai lagi: kolom dibiarkan agar database lama tetap terbaca, isinya dikosongkan
        conn.execute("UPDATE users SET nim = '' WHERE nim != ''")


def hash_password(password, salt=None):
    salt = salt or secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), bytes.fromhex(salt), PBKDF2_ROUNDS)
    return salt, digest.hex()


def check_password(password, salt, expected):
    return hmac.compare_digest(hash_password(password, salt)[1], expected)


def token_hash(token):
    return hashlib.sha256(token.encode()).hexdigest()


def public_user(row):
    return {k: row[k] for k in ("id", "username", "name", "prodi", "role")} if row else None


KODE_RE = re.compile(r"^[A-Za-z0-9.\-]{1,16}$")


def get_counters(conn):
    row = conn.execute("SELECT value FROM settings WHERE key = 'counters'").fetchone()
    return json.loads(row["value"]) if row else {}


def put_counters(conn, counters):
    conn.execute("INSERT INTO settings (key, value) VALUES ('counters', ?) "
                 "ON CONFLICT(key) DO UPDATE SET value = excluded.value", (json.dumps(counters),))


def get_settings(conn):
    row = conn.execute("SELECT value FROM settings WHERE key = 'app'").fetchone()
    return json.loads(row["value"]) if row else None


class ApiError(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status
        self.message = message


# ---------------------------------------------------------------- handler
class Handler(BaseHTTPRequestHandler):
    server_version = "RuangTulis/1.0"

    # --- utilitas ---
    def log_message(self, fmt, *args):
        if "/api/" in self.path:
            sys.stderr.write("%s %s\n" % (time.strftime("%H:%M:%S"), fmt % args))

    def send_json(self, status, payload, extra_headers=()):
        body = json.dumps(payload, ensure_ascii=False).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        for k, v in extra_headers:
            self.send_header(k, v)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def read_json(self):
        length = int(self.headers.get("Content-Length") or 0)
        if length > MAX_BODY:
            raise ApiError(413, "Data terlalu besar")
        raw = self.rfile.read(length) if length else b"{}"
        try:
            data = json.loads(raw or b"{}")
        except ValueError:
            raise ApiError(400, "Format data tidak valid")
        if not isinstance(data, dict):
            raise ApiError(400, "Format data tidak valid")
        return data

    def client_ip(self):
        return self.client_address[0]

    def cookie_token(self):
        for part in (self.headers.get("Cookie") or "").split(";"):
            k, _, v = part.strip().partition("=")
            if k == SESSION_COOKIE and v:
                return v
        return None

    def current_user(self, conn):
        token = self.cookie_token()
        if not token:
            return None
        row = conn.execute(
            "SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id "
            "WHERE s.token_hash = ? AND s.expires_at > ?",
            (token_hash(token), int(time.time())),
        ).fetchone()
        return row

    def require_user(self, conn, role=None):
        user = self.current_user(conn)
        if not user:
            raise ApiError(401, "Silakan masuk terlebih dahulu")
        if role and user["role"] != role:
            raise ApiError(403, "Hanya admin yang boleh melakukan ini")
        return user

    def session_cookie(self, token, max_age):
        return ("Set-Cookie", f"{SESSION_COOKIE}={token}; Path=/; HttpOnly; SameSite=Lax; Max-Age={max_age}")

    def start_session(self, conn, user_id):
        token = secrets.token_urlsafe(32)
        conn.execute(
            "INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)",
            (token_hash(token), user_id, int(time.time()) + SESSION_DAYS * 86400),
        )
        conn.execute("DELETE FROM sessions WHERE expires_at < ?", (int(time.time()),))
        return self.session_cookie(token, SESSION_DAYS * 86400)

    # --- routing ---
    def do_GET(self):
        self.route("GET")

    def do_HEAD(self):
        self.route("HEAD")

    def do_POST(self):
        self.route("POST")

    def do_PUT(self):
        self.route("PUT")

    def do_DELETE(self):
        self.route("DELETE")

    def route(self, method):
        url = urlparse(self.path)
        if not url.path.startswith("/api/"):
            if method in ("GET", "HEAD"):
                try:
                    return self.serve_static(url.path)
                except (BrokenPipeError, ConnectionResetError):
                    return
            return self.send_json(405, {"error": "Metode tidak didukung"})
        try:
            # perlindungan CSRF: permintaan yang mengubah data wajib membawa header ini
            if method in ("POST", "PUT", "DELETE") and self.headers.get("X-Requested-With") != "RuangTulis":
                raise ApiError(403, "Permintaan ditolak")
            self.api(method, url.path[len("/api/"):].strip("/"), parse_qs(url.query))
        except ApiError as e:
            self.send_json(e.status, {"error": e.message})
        except (BrokenPipeError, ConnectionResetError):
            pass  # browser menutup koneksi (pindah halaman); tidak perlu dicatat
        except Exception as e:  # pragma: no cover
            sys.stderr.write(f"Kesalahan server: {e!r}\n")
            self.send_json(500, {"error": "Terjadi kesalahan di server"})

    # --- berkas statis ---
    def serve_static(self, path):
        rel = path.lstrip("/") or "index.html"
        allowed = rel in STATIC_PAGES or (rel.startswith(STATIC_DIRS) and ".." not in rel and "\\" not in rel)
        full = os.path.normpath(os.path.join(ROOT, rel))
        if not allowed or not full.startswith(ROOT + os.sep) or not os.path.isfile(full):
            return self.send_json(404, {"error": "Tidak ditemukan"})
        st = os.stat(full)
        ctype = mimetypes.guess_type(full)[0] or "application/octet-stream"
        if ctype.startswith("text/") or ctype in ("application/javascript", "application/json"):
            ctype += "; charset=utf-8"
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(st.st_size))
        self.send_header("Last-Modified", formatdate(st.st_mtime, usegmt=True))
        self.send_header("Cache-Control", "no-cache")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        if self.command != "HEAD":
            with open(full, "rb") as f:
                self.wfile.write(f.read())

    # --- API ---
    def api(self, method, path, query):
        parts = path.split("/")
        with _db_lock, db() as conn:
            # status aplikasi & sesi
            if path == "status" and method == "GET":
                has_users = conn.execute("SELECT 1 FROM users LIMIT 1").fetchone() is not None
                settings = get_settings(conn) or {}
                user = self.current_user(conn)
                return self.send_json(200, {
                    "server": True,
                    "needsSetup": not has_users,
                    "allowRegistration": settings.get("allowRegistration", True),
                    "user": public_user(user),
                })

            if path == "setup" and method == "POST":
                if conn.execute("SELECT 1 FROM users LIMIT 1").fetchone():
                    raise ApiError(409, "Admin sudah dibuat")
                data = self.read_json()
                user_id = self.create_user(conn, data, role="admin")
                cookie = self.start_session(conn, user_id)
                return self.send_json(201, {"user": public_user(conn.execute("SELECT * FROM users WHERE id=?", (user_id,)).fetchone())}, [cookie])

            if path == "login" and method == "POST":
                ip = self.client_ip()
                count, since = _login_fail.get(ip, (0, time.time()))
                if count >= 8 and time.time() - since < 300:
                    raise ApiError(429, "Terlalu banyak percobaan. Coba lagi 5 menit lagi.")
                data = self.read_json()
                row = conn.execute("SELECT * FROM users WHERE username = ?", (str(data.get("username", "")).strip().lower(),)).fetchone()
                if not row or not check_password(str(data.get("password", "")), row["pw_salt"], row["pw_hash"]):
                    _login_fail[ip] = (count + 1, since if count else time.time())
                    raise ApiError(401, "Nama pengguna atau kata sandi salah")
                _login_fail.pop(ip, None)
                cookie = self.start_session(conn, row["id"])
                return self.send_json(200, {"user": public_user(row)}, [cookie])

            if path == "logout" and method == "POST":
                token = self.cookie_token()
                if token:
                    conn.execute("DELETE FROM sessions WHERE token_hash = ?", (token_hash(token),))
                return self.send_json(200, {"ok": True}, [self.session_cookie("", 0)])

            if path == "register" and method == "POST":
                settings = get_settings(conn) or {}
                if not settings.get("allowRegistration", True):
                    raise ApiError(403, "Pendaftaran ditutup. Hubungi admin untuk dibuatkan akun.")
                user_id = self.create_user(conn, self.read_json(), role="mahasiswa")
                cookie = self.start_session(conn, user_id)
                return self.send_json(201, {"user": public_user(conn.execute("SELECT * FROM users WHERE id=?", (user_id,)).fetchone())}, [cookie])

            # semua di bawah ini butuh login
            user = self.require_user(conn)

            if path == "me" and method == "PUT":
                data = self.read_json()
                conn.execute("UPDATE users SET name=?, prodi=? WHERE id=?",
                             (str(data.get("name", ""))[:100], str(data.get("prodi", ""))[:100], user["id"]))
                return self.send_json(200, {"user": public_user(conn.execute("SELECT * FROM users WHERE id=?", (user["id"],)).fetchone())})

            if path == "password" and method == "POST":
                data = self.read_json()
                if not check_password(str(data.get("old", "")), user["pw_salt"], user["pw_hash"]):
                    raise ApiError(400, "Kata sandi sekarang salah")
                new = str(data.get("new", ""))
                if len(new) < 6:
                    raise ApiError(400, "Kata sandi baru minimal 6 karakter")
                salt, h = hash_password(new)
                conn.execute("UPDATE users SET pw_salt=?, pw_hash=? WHERE id=?", (salt, h, user["id"]))
                # keluarkan sesi lain
                token = self.cookie_token()
                conn.execute("DELETE FROM sessions WHERE user_id=? AND token_hash != ?", (user["id"], token_hash(token)))
                return self.send_json(200, {"ok": True})

            # pengaturan admin (format, templat, sampul)
            if path == "settings":
                if method == "GET":
                    return self.send_json(200, {"settings": get_settings(conn)})
                if method == "PUT":
                    self.require_user(conn, "admin")
                    data = self.read_json().get("settings")
                    if not isinstance(data, dict):
                        raise ApiError(400, "Pengaturan tidak valid")
                    data.pop("pinHash", None)
                    conn.execute("INSERT INTO settings (key, value) VALUES ('app', ?) "
                                 "ON CONFLICT(key) DO UPDATE SET value = excluded.value", (json.dumps(data, ensure_ascii=False),))
                    return self.send_json(200, {"ok": True})

            # nomor surat berikutnya (per kode per tahun); dikunci agar tidak ada nomor ganda
            if path == "nomor" and method == "POST":
                data = self.read_json()
                kode = str(data.get("kode", "")).strip()
                tahun = data.get("tahun")
                if not KODE_RE.match(kode) or not isinstance(tahun, int) or not 1300 <= tahun <= 2200:
                    raise ApiError(400, "Kode atau tahun surat tidak valid")
                counters = get_counters(conn)
                key = f"{kode}|{tahun}"
                counters[key] = int(counters.get(key, 0)) + 1
                put_counters(conn, counters)
                return self.send_json(200, {"urut": counters[key]})

            # dokumen milik pengguna yang masuk
            if parts[0] == "documents":
                if len(parts) == 1 and method == "GET":
                    rows = conn.execute("SELECT data FROM documents WHERE user_id = ? ORDER BY updated_at DESC", (user["id"],)).fetchall()
                    return self.send_json(200, {"documents": [json.loads(r["data"]) for r in rows]})
                if len(parts) == 2:
                    doc_id = parts[1]
                    if not DOC_ID_RE.match(doc_id):
                        raise ApiError(400, "ID dokumen tidak valid")
                    row = conn.execute("SELECT user_id FROM documents WHERE id = ?", (doc_id,)).fetchone()
                    if row and row["user_id"] != user["id"]:
                        raise ApiError(404, "Dokumen tidak ditemukan")
                    if method == "PUT":
                        doc = self.read_json().get("document")
                        if not isinstance(doc, dict) or doc.get("id") != doc_id:
                            raise ApiError(400, "Dokumen tidak valid")
                        now = int(time.time() * 1000)
                        conn.execute("INSERT INTO documents (id, user_id, data, updated_at) VALUES (?, ?, ?, ?) "
                                     "ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at",
                                     (doc_id, user["id"], json.dumps(doc, ensure_ascii=False), now))
                        return self.send_json(200, {"ok": True})
                    if method == "DELETE":
                        conn.execute("DELETE FROM documents WHERE id = ? AND user_id = ?", (doc_id, user["id"]))
                        return self.send_json(200, {"ok": True})

            # ---- khusus admin ----
            if parts[0] == "admin":
                self.require_user(conn, "admin")
                if parts[1:] == ["users"] and method == "GET":
                    rows = conn.execute(
                        "SELECT u.*, COUNT(d.id) AS docs, MAX(d.updated_at) AS last_edit FROM users u "
                        "LEFT JOIN documents d ON d.user_id = u.id GROUP BY u.id ORDER BY u.role, u.name, u.username").fetchall()
                    return self.send_json(200, {"users": [{**public_user(r), "docs": r["docs"], "lastEdit": r["last_edit"], "createdAt": r["created_at"]} for r in rows]})
                if parts[1:] == ["users"] and method == "POST":
                    data = self.read_json()
                    role = data.get("role") if data.get("role") in ("admin", "mahasiswa") else "mahasiswa"
                    uid = self.create_user(conn, data, role=role)
                    return self.send_json(201, {"user": public_user(conn.execute("SELECT * FROM users WHERE id=?", (uid,)).fetchone())})
                if len(parts) == 3 and parts[1] == "users" and parts[2].isdigit():
                    target = conn.execute("SELECT * FROM users WHERE id = ?", (int(parts[2]),)).fetchone()
                    if not target:
                        raise ApiError(404, "Pengguna tidak ditemukan")
                    admins = conn.execute("SELECT COUNT(*) FROM users WHERE role='admin'").fetchone()[0]
                    if method == "PUT":
                        data = self.read_json()
                        role = data.get("role", target["role"])
                        if role not in ("admin", "mahasiswa"):
                            raise ApiError(400, "Peran tidak valid")
                        if target["role"] == "admin" and role != "admin" and admins <= 1:
                            raise ApiError(400, "Harus ada minimal satu admin")
                        conn.execute("UPDATE users SET name=?, prodi=?, role=? WHERE id=?", (
                            str(data.get("name", target["name"]))[:100],
                            str(data.get("prodi", target["prodi"]))[:100], role, target["id"]))
                        if data.get("password"):
                            if len(str(data["password"])) < 6:
                                raise ApiError(400, "Kata sandi minimal 6 karakter")
                            salt, h = hash_password(str(data["password"]))
                            conn.execute("UPDATE users SET pw_salt=?, pw_hash=? WHERE id=?", (salt, h, target["id"]))
                            conn.execute("DELETE FROM sessions WHERE user_id=?", (target["id"],))
                        return self.send_json(200, {"ok": True})
                    if method == "DELETE":
                        if target["id"] == user["id"]:
                            raise ApiError(400, "Tidak bisa menghapus akun sendiri")
                        if target["role"] == "admin" and admins <= 1:
                            raise ApiError(400, "Harus ada minimal satu admin")
                        conn.execute("DELETE FROM users WHERE id = ?", (target["id"],))
                        return self.send_json(200, {"ok": True})
                if parts[1:] == ["counters"] and method == "GET":
                    return self.send_json(200, {"counters": get_counters(conn)})
                if parts[1:] == ["counters"] and method == "PUT":
                    data = self.read_json().get("counters")
                    if not isinstance(data, dict):
                        raise ApiError(400, "Data penomoran tidak valid")
                    clean = {}
                    for k, v in data.items():
                        kode, _, tahun = str(k).partition("|")
                        if KODE_RE.match(kode) and tahun.isdigit() and isinstance(v, int) and 0 <= v < 10**7:
                            clean[f"{kode}|{tahun}"] = v
                    put_counters(conn, clean)
                    return self.send_json(200, {"ok": True})
                if parts[1:] == ["apply-format"] and method == "POST":
                    body = self.read_json()
                    fmt = body.get("format")
                    if not isinstance(fmt, dict):
                        raise ApiError(400, "Format tidak valid")
                    types, known = body.get("types"), body.get("known")
                    others = bool(body.get("others"))
                    rows = conn.execute("SELECT id, data FROM documents").fetchall()
                    n = 0
                    for r in rows:
                        d = json.loads(r["data"])
                        # hanya surat yang jenisnya memakai pedoman ini (tanpa daftar jenis: semua surat)
                        if isinstance(types, list):
                            t = d.get("type")
                            if not (t in types or (others and isinstance(known, list) and t not in known)):
                                continue
                        d["format"] = fmt
                        d["formatCustom"] = False
                        conn.execute("UPDATE documents SET data = ? WHERE id = ?", (json.dumps(d, ensure_ascii=False), r["id"]))
                        n += 1
                    return self.send_json(200, {"updated": n})

            raise ApiError(404, "Alamat API tidak dikenal")

    def create_user(self, conn, data, role):
        username = str(data.get("username", "")).strip().lower()
        password = str(data.get("password", ""))
        if not USERNAME_RE.match(username):
            raise ApiError(400, "Nama pengguna 3–32 karakter: huruf kecil, angka, titik, garis bawah, atau strip")
        if len(password) < 6:
            raise ApiError(400, "Kata sandi minimal 6 karakter")
        if conn.execute("SELECT 1 FROM users WHERE username = ?", (username,)).fetchone():
            raise ApiError(409, "Nama pengguna sudah dipakai")
        salt, h = hash_password(password)
        cur = conn.execute(
            "INSERT INTO users (username, name, prodi, role, pw_salt, pw_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
            (username, str(data.get("name", ""))[:100].strip(),
             str(data.get("prodi", ""))[:100].strip(), role, salt, h, int(time.time() * 1000)))
        return cur.lastrowid


def lan_addresses():
    ips = set()
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("10.255.255.255", 1))
        ips.add(s.getsockname()[0])
        s.close()
    except OSError:
        pass
    return sorted(ip for ip in ips if not ip.startswith("127."))


def main():
    ap = argparse.ArgumentParser(description="Server Ruang Tulis")
    ap.add_argument("--port", type=int, default=int(os.environ.get("PORT", 8000)))
    ap.add_argument("--host", default="0.0.0.0", help="0.0.0.0 = bisa dibuka dari perangkat lain di jaringan yang sama")
    args = ap.parse_args()
    mimetypes.add_type("application/javascript", ".js")
    mimetypes.add_type("text/css", ".css")
    mimetypes.add_type("font/woff2", ".woff2")
    init_db()
    httpd = ThreadingHTTPServer((args.host, args.port), Handler)
    print(f"Ruang Tulis berjalan di http://localhost:{args.port}")
    if args.host == "0.0.0.0":
        for ip in lan_addresses():
            print(f"Dari perangkat lain di jaringan yang sama: http://{ip}:{args.port}")
    print(f"Database: {DB_PATH}")
    print("Tekan Ctrl+C untuk berhenti.")

    # Muat ulang otomatis bila server.py diperbarui (misalnya oleh sync.bat / git pull)
    restart = threading.Event()
    def watch_self():
        path = os.path.abspath(__file__)
        start = os.path.getmtime(path)
        while not restart.is_set():
            time.sleep(2)
            try:
                if os.path.getmtime(path) != start:
                    print("server.py berubah, menyalakan ulang server...")
                    restart.set()
                    httpd.shutdown()
            except OSError:
                pass
    threading.Thread(target=watch_self, daemon=True).start()

    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nServer dihentikan.")
    finally:
        httpd.server_close()
    if restart.is_set():
        time.sleep(0.5)  # beri waktu berkas selesai ditulis
        os.execv(sys.executable, [sys.executable, os.path.abspath(__file__)] + sys.argv[1:])


if __name__ == "__main__":
    main()
