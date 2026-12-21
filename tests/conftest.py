import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine

from app import db
from app.main import app


@pytest.fixture()
def client(tmp_path, monkeypatch):
    engine = create_engine(f"sqlite:///{tmp_path}/test.db")
    monkeypatch.setenv("ARCHITECH_LEGACY_API", "true")
    monkeypatch.setattr(db, "engine", engine)
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    monkeypatch.setenv("SECURE_COOKIES", "false")
    with TestClient(app) as client:
        yield client
    engine.dispose()
