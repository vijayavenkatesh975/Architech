"""Storey-specific furnishing with a shared typical floor plate."""

from .interiors import CATALOG, Space, candidates, footprint, nearby, validate_items
from .schema import Interior


def interior(p):
    return Interior(
        items=p.items,
        unplaced=p.unplaced,
        finishes=p.finishes,
        roomPaint=p.roomPaint,
        wallColor=p.wallColor,
        drawing=p.drawing,
    )


def switch_floor(p, index):
    if not 0 <= index < p.config.floors:
        raise ValueError("Floor not found.")
    if index == p.floor:
        return
    current = interior(p)
    p.otherFloors[str(p.floor)] = current
    target = p.otherFloors.pop(str(index), current.model_copy(deep=True))
    p.floor = index
    p.drawing = target.drawing
    p.roomPaint = target.roomPaint
    p.unplaced = target.unplaced
    p.items, p.finishes, p.wallColor = target.items, target.finishes, target.wallColor


def check_interiors(p):
    for f in [p, *p.otherFloors.values()]:
        if any(i.asset not in CATALOG for i in f.unplaced):
            raise ValueError("Unknown unplaced item.")
    validate_items(p)
    for floor in p.otherFloors.values():
        if set(floor.finishes) - {r.id for r in p.plan.rooms}:
            raise ValueError("An upper floor finish belongs to a missing room.")
        validate_items(p.model_copy(update={"items": floor.items}))


def retain(p, old):
    """Keep valid pieces fixed. Only search alternatives for affected pieces."""
    byid = {r.id: r for r in p.plan.rooms}
    before = {r.id: r for r in old.rooms}
    pending = []
    original = p.items
    p.items = []
    spaces = {r.id: Space(p, r) for r in p.plan.rooms}
    retained = {}
    for item in original:
        if item.room not in byid:
            pending.append(item)
            continue
        r = byid[item.room]
        prev = before[item.room]
        space = spaces[r.id]
        moved = (
            abs(r.x - prev.x) >= min(r.w, prev.w) * 0.6
            or abs(r.y - prev.y) >= min(r.h, prev.h) * 0.6
        )
        local = item.model_copy(
            update={"x": item.x + r.x - prev.x, "y": item.y + r.y - prev.y}
        )
        preferred = (
            [local, item] if moved or (r.w, r.h) == (prev.w, prev.h) else [item, local]
        )
        for possible in preferred:
            if not space.error(possible):
                retained[item.id] = possible
                space.taken.append((possible.asset, footprint(possible)))
                break
        else:
            pending.append(item)
    notes = []
    for item in pending:
        space = spaces.get(item.room)
        obj = restore_item(space, item) if space else None
        if obj:
            retained[item.id] = obj
            space.taken.append((obj.asset, footprint(obj)))
        else:
            p.unplaced.append(item)
            notes.append(
                CATALOG[item.asset]["name"]
                + " saved in Unplaced. Choose a room to restore it."
            )
    p.items = [retained[i.id] for i in original if i.id in retained]
    return notes


def restore_item(space, item):
    for dx, dy in nearby(600):
        obj = item.model_copy(update={"x": item.x + dx, "y": item.y + dy})
        if not space.error(obj):
            return obj
    for obj in candidates(space, item.model_copy(), item.rotation):
        if not space.error(obj):
            return obj


def rebuild(p, c, plan):
    if p.floor >= c.floors:
        switch_floor(p, 0)
    p.otherFloors = {k: v for k, v in p.otherFloors.items() if int(k) < c.floors}
    p.config = c
    if p.plan == plan:
        return []
    old = p.plan
    p.plan = plan
    active = p.floor
    notes = []
    for index in [active, *map(int, p.otherFloors.keys())]:
        switch_floor(p, index)
        p.finishes = {
            k: v for k, v in p.finishes.items() if any(r.id == k for r in plan.rooms)
        }
        if p.items:
            notes.extend(retain(p, old))
    switch_floor(p, active)
    return notes
