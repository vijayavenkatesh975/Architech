import io

from PIL import Image

from app.layout import shape
from app.plan_import import blank
from app.rooms import Division, divide
from app.schema import Element


def test_house_request(client):
    text = "40 × 50 feet. East facing 2BHK, attached bathrooms, pooja room, car and bike parking, stairs to open terrace. No first floor."
    b = client.post("/api/brief", json={"text": text, "offline": True}).json()["brief"]
    assert (b["width"], b["depth"], b["bedrooms"], b["floors"], b["facing"]) == (
        40,
        50,
        2,
        1,
        "East",
    )
    assert all(b[key] for key in ["attached", "stairs", "car", "bike", "pooja"])
    cfg = {
        "plotW": 12192,
        "plotH": 15240,
        "w": 11582,
        "h": 9754,
        "compact": True,
        "stairs": True,
        "parking": True,
        "balcony": False,
        "facing": "East",
    }
    r = client.post(
        "/api/generate", json={"project": blank().model_dump(), "config": cfg}
    )
    assert r.is_success, r.text
    rooms = {o["kind"]: o for o in r.json()["project"]["plan"]["rooms"]}
    assert rooms["bath"]["h"] <= 2250
    assert rooms["pooja"]["h"] <= 1550
    assert rooms["parking"]["w"] >= 3400


def test_restore_polygon():
    p = blank()
    outline = [(0, 0), (5000, 0), (5000, 3000), (3500, 3000), (3500, 4500), (0, 4500)]
    p.drawing = [
        Element(
            id="bed",
            kind="room",
            x=2500,
            y=2250,
            w=5000,
            h=4500,
            points=outline,
            material="oak",
        )
    ]
    before = shape(p.drawing[0])
    req = Division(project=p, room="bed", corner="NW")
    divide(req)
    assert shape(p.drawing[0]).area < before.area
    req.merge = True
    divide(req)
    assert shape(p.drawing[0]).equals(before)
    assert p.drawing[0].material == "oak"


def test_pdf_pages(client):
    data = io.BytesIO()
    Image.new("RGB", (300, 200), "white").save(
        data,
        format="PDF",
        save_all=True,
        append_images=[Image.new("RGB", (200, 300), "white")],
    )
    files = {"file": ("drawing.pdf", data.getvalue())}
    assert client.post("/api/import?inspect=true", files=files).json()["pages"] == 2
    result = client.post("/api/import?page=2", files=files).json()["project"]
    assert result["config"]["h"] > result["config"]["w"]
    assert client.post("/api/import?page=3", files=files).status_code == 422
