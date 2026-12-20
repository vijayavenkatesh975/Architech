"""Build original top-down vector symbols with an architectural linework variant."""

import json
import re
from pathlib import Path

out = Path("web/assets")
out.mkdir(parents=True, exist_ok=True)
assets = {}
wood = "#bc8c62"
linen = "#efe7df"
dark = "#574e4a"
ceramic = "#fffdf8"
green = "#679663"


def rect(x, y, w, h, fill, r=3, extra=""):
    return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{r}" fill="{fill}" {extra}/>'


def path(d, fill="none", extra=""):
    return f'<path d="{d}" fill="{fill}" {extra}/>'


def circle(x, y, r, fill):
    return f'<circle cx="{x}" cy="{y}" r="{r}" fill="{fill}"/>'


def group(data, attrs):
    return f"<g {attrs}>{data}</g>"


def grad(name, a, b):
    return f'<linearGradient id="{name}" x1="0" y1="0" x2="0.2" y2="1"><stop stop-color="{a}"/><stop offset=".84" stop-color="{b}"/><stop offset="1" stop-color="{a}"/></linearGradient>'


fabric = "url(#cloth)"
porcelain = "url(#sink)"
timber = "url(#wood)"
metal = "url(#metal)"
defs = (
    grad("cloth", "#ebddc7", "#bca893")
    + grad("sink", "#ffffff", "#d8e0dd")
    + grad("wood", "#d3a474", "#9a6544")
    + grad("metal", "#d4d5d3", "#888d92")
    + grad("cover", "#9faeaa", "#516966")
    + grad("grain", "#cc9968", "#ae7b53")
)


def asset(key, name, w, h, body, cat, rooms):
    assets[key] = dict(
        name=name, w=w, h=h, category=cat, rooms=rooms.split(), rotation=0
    )
    body = body.replace(wood, "url(#grain)")
    header = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="{w}" height="{h}" preserveAspectRatio="none">'
    (out / f"{key}.svg").write_text(
        header
        + f"<defs>{defs}</defs>"
        + group(
            body,
            'stroke="#41372d" stroke-opacity=".47" stroke-width=".65" stroke-linejoin="round"',
        )
        + "</svg>"
    )
    ink = re.sub('fill="(?!none)[^"]+"', 'fill="#f6f9fd"', body)
    (out / f"{key}-line.svg").write_text(
        header
        + group(ink, 'stroke="#849ab6" stroke-width="1.05" stroke-linejoin="round"')
        + "</svg>"
    )


def bedroom(key, name, w, h, b):
    asset(key, name, w, h, b, "Bedroom", "master bed bed3")


def living(key, name, w, h, b):
    asset(key, name, w, h, b, "Living", "living balcony")


def kitchen(key, name, w, h, b):
    asset(key, name, w, h, b, "Kitchen", "kitchen utility")


def bath(key, name, w, h, b):
    asset(key, name, w, h, b, "Bathroom", "bath attached")


def dining(key, name, w, h, b):
    asset(key, name, w, h, b, "Dining", "dining kitchen")


def plant(x, y, s):
    leaves = circle(50, 50, 34, wood) + circle(50, 50, 30, "#4a3a2a")
    for i in range(14):
        leaves += group(
            path(
                "M50 50 Q17 23 48 2 Q74 27 50 50",
                ["#557653", "#789754", "#98ae69", "#41634b"][i % 4],
            )
            + path("M50 50 L48 11"),
            f'transform="rotate({i * 137} 50 50) translate(0 {i * 1.55}) scale(1 {1 - i * 0.03})"',
        )
    return group(leaves, f'transform="translate({x} {y}) scale({s})"')


for key, name, w, h in [
    ("single", "Single bed", 950, 1900),
    ("double", "Double bed", 1380, 1950),
    ("queen", "Queen bed", 1550, 2050),
    ("king", "King bed", 1850, 2100),
]:
    b = rect(0, 0, 100, 100, timber, 4) + rect(2, 4, 96, 95, porcelain, 6)
    n = 1 if w == 950 else 2
    for i in range(n):
        b += group(
            rect(7 + 45 * i, 7, 86 / n, 17, ceramic, 4)
            + rect(12 + 45 * i, 9, 76 / n, 13, linen, 4),
            f'transform="rotate({-3 if i else 3} {26 + i * 45} 16)"',
        )
    b += rect(3, 26, 94, 72, "url(#cover)", 5) + rect(3, 23, 94, 11, porcelain, 3)
    for i in range(5):
        b += path(f"M{12 + i * 18} 38 l-2 45", extra='stroke-opacity=".13"')
    b += path("M3 79 L97 74 L97 89 L3 94Z", fabric)
    b += path("M4 82 L96 77 M4 91 L96 86")
    for i in range(18):
        b += path(f"M{5 + i * 5} {94 - i * 0.27}v1.8", extra='stroke-opacity=".38"')
    b += group(
        rect(28, 15, 44, 12, fabric, 4) + path("M32 17h36 M32 25h36"),
        'transform="rotate(-2 50 21)"',
    )
    bedroom(key, name, w, h, b)
