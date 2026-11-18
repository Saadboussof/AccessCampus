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
def nearby_schools(kind: Literal["node"], osm_id: int, level: Level = "all"):
    origin = f"{kind}/{osm_id}"
    group = read_routes().get(origin)
    if group is None:
        raise HTTPException(404, "Unknown starting place")
    items = [item for item in group["items"] if level == "all" or item["level"] == level]
    reachable = sum(item["status"] == "ok" for item in items)
    reason = "no_reachable_school" if group["origin_on_network"] else "origin_off_network"
    return {"origin_id": origin, "level": level, "eligible": len(items), "reachable": reachable,
            "status": "ok" if reachable else "unavailable", "reason": None if reachable else reason,
            "items": items}


@router.get("/route/{kind}/{osm_id}")
def walking_route(kind: Literal["node"], osm_id: int, level: Level = "college"):
    result = nearby_schools(kind, osm_id, level)
    items = result.pop("items")
    if result["reachable"]:
        result.pop("reason")
        closest = {k: v for k, v in items[0].items() if k != "level"}
        result.update(closest)
    return result
