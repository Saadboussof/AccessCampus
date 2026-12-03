"""Read-only API for the active AccessCampus demo and its versioned results."""
from collections.abc import Iterator
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated, Literal

import psycopg
from fastapi import Depends, FastAPI, HTTPException, Query
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from api.db import connect
from api.atlas import read_catalog, router as atlas_router
from api.atlas_network import shortest_tree

Cycle = Literal["college", "lycee"]
LotId = Annotated[str | None, Query(max_length=100)]
FilterId = Annotated[str | None, Query(max_length=80)]
WEB_DIST = Path(__file__).resolve().parents[1] / "web" / "dist"


def _batch(db, lot_id: str | None = None) -> dict:
    if lot_id is None:
        selector = "SELECT lot_id FROM active_batch WHERE singleton"
        query = f"SELECT * FROM batch WHERE lot_id = ({selector})"
        value = db.execute(query).fetchone()
    else:
        value = db.execute("SELECT * FROM batch WHERE lot_id = %s", (lot_id,)).fetchone()
    if value is None:
        raise HTTPException(404 if lot_id else 503, "Batch not found" if lot_id else "No published batch")
    return value


def _feature_collection(rows: list[dict]) -> dict:
    return {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "id": row["id"],
                "geometry": row["geometry"],
                "properties": {key: value for key, value in row.items() if key != "geometry"},
            }
            for row in rows
        ],
    }


