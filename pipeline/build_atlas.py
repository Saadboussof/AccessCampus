"""Convert local OSM map extracts into the offline basemap, catalog and walking routes."""
import argparse
import gzip
import json
import unicodedata
from collections import Counter
from pathlib import Path

from pipeline.walking import RoadNetwork, blocks_foot, directions, metres, routes_for_origin
from pipeline.osm_extract import BOUNDS, capture, elements

ROOT = Path(__file__).resolve().parents[1]
# Named OSM places used to group both starting points and schools into sectors.
AREA_CENTERS = {"node/843853080", "node/1944771661", "node/2011310999", "node/2011311000",
                "node/2011142771", "node/860435190", "node/2011143320"}
SETTLEMENTS = {"town", "village", "hamlet", "suburb", "neighbourhood", "quarter"}
LAND = {"forest", "orchard", "meadow", "farmland", "grass", "residential", "industrial", "cemetery", "park", "scrub", "wood", "water"}


def inside(p):
    return BOUNDS[0] <= p[0] <= BOUNDS[2] and BOUNDS[1] <= p[1] <= BOUNDS[3]


def name(tags):
    return next((tags[k] for k in ("name:en", "name:fr", "int_name", "name", "name:ar") if tags.get(k)), "")


def classify(tags):
    isced = tags.get("isced:level", "").strip()
    if isced in {"1","2","3"}:
        return {"1":"primary","2":"college","3":"lycee"}[isced]
    values = " ".join(tags.get(k, "") for k in ("name", "name:fr", "name:en", "name:ar", "school", "school:level"))
    words = "".join(c for c in unicodedata.normalize("NFKD", values.lower()) if not unicodedata.combining(c))
    if any(w in words for w in ("college", "collegial", "إعداد", "اعداد", "lower_secondary")):
        return "college"
    if any(w in words for w in ("lycee", "تاهيلي", "upper_secondary")):
        return "lycee"
    if any(w in words for w in ("primaire", "primary", "ابتدا")):
        return "primary"
    return "unknown"


def shape_points(e):
    if e["type"] == "node":
        return [[e["lon"], e["lat"]]]
    if e["type"] == "relation":
        rings = [m.get("geometry", []) for m in e.get("members", []) if m.get("role") == "outer"]
        geom = max(rings, key=len, default=[])
    else:
        geom = e.get("geometry", [])
    return [[p["lon"], p["lat"]] for p in geom if p]


def record(e, tags, points):
    body = points[:-1] if len(points) > 1 and points[0] == points[-1] else points
    point = [round(sum(p[i] for p in body) / len(body), 6) for i in range(2)]
    return {"id": f"{e['type']}/{e['id']}", "name": name(tags) or f"Unnamed school ({e['id']})", "point": point}


def encloses(ring, point):
    x, y = point
    within = False
    for (x1, y1), (x2, y2) in zip(ring, ring[1:]):
        if (y1 > y) != (y2 > y) and x < (x2-x1)*(y-y1)/(y2-y1) + x1:
            within = not within
    return within


