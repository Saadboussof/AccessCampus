"""Prepare Taounate's official directory, municipal polygons and a regional OSM extract."""
import argparse
import hashlib
import json
import unicodedata
from pathlib import Path

from openpyxl import load_workbook

from pipeline.build_atlas import SETTLEMENTS, classify, name, write_json
from pipeline.walking import blocks_foot, directions

PROVINCE = "03.531."
GEOMETRY_URL = "https://communes.pages.dev/data/v1/geometry/03.geojson"
PBF_URL = "https://download.geofabrik.de/africa/morocco/morocco-261130.osm.pbf"
MENPS = "https://data.gov.ma/data/fr/dataset/"
BOOKS = {
    "primary": ("4de8f7dc-c536-44e8-93a8-3efd2aca2c52/resource/f98bdb47-19a8-4f4d-8407-ae08b56305d5", "etablissements_publics_primaire_juillet-2026.xlsx"),
    "college": ("93f014c7-2b83-4fe9-b06b-48364bc8e8e8/resource/e13f4f7f-054e-4186-8197-bccf1bb251d2", "etablissements_publics_collegial_juillet-2026.xlsx"),
    "lycee": ("17805f1b-6d88-41d5-ace9-bf0e4007e51f/resource/3ce45071-bbb1-49b4-b8b3-00065c3a0f2e", "etablissement_publics_qualifiant_juillet-2026.xlsx"),
}
# The ministry and HCP use different spellings for these communes.
ALIASES = {"ghafsai": "rhafsai", "ouartzagh": "ourtzarh", "sidiyahyabnizeroual": "sidiyahiabnizeroual"}


def norm(value):
    return "".join(c for c in unicodedata.normalize("NFKD", value.casefold()) if c.isalnum())


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def directory(cache, boundaries):
    codes = {norm(f["properties"]["name_fr"]): f["properties"]["code"] for f in boundaries}
    rows, sources = [], []
    for level, (resource, filename) in BOOKS.items():
        path = cache / filename
        sources.append({"level": level, "url": MENPS + resource + "/download/" + filename, "sha256": digest(path)})
        book = load_workbook(path, read_only=True, data_only=True)
        try:
            values = iter(book.active.values)
            if tuple(next(values)[:7]) != ("NOM_ETABL", "NOM_ETABA", "AdresseL", "AdresseA", "LL_COM", "LL_PROV", "LL_REG"):
                raise ValueError("Unexpected ministry workbook schema: " + filename)
            for number, row in enumerate(values, 2):
                if norm(str(row[5])) != "provincetaounate":
                    continue
                school, arabic, address, _, commune = [(x or "").strip() for x in row[:5]]
                key = norm(commune.replace("(Mun.)", ""))
                rows.append({"id": f"menps-{level}-{number}", "name": school, "name_ar": arabic, "address": address,
                             "level": level, "area_id": codes[ALIASES.get(key, key)], "source_row": number})
        finally:
            book.close()
    if set(codes.values()) != {r["area_id"] for r in rows}:
        raise ValueError("Review the registry's commune coverage.")
    return rows, sources


