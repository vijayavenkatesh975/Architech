"""Bounded drawing previews and editable suggestions for orthogonal plans."""

import base64
import io
import re
from pathlib import Path
from threading import Lock
from uuid import uuid4

from PIL import Image, ImageDraw, ImageOps

from .schema import Config, Element, Plan, Project

# PDFium is not thread-safe. Serializing also bounds peak raster memory.
conversion = Lock()
SIDE = 1600
DWG = (
    "DWG needs conversion. Open it in AutoCAD or ODA File Converter, "
    "export model space as ASCII DXF (2013), then upload the DXF. "
    "Alternatively print a single floor to PDF."
)


def blank():
    return Project(
        free=True,
        name="Untitled residence",
        config=Config(facing="South", road="South"),
        plan=Plan(rooms=[], walls=[], openings=[]),
    )


def raster(data):
    with Image.open(io.BytesIO(data), formats=("PNG", "JPEG")) as source:
        w, h = source.size
        if w * h > 16_000_000 or max(w, h) > 12000:
            raise ValueError("Use an image under 16 megapixels.")
        source.thumbnail((SIDE, SIDE))
        rgba = ImageOps.exif_transpose(source).convert("RGBA")
        image = Image.new("RGB", rgba.size, "white")
        image.paste(rgba, mask=rgba.getchannel("A"))
        return image


def read_svg(data):
    import resvg_py
    from defusedxml.ElementTree import fromstring

    root = fromstring(data)
    markup = data.decode("utf-8-sig")
    if len(data) > 2_000_000 or re.search(
        r"@import|url\s*\(\s*[^#]|<!DOCTYPE", markup, re.IGNORECASE
    ):
        raise ValueError("Use a self-contained line drawing or upload PNG.")
    for node in root.iter():
        if node.tag.split("}")[-1].lower() in (
            "image",
            "script",
            "foreignobject",
            "filter",
            "style",
            "use",
        ) or any(k.lower().endswith("href") for k in node.attrib):
            raise ValueError(
                "Expand referenced shapes and remove embedded files or upload PNG."
            )

    def dim(key):
        return float(re.match(r"[\d.]+", root.get(key, "1000")).group())

    x, y, w, h = map(
        float,
        root.get("viewBox", f"0 0 {dim('width')} {dim('height')}")
        .replace(",", " ")
        .split(),
    )
    if not 0.04 <= w / h <= 25 or min(w, h) <= 0:
        raise ValueError("Unsupported drawing proportions.")
    # Normalize the viewport before rendering instead of allocating the declared page size.
    from xml.etree.ElementTree import tostring

    root.set("viewBox", f"{x} {y} {w} {h}")
    root.set("width", str(round(SIDE * w / max(w, h))))
    root.set("height", str(round(SIDE * h / max(w, h))))
    image = raster(
        resvg_py.svg_to_bytes(
            svg_string=tostring(root, encoding="unicode"), background="#ffffff"
        )
    )
    labels = []
    for t in root.iter():
        if t.tag.endswith("text") and "x" in t.attrib and "y" in t.attrib:
            try:
                labels.append(
                    (
                        (float(t.get("x")) - x) * image.width / w,
                        (float(t.get("y")) - y) * image.height / h,
                        "".join(t.itertext()),
                    )
                )
            except ValueError:
                continue
    return image, labels, None, []


def read_pdf(data, page_number=1):
    import pypdfium2 as pdf

    with pdf.PdfDocument(data) as doc:
        if not 1 <= page_number <= len(doc):
            raise ValueError("Choose a valid PDF page.")
        page = doc[page_number - 1]
        w, h = page.get_size()
        if min(w, h) <= 0 or max(w, h) > 25 * min(w, h):
            raise ValueError("Crop the PDF to a single floor.")
        bitmap = page.render(scale=SIDE / max(w, h))
        image = bitmap.to_pil().convert("RGB")
        text = page.get_textpage()
        labels = []
        for i in range(min(text.count_rects(), 500)):
            left, bottom, right, top = text.get_rect(i)
            labels.append(
                (
                    (left + right) * image.width / (2 * w),
                    image.height * (1 - (top + bottom) / (2 * h)),
                    text.get_text_bounded(left, bottom, right, top),
                )
            )
        return image, labels, None, []


