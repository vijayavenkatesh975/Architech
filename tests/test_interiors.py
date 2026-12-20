import pytest

from app.interiors import furnish, validate_items
from app.schema import Config, Project
from app.vastu import solve


def sample(**cfg):
    c, p, _ = solve(Config(**cfg))
    return Project(config=c, plan=p)


@pytest.mark.parametrize("bhk", [1, 2, 3])
def test_furnish(bhk):
    p = sample(bhk=bhk)
    plan = p.plan.model_copy(deep=True)
    furnish(p)
    validate_items(p)
    assert len(p.items) > 10 and p.plan == plan


def test_violations():
    p = sample()
    furnish(p)
    i = p.items[0]
    p.items.append(i.model_copy(update={"id": "other"}))
    with pytest.raises(ValueError, match="overlap"):
        validate_items(p)
    p.items.pop()
    i.x = 0
    with pytest.raises(ValueError, match="wall"):
        validate_items(p)
    door = next(o for o in p.plan.openings if o.kind == "door" and i.room in (o.a, o.b))
    i.w = i.h = 200
    i.x = door.x - 250
    i.y = door.y + 400
    with pytest.raises(ValueError, match="door"):
        validate_items(p)
