from app.plan_import import blank
from app.schema import Element


def test_setbacks_and_preference(client):
    p = blank().model_dump()
    cfg = p["config"].copy()
    cfg["margins"] = {"front": 1200, "rear": 400, "left": 800, "right": 250}
    assert (
        client.post("/api/generate", json={"project": p, "config": cfg}).status_code
        == 422
    )
    cfg.update(
        plotW=cfg["w"] + 1050,
        plotH=cfg["h"] + 1600,
        preferences={"kitchen": "Southwest"},
    )
    result = client.post("/api/generate", json={"project": p, "config": cfg}).json()
    assert result["vastu"]["rules"][0]["ok"] or result["notes"]
    cfg["preferences"] = {"master": "North"}
    result = client.post("/api/generate", json={"project": p, "config": cfg}).json()
    assert result["notes"] and "master" in result["notes"][0]


def test_review(client):
    p = blank()
    p.drawing = [
        Element(id="a", kind="room", x=1000, y=1000, w=2000, h=2000, label="A"),
        Element(id="b", kind="room", x=1800, y=1000, w=2000, h=2000, label="B"),
        Element(id="c", kind="asset", x=3400, y=1000, w=500, h=600, asset="plant"),
    ]
    r = client.post("/api/review", json=p.model_dump())
    assert r.is_success
    for msg in ["overlaps", "outside", "no marked entrance"]:
        assert msg in r.text


def test_linked_window(client):
    p = blank()
    p.drawing = [
        Element(id="w", kind="wall", x=2000, y=1000, w=4000, h=140),
        Element(id="o", kind="window", wallId="w", x=1800, y=1000, w=1500, h=140),
    ]
    assert client.post("/api/validate", json=p.model_dump()).is_success
    p.drawing[1].y = 1100
    assert client.post("/api/validate", json=p.model_dump()).status_code == 422


def test_parking_count(client):
    p = blank()
    p.drawing = [Element(id="p", kind="parking", x=5000, y=6000, w=9200, h=12500)]
    resp = client.post("/api/parking/p?vehicle=suv&count=2", json=p.model_dump())
    assert resp.is_success
    assert (
        len([v for v in resp.json()["project"]["drawing"] if v["kind"] == "suv"]) == 2
    )
    assert (
        client.post(
            "/api/parking/p?vehicle=suv&count=4", json=p.model_dump()
        ).status_code
        == 422
    )


def test_local_default(monkeypatch):
    from fastapi.testclient import TestClient

    from app.main import app

    monkeypatch.delenv("ARCHITECH_LEGACY_API", raising=False)
    with TestClient(app) as c:
        assert c.get("/api/status").json()["storage"] == "IndexedDB"
        assert c.get("/api/projects").status_code == 410