bedroom(
    "night",
    "Bedside table",
    470,
    430,
    rect(1, 1, 98, 98, timber)
    + rect(7, 6, 86, 88, wood)
    + circle(48, 45, 30, linen)
    + circle(48, 45, 20, ceramic)
    + circle(48, 45, 7, wood),
)
bedroom(
    "wardrobe",
    "Wardrobe",
    1750,
    590,
    rect(1, 1, 98, 98, timber)
    + "".join(
        rect(i * 25 + 1, 4, 23, 91, wood)
        + path(f"M{2 + i * 25} 8 l20 81 m0 -81 l-20 81")
        for i in range(4)
    ),
)
for key, name in [("vanity", "Dressing table"), ("desk", "Study table")]:
    bedroom(
        key,
        name,
        1150,
        650,
        rect(1, 1, 98, 97, timber)
        + rect(5, 6, 90, 87, wood)
        + (
            circle(50, 45, 26, porcelain)
            if key == "vanity"
            else rect(28, 18, 44, 55, metal)
            + rect(30, 21, 40, 6, dark)
            + rect(33, 33, 34, 26, dark)
        )
        + plant(6, 8, 0.2),
    )
for key, name, w, n in [
    ("armchair", "Single sofa", 930, 1),
    ("loveseat", "Two-seat sofa", 1620, 2),
    ("sofa", "Three-seat sofa", 2200, 3),
    ("sectional", "L-shaped sofa", 2430, 3),
]:
    l = key == "sectional"
    depth = 60 if l else 99
    b = rect(1, 1, 98, depth - 1, fabric, 5) + rect(2, 1, 96, 15, fabric, 5)
    for i in range(n):
        b += rect(
            9 + 82 * i / n,
            14,
            82 / n - 1,
            (98 if l and i == 2 else depth) - 16,
            fabric,
            5,
        )
        b += rect(10 + 82 * i / n, 6, 82 / n - 3, 17, linen, 4)
    b += rect(1, 8, 8, depth - 10, fabric, 4) + rect(91, 8, 8, depth - 10, fabric, 4)
    for i in range(2 if n > 1 else 1):
        b += group(
            rect(12 + 62 * i, 18, 14, 24 if not l else 18, "url(#cover)", 4),
            f'transform="rotate({20 - i * 40} {19 + 62 * i} 30)"',
        )
    living(key, name, w, 1550 if l else 870, b)
