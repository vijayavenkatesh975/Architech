"""Explicit opt-in integration check for a disposable PostgreSQL database."""

import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path.cwd()))
os.environ["DATABASE_URL"] = os.environ["PLANORA_TEST_POSTGRES"]
os.environ["SECURE_COOKIES"] = "false"
from fastapi.testclient import TestClient

from app import db
from app.main import app

assert db.engine.dialect.name == "postgresql"
with db.engine.connect().execution_options(isolation_level="AUTOCOMMIT") as connection:
    connection.exec_driver_sql(Path("migrations/001_initial.sql").read_text())
with TestClient(app) as browser:
    sample = browser.get("/api/sample").json()["project"]
    info = browser.post("/api/projects", json=sample).json()
    path = "/api/projects/" + info["id"]
    assert browser.get(path).json()["project"] == sample
    sample["name"] = "Version 2"
    assert browser.put(path + "?revision=1", json=sample).json()["revision"] == 2
    assert browser.delete(path).is_success
    print("PostgreSQL migration, JSONB round trip, revision and delete passed")
db.engine.dispose()
