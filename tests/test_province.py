from collections import Counter

import pytest
from fastapi.testclient import TestClient

from api.main import create_app
from pipeline.build_atlas import encloses
from pipeline.province_network import build_network
from pipeline.walking import metres

client = TestClient(create_app(database="postgresql://unused/unused"))
BASE = "/api/v1/atlas"


def test_province_directory_and_spatial_membership():
    catalog = client.get(BASE).json()
    features = client.get(BASE + "/communes").json()["features"]
    polygons = {f["id"]: f["geometry"]["coordinates"] for f in features}
    assert len(polygons) == len(catalog["areas"]) == 49
    assert all(len(shell[0]) > 5 for shell in polygons.values())
    for place in catalog["origins"] + catalog["schools"]:
        outer, *holes = polygons[place["area_id"]]
        assert encloses(outer, place["point"]) and not any(encloses(h, place["point"]) for h in holes)
    register = client.get(BASE + "/directory").json()
    assert Counter(s["level"] for s in register["schools"]) == {"primary":176,"college":50,"lycee":28}
    official = {s["id"]:s for s in register["schools"]}
    assert len(official) == 254
    assert {r["area_id"] for r in official.values()} == set(polygons)
    assert all("point" not in s for s in official.values())
    matched = [s for s in catalog["schools"] if s.get("registry_id")]
    assert len({s["registry_id"] for s in matched}) == len(matched)
    for site in matched:
        row = official[site["registry_id"]]
        assert (row["area_id"],row["level"]) == (site["area_id"],site["level"])
    assert client.get(BASE + "/relief").content.startswith(b"\x89PNG")
    basemap = client.get(BASE + "/basemap")
    assert basemap.headers["content-encoding"] == "gzip"
    assert len(basemap.json()) == catalog["map_features"]


def test_route_ranking_uses_communes_and_located_schools():
    atlas = client.get(BASE).json()
    origin = next(p for p in atlas["origins"] if p["id"] == atlas["default_origin"])
    url = BASE+"/nearby/"+origin["id"]
    sites = {p["id"]:p for p in atlas["schools"]}
    all_rows = client.get(url,params={"geometry":False}).json()["items"]
    assert {r["school_id"] for r in all_rows} == set(sites)
    assert all("geometry" not in r for r in all_rows)
    for level in ("primary","college","lycee"):
        own = client.get(url,params={"sector":"same","level":level,"geometry":False}).json()
        ranked = [r for r in all_rows if sites[r["school_id"]]["area_id"] == origin["area_id"] and r["level"]==level]
        assert own["items"] == ranked and own["sector_id"] == origin["area_id"]
        assert [r.get("distance_m",float("inf")) for r in ranked] == sorted(r.get("distance_m",float("inf")) for r in ranked)
        best = client.get(BASE+"/route/"+origin["id"],params={"sector":"same","level":level}).json()
        assert best["school_id"] == ranked[0]["school_id"]
        site = sites[best["school_id"]]
        path = best["geometry"]["coordinates"]
        assert metres(origin["point"],path[0]) == pytest.approx(best["origin_offset_m"],abs=.7)
        assert metres(site["point"],path[-1]) == pytest.approx(best["school_offset_m"],abs=.7)
        assert sum(metres(a,b) for a,b in zip(path,path[1:])) == pytest.approx(best["distance_m"],abs=1)
    assert client.get(url,params={"sector":"invalid"}).status_code == 422
    assert client.get(url,params={"level":"other"}).status_code == 422
    assert client.get(BASE+"/nearby/node/0").status_code == 404
    legacy = client.get(url,params={"sector":"node/843853080","geometry":False}).json()
    assert legacy["sector_id"] == origin["area_id"]


def test_compact_graph_preserves_shared_stops_direction_and_barriers():
    nodes = [[1,0,0],[2,.002,0],[3,.004,0],[4,.006,0],[5,.008,0],[6,.010,0]]
    road = [True, False, "path", "", nodes]
    places = [{"id":"a","point":[.0005,0]}, {"id":"b","point":[.001,0]}, {"id":"far","point":[1,1]}]
    result = build_network([road], {4}, places)
    a, b = (result["anchors"][key][0] for key in ("a","b"))
    pairs = {(arc[0],arc[1]) for arc in result["arcs"]}
    assert {(1,a),(a,b),(b,3),(5,6)} == pairs
    assert "far" not in result["anchors"] and all(arc[2]==1 for arc in result["arcs"])

