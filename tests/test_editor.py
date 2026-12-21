import pytest

from app.assistant import Action, execute
from app.compass import COMPASS
from app.editing import Edit, apply_edit, reconfigure
from app.geometry import generate
from app.main import add, checked, example, restore
from app.schema import Project


@pytest.fixture()
def house():
    p = example()["project"]
    assert p.config.building == "House" and p.config.flats == 1 and p.config.bhk == 2
    assert not any(r.kind == "hall" for r in p.plan.rooms)
    return p


def apply(p, kind, id, **kw):
    apply_edit(p, Edit(kind=kind, id=id, **kw))
    checked(p)
    assert generate(p.config) == p.plan


def test_partition(house):
    before = house.model_copy(deep=True)
    apply(house, "wall", "w13", dx=200)
    assert house.plan.rooms[0].w == 4416
    assert house.plan.rooms[1].w == 4416
    assert house.plan.rooms[2].w == 4372
    assert [i for i in before.items if i.room == "kitchen"] == [
        i for i in house.items if i.room == "kitchen"
    ]
    assert sorted(i.id for i in before.items) == sorted(
        i.id for i in house.items + house.unplaced
    )
    apply(house, "room", "master", width=4267)
    assert house.plan.rooms[0].w == 4267
    assert Project.model_validate_json(house.model_dump_json()) == house
    apply(house, "lock", "master", lockW=True)
    with pytest.raises(ValueError, match="Unlock"):
        apply(house, "wall", "w13", dx=-50)
    apply(house, "lock", "master", lockW=False)
    apply(house, "wall", "w13", dx=-50)


def test_opening_edits(house):
    original = house.plan.openings[0]
    apply(house, "opening", "o0", dy=100)
    assert house.plan.openings[0].y == original.y + 100
    apply(house, "opening", "o0", edge="end", dy=150)
    assert house.plan.openings[0].span == original.span + 150
    apply(house, "opening", "o8", dy=-100)
    apply(house, "opening", "o8", span=900)
    apply(house, "opening", "o8", lockW=True)
    with pytest.raises(ValueError, match="Unlock"):
        apply(house, "opening", "o8", span=800)
    with pytest.raises(ValueError):
        apply(house, "opening", "o0", dy=5000)
    assert house.plan.openings[0].y == original.y + 100
    apply(house, "wall", "w12", dy=150)
    assert house.plan.openings[8].span == 900


def test_room_boundaries(house):
    with pytest.raises(ValueError, match="plot"):
        apply(house, "wall", "w0", dx=-300)
    apply(house, "wall", "w0", dx=100)
    assert house.config.w == 12092
    with pytest.raises(ValueError):
        apply(house, "room", "master", width=100)
    apply(house, "wall", "w12", span=4200)
    assert house.plan.rooms[0].w == 4200
    old = house.plan.rooms[2]
    apply(house, "room", "dining", dx=100)
    assert house.plan.rooms[2].x == old.x + 100 and house.plan.rooms[2].w == old.w
    apply(house, "swap", "master", other="bed")
    assert house.plan.rooms[1].y == 0


def test_compass(house):
    for name in COMPASS:
        p = house.model_copy(deep=True)
        apply(p, "orient", "facing", direction=name)
        assert checked(p)["vastu"]["positions"]["entry"] == name
        p = house.model_copy(deep=True)
        apply(p, "orient", "entrance", direction=name)
        assert checked(p)["vastu"]["positions"]["entry"] == name
        assert not p.config.preferences
    apply(house, "direction", "kitchen", direction="Southeast")
    assert checked(house)["vastu"]["positions"]["kitchen"] == "Southeast"


def test_manual_drop(house):
    house.items = []
    add("sofa", house, "", 6300, 6200)
    assert house.items[0].room == "living"
    assert (house.items[0].x, house.items[0].y) == (6300, 6200)
    with pytest.raises(ValueError):
        add("sofa", house, "", 6300, 6200)
    with pytest.raises(ValueError):
        add("chair", house, "", -10, 120)
    add("fridge", house)
    assert house.items[-1].room == "kitchen"
    i = house.items.pop()
    house.unplaced.append(i)
    restore(i.id, house, "kitchen")
    assert house.items[-1].id == i.id


def test_same_rules_for_chat(house):
    for action in [
        Action(action="wall", object_id="w13", dx=150),
        Action(action="opening", object_id="o0", dy=100),
        Action(action="orient", target="facing", direction="Northeast"),
        Action(action="exchange", room="master", other="bed"),
    ]:
        execute(house, action)
        checked(house)
    assert house.config.facing == "Northeast"
    assert house.plan.rooms[0].y > 0
    assert house.plan.rooms[0].w == 4366
    house.locked = True
    with pytest.raises(ValueError):
        execute(house, Action(action="opening", object_id="o0", dy=-200))


def test_no_reset(house):
    original = house.items[0]
    original.color = "#234567"
    original.y += 90
    cfg = house.config.model_copy(update={"window": 1300})
    reconfigure(house, cfg)
    assert house.items[0] == original
    assert house.items[0].color == "#234567"


def test_wall_lock(house):
    apply(house, "wall", "w13", lockW=True)
    with pytest.raises(ValueError, match="locked"):
        apply(house, "room", "master", width=4300)
    apply(house, "wall", "w13", lockW=False)
    apply(house, "room", "master", width=4300)


def test_house_example():
    from app.main import house, interiors

    p = house()["project"]
    assert p.config.building == "House" and not p.items
    assert p.config.plotW == 15240 and p.config.setback == 1524
    assert len(p.plan.rooms) == 9
    assert checked(p)["vastu"]["positions"]["entry"] == "East"
    assert len(interiors(p)["project"].items) == 29
