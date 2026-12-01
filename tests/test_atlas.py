import pytest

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
