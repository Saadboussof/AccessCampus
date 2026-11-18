"""Database connection settings shared by the API and importer."""
import os

import psycopg
from psycopg.rows import dict_row

DEFAULT_URL = "postgresql://accesscampus:accesscampus_dev@127.0.0.1:55432/accesscampus"


def database_url() -> str:
    return os.environ.get("DATABASE_URL", DEFAULT_URL)


def connect(url: str | None = None, *, read_only: bool = False):
    conn = psycopg.connect(url or database_url(), row_factory=dict_row, connect_timeout=5)
    conn.read_only = read_only
    return conn
