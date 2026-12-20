"""Version 1 interchange format. Dimensions are integer mm, furniture uses centre points."""

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator


class Model(BaseModel):
    model_config = ConfigDict(
        extra="forbid", str_strip_whitespace=True, allow_inf_nan=False
    )


Length = Annotated[int, Field(gt=0, le=100000)]
Key = Annotated[str, Field(pattern=r"^[a-zA-Z0-9_-]{1,70}$")]
Direction = Literal["North", "East", "South", "West"]
Material = Literal["oak", "marble", "tile", "granite", "walnut"]
Color = Annotated[str, Field(pattern=r"^#[0-9a-fA-F]{6}$")]


class Size(Model):
    w: Length | None = None
    h: Length | None = None
    lockW: bool = False
    lockH: bool = False


class Config(Model):
    plotW: Length = 12192
    plotH: Length = 9144
    w: Length = 12192
    h: Length = 9144
    setback: int = Field(0, ge=0, le=20000)
    facing: Direction = "North"
    road: Direction = "North"
    building: Literal["House", "Apartment"] = "House"
    floors: int = Field(1, ge=1, le=3)
    flats: int = Field(1, ge=1, le=2)
    bhk: int = Field(2, ge=1, le=3)
    wall: int = Field(140, ge=80, le=300)
    door: int = Field(850, ge=750, le=1200)
    window: int = Field(1500, ge=600, le=3000)
    attached: bool = False
    pooja: bool = True
    utility: bool = False
    balcony: bool = True
    stairs: bool = False
    lift: bool = False
    parking: bool = False
    mirror: bool = False
    reverse: bool = False
    vastu: Literal["off", "check", "optimize", "strict"] = "check"
    sizes: dict[Key, Size] = Field(default_factory=dict, max_length=80)
    extraWindows: list[Key] = Field(default_factory=list, max_length=40)


class Room(Model):
    id: Key
    name: str = Field(max_length=40)
    kind: Key
    x: int
    y: int
    w: Length
    h: Length


class Segment(Model):
    id: Key
    x: int
    y: int
    vertical: bool
    span: Length
    a: Key
    b: Key | None = None


class Opening(Segment):
    kind: Literal["door", "entry", "window", "passage"]
    wall: Key
    side: Literal[-1, 1]


class Plan(Model):
    rooms: list[Room] = Field(max_length=80)
    walls: list[Segment] = Field(max_length=400)
    openings: list[Opening] = Field(max_length=400)


class Item(Model):
    id: Key
    asset: Key
    room: Key
    x: int
    y: int
    w: int = Field(ge=100, le=12000)
    h: int = Field(ge=100, le=12000)
    rotation: float = Field(0, ge=0, le=360)
    flipX: bool = False
    flipY: bool = False
    color: Color | None = None


class Message(Model):
    role: Literal["user", "assistant", "system"]
    text: str = Field(min_length=1, max_length=6000)


class Interior(Model):
    items: list[Item] = Field(default_factory=list, max_length=220)
    finishes: dict[Key, Material] = Field(default_factory=dict, max_length=80)
    wallColor: Color = "#373331"

    @model_validator(mode="after")
    def unique(self):
        if len({i.id for i in self.items}) != len(self.items):
            raise ValueError("Repeated furniture ID.")
        return self


class Project(Interior):
    version: Literal[1] = 1
    name: str = Field(default="Maple Residence", min_length=1, max_length=80)
    unit: Literal["ft", "in", "m", "cm"] = "ft"
    config: Config
    plan: Plan
    floor: int = Field(default=0, ge=0, le=2)
    otherFloors: dict[Literal["0", "1", "2"], Interior] = Field(default_factory=dict)
    locked: bool = False
    chat: list[Message] = Field(default_factory=list, max_length=100)

    @model_validator(mode="after")
    def floor_bounds(self):
        if self.floor >= self.config.floors or any(
            int(k) == self.floor or int(k) >= self.config.floors
            for k in self.otherFloors
        ):
            raise ValueError("Invalid floor index.")
        return self
