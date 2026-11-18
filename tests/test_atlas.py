import gzip
import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from api.main import create_app
from pipeline.walking import RoadNetwork, directions, metres, routes_for_origin


def test_shortest_route_uses_network_and_preserves_shape():
    # School B looks closer across a gap, but the only mapped approach goes around it.
    coords = {1: (0, 0), 2: (.002, 0), 3: (.002, .004), 4: (0, .004), 5: (0, .001)}
    edges = {(1,2): (True,True), (2,3): (True,True), (3,4): (True,True), (4,5): (True,True)}
    network = RoadNetwork(coords, edges)
    origin = {"id": "v"}
    schools = [{"id": "around", "level": "college"}, {"id": "along", "level": "college"}]
    anchors = {"v": network.attach((.0001,0)), "around": network.attach(coords[5]),
               "along": network.attach((.002,.0015))}
    options = routes_for_origin(network, network.adjacency(), origin, schools, anchors)["items"]
    assert [r["school_id"] for r in options] == ["along", "around"]
    nearest = options[0]
    assert nearest["school_id"] == "along"
    assert nearest["geometry"]["coordinates"] == [[.0001,0], [.002,0], [.002,.0015]]
    assert nearest["distance_m"] > metres((.0001,0),(.002,.0015))
    assert options[1]["distance_m"] > nearest["distance_m"]
    assert network.attach((1,1)) is None


def test_access_and_oneway_rules_are_pedestrian_specific():
    assert directions({"highway":"residential", "oneway":"yes"}) == (True,True)
    assert directions({"highway":"path", "oneway:foot":"-1"}) == (False,True)
    assert directions({"highway":"track", "access":"private"}) == (False,False)
    assert directions({"highway":"track", "access":"private", "foot":"yes"}) == (True,True)
    assert directions({"highway":"motorway"}) == (False,False)
    assert directions({"highway":"service", "foot:conditional":"yes @ (sunrise-sunset)"}) == (False,False)


def test_disconnected_routes_and_far_origins_have_no_line():
    network = RoadNetwork({1:(0,0),2:(.001,0),3:(.003,0),4:(.004,0)},
                          {(1,2):(True,True), (3,4):(True,True)})
    schools = [{"id":"s","level":"college"}]
    for anchor, reason in [((1,0),"no_reachable_school"), (None,"origin_off_network")]:
        result = routes_for_origin(network, network.adjacency(), {"id":"v"}, schools,
                                   {"v":anchor, "s":(4,0)})["items"][0]
        assert result == {"school_id":"s","level":"college","status":"unavailable","reason":reason}


def test_bundled_atlas_routes_match_endpoints_and_measured_geometry():
    root = Path(__file__).resolve().parents[1] / "data" / "atlas"
    catalog = json.loads((root / "catalog.json").read_text("utf-8"))
    with gzip.open(root / "routes.json.gz", "rt", encoding="utf8") as f:
        routes = json.load(f)
    schools = {p["id"]:p for p in catalog["schools"]}
    assert routes.keys() == {p["id"] for p in catalog["origins"]}
    assert len(catalog["sources"]) == 5
    measured = 0
    for p in catalog["origins"]:
        items = routes[p["id"]]["items"]
        assert {r["school_id"] for r in items} == schools.keys()
        costs = [r.get("distance_m", float("inf")) for r in items]
        assert costs == sorted(costs)
        for result in items:
            if result["status"] != "ok":
                assert "geometry" not in result and "distance_m" not in result
                continue
            points = result["geometry"]["coordinates"]
            school = schools[result["school_id"]]
            assert school["level"] == result["level"]
            assert metres(p["point"],points[0]) == pytest.approx(result["origin_offset_m"],abs=0.7)
            assert metres(school["point"],points[-1]) == pytest.approx(result["school_offset_m"],abs=0.7)
            total = sum(metres(a,b) for a,b in zip(points,points[1:]))
            assert total == pytest.approx(result["distance_m"],abs=4,rel=.0008)
            measured += 1
    assert measured > 0


def test_real_map_endpoints_work_without_demo_database():
    with TestClient(create_app(database="postgresql://unused/unused")) as client:
        catalog = client.get("/api/v1/atlas").json()
        assert catalog["source"] == "OpenStreetMap contributors" and catalog["license"] == "ODbL 1.0"
        base = client.get("/api/v1/atlas/basemap")
        assert base.headers["content-encoding"] == "gzip"
        assert len(base.json()) == catalog["map_features"]
        assert client.get("/api/v1/atlas/relief").content.startswith(b"\x89PNG")
        url = "/api/v1/atlas/route/" + catalog["default_origin"]
        closest = client.get(url).json()
        assert closest["status"] == "ok"
        nearby_url = url.replace("/route/", "/nearby/")
        assert len(catalog["areas"]) == 7
        assert {p["area_id"] for p in catalog["origins"]} == {a["id"] for a in catalog["areas"]}
        nearby = client.get(nearby_url).json()
        assert len(nearby["items"]) == nearby["eligible"] == len(catalog["schools"])
        colleges = client.get(nearby_url, params={"level":"college"}).json()
        assert colleges["items"][0]["geometry"] == closest["geometry"]
        assert len({r["school_id"] for r in colleges["items"]}) == 2
        assert client.get(nearby_url, params={"level":"primary"}).json()["items"] == []
        assert client.get(url, params={"level":"other"}).status_code == 422
        assert client.get("/api/v1/atlas/route/node/0").status_code == 404


def test_sector_scope_selects_the_closest_school_instead_of_crossing_to_a_closer_sector():
    origin = "node/2011143811"  # Douar Al Onsar, in the Taounate sector
    nearby_url = f"/api/v1/atlas/nearby/{origin}"
    route_url = f"/api/v1/atlas/route/{origin}"
    with TestClient(create_app(database="postgresql://unused/unused")) as client:
        atlas = client.get("/api/v1/atlas").json()
        sectors = {area["id"] for area in atlas["areas"]}
        schools = {school["id"]: school for school in atlas["schools"]}
        assert all(school["area_id"] in sectors for school in schools.values())
        unrestricted = client.get(route_url, params={"level": "all"}).json()
        own = client.get(route_url, params={"level": "all", "sector": "same"}).json()
        assert schools[unrestricted["school_id"]]["name"] == "Douar Broumyine"
        assert schools[own["school_id"]]["name"] == "Ecole Hay Elamal"
        assert own["sector_id"] == schools[own["school_id"]]["area_id"] == "node/843853080"
        assert unrestricted["distance_m"] < own["distance_m"]

        own_list = client.get(nearby_url, params={"sector": "same"}).json()
        assert own_list["eligible"] == 4
        assert own_list["items"][0]["school_id"] == own["school_id"]
        assert all(schools[item["school_id"]]["area_id"] == own["sector_id"] for item in own_list["items"])

        bouadel = client.get(nearby_url, params={"sector": "node/860435190"}).json()
        assert [item["school_id"] for item in bouadel["items"]] == [unrestricted["school_id"]]
        empty = client.get(route_url, params={"sector": "node/860435190", "level": "college"}).json()
        assert empty["reason"] == "no_matching_school"
        assert empty["reachable"] == 0 and "geometry" not in empty
        assert client.get(nearby_url, params={"sector": "unknown"}).status_code == 422
