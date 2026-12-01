"""Read compact arcs and rank mapped schools by pedestrian network distance."""
import gzip
import json
from collections import defaultdict
from functools import lru_cache
from heapq import heappop, heappush
from pathlib import Path

DATA = Path(__file__).resolve().parents[1] / "data" / "atlas"


@lru_cache(maxsize=1)
def network():
    with gzip.open(DATA / "routes.json.gz", "rt") as stream:
        data = json.load(stream)
    adjacency = defaultdict(list)
    for i, (a, b, direction, metres, _) in enumerate(data["arcs"], 1):
        if direction & 1:
            adjacency[a].append((b, metres, i))
        if direction & 2:
            adjacency[b].append((a, metres, -i))
    return data, adjacency


@lru_cache(maxsize=8)
def shortest_tree(origin):
    data, adjacency = network()
    anchor = data["anchors"].get(origin)
    if not anchor:
        return {}, {}
    start = anchor[0]
    cost, previous, queue = {start: 0.0}, {}, [(0.0, start)]
    while queue:
        distance, node = heappop(queue)
        if distance != cost[node]:
            continue
        for end, weight, arc in adjacency.get(node, ()):
            candidate = distance + weight
            if candidate < cost.get(end, float("inf")):
                cost[end], previous[end] = candidate, (node, arc)
                heappush(queue, (candidate, end))
    return cost, previous


def geometry(data, previous, end):
    path = []
    while end in previous:
        end, arc = previous[end]
        path.append(arc)
    line = []
    for arc in reversed(path):
        offsets = data["arcs"][abs(arc)-1][4]
        x = y = 0
        shape = []
        for dx, dy in offsets:
            x, y = x+dx, y+dy
            shape.append([x/1e6, y/1e6])
        if arc < 0:
            shape.reverse()
        line.extend(shape[1:] if line else shape)
    return line


def results(origin, schools, include_geometry):
    data, _ = network()
    start = data["anchors"].get(origin)
    costs, previous = shortest_tree(origin)
    items = []
    for school in schools:
        item = {"school_id": school["id"], "level": school["level"]}
        end = data["anchors"].get(school["id"])
        if not end or end[0] not in costs:
            item.update(status="unavailable", reason="no_reachable_school" if start else "origin_off_network")
        else:
            item.update(status="ok", distance_m=round(costs[end[0]]), origin_offset_m=start[1], school_offset_m=end[1])
            if include_geometry:
                line = geometry(data, previous, end[0])
                if not line:
                    xy = data["positions"][school["id"]]
                    line = [xy, xy]
                item["geometry"] = {"type": "LineString", "coordinates": line}
        items.append(item)
    items.sort(key=lambda row: (costs.get(data["anchors"].get(row["school_id"], [None])[0], float("inf")), row["school_id"]))
    return items, bool(start)