def extract(cache):
    import osmium
    from shapely.geometry import Point, Polygon, shape
    from shapely.strtree import STRtree

    boundaries = [f for f in json.loads((cache / "03.geojson").read_bytes())["features"]
                  if f["properties"]["code"].startswith(PROVINCE)]
    geometries = [shape(f["geometry"]) for f in boundaries]
    index = STRtree(geometries)
    for f, geometry in zip(boundaries, geometries):
        f["id"] = f["properties"]["code"]
        f["properties"]["label_point"] = list(geometry.representative_point().coords[0])
    registry, sources = directory(cache, boundaries)
    # Keep a buffer around the province so that a walk can cross a commune or provincial edge.
    west, south = [min(g.bounds[i] for g in geometries) - 0.06 for i in (0, 1)]
    east, north = [max(g.bounds[i] for g in geometries) + 0.06 for i in (2, 3)]

    def inside(x, y):
        return west <= x <= east and south <= y <= north

    def commune(point):
        matches = index.query(Point(point), predicate="intersects")
        return min((boundaries[i]["id"] for i in matches), default=None)

    sites, origins, blocked, roads = [], [], [], []
    pbf = cache / "morocco.osm.pbf"
    processor = osmium.FileProcessor(str(pbf)).with_locations("sparse_mem_array")
    processor = processor.with_filter(osmium.filter.KeyFilter("place", "amenity", "building", "highway", "barrier", "access", "foot"))
    for o in processor:
        if o.is_relation():
            continue
        node = o.is_node()
        if node:
            x, y = o.location.lon, o.location.lat
        elif len(o.nodes) and o.nodes[0].location.valid():
            x, y = o.nodes[0].location.lon, o.nodes[0].location.lat
        else:
            continue
        if not inside(x, y):
            continue
        tags = dict(o.tags)
        if node and (blocks_foot(tags) or tags.get("barrier") in {"wall", "fence", "retaining_wall"}):
            blocked.append(o.id)
        if not node and tags.get("highway"):
            forward, backward = directions(tags)
            if forward or backward:
                coords = [[n.ref, round(n.lon, 6), round(n.lat, 6)] for n in o.nodes if n.location.valid()]
                if len(coords) > 1:
                    roads.append([forward, backward, tags["highway"], tags.get("ref") or "", coords])
        site = tags.get("amenity") in {"school","college"} or (tags.get("building") == "school" and name(tags))
        origin = node and tags.get("place") in SETTLEMENTS and name(tags)
        if not site and not origin:
            continue
        geom = None
        if not node:
            coords = [(n.lon, n.lat) for n in o.nodes if n.location.valid()]
            if len(coords) < 4 or coords[0] != coords[-1]:
                continue
            geom = Polygon(coords)
            x, y = geom.representative_point().coords[0]
        point = [round(x, 6), round(y, 6)]
        territory = commune(point)
        if not territory:
            continue
        oid = ("node/" if node else "way/") + str(o.id)
        record = {"id": oid, "point": point, "area_id": territory, "name": name(tags)}
        if origin:
            origins.append({**record, "kind": tags["place"]})
        if site:
            level = classify(tags)
            if tags.get("amenity") == "college" and level not in {"college", "lycee"}:
                continue
            if any(token in norm(record["name"]) for token in ("ofppt", "formationprofessionnelle", "maternelle")):
                continue
            record["name"] = record["name"] or f"Unnamed school ({o.id})"
            record["names"] = sorted({tags[k] for k in ("name","name:ar","name:fr","name:en","alt_name") if tags.get(k)})
            sites.append(({**record, "level": level}, geom))
    # Collapse duplicate point/building representations inside the same campus.
    nodes = [(r, Point(r["point"])) for r, g in sites if g is None]
    schools = [r for r, _ in nodes]
    campuses = sorted(((r, g) for r, g in sites if g is not None), key=lambda x: -x[1].area)
    accepted = []
    for r, geom in campuses:
        if any(g.covers(geom) for g in accepted):
            continue
        accepted.append(geom)
        if not any(geom.covers(pt) for _, pt in nodes):
            schools.append(r)
    date = osmium.io.Reader(str(pbf)).header().get("osmosis_replication_timestamp")[:10]
    out = {"origins": origins, "schools": schools, "registry": registry, "boundaries": boundaries, "registry_sources": sources,
           "snapshot": date, "pbf_sha256": digest(pbf), "boundary_sha256": digest(cache / "03.geojson")}
    write_json(cache / "points.json", out)
    write_json(cache / "roads.json.gz", {"roads": roads, "blocked": blocked})
    print(len(boundaries), "communes,", len(registry), "registry entries,", len(schools), "mapped schools,",
          len(origins), "settlements,", len(roads), "walkable ways")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("cache", type=Path)
    extract(parser.parse_args().cache)
