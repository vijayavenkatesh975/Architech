"""Geometric clearance checks shared by auto placement, editor, imports and chat."""

import json
from pathlib import Path
from uuid import uuid4

from shapely.affinity import rotate
from shapely.geometry import Point, box
from shapely.ops import unary_union

from .geometry import line, rect
from .schema import Item

CATALOG = json.loads(Path("web/assets/catalog.json").read_text())
PLATFORMS = {"counter", "corner"}
FIXTURES = {"stove", "sink"}
LOW = {
    "night",
    "coffee",
    "counter",
    "corner",
    "wc",
    "basin",
    "sink",
    "stove",
    "washer",
    "plant",
    "tub",
}


def footprint(i):
    x, y = i.x - i.w / 2, i.y - i.h / 2
    shape = box(x, y, x + i.w, y + i.h)
    if i.asset in ("corner", "sectional"):
        cut = (
            box(x + i.w * 0.25, y + i.h * 0.32, x + i.w, y + i.h)
            if i.asset == "corner"
            else box(x, y + i.h * 0.6, x + i.w * 0.63, y + i.h)
        )
        from shapely.affinity import scale

        shape = scale(
            shape.difference(cut),
            -1 if i.flipX else 1,
            -1 if i.flipY else 1,
            origin=(i.x, i.y),
        )
    return rotate(shape, i.rotation, origin=(i.x, i.y))


def clearance(p, r):
    doors = []
    windows = []
    portals = []
    for o in p.plan.openings:
        if r.id not in (o.a, o.b):
            continue
        d = line(o)
        if o.kind == "window":
            windows.append(d.buffer(350, cap_style=2))
            continue
        side = 1 if (r.x if o.vertical else r.y) == (o.x if o.vertical else o.y) else -1
        depth = 600 if o.kind == "passage" else o.span if side == o.side else 630
        doors.append(d.buffer(depth + 60, cap_style=2))
        x, y = d.centroid.coords[0]
        portals.append(
            Point(
                x + side * 430 if o.vertical else x, y if o.vertical else y + side * 430
            )
        )
    return unary_union(doors), unary_union(windows), portals


class Space:
    def __init__(self, p, r):
        self.room = r
        self.bounds = rect(r, p.config.wall / 2)
        self.doors, self.windows, self.portals = clearance(p, r)
        self.taken = [(j.asset, footprint(j)) for j in p.items if j.room == r.id]

    def error(self, i):
        poly = footprint(i)
        if not self.bounds.covers(poly):
            return "crosses a wall"
        if poly.intersects(self.doors):
            return "blocks a door or passage"
        if i.asset not in LOW and poly.intersects(self.windows):
            return "blocks a window"
        for key, other in self.taken:
            if not poly.intersects(other) or poly.touches(other):
                continue
            if (i.asset in FIXTURES and key in PLATFORMS and other.covers(poly)) or (
                i.asset in PLATFORMS and key in FIXTURES and poly.covers(other)
            ):
                continue
            return "overlaps " + CATALOG[key]["name"].lower()
        if len(self.portals) > 1:
            free = self.bounds.buffer(-260).difference(
                unary_union([poly, *[s for _, s in self.taken]]).buffer(260)
            )
            zones = getattr(free, "geoms", [free])
            if not any(all(z.covers(pt) for pt in self.portals) for z in zones):
                return "cuts off the walking path"
        return None


def validate_items(p):
    items = p.items
    empty = p.model_copy(update={"items": []})
    spaces = {r.id: Space(empty, r) for r in p.plan.rooms}
    for i in items:
        if i.asset not in CATALOG or i.room not in spaces:
            raise ValueError("Unknown asset or room.")
        s = spaces[i.room]
        error = s.error(i)
        if error:
            raise ValueError(
                f"{CATALOG[i.asset]['name']} {error} in {s.room.name}. Try moving or resizing it."
            )
        s.taken.append((i.asset, footprint(i)))


def candidates(space, i, preferred=None, at=None):
    left, top, right, bottom = space.bounds.bounds
    cx, cy = round((left + right) / 2), round((top + bottom) / 2)
    if at:
        i.x, i.y, i.rotation = at
        yield i
    for a in (preferred if preferred is not None else 0, 90, 180, 270, 0):
        i.rotation = a
        w, h = (i.h, i.w) if a % 180 else (i.w, i.h)
        x1, x2 = round(left + w / 2) + 24, round(right - w / 2) - 24
        y1, y2 = round(top + h / 2) + 24, round(bottom - h / 2) - 24
        if x1 > x2 or y1 > y2:
            continue
        if i.asset.startswith("table") or i.asset == "coffee":
            i.x, i.y = cx, cy
            yield i
        for fraction in (
            [0, 1, 0.5]
            if i.asset
            in ("corner", "plant", "fridge", "wc", "basin", "shower", "night")
            else [0.5, 0, 1, 0.25, 0.75]
        ):
            i.x = (
                x2 if a == 90 else x1 if a == 270 else round(x1 + (x2 - x1) * fraction)
            )
            i.y = y1 if a == 0 else y2 if a == 180 else round(y1 + (y2 - y1) * fraction)
            yield i
    i.rotation = 0
    for u in (0.5, 0.2, 0.8, 0.35, 0.65):
        for v in (0.5, 0.2, 0.8, 0.35, 0.65):
            i.x = round(left + (right - left) * u)
            i.y = round(top + (bottom - top) * v)
            yield i


