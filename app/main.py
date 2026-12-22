import os
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, UploadFile
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import delete, select
from sqlalchemy.orm.exc import StaleDataError

from . import assistant, brief, db
from .editing import Change, apply_edit, reconfigure
from .floors import check_interiors, switch_floor
from .interiors import CATALOG, furnish, place, validate_items
from .layout import arrange, parking
from .plan_import import blank, parse
from .rooms import Division, divide
from .schema import Config, Element, Model, Project
from .validation import canonical
from .vastu import report, solve


@asynccontextmanager
async def lifespan(app):
    if os.getenv("ARCHITECH_LEGACY_API") == "true":
        db.Base.metadata.create_all(db.engine)
    yield


app = FastAPI(title="Planora AI", lifespan=lifespan)
workspace = Depends(db.workspace)


@app.exception_handler(ValueError)
async def invalid(_, exc):
    return JSONResponse({"detail": str(exc)[:600]}, 422)


@app.exception_handler(StaleDataError)
async def stale(_, exc):
    return JSONResponse({"detail": "Concurrent changes detected. Save a copy."}, 409)


@app.post("/api/brief")
def requirements(req: brief.Request):
    return brief.interpret(req)


@app.get("/api/status")
def status():
    return {
        "gemini": bool(os.getenv("GEMINI_API_KEY")),
        "storage": "IndexedDB",
    }


@app.get("/api/schema")
def schema():
    return Project.model_json_schema()


@app.get("/api/projects")
def projects(ws=workspace):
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
def read(key: str, ws=workspace):
    d = db.owned(*ws, key)
    return {**d.info(), "project": d.data}


@app.delete("/api/projects/{key}")
def remove(key: str, ws=workspace):
    session, _ = ws
    d = db.owned(*ws, key)
    session.execute(delete(db.Snapshot).where(db.Snapshot.project == key))
    session.delete(d)
    session.commit()
    return {"deleted": True}


def checked(p, notes=None):
    if len(p.drawing) > 900:
        raise ValueError("This sheet is full. Remove some shapes before adding more.")
    canonical(p)
    check_interiors(p)
    return {
        "project": p,
        "vastu": report(p.config, p.plan, p.drawing, p.items),
        "notes": notes or [],
    }


@app.get("/api/blank")
def empty():
    return checked(blank())


@app.post("/api/import")
def upload(file: UploadFile, page: int = 1, inspect: bool = False):
    data = file.file.read(8_000_001)
    if len(data) > 8_000_000:
        raise ValueError("Maximum upload size is 8 MB.")
    if inspect:
        import pypdfium2

        from .plan_import import conversion

        try:
            with conversion, pypdfium2.PdfDocument(data) as doc:
                return {"pages": len(doc)}
        except Exception as exc:
            raise ValueError("Choose an unlocked PDF.") from exc
    return checked(parse(file.filename or "", data, page))


@app.post("/api/schedule")
def room_schedule(p: Project):
    from .review import schedule

    checked(p)
    return schedule(p)


@app.post("/api/review")
def check_drawing(p: Project):
    from .review import review

    checked(p)
    return review(p)


@app.post("/api/divide")
def division(req: Division):
    checked(req.project)
    return checked(req.project, divide(req))


@app.post("/api/arrange")
def arrange_drawing(p: Project, room: str = "", asset: str = ""):
    checked(p)
    return checked(p, arrange(p, room, asset))


@app.post("/api/parking/{key}")
def arrange_parking(key: str, p: Project, vehicle: str = "car", count: int = 0):
    checked(p)
    return checked(p, parking(p, key, vehicle, count))


class DXFRequest(Model):
    elements: list[Element]
    names: bool = True


@app.post("/api/dxf")
def dxf(req: DXFRequest):
    from io import StringIO

    import ezdxf

    from .layout import shape

    if len(req.elements) > 1500:
        raise ValueError("Too many elements for DXF export.")
    doc = ezdxf.new("R2013", units=ezdxf.units.MM)
    space = doc.modelspace()
    for o in req.elements:
        attrs = {"layer": o.kind}
        if o.kind not in ("label", "dimension"):
            coords = list(shape(o).exterior.coords)[:-1]
            space.add_lwpolyline(
                [(x, -y) for x, y in coords], close=True, dxfattribs=attrs
            )
        if o.label and (o.kind == "label" or (o.kind == "room" and req.names)):
            space.add_text(
                " ".join(o.label.split()), height=175, dxfattribs=attrs
            ).set_placement((o.x, -o.y))
    stream = StringIO()
    doc.write(stream)
    return {"text": stream.getvalue()}


@app.get("/api/catalog")
def catalog():
    return CATALOG


@app.get("/api/sample")
def example():
    c, p, _ = solve(Config())
    obj = Project(config=c, plan=p)
    return checked(obj, furnish(obj))


