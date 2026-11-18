import os
from uuid import uuid4

import psycopg
import pytest
from psycopg import sql
from psycopg.conninfo import make_conninfo

from api.db import connect


@pytest.fixture
def test_db():
    """Use a disposable schema in the configured test database."""
    base_url = os.environ.get("TEST_DATABASE_URL")
    if not base_url:
        pytest.skip("Set TEST_DATABASE_URL to run PostGIS integration tests.")
    schema = f"ac_test_{uuid4().hex}"
    with connect(base_url) as conn:
        conn.execute("CREATE EXTENSION IF NOT EXISTS postgis WITH SCHEMA public")
        conn.execute(sql.SQL("CREATE SCHEMA {}").format(sql.Identifier(schema)))
    try:
        yield make_conninfo(base_url, options=f"-c search_path={schema},public")
    finally:
        with psycopg.connect(base_url) as conn:
            conn.execute(sql.SQL("DROP SCHEMA {} CASCADE").format(sql.Identifier(schema)))