def create_app(database: str | None = None, web_dir: Path = WEB_DIST) -> FastAPI:
    @asynccontextmanager
    async def lifespan(_app):
        # Load the provincial graph once before the server accepts concurrent searches.
        shortest_tree(read_catalog()["default_origin"])
        yield

    app = FastAPI(
        lifespan=lifespan,
        title="AccessCampus",
        version="0.1.0",
        description="Itinéraires à pied dans la province de Taounate et analyse de démonstration sous PostGIS.",
    )
    app.include_router(atlas_router)

    def get_db() -> Iterator[psycopg.Connection]:
        try:
            conn = connect(database, read_only=True)
        except psycopg.OperationalError as error:
            raise HTTPException(503, "The database is unavailable.") from error
        with conn:
            yield conn

    @app.get("/healthz", include_in_schema=False)
    def health(db=Depends(get_db)):
        value = _batch(db)
        return {"status": "ok", "lot_id": value["lot_id"]}

    @app.get("/api/v1/batches/active")
    def active_batch(db=Depends(get_db)):
        row = _batch(db)
        manifest = row["manifest"]
        return {
            "lot_id": row["lot_id"], "source_kind": row["source_kind"], "method": row["method"],
            "threshold_m": row["threshold_m"], "published_at": row["published_at"],
            "territory_label": "Taounate pilot", "prepared_date": manifest.get("generated_for"),
            "origin_count": manifest["origin_count"], "school_count": manifest["school_count"],
            "located_school_count": manifest["located_school_count"],
            "warning": "Simulated locations and school records. Real access remains unverified.",
        }

    @app.get("/api/v1/territories")
    def territories(lot_id: LotId = None, db=Depends(get_db)):
        batch = _batch(db, lot_id)["lot_id"]
        rows = db.execute(
            """SELECT id, name, lot_id, ST_AsGeoJSON(geom, 8)::jsonb AS geometry
               FROM territory WHERE lot_id = %s ORDER BY id""", (batch,)
        ).fetchall()
        return _feature_collection(rows)

    @app.get("/api/v1/origins")
    def origins(commune_id: FilterId = None, lot_id: LotId = None, db=Depends(get_db)):
        batch = _batch(db, lot_id)["lot_id"]
        rows = db.execute(
            """SELECT id, name, lot_id, commune_id, ST_AsGeoJSON(geom, 8)::jsonb AS geometry
               FROM origin WHERE lot_id = %(lot)s AND
                   (%(commune)s::text IS NULL OR commune_id = %(commune)s)
               ORDER BY id""", {"lot": batch, "commune": commune_id},
        ).fetchall()
        return _feature_collection(rows)

    @app.get("/api/v1/schools")
    def schools(
        cycle: Cycle | None = None,
        commune_id: FilterId = None,
        origin_id: FilterId = None,
        q: Annotated[str, Query(max_length=100)] = "",
        limit: Annotated[int, Query(ge=1, le=200)] = 100,
        offset: Annotated[int, Query(ge=0, le=10000)] = 0,
        lot_id: LotId = None,
        db=Depends(get_db),
    ):
        batch = _batch(db, lot_id)["lot_id"]
        params = {"lot": batch, "cycle": cycle, "commune": commune_id, "q": q.strip(),
                  "limit": limit, "offset": offset}
        params["origin"] = origin_id
        distance_column = ""
        order = "id"
        if origin_id is not None:
            if not db.execute("SELECT 1 FROM origin WHERE lot_id = %(lot)s AND id = %(origin)s", params).fetchone():
                raise HTTPException(404, "Origin not found")
            distance_column = """, ST_Distance(geom::geography, (SELECT geom::geography FROM origin
                WHERE lot_id = %(lot)s AND id = %(origin)s), true) AS distance_m"""
            order = "distance_m NULLS LAST, id"
        predicate = """lot_id = %(lot)s
                AND (%(cycle)s::text IS NULL OR cycle = %(cycle)s)
                AND (%(commune)s::text IS NULL OR commune_id = %(commune)s)
                AND (
                    strpos(lower(name || ' ' || id), lower(%(q)s)) > 0 OR
                    strpos(translate(lower(CASE
                        WHEN name = 'College fictif sans position' THEN 'Collège sans coordonnées'
                        WHEN name = 'Lycee fictif sans position' THEN 'Lycée sans coordonnées'
                        ELSE replace(name, 'Etablissement fictif ', 'Établissement de démonstration ')
                    END), 'éè', 'ee'), translate(lower(%(q)s), 'éè', 'ee')) > 0 OR
                    strpos(lower(CASE
                        WHEN name = 'College fictif sans position' THEN 'Lower secondary school without coordinates'
                        WHEN name = 'Lycee fictif sans position' THEN 'Upper secondary school without coordinates'
                        ELSE replace(name, 'Etablissement fictif ', 'Demo school ')
                    END), lower(%(q)s)) > 0
                )"""
        counts = db.execute(
            f"SELECT count(*) AS total, count(geom) AS located FROM school WHERE {predicate}", params
        ).fetchone()
        rows = db.execute(
            f"""SELECT id, name, lot_id, commune_id, cycle, ST_AsGeoJSON(geom, 8)::jsonb AS geometry
                {distance_column} FROM school WHERE {predicate} ORDER BY {order} LIMIT %(limit)s OFFSET %(offset)s""",
            params,
        ).fetchall()
        return {"lot_id": batch, **counts, "limit": limit, "offset": offset, "items": rows}

    @app.get("/api/v1/schools/{school_id}")
    def school(school_id: str, lot_id: LotId = None, db=Depends(get_db)):
        batch = _batch(db, lot_id)["lot_id"]
        row = db.execute(
            """SELECT id, name, lot_id, commune_id, cycle, ST_AsGeoJSON(geom, 8)::jsonb AS geometry
               FROM school WHERE lot_id = %s AND id = %s""", (batch, school_id),
        ).fetchone()
        if row is None:
            raise HTTPException(404, "School not found")
        return row

    @app.get("/api/v1/proximity/{origin_id}")
    def proximity(origin_id: str, cycle: Cycle, lot_id: LotId = None, db=Depends(get_db)):
        batch = _batch(db, lot_id)
        row = db.execute(
            """SELECT p.origin_id, p.cycle, p.lot_id, p.school_id, p.distance_m,
                      s.name AS school_name, s.commune_id AS school_commune_id,
                      ST_AsGeoJSON(s.geom, 8)::jsonb AS school_geometry
               FROM proximity p
               LEFT JOIN school s ON (s.lot_id, s.id) = (p.lot_id, p.school_id)
               WHERE p.lot_id = %s AND p.origin_id = %s AND p.cycle = %s""",
            (batch["lot_id"], origin_id, cycle),
        ).fetchone()
        if row is None:
            raise HTTPException(404, "Origin not found")
        distance = row["distance_m"]
        threshold = batch["threshold_m"]
        return {
            **row, "method": batch["method"], "threshold_m": threshold, "unit": "m",
            "within_threshold_demo": None if distance is None else distance <= threshold,
            "measurement_status": "no_observed_destination" if distance is None else "measured_demo",
            "territorial_decision_status": "indeterminate_real_world",
        }

    @app.get("/api/v1/indicators")
    def indicators(
        cycle: Cycle | None = None,
        commune_id: FilterId = None,
        lot_id: LotId = None,
        db=Depends(get_db),
    ):
        batch = _batch(db, lot_id)
        items = db.execute(
            """SELECT * FROM commune_indicator
               WHERE lot_id = %(lot)s AND (%(cycle)s::text IS NULL OR cycle = %(cycle)s)
                   AND (%(commune)s::text IS NULL OR commune_id = %(commune)s)
               ORDER BY commune_id, cycle""",
            {"lot": batch["lot_id"], "cycle": cycle, "commune": commune_id},
        ).fetchall()
        return {
            "lot_id": batch["lot_id"], "source_kind": batch["source_kind"],
            "method": batch["method"], "threshold_m": batch["threshold_m"], "items": items,
        }

    if web_dir.is_dir():
        @app.get("/", include_in_schema=False)
        def dashboard():
            return FileResponse(web_dir / "index.html", headers={"Cache-Control": "no-store"})

        app.mount("/", StaticFiles(directory=web_dir, html=True), name="dashboard")
    else:
        @app.get("/", include_in_schema=False)
        def unbuilt_dashboard():
            return JSONResponse({
                "message": "Run npm ci and npm run build in web/ to build the dashboard.",
                "api_docs": "/docs",
            })

    return app


app = create_app()
