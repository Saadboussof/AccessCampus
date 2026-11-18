import pytest
from fastapi.testclient import TestClient

from api.db import connect
from api.main import create_app
from pipeline.load_demo import load_demo

pytestmark = pytest.mark.integration


@pytest.fixture
def client(test_db):
    load_demo(test_db)
    with TestClient(create_app(test_db)) as api:
        yield api


def test_health_and_batch_expose_simulated_provenance(client):
    assert client.get("/healthz").json() == {"status": "ok", "lot_id": "demo-taounate-v2"}
    batch = client.get("/api/v1/batches/active").json()
    assert batch["source_kind"] == "synthetic"
    assert batch["method"] == "wgs84_spheroid"
    assert batch["threshold_m"] == 5000
    assert (batch["school_count"], batch["located_school_count"], batch["origin_count"]) == (30, 28, 105)


def test_catalog_search_and_pagination_keep_unlocated_records(client):
    base = "/api/v1/schools"
    params = {"cycle": "college", "commune_id": "PILOT-01"}
    page = client.get(base, params={**params, "limit": 1, "offset": 3}).json()
    assert (page["total"], page["located"], len(page["items"])) == (4, 3, 1)
    item = page["items"][0]
    assert item["id"] == "SYN-SCH-017"
    assert item["geometry"] is None
    assert client.get(base + "/SYN-SCH-017").json() == item
    assert client.get(base + "/missing").status_code == 404
    for search in ("syn-sch-003", "demo school 003"):
        exact = client.get(base, params={"q": search}).json()
        assert [record["id"] for record in exact["items"]] == ["SYN-SCH-003"]
    assert client.get(base, params={"q": "no matching school"}).json()["total"] == 0
    assert client.get(base, params={"cycle": "unknown"}).status_code == 422
    assert client.get(base, params={"limit": 201}).status_code == 422


def test_geojson_links_and_proximity(client):
    territories = client.get("/api/v1/territories").json()
    assert territories["type"] == "FeatureCollection"
    assert len(territories["features"]) == 7
    origins = client.get("/api/v1/origins", params={"commune_id": "PILOT-04"}).json()["features"]
    assert len(origins) == 15
    origin = origins[0]
    longitude, latitude = origin["geometry"]["coordinates"]
    assert -5 < longitude < -4 and 34 < latitude < 35
    path = "/api/v1/proximity/" + origin["id"]
    result = client.get(path, params={"cycle": "lycee"}).json()
    assert result["school_commune_id"] != origin["properties"]["commune_id"]
    assert result["distance_m"] > 0 and result["unit"] == "m"
    assert result["territorial_decision_status"] == "indeterminate_real_world"
    assert client.get(path, params={"cycle": "lycee", "lot_id": "unknown"}).status_code == 404


def test_indicators_distinguish_no_local_school_from_no_distance(client):
    response = client.get("/api/v1/indicators", params={"commune_id": "PILOT-04", "cycle": "lycee"}).json()
    item, = response["items"]
    assert item["site_count"] == 0
    assert item["sites_per_100_km2"] == 0
    assert item["measured_origin_count"] == item["origin_count"] == 15
    assert item["median_distance_m"] > 0
    assert item["sites_per_10000_inhabitants"] is None


def test_threshold_includes_exact_boundary_and_uses_unrounded_meters(client, test_db):
    url = "/api/v1/proximity/SYN-ORI-001"
    for meters, expected in [(5000, True), (5000.001, False)]:
        with connect(test_db) as db:
            db.execute(
                "UPDATE proximity SET distance_m = %s WHERE origin_id = 'SYN-ORI-001' AND cycle = 'college'",
                (meters,),
            )
        response = client.get(url, params={"cycle": "college"}).json()
        assert response["distance_m"] == meters
        assert response["within_threshold_demo"] is expected


def test_nearby_demo_orders_schools_from_the_spot_and_preserves_unmapped(client):
    url = "/api/v1/schools"
    response = client.get(url, params={"origin_id": "SYN-ORI-001"}).json()
    assert response["total"] == 30
    rows = response["items"]
    located = [r for r in rows if r["distance_m"] is not None]
    assert [r["distance_m"] for r in located] == sorted(r["distance_m"] for r in located)
    assert all(row["geometry"] is None for row in rows[len(located):])
    nearest = client.get("/api/v1/proximity/SYN-ORI-001", params={"cycle": "college"}).json()
    assert next(r["id"] for r in located if r["cycle"] == "college") == nearest["school_id"]
    assert client.get(url, params={"origin_id": "missing"}).status_code == 404
    for group in ("DEMO-05", "DEMO-06", "DEMO-07"):
        schools = client.get(url, params={"origin_id":"SYN-ORI-001", "commune_id":group}).json()
        assert schools["total"] == 4 and schools["items"][0]["distance_m"] > 0
