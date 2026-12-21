"""Anonymous, browser-scoped workspaces. PostgreSQL JSONB or local SQLite JSON."""

import os
from datetime import UTC, datetime
from typing import ClassVar
from uuid import uuid4

from dotenv import load_dotenv
from fastapi import HTTPException, Request, Response
from sqlalchemy import (
    JSON,
    Column,
    DateTime,
    ForeignKey,
    Integer,
    String,
    create_engine,
    delete,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Session, declarative_base

load_dotenv()
url = os.getenv("DATABASE_URL") or "sqlite:///./planora.db"
if url.startswith(("postgres://", "postgresql://")):
    url = "postgresql+psycopg://" + url.split("://", 1)[1]
engine = create_engine(url, pool_pre_ping=True)
Base = declarative_base()
document = JSON().with_variant(JSONB(), "postgresql")


def uid():
    return uuid4().hex


def now():
    return datetime.now(UTC)


class User(Base):
    __tablename__ = "users"
    id = Column(String(32), primary_key=True, default=uid)
    created = Column(DateTime(timezone=True), default=now, nullable=False)


class Design(Base):
    __tablename__ = "projects"
    id = Column(String(32), primary_key=True, default=uid)
    owner = Column(ForeignKey("users.id"), nullable=False, index=True)
    data = Column(document, nullable=False)
    revision = Column(Integer, nullable=False, default=1)
    updated = Column(DateTime(timezone=True), default=now, onupdate=now, nullable=False)
    __mapper_args__: ClassVar = {"version_id_col": revision}

    def info(self):
        return {
            "id": self.id,
            "name": self.data["name"],
            "revision": self.revision,
            "updated": self.updated,
        }


class Snapshot(Base):
    __tablename__ = "snapshots"
    project = Column(ForeignKey("projects.id", ondelete="CASCADE"), primary_key=True)
    revision = Column(Integer, primary_key=True)
    data = Column(document, nullable=False)


def workspace(request: Request, response: Response):
    if os.getenv("ARCHITECH_LEGACY_API") != "true":
        raise HTTPException(
            410,
            "Project storage is now local to your browser. Use JSON to transfer projects.",
        )
    with Session(engine) as db:
        token = request.cookies.get("planora")
        person = db.get(User, token) if token else None
        if not person:
            person = User()
            db.add(person)
            db.commit()
            response.set_cookie(
                "planora",
                person.id,
                httponly=True,
                samesite="strict",
                max_age=31536000,
                secure=os.getenv("SECURE_COOKIES") == "true",
            )
        yield db, person.id


def owned(db, owner, key):
    obj = db.get(Design, key)
    if not obj or obj.owner != owner:
        raise HTTPException(404, "Project not found in this browser workspace.")
    return obj


def save(db, owner, data, key=None, revision=None):
    if key:
        obj = owned(db, owner, key)
        if obj.revision != revision:
            raise HTTPException(
                409, "Newer changes exist. Reopen the project or save a copy."
            )
        if obj.data == data:
            return obj.info()
        db.add(Snapshot(project=key, revision=obj.revision, data=obj.data))
        db.execute(
            delete(Snapshot).where(
                Snapshot.project == key, Snapshot.revision <= obj.revision - 25
            )
        )
        obj.data = data
    else:
        obj = Design(data=data, owner=owner)
        db.add(obj)
    db.commit()
    return obj.info()
