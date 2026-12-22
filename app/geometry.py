"""Slicing templates. All constraints and all shared boundaries use wall centrelines."""

from dataclasses import dataclass
from itertools import combinations

from shapely.geometry import LineString, box

from .compass import entrance_wall
from .schema import Config, Opening, Plan, Room, Segment

# label, minimum width and depth in mm
ROOMS = {
    "master": ("Master bedroom", 2800, 2900),
    "bed": ("Bedroom 2", 2600, 2700),
    "bed3": ("Bedroom 3", 2600, 2650),
    "attached": ("En suite", 1450, 1700),
    "living": ("Living room", 2950, 3000),
    "dining": ("Dining", 2400, 2100),
    "kitchen": ("Kitchen", 2250, 2200),
    "bath": ("Bathroom", 1500, 1650),
    "utility": ("Utility", 1250, 1300),
    "balcony": ("Balcony", 1300, 1200),
    "pooja": ("Pooja", 1250, 1200),
    "stairs": ("Staircase", 1950, 3300),
    "lift": ("Lift", 1650, 1650),
    "parking": ("Parking", 2650, 4800),
    "hall": ("Corridor", 1300, 1300),
}


@dataclass
class Node:
    axis: str
    children: list
    weights: list


def split(axis, *parts):
    parts = [(child, weight) for child, weight in parts if child]
    if not parts:
        return None
    if len(parts) == 1:
        return parts[0][0]
    return Node(axis, *map(list, zip(*parts)))


def template(c, prefix):
    def r(key):
        return prefix + key

    mirror = c.mirror != (prefix == "b_")
    suite = [(r("attached") if c.attached else None, 1.55), (r("master"), 3.5)]
    master = split("w", *(suite[::-1] if mirror else suite))
    private = [(master, 5), (r("bed") if c.bhk >= 2 else None, 4.5)]
    if c.bhk == 1:
        private.append((r("bath"), 2.2))
    if c.reverse:
        private.reverse()
    core = split("h", (r("dining"), 4), (r("living"), 5.5))
    kitchen = split(
        "h", (r("utility") if c.utility else None, 1.45), (r("kitchen"), 3.3)
    )
    service = [(kitchen, 3.45)]
    if c.bhk >= 2:
        service.append((r("bath"), 2.05))
    if c.pooja:
        service.append((r("pooja"), 1.55))
    if c.bhk == 3:
        service.append((r("bed3"), 3.6))
    if c.balcony:
        service.append((r("balcony"), 1.8))
    if c.reverse:
        service.reverse()
    columns = [
        (split("h", *private), 5 if c.attached else 4.15),
        (core, 4.5),
        (split("h", *service), 3.55 if c.bhk == 3 else 3.35),
    ]
    if mirror:
        columns.reverse()
    return split("w", *columns)


