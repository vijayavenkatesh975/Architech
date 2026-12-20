"""Optional traditional design preferences. The front facade is the lower edge."""

from math import atan2, pi

from .geometry import generate
from .schema import Config
from .validation import validate_plan

COMPASS = [
    "North",
    "Northeast",
    "East",
    "Southeast",
    "South",
    "Southwest",
    "West",
    "Northwest",
]
RULES = {
    "entry": [0, 1, 2],
    "kitchen": [3, 7],
    "master": [5],
    "pooja": [1],
    "living": [0, 1, 2, 3, 7],
    "stairs": [3, 4, 5, 6, 7],
    "bath": [6, 7],
    "attached": [6, 7],
    "balcony": [0, 1, 2, 3, 7],
}


def direction(c, x, y):
    return (
        round(atan2(2 * x / c.w - 1, 1 - 2 * y / c.h) * 4 / pi)
        + COMPASS.index(c.facing)
        - 4
    ) % 8


def report(c, p):
    rows = []
    if c.vastu != "off":
        for r in [None, *p.rooms]:
            kind = r.kind if r else "entry"
            if kind not in RULES:
                continue
            d = (
                direction(c, r.x + r.w / 2, r.y + r.h / 2)
                if r
                else COMPASS.index(c.facing)
            )
            rows.append(
                dict(
                    id=r.id if r else "entry",
                    name=r.name if r else "Entrance",
                    direction=COMPASS[d],
                    ok=d in RULES[kind],
                    suggestion=" or ".join(COMPASS[k] for k in RULES[kind]),
                )
            )
    return dict(
        score=round(100 * sum(row["ok"] for row in rows) / len(rows)) if rows else None,
        rules=rows,
    )


def solve(c: Config, goal=None):
    options = []
    error = None
    for swap, rev in [(False, False), (True, False), (False, True), (True, True)]:
        cfg = c.model_copy(update=dict(mirror=c.mirror ^ swap, reverse=c.reverse ^ rev))
        try:
            p = generate(cfg)
            validate_plan(cfg, p)
        except ValueError as exc:
            if not error:
                error = exc
            if not goal and c.vastu not in ("optimize", "strict"):
                raise
            continue
        rep = report(cfg, p)
        if goal and not all(
            COMPASS[direction(cfg, r.x + r.w / 2, r.y + r.h / 2)] == goal
            for r in p.rooms
            if r.kind == "kitchen"
        ):
            continue
        options.append((cfg, p, rep))
        if not goal and c.vastu not in ("optimize", "strict"):
            break
    if not options:
        if goal:
            raise ValueError(
                f"The kitchen cannot reach {goal} in these templates. Change the facing or remove a constraint."
            )
        raise error
    best = max(options, key=lambda opt: opt[2]["score"] or 0)
    if c.vastu == "strict" and best[2]["score"] != 100:
        conflicts = ", ".join(
            r["name"] + " → " + r["suggestion"] for r in best[2]["rules"] if not r["ok"]
        )
        raise ValueError(
            f"No template satisfies every preference. Try Optimize. Conflicts include {conflicts}."
        )
    return best
