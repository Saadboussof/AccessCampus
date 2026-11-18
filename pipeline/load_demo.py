"""Load, calculate, and publish a synthetic batch in one PostgreSQL transaction."""
import argparse
import json
from pathlib import Path

from psycopg.types.json import Jsonb

from api.db import connect
from pipeline.fixtures import DEMO_DATA, METHOD, ROOT, THRESHOLD_M, read_demo

SQL = ROOT / "sql"
# A transaction-scoped lock serializes initial schema creation and publication.
IMPORT_LOCK = 82291347


def _feature_values(batch, features, *keys):
    for feature in features:
        props = feature["properties"]
        geometry = feature["geometry"]
        yield (batch.lot_id, *(props[key] for key in keys), json.dumps(geometry) if geometry else None)


def load_demo(url: str | None = None, directory: Path = DEMO_DATA) -> dict:
    batch = read_demo(directory)
    with connect(url) as conn, conn.cursor() as cur:
        cur.execute("SELECT pg_advisory_xact_lock(%s)", (IMPORT_LOCK,))
        cur.execute((SQL / "schema.sql").read_text(encoding="utf-8"))
        cur.execute("SELECT fingerprint FROM batch WHERE lot_id = %s", (batch.lot_id,))
        existing = cur.fetchone()
        if existing and existing["fingerprint"] != batch.fingerprint:
            raise ValueError(f"Batch {batch.lot_id} already exists with different inputs. Use a new lot ID.")

        if not existing:
            cur.execute(
                """INSERT INTO batch (lot_id, fingerprint, source_kind, method, threshold_m, manifest)
                   VALUES (%s, %s, 'synthetic', %s, %s, %s)""",
                (batch.lot_id, batch.fingerprint, METHOD, THRESHOLD_M, Jsonb(batch.manifest)),
            )
            cur.executemany(
                """INSERT INTO territory (lot_id, id, name, geom)
                   VALUES (%s, %s, %s, ST_Multi(ST_SetSRID(ST_GeomFromGeoJSON(%s), 4326)))""",
                _feature_values(batch, batch.territories, "id", "name"),
            )
            cur.executemany(
                """INSERT INTO origin (lot_id, id, commune_id, name, geom)
                   VALUES (%s, %s, %s, %s, ST_SetSRID(ST_GeomFromGeoJSON(%s), 4326))""",
                _feature_values(batch, batch.origins, "id", "commune_id", "name"),
            )
            cur.executemany(
                """INSERT INTO school (lot_id, id, commune_id, name, cycle, geom)
                   VALUES (%s, %s, %s, %s, %s, ST_SetSRID(ST_GeomFromGeoJSON(%s), 4326))""",
                _feature_values(batch, batch.schools, "id", "commune_id", "name", "cycle"),
            )
            cur.execute(
                """SELECT p.id FROM (
                       SELECT lot_id, commune_id, id, geom FROM origin WHERE lot_id = %(lot_id)s
                       UNION ALL
                       SELECT lot_id, commune_id, id, geom FROM school WHERE lot_id = %(lot_id)s
                   ) p JOIN territory t ON (p.lot_id, p.commune_id) = (t.lot_id, t.id)
                   WHERE p.geom IS NOT NULL AND
                         (ST_IsEmpty(p.geom) OR NOT ST_Covers(t.geom, p.geom))
                   LIMIT 1""",
                {"lot_id": batch.lot_id},
            )
            invalid = cur.fetchone()
            if invalid:
                raise ValueError(f"Point outside assigned territory: {invalid['id']}")
            cur.execute((SQL / "calculate_proximity.sql").read_text(encoding="utf-8"), (batch.lot_id,))

        cur.execute(
            """INSERT INTO active_batch (singleton, lot_id) VALUES (true, %s)
               ON CONFLICT (singleton) DO UPDATE SET lot_id = EXCLUDED.lot_id""",
            (batch.lot_id,),
        )
        counts = cur.execute(
            """SELECT
                 (SELECT count(*) FROM territory WHERE lot_id = %(id)s) AS territories,
                 (SELECT count(*) FROM origin WHERE lot_id = %(id)s) AS origins,
                 (SELECT count(*) FROM school WHERE lot_id = %(id)s) AS schools,
                 (SELECT count(*) FROM proximity WHERE lot_id = %(id)s) AS measurements""",
            {"id": batch.lot_id},
        ).fetchone()
    return {"lot_id": batch.lot_id, "reused": bool(existing), **counts}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--fixtures", type=Path, default=DEMO_DATA)
    args = parser.parse_args()
    print(json.dumps(load_demo(directory=args.fixtures), indent=2))


if __name__ == "__main__":
    main()
