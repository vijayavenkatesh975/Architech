import os
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import delete, select
from sqlalchemy.orm.exc import StaleDataError

from . import assistant, db
from .floors import check_interiors, rebuild, switch_floor
from .interiors import CATALOG, furnish, place, validate_items
from .schema import Config, Model, Project
from .validation import canonical, check_locks
from .vastu import report, solve


@asynccontextmanager
async def lifespan(app):
    db.Base.metadata.create_all(db.engine)
    yield


app = FastAPI(title="Planora AI", lifespan=lifespan)


@app.exception_handler(ValueError)
async def invalid(_, exc):
    return JSONResponse({"detail": str(exc)[:600]}, 422)


@app.exception_handler(StaleDataError)
async def stale(_, exc):
    return JSONResponse({"detail": "Concurrent changes detected. Save a copy."}, 409)


@app.get("/api/status")
def status():
    return {
        "gemini": bool(os.getenv("GEMINI_API_KEY")),
        "storage": db.engine.dialect.name,
    }


@app.get("/api/schema")
def schema():
    return Project.model_json_schema()


@app.get("/api/projects")
def projects(ws=Depends(db.workspace)):
    session, user = ws
    return [
        d.info()
        for d in session.scalars(
            select(db.Design)
            .where(db.Design.owner == user)
            .order_by(db.Design.updated.desc())
        )
    ]


@app.get("/api/projects/{key}")
def read(key: str, ws=Depends(db.workspace)):
    d = db.owned(*ws, key)
    return {**d.info(), "project": d.data}


@app.delete("/api/projects/{key}")
def remove(key: str, ws=Depends(db.workspace)):
    session, _ = ws
    d = db.owned(*ws, key)
    session.execute(delete(db.Snapshot).where(db.Snapshot.project == key))
    session.delete(d)
    session.commit()
    return {"deleted": True}


def checked(p, notes=None):
    canonical(p)
    check_interiors(p)
    return {"project": p, "vastu": report(p.config, p.plan), "notes": notes or []}


@app.get("/api/catalog")
def catalog():
    return CATALOG


@app.get("/api/sample")
def example():
    c, p, _ = solve(Config())
    obj = Project(config=c, plan=p)
    return checked(obj, furnish(obj))


class Generation(Model):
    project: Project
    config: Config


@app.post("/api/generate")
def generate(req: Generation):
    p = req.project
    check_locks(p, req.config)
    c, plan, _ = solve(req.config)
    return checked(p, rebuild(p, c, plan))


@app.post("/api/floor/{index}")
def floor(index: int, p: Project):
    switch_floor(p, index)
    return checked(p)


@app.post("/api/validate")
def validate(p: Project):
    return checked(p)


@app.post("/api/furnish")
def interiors(p: Project):
    canonical(p)
    return checked(p, furnish(p))


@app.post("/api/add/{key}")
def add(key: str, p: Project, room: str = ""):
    canonical(p)
    validate_items(p)
    if key not in CATALOG:
        raise ValueError("Unknown asset.")
    rooms = sorted(
        p.plan.rooms, key=lambda r: (r.id != room, r.kind not in CATALOG[key]["rooms"])
    )
    for r in rooms:
        if room and room != r.id:
            continue
        if place(p, r, key):
            return checked(p)
    raise ValueError("No clear placement. Choose another room or a smaller object.")


@app.post("/api/duplicate/{key}")
def duplicate(key: str, p: Project):
    from uuid import uuid4

    from .interiors import Space, candidates

    checked(p)
    source = next((i for i in p.items if i.id == key), None)
    if source:
        r = next(r for r in p.plan.rooms if r.id == source.room)
        s = Space(p, r)
        obj = source.model_copy(update={"id": uuid4().hex})
        for i in candidates(s, obj, source.rotation):
            if i.rotation == source.rotation and not s.error(i):
                p.items.append(i)
                return checked(p)
    raise ValueError("No free space to duplicate this object. Try a smaller size.")


@app.post("/api/projects")
def create(p: Project, ws=Depends(db.workspace)):
    checked(p)
    return db.save(*ws, p.model_dump())


@app.put("/api/projects/{key}")
def update(key: str, revision: int, p: Project, ws=Depends(db.workspace)):
    checked(p)
    return db.save(*ws, p.model_dump(), key, revision)


@app.post("/api/chat")
def chat(req: assistant.Request):
    checked(req.project)
    action = (
        assistant.gemini(req) if os.getenv("GEMINI_API_KEY") else assistant.local(req)
    )
    reply, notes = assistant.execute(req.project, action)
    return {**checked(req.project, notes), "action": action.action, "reply": reply}


app.mount("/", StaticFiles(directory="web", html=True), name="studio")
