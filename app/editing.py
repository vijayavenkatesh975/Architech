"""Single mutation path for inspector fields, pointer gestures and model actions."""

from typing import Literal

from pydantic import Field

from .compass import bearing
from .floors import rebuild
from .geometry import cut_key, generate
from .schema import Cell, Cut, Direction, Key, Model, Project, Size
from .validation import check_locks, validate_plan


class Edit(Model):
    kind: Literal["wall", "room", "opening", "swap", "direction", "orient", "lock"]
    id: Key
    other: Key | None = None
    edge: Literal["left", "right", "top", "bottom", "start", "end"] | None = None
    dx: int = Field(default=0, ge=-100000, le=100000)
    dy: int = Field(default=0, ge=-100000, le=100000)
    width: int | None = Field(default=None, gt=0, le=100000)
    length: int | None = Field(default=None, gt=0, le=100000)
    offset: int | None = Field(default=None, ge=0, le=100000)
    span: int | None = Field(default=None, ge=450, le=100000)
    direction: Direction | None = None
    lockW: bool | None = None
    lockH: bool | None = None


class Change(Model):
    project: Project
    edit: Edit


def find(objects, key):
    match = next((j for j in objects if j.id == key), None)
    if match is None:
        raise ValueError("Select an existing element in the current plan.")
    return match


def split_line(c, rooms, vertical, coord, low, high, delta):
    """Follow a partition across T junctions, stopping at a full cross junction."""
    if not delta:
        return
    axis, size, along, extent = (
        ("x", "w", "y", "h") if vertical else ("y", "h", "x", "w")
    )
    span = getattr(c, size)
    if coord in (0, span):
        # Outer edges resize the footprint. Rebase its top left to (0,0).
        new = span + delta if coord else span - delta
        sides = ("left", "right") if vertical else ("front", "rear")
        if (
            not 0
            < new
            <= getattr(c, "plot" + size.upper())
            - sum(c.margins.get(k, c.setback) for k in sides)
        ):
            raise ValueError("The exterior wall would exceed the plot or setback.")
        setattr(c, size, new)
        low, high = 0, 100000
    connected = {}
    while True:
        count = len(connected)
        for r in rooms:
            start = getattr(r, axis)
            end = start + getattr(r, size)
            a = getattr(r, along)
            b = a + getattr(r, extent)
            if coord in (start, end) and max(a, low) < min(b, high):
                connected[r.id] = start == coord
                low, high = min(low, a), max(high, b)
        if count == len(connected):
            break
    if not connected:
        raise ValueError("This endpoint is fixed. Try moving the connected wall.")
    for r in rooms:
        if r.id in connected:
            if connected[r.id]:
                setattr(r, axis, getattr(r, axis) + delta)
            setattr(r, size, getattr(r, size) + (-delta if connected[r.id] else delta))
        if coord == 0:
            setattr(r, axis, getattr(r, axis) - delta)
        if getattr(r, size) <= 0 or getattr(r, axis) < 0:
            raise ValueError("The drag would invert a room.")


def edge_move(c, rooms, r, edge, delta):
    vertical = edge in ("left", "right")
    pos = (r.x if vertical else r.y) + (
        r.w if edge == "right" else r.h if edge == "bottom" else 0
    )
    low, span = (r.y, r.h) if vertical else (r.x, r.w)
    split_line(c, rooms, vertical, pos, low, low + span, delta)


def resize_room(c, rooms, r, width, height):
    for value, size, start, negative, positive in [
        (width, "w", "x", "left", "right"),
        (height, "h", "y", "top", "bottom"),
    ]:
        if value is None:
            continue
        delta = value - getattr(r, size)
        if (
            getattr(r, start) + getattr(r, size) == getattr(c, size)
            and getattr(r, start) > 0
        ):
            edge_move(c, rooms, r, negative, -delta)
        else:
            edge_move(c, rooms, r, positive, delta)


def swap(rooms, key, other):
    a, b = find(rooms, key), find(rooms, other)
    if a.id == b.id:
        raise ValueError("Choose two different rooms.")
    if a.id[:2] in ("a_", "b_") and a.id[:2] != b.id[:2]:
        raise ValueError("Move rooms within the same dwelling.")
    if any(r.kind in ("hall", "parking", "stairs", "lift") for r in (a, b)):
        raise ValueError("Keep shared circulation and service spaces in place.")
    for k in ("x", "y", "w", "h"):
        av, bv = getattr(a, k), getattr(b, k)
        setattr(a, k, bv)
        setattr(b, k, av)


