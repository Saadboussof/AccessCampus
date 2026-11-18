import hashlib
import json

import psycopg
import pytest

from api.db import connect
from pipeline.fixtures import DEMO_DATA, INPUT_FILES
from pipeline.load_demo import load_demo

pytestmark = pytest.mark.integration


def make_fixture(path, lot_id, update_schools):
    manifest = json.loads((DEMO_DATA / "manifest.json").read_bytes())
    manifest["lot_id"] = lot_id
    for name in INPUT_FILES:
        collection = json.loads((DEMO_DATA / name).read_bytes())
        for feature in collection["features"]:
            feature["properties"]["lot_id"] = lot_id
        if name == "schools.geojson":
            update_schools(collection["features"])
            manifest["located_school_count"] = sum(s["geometry"] is not None for s in collection["features"])
        payload = json.dumps(collection, ensure_ascii=False).encode()
        manifest["sha256"][name] = hashlib.sha256(payload).hexdigest()
        (path / name).write_bytes(payload)
    (path / "manifest.json").write_text(json.dumps(manifest), encoding="utf-8")


def test_import_is_idempotent_and_calculates_in_postgis(test_db):
    first = load_demo(test_db)
    second = load_demo(test_db)
    assert (first["reused"], second["reused"]) == (False, True)
    assert (second["territories"], second["origins"], second["schools"], second["measurements"]) == (7, 105, 30, 210)
    with connect(test_db) as db:
        computed = db.execute(
            "SELECT school_id, distance_m FROM proximity WHERE origin_id = 'SYN-ORI-001' AND cycle = 'college'"
        ).fetchone()
        assert computed["school_id"] == "SYN-SCH-003"
        assert computed["distance_m"] == pytest.approx(2119, abs=15)
        equator = db.execute(
            """SELECT ST_Distance('SRID=4326;POINT(0 0)'::geography,
                                  'SRID=4326;POINT(1 0)'::geography, true) AS meters"""
        ).fetchone()
        assert equator["meters"] == pytest.approx(111319.49, abs=0.02)
        assert db.execute("SELECT count(*) AS n FROM batch").fetchone()["n"] == 1


def test_failed_import_keeps_previous_batch_published(test_db, tmp_path):
    load_demo(test_db)
    make_fixture(tmp_path, "demo-invalid-foreign-key",
                 lambda schools: schools[0]["properties"].update(commune_id="UNKNOWN"))
    with pytest.raises(psycopg.errors.ForeignKeyViolation):
        load_demo(test_db, tmp_path)
    with connect(test_db) as db:
        assert db.execute("SELECT lot_id FROM active_batch").fetchone()["lot_id"] == "demo-taounate-v2"
        assert db.execute("SELECT count(*) AS n FROM batch").fetchone()["n"] == 1


def test_changed_content_requires_new_batch_id(test_db, tmp_path):
    load_demo(test_db)
    make_fixture(tmp_path, "demo-taounate-v2", lambda schools: schools[0]["properties"].update(name="Edited school"))
    with pytest.raises(ValueError, match="Use a new lot ID"):
        load_demo(test_db, tmp_path)


def test_missing_destinations_preserve_unknown_metrics(test_db, tmp_path):
    def remove_upper_secondary_points(schools):
        for school in schools:
            if school["properties"]["cycle"] == "lycee":
                school["geometry"] = None

    load_demo(test_db)
    make_fixture(tmp_path, "demo-no-upper-points", remove_upper_secondary_points)
    assert load_demo(test_db, tmp_path)["measurements"] == 210
    with connect(test_db) as db:
        row = db.execute(
            """SELECT site_count, origin_count, measured_origin_count, median_distance_m
               FROM commune_indicator WHERE lot_id = 'demo-no-upper-points'
                   AND commune_id = 'PILOT-01' AND cycle = 'lycee'"""
        ).fetchone()
        assert row == {"site_count": 1, "origin_count": 15, "measured_origin_count": 0, "median_distance_m": None}
        assert db.execute("SELECT lot_id FROM active_batch").fetchone()["lot_id"] == "demo-no-upper-points"
