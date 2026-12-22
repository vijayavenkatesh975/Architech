import { dimensions, selectedEdges } from "./dimensions.js";
import { $, view, layers, factors, zoom, area, length } from "./canvas.js";
import {
  symbol,
  drafted,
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
  const solids = ["asset", "car", "suv", "bike", "scooter", "lift", "stairs"];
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
            "passage",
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
import {
  advance,
  magnet,
  bindWalls,
  metrics,
  polygon,
  isWall,
  portal,
} from "./geometry.js";
import { overlay, linked, freeCopy } from "./planning.js";
export function createDraft(a) {
  library(a.assets);
  const root = $("draft"),
    world = $("world"),
    content = $("objects"),
    ui = $("handles"),
    g = layers[1];
  let stroke = null,
    vertices = [],
    clipboard = [],
    hover = null;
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
    if (message) $("toast").hidden = true;
    $("gestureTip").hidden = !message;
    $("gestureTip").textContent = message;
  }
  const selected = () => current().drawing.filter((o) => ids.includes(o.id));
  const locked = (o) =>
    o.fixed ||
    linked(current(), o) ||
    (current().locked && ["Structure", "Spaces"].includes(layerOf(o)));
  function controls(p = current()) {
    const s = g.scaleX();
    world.setAttribute("transform", `translate(${g.x()} ${g.y()}) scale(${s})`);
    ui.innerHTML = view.cad
      ? p.drawing
          .filter((o) => ids.includes(o.id) && !p.hidden.includes(layerOf(o)))
          .map((o) => handles({ ...o, fixed: locked(o) }, s, ids.length > 1) +
            (view.dimensions && !(p.underlay&&!p.calibrated) && ids.length === 1 ? selectedEdges(o,p.unit) : ""))
          .join("") + lines
      : "";
  }
  let lastMarkup=[];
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
    const blueprint = !view.interior && (!view.cad || view.blueprint);
    $("paper").style.display = p.free && view.cad ? "" : "none";
    $("paper").setAttribute("stroke", blueprint ? "none" : "#978acf");
    $("paper").setAttribute("fill", blueprint && !view.dark ? "white" : "none");
    $("sheet").setAttribute("opacity",p.opacity ?? 1);
    $("north").hidden=!view.display.compass;
    $("site").innerHTML = overlay(p,view.display);
    const objects = visibleObjects(p);
    $("dimensions").innerHTML = view.dimensions
      ? dimensions(p, p.free ? objects : [...explode(p), ...objects], {...view.display, openings:blueprint && view.display.openings}, view.dark)
      : "";
    const rendered = drafted(objects)
      .filter((o) => (o.kind !== "dimension" || view.dimensions) && (view.display.furniture || !["asset","car","bike","suv","scooter"].includes(o.kind)))
      .map((o) =>
        symbol(
          { ...o, ...view.display, hideName: !view.display.names, hideSize: !view.dimensions || !!(p.underlay && !p.calibrated) },
          p.unit,
          view.dark && !image,
          {},
          view.interior || !view.blueprint,
          !!image,
        ),
      );
    // Keep stationary symbols mounted during pointer drags.
    if (gesture && rendered.length===content.children.length && lastMarkup.length===rendered.length){
      for(let i=0;i<rendered.length;i++){
        if(lastMarkup[i]!==rendered[i])content.children[i].outerHTML=rendered[i];
      }
    } else content.innerHTML=rendered.join("");
    lastMarkup=rendered;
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
    const prior = current();
    try {
      if (prior.config.w === next.config.w && prior.config.h === next.config.h)
        next = { ...next, drawing: bindWalls(prior, next) };
      const invalid = next.drawing.find(
        (o) =>
          ids.includes(o.id) &&
          ["room", "wall", "partition"].includes(o.kind) &&
          !o.detected &&
          (o.x - bounds(o).x < -next.config.wall ||
            o.y - bounds(o).y < -next.config.wall ||
            o.x + bounds(o).x > next.config.w + next.config.wall ||
            o.y + bounds(o).y > next.config.h + next.config.wall),
      );
      if (
        invalid &&
        !confirm("This extends outside the footprint. Keep this change?")
      )
        throw Error("Change cancelled.");
    } catch (error) {
      scene();
      panel();
      a.toast(error.message, true);
      return;
    }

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
    try {
      const objects = p.drawing.map(o => ids.includes(o.id) ? fn(o) : o);
      update({ ...p, drawing: advance(p, objects) });
    } catch (err) {
      panel();
      a.toast(err.message, true);
    }
  }
  function field(key, v, more) {
    if (
      !selected().length ||
      (locked(selected()[0]) &&
        !["color","material","fixed"].includes(key) &&
        !(key === "label" && !selected()[0].fixed))
    )
      return;
    change((o) => {
      const result = { ...o, [key]: v, ...more, detected: false };
      if (o.points?.length)
        result.points = o.points.map(([x, y]) => [
          Math.round((x * result.w) / o.w),
          Math.round((y * result.h) / o.h),
        ]);
      return result;
    });
  }
  function command(cmd) {
    const p = current(),
      objs = selected();
    if (!objs.length) return;
    if (objs.some((o) => linked(p, o))) {
      if (cmd === "delete" && objs.length === 1)
        return a.split(objs[0].parent || objs[0].id);
      return a.toast("Use Edit split / merge for linked rooms.");
    }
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
    if (cmd === "flipX" || cmd === "flipY")
      return change((o) => ({ ...o, [cmd]: !o[cmd] }));
    if (cmd === "delete") {
      const drawing = p.drawing.filter((o) => !ids.includes(o.id));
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
    stroke = null;
    vertices = [];
    hover = null;
    if (view.pan) $("select").click();
    first = null;
    d.tool = key;
    lines = "";
    choose(null);
    scene();
    if (key === "polygon") tip("Click each corner · Enter to finish");
    else if (key)
      tip(
        ["measure", "scale", "autoScale"].includes(key)
          ? "Click both ends of a known distance"
          : ["room", "wall", "partition"].includes(key)
            ? "Drag to size · Enter for exact dimensions · Esc cancels"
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
      `<form id="scaleForm" class="fields"><label>Known distance (${u})<input type="number" id="real" required min=".001" step="any" value="${+(distance / factors[u]).toFixed(3)}"></label><p class="hint">Reference geometry and object positions follow the new scale. Furniture and vehicle sizes stay fixed. Review clearances afterwards.</p><button class="primary">Apply scale</button></form>`,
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
      const physical = o => ["asset","car","bike","suv","scooter"].includes(o.kind);
      const drawing = p.drawing.map((o) =>
        clean({
          ...o,
          points: o.points?.map(([x, y]) => [
            Math.round(x * f),
            Math.round(y * f),
          ]),
          x: o.x * f,
          y: o.y * f,
          originalPoints: o.originalPoints?.map(([x,y])=>[Math.round(x*f),Math.round(y*f)]),
          w: physical(o) ? o.w : o.w*f,
          h: physical(o) ? o.h : o.h*f,
        }),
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
        "Convert all floors to independent shapes? Template wall checks and template commands will be unavailable. Undo restores them.",
      )
    )
      return;
    update(freeCopy(p));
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
    const result = clean(copy);
    if (o.points?.length)
      result.points = o.points.map(([x, y]) => [
        Math.round((x * result.w) / o.w),
        Math.round((y * result.h) / o.h),
      ]);
    return result;
  }
  root.oncontextmenu = (e) => {
    const id = e.target.closest("[data-object]")?.dataset.object;
    if (!id) return;
    e.preventDefault();
    choose(id);
    a.modal(
      "Object actions",
      ["copy", "rotate", "flipX", "delete"]
        .map(
          (key, i) =>
            '<button class="menu" id="context-' +
            key +
            '">' +
            ["Duplicate", "Rotate 90°", "Flip", "Delete"][i] +
            "</button>",
        )
        .join(""),
    );
    for (const key of ["copy", "rotate", "flipX", "delete"])
      $("context-" + key).onclick = () => {
        document.querySelector("dialog").close();
        command(key);
      };
  };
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
    if (k === "polygon") {
      const end = anchor(q);
      if (
        vertices.length >= 3 &&
        Math.hypot(end.x - vertices[0].x, end.y - vertices[0].y) <
          12 / g.scaleX()
      )
        finishPolygon();
      else {
        vertices.push(end);
        tip("Click corners · Enter or click first point to finish");
      }
      return;
    }
    if (["room", "wall", "partition"].includes(k)) {
      stroke = { start: anchor(q), obj: place(k, q, a) };
      root.setPointerCapture(e.pointerId);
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
    const chosen = selected();
    if (
      chosen.length === 1 &&
      chosen[0].kind === "partition" &&
      chosen[0].parent &&
      !p.locked
    ) {
      const wall = chosen[0],
        family = p.drawing.filter(
          (o) => o.parent === wall.parent || o.id === wall.parent,
        );
      if (!family.some((o) => o.fixed)) {
        const child = family.find((o) => o.kind === "room" && o.parent);
        if (child) {
          root.setPointerCapture(e.pointerId);
          gesture = { p, start: q, child, wall };
          return;
        }
      }
    }
    if (!id || chosen.some(locked)) return;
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

  function anchor(q) {
    return magnet(current(), { x: snap(q.x), y: snap(q.y) }, 10 / g.scaleX());
  }
  function finishPolygon() {
    try {
      const o = {
        ...place("room", vertices[0] || { x: 0, y: 0 }, a),
        ...polygon(vertices),
      };
      vertices = [];
      insert(o);
    } catch (err) {
      a.toast(err.message, true);
    }
  }
  function cursor(q, o) {
    const s = g.scaleX(),
      u = current().unit;
    const txt = metrics(current(), o);
    lines += `<path d="M${q.x - 15 / s} ${q.y}h${30 / s} M${q.x} ${q.y - 15 / s}v${30 / s}" stroke="#9256ef" stroke-width="${1 / s}"/><text x="${q.x + 12 / s}" y="${q.y - 16 / s}" fill="#6643de" stroke="white" stroke-width="${3 / s}" paint-order="stroke" font-size="${13 / s}">${length(o.w, u)} × ${length(o.h, u)} · ${Math.round(o.rotation)}°</text>`;
    tip(txt);
    $("coords").textContent = "X " + length(q.x, u) + " · Y " + length(q.y, u);
  }
  root.onpointermove = (e) => {
    const q = point(e);
    if (d.tool && !first) {
      const v = anchor(q);
      hover = v;
      if (d.tool === "polygon") {
        lines = `<polyline points="${[...vertices, v].map((p) => p.x + "," + p.y).join(" ")}" fill="none" stroke="#8153ef" stroke-width="${2 / g.scaleX()}"/>`;
        const last = vertices.at(-1);
        if (last)
          tip(
            length(Math.hypot(v.x - last.x, v.y - last.y), current().unit) +
              " · " + Math.round(Math.atan2(v.y-last.y, v.x-last.x)*180/Math.PI) + "°" +
              (vertices.length >= 2 ? " · " + area({points: [...vertices,v].map(pt => [pt.x,pt.y])}, current().unit) : "") +
              " · Enter to close",
          );
        controls();
        return;
      }
      if (!["measure", "scale", "autoScale"].includes(d.tool)) {
        let obj = stroke?.obj || place(d.tool, v, a);
        if (stroke) {
          const start = stroke.start,
            dx = v.x - start.x,
            dy = v.y - start.y;
          if (Math.hypot(dx, dy) * g.scaleX() > 3) {
            obj = clean({
              ...obj,
              x: (start.x + v.x) / 2,
              y: (start.y + v.y) / 2,
              ...(isWall(obj)
                ? {
                    w: Math.hypot(dx, dy),
                    rotation: (Math.atan2(dy, dx) * 180) / Math.PI,
                  }
                : { w: Math.abs(dx), h: Math.abs(dy) }),
            });
            stroke.preview = obj;
          }
        }
        lines = `<g opacity=".55" pointer-events="none">${symbol(obj, current().unit, view.dark)}</g>`;
        cursor(v, obj);
        controls();
        return;
      }
    }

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
    if (gesture.child) {
      const { child, wall } = gesture;
      const horizontal = wall.rotation === 0;
      const east = ["NE", "SE", "right"].includes(child.corner),
        south = ["SW", "SE"].includes(child.corner);
      const w = horizontal
        ? child.w
        : snap(child.w + (q.x - start.x) * (east ? -1 : 1));
      const h = horizontal
        ? snap(child.h + (q.y - start.y) * (south ? -1 : 1))
        : child.h;
      if (Math.min(w, h) < 1050) {
        gesture.req = null;
        tip("Leave at least 1.05 m for the doorway.");
        return;
      }
      gesture.req = {
        room: child.parent,
        role: child.role,
        corner: child.corner,
        w,
        h,
      };
      const preview = {
        ...child,
        w,
        h,
        x: child.x + ((east ? -1 : 1) * (w - child.w)) / 2,
        y: child.y + ((south ? -1 : 1) * (h - child.h)) / 2,
      };
      lines = `<rect x="${preview.x - w / 2}" y="${preview.y - h / 2}" width="${w}" height="${h}" fill="#8566de" fill-opacity=".25" stroke="#7041c9" stroke-width="35"/>`;
      cursor(q, preview);
      controls();
      return;
    }
    gesture.delta = null;
    let drawing = p.drawing.map((o) =>
      ids.includes(o.id) ? transformed(o, q) : o,
    );
    try {
      drawing = advance(p, drawing);
      drawing = bindWalls(p, { ...p, drawing });
    } catch (err) {
      gesture.next = null;
      scene();
      tip(err.message);
      return;
    }
    if (gesture.handle) lines = "";
    cursor(
      q,
      drawing.find((o) => ids.includes(o.id)),
    );
    const next = (gesture.next = { ...p, drawing }),
      moved = drawing.filter((o) => ids.includes(o.id));
    scene(next);
    if (moved.length === 1) sync(moved[0], next);
    tip([metrics(next, moved[0]), warning(next, moved)].filter(Boolean).join(" · "));
  };
  root.onpointerup = () => {
    if (stroke) {
      const obj = stroke.preview || stroke.obj;
      stroke = null;
      insert(obj);
      tip();
      return;
    }
    const old = gesture;
    gesture = null;
    lines = "";
    tip();
    if (old?.child) {
      controls();
      if (old.req && current() === old.p) a.divide(old.p, old.req);
      return;
    }
    if (old?.next && current() === old.p) update(old.next);
  };
  root.onpointercancel = () => {
    stroke = null;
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
    if (Object.hasOwn(defs, key) && !["measure", "polygon"].includes(key))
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
    reset(keepSelection = false) {
      stroke = null;
      vertices = [];
      hover = null;
      gesture = first = d.tool = null;
      if (!keepSelection) ids = [];
      lines = "";
      tip();
    },
    refresh() {
      const p = current();
      const visible = new Set(visibleObjects(p).map(o => o.id));
      ids = ids.filter(id => visible.has(id));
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
      if (k === "enter" && d.tool === "polygon") finishPolygon();
      else if (
        k === "enter" &&
        d.tool &&
        hover &&
        ["room", "wall", "partition"].includes(d.tool)
      ) {
        const values = (
          prompt("Width, depth, angle (" + current().unit + ", degrees)", "") ||
          ""
        )
          .split(",")
          .map(Number);
        const [w, h, rotation = 0] = values;
        if (w > 0 && h > 0 && Number.isFinite(rotation))
          insert(
            clean({
              ...place(d.tool, hover, a),
              w: w * factors[current().unit],
              h: h * factors[current().unit],
              rotation,
            }),
          );
      } else if (ctrl && k === "c")
        clipboard = selected().filter((o) => !linked(current(), o));
      else if (ctrl && k === "v" && clipboard.length) {
        const copies = clipboard.map((o) => ({
          ...o,
          id: crypto.randomUUID(),
          x: o.x + 400,
          y: o.y + 400,
          fixed: false,
        }));
        ids = copies.map((o) => o.id);
        update({ ...current(), drawing: [...current().drawing, ...copies] });
      } else if (ctrl && k === "a") {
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