def read_dxf(data):
    import ezdxf
    from ezdxf import units
    from ezdxf.path import make_path

    if not data.lstrip().startswith(b"0"):
        raise ValueError("Export an ASCII DXF with exploded blocks in model space.")
    doc = ezdxf.read(io.StringIO(data.decode("utf-8", errors="replace")))
    lines, labels = [], []
    for e in doc.modelspace():
        typ = e.dxftype()
        if typ in ("TEXT", "MTEXT"):
            labels.append((e.dxf.insert.x, e.dxf.insert.y, e.plain_text()))
        if typ not in ("LINE", "LWPOLYLINE", "POLYLINE", "ARC", "CIRCLE"):
            continue
        if len(lines) >= 6000:
            raise ValueError("Simplify the DXF to fewer than 6000 entities.")
        pts = [(p.x, p.y) for p in make_path(e).flattening(distance=0.5, segments=8)]
        if len(pts) > 1:
            lines.append((e.dxf.layer.lower(), pts, typ))
    if not lines:
        raise ValueError("No model-space lines. Explode blocks and export ASCII DXF.")
    xs, ys = zip(*(pt for _, pts, _ in lines for pt in pts))
    x0, y0 = min(xs), max(ys)
    w, h = max(xs) - x0, y0 - min(ys)
    if min(w, h) <= 0:
        raise ValueError("Select a complete 2D floor.")
    s = (SIDE - 64) / max(w, h)
    image = Image.new("RGB", (round(w * s) + 64, round(h * s) + 64), "white")
    canvas = ImageDraw.Draw(image)

    def pixel(x, y):
        return (32 + (x - x0) * s, 32 + (y0 - y) * s)

    hints = []
    for layer, pts, typ in lines:
        coords = [pixel(*pt) for pt in pts]
        canvas.line(coords, "black", width=3)
        kind = next(
            (k for k in ("entry", "window", "door", "dimension") if k in layer), None
        )
        if not kind and typ == "ARC":
            kind = "door"
        if kind:
            left, top = coords[0]
            right, bottom = coords[-1]
            hints.append(
                (
                    kind,
                    (left + right) / 2,
                    (top + bottom) / 2,
                    max(abs(left - right), abs(top - bottom)),
                    abs(left - right) < abs(top - bottom),
                )
            )
    texts = []
    for x, y, label in labels[:500]:
        pos = pixel(x, y)
        canvas.text(pos, label, fill="black")
        texts.append((*pos, label))
    width = (
        image.width / s * units.conversion_factor(doc.units, units.MM)
        if doc.units
        else None
    )
    return image, texts, width, hints