def layout(c):
    m = c.margins
    if (
        c.w + m.get("left", c.setback) + m.get("right", c.setback) > c.plotW
        or c.h + m.get("front", c.setback) + m.get("rear", c.setback) > c.plotH
    ):
        raise ValueError(
            "Building and setbacks exceed the plot. Reduce the footprint or setback."
        )
    extras = split(
        "h",
        ("stairs" if c.stairs or c.floors > 1 else None, 4),
        ("lift" if c.lift else None, 2),
        ("parking" if c.parking else None, 5),
    )
    single = c.flats == 1
    units = split(
        "w",
        (template(c, "" if single else "a_"), 12),
        (template(c, "b_") if not single else None, 12),
    )
    body = split("h", (units, 9), ("hall" if not single else None, 1.5))
    root = split("w", (body, 12 * c.flats), (extras, 2.95 if c.parking else 2.3))
    result = []
    if c.partition:

        def keys(n):
            if isinstance(n, str):
                return [n]
            return [rid for child in n.children for rid in keys(child)]

        ids = keys(root)
        if set(ids) != set(c.partition) or (set(c.sizes) | set(c.extraWindows)) - set(
            ids
        ):
            raise ValueError("Room list has changed. Rebuild the layout first.")
        for rid in ids:
            cell = c.partition[rid]
            kind = rid.split("_")[-1]
            name, mw, mh = ROOMS[kind]
            extra = max(0, c.wall - 150)
            if cell.w < mw + extra or cell.h < mh + extra:
                raise ValueError(
                    f"{name} needs at least {mw + extra} × {mh + extra} mm. Move the wall less."
                )
            for axis in ("w", "h"):
                size = c.sizes.get(rid)
                if (
                    size
                    and getattr(size, "lock" + axis.upper())
                    and getattr(size, axis) != getattr(cell, axis)
                ):
                    raise ValueError(f"Unlock the {name} measurement first.")
            result.append(Room(id=rid, name=name, kind=kind, **cell.model_dump()))
        return result

    def limits(n, axis):
        if isinstance(n, str):
            kind = n.split("_")[-1]
            minimum = ROOMS[kind][1 if axis == "w" else 2] + max(0, c.wall - 150)
            value = getattr(c.sizes[n], axis) if n in c.sizes else None
            if value is not None and value < minimum:
                raise ValueError(
                    f"{ROOMS[kind][0]} needs at least {minimum} mm on this axis. Increase the measurement."
                )
            # Preserve legacy plans and exact spans. Reserve service room space
            # before distributing the rest to the principal rooms.
            if c.compact and kind == "parking":
                minimum = max(minimum, 3400 if axis == "w" else 5300)
            cap = 100000
            if c.compact and axis == "h":
                cap = {
                    "bath": 2250,
                    "pooja": 1550,
                    "utility": 1850,
                    "balcony": 1850,
                    "lift": 2300,
                }.get(kind, cap)
            return (value, value) if value else (minimum, max(minimum, cap))
        pairs = [limits(k, axis) for k in n.children]
        lo, hi = zip(*pairs)
        return (sum(lo), sum(hi)) if axis == n.axis else (max(lo), min(hi))

    def place(n, x, y, w, h):
        if isinstance(n, str):
            kind = n.split("_")[-1]
            name = ROOMS[kind][0]
            result.append(Room(id=n, kind=kind, name=name, x=x, y=y, w=w, h=h))
            return
        axis = n.axis
        bounds = [limits(k, axis) for k in n.children]
        left = w if axis == "w" else h
        sizes = [None] * len(n.children)
        # Resolve fixed spans and minimums before apportioning the remaining space.
        while None in sizes:
            ids = [j for j, v in enumerate(sizes) if v is None]
            total = sum(n.weights[j] for j in ids)
            for j in sorted(ids, key=lambda j: bounds[j][1] - bounds[j][0]):
                a, b = bounds[j]
                desired = round(left * n.weights[j] / total)
                if a == b or desired < a or desired > b:
                    sizes[j] = min(b, max(a, desired))
                    left -= sizes[j]
                    break
            else:
                for j in ids:
                    sizes[j] = round(left * n.weights[j] / total)
                    total -= n.weights[j]
                    left -= sizes[j]
        for k, span in zip(n.children, sizes):
            if axis == "w":
                place(k, x, y, span, h)
                x += span
            else:
                place(k, x, y, w, span)
                y += span

    for axis in ("w", "h"):
        lo, hi = limits(root, axis)
        if not lo <= getattr(c, axis) <= hi:
            direction = "width" if axis == "w" else "length"
            if lo > hi or getattr(c, axis) > hi:
                raise ValueError(
                    f"Conflicting {direction} constraints. Release a fixed room measurement on the same row or column."
                )
            raise ValueError(
                f"This plan needs {lo} mm ({lo / 304.8:.1f} ft) of {direction}. Enlarge the building or remove a room or constraint."
            )
    place(root, 0, 0, c.w, c.h)
    ids = {r.id for r in result}
    if (set(c.sizes) | set(c.extraWindows)) - ids:
        raise ValueError(
            "A measured room or extra window no longer exists. Reset room constraints first."
        )
    return result


