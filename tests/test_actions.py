import pytest
from pydantic import ValidationError

from app.assistant import Action, Request, execute, gemini, local
from app.main import checked, example


def test_cannot_invent():
    with pytest.raises(ValidationError):
        Action(action="resize", walls=[])
    with pytest.raises(ValidationError):
        Action(action="arbitrary")
    p = example()["project"]
    with pytest.raises(ValueError, match="selected"):
        execute(p, Action(action="rotate", object_id="invented"))
    p.plan.rooms[0].w += 1
    with pytest.raises(ValueError):
        checked(p)


def test_ambiguous_and_locks():
    p = example()["project"]
    with pytest.raises(ValueError, match="Which"):
        local(Request(project=p, text="Rotate the bed by 90 degrees"))
    execute(p, Action(action="lock"))
    with pytest.raises(ValueError, match="locked"):
        execute(p, Action(action="resize", room="master", width=4267))


@pytest.mark.parametrize(
    "text,action",
    [
        ("Generate a 2BHK within 40 × 30 feet", "generate"),
        ("Increase the master bedroom width to 14 feet", "resize"),
        ("Make this a 3 BHK", "generate"),
        ("Add an attached bathroom", "add_bath"),
        ("Change the flooring to marble", "floor"),
        ("Swap stove and sink", "swap"),
        ("Rotate the master bed 90 degrees", "rotate"),
        ("Add a window to the master bedroom", "add_window"),
        ("Replace the dining table with a four-seater", "replace"),
        ("Add a chair", "add"),
        ("Check Vastu compatibility", "vastu"),
    ],
)
def test_commands(text, action):
    p = example()["project"]
    a = local(Request(project=p, text=text))
    assert a.action == action
    execute(p, a)
    checked(p)


def test_gemini_transport(monkeypatch):
    import httpx

    p = example()["project"]
    monkeypatch.setenv("GEMINI_API_KEY", "test-secret")

    def transport(url, headers, json, timeout):
        assert "test-secret" not in url and headers["x-goog-api-key"] == "test-secret"
        assert p.items[0].asset in str(json["contents"])
        return httpx.Response(
            200,
            request=httpx.Request("POST", url),
            json={
                "candidates": [
                    {
                        "content": {
                            "parts": [{"text": '{"action":"floor","material":"oak"}'}]
                        }
                    }
                ]
            },
        )

    monkeypatch.setattr(httpx, "post", transport)
    assert gemini(Request(project=p, text="Use oak")).material == "oak"
