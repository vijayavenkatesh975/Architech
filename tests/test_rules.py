import pytest

from app.schema import Config, Project
from app.units import mm
from app.validation import check_locks, validate_plan
from app.vastu import direction, solve


def test_units():
    assert mm(40) == mm(480, "in") == mm(12.192, "m") == mm(1219.2, "cm") == 12192
    assert mm(1) == 305


def test_facing():
    for i, face in enumerate(["North", "East", "South", "West"]):
        c, p, r = solve(Config(facing=face))
        assert direction(c, c.w / 2, c.h) == i * 2
        assert r["rules"][0]["ok"] == (i < 2)
        assert solve(Config(facing=face, vastu="optimize"))[2]["score"] >= r["score"]


def test_constraints():
    c, p, _ = solve(Config(sizes={"master": {"w": 4200, "lockW": True}}))
    with pytest.raises(ValueError, match="Unlock"):
        check_locks(Project(config=c, plan=p), Config())
    with pytest.raises(ValueError, match="setbacks"):
        solve(Config(setback=100))
    with pytest.raises(ValueError, match="preference"):
        solve(Config(vastu="strict", facing="West"))


def test_errors():
    c, p, _ = solve(Config())
    p.rooms[1].y -= 10
    with pytest.raises(ValueError, match="overlap"):
        validate_plan(c, p)
    c, p, _ = solve(Config())
    p.openings = []
    with pytest.raises(ValueError, match="accessible"):
        validate_plan(c, p)
    c, p, _ = solve(Config())
    p.openings[0].x = -1
    with pytest.raises(ValueError, match="Opening"):
        validate_plan(c, p)


def test_features():
    c = Config(
        plotW=16600,
        w=16600,
        h=12500,
        plotH=12500,
        bhk=3,
        attached=True,
        parking=True,
        lift=True,
        floors=3,
        utility=True,
    )
    solve(c)