def rect(r, margin=0):
    return box(r.x + margin, r.y + margin, r.x + r.w - margin, r.y + r.h - margin)


def line(s):
    return LineString(
        [
            (s.x, s.y),
            (s.x + (0 if s.vertical else s.span), s.y + (s.span if s.vertical else 0)),
        ]
    )


def walls_for(c, rooms):
    walls = []

    def wall(x, y, v, n, a, b=None):
        if n > 0:
            walls.append(
                Segment(
                    id=f"w{len(walls)}",
                    x=x,
                    y=y,
                    vertical=v,
                    span=n,
                    a=a.id,
                    b=b.id if b else None,
                )
            )

    for r in rooms:
        if r.x == 0:
            wall(0, r.y, True, r.h, r)
        if r.y == 0:
            wall(r.x, 0, False, r.w, r)
        if r.x + r.w == c.w:
            wall(c.w, r.y, True, r.h, r)
        if r.y + r.h == c.h:
            wall(r.x, c.h, False, r.w, r)
    for r, s in combinations(rooms, 2):
        a, b = sorted([r, s], key=lambda t: t.x)
        if a.x + a.w == b.x:
            y = max(a.y, b.y)
            wall(b.x, y, True, min(a.y + a.h, b.y + b.h) - y, a, b)
        a, b = sorted([r, s], key=lambda t: t.y)
        if a.y + a.h == b.y:
            x = max(a.x, b.x)
            wall(x, b.y, False, min(a.x + a.w, b.x + b.w) - x, a, b)
    return walls


