"""Storey-specific furnishing with a shared typical floor plate."""

from .interiors import furnish, validate_items
from .schema import Interior


def interior(p):
    return Interior(items=p.items, finishes=p.finishes, wallColor=p.wallColor)


def switch_floor(p, index):
    if not 0 <= index < p.config.floors:
        raise ValueError("Floor not found.")
    if index == p.floor:
        return
    current = interior(p)
    p.otherFloors[str(p.floor)] = current
    target = p.otherFloors.pop(str(index), current.model_copy(deep=True))
    p.floor = index
    p.items, p.finishes, p.wallColor = target.items, target.finishes, target.wallColor


def check_interiors(p):
    validate_items(p)
    for floor in p.otherFloors.values():
        if set(floor.finishes) - {r.id for r in p.plan.rooms}:
            raise ValueError("An upper floor finish belongs to a missing room.")
        validate_items(p.model_copy(update={"items": floor.items}))


def rebuild(p, c, plan):
    if p.floor >= c.floors:
        switch_floor(p, 0)
    p.otherFloors = {k: v for k, v in p.otherFloors.items() if int(k) < c.floors}
    p.config = c
    if p.plan == plan:
        return []
    p.plan = plan
    active = p.floor
    notes = []
    for index in [active, *map(int, p.otherFloors.keys())]:
        switch_floor(p, index)
        p.finishes = {
            k: v for k, v in p.finishes.items() if any(r.id == k for r in plan.rooms)
        }
        if p.items:
            notes.extend(furnish(p))
    switch_floor(p, active)
    return notes