def write_json(path, data):
    raw = json.dumps(data, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode()
    if path.suffix == ".gz":
        raw = gzip.compress(raw, compresslevel=9, mtime=0)
    path.write_bytes(raw)


def build(source, output):
    files = capture(source)
    records = elements(source, files)
    coords, edges, features, origins, schools, campuses = {}, {}, [], [], [], []
    blocked = {e["id"] for e in records if e["type"] == "node" and
               (blocks_foot(e.get("tags", {})) or e.get("tags", {}).get("barrier") in {"wall", "fence", "retaining_wall"})}
    for e in records:
        tags, points = e.get("tags", {}), shape_points(e)
        if not points:
            continue
        level = classify(tags) if tags.get("amenity") in {"school", "college"} else "unknown"
        eligible_site = tags.get("amenity") == "school" or (tags.get("amenity") == "college" and level in {"college", "lycee"})
        if eligible_site and "ofppt" not in name(tags).casefold():
            school = record(e, tags, points)
            if inside(school["point"]):
                school["level"] = level
                if e["type"] == "node":
                    schools.append(school)
                else:
                    campuses.append((school, points))
        if e["type"] == "node" and tags.get("place") in SETTLEMENTS and name(tags) and inside(points[0]):
            origins.append(dict(record(e, tags, points), kind=tags["place"]))
        if e["type"] != "way":
            continue
        highway = tags.get("highway")
        land = tags.get("landuse") or tags.get("natural")
        closed = points[0] == points[-1] and len(points) > 3
        kind = None
        if highway and tags.get("area") != "yes":
            kind = "road:" + highway
            forward, backward = directions(tags)
            if forward or backward:
                ids = e["nodes"]
                for i, (a, b) in enumerate(zip(ids, ids[1:])):
                    if a == b or a in blocked or b in blocked or not inside(points[i]) or not inside(points[i+1]):
                        continue
                    coords[a], coords[b] = points[i], points[i+1]
                    key = (min(a, b), max(a, b))
                    direct = (forward, backward) if a < b else (backward, forward)
                    old = edges.get(key, (False, False))
                    edges[key] = (old[0] or direct[0], old[1] or direct[1])
        elif closed and tags.get("building") and tags["building"] != "no":
            kind = "building"
        elif closed and land in LAND:
            kind = land
        elif tags.get("waterway") in {"river", "stream", "canal", "ditch"}:
            kind = "waterway"
        if kind and len(points) >= 2:
            features.append([kind, tags.get("ref") or name(tags), [[round(x, 6), round(y, 6)] for x, y in points]])
    if not (origins and schools and edges):
        raise ValueError("The extract needs settlements, schools and walkable roads.")
    point_sites = list(schools)
    for campus, ring in campuses:
        if not any(encloses(ring, site["point"]) for site in point_sites):
            schools.append(campus)
    origins.sort(key=lambda p: (p["name"].casefold(), p["id"]))
    schools.sort(key=lambda p: (p["name"].casefold(), p["id"]))
    areas = [p for p in origins if p["id"] in AREA_CENTERS]
    for place in origins + schools:
        place["area_id"] = min(areas, key=lambda a: (metres(place["point"], a["point"]), a["id"]))["id"] if areas else None
    network = RoadNetwork(coords, edges)
    anchors = {p["id"]: network.attach(p["point"]) for p in origins + schools}
    graph = network.adjacency()
    routes = {p["id"]: routes_for_origin(network, graph, p, schools, anchors) for p in origins}
    # Prefer a village with a short, legible lower-secondary journey on the first visit.
    lower_distances = {key: next((r["distance_m"] for r in group["items"]
                                   if r["level"] == "college" and r["status"] == "ok"), None)
                       for key, group in routes.items()}
    available = [p for p in origins if lower_distances[p["id"]] is not None]
    default = min(available, key=lambda p: (p["kind"] != "village", abs(lower_distances[p["id"]] - 2200), p["id"])) if available else origins[0]
    snapshot = max(item["retrieved"] for item in files)
    catalog = {"snapshot": snapshot, "bounds": BOUNDS, "sources": files,
               "source": "OpenStreetMap contributors", "license": "ODbL 1.0",
               "areas": [{"id": a["id"], "name": a["name"]} for a in areas],
               "default_origin": default["id"], "origins": origins, "schools": schools,
               "road_segments": len(edges), "map_features": len(features)}
    output.mkdir(exist_ok=True, parents=True)
    write_json(output / "catalog.json", catalog)
    write_json(output / "basemap.json.gz", features)
    write_json(output / "routes.json.gz", routes)
    print(f"{snapshot} | {len(origins)} origins, {len(schools)} schools, {len(edges)} walkable segments, {len(features)} map features")
    print("School levels", Counter(s["level"] for s in schools))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("--output", type=Path, default=ROOT / "data" / "atlas")
    args = parser.parse_args()
    build(args.source, args.output)