def drop(p, key, x, y, room=""):
    r = next(
        (r for r in p.plan.rooms if r.x < x < r.x + r.w and r.y < y < r.y + r.h), None
    )
    if not r or room and room != r.id:
        raise ValueError("Drop the item inside a room.")
    data = CATALOG[key]
    i = Item(id=uuid4().hex, asset=key, room=r.id, x=x, y=y, w=data["w"], h=data["h"])
    space = Space(p, r)
    issue = space.error(i)
    if issue:
        # Keep the pointer inside the footprint when snapping a drop near a wall.
        for dx, dy in nearby(400):
            i.x, i.y = x + dx, y + dy
            if not space.error(i):
                break
        else:
            raise ValueError(
                f"{data['name']} {issue}. Try a clearer spot or click the item for automatic placement."
            )
    p.items.append(i)


def nearby(limit):
    for step in range(100, limit + 1, 100):
        for dx, dy in (
            (1, 0),
            (-1, 0),
            (0, 1),
            (0, -1),
            (1, 1),
            (-1, 1),
            (1, -1),
            (-1, -1),
        ):
            yield dx * step, dy * step


def place(p, r, key, preferred=None, at=None):
    if key not in CATALOG:
        raise ValueError("Choose an asset from the library.")
    data = CATALOG[key]
    i = Item(id=uuid4().hex, asset=key, room=r.id, w=data["w"], h=data["h"], x=0, y=0)
    space = Space(p, r)
    for candidate in candidates(space, i, preferred, at):
        if not space.error(candidate):
            p.items.append(candidate)
            return candidate


SCHEMES = {
    "master": ["queen double single", "night", "night", "wardrobe"],
    "bed": ["double single", "night", "desk", "wardrobe"],
    "bed3": ["single", "desk"],
    "living": ["sofa loveseat armchair", "console tv", "coffee", "plant"],
    "dining": ["table4 table2", "plant"],
    "kitchen": ["corner counter", "stove", "sink", "fridge"],
    "bath": ["wc", "basin", "shower"],
    "attached": ["wc", "basin", "shower"],
    "utility": ["washer", "storage"],
    "pooja": ["altar", "plant"],
    "balcony": ["plant", "chair", "plant"],
}


def furnish(p):
    p.items = []
    notes = []
    for r in p.plan.rooms:
        p.finishes.setdefault(
            r.id,
            "oak"
            if r.kind in ("master", "bed", "bed3", "living")
            else "tile"
            if r.kind in ("bath", "attached", "kitchen", "utility", "balcony")
            else "marble",
        )
        first = None
        for j, choices in enumerate(SCHEMES.get(r.kind, [])):
            found = None
            for k in choices.split():
                pref = None
                at = None
                if first:
                    a = int(first.rotation)
                    if k in ("console", "tv", "coffee"):
                        pref = (a + 180) % 360
                        offset = round(
                            min(r.h if a % 180 == 0 else r.w, 4500)
                            * (0.28 if k == "coffee" else 0.63)
                        )
                        dx, dy = 0, offset
                        for _ in range(a // 90):
                            dx, dy = -dy, dx
                        at = (first.x + dx, first.y + dy, pref)
                    if k in FIXTURES or k == "night":
                        dx = round((first.w / 2 + 270) * (-1 if j == 1 else 1))
                        dy = round(-first.h / 2 + 220)
                        if k in FIXTURES:
                            dx = round(first.w * (0.27 if j == 1 else -0.27))
                            dy = round(-first.h / 2 + 300)
                        for _ in range(a // 90):
                            dx, dy = -dy, dx
                        at = (first.x + dx, first.y + dy, a)
                found = place(p, r, k, pref, at)
                if found:
                    break
            if j == 0:
                first = found
            label = CATALOG[choices.split()[0]]["name"]
            if not found:
                notes.append(f"{r.name} • {label} could not fit.")
            elif k != choices.split()[0]:
                notes.append(f"{r.name} • Used {CATALOG[k]['name']} for clearance.")
    return notes