def openings_for(c, rooms, walls):
    result = []
    byid = {r.id: r for r in rooms}
    entry, entry_offset = entrance_wall(c, walls, byid)

    def add(w, kind, span, offset, into):
        side = (
            1
            if (into.x if w.vertical else into.y) == (w.x if w.vertical else w.y)
            else -1
        )
        result.append(
            Opening(
                **{
                    **w.model_dump(),
                    "id": f"o{len(result)}",
                    "span": span,
                    "x": w.x + (0 if w.vertical else offset),
                    "y": w.y + (offset if w.vertical else 0),
                },
                kind=kind,
                wall=w.id,
                side=side,
            )
        )

    for r in rooms:
        outer = [w for w in walls if not w.b and w.a == r.id]
        bottom = next(
            (
                w
                for w in outer
                if w.id == entry
                or (r.kind == "parking" and not w.vertical and w.y == c.h)
            ),
            None,
        )
        if bottom:
            span = min(
                (3300 if c.compact else 2450) if r.kind == "parking" else c.door + 150,
                bottom.span - c.wall - 180,
            )
            if span < c.door:
                raise ValueError("Entry too narrow. Reduce the door width.")
            add(
                bottom,
                "passage" if r.kind == "parking" else "entry",
                span,
                entry_offset
                if bottom.id == entry and entry_offset is not None
                else (bottom.span - span) // 2,
                r,
            )
        windows = 0
        if (
            r.kind
            not in (
                "parking",
                "hall",
                "lift",
                "balcony",
                "attached",
                "stairs",
                "pooja",
                "utility",
            )
            or r.id in c.extraWindows
        ):
            needed = 1 + (r.id in c.extraWindows)
            for w in sorted(outer, key=lambda w: (not w.vertical, -w.span)):
                if any(o.wall == w.id for o in result):
                    continue
                count = 2 if needed == 2 and w.span > 2 * c.window + 600 else 1
                for j in range(count):
                    space = w.span // count
                    size = min(
                        c.window,
                        space - 2 * c.wall - 250,
                        900 if r.kind == "bath" else c.window,
                    )
                    if size < 550:
                        continue
                    add(w, "window", size, j * space + (space - size) // 2, r)
                    windows += 1
                if windows >= needed:
                    break
        if r.id in c.extraWindows and windows < 2:
            raise ValueError(
                f"No spare exterior wall for a second window in {r.name}. Try a smaller window or another room."
            )
    # Grow from the common spaces. Prefer public access over passing through bedrooms.
    accessible = {o.a for o in result if o.kind == "entry"}
    public = {"living", "dining", "hall"}
    while len(accessible) < len(rooms):
        options = []
        for w in walls:
            if not w.b or (w.a in accessible) == (w.b in accessible):
                continue
            a, b = (
                (byid[w.a], byid[w.b]) if w.a in accessible else (byid[w.b], byid[w.a])
            )
            if b.kind == "attached" and a.kind != "master":
                continue
            if b.kind == "utility" and a.kind != "kitchen":
                continue
            if a.kind in ("lift", "attached", "bath", "pooja", "utility"):
                continue
            if a.kind == "hall" and b.kind not in (
                "living",
                "stairs",
                "parking",
                "lift",
            ):
                continue
            if (
                a.id[:2] in ("a_", "b_")
                and b.id[:2] in ("a_", "b_")
                and a.id[0] != b.id[0]
            ):
                continue
            if w.span < c.door + c.wall + 130:
                continue
            score = (
                0
                if a.kind in public
                else 1
                if a.kind in ("kitchen", "balcony", "stairs", "parking")
                else 2
            )
            options.append(((score, b.kind not in public, -w.span), w, b, a))
        if not options:
            missing = ", ".join(byid[k].name for k in byid if k not in accessible)
            raise ValueError(
                f"No clear doorway to {missing}. Increase the building size, reduce door width or change the arrangement."
            )
        _, w, b, a = min(options, key=lambda opt: opt[0])
        passage = {a.kind, b.kind} == {"living", "dining"}
        span = w.span - 2 * (c.wall + 160) if passage else c.door
        offset = (
            (w.span - span) // 2 if passage else min(c.wall + 220, (w.span - span) // 2)
        )
        if b.kind in ("master", "kitchen") and w.span > 2400:
            offset = w.span - span - offset
        # Keep the car bay clear. Open toward the stair landing instead.
        into = a if c.compact and b.kind == "parking" else b
        add(w, "passage" if passage else "door", span, offset, into)
        accessible.add(b.id)
    return result


def wall_key(w):
    side = "x" if w.vertical else "y"
    outer = "end" if (w.x if w.vertical else w.y) else "start"
    return f"{side}_{w.a}_{w.b or outer}"


def cut_key(p, o):
    if o.kind == "entry":
        return "entry"
    if o.kind == "window":
        windows = [j.id for j in p.openings if j.kind == "window" and j.a == o.a]
        return f"window_{o.a}_{windows.index(o.id)}"
    return o.kind + "_" + "_".join(sorted([o.a, o.b or "outside"]))


def generate(c: Config):
    rooms = layout(c)
    walls = walls_for(c, rooms)
    spans = {wall_key(w): (w.x, w.y, w.span) for w in walls}
    for key, locked in c.wallLocks.items():
        if spans.get(key) != locked:
            raise ValueError(
                "A connected wall is locked. Unlock it before changing this edge."
            )
    p = Plan(rooms=rooms, walls=walls, openings=openings_for(c, rooms, walls))
    for o in p.openings:
        cut = c.cuts.get(cut_key(p, o))
        if not cut:
            continue
        w = next(w for w in walls if w.id == o.wall)
        margin = c.wall // 2 + 40
        if cut.offset < margin or cut.offset + cut.span > w.span - margin:
            raise ValueError(
                f"That {o.kind} would reach a wall junction. Reduce its width or offset."
            )
        if (
            o.kind in ("door", "entry")
            and cut.span
            > min((r.w if w.vertical else r.h) for r in rooms if r.id in (o.a, o.b))
            - c.wall
        ):
            raise ValueError("This doorway is too wide to swing into the room.")
        o.x = w.x + (0 if w.vertical else cut.offset)
        o.y = w.y + (cut.offset if w.vertical else 0)
        o.span = cut.span
    return p
