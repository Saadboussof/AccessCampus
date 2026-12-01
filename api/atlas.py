"""Serve the local Taounate commune atlas, school registry and pedestrian network."""
import json
from functools import lru_cache
from typing import Literal

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse

from api.atlas_network import DATA, results

router = APIRouter(prefix="/api/v1/atlas", tags=["Geographic route planner"])
Level = Literal["all", "primary", "college", "lycee"]


@lru_cache(maxsize=1)
def read_catalog():
    return json.loads((DATA / "catalog.json").read_bytes())


@router.get("")
def catalog():
    return FileResponse(DATA / "catalog.json", media_type="application/json")


@router.get("/communes")
def communes():
    return FileResponse(DATA / "communes.geojson", media_type="application/geo+json")


@router.get("/directory")
def directory():
    return FileResponse(DATA / "directory.json", media_type="application/json")


@router.get("/basemap")
def basemap():
    return FileResponse(DATA / "basemap.json.gz", media_type="application/json", headers={"Content-Encoding": "gzip"})


@router.get("/relief")
def shaded_relief():
    return FileResponse(DATA / "relief.png", media_type="image/png")


@router.get("/nearby/{kind}/{osm_id}")
def nearby_schools(kind: Literal["node"], osm_id: int, level: Level = "all", sector: str | None = None,
                   geometry: bool = True, school_id: str | None = None):
    atlas = read_catalog()
    origin_id = f"{kind}/{osm_id}"
    origin = next((p for p in atlas["origins"] if p["id"] == origin_id), None)
    if not origin:
        raise HTTPException(404, "Unknown starting place")
    schools = [s for s in atlas["schools"] if level == "all" or s["level"] == level]
    scope = {}
    if sector is not None:
        code = origin["area_id"] if sector == "same" else atlas["sector_aliases"].get(sector, sector)
        if code not in {a["id"] for a in atlas["areas"]}:
            raise HTTPException(422, "Unknown school sector")
        schools = [s for s in schools if s["area_id"] == code]
        scope = {"sector_id": code}
    if school_id is not None:
        schools = [s for s in schools if s["id"] == school_id]
    items, on_network = results(origin_id, schools, geometry)
    reachable = sum(item["status"] == "ok" for item in items)
    reason = "no_matching_school" if not items else "no_reachable_school" if on_network else "origin_off_network"
    return {"origin_id": origin_id, "level": level, "eligible": len(items), "reachable": reachable,
            "status": "ok" if reachable else "unavailable", "reason": None if reachable else reason,
            "items": items, **scope}


@router.get("/route/{kind}/{osm_id}")
def walking_route(kind: Literal["node"], osm_id: int, level: Level = "college", sector: str | None = None):
    result = nearby_schools(kind, osm_id, level, sector, geometry=False)
    items = result.pop("items")
    if result["reachable"]:
        result.pop("reason")
        best = nearby_schools(kind, osm_id, level, sector, school_id=items[0]["school_id"])["items"][0]
        result.update({k: v for k, v in best.items() if k != "level"})
    return result
