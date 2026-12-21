from itertools import combinations

from .geometry import generate, line, rect
from .schema import Config, Plan


def validate_plan(c: Config, p: Plan):
    rooms = {r.id: r for r in p.rooms}
    if len(rooms) != len(p.rooms) or sum(r.w * r.h for r in p.rooms) != c.w * c.h:
        raise ValueError("Invalid room partition or room identifiers.")
    for r in p.rooms:
        if (
            min(r.x, r.y) < 0
            or r.x + r.w > c.w
            or r.y + r.h > c.h
            or min(r.w, r.h) - c.wall < 850
        ):
            raise ValueError(
                f"{r.name} exceeds the building or has no circulation space."
            )
    shapes = [rect(r) for r in p.rooms]
    if any(a.intersection(b).area > 0 for a, b in combinations(shapes, 2)):
        raise ValueError("Room overlap. Reduce the room dimensions.")
    walls = {w.id: line(w) for w in p.walls}
    if any(
        a.crosses(b) or a.overlaps(b) or a.equals(b)
        for a, b in combinations(walls.values(), 2)
    ):
        raise ValueError("Walls intersect away from their junctions.")
    access = set()
    for o in p.openings:
        if o.wall not in walls or not walls[o.wall].covers(line(o)):
            raise ValueError("Opening outside its wall.")
        if o.kind != "window" and o.span < 750:
            raise ValueError("The door or passage is too narrow. Increase room size.")
        if o.kind == "entry":
            access.add(o.a)
    for a, b in combinations(p.openings, 2):
        if line(a).intersects(line(b)):
            raise ValueError("Overlapping doors or windows.")
    for _ in rooms:
        for o in p.openings:
            if o.kind != "window" and o.b and (o.a in access or o.b in access):
                access.update([o.a, o.b])
    if set(rooms) != access:
        raise ValueError("Not every room is accessible from the entry.")


def canonical(p):
    from .interiors import CATALOG

    for floor in [p, *p.otherFloors.values()]:
        from .layout import shape

        elements = {o.id: o for o in floor.drawing}
        for obj in floor.drawing:
            if obj.points:
                if (
                    len(obj.points) < 3
                    or obj.kind != "room"
                    or any(
                        x < 0 or x > obj.w or y < 0 or y > obj.h for x, y in obj.points
                    )
                ):
                    raise ValueError("Invalid room outline. Check the vertices.")
                shape(obj)
            if obj.parent:
                parent = elements.get(obj.parent)
                if (
                    not parent
                    or parent.kind != "room"
                    or parent.parent
                    or not parent.points
                ):
                    raise ValueError("Missing subdivision parent.")
                if (
                    obj.kind == "room"
                    and shape(parent).intersection(shape(obj)).area > 0
                ):
                    raise ValueError("Attached room overlaps the parent.")
            if obj.wallId:
                wall = elements.get(obj.wallId)
                if (
                    not wall
                    or wall.kind not in ("wall", "partition")
                    or not shape(wall).buffer(2).covers(shape(obj))
                ):
                    raise ValueError("Opening must fit its wall.")

        if any(i.kind == "asset" and i.asset not in CATALOG for i in floor.drawing):
            raise ValueError("Unknown drawing asset.")
    if p.free:
        if p.plan.rooms or p.plan.openings or p.plan.walls or p.finishes or p.items:
            raise ValueError("Free drawings require an empty template.")
        return
    if p.underlay:
        raise ValueError("Imported plans use drawing mode.")
    if p.plan != generate(p.config):
        raise ValueError(
            "Architecture does not match its configuration. Regenerate the plan."
        )
    validate_plan(p.config, p.plan)
    if set(p.finishes) - {r.id for r in p.plan.rooms}:
        raise ValueError("Material assigned to a missing room.")


def check_locks(previous, proposed):
    if previous.locked and previous.config != proposed:
        raise ValueError("Architecture is locked. Unlock it before changing the plan.")
    for key, sz in previous.config.sizes.items():
        for axis in ("w", "h"):
            if getattr(sz, "lock" + axis.upper()) and (
                key not in proposed.sizes
                or getattr(sz, axis) != getattr(proposed.sizes[key], axis)
            ):
                raise ValueError(
                    f"Unlock the {key} measurement before resizing or removing it."
                )
