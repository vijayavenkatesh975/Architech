import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine

from app import db
from app.main import app


@pytest.fixture()
def client(tmp_path, monkeypatch):
    engine = create_engine(f"sqlite:///{tmp_path}/test.db")
    monkeypatch.setattr(db, "engine", engine)
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.setenv("SECURE_COOKIES", "false")
    with TestClient(app) as client:
        yield client
    engine.dispose()


def test_crud(client):
    p = client.get("/api/sample").json()["project"]
    obj = client.post("/api/projects", json=p).json()
    path = "/api/projects/" + obj["id"]
    assert client.get(path).json()["project"] == p
    p["name"] = "Residence"
    assert client.put(path + "?revision=1", json=p).json()["revision"] == 2
    assert client.put(path + "?revision=1", json=p).status_code == 409
    assert client.delete(path).is_success
    assert client.get(path).status_code == 404


def test_storeys(client):
    p = client.get("/api/sample").json()["project"]
    cfg = dict(p["config"], floors=3)
    p = client.post("/api/generate", json={"project": p, "config": cfg}).json()[
        "project"
    ]
    upper = client.post("/api/floor/1", json=p).json()["project"]
    upper["items"].pop()
    upper["wallColor"] = "#aabbcc"
    back = client.post("/api/floor/0", json=upper).json()["project"]
    assert back["items"] == p["items"]
    assert back["wallColor"] == p["wallColor"]
    assert back["otherFloors"]["1"]["wallColor"] == "#aabbcc"
    assert client.post("/api/floor/2", json=back).is_success
    assert client.post("/api/floor/3", json=back).status_code == 422
    assert client.post(
        "/api/generate", json={"project": upper, "config": dict(cfg, floors=1)}
    ).is_success


def test_chat_and_import(client):
    p = client.get("/api/sample").json()["project"]
    req = {"project": p, "text": "Make the kitchen southeast-facing"}
    response = client.post("/api/chat", json=req).json()
    assert any(
        r["id"] == "kitchen" and r["direction"] == "Southeast"
        for r in response["vastu"]["rules"]
    )
    p["items"][0]["x"] = -50
    assert client.post("/api/validate", json=p).status_code == 422
    assert client.post("/api/projects", json=p).status_code == 422


def test_sample_file(client):
    import json
    from pathlib import Path

    sample = json.loads(Path("web/sample.json").read_text())
    assert client.post("/api/validate", json=sample).is_success
