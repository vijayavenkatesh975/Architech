from math import atan2, pi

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


def direction(c, x, y):
    return (
        round(atan2(2 * x / c.w - 1, 1 - 2 * y / c.h) * 4 / pi)
        + COMPASS.index(c.facing)
        - 4
    ) % 8


def bearing(c, r):
    return COMPASS[direction(c, r.x + r.w / 2, r.y + r.h / 2)]


def entrance_wall(c, walls, rooms):
    # A diagonal identifies a corner sector on the perimeter. Prefer a common space.
    if not c.entrance or c.entrance == c.facing:
        front = [w for w in walls if not w.b and not w.vertical and w.y == c.h]
        for kind in (
            ("hall",) if c.flats == 2 else ("living", "dining", "balcony", "kitchen")
        ):
            wall = next((w for w in front if rooms[w.a].kind == kind), None)
            if wall:
                return wall.id, None
        raise ValueError(
            "No accessible entrance remains. Move the entrance or keep a common room on the front edge."
        )
    index = COMPASS.index(c.entrance)
    candidates = []
    for w in walls:
        kind = rooms[w.a].kind
        if (
            w.b
            or kind in ("lift", "bath", "attached", "parking", "utility", "pooja")
            or w.span < c.door + c.wall + 180
        ):
            continue
        if c.flats == 2 and kind != "hall":
            continue
        for fraction in (0.5, 0.25, 0.75, 0.1, 0.9):
            margin = c.wall // 2 + 80
            span = min(w.span - c.wall - 180, c.door + 150)
            pos = max(
                margin, min(w.span - span - margin, round(w.span * fraction - span / 2))
            )
            center = pos + span / 2
            if (
                direction(
                    c,
                    w.x + (0 if w.vertical else center),
                    w.y + (center if w.vertical else 0),
                )
                == index
            ):
                candidates.append(
                    (
                        (
                            kind not in ("living", "dining", "hall", "balcony"),
                            abs(fraction - 0.5),
                            -w.span,
                        ),
                        w.id,
                        pos,
                    )
                )
    if not candidates:
        raise ValueError(
            "No accessible exterior wall in that sector. Choose another entrance direction."
        )
    _, key, pos = min(candidates)
    return key, pos