living(
    "coffee",
    "Coffee table",
    1050,
    550,
    rect(1, 1, 98, 98, timber, 18)
    + rect(6, 8, 88, 84, wood, 15)
    + plant(14, 24, 0.4)
    + rect(55, 30, 24, 45, linen)
    + rect(59, 27, 24, 45, porcelain),
)
living(
    "tv",
    "Television",
    1350,
    230,
    rect(23, 16, 54, 82, dark)
    + rect(0, 12, 100, 43, "#292c31")
    + rect(1, 45, 98, 10, "#101010"),
)
living(
    "console",
    "TV cabinet",
    1700,
    410,
    rect(1, 1, 98, 98, timber)
    + path("M33 0V100M67 0V100")
    + rect(8, 20, 84, 17, dark)
    + rect(25, 40, 50, 36, metal),
)
chair = (
    rect(6, 3, 88, 94, timber, 15)
    + rect(9, 8, 82, 83, fabric, 14)
    + rect(3, 2, 94, 16, timber, 7)
)
living("chair", "Accent chair", 600, 620, chair)
living(
    "ottoman",
    "Round ottoman",
    580,
    580,
    circle(50, 50, 49, timber)
    + circle(50, 50, 46, fabric)
    + circle(50, 50, 40, linen)
    + circle(50, 50, 4, timber),
)
dining("seat", "Dining chair", 480, 530, chair)
for n, w, h in [(2, 1750, 940), (4, 1840, 1480), (6, 2020, 1940)]:
    b = ""
    for i in range(n // 2):
        for j in range(2):
            b += group(
                chair,
                f'transform="translate({1 + j * 98} {8 + i * 84 / (n // 2)}) scale({0.28 - j * 0.56} {1.38 / n}) rotate(-90 50 50)"',
            )
    b += rect(23, 3, 54, 94, timber, 5) + rect(25, 6, 50, 88, wood, 4)
    for i in range(n // 2):
        for x in [34, 66]:
            y = (i + 0.5) * 200 / n
            b += circle(x, y, 7, linen) + circle(x, y, 5, ceramic)
    dining("table" + str(n), f"{n}-seat dining set", w, h, b + plant(42, 43, 0.16))
kitchen(
    "counter",
    "Straight platform",
    2400,
    610,
    rect(0, 0, 100, 100, metal) + rect(1, 6, 98, 90, "#b2aba1"),
)
kitchen(
    "corner",
    "L-shaped platform",
    2450,
    1900,
    path("M0 0H100V32H25V100H0Z", "#aba69e") + path("M2 96V3H98"),
)
kitchen(
    "stove",
    "Stove",
    610,
    460,
    rect(1, 1, 98, 98, dark, 7)
    + "".join(
        circle(x, y, 18, "#292928")
        + circle(x, y, 11, metal)
        + circle(x, y, 8, dark)
        + path(f"M{x - 18} {y}h36 M{x} {y - 18}v36")
        for x in (26, 74)
        for y in (25, 75)
    ),
)
kitchen(
    "sink",
    "Sink",
    700,
    470,
    rect(0, 0, 100, 100, metal, 8)
    + rect(6, 12, 88, 81, porcelain, 10)
    + circle(50, 55, 6, dark)
    + rect(46, 3, 8, 32, metal),
)
kitchen(
    "fridge",
    "Refrigerator",
    730,
    720,
    rect(1, 1, 98, 98, metal, 5)
    + rect(3, 80, 94, 17, porcelain)
    + path("M50 81V97 M44 83v11 M56 83v11"),
)
kitchen(
    "cabinets",
    "Kitchen cabinets",
    1500,
    500,
    rect(1, 1, 98, 98, timber) + path("M33 0V100M66 0V100M11 92h12M44 92h12M77 92h12"),
)
bath(
    "wc",
    "Toilet",
    440,
    700,
    rect(2, 1, 96, 25, porcelain, 6)
    + rect(6, 26, 88, 73, porcelain, 38)
    + rect(18, 33, 64, 56, ceramic, 30)
    + circle(50, 12, 5, metal),
)
bath(
    "basin",
    "Washbasin",
    610,
    490,
    rect(1, 1, 98, 98, timber)
    + rect(6, 6, 88, 89, porcelain, 27)
    + circle(50, 54, 7, metal)
    + rect(46, 3, 8, 30, metal),
)
bath(
    "shower",
    "Shower",
    900,
    900,
    rect(0, 0, 100, 100, "#cee0df")
    + rect(4, 4, 92, 92, porcelain)
    + path("M4 4L96 96M4 96L96 4")
    + circle(50, 50, 4, metal)
    + circle(22, 20, 10, metal),
)
bath(
    "tub",
    "Bathtub",
    1650,
    770,
    rect(1, 1, 98, 98, porcelain, 16)
    + rect(6, 9, 88, 82, "#d7e7e7", 25)
    + circle(18, 50, 4, metal)
    + rect(2, 46, 12, 8, metal),
)
asset(
    "washer",
    "Washing machine",
    650,
    660,
    rect(0, 0, 100, 100, porcelain)
    + circle(50, 58, 35, metal)
    + circle(50, 58, 28, dark)
    + rect(4, 4, 90, 13, metal),
    "Utility",
    "utility bath",
)
asset(
    "storage",
    "Storage cabinet",
    1050,
    480,
    rect(0, 0, 100, 100, timber) + path("M50 0V100 M42 89h4 M53 89h4"),
    "Utility",
    "utility pooja balcony",
)
asset(
    "plant",
    "Potted plant",
    540,
    540,
    plant(0, 0, 1),
    "Decor",
    "balcony dining living master pooja",
)
asset(
    "altar",
    "Pooja cabinet",
    950,
    540,
    rect(0, 0, 100, 100, timber)
    + rect(6, 8, 88, 84, wood)
    + circle(50, 50, 25, "#e9be68")
    + circle(50, 50, 16, linen),
    "Decor",
    "pooja",
)
(out / "catalog.json").write_text(json.dumps(assets, indent=2))
