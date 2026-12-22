"""Extract an editable brief. Only validated fields reach the layout solver."""

import os
import re

import httpx
from pydantic import Field

from .compass import COMPASS
from .schema import Direction, Model


class Request(Model):
    text: str = Field(min_length=3, max_length=4000)
    offline: bool = False


class Brief(Model):
    width: float = Field(ge=0, le=328)
    depth: float = Field(ge=0, le=328)
    bedrooms: int = Field(ge=0, le=3)
    floors: int = Field(ge=1, le=3)
    facing: Direction
    attached: bool
    pooja: bool
    stairs: bool
    car: bool
    bike: bool
    utility: bool
    balcony: bool
    lift: bool


def local(text):
    s = text.lower().replace("one ", "1 ").replace("two ", "2 ").replace("three ", "3 ")
    dims = re.search(
        r"(\d+(?:\.\d+)?)\s*(?:ft|feet|')?\s*(?:x|×|by|\*)\s*(\d+(?:\.\d+)?)\s*(m(?:eters?|etres?)?\b)?",
        s,
    )
    w, h = (
        [float(v) * (3.28084 if dims[3] else 1) for v in dims.group(1, 2)]
        if dims
        else [0, 0]
    )
    beds = re.search(r"(\d+)\s*(?:bhk|bed)", s)
    floors = re.search(r"(\d+)\s*(?:floors|storeys)", s)
    face = next(
        (
            d
            for d in sorted(COMPASS, key=len, reverse=True)
            if d.lower() in s.replace("-", "").replace(" ", "")
        ),
        "South",
    )

    def wants(pattern):
        return bool(re.search(pattern, s)) and not re.search(
            r"(?:no|without|don't want) (?:a )?(?:" + pattern + ")", s
        )

    return Brief(
        width=w,
        depth=h,
        bedrooms=int(beds[1]) if beds else 0,
        floors=int(floors[1]) if floors else 1,
        facing=face,
        attached=wants("attached|en suite"),
        pooja=wants("pooja|puja|prayer"),
        stairs=wants("stair|terrace"),
        car=wants(r"\bcar\b|carport"),
        bike=wants("bike|motorcycle"),
        utility=wants("utility"),
        balcony=wants("balcony"),
        lift=wants("lift|elevator"),
    )


def interpret(req):
    key = os.getenv("GEMINI_API_KEY")
    if key and not req.offline:
        model = os.getenv("GEMINI_MODEL") or "gemini-3.5-flash-lite"
        schema = Brief.model_json_schema()
        schema.pop("additionalProperties", None)
        try:
            r = httpx.post(
                f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
                headers={"x-goog-api-key": key},
                timeout=25,
                json={
                    "contents": [
                        {
                            "parts": [
                                {
                                    "text": "Extract residential requirements. Width and depth in feet. Use zero for missing plot dimensions or bedrooms. Floors include ground, default 1. An open terrace is not another floor. Assume South if unspecified and false for unrequested features. Attached means en suites. Brief: "
                                    + req.text
                                }
                            ]
                        }
                    ],
                    "generationConfig": {
                        "responseMimeType": "application/json",
                        "responseJsonSchema": schema,
                    },
                },
            )
            r.raise_for_status()
            return {
                "source": "Gemini",
                "brief": Brief.model_validate_json(
                    r.json()["candidates"][0]["content"]["parts"][0]["text"]
                ),
            }
        except (httpx.HTTPError, ValueError, KeyError, IndexError, TypeError):
            pass
    return {"source": "Local parser · verify each field", "brief": local(req.text)}
