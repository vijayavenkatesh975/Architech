"""Only user-defined preferences. A target never changes or blocks a plan."""

from .compass import COMPASS, direction
from .geometry import generate
from .schema import Config
from .validation import validate_plan


def report(c, p, drawing=(), items=()):
    door = next((o for o in p.openings if o.kind == "entry"), None)
    entry = (
        COMPASS[
            direction(
                c,
                door.x + (0 if door.vertical else door.span / 2),
                door.y + (door.span / 2 if door.vertical else 0),
            )
        ]
        if door
        else (c.entrance or c.facing)
    )

    def zone(x, y):
        if c.w / 3 <= x <= 2 * c.w / 3 and c.h / 3 <= y <= 2 * c.h / 3:
            return "Centre"
        return COMPASS[direction(c, x, y)]

    positions = {
        "entry": entry,
        **{r.id: zone(r.x + r.w / 2, r.y + r.h / 2) for r in p.rooms},
    }
    names = {"entry": "Entrance", **{r.id: r.name for r in p.rooms}}
    for item in [*drawing, *items]:
        if getattr(item, "kind", "asset") in (
            "room",
            "asset",
            "parking",
            "entry",
            "door",
            "window",
            "stairs",
        ):
            positions[item.id] = zone(item.x, item.y)
            names[item.id] = getattr(item, "label", "") or item.asset or item.kind
    rules = [
        {
            "id": k,
            "name": names[k],
            "direction": positions[k],
            "ok": positions[k] == v,
            "suggestion": v,
        }
        for k, v in c.preferences.items()
        if k in positions
    ]
    score = round(100 * sum(r["ok"] for r in rules) / len(rules)) if rules else None
    return {"score": score, "rules": rules, "positions": positions}


def solve(c: Config, goal=None):
    cfg = c.model_copy(update={"vastu": "off"})
    plan = generate(cfg)
    validate_plan(cfg, plan)
    if goal:
        from .editing import room_in_direction

        room = next(r for r in plan.rooms if r.kind == "kitchen")
        cfg, plan = room_in_direction(cfg, plan, room.id, goal)
    return cfg, plan, report(cfg, plan)
