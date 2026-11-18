"""Serve the versioned OSM atlas independently of the synthetic PostGIS batch."""
import gzip
import json
from functools import lru_cache
from pathlib import Path
from typing import Literal

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse

DATA = Path(__file__).resolve().parents[1] / "data" / "atlas"
router = APIRouter(prefix="/api/v1/atlas", tags=["Geographic route planner"])


@lru_cache(maxsize=1)
def read_routes():
    with gzip.open(DATA / "routes.json.gz", "rt", encoding="utf-8") as stream:
        return json.load(stream)


@lru_cache(maxsize=1)
def read_catalog():
    return json.loads((DATA / "catalog.json").read_text(encoding="utf-8"))


@router.get("")
def catalog():
    return FileResponse(DATA / "catalog.json", media_type="application/json")


@router.get("/basemap")
def basemap():
    return FileResponse(DATA / "basemap.json.gz", media_type="application/json", headers={"Content-Encoding": "gzip"})


@router.get("/relief")
def shaded_relief():
    return FileResponse(DATA / "relief.png", media_type="image/png")


Level = Literal["all", "primary", "college", "lycee"]


@router.get("/nearby/{kind}/{osm_id}")
def nearby_schools(kind: Literal["node"], osm_id: int, level: Level = "all", sector: str | None = None):
    """Rank schools across the atlas or within a named sector. Use 'same' for the origin's sector."""
    origin = f"{kind}/{osm_id}"
    group = read_routes().get(origin)
    if group is None:
        raise HTTPException(404, "Unknown starting place")
    items = [item for item in group["items"] if level == "all" or item["level"] == level]
    scope = {}
    if sector is not None:
        atlas = read_catalog()
        if sector == "same":
            sector_id = next(place.get("area_id") for place in atlas["origins"] if place["id"] == origin)
        else:
            if not any(area["id"] == sector for area in atlas["areas"]):
                raise HTTPException(422, "Unknown school sector")
            sector_id = sector
        school_ids = {school["id"] for school in atlas["schools"]
                      if sector_id is not None and school.get("area_id") == sector_id}
        items = [item for item in items if item["school_id"] in school_ids]
        scope = {"sector_id": sector_id}
    reachable = sum(item["status"] == "ok" for item in items)
    reason = "no_reachable_school" if group["origin_on_network"] else "origin_off_network"
    if sector is not None and not items:
        reason = "no_matching_school"
    return {"origin_id": origin, "level": level, "eligible": len(items), "reachable": reachable,
            "status": "ok" if reachable else "unavailable", "reason": None if reachable else reason,
            "items": items, **scope}


@router.get("/route/{kind}/{osm_id}")
def walking_route(kind: Literal["node"], osm_id: int, level: Level = "college", sector: str | None = None):
    result = nearby_schools(kind, osm_id, level, sector)
    items = result.pop("items")
    if result["reachable"]:
        result.pop("reason")
        closest = {k: v for k, v in items[0].items() if k != "level"}
        result.update(closest)
    return result