def partition(c, rooms):
    c.partition = {r.id: Cell(x=r.x, y=r.y, w=r.w, h=r.h) for r in rooms}
    for r in rooms:
        size = c.sizes.get(r.id)
        if size:
            for axis in ("w", "h"):
                if getattr(size, "lock" + axis.upper()):
                    if getattr(size, axis) != getattr(r, axis):
                        raise ValueError(f"Unlock the {r.name} measurement first.")
                elif getattr(size, axis) is not None:
                    setattr(size, axis, getattr(r, axis))
    plan = generate(c)
    validate_plan(c, plan)
    return c, plan


def room_in_direction(c, plan, key, direction):
    current = find(plan.rooms, key)
    if bearing(c, current) == direction:
        return c, plan
    for target in plan.rooms:
        if bearing(c, target) != direction:
            continue
        rooms = [r.model_copy() for r in plan.rooms]
        try:
            swap(rooms, key, target.id)
            return partition(c.model_copy(deep=True), rooms)
        except ValueError:
            continue
    raise ValueError(
        f"No compatible room in the {direction} sector. Move a partition or swap rooms manually."
    )


def wall_end(c, rooms, w, start, delta):
    if not delta:
        return
    coord = (w.y if w.vertical else w.x) + (0 if start else w.span)
    for key in (w.a, w.b):
        if not key:
            continue
        r = find(rooms, key)
        pos = r.y if w.vertical else r.x
        size = r.h if w.vertical else r.w
        if coord == (pos if start else pos + size):
            edge = (
                ("top" if start else "bottom")
                if w.vertical
                else ("left" if start else "right")
            )
            return edge_move(c, rooms, r, edge, delta)
    raise ValueError("Select the connected partition to adjust this endpoint.")


