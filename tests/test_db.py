import pytest
from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app import db


def test_isolation_snapshot():
    e = create_engine("sqlite://")
    db.Base.metadata.create_all(e)
    with Session(e) as session:
        session.add_all([db.User(id="u"), db.User(id="v")])
        session.commit()
        key = db.save(session, "u", {"name": "House"})["id"]
        with pytest.raises(HTTPException):
            db.owned(session, "v", key)
        db.save(session, "u", {"name": "Flat"}, key, 1)
        assert session.get(db.Snapshot, (key, 1)).data["name"] == "House"
        with pytest.raises(HTTPException):
            db.save(session, "u", {"name": "Old"}, key, 1)
