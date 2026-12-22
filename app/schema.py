"""Version 1 interchange format. Dimensions are integer mm, furniture uses centre points."""

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator


class Model(BaseModel):
    model_config = ConfigDict(
        extra="forbid", str_strip_whitespace=True, allow_inf_nan=False
    )


Length = Annotated[int, Field(gt=0, le=100000)]
Key = Annotated[str, Field(pattern=r"^[a-zA-Z0-9_-]{1,70}$")]
Direction = Literal[
    "North", "Northeast", "East", "Southeast", "South", "Southwest", "West", "Northwest"
]
Material = Literal["oak", "marble", "tile", "granite", "walnut"]
Color = Annotated[str, Field(pattern=r"^#[0-9a-fA-F]{6}$")]


class Size(Model):
    w: Length | None = None
    h: Length | None = None
    lockW: bool = False
    lockH: bool = False


class Cell(Model):
    x: int = Field(ge=0, le=100000)
    y: int = Field(ge=0, le=100000)
    w: Length
    h: Length


class Cut(Model):
    offset: int = Field(ge=0, le=100000)
    span: int = Field(ge=450, le=100000)
    locked: bool = False


class Config(Model):
    plotW: Length = 12192
    plotH: Length = 9144
    w: Length = 12192
    h: Length = 9144
    margins: dict[
        Literal["front", "rear", "left", "right"],
        Annotated[int, Field(ge=0, le=100000)],
    ] = Field(default_factory=dict)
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
    compact: bool = False
    mirror: bool = False
    reverse: bool = False
    wallLocks: dict[Key, tuple[int, int, int]] = Field(
        default_factory=dict, max_length=300
    )
    entrance: Direction | None = None
    preferences: dict[Key, Direction | Literal["Centre"]] = Field(
        default_factory=dict, max_length=80
    )
    partition: dict[Key, Cell] = Field(default_factory=dict, max_length=80)
    cuts: dict[Key, Cut] = Field(default_factory=dict, max_length=180)
    # Accept legacy exports, but never auto-assign or enforce Vastu rules.
    vastu: Literal["off", "check", "optimize", "strict"] = "off"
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


class Element(Model):
    """Independent drawing objects. Coordinates refer to the centre in mm."""

    id: Key
    kind: Literal[
        "room",
        "wall",
        "partition",
        "door",
        "entry",
        "passage",
        "window",
        "balcony",
        "stairs",
        "lift",
        "asset",
        "parking",
        "driveway",
        "path",
        "car",
        "suv",
        "bike",
        "scooter",
        "dimension",
        "label",
    ]
    label: str = Field("", max_length=80)
    role: Key = "living"
    asset: Key | None = None
    x: int = Field(ge=-150000, le=150000)
    y: int = Field(ge=-150000, le=150000)
    w: Length
    h: Length
    rotation: float = Field(0, ge=0, le=360)
    flipX: bool = False
    flipY: bool = False
    color: Color | None = None
    detected: bool = False
    parent: Key | None = None
    wallId: Key | None = None
    corner: Key | None = None
    variant: Key | None = None
    points: list[tuple[int, int]] = Field(default_factory=list, max_length=100)
    originalPoints: list[tuple[int, int]] = Field(default_factory=list, max_length=100)
    material: Material | None = None
    printed: bool = False
    fixed: bool = False


class Interior(Model):
    drawing: list[Element] = Field(default_factory=list, max_length=900)
    unplaced: list[Item] = Field(default_factory=list, max_length=220)
    items: list[Item] = Field(default_factory=list, max_length=220)
    roomPaint: dict[Key, Color] = Field(default_factory=dict, max_length=80)
    finishes: dict[Key, Material] = Field(default_factory=dict, max_length=80)
    wallColor: Color = "#373331"

    @model_validator(mode="after")
    def unique(self):
        if len({e.id for e in self.drawing}) != len(self.drawing):
            raise ValueError("Repeated drawing ID.")
        if len({i.id for i in self.items + self.unplaced}) != len(self.items) + len(
            self.unplaced
        ):
            raise ValueError("Repeated furniture ID.")
        return self


class Project(Interior):
    brief: str = Field("", max_length=4000)
    assumptions: str = Field("", max_length=2000)
    finalized: bool = False
    opacity: float = Field(1, ge=0, le=1)
    referenceLocked: bool = False
    free: bool = False
    underlay: str | None = Field(
        None, max_length=6000000, pattern=r"^data:image/png;base64,[A-Za-z0-9+/]+=*$"
    )
    zones: bool = False
    calibrated: bool = False
    hidden: list[
        Literal[
            "Original", "Spaces", "Structure", "Interiors", "Vehicles", "Annotations"
        ]
    ] = Field(default_factory=list, max_length=6)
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