def identify(image, labels, width, hints):
    import cv2 as cv
    import numpy as np

    w, h = image.size
    scale = width / w
    ink = cv.cvtColor(np.array(image), cv.COLOR_RGB2GRAY)
    _, mask = cv.threshold(ink, 165, 255, cv.THRESH_BINARY_INV)
    if cv.countNonZero(mask) > w * h * 0.55:
        mask = cv.bitwise_not(mask)
    objects = []

    def add(kind, x, y, a, b, vertical=False, **kwargs):
        if len(objects) >= 500:
            return
        objects.append(
            Element(
                id=uuid4().hex,
                kind=kind,
                x=round(x * scale),
                y=round(y * scale),
                w=max(1, round(a * scale)),
                h=max(1, round(b * scale)),
                rotation=90 if vertical else 0,
                detected=True,
                **kwargs,
            )
        )

    solid = np.zeros_like(mask)
    gaps = []
    # Long continuous runs suppress labels and most furniture symbols.
    for vertical in (False, True):

        def kernel(n, vertical=vertical):
            return cv.getStructuringElement(
                cv.MORPH_RECT, (1, n) if vertical else (n, 1)
            )

        runs = cv.morphologyEx(
            mask, cv.MORPH_OPEN, kernel(max(14, int(min(w, h) * 0.062)))
        )
        bars = []
        for x, y, b, d, _ in cv.connectedComponentsWithStats(runs)[2][1:]:
            x, y, b, d = map(int, (x, y, b, d))
            start, axis, span, depth = (
                (y, x + b / 2, d, b) if vertical else (x, y + d / 2, b, d)
            )
            if depth > 0.25 * span:
                continue
            bars.append((start, axis, span, depth))
            if len(bars) > 170:
                break
            cv.rectangle(solid, (x, y), (x + b - 1, y + d - 1), 255, -1)
            add("wall", x + b / 2, y + d / 2, span, depth, vertical)
            # A narrow pair of parallel strokes inset in a heavier wall
            # often represents glazing. Keep the wall beneath it intact.
            if depth >= 6:
                strip = runs[y : y + d, x : x + b]
                density = np.count_nonzero(strip, axis=1 if vertical else 0)
                thin = (density > 0) & (density <= depth * 0.56)
                changes = np.flatnonzero(np.diff(np.r_[False, thin, False]))
                for lo, hi in changes.reshape(-1, 2):
                    gap = int(hi - lo)
                    if lo > 0 and hi < span and 450 <= gap * scale <= 3600:
                        mid = start + int(lo) + gap / 2
                        cx, cy = (axis, mid) if vertical else (mid, axis)
                        hints.append(("window", cx, cy, gap, vertical))
        for start, axis, span, depth in bars:
            end = start + span
            gap = min(
                (
                    t - end
                    for t, c, _, _ in bars
                    if t > end and abs(axis - c) < max(4, depth)
                ),
                default=0,
            )
            if not 450 <= gap * scale <= 2800:
                continue
            mid = end + gap / 2
            x, y = (axis, mid) if vertical else (mid, axis)
            gaps.append((x, y, gap, vertical))
            a, b = (
                ((axis, end), (axis, end + gap))
                if vertical
                else ((end, axis), (end + gap, axis))
            )
            cv.line(
                solid, tuple(map(round, a)), tuple(map(round, b)), 255, max(3, depth)
            )
    pts = cv.findNonZero(solid)
    if pts is not None:
        l, t, b, d = cv.boundingRect(pts)
        for x, y, g, v in gaps:
            outer = (
                min(abs(x - l), abs(x - l - b))
                if v
                else min(abs(y - t), abs(y - t - d))
            )
            kind = (
                "window"
                if g * scale > 1600
                else ("entry" if outer * scale < 300 else "door")
            )
            if not any(abs(x - a) + abs(y - c) < g for _, a, c, _, _ in hints):
                hints.append((kind, x, y, g, v))
    for kind, x, y, g, v in hints[:90]:
        if g * scale >= 100:
            add(kind, x, y, g, 150 / scale, v)
    closed = cv.dilate(solid, np.ones((3, 3), np.uint8))
    rooms = []
    names = {
        "bed": "Bedroom",
        "bath": "Bathroom",
        "living": "Living",
        "kitchen": "Kitchen",
        "dining": "Dining",
        "utility": "Utility",
        "master": "Master",
        "balcony": "Balcony",
        "parking": "Parking",
    }
    _, components, stats, _ = cv.connectedComponentsWithStats(255 - closed)
    for idx, (x, y, b, d, area) in enumerate(stats[1:], 1):
        x, y, b, d = map(int, (x, y, b, d))
        if (
            x * y == 0
            or x + b >= w
            or y + d >= h
            or min(b, d) * scale < 850
            or area < 0.48 * b * d
        ):
            continue
        text = " ".join(
            s for a, c, s in labels if x <= a <= x + b and y <= c <= y + d
        ).lower()
        role = next((k for k in names if k in text), None)
        rooms.append([x, y, b, d, role, idx])
    rooms.sort(key=lambda r: r[2] * r[3], reverse=True)
    from shapely.geometry import Polygon

    for j, (x, y, b, d, role, idx) in enumerate(rooms[:60]):
        points = []
        if stats[idx, 4] < 0.97 * b * d and role != "parking":
            region = (components[y : y + d, x : x + b] == idx).astype(np.uint8)
            contours, _ = cv.findContours(
                region, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE
            )
            if not contours:
                continue
            approx = cv.approxPolyDP(
                max(contours, key=cv.contourArea), max(2, min(b, d) * 0.012), True
            )
            pts = [
                (round(int(a) * scale), round(int(c) * scale)) for [[a, c]] in approx
            ]
            if not 3 <= len(pts) <= 100:
                continue
            poly = Polygon(pts)
            if (
                not poly.is_valid
                or abs(poly.area / scale**2 - stats[idx, 4]) > 0.09 * b * d
            ):
                continue
            points = pts
        printed = bool(role)
        if not role:
            area = b * d * scale**2 / 1e6
            role = (
                "bath"
                if area < 5
                else "living"
                if j == 0
                else "kitchen"
                if area < 9
                else "bed"
            )
        add(
            "parking" if role == "parking" else "room",
            x + b / 2,
            y + d / 2,
            b,
            d,
            role=role,
            points=points,
            printed=printed,
            label=names[role],
        )
    for x, y, s in labels[:500]:
        if (
            0 < x < w
            and 0 < y < h
            and re.search(r"\d+\s*(?:mm|cm|ft|m\b|'|′|x\s*\d)", s, re.IGNORECASE)
        ):
            add(
                "label",
                x,
                y,
                1800 / scale,
                280 / scale,
                label=s.strip()[:80],
                printed=True,
            )
    return objects


def parse(name, data, page_number=1):
    suffix = Path(name).suffix.lower()
    if suffix == ".dwg" or data.startswith(b"AC10"):
        raise ValueError(DWG)
    with conversion:
        try:
            if suffix in (".png", ".jpg", ".jpeg"):
                img, labels, width, hints = raster(data), [], None, []
            elif suffix == ".pdf":
                img, labels, width, hints = read_pdf(data, page_number)
            elif suffix == ".svg":
                img, labels, width, hints = read_svg(data)
            elif suffix == ".dxf":
                img, labels, width, hints = read_dxf(data)
            else:
                raise ValueError("Choose PNG, JPG, JPEG, SVG, PDF or ASCII DXF.")
            if min(img.size) < 48:
                raise ValueError("Choose a larger, less elongated plan.")
            p = blank()
            p.name = Path(name).stem.strip()[:80] or "Imported drawing"
            p.calibrated = bool(
                width
                and 1000 <= width <= 100000
                and width * img.height / img.width <= 100000
            )
            width = (
                round(width)
                if p.calibrated
                else round(16000 * img.width / max(img.size))
            )
            p.unit = "m"
            p.config.plotW = p.config.w = width
            p.config.plotH = p.config.h = round(width * img.height / img.width)
            p.drawing = identify(img, labels, width, hints)
            buf = io.BytesIO()
            img.save(buf, format="PNG")
            if buf.tell() > 4_490_000:
                raise ValueError("Reduce the drawing resolution and retry.")
            p.underlay = (
                "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode()
            )
            return p
        except ValueError:
            raise
        except Exception as exc:
            raise ValueError(
                "Could not read the plan. Try a clean PNG or unlocked first-page PDF."
            ) from exc
