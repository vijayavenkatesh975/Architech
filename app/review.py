"""Advisory checks for free drawings. The user decides how to resolve them."""

from shapely.geometry import box
from shapely.ops import unary_union
from shapely.strtree import STRtree

from .layout import shape
from .vastu import report


def review(p):
    messages = []

    def warn(text):
        if text not in messages and len(messages) < 50:
            messages.append(text)

    objects = p.drawing
    outlines = [shape(o) for o in objects]
    rooms = [poly for o, poly in zip(objects, outlines) if o.kind == "room"]
    interior = unary_union(rooms)
    tree = STRtree(outlines)
    walls = {"partition", "wall"}
    solids = {"asset", "lift", "stairs", "car", "suv", "bike", "scooter"}
    doors = {"entry", "door", "passage"}
    sheet = box(0, 0, p.config.w, p.config.h).buffer(p.config.wall / 2 + 1)
    for i, (o, poly) in enumerate(zip(objects, outlines)):
        label = o.label or o.kind.title()
        if o.kind in walls | {"room"} and not sheet.covers(poly):
            warn(f"{label} exceeds the footprint. Resize it or move it inside.")
        if o.kind == "asset" and rooms and not interior.buffer(5).covers(poly):
            warn(f"{label} is outside a marked room. Check its location.")
        if o.kind == "room" and poly.buffer(-450).is_empty:
            warn(f"{label} has limited circulation. Increase its clear width.")
        if o.kind == "parking" and min(o.w, o.h) < 1150:
            warn("Parking is too narrow. Check vehicle and aisle dimensions.")
        if o.kind == "dimension":
            continue
        reach = poly.buffer(o.w if o.kind in doors else 220)
        near = [j for j in tree.query(reach, predicate="intersects") if j != i]
        if o.kind in walls and not any(objects[j].kind in walls for j in near):
            warn(f"{label} appears isolated. Check both endpoints.")
        if (
            o.kind in doors | {"window"}
            and not o.wallId
            and not any(objects[j].kind in walls for j in near)
        ):
            warn(f"{label} needs a wall. Snap it to a segment.")
        if o.kind == "room" and not any(
            objects[j].kind in doors and poly.boundary.distance(outlines[j]) < 220
            for j in near
        ):
            warn(f"{label} has no marked entrance. Add a door or passage.")
        for j in near:
            b = objects[j]
            name = b.label or b.kind
            if o.kind in doors and b.kind in solids:
                warn(f"Check clearance near {label}. Move {name} clear of the opening.")
            if j < i or not (
                o.kind == b.kind == "room"
                or (o.kind in solids and b.kind in solids | walls)
                or (b.kind in solids and o.kind in walls)
                or (o.kind in doors | {"window"} and b.kind in doors | {"window"})
            ):
                continue
            if {o.asset, b.asset} & {"sink", "stove"} and {o.asset, b.asset} & {
                "counter",
                "corner",
            }:
                continue
            if poly.intersection(outlines[j]).area > 100:
                warn(f"{label} overlaps {name}. Move or resize one.")
    for rule in report(p.config, p.plan, objects, p.items)["rules"]:
        if not rule["ok"]:
            warn(
                f"{rule['name']} is {rule['direction']}. You selected {rule['suggestion']}."
            )
    return messages


def schedule(p):
    """Measure a room once, removing only actual intersections with wall footprints."""
    from .geometry import line, rect
    from .layout import shape

    rooms = [(r.id, rect(r)) for r in p.plan.rooms]
    walls = [line(w).buffer(p.config.wall / 2, cap_style=2) for w in p.plan.walls]
    for obj in p.drawing:
        if obj.kind in {"wall", "partition"}:
            walls.append(shape(obj))
        elif obj.kind in {"room", "parking"}:
            rooms.append((obj.id, shape(obj)))
    structure = unary_union(walls)
    entries = {}
    for key, poly in rooms:
        entries[key] = {
            "clear": round(poly.difference(structure).area),
            "envelope": round(poly.area),
            "segments": [round(edge) for edge in _edges(poly)],
        }
    return {
        "rooms": entries,
        "covered": round(unary_union([poly for _, poly in rooms] + walls).area),
    }


def _edges(poly):
    from itertools import pairwise
    from math import dist

    return [dist(a, b) for a, b in pairwise(poly.exterior.coords)]
