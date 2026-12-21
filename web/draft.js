import { $, view, layers, factors, zoom, length } from "./canvas.js";
import {
  symbol,
  handles,
  explode,
  visibleObjects,
  layerOf,
} from "./symbols.js";
import { sync, draftPanel, library, defs } from "./draft-panel.js";
import { bearings } from "./architecture.js";

const rad = (a) => (a * Math.PI) / 180;
function rotate({ x, y }, angle) {
  const c = Math.cos(rad(angle)),
    s = Math.sin(rad(angle));
  return { x: x * c - y * s, y: x * s + y * c };
}
const snap = (x) =>
  Math.round(x / (view.snap ? 100 : 1)) * (view.snap ? 100 : 1);
const clean = (o) => ({
  ...o,
  x: Math.round(o.x),
  y: Math.round(o.y),
  w: Math.max(1, Math.round(o.w)),
  h: Math.max(1, Math.round(o.h)),
  rotation: +(((o.rotation % 360) + 360) % 360).toFixed(2),
});
function bounds(o) {
  const c = Math.abs(Math.cos(rad(o.rotation))),
    s = Math.abs(Math.sin(rad(o.rotation)));
  return { x: (o.w * c + o.h * s) / 2, y: (o.h * c + o.w * s) / 2 };
}
function warning(p, moving) {
  const solids = ["asset", "car", "bike", "scooter", "lift", "stairs"];
  const others = p.free ? p.drawing : [...p.drawing, ...explode(p)];
  for (const o of moving) {
    const d = bounds(o);
    if (
      o.x - d.x < -1 ||
      o.y - d.y < -1 ||
      o.x + d.x > p.config.w + 1 ||
      o.y + d.y > p.config.h + 1
    )
      return "Outside the sheet · exports include the extended area";
    for (const j of others) {
      if (j.id === o.id) continue;
      if (
        ["stove", "sink"].includes(o.asset) &&
        ["counter", "corner"].includes(j.asset)
      )
        continue;
      if (
        !(o.kind === "room" && j.kind === "room") &&
        !(
          solids.includes(o.kind) &&
          [
            ...solids,
            "door",
            "window",
            "entry",
            "partition",
            "wall",
            "path",
            "driveway",
          ].includes(j.kind)
        )
      )
        continue;
      const other = bounds(j);
      if (
        Math.abs(j.x - o.x) < d.x + other.x - 1 &&
        Math.abs(j.y - o.y) < d.y + other.y - 1
      )
        return "Possible overlap with " + (j.label || j.kind);
    }
  }
  return "";
}
function place(key, pt, a) {
  const [label, w, h] = defs[key];
  const asset = Object.hasOwn(a.assets, key);
  return {
    id: crypto.randomUUID(),
    kind: asset ? "asset" : key,
    asset: asset ? key : null,
    label,
    x: snap(pt.x),
    y: snap(pt.y),
    w,
    h,
    role: "living",
    rotation: 0,
  };
}
export function createDraft(a) {
  library(a.assets);
  const root = $("draft"),
    world = $("world"),
    content = $("objects"),
    ui = $("handles"),
    g = layers[1];
  let ids = [],
    gesture = null,
    first = null,
    lines = "",
    lastImage;
  const current = a.current;
  const point = (e) => {
    const r = root.getBoundingClientRect();
    return {
      x: (e.clientX - r.left - g.x()) / g.scaleX(),
      y: (e.clientY - r.top - g.y()) / g.scaleY(),
    };
  };
  function tip(message = "") {
    $("gestureTip").hidden = !message;
    $("gestureTip").textContent = message;
  }
  const selected = () => current().drawing.filter((o) => ids.includes(o.id));
  const locked = (o) =>
    o.fixed ||
    (current().locked && ["Structure", "Spaces"].includes(layerOf(o)));
  function controls(p = current()) {
    const s = g.scaleX();
    world.setAttribute("transform", `translate(${g.x()} ${g.y()}) scale(${s})`);
    ui.innerHTML = view.cad
      ? visibleObjects(p)
          .filter((o) => ids.includes(o.id))
          .map((o) => handles({ ...o, fixed: locked(o) }, s, ids.length > 1))
          .join("") + lines
      : "";
  }
  function scene(p = current()) {
    root.style.pointerEvents = view.cad && !view.pan ? "auto" : "none";
    root.style.cursor = d.tool ? "crosshair" : "default";
    const image = p.hidden.includes("Original") ? null : p.underlay;
    if (lastImage !== image) {
      lastImage = image;
      if (image) $("sheet").setAttribute("href", image);
      else $("sheet").removeAttribute("href");
    }
    for (const k of ["sheet", "paper"]) {
      $(k).setAttribute("width", p.config.w);
      $(k).setAttribute("height", p.config.h);
    }
    $("paper").style.display = p.free && view.cad ? "" : "none";
    content.innerHTML = visibleObjects(p)
      .filter((o) => o.kind !== "dimension" || view.dimensions)
      .map((o) =>
        symbol(
          o,
          p.unit,
          view.dark && !image,
          {},
          view.interior || view.cad,
          !!image,
        ),
      )
      .join("");
    controls(p);
  }
  const panel = () => draftPanel(current(), a, d);
  function choose(id, more = false) {
    ids = !id
      ? []
      : more
        ? ids.includes(id)
          ? ids.filter((i) => i !== id)
          : [...ids, id]
        : [id];
    controls();
    panel();
    $("inputs").scrollTop = 0;
    if (id && innerWidth > 900) a.showTools();
  }
  function update(next) {
    const moved = next.drawing.filter((o) => ids.includes(o.id));
    if (
      next.drawing.length > 900 ||
      next.drawing.some(
        (o) =>
          Math.max(o.w, o.h) > 100000 ||
          Math.min(o.w, o.h) < 1 ||
          Math.abs(o.x) > 150000 ||
          Math.abs(o.y) > 150000,
      )
    ) {
      a.toast(
        "Use a positive size up to 100 m and coordinates within 150 m.",
        true,
      );
      scene();
      panel();
      return;
    }
    const msg = warning(next, moved);
    a.commit(next);
    if (msg) a.toast(msg, true);
  }
  function change(fn) {
    const p = current();
    update({
      ...p,
      drawing: p.drawing.map((o) => (ids.includes(o.id) ? fn(o) : o)),
    });
  }
  function field(key, v, more) {
    if (!selected().length || (locked(selected()[0]) && key !== "fixed"))
      return;
    change((o) => ({ ...o, [key]: v, ...more, detected: false }));
  }
  function command(cmd) {
    const p = current(),
      objs = selected();
    if (!objs.length) return;
    if (cmd === "copy") {
      const copies = objs.map((o) => ({
        ...o,
        id: crypto.randomUUID(),
        x: o.x + 400,
        y: o.y + 400,
        detected: false,
        fixed: false,
      }));
      ids = copies.map((o) => o.id);
      return update({ ...p, drawing: [...p.drawing, ...copies] });
    }
    if (objs.some(locked)) return a.toast("Unlock the selection first.");
    if (cmd === "delete") {
      const drawing = p.drawing.filter((o) => !ids.includes(o.id));
      ids = [];
      return update({ ...p, drawing });
    }
    if (cmd === "rotate")
      change((o) => ({
        ...o,
        rotation: (o.rotation + 90) % 360,
        detected: false,
      }));
    if (cmd === "swap" && objs.length === 2)
      change((o) => {
        const j = objs.find((j) => o.id !== j.id);
        return { ...o, x: j.x, y: j.y, detected: false };
      });
  }
  function arm(key) {
    if (view.pan) $("select").click();
    first = null;
    d.tool = key;
    lines = "";
    choose(null);
    scene();
    if (key)
      tip(
        ["measure", "scale", "autoScale"].includes(key)
          ? "Click both ends of a known distance"
          : "Click to place " + defs[key][0] + " · Esc cancels",
      );
    else tip();
    if (key && innerWidth <= 900) $("hideLeft").click();
  }
  function insert(o) {
    const p = current();
    if (locked(o)) return a.toast("Unlock the architecture first.");
    ids = [o.id];
    d.tool = null;
    first = null;
    lines = "";
    update({
      ...p,
      drawing: [...p.drawing, o],
      hidden: p.hidden.filter((k) => k !== layerOf(o)),
    });
    $("inputs").scrollTop = 0;
  }
  function calibrate(distance, auto) {
    const p = current(),
      u = p.unit;
    a.modal(
      "Calibrate drawing",
      `<form id="scaleForm" class="fields"><label>Known distance (${u})<input type="number" id="real" required min=".001" step="any" value="${+(distance / factors[u]).toFixed(3)}"></label><p class="hint">This rescales the entire drawing, including added objects. Calibrate before furnishing.</p><button class="primary">Apply scale</button></form>`,
    );
    $("scaleForm").onsubmit = (e) => {
      e.preventDefault();
      const f = (+$("real").value * factors[u]) / distance;
      const w = Math.round(p.config.w * f),
        h = Math.round(p.config.h * f);
      if (Math.max(w, h) > 100000 || Math.min(w, h) < 100)
        return (
          $("real").setCustomValidity(
            "Use a scale that gives a drawing between 0.1 and 100 m.",
          ),
          $("real").reportValidity()
        );
      const drawing = p.drawing.map((o) =>
        clean({ ...o, x: o.x * f, y: o.y * f, w: o.w * f, h: o.h * f }),
      );
      document.querySelector("dialog").close();
      update({
        ...p,
        drawing,
        calibrated: true,
        config: { ...p.config, w, h, plotW: w, plotH: h },
      });
      if (auto && current().calibrated) a.arrange("");
    };
    $("real").oninput = () => $("real").setCustomValidity("");
  }
  function detach() {
    const p = structuredClone(current());
    if (p.locked) return a.toast("Unlock architecture before converting.");
    if (
      !confirm(
        "Convert all floors to independent shapes? Connected wall checks, chat edits and floor textures will be unavailable on this drawing. Undo restores them.",
      )
    )
      return;
    for (const f of [p, ...Object.values(p.otherFloors)]) {
      f.drawing = [...explode(p, f), ...f.drawing];
      f.items = [];
      f.finishes = {};
    }
    p.free = true;
    p.plan = { walls: [], rooms: [], openings: [] };
    update(p);
  }
  function align(o, base) {
    const pt = { x: snap(o.x), y: snap(o.y) },
      s = g.scaleX();
    lines = "";
    if (view.wallSnap) {
      const delta = bounds(o);
      for (const axis of ["x", "y"]) {
        let best = 6 / s,
          guide;
        for (const j of base) {
          const b = bounds(j);
          for (const sign of [-1, 0, 1])
            for (const edge of [-1, 0, 1]) {
              const anchor = j[axis] + edge * b[axis],
                diff = anchor - o[axis] - sign * delta[axis];
              if (Math.abs(diff) < best) {
                best = Math.abs(diff);
                guide = anchor;
                pt[axis] = Math.round(o[axis] + diff);
              }
            }
        }
        if (guide != null)
          lines += `<path d="${axis === "x" ? "M" + guide + " -200000v400000" : "M-200000 " + guide + "h400000"}" stroke="#ec5796" stroke-width="${1.2 / s}" stroke-dasharray="${5 / s} ${4 / s}"/>`;
      }
    }
    return pt;
  }
  function transformed(o, q) {
    const { start, handle, base } = gesture,
      dx = q.x - start.x,
      dy = q.y - start.y;
    let copy = { ...o, detected: false };
    if (!handle) {
      if (!gesture.delta) {
        const pt = align({ ...o, x: o.x + dx, y: o.y + dy }, base);
        gesture.delta = { x: pt.x - o.x, y: pt.y - o.y };
      }
      copy.x += gesture.delta.x;
      copy.y += gesture.delta.y;
    } else if (handle === "rotate") {
      const angle = (Math.atan2(q.y - o.y, q.x - o.x) * 180) / Math.PI + 90;
      const step = view.snap ? 15 : 1;
      copy.rotation = Math.round(angle / step) * step;
    } else {
      const local = rotate({ x: dx, y: dy }, -o.rotation);
      const sx = handle.includes("e") ? 1 : handle.includes("w") ? -1 : 0,
        sy = handle.includes("s") ? 1 : handle.includes("n") ? -1 : 0;
      if (sx) copy.w = Math.max(20, snap(o.w + sx * local.x));
      if (sy) copy.h = Math.max(20, snap(o.h + sy * local.y));
      const shift = rotate(
        { x: (sx * (copy.w - o.w)) / 2, y: (sy * (copy.h - o.h)) / 2 },
        o.rotation,
      );
      copy.x += shift.x;
      copy.y += shift.y;
    }
    return clean(copy);
  }
  root.onpointerdown = (e) => {
    if (!view.cad || view.pan || a.busy() || e.button !== 0) return;
    const q = point(e),
      k = d.tool,
      p = current();
    if (["measure", "scale", "autoScale"].includes(k)) {
      if (!first) {
        first = q;
        tip("Click the end point");
        return;
      }
      const dx = q.x - first.x,
        dy = q.y - first.y,
        dist = Math.hypot(dx, dy);
      if (dist < 10) return;
      if (k !== "measure") {
        arm(null);
        calibrate(dist, k === "autoScale");
      } else
        insert({
          ...place(
            "dimension",
            { x: (q.x + first.x) / 2, y: (q.y + first.y) / 2 },
            a,
          ),
          w: Math.round(dist),
          rotation: ((Math.atan2(dy, dx) * 180) / Math.PI + 360) % 360,
        });
      return;
    }
    if (k) return insert(place(k, q, a));
    const handle = e.target.dataset.handle;
    const id =
      e.target.dataset.id || e.target.closest("[data-object]")?.dataset.object;
    if (!handle) {
      if (e.shiftKey || d.multi) return choose(id, true);
      if (!id || !ids.includes(id)) choose(id);
    }
    if (!id || selected().some(locked)) return;
    root.setPointerCapture(e.pointerId);
    gesture = {
      start: q,
      p,
      handle,
      base: [...visibleObjects(p), ...explode(p)].filter(
        (o) => !ids.includes(o.id),
      ),
    };
  };
  root.onpointermove = (e) => {
    const q = point(e);
    if (first) {
      lines = `<path d="M${first.x} ${first.y}L${q.x} ${q.y}" stroke="#8153ef" stroke-width="${2 / g.scaleX()}"/>`;
      tip(length(Math.hypot(q.x - first.x, q.y - first.y), current().unit));
      controls();
      return;
    }
    if (!gesture || current() !== gesture.p) return;
    const { p, start } = gesture;
    if (
      !gesture.next &&
      Math.hypot(q.x - start.x, q.y - start.y) * g.scaleX() < 2
    )
      return;
    gesture.delta = null;
    const drawing = p.drawing.map((o) =>
      ids.includes(o.id) ? transformed(o, q) : o,
    );
    const next = (gesture.next = { ...p, drawing }),
      moved = drawing.filter((o) => ids.includes(o.id));
    scene(next);
    if (moved.length === 1) sync(moved[0], next);
    tip(
      warning(next, moved) ||
        length(moved[0].w, p.unit) + " × " + length(moved[0].h, p.unit),
    );
  };
  root.onpointerup = () => {
    const old = gesture;
    gesture = null;
    lines = "";
    tip();
    if (old?.next && current() === old.p) update(old.next);
  };
  root.onpointercancel = () => {
    gesture = null;
    lines = "";
    scene();
    panel();
    tip();
  };
  root.onwheel = (e) => {
    e.preventDefault();
    const r = root.getBoundingClientRect();
    zoom(view.zoom * (e.deltaY > 0 ? 0.9 : 1.11111), {
      x: e.clientX - r.left,
      y: e.clientY - r.top,
    });
  };
  root.ondragover = (e) => {
    if (e.dataTransfer.types.includes("application/drawing"))
      e.preventDefault();
  };
  root.ondrop = (e) => {
    e.preventDefault();
    const key = e.dataTransfer.getData("application/drawing");
    if (Object.hasOwn(defs, key) && key !== "measure")
      insert(place(key, point(e), a));
  };
  const d = {
    choose,
    selected,
    field,
    update,
    locked,
    command,
    arm,
    detach,
    calibrate: (auto) => arm(auto === true ? "autoScale" : "scale"),
    sheetSize() {
      const p = current(),
        unit = factors[p.unit];
      const field = (k, name) =>
        `<label>${name} (${p.unit})<input id="sheet-${k}" type="number" required min="${100 / unit}" max="${100000 / unit}" value="${+(p.config[k] / unit).toFixed(3)}" step="any"></label>`;
      a.modal(
        "Drawing size",
        `<form class="fields" id="sheetForm">${field("w", "Width")}${field("h", "Length")}<p class="hint">Resizes the sheet without scaling your objects.</p><button class="primary">Resize sheet</button></form>`,
      );
      $("sheetForm").onsubmit = (e) => {
        e.preventDefault();
        const w = Math.round(+$("sheet-w").value * unit),
          h = Math.round(+$("sheet-h").value * unit);
        document.querySelector("dialog").close();
        update({ ...p, config: { ...p.config, w, h, plotW: w, plotH: h } });
      };
    },
    panel,
    scene,
    controls,
    reset() {
      gesture = first = d.tool = null;
      ids = [];
      lines = "";
      tip();
    },
    refresh() {
      const p = current();
      ids = ids.filter((id) => visibleObjects(p).some((o) => o.id === id));
      const angle = 180 - 45 * bearings.indexOf(p.config.facing);
      $("north").style.transform = "rotate(" + angle + "deg)";
      $("north")
        .querySelectorAll("span")
        .forEach((el) => (el.style.transform = "rotate(" + -angle + "deg)"));
      scene();
    },
    keyboard(e) {
      const k = e.key.toLowerCase(),
        ctrl = e.ctrlKey || e.metaKey;
      if (ctrl && k === "a") {
        ids = visibleObjects(current()).map((o) => o.id);
        controls();
        panel();
      } else if (ctrl && k === "d") command("copy");
      else if (k === "delete" || k === "backspace") command("delete");
      else if (k === "r" && !ctrl) command("rotate");
      else if (k === "escape") {
        d.reset();
        scene();
        panel();
      } else if (
        k.startsWith("arrow") &&
        ids.length &&
        !selected().some(locked)
      ) {
        const step = view.snap || e.shiftKey ? 100 : 10;
        change((o) => ({
          ...o,
          x: o.x + step * ((k === "arrowright") - (k === "arrowleft")),
          y: o.y + step * ((k === "arrowdown") - (k === "arrowup")),
          detected: false,
        }));
      } else return false;
      e.preventDefault();
      return true;
    },
  };
  view.onPosition = () => {
    controls();
    root.style.pointerEvents = view.cad && !view.pan ? "auto" : "none";
  };
  return d;
}
