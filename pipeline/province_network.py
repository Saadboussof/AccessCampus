"""Split OSM ways at shared nodes, barriers and pedestrian access points."""
import math
from collections import Counter, defaultdict

from pipeline.walking import MAX_SNAP_M, METRES_X, METRES_Y, grid_range, metres


def projection(p, a, b):
    dx, dy = (b[0]-a[0])*METRES_X, (b[1]-a[1])*METRES_Y
    scale = dx*dx + dy*dy
    t = min(1, max(0, ((p[0]-a[0])*METRES_X*dx + (p[1]-a[1])*METRES_Y*dy)/scale)) if scale else 0
    xy = (a[0]+t*(b[0]-a[0]), a[1]+t*(b[1]-a[1]))
    return metres(p, xy), t, xy


def build_network(roads, blocked, places):
    """Store one copy of each arc shape for all origins and destinations."""
    cells = defaultdict(list)
    for place in places:
        for cell in grid_range(place["point"], place["point"], 1):
            cells[cell].append(place)
    uses, best = Counter(), {}
    for _, _, _, _, nodes in roads:
        uses.update(n[0] for n in nodes)
        for a, b in zip(nodes, nodes[1:]):
            if a[0] == b[0] or a[0] in blocked or b[0] in blocked:
                continue
            if a[0] > b[0]:
                a, b = b, a
            for cell in grid_range(a[1:], b[1:]):
                for place in cells.get(cell, ()):
                    key = place["id"]
                    offset, t, xy = projection(place["point"], a[1:], b[1:])
                    candidate = (offset, a[0], b[0], t, xy)
                    if offset <= MAX_SNAP_M and (key not in best or candidate < best[key]):
                        best[key] = candidate
    splits, anchors, stops = defaultdict(dict), {}, set()
    next_id = -1
    for key, (offset, a, b, t, xy) in sorted(best.items()):
        if t in (0, 1):
            node = a if t == 0 else b
        else:
            entries = splits[a,b]
            if t not in entries:
                entries[t] = [next_id, *xy]
                next_id -= 1
            node = entries[t][0]
        anchors[key] = [node, round(offset)]
        stops.add(node)

    arcs = []
    for forward, backward, _, _, nodes in roads:
        chain = []
        for a, b in zip(nodes, nodes[1:]):
            if a[0] == b[0]:
                continue
            if a[0] in blocked or b[0] in blocked:
                append_arc(arcs, chain, forward, backward)
                chain = []
                continue
            if not chain:
                chain = [a]
            pair = tuple(sorted((a[0],b[0])))
            middle = splits.get(pair, {})
            for n in [*(middle[t] for t in sorted(middle, reverse=a[0]>b[0])), b]:
                chain.append(n)
                # Preserve junctions and all access points as routable nodes.
                if n[0] in stops or uses[n[0]] > 1 or n is nodes[-1]:
                    append_arc(arcs, chain, forward, backward)
                    chain = [n]
        if len(chain)>1:
            append_arc(arcs, chain, forward, backward)
    positions = {key: [round(x, 6) for x in match[4]] for key, match in best.items()}
    return {"anchors": anchors, "arcs": arcs, "positions": positions}


def append_arc(arcs, chain, forward, backward):
    if len(chain) < 2 or chain[0][0] == chain[-1][0]:
        return
    coords = [[round(n[1]*1_000_000), round(n[2]*1_000_000)] for n in chain]
    length = sum(math.hypot((x2-x1)*METRES_X/1e6, (y2-y1)*METRES_Y/1e6)
                 for (x1,y1), (x2,y2) in zip(coords, coords[1:]))
    # Delta-code the shape once for compact offline storage.
    deltas = [coords[0]]
    deltas.extend([[x2-x1,y2-y1] for (x1,y1), (x2,y2) in zip(coords,coords[1:])])
    arcs.append([chain[0][0],chain[-1][0],int(forward)+2*int(backward),round(length,3),deltas])

