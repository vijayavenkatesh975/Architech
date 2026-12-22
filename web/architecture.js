import { $, view, layers, add, length, area, factors } from "./canvas.js";
import {
  icon,
  esc,
  icons,
  button,
  number,
  option,
  check,
  row,
} from "./panel.js";

export const bearings = [
  "North",
  "Northeast",
  "East",
  "Southeast",
  "South",
  "Southwest",
  "West",
  "Northwest",
];
const directions = Object.fromEntries(bearings.map((d) => [d, d]));
const purple = "#8153ef";
const get = (p, s) =>
  s &&
  p.plan[
    s.kind === "room" ? "rooms" : s.kind === "wall" ? "walls" : "openings"
  ].find((o) => o.id === s.id);
const wallOf = (p, o) => p.plan.walls.find((w) => w.id === o.wall);
const offset = (p, o) => o.x + o.y - wallOf(p, o).x - wallOf(p, o).y;
const roomName = (p, id) =>
  p.plan.rooms.find((r) => r.id === id)?.name || "Outside";
const fieldValue = (v, u) => +(v / factors[u]).toFixed(3);
const world = (e) => {
  const rect = $("stage").getBoundingClientRect(),
    g = layers[6];
  return {
    x: (e.clientX - rect.left - g.x()) / g.scaleX(),
    y: (e.clientY - rect.top - g.y()) / g.scaleY(),
  };
};
function handles(s, r) {
  if (s.kind === "room")
    return [
      ["left", r.x, r.y + r.h / 2],
      ["right", r.x + r.w, r.y + r.h / 2],
      ["top", r.x + r.w / 2, r.y],
      ["bottom", r.x + r.w / 2, r.y + r.h],
    ];
  return [
    ["start", r.x, r.y],
    ["end", r.x + (r.vertical ? 0 : r.span), r.y + (r.vertical ? r.span : 0)],
  ];
}
function hit(p, pt) {
  const { x, y } = pt;
  const unit = 1 / layers[6].scaleX();
  const selected = view.arch;
  const obj = get(p, selected);
  if (obj) {
    for (const [edge, hx, hy] of handles(selected, obj)) {
      if (Math.hypot(hx - x, hy - y) < 10 * unit) return { ...selected, edge };
    }
  }
  const onLine = (s, d) => {
    const dx = x - s.x,
      dy = y - s.y,
      along = s.vertical ? dy : dx;
    return Math.abs(s.vertical ? dx : dy) < d && along >= 0 && along <= s.span;
  };
  for (const o of p.plan.openings) {
    if (onLine(o, Math.max(10 * unit, p.config.wall)))
      return { kind: "opening", id: o.id };
    if (o.kind === "door" || o.kind === "entry") {
      const v = o.vertical,
        along = v ? y - o.y : x - o.x,
        across = (v ? x - o.x : y - o.y) * o.side;
      if (
        along >= -unit * 5 &&
        across > 0 &&
        across <= o.span + unit * 4 &&
        (Math.abs(along) < 6 * unit ||
          Math.abs(Math.hypot(along, across) - o.span) < 4 * unit)
      )
        return { kind: "opening", id: o.id };
    }
  }
  const w = p.plan.walls.find((w) =>
    onLine(w, Math.max(7 * unit, p.config.wall * 0.8)),
  );
  if (w) return { kind: "wall", id: w.id };
  const r = inside(p, x, y);
  return r ? { kind: "room", id: r.id } : null;
}
function inside(p, x, y) {
  return p.plan.rooms.find(
    (r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h,
  );
}
export function highlight(p) {
  const group = layers[6];
  group.find(".architecture").forEach((n) => n.destroy());
  const s = view.arch,
    r = get(p, s);
  if (!r || view.interior) return;
  const unit = 1 / group.scaleX();
  const style = {
    name: "architecture",
    listening: false,
    stroke: purple,
    strokeWidth: unit * 2,
  };
  if (s.kind === "room") {
    add(6, "Rect", {
      ...style,
      x: r.x,
      y: r.y,
      width: r.w,
      height: r.h,
      fill: "#7654ee12",
    });
  } else {
    const [a, b] = handles(s, r);
    add(6, "Line", {
      ...style,
      points: [a[1], a[2], b[1], b[2]],
      strokeWidth: Math.max(6 * unit, p.config.wall),
      opacity: 0.72,
    });
  }
  if (!p.locked)
    for (const [, x, y] of handles(s, r)) {
      add(6, "Circle", { ...style, x, y, radius: unit * 5.5, fill: "#fff" });
    }
}
function openingKey(p, o) {
  if (o.kind === "entry") return "entry";
  if (o.kind === "window")
    return (
      "window_" +
      o.a +
      "_" +
      p.plan.openings
        .filter((n) => n.kind === "window" && n.a === o.a)
        .findIndex((n) => n.id === o.id)
    );
  return o.kind + "_" + [o.a, o.b || "outside"].sort().join("_");
}
function title(p, s, r) {
  if (s.kind === "room") return r.name;
  if (s.kind === "wall") return r.b ? "Partition wall" : "Exterior wall";
  return {
    window: "Window",
    door: "Door",
    entry: "Main entrance",
    passage: "Passage",
  }[r.kind];
}
export function syncInspector(p) {
  const s = view.arch,
    r = get(p, s),
    u = p.unit;
  if (!r) return;
  const set = (key, value) => {
    if ($(key) && $(key) !== document.activeElement)
      $(key).value = fieldValue(value, u);
  };
  const show = (id, msg) => {
    if ($(id)) $(id).textContent = msg;
  };
  if (s.kind === "room") {
    for (const [key, val] of [
      ["liveW", r.w],
      ["liveH", r.h],
      ["liveX", r.x],
      ["liveY", r.y],
    ])
      set(key, val);
    if ($("room")?.value === r.id) {
      set("rw", r.w);
      set("rh", r.h);
    }
    show("readout", r.name + " · " + area(r, u));
  } else {
    set("liveSize", r.span);
    set(
      "livePosition",
      s.kind === "opening" ? offset(p, r) : r.vertical ? r.x : r.y,
    );
    show("readout", title(p, s, r) + " · " + length(r.span, u));
    for (const k of ["a", "b"]) {
      const room = p.plan.rooms.find((j) => j.id === r[k]);
      if (room)
        show(
          "neighbor" + k,
          room.name +
            " · " +
            length(room.w, u) +
            " × " +
            length(room.h, u) +
            " · " +
            area(room, u),
        );
    }
  }
  set("w", p.config.w);
  set("h", p.config.h);
}
export function inspector(p, a) {
  $("inspector")?.remove();
  const s = view.arch,
    r = get(p, s),
    u = p.unit;
  if (!r || view.interior) return;
  const box = document.createElement("div");
  box.id = "inspector";
  $("inputs").prepend(box);
  let fields = "",
    hint = "";
  const dim = (key, label, value, lock = false) =>
    number(key, label, value, u, lock);
  const rooms = Object.fromEntries(
    p.plan.rooms
      .filter((n) => n.id !== r.id)
      .map((n) => [
        n.id,
        n.name + (n.id[1] === "_" ? " " + n.id[0].toUpperCase() : ""),
      ]),
  );
  if (s.kind === "room") {
    const size = p.config.sizes[r.id] || {};
    fields =
      row(
        dim("liveW", "Width", r.w, size.lockW),
        dim("liveH", "Length", r.h, size.lockH),
      ) +
      row(
        check("fixedW", "Lock width", size.lockW),
        check("fixedH", "Lock length", size.lockH),
      ) +
      row(
        dim("liveX", "X", r.x, !r.x || r.x + r.w === p.config.w),
        dim("liveY", "Y", r.y, !r.y || r.y + r.h === p.config.h),
      ) +
      option("exchange", "Swap position with", "", {
        "": "Choose a room",
        ...rooms,
      });
    hint =
      "Drag an edge handle to resize. Drag onto another room to swap. Interior rooms can slide between neighbours.";
  } else {
    const isCut = s.kind === "opening";
    const wallKey =
      (r.vertical ? "x" : "y") +
      "_" +
      r.a +
      "_" +
      (r.b || ((r.vertical ? r.x : r.y) ? "end" : "start"));
    const locked = isCut
      ? p.config.cuts[openingKey(p, r)]?.locked
      : !!p.config.wallLocks[wallKey];
    fields =
      row(
        dim("liveSize", isCut ? "Width" : "Length", r.span, locked),
        dim(
          "livePosition",
          isCut ? "Offset" : r.vertical ? "X" : "Y",
          isCut ? offset(p, r) : r.vertical ? r.x : r.y,
          locked,
        ),
      ) +
      check(
        "fixedCut",
        isCut ? "Lock this opening" : "Lock this wall",
        locked,
      ) +
      '<div class="adjacent"><div id="neighbora"></div><div id="neighborb"></div></div>';
    hint = isCut
      ? "Slide along the wall. Pull either end to resize. Offset is measured from the top or left."
      : "Drag across the wall to move it. End handles move the connecting walls.";
  }
  box.innerHTML =
    '<div class="flex items-center justify-between"><strong id="readout"></strong>' +
    button("closeSelection", "x", "", "", "Deselect") +
    '</div><fieldset class="fields" ' +
    (p.locked ? "disabled" : "") +
    ">" +
    fields +
    check("archSnap", "Snap to nearby walls", view.wallSnap) +
    '</fieldset><p class="hint">' +
    (p.locked ? "Unlock architecture to edit." : hint) +
    "</p>";
  if (s.kind === "room") {
    box.insertAdjacentHTML(
      "beforeend",
      button("splitRoom", "split", "Add attached room / split", "outlineBtn"),
    );
    $("splitRoom").onclick = () => a.split(r.id);
  }
  $("closeSelection").onclick = () => a.pick(null);
  $("archSnap").onchange = () => (view.wallSnap = $("archSnap").checked);
  const act = (props) => a.apply({ ...s, ...props });
  const bind = (key, make) => {
    const input = $(key);
    if (!input) return;
    input.oninput = () => {
      if (input.value !== "")
        a.fieldPreview({
          ...s,
          ...make(Math.round(+input.value * factors[u])),
        });
    };
    input.onchange = () => {
      if (input.value === "") {
        a.pick(s);
        return;
      }
      act(make(Math.round(+input.value * factors[u])));
    };
    input.onkeydown = (e) => {
      if (e.key === "Enter") input.blur();
    };
  };
  if (s.kind === "room") {
    bind("liveW", (width) => ({ width }));
    bind("liveH", (length) => ({ length }));
    bind("liveX", (x) => ({ dx: x - r.x }));
    bind("liveY", (y) => ({ dy: y - r.y }));
    for (const k of ["W", "H"])
      $("fixed" + k).onchange = () =>
        act({ kind: "lock", ["lock" + k]: $("fixed" + k).checked });
    $("exchange").onchange = () => {
      if ($("exchange").value)
        act({ kind: "swap", other: $("exchange").value });
    };
  } else {
    bind("liveSize", (span) => ({ span }));
    bind("livePosition", (v) =>
      s.kind === "opening"
        ? { offset: v }
        : r.vertical
          ? { dx: v - r.x }
          : { dy: v - r.y },
    );
    if ($("fixedCut"))
      $("fixedCut").onchange = () => act({ lockW: $("fixedCut").checked });
  }
  syncInspector(p);
  icons();
}
function gesture(p, s, origin, pt) {
  const obj = get(p, s);
  let dx = Math.round(pt.x - origin.x),
    dy = Math.round(pt.y - origin.y);
  const snap = (base, delta, axis) => {
    let next = base + delta;
    if (view.snap) next = Math.round(next / 100) * 100;
    if (view.wallSnap) {
      const candidates = p.plan.walls
        .filter((w) => w.vertical === (axis === "x"))
        .map((w) => w[axis]);
      const matches = candidates.filter(
        (v) => v !== base && Math.abs(v - next) < 85,
      );
      if (matches.length)
        next = matches.sort(
          (a, b) => Math.abs(a - next) - Math.abs(b - next),
        )[0];
    }
    return next - base;
  };
  if (s.kind === "room" && !s.edge) {
    const target = inside(p, pt.x, pt.y);
    if (target && target.id !== s.id)
      return { kind: "swap", id: s.id, other: target.id };
    if (!target) return { ...s, dx: 100000, dy: 100000 };
  }
  let x = obj.x,
    y = obj.y;
  if (s.edge === "right") x += obj.w;
  if (s.edge === "bottom") y += obj.h;
  if (s.edge === "end") {
    if (obj.vertical) y += obj.span;
    else x += obj.span;
  }
  dx = snap(x, dx, "x");
  dy = snap(y, dy, "y");
  return { ...s, dx, dy };
}
export function bindArchitecture(a) {
  const element = $("stage");
  let drag = null;
  const cursor = (s, p) => {
    if (!s || p.locked) return "default";
    if (s.kind === "room")
      return !s.edge
        ? "grab"
        : ["left", "right"].includes(s.edge)
          ? "ew-resize"
          : "ns-resize";
    const along = s.kind === "opening" || s.edge;
    return !!along === get(p, s).vertical ? "ns-resize" : "ew-resize";
  };
  element.addEventListener(
    "pointerdown",
    (e) => {
      if (view.cad || view.pan || view.interior || e.button !== 0 || a.busy())
        return;
      const p = a.current(),
        start = world(e),
        s = hit(p, start);
      if (
        view.dimensions &&
        view.north &&
        Math.hypot(start.x - view.north.x, start.y - view.north.y) <
          view.north.radius
      ) {
        e.preventDefault();
        e.stopImmediatePropagation();
        a.vastu();
        return;
      }
      if (!s) {
        a.pick(null);
        return;
      }
      e.preventDefault();
      e.stopImmediatePropagation();
      element.setPointerCapture(e.pointerId);
      a.pick({ kind: s.kind, id: s.id });
      if (p.locked) return;
      drag = { p, start, s, x: e.clientX, y: e.clientY, pointer: e.pointerId };
    },
    true,
  );
  element.addEventListener(
    "pointermove",
    (e) => {
      if (!drag) {
        const point = world(e);
        if (
          !view.interior &&
          !view.pan &&
          view.dimensions &&
          view.north &&
          Math.hypot(point.x - view.north.x, point.y - view.north.y) <
            view.north.radius
        ) {
          element.style.cursor = "pointer";
          return;
        }
        if (!view.interior && !view.pan && a.current())
          element.style.cursor = cursor(
            hit(a.current(), world(e)),
            a.current(),
          );
        return;
      }
      if (
        e.pointerId !== drag.pointer ||
        Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4
      )
        return;
      drag.edit = gesture(drag.p, drag.s, drag.start, world(e));
      a.preview(drag.edit);
    },
    true,
  );
  element.addEventListener(
    "pointerup",
    (e) => {
      if (!drag || e.pointerId !== drag.pointer) return;
      const d = drag;
      drag = null;
      if (d.edit && d.p === a.current()) a.apply(d.edit);
    },
    true,
  );
  element.addEventListener("pointercancel", () => {
    if (drag) {
      drag = null;
      a.pick(null);
    }
  });
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && drag) {
      drag = null;
      a.pick(null);
    }
  });
}
export function compassDialog(p, analysis, modal, a) {
  const c = structuredClone(p.config);
  const elements = {
    facing: "House facing",
    entrance: "Entrance sector",
    road: "Road facing",
    ...Object.fromEntries(
      [
        ...p.plan.rooms,
        ...p.drawing
          .filter((o) =>
            [
              "room",
              "asset",
              "parking",
              "entry",
              "door",
              "window",
              "stairs",
            ].includes(o.kind),
          )
          .map((o) => ({ id: o.id, name: o.label || o.kind })),
        ...p.items.map((i) => ({ id: i.id, name: a.assets[i.asset].name })),
      ].map((r) => [
        r.id,
        r.name + (r.id[1] === "_" ? " " + r.id[0].toUpperCase() : ""),
      ]),
    ),
  };
  const buttons = bearings
    .map(
      (name, i) =>
        '<button type="button" data-direction="' +
        name +
        '" title="' +
        name +
        '" style="left:' +
        (50 + 39 * Math.sin((i * Math.PI) / 4)) +
        "%;top:" +
        (50 - 39 * Math.cos((i * Math.PI) / 4)) +
        '%">' +
        ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][i] +
        "</button>",
    )
    .join("");
  modal(
    "Compass & Vastu",
    '<div class="fields">' +
      option("bearingTarget", "Set direction for", "facing", elements) +
      '<div class="dial">' +
      buttons +
      '<strong id="bearingText"></strong></div><p class="copy" id="bearingHelp"></p><div id="preference"></div><div class="flex gap-2 flex-wrap">' +
      button("applyBearing", "compass", "Set facing", "primary") +
      button("positionRoom", "move", "Move room", "outlineBtn") +
      '</div><div class="adjacent" id="directionSummary"></div><p class="hint">Only your chosen preferences are compared. They never force a change.</p></div>',
  );
  let target = "facing",
    value;
  const render = () => {
    const room = !["facing", "entrance", "road"].includes(target);
    const actual = room
      ? analysis.positions[target]
      : target === "entrance"
        ? analysis.positions.entry
        : c[target];
    value = room ? c.preferences[target] || actual : actual;
    $("bearingText").textContent = value;
    $("bearingHelp").textContent = room
      ? "Current position · " +
        actual +
        ". Save a traditional preference or move the object manually."
      : target === "entrance"
        ? "Select the exterior sector for the entrance. A diagonal selects the corner area."
        : "The lower edge is the house front. North rotates relative to it.";
    $("applyBearing").lastChild.textContent = room
      ? "Save preference"
      : target === "entrance"
        ? "Set entrance"
        : "Set facing";
    $("positionRoom").hidden =
      !room || !p.plan.rooms.some((r) => r.id === target);
    $("positionRoom").disabled = p.locked;
    $("applyBearing").disabled = p.locked && !room;
    $("preference").innerHTML = room
      ? button("clearPref", "x", "Clear preference", "outlineBtn")
      : "";
    if (room)
      $("clearPref").onclick = () => {
        const remaining={...c.preferences};
        delete remaining[target];
        a.preferences(remaining);
      };
    $("directionSummary").textContent = analysis.rules
      .map(
        (r) =>
          r.name +
          " · " +
          r.direction +
          " → " +
          r.suggestion +
          (r.ok ? " ✓" : ""),
      )
      .join("\n");
    const show = () => {
      for (const b of document.querySelectorAll("[data-direction]"))
        b.classList.toggle("active", b.dataset.direction === value);
      $("bearingText").textContent = value;
      $("positionRoom").disabled=p.locked||value==="Centre";
    };
    for (const b of document.querySelectorAll("[data-direction]"))
      b.onclick = () => {
        value = b.dataset.direction;
        show();
      };
    show();
    $("applyBearing").onclick = () =>
      room
        ? a.preferences({ ...c.preferences, [target]: value })
        : a.apply({ kind: "orient", id: target, direction: value });
    $("positionRoom").onclick = () =>
      a.apply({ kind: "direction", id: target, direction: value });
    icons();
  };
  $("bearingTarget").onchange = () => {
    target = $("bearingTarget").value;
    render();
  };
  render();
}
