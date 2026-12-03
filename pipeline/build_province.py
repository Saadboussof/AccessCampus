"""Build the bundled municipal atlas and route graph from the prepared Taounate sources."""
import argparse
import gzip
import json
from collections import Counter
from pathlib import Path

from shapely.geometry import LineString, Point, shape
from shapely import from_wkt
from openpyxl import load_workbook

from pipeline.build_atlas import write_json
from pipeline.province_sources import GEOMETRY_URL, PBF_URL, digest
from pipeline.province_network import build_network
from pipeline.walking import metres

ROOT = Path(__file__).resolve().parents[1]
GEO_URL = "https://data.gov.ma/data/fr/dataset/ae610ab4-9300-41cd-876b-f66ff60cc05e/resource/6898670a-b11f-416a-8aa3-30692b2841a7/download/donnees-geoportail-open-data-2022.xlsx"
PILOT = [-4.76, 34.42, -4.35, 34.64]
ALIASES = {"node/843853080":"Taounate", "node/1944771661":"Ain Aicha", "node/860435190":"Bouadel",
           "node/2011143320":"Bouhouda", "node/2011310999":"Ain Maatouf", "node/2011311000":"Ain Mediouna",
           "node/2011142771":"Bni Oulid"}


def build(cache, output):
    src = json.loads((cache / "points.json").read_bytes())
    with gzip.open(cache / "roads.json.gz", "rt") as stream:
        source = json.load(stream)
    roads = source["roads"]
    features = sorted(src["boundaries"], key=lambda f:f["properties"]["name_fr"])
    polygons = [shape(f["geometry"]) for f in features]
    used = []
    for i, (f, poly) in enumerate(zip(features, polygons)):
        neighbors = {used[j] for j in range(i) if poly.distance(polygons[j]) < 0.00005}
        color = next((c for c in range(7) if c not in neighbors), i % 7)
        f["properties"].update(size=round(poly.area,6), color_index=color)
        used.append(color)
    by_name = {f["properties"]["name_fr"]: f["id"] for f in features}
    registry = {r["id"]:r for r in src["registry"]}
    links = json.loads((ROOT / "data/reference/school_matches.json").read_bytes())
    schools = sorted(src["schools"], key=lambda r:(r["name"].casefold(),r["id"]))
    # The public-services geoportal publishes point WKT. Retain reviewed school
    # rows only and require their coordinates to agree with the register's commune.
    filename = cache / "geoportail.xlsx"
    book = load_workbook(filename, read_only=True, data_only=True)
    try:
        rows = iter(book.active.values)
        header = next(rows)
        if header[8] != "WKT" or header[16] != "Province (fr)":
            raise ValueError("Unexpected geoportal workbook schema")
        for number, row in enumerate(rows, 2):
            oid = f"geoportail/{number}"
            if oid not in links:
                continue
            official = registry[links[oid]]
            i = next(i for i,f in enumerate(features) if f["id"] == official["area_id"])
            point = from_wkt(row[8])
            if "taounate" not in row[16].casefold() or not polygons[i].covers(point):
                raise ValueError(f"Geoportal point outside expected commune: {oid}")
            schools.append({"id":oid, "name":official["name"], "area_id":official["area_id"],
                            "point":list(point.coords[0]), "location_source":"MTNRA Geoportal, 2022",
                            "source_url":GEO_URL, "location_name":row[0]})
    finally:
        book.close()
    supplement = json.loads((ROOT / "data/reference/overture_school_points.json").read_bytes())
    for record in supplement["points"]:
        rid = record["registry_id"]
        official = registry[rid]
        i = next(i for i,f in enumerate(features) if f["id"] == official["area_id"])
        if rid in links.values() or not polygons[i].covers(Point(record["point"])):
            raise ValueError("Duplicate or misplaced Overture match: " + rid)
        links[record["id"]] = rid
        schools.append({**record, "name":official["name"],"area_id":official["area_id"],
                        "location_source":"Overture Maps / Meta, November 2026",
                        "source_url":"https://explore.overturemaps.org/?selected="+record["id"].split("/")[1]})
    sites = {s["id"]:s for s in schools}
    etenma = json.loads((ROOT / "data/reference/etenma_school_points.json").read_bytes())
    polygons_by_id = {f["id"]: polygon for f, polygon in zip(features, polygons)}
    for record in etenma["points"]:
        rid = record["registry_id"]
        official = registry[rid]
        point = record["point"]
        if rid in links.values() or not polygons_by_id[official["area_id"]].covers(Point(point)):
            raise ValueError("Duplicate or misplaced Etenma match: " + rid)
        code = record["code"]
        oid = record.get("osm_id", "etenma/" + code)
        source_url = "https://www.etenma.com/carte_satellite.php?code_ecole=" + code
        if "osm_id" in record:
            school = sites[oid]
            if oid in links or metres(school["point"], point) > 30:
                raise ValueError("Conflicting Etenma to OSM match: " + oid)
        else:
            if oid in sites:
                raise ValueError("Duplicate Etenma school: " + oid)
            school = {"id": oid, "point": point, "area_id": official["area_id"]}
            sites[oid] = school
            schools.append(school)
        school.update(name=official["name"], location_source=etenma["source"],
                      location_name=record["location_name"], source_url=source_url)
        links[oid] = rid
    if len(links.values()) != len(set(links.values())):
        raise ValueError("Duplicate registry cross-reference.")
    for oid, rid in links.items():
        school, official = sites[oid], registry[rid]
        if school["area_id"] != official["area_id"]:
            raise ValueError(f"Cross-commune match requires review: {oid}")
        school.update(registry_id=rid, level=official["level"])
    origins = sorted(src["origins"], key=lambda r:(r["name"].casefold(),r["id"]))
    network = build_network(roads, set(source["blocked"]), origins+schools)
    write_json(output / "routes.json.gz", network)
    # Keep the detailed, georeferenced local basemap and add the provincial road network.
    # A rebuild reads only the original coverage from the bundled background.
    with gzip.open(output / "basemap.json.gz", "rt", encoding="utf8") as stream:
        base = [row for row in json.load(stream) if not row[0].startswith("province:")]
    for _, _, kind, ref, nodes in roads:
        if all(PILOT[0]<=x<=PILOT[2] and PILOT[1]<=y<=PILOT[3] for _,x,y in nodes):
            continue
        points = list(LineString([n[1:] for n in nodes]).simplify(.00012).coords)
        if len(points)>1:
            base.append(["province:"+kind, ref, points])
    o = next((p for p in origins if p["id"]=="node/843853080"),None)
    if not o: raise ValueError("Missing default Taounate origin")
    areas = [{"id":f["id"], "name":f["properties"]["name_fr"]} for f in features]
    catalog = {"snapshot":src["snapshot"], "source":"OpenStreetMap contributors, MENPS, MTNRA, Overture Maps and Etenma", "license":"ODbL 1.0",
               "sources":[{"url":PBF_URL,"sha256":src["pbf_sha256"]},
                          {"url":GEOMETRY_URL,"sha256":src["boundary_sha256"]},
                          {"url":GEO_URL,"sha256":digest(filename)},
                          {"url":supplement["url"],"release":supplement["release"],"license":"CDLA-Permissive-2.0"},
                          {"url":etenma["url"],"checked_on":etenma["checked_on"]}],
               "bounds":[min(g.bounds[0] for g in polygons),min(g.bounds[1] for g in polygons),
                         max(g.bounds[2] for g in polygons),max(g.bounds[3] for g in polygons)],
               "relief_bounds":PILOT, "areas":areas, "sector_aliases":{k:by_name[v] for k,v in ALIASES.items()},
               "default_origin":o["id"],"origins":origins,"schools":schools,
               "road_segments":len(network["arcs"]), "map_features":len(base)}
    write_json(output / "catalog.json", catalog)
    write_json(output / "basemap.json.gz", base)
    write_json(output / "communes.geojson", {"type":"FeatureCollection","features":features})
    write_json(output / "directory.json", {"edition":"July 2026", "license":"ODbL 1.0", "sources":src["registry_sources"],
                                          "schools":src["registry"]})
    print(len(schools), "mapped schools:", Counter(s["level"] for s in schools), len(network["arcs"]), "arcs")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("cache", type=Path)
    parser.add_argument("--output",type=Path,default=ROOT/"data/atlas")
    args = parser.parse_args()
    build(args.cache,args.output)