def apply_edit(p, e, preview=False):
    if p.locked:
        raise ValueError("Architecture is locked. Unlock it to edit this plan.")
    c = p.config.model_copy(deep=True)
    rooms = [r.model_copy() for r in p.plan.rooms]
    c.vastu = "off"
    if e.kind == "orient":
        if not e.direction or e.id not in ("facing", "entrance", "road"):
            raise ValueError("Choose a compass direction.")
        setattr(c, e.id, e.direction)
        if e.id == "entrance" or (e.id == "facing" and c.entrance):
            c.cuts.pop("entry", None)
    elif e.kind == "opening":
        o = find(p.plan.openings, e.id)
        w = find(p.plan.walls, o.wall)
        key = cut_key(p.plan, o)
        locked = c.cuts[key].locked if key in c.cuts else False
        if locked and (e.span or e.offset != None or e.dx or e.dy):
            raise ValueError("Unlock this opening before changing it.")
        offset = o.x + o.y - w.x - w.y
        delta = e.dy if o.vertical else e.dx
        span = e.span or o.span
        if e.edge == "start":
            span -= delta
        if e.edge == "end":
            span += delta
        if e.edge != "end":
            offset += delta
        if e.offset is not None:
            offset = e.offset
        minimum = 450 if o.kind == "window" else 750
        if span < minimum or offset < 0:
            raise ValueError(
                f"Keep the opening on its wall and at least {minimum} mm wide."
            )
        c.cuts[key] = Cut(
            offset=offset, span=span, locked=locked if e.lockW is None else e.lockW
        )
    elif e.kind == "wall":
        from .geometry import wall_key

        w = find(p.plan.walls, e.id)
        if e.lockW is not None:
            if e.lockW:
                c.wallLocks[wall_key(w)] = (w.x, w.y, w.span)
            else:
                c.wallLocks.pop(wall_key(w), None)
            p.config = c
            return []
        if e.edge in ("start", "end") or e.span is not None:
            delta = e.dy if w.vertical else e.dx
            start = e.edge == "start"
            if e.span is not None:
                delta = (e.span - w.span) * (-1 if start else 1)
            wall_end(c, rooms, w, start, delta)
        else:
            low = w.y if w.vertical else w.x
            split_line(
                c,
                rooms,
                w.vertical,
                w.x if w.vertical else w.y,
                low,
                low + w.span,
                e.dx if w.vertical else e.dy,
            )
    elif e.kind == "swap":
        swap(rooms, e.id, e.other)
    elif e.kind == "direction":
        c, plan = room_in_direction(c, p.plan, e.id, e.direction)
        rooms = plan.rooms
    else:
        r = find(rooms, e.id)
        if e.kind == "lock":
            size = c.sizes.setdefault(r.id, Size())
            for axis, lock in (("w", e.lockW), ("h", e.lockH)):
                if lock is not None:
                    setattr(size, "lock" + axis.upper(), lock)
                    setattr(size, axis, getattr(r, axis) if lock else None)
        elif e.edge in ("left", "right", "top", "bottom"):
            edge_move(
                c, rooms, r, e.edge, e.dx if e.edge in ("left", "right") else e.dy
            )
        elif e.width or e.length:
            resize_room(c, rooms, r, e.width, e.length)
        else:
            moved = False
            for delta, pos, size, edges in (
                (e.dx, r.x, r.w, ("left", "right")),
                (e.dy, r.y, r.h, ("top", "bottom")),
            ):
                if (
                    delta
                    and pos > 0
                    and pos + size < (c.w if edges[0] == "left" else c.h)
                ):
                    for edge in edges:
                        edge_move(c, rooms, r, edge, delta)
                    moved = True
            if not moved:
                raise ValueError(
                    "An outside edge is fixed. Drag onto another room to swap, or pull an edge handle."
                )
    if e.kind in ("orient", "opening", "lock"):
        plan = generate(c)
        validate_plan(c, plan)
    else:
        c, plan = partition(c, rooms)
    if e.kind != "lock":
        check_locks(p, c)
    for key, cut in p.config.cuts.items():
        if cut.locked and (
            key not in c.cuts or not any(cut_key(plan, o) == key for o in plan.openings)
        ):
            raise ValueError("Unlock the affected opening first.")
    if preview:
        before = {r.id: r for r in p.plan.rooms}
        after = {r.id: r for r in plan.rooms}
        # Track each piece with its room during a drag. Finish with exact collision checks on release.
        for item in p.items:
            if item.room not in before or item.room not in after:
                continue
            old, new = before[item.room], after[item.room]
            item.x = new.x + round((item.x - old.x) * new.w / old.w)
            item.y = new.y + round((item.y - old.y) * new.h / old.h)
        p.config, p.plan = c, plan
        return []
    return rebuild(p, c, plan)


def reconfigure(p, c):
    check_locks(p, c)
    old = p.config
    structure = (
        "bhk",
        "flats",
        "attached",
        "pooja",
        "stairs",
        "lift",
        "parking",
        "balcony",
        "utility",
        "mirror",
        "reverse",
    )
    reset = any(getattr(c, k) != getattr(old, k) for k in structure) or (
        c.floors > 1
    ) != (old.floors > 1)
    if reset:
        c.partition = {}
        if any(cut.locked for cut in old.cuts.values()):
            raise ValueError("Unlock openings before changing the room list.")
        c.cuts = {}
        c.sizes = {k: s for k, s in c.sizes.items() if s.lockW or s.lockH}
    elif old.partition and c.partition:
        rooms = [r.model_copy() for r in p.plan.rooms]
        nw, nh = c.w, c.h
        c.w, c.h = old.w, old.h
        split_line(c, rooms, True, c.w, 0, c.h, nw - c.w)
        split_line(c, rooms, False, c.h, 0, c.w, nh - c.h)
        for r in rooms:
            size = c.sizes.get(r.id)
            if size and size != old.sizes.get(r.id):
                resize_room(c, rooms, r, size.w, size.h)
        partition(c, rooms)
    if (old.entrance, old.facing) != (c.entrance, c.facing):
        if old.cuts.get("entry") and old.cuts["entry"].locked:
            raise ValueError("Unlock the entrance first.")
        c.cuts.pop("entry", None)
    c.vastu = "off"
    plan = generate(c)
    validate_plan(c, plan)
    c.preferences = {
        k: v
        for k, v in c.preferences.items()
        if k == "entry" or any(r.id == k for r in plan.rooms)
    }
    return rebuild(p, c, plan)