@app.get("/api/house")
def house():
    from .units import mm

    c = Config(
        building="House",
        flats=1,
        bhk=2,
        plotW=mm(50),
        plotH=mm(40),
        setback=mm(5),
        w=mm(40),
        h=mm(30),
        attached=True,
        facing="East",
        road="East",
        entrance="East",
    )
    c, plan, _ = solve(c)
    return checked(Project(name="East Garden · 2BHK house", config=c, plan=plan))


class Generation(Model):
    project: Project
    config: Config


@app.post("/api/generate")
def generate(req: Generation):
    p = req.project
    checked(p)
    if p.free and (p.underlay or p.drawing):
        raise ValueError(
            "Start a new project to generate a template. Your drawing is preserved."
        )
    initial = p.free
    p.free = False
    if initial and req.config.preferences:
        choices = []
        for mirror, reverse in [
            (False, False),
            (True, False),
            (False, True),
            (True, True),
        ]:
            c = req.config.model_copy(deep=True)
            c.mirror ^= mirror
            c.reverse ^= reverse
            try:
                candidate = p.model_copy(deep=True)
                reconfigure(candidate, c)
            except ValueError:
                continue
            positions = report(c, candidate.plan)["positions"]
            missing = [
                f"{key} requested {goal}, available {positions.get(key, 'only with a different room list')}"
                for key, goal in req.config.preferences.items()
                if positions.get(key) != goal
            ]
            choices.append((candidate, missing))
        if choices:
            selected, missing = min(choices, key=lambda pair: len(pair[1]))
            return checked(
                selected, ["Try the compass or swap rooms. " + note for note in missing]
            )
    return checked(p, reconfigure(p, req.config))


@app.post("/api/edit")
def edit(req: Change, preview: bool = False):
    p = req.project
    if p.free:
        raise ValueError("Use drawing properties to edit independent shapes.")
    if not preview:
        checked(p)
    notes = apply_edit(p, req.edit, preview)
    if preview:
        return {
            "plan": p.plan,
            "config": p.config,
            "items": p.items,
            "vastu": report(p.config, p.plan),
        }
    return checked(p, notes)


@app.post("/api/restore/{key}")
def restore(key: str, p: Project, room: str = ""):
    from .floors import restore_item
    from .interiors import Space

    checked(p)
    item = next((i for i in p.unplaced if i.id == key), None)
    if not item:
        raise ValueError("Select an unplaced item.")
    for r in sorted(
        p.plan.rooms, key=lambda r: r.kind not in CATALOG[item.asset]["rooms"]
    ):
        if room and r.id != room:
            continue
        obj = restore_item(Space(p, r), item.model_copy(update={"room": r.id}))
        if obj:
            p.unplaced.remove(item)
            p.items.append(obj)
            return checked(p)
    raise ValueError("Choose another room or clear more space.")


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
def add(
    key: str, p: Project, room: str = "", x: int | None = None, y: int | None = None
):
    canonical(p)
    validate_items(p)
    if key not in CATALOG:
        raise ValueError("Unknown asset.")
    if x is not None or y is not None:
        if x is None or y is None:
            raise ValueError("Drop an item inside a room.")
        from .interiors import drop

        drop(p, key, x, y, room)
        return checked(p)
    rooms = sorted(
        p.plan.rooms, key=lambda r: (r.id != room, r.kind not in CATALOG[key]["rooms"])
    )
    for r in rooms:
        if (room and room != r.id) or (
            not room and r.kind not in CATALOG[key]["rooms"]
        ):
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
def create(p: Project, ws=workspace):
    checked(p)
    return db.save(*ws, p.model_dump())


@app.put("/api/projects/{key}")
def update(key: str, revision: int, p: Project, ws=workspace):
    checked(p)
    return db.save(*ws, p.model_dump(), key, revision)


@app.post("/api/suggest")
def suggestion(req: assistant.Request):
    checked(req.project)
    if not req.project.free or not os.getenv("GEMINI_API_KEY"):
        raise ValueError("Select a room or use the drawing tools.")
    return assistant.gemini(req)


@app.post("/api/chat")
def chat(req: assistant.Request):
    checked(req.project)
    if req.project.free:
        raise ValueError(
            "Generate a connected plan to use chat edits. Use Draw tools for independent objects."
        )
    action = (
        assistant.gemini(req) if os.getenv("GEMINI_API_KEY") else assistant.local(req)
    )
    reply, notes = assistant.execute(req.project, action)
    selection = None
    if action.action in ("wall", "opening"):
        selection = {"kind": action.action, "id": action.object_id}
    elif action.room and action.action in (
        "resize",
        "move_room",
        "exchange",
        "add_window",
    ):
        selection = {"kind": "room", "id": action.room}
    return {
        **checked(req.project, notes),
        "action": action.action,
        "reply": reply,
        "selection": selection,
    }


app.mount("/", StaticFiles(directory="web", html=True), name="studio")
