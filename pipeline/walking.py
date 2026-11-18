"""Build shortest walking routes between mapped network access points."""
from collections import defaultdict
from heapq import heappop, heappush
from math import cos, floor, hypot, radians


METRES_Y = 111_195
METRES_X = METRES_Y * cos(radians(34.53))
MAX_SNAP_M = 200
GRID = 0.003
WALKABLE = set("primary primary_link secondary secondary_link tertiary tertiary_link residential unclassified living_street service track pedestrian footway path steps road".split())
ALLOWED = {"yes", "designated", "permissive", "official"}


def blocks_foot(tags):
    access = tags.get("foot", tags.get("access", "yes"))
    return (access not in ALLOWED or "foot:conditional" in tags
            or ("access:conditional" in tags and "foot" not in tags))


def directions(tags):
    if (tags.get("highway") not in WALKABLE or tags.get("area") == "yes"
            or tags.get("motorroad") == "yes" or blocks_foot(tags)):
        return False, False
    value = tags.get("oneway:foot", "no")
    return (value != "-1" and tags.get("foot:forward", "yes") in ALLOWED,
            value not in {"yes", "1", "true"} and tags.get("foot:backward", "yes") in ALLOWED)


def metres(a, b):
    return hypot((a[0] - b[0]) * METRES_X, (a[1] - b[1]) * METRES_Y)


def grid_range(a, b, margin=0):
    for x in range(floor(min(a[0], b[0]) / GRID) - margin, floor(max(a[0], b[0]) / GRID) + margin + 1):
        for y in range(floor(min(a[1], b[1]) / GRID) - margin, floor(max(a[1], b[1]) / GRID) + margin + 1):
            yield x, y


class RoadNetwork:
    def __init__(self, coords, edges):
        self.coords = dict(coords)
        self.edges = edges
        self.cells = defaultdict(list)
        self.stops = defaultdict(dict)
        for key in edges:
            a, b = (coords[n] for n in key)
            for cell in grid_range(a, b):
                self.cells[cell].append(key)

    def attach(self, point):
        """Project to the closest eligible segment. All stops split the same graph."""
        candidates = {edge for cell in grid_range(point, point, 1) for edge in self.cells.get(cell, [])}
        best = None
        for key in candidates:
            a, b = (self.coords[n] for n in key)
            dx, dy = (b[0] - a[0]) * METRES_X, (b[1] - a[1]) * METRES_Y
            length_sq = dx * dx + dy * dy
            if not length_sq:
                continue
            t = min(1, max(0, ((point[0]-a[0])*METRES_X*dx + (point[1]-a[1])*METRES_Y*dy) / length_sq))
            projection = (a[0] + t * (b[0]-a[0]), a[1] + t * (b[1]-a[1]))
            candidate = (metres(point, projection), key, t, projection)
            if best is None or candidate < best:
                best = candidate
        if best is None or best[0] > MAX_SNAP_M:
            return None
        offset, key, t, projection = best
        if t == 0 or t == 1:
            node = key[int(t)]
        else:
            node = self.stops[key].setdefault(t, -(len(self.coords) + 1))
            self.coords[node] = projection
        return node, round(offset)

    def adjacency(self):
        graph = defaultdict(list)
        for (a, b), (forward, backward) in self.edges.items():
            middle = self.stops.get((a, b), {})
            chain = [a, *(middle[t] for t in sorted(middle)), b]
            for start, end in zip(chain, chain[1:]):
                length = metres(self.coords[start], self.coords[end])
                if forward:
                    graph[start].append((end, length))
                if backward:
                    graph[end].append((start, length))
        return graph


def search(graph, origin, targets):
    """Dijkstra over shared OSM node IDs. A geometric crossing alone creates no edge."""
    remaining = set(targets)
    costs, previous, queue = {origin: 0.0}, {}, [(0.0, origin)]
    while queue and remaining:
        cost, node = heappop(queue)
        if cost != costs[node]:
            continue
        remaining.discard(node)
        for other, length in graph.get(node, ()):
            new_cost = cost + length
            if new_cost < costs.get(other, float("inf")):
                costs[other], previous[other] = new_cost, node
                heappush(queue, (new_cost, other))
    return costs, previous


def routes_for_origin(network, graph, origin, schools, anchors):
    origin_snap = anchors[origin["id"]]
    targets = {s["id"]: anchors[s["id"]] for s in schools if anchors[s["id"]]}
    costs, previous = search(graph, origin_snap[0], {v[0] for v in targets.values()}) if origin_snap else ({}, {})
    items = []
    for school in schools:
        target = targets.get(school["id"])
        item = {"school_id": school["id"], "level": school["level"]}
        if not origin_snap or not target or target[0] not in costs:
            reason = "origin_off_network" if not origin_snap else "no_reachable_school"
            items.append((float("inf"), {**item, "status": "unavailable", "reason": reason}))
            continue
        end, offset = target
        path = [end]
        while path[-1] != origin_snap[0]:
            path.append(previous[path[-1]])
        points = [[round(x, 6), round(y, 6)] for x, y in (network.coords[n] for n in reversed(path))]
        item.update(status="ok", distance_m=round(costs[end]), origin_offset_m=origin_snap[1],
                    school_offset_m=offset, geometry={"type": "LineString", "coordinates": points if len(points) > 1 else points * 2})
        items.append((costs[end], item))
    items.sort(key=lambda pair: (pair[0], pair[1]["school_id"]))
    return {"origin_on_network": bool(origin_snap), "items": [item for _, item in items]}
