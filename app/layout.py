"""Placement in an annotated drawing, with explicit access and clearance zones."""

from math import cos, radians, sin
from uuid import uuid4

from shapely.affinity import rotate
from shapely.geometry import LineString, Point, box
from shapely.ops import unary_union

from .interiors import CATALOG, SCHEMES, Space, candidates, footprint
from .schema import Element, Item, Room

VEHICLES = {
    "suv": (2000, 4900, 2900, 5700, 6500),
    "car": (1850, 4600, 2600, 5300, 6000),
    "bike": (800, 2100, 1200, 2500, 3000),
    "scooter": (750, 1850, 1150, 2250, 2700),
}


def shape(i):
    if i.points:
        from shapely.geometry import Polygon

        poly = Polygon(
            [(round(i.x - i.w / 2) + x, round(i.y - i.h / 2) + y) for x, y in i.points]
        )
        if not poly.is_valid or not poly.area:
            raise ValueError("Room outline crosses itself.")
        return rotate(poly, i.rotation, origin=(i.x, i.y))
    return rotate(
        box(i.x - i.w / 2, i.y - i.h / 2, i.x + i.w / 2, i.y + i.h / 2), i.rotation
    )


def obstacles(p, ignore):
    for i in p.drawing:
        if i.id == ignore or i.kind in (
            "room",
            "label",
            "dimension",
            "parking",
            "balcony",
        ):
            continue
        size = {
            "door": i.w + 100,
            "entry": i.w + 100,
            "passage": 800,
            "window": 450,
            "path": 180,
        }.get(i.kind, 15)
        yield shape(i).buffer(size, join_style=2)
    for i in p.items:
        yield footprint(i).buffer(40)
    from .geometry import line

    for i in p.plan.walls:
        yield line(i).buffer(p.config.wall / 2)
    for i in p.plan.openings:
        yield line(i).buffer(i.span if i.kind != "window" else 450)


