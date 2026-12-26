"""One benchmark = one new PostgreSQL cluster, HTTP socket and temporary credential."""

import os
import secrets
import shlex
import socket
import subprocess
import sys
import tempfile
import time
from contextlib import contextmanager
from pathlib import Path

import httpx
import psycopg2
from sqlalchemy.engine import URL

from benchmark_database import BACKEND_DIR, POSTGRES_BENCHMARK_DATABASE, PROJECT_ROOT
from station_dataset import ACCOUNTS, user_name

OUTPUT = PROJECT_ROOT / ".local-preview/full-20261226/station-load"
PG_PORT = 56988  # socket filename only; PostgreSQL has no TCP listener


def database_url(work):
    return URL.create(
        "postgresql+psycopg2",
        username="station",
        database=POSTGRES_BENCHMARK_DATABASE,
        query={"host": str(work), "port": str(PG_PORT)},
    ).render_as_string(hide_password=False)


def environment(work):
    # No inherited business URLs, integration credentials, proxies, .env or shared RSA key.
    return {
        "PATH": os.environ["PATH"],
        "HOME": str(work),
        "TMPDIR": str(work),
        "PYTHONPATH": os.pathsep.join([str(BACKEND_DIR), str(Path(__file__).resolve().parent)]),
        "LD_LIBRARY_PATH": os.getenv("LD_LIBRARY_PATH", ""),
        "DATABASE_URL": database_url(work),
        "SECRET_KEY": secrets.token_urlsafe(48),
        "TRANSPORT_RSA_KEY_FILE": str(work / "transport.pem"),
        "ENVIRONMENT": "development",
        "AUTO_CREATE_SCHEMA": "false",
        "SCHEDULER_ENABLED": "false",
        "REDIS_URL": "",
        "OPENBLAS_NUM_THREADS": "1",
        "OMP_NUM_THREADS": "1",
    }


@contextmanager
def cluster(pg_bin, work, env):
    # initdb creates the data directory underneath a private, unique 0700 parent.
    if len(os.fsencode(work / f".s.PGSQL.{PG_PORT}")) > 107:
        raise ValueError("Checkout path is too long for a Unix-domain socket")
    data = work / "pgdata"

    def run(program, *args):
        subprocess.run([pg_bin / program, "-D", data, *args], cwd=work, check=True, env=env, stdout=subprocess.DEVNULL)

    run(
        "initdb",
        "-U",
        "station",
        "--no-sync",
        "--auth-local=trust",
        "--auth-host=reject",
        "--locale=C",
        "--encoding=UTF8",
    )
    options = shlex.join(
        [
            "-h",
            "",
            "-k",
            str(work),
            "-p",
            str(PG_PORT),
            "-c",
            "max_connections=32",
            "-c",
            "shared_buffers=32MB",
            "-c",
            "jit=off",
        ]
    )
    run("pg_ctl", "-o", options, "-l", str(work / "postgres.log"), "-w", "start")
    try:
        conn = psycopg2.connect(host=str(work), port=PG_PORT, dbname="postgres", user="station", connect_timeout=5)
        try:
            conn.autocommit = True
            with conn.cursor() as cursor:
                cursor.execute("SHOW listen_addresses")
                if cursor.fetchone()[0]:
                    raise RuntimeError("PostgreSQL must be socket-only")
                cursor.execute("CREATE DATABASE hoimsystem_benchmark")
                yield cursor
        finally:
            conn.close()
    finally:
        run("pg_ctl", "-m", "fast", "-w", "stop")


def login(origin, server, password):
    with httpx.Client(base_url=origin, timeout=15, trust_env=False) as client:
        deadline = time.monotonic() + 120
        while server.poll() is None and time.monotonic() < deadline:
            try:
                if client.post("/api/test", json={}).json().get("data") == "ok":
                    break
            except httpx.TransportError:
                pass
            time.sleep(0.25)
        else:
            raise RuntimeError("Private API failed to start")
        tokens = {}
        for role in ACCOUNTS:
            response = client.post("/api/login", json={"username": user_name(role), "password": password})
            if response.status_code != 200 or response.json().get("code") != 200:
                raise RuntimeError(f"Login failed for synthetic account {role}")
            tokens[role] = response.json()["data"]["accesstoken"]
        return tokens


@contextmanager
def runtime(pg_bin):
    OUTPUT.mkdir(mode=0o700, parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(dir=OUTPUT, prefix="") as folder:
        work = Path(folder)
        env = environment(work)
        with cluster(pg_bin.resolve(), work, env) as cursor, socket.socket() as sock:
            password = secrets.token_urlsafe(24)
            setup = """from app.database import SessionLocal
from station_dataset import populate
import sys
with SessionLocal() as db:
    populate(db, sys.stdin.read())
"""
            subprocess.run([sys.executable, "-c", setup], env=env, cwd=work, input=password, text=True, check=True)
            # Inherited descriptors can lose Uvicorn's TCP defaults. Prevent a
            # delayed ACK between headers and body from inflating keepalive times.
            sock.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
            sock.bind(("127.0.0.1", 0))
            origin = "http://127.0.0.1:" + str(sock.getsockname()[1])
            command = [
                sys.executable,
                "-m",
                "uvicorn",
                "app.main:app",
                "--fd",
                str(sock.fileno()),
                "--no-access-log",
                "--log-level",
                "warning",
                "--workers",
                "1",
            ]
            server = subprocess.Popen(command, cwd=work, env=env, pass_fds=(sock.fileno(),))
            try:
                tokens = login(origin, server, password)
                yield origin, tokens, cursor, server.pid
            finally:
                if server.poll() is None:
                    server.terminate()
                    try:
                        server.wait(timeout=20)
                    except subprocess.TimeoutExpired:
                        server.kill()
                        server.wait()
