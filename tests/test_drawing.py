"""Floor plan imports, scale, persistence and access clearances."""

from io import BytesIO, StringIO
from pathlib import Path

import ezdxf
import pytest
from PIL import Image, ImageDraw
from shapely.geometry import Point

from app.layout import arrange, parking, shape
from app.plan_import import blank, parse
from app.schema import Element


def element(key, kind, x=4500, y=6000, w=9000, h=12000, **kwargs):
    return Element(id=key, kind=kind, x=x, y=y, w=w, h=h, **kwargs)


def test_empty_then_generate(client):
    p = client.get("/api/blank").json()["project"]
    assert p["free"] and not p["items"] and not p["drawing"] and not p["plan"]["rooms"]
    assert p["config"]["facing"] == "South"
    result = client.post(
        "/api/generate", json={"project": p, "config": p["config"]}
    ).json()["project"]
    assert result["plan"]["rooms"] and not result["free"] and not result["items"]


@pytest.mark.parametrize("suffix", ["png", "jpeg", "jpg", "pdf"])
def test_scan(suffix):
    image = Image.new("RGB", (900, 620), "white")
    draw = ImageDraw.Draw(image)
    draw.line(
        [(340, 580), (45, 580), (45, 45), (850, 45), (850, 580), (390, 580)],
        fill="black",
        width=9,
    )
    draw.line([(500, 45), (500, 260)], fill="black", width=8)
    draw.line([(500, 310), (500, 580)], fill="black", width=8)
    buffer = BytesIO()
    image.save(buffer, "JPEG" if suffix == "jpg" else suffix.upper())
    p = parse("plot." + suffix, buffer.getvalue())
    assert p.underlay.startswith("data:image/png;base64,")
    assert {"entry", "door", "wall", "room"} <= {o.kind for o in p.drawing}
    assert len([o for o in p.drawing if o.kind == "room"]) == 2


def test_import_edit_arrange_and_save(client):
    data = Path("examples/trace-house.svg").read_bytes()
    p = client.post("/api/import", files={"file": ("draft.svg", data)}).json()[
        "project"
    ]
    assert {"living", "kitchen", "bed"} == {
        o["role"] for o in p["drawing"] if o["kind"] == "room"
    }
    assert any(o["label"] == "10 m" for o in p["drawing"])
    assert {"entry", "door", "window"} <= {o["kind"] for o in p["drawing"]}
    assert client.post("/api/arrange", json=p).status_code == 422
    p["calibrated"] = True
    p["drawing"][0]["label"] = "Surveyed"
    p["drawing"][0]["w"] += 20
    result = client.post("/api/arrange", json=p).json()["project"]
    assert any(o["kind"] == "asset" for o in result["drawing"])
    assert result["drawing"][: len(p["drawing"])] == p["drawing"]
    key = client.post("/api/projects", json=result).json()["id"]
    assert result == client.get("/api/projects/" + key).json()["project"]


def test_dxf_units_and_dwg(client):
    doc = ezdxf.new(units=ezdxf.units.MM)
    space = doc.modelspace()
    space.add_lwpolyline([(0, 0), (6000, 0), (6000, 4000), (0, 4000)], close=True)
    space.add_text("Kitchen", height=200).set_placement((2500, 2500))
    stream = StringIO()
    doc.write(stream)
    p = parse("one.dxf", stream.getvalue().encode())
    assert p.calibrated and 6000 < p.config.w < 6500
    assert any(o.role == "kitchen" and o.kind == "room" for o in p.drawing)
    result = client.post("/api/import", files={"file": ("one.dwg", b"AC10")})
    assert result.status_code == 422 and "DXF" in result.json()["detail"]


def test_svg_safety():
    with pytest.raises(ValueError):
        parse(
            "bad.svg",
            b'<svg xmlns="http://www.w3.org/2000/svg"><image href="file:///missing"/></svg>',
        )


def test_room_layout():
    p = blank()
    p.drawing = [
        element("room", "room"),
        element("d", "door", 4500, 0, 900, 150),
        element("w", "window", 0, 6000, 1600, 120, rotation=90),
        element("walk", "path", 4500, 6000, 1100, 12000),
    ]
    arrange(p, "room")
    pieces = p.drawing[4:]
    assert pieces
    for i, piece in enumerate(pieces):
        poly = shape(piece)
        assert shape(p.drawing[0]).contains(poly)
        assert not poly.intersects(Point(4500, 0).buffer(950))
        assert not any(
            poly.intersects(shape(obstacle)) for obstacle in p.drawing[1:4] + pieces[:i]
        )


@pytest.mark.parametrize("vehicle", ["car", "bike", "scooter"])
def test_parking_clearance(vehicle):
    p = blank()
    lot = element("lot", "parking", rotation=90)
    p.drawing = [lot]
    parking(p, "lot", vehicle)
    assert len(p.drawing) > 3
    assert p.drawing[1].kind == "driveway"
    for index, i in enumerate(p.drawing[2:]):
        assert shape(lot).covers(shape(i))
        assert not any(shape(i).intersects(shape(j)) for j in p.drawing[1 : index + 2])
    with pytest.raises(ValueError, match="obstructed"):
        parking(p, "lot", vehicle)
    lot.h = 4000
    with pytest.raises(ValueError, match="aisle"):
        parking(p, "lot", vehicle)
