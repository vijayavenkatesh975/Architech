import pytest

from app.geometry import generate, rect
from app.schema import Config


@pytest.mark.parametrize("bhk", [1, 2, 3])
def test_template(bhk):
    c = Config(bhk=bhk)
    p = generate(c)
    assert (
        len([r for r in p.rooms if r.kind.startswith("bed") or r.kind == "master"])
        == bhk
    )
    assert sum(rect(r).area for r in p.rooms) == c.w * c.h
    assert generate(c) == p


def test_double():
    c = Config(w=27000, plotW=27000, flats=2)
    p = generate(c)
    assert len([r for r in p.rooms if r.kind == "living"]) == 2


def test_resize():
    assert generate(Config(sizes={"master": {"w": 4267}})).rooms[0].w == 4267
    with pytest.raises(ValueError):
        generate(Config(w=4000))
