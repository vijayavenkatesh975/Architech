import pytest

from app.layout import shape
from app.plan_import import blank
from app.rooms import Division, divide
from app.schema import Element, Project


@pytest.mark.parametrize("corner", ["NW", "NE", "SW", "SE", "left", "right"])
def test_partition(corner):
    p = blank()
    room = Element(kind="room", id="bed", x=2286, y=1829, w=4572, h=3658)
    p.drawing = [room]
    req = Division(project=p, room="bed", corner=corner)
    divide(req)
    child, wall, door = p.drawing[1:4]
    assert door.wallId == wall.id and child.parent == room.id
    assert shape(room).intersection(shape(child)).area == 0
    assert (
        shape(room).area + sum(shape(o).area for o in p.drawing[1:] if o.kind != "door")
        == room.w * room.h
    )
    Project.model_validate_json(p.model_dump_json())
    req.merge = True
    divide(req)
    assert p.drawing == [room] and not room.points


def test_reject_conflict(client):
    p = blank()
    p.drawing = [
        Element(kind="room", id="bed", x=2300, y=1800, w=4600, h=3600),
        Element(kind="asset", asset="queen", id="bed1", x=900, y=1200, w=1400, h=2000),
    ]
    assert (
        client.post(
            "/api/divide", json={"project": p.model_dump(), "room": "bed"}
        ).status_code
        == 422
    )
    assert client.post(
        "/api/divide", json={"project": p.model_dump(), "room": "bed", "corner": "NE"}
    ).is_success