def parking(p, key, vehicle, count=0):
    if p.underlay and not p.calibrated:
        raise ValueError("Calibrate the drawing before arranging vehicles.")
    lot = next((i for i in p.drawing if i.id == key and i.kind == "parking"), None)
    if not lot:
        raise ValueError("Select a parking area first.")
    if vehicle not in VEHICLES:
        raise ValueError("Choose a vehicle type.")
    w, h, bay, depth, aisle = VEHICLES[vehicle]
    if lot.h < depth + aisle or lot.w < bay:
        raise ValueError(
            f"Reserve at least {bay / 1000} × {(depth + aisle) / 1000} m including a clear {aisle / 1000} m aisle."
        )
    n = min(30, lot.w // bay)
    angle = radians(lot.rotation)

    def part(kind, x, y, w, h, label):
        return Element(
            id=uuid4().hex,
            kind=kind,
            label=label,
            x=round(lot.x + x * cos(angle) - y * sin(angle)),
            y=round(lot.y + x * sin(angle) + y * cos(angle)),
            w=w,
            h=h,
            rotation=lot.rotation,
        )

    lane = part("driveway", 0, lot.h / 2 - aisle / 2, lot.w, aisle, "Entry ↔ Exit")
    taken = unary_union(list(obstacles(p, key)))
    if taken.intersects(shape(lane)):
        raise ValueError(
            "The access aisle is obstructed. Clear the lower edge of the parking area."
        )
    # Allow a turn into the aisle from either side. Reject fully enclosed lots.
    approach = 3000 if vehicle == "car" else 1500
    if all(
        taken.intersects(
            shape(
                part(
                    "driveway",
                    side * (lot.w + approach) / 2,
                    lot.h / 2 - aisle / 2,
                    approach,
                    aisle,
                    "",
                )
            )
        )
        for side in (-1, 1)
    ):
        raise ValueError("Both ends of the access aisle are obstructed.")
    additions = []
    for j in range(n):
        x = (j - (n - 1) / 2) * bay
        stall = part(vehicle, x, -aisle / 2, bay, lot.h - aisle, "")
        if not taken.intersects(shape(stall)):
            additions.append(
                part(vehicle, x, lot.h / 2 - aisle - depth / 2, w, h, vehicle.title())
            )
    if count:
        if count < 0 or count > len(additions):
            raise ValueError(
                f"Only {len(additions)} clear bays fit. Enlarge the lot or remove obstacles."
            )
        additions = additions[:count]
    if not additions:
        raise ValueError("No clear parking bays. Move or resize the area.")
    p.drawing.extend([lane, *additions])
    return [
        f"{len(additions)} vehicles · {aisle / 1000:g} m aisle. Keep both ends open and verify site access."
    ]


def arrange(p, key, asset_key=None):
    if asset_key and (asset_key not in CATALOG or not key):
        raise ValueError("Select one room and a known furniture item.")
    if p.underlay and not p.calibrated:
        raise ValueError("Calibrate the drawing before arranging furniture.")
    rooms = [i for i in p.drawing if i.kind == "room" and (not key or i.id == key)]
    if not rooms:
        raise ValueError("Draw or select a room and set its type first.")
    count = 0
    for zone in rooms[:60]:
        bounds = shape(zone).buffer(-95)
        if bounds.is_empty:
            continue
        forbidden = list(obstacles(p, zone.id))
        # Reserve a walkable connection from each opening to the centre.
        centre = Point(zone.x, zone.y)
        if not bounds.contains(centre):
            centre = bounds.representative_point()
        for o in p.drawing:
            if (
                o.kind in ("entry", "passage", "door")
                and bounds.distance(Point(o.x, o.y)) < 600
            ):
                forbidden.append(LineString([(o.x, o.y), centre.coords[0]]).buffer(425))
        forbidden.append(centre.buffer(400))
        blocked = unary_union([o for o in forbidden if o.intersects(bounds)])
        room = Room(
            id=zone.id,
            kind=zone.role,
            name="Drawing",
            x=round(zone.x - zone.w / 2),
            y=round(zone.y - zone.h / 2),
            w=zone.w,
            h=zone.h,
        )
        space = Space(p, room)
        existing = [
            e.asset
            for e in p.drawing
            if e.kind == "asset" and bounds.covers(Point(e.x, e.y))
        ]
        platform = None
        for choices in [asset_key] if asset_key else SCHEMES.get(zone.role, []):
            if any(k in existing for k in choices.split()):
                continue
            for k in choices.split():
                asset = CATALOG[k]
                if k in ("stove", "sink"):
                    # Place inset fixtures on a newly placed worktop only.
                    if platform:
                        dx = round(platform.w * (0.27 if k == "stove" else -0.27))
                        at = rotate(
                            Point(platform.x + dx, platform.y - platform.h / 2 + 300),
                            platform.rotation,
                            origin=(platform.x, platform.y),
                        )
                        p.drawing.append(
                            Element(
                                id=uuid4().hex,
                                kind="asset",
                                label=asset["name"],
                                asset=k,
                                x=round(at.x),
                                y=round(at.y),
                                w=asset["w"],
                                h=asset["h"],
                                rotation=platform.rotation,
                            )
                        )
                        count += 1
                    break
                item = Item(
                    id=uuid4().hex,
                    asset=k,
                    room=zone.id,
                    x=0,
                    y=0,
                    w=asset["w"],
                    h=asset["h"],
                )
                for candidate in candidates(space, item):
                    poly = rotate(footprint(candidate), zone.rotation, origin=centre)
                    if not bounds.covers(poly) or blocked.intersects(poly):
                        continue
                    pt = rotate(
                        Point(candidate.x, candidate.y), zone.rotation, origin=centre
                    )
                    p.drawing.append(
                        Element(
                            id=item.id,
                            kind="asset",
                            asset=k,
                            label=asset["name"],
                            w=item.w,
                            h=item.h,
                            x=round(pt.x),
                            y=round(pt.y),
                            rotation=(item.rotation + zone.rotation) % 360,
                        )
                    )
                    blocked = blocked.union(poly.buffer(55))
                    if k in ("counter", "corner"):
                        platform = p.drawing[-1]
                    count += 1
                    break
                else:
                    continue
                break
    return [
        f"{count} pieces added. Review openings and walking paths."
        if count
        else "No additional pieces fit. Check room type, scale and clearances."
    ]
