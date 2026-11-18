"""Load and verify the versioned synthetic inputs used by the app."""
import hashlib
import json
from dataclasses import dataclass
from pathlib import Path

from scripts.integrity import matches_sha256

ROOT = Path(__file__).resolve().parents[1]
DEMO_DATA = ROOT / "data" / "synthetic"
INPUT_FILES = {
    "territories.geojson": ("Polygon", "territory_count", False),
    "origins.geojson": ("Point", "origin_count", False),
    "schools.geojson": ("Point", "school_count", True),
}
METHOD = "wgs84_spheroid"
THRESHOLD_M = 5000


@dataclass(frozen=True)
class DemoBatch:
    lot_id: str
    fingerprint: str
    manifest: dict
    territories: list[dict]
    origins: list[dict]
    schools: list[dict]


def read_demo(directory: Path = DEMO_DATA) -> DemoBatch:
    manifest = json.loads((directory / "manifest.json").read_bytes())
    lot_id = manifest.get("lot_id")
    if manifest.get("is_synthetic") is not True or not isinstance(lot_id, str) or not lot_id.startswith("demo-"):
        raise ValueError("The demo importer requires an explicitly synthetic batch ID.")

    collections = {}
    inputs = {}
    for name, (geometry_type, count_key, nullable) in INPUT_FILES.items():
        payload = (directory / name).read_bytes()
        if not matches_sha256(payload, manifest.get("sha256", {}).get(name, ""), text=True):
            raise ValueError(f"Fixture fingerprint mismatch: {name}")
        inputs[name] = hashlib.sha256(payload.replace(b"\r\n", b"\n")).hexdigest()
        collection = json.loads(payload)
        if collection.get("type") != "FeatureCollection":
            raise ValueError(f"Expected a FeatureCollection in {name}")
        features = collection["features"]
        expected_count = manifest.get(count_key)
        if expected_count is not None and len(features) != expected_count:
            raise ValueError(f"Fixture count mismatch: {name}")
        for feature in features:
            props = feature["properties"]
            geometry = feature["geometry"]
            if props.get("lot_id") != lot_id or props.get("is_synthetic") is not True:
                raise ValueError(f"Mixed batch or provenance in {name}")
            if (geometry is None and not nullable) or (geometry and geometry["type"] != geometry_type):
                raise ValueError(f"Expected {geometry_type} geometry in {name}")
        collections[name] = features

    fingerprint_data = {"inputs": inputs, "method": METHOD, "threshold_m": THRESHOLD_M}
    fingerprint = hashlib.sha256(json.dumps(fingerprint_data, sort_keys=True).encode()).hexdigest()
    schools = collections["schools.geojson"]
    if sum(s["geometry"] is not None for s in schools) != manifest.get("located_school_count"):
        raise ValueError("Located school count does not match the manifest.")
    return DemoBatch(lot_id, fingerprint, manifest, collections["territories.geojson"],
                     collections["origins.geojson"], schools)
