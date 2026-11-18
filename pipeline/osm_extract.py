"""Fetch or reuse the five small OSM map responses covering the Taounate study window."""
import argparse
import gzip
import hashlib
import json
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from pathlib import Path
from urllib.request import Request, urlopen

BOUNDS = [-4.76, 34.42, -4.35, 34.64]
BOXES = ("-4.76,34.42,-4.6575,34.53", "-4.6575,34.42,-4.555,34.53",
         "-4.555,34.42,-4.35,34.53", "-4.555,34.53,-4.35,34.64", "-4.76,34.53,-4.555,34.64")
BASE = "https://api.openstreetmap.org/api/0.6/map?bbox="


def capture(folder):
    folder.mkdir(parents=True, exist_ok=True)
    files = []
    for box in BOXES:
        path = folder / f"accesscampus-osm-{box}.xml"
        if not path.exists():
            request = Request(BASE + box, headers={"User-Agent": "AccessCampus-Territorial-Atlas/1.0", "Accept-Encoding": "gzip"})
            with urlopen(request, timeout=180) as response:
                raw = response.read()
                if response.headers.get("Content-Encoding") == "gzip":
                    raw = gzip.decompress(raw)
            ET.fromstring(raw)
            path.write_bytes(raw)
        raw = path.read_bytes()
        bounds = ET.fromstring(raw).find("bounds")
        actual = [float(bounds.get(k)) for k in ("minlon", "minlat", "maxlon", "maxlat")]
        if actual != list(map(float, box.split(","))):
            raise ValueError(f"Unexpected coverage in {path.name}")
        files.append({"url": BASE + box, "file": path.name, "sha256": hashlib.sha256(raw).hexdigest(),
                      "retrieved": datetime.fromtimestamp(path.stat().st_mtime, timezone.utc).date().isoformat()})
    return files


def elements(folder, files):
    nodes, ways, relations = {}, {}, {}
    for item in files:
        for e in ET.parse(folder / item["file"]).getroot():
            if e.tag not in {"node", "way", "relation"}:
                continue
            feature = {"type": e.tag, "id": int(e.get("id")), "version": int(e.get("version")),
                       "tags": {t.get("k"): t.get("v") for t in e.findall("tag")}}
            if e.tag == "node":
                store = nodes
                feature.update(lon=float(e.get("lon")), lat=float(e.get("lat")))
            elif e.tag == "way":
                store = ways
                feature["nodes"] = [int(n.get("ref")) for n in e.findall("nd")]
            else:
                store = relations
                feature["members"] = [(m.get("role"), int(m.get("ref"))) for m in e.findall("member") if m.get("type") == "way"]
            before = store.get(feature["id"])
            if before is None or before["version"] < feature["version"]:
                store[feature["id"]] = feature
    for way in ways.values():
        way["geometry"] = [nodes[n] for n in way["nodes"]]
    for relation in relations.values():
        relation["members"] = [{"role": role, "geometry": ways[n]["geometry"]}
                               for role, n in relation["members"] if n in ways]
    return [*nodes.values(), *ways.values(), *relations.values()]


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path)
    print(json.dumps(capture(parser.parse_args().folder), indent=2))
