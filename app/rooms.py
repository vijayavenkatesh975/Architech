"""Corner subdivisions on the independent floor, in model millimetres."""

from typing import Literal
from uuid import uuid4

from shapely.geometry import box

from .layout import shape
from .schema import Element, Key, Length, Model, Project


class Division(Model):
    project: Project
    room: Key
    role: Literal[
        "attached", "dressing", "storage", "utility", "bed", "bath", "kitchen", "other"
    ] = "attached"
    corner: Literal["auto", "NW", "NE", "SW", "SE", "left", "right"] = "NW"
    w: Length = 1524
    h: Length = 2134
    merge: bool = False


def divide(req):
    if req.corner == "auto" and not req.merge:
        errors = []
        for corner in ("NW", "NE", "SW", "SE"):
            candidate = req.model_copy(deep=True)
            candidate.corner = corner
            try:
                notes = divide(candidate)
            except ValueError as exc:
                errors.append(str(exc))
            else:
                req.project.drawing = candidate.project.drawing
                return notes
        raise ValueError("No free corner. " + " ".join(dict.fromkeys(errors)))
    p = req.project
    items = p.drawing
    r = next((o for o in items if o.id == req.room and o.kind == "room"), None)
    if not r or not p.free or p.locked or r.fixed or r.rotation or r.parent:
        raise ValueError("Choose an unlocked, unrotated parent room.")
    old = [o for o in items if o.parent == r.id]
    if any(o.fixed for o in old):
        raise ValueError("Unlock the subdivision first.")
    previous = next((o for o in old if o.kind == "room"), None)
    if old:
        items[:] = [o for o in items if o.parent != r.id]
        r.points = r.originalPoints.copy()
        r.originalPoints = []
    elif req.merge:
        raise ValueError(
            "Choose a rectangular room to split, or a subdivided room to restore."
        )
    if req.merge:
        return []
    if r.flipX or r.flipY:
        raise ValueError("Restore the original orientation before splitting.")
    original = shape(r) if r.points else None
    r.originalPoints = r.points.copy()
    t = p.config.wall
    w = req.w
    strip = req.corner in ("left", "right")
    h = r.h if strip else req.h
    if (
        min(w, h) < max(1050, p.config.door + 180)
        or r.w - w - t < 950
        or (not strip and r.h - h - t < 950)
    ):
        raise ValueError(
            "Leave at least 0.95 m beside the partition and space for the door. Try a smaller addition or a full-length split."
        )
    east = req.corner in ("NE", "SE", "right")
    south = req.corner.startswith("S")
    left, top = round(r.x - r.w / 2), round(r.y - r.h / 2)

    def xy(x, y):
        return round(left + (r.w - x if east else x)), round(
            top + (r.h - y if south else y)
        )

    def part(kind, x, y, width, depth, rotation=0, **kw):
        a, b = xy(x, y)
        return Element(
            id=uuid4().hex,
            parent=r.id,
            kind=kind,
            x=a,
            y=b,
            w=width,
            h=depth,
            rotation=rotation,
            **kw,
        )

    index = sum(i.kind == "room" and i.role == req.role for i in items) + 1
    title = {"attached": "Attached Bathroom", "other": "Room"}.get(
        req.role, req.role.title()
    )
    child = part(
        "room",
        w / 2,
        h / 2,
        w,
        h,
        role=req.role,
        label=f"{title} {index}",
        corner=req.corner,
    )
    vertical = part("partition", w + t / 2, h / 2, h, t, 90)
    door = part(
        "door", w + t / 2, h / 2, p.config.door, t, 90, wallId=vertical.id, flipY=east
    )
    added = [child, vertical, door]
    if not strip:
        added.append(part("partition", (w + t) / 2, h + t / 2, w + t, t))
    a, b = xy(0, 0)
    c, d = xy(w + t, h if strip else h + t)
    cut = box(min(a, c), min(b, d), max(a, c), max(b, d))
    swing = shape(door).buffer(door.w, cap_style=2)
    for i in items:
        if i.kind in ("door", "entry", "passage", "window") and shape(i).intersects(
            cut
        ):
            raise ValueError(
                "This corner contains an opening. Choose another corner or move the opening."
            )
        if (
            i.kind in ("asset", "stairs", "lift", "wall", "partition", "room")
            and i.id != r.id
        ):
            geom = shape(i)
            if i.kind in ("wall", "partition") and not geom.intersects(
                shape(r).buffer(-t)
            ):
                continue
            if geom.buffer(-1).intersection(cut).area > 1 or (
                i.kind == "asset" and geom.intersects(swing)
            ):
                raise ValueError(
                    "Move the conflicting "
                    + (i.label or i.kind)
                    + " or choose another corner. Nothing was removed."
                )
    base = original if original is not None else box(left, top, left + r.w, top + r.h)
    if not base.covers(cut):
        raise ValueError("That corner crosses the room outline. Choose another corner.")
    parent = base.difference(cut)
    if (
        not parent.is_valid
        or parent.buffer(-450).geom_type != "Polygon"
        or parent.buffer(-450).is_empty
    ):
        raise ValueError("The remaining room is too narrow or disconnected.")
    if parent.geom_type != "Polygon" or parent.interiors:
        raise ValueError("Invalid split.")
    r.points = [
        (round(x - left), round(y - top)) for x, y in list(parent.exterior.coords)[:-1]
    ]
    if previous:
        for element in added:
            match = next(
                (
                    o
                    for o in old
                    if o.kind == element.kind and o.rotation == element.rotation
                ),
                None,
            )
            if match:
                element.id = match.id
                element.color = match.color
                element.material = match.material
                if element.role == match.role:
                    element.label = match.label
        door.wallId = vertical.id
    r.detected = False
    items.extend(added)
    return [
        f"{child.label} added. Remaining area {parent.area / 1e6:.2f} m² after partitions."
    ]
