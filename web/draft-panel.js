import { $, view, factors, length, area } from "./canvas.js";
import {
  icon,
  icons,
  button,
  option,
  check,
  row,
  number,
  units,
  esc,
} from "./panel.js";
import { layersList } from "./symbols.js";

const tools = {
  "Walls & spaces": {
    room: ["Room", 4000, 3500, "square-dashed"],
    polygon: ["Polygon", 0, 0, "pentagon"],
    wall: ["Wall", 3000, 150, "minus"],
    partition: ["Partition", 2300, 95, "columns-2"],
    balcony: ["Balcony", 2600, 1200, "fence"],
    stairs: ["Stairs", 1400, 3200, "list-ordered"],
    lift: ["Lift", 1700, 1700, "square-arrow-up"],
  },
  "Doors & windows": {
    entry: ["Entrance", 1100, 150, "log-in"],
    door: ["Door", 900, 150, "door-open"],
    window: ["Window", 1500, 150, "panels-top-left"],
    passage: ["Passage", 1050, 150, "between-horizontal-start"],
  },
  "Site & parking": {
    parking: ["Parking", 8200, 11400, "square-parking"],
    driveway: ["Driveway", 3500, 5300, "route"],
    path: ["Entry / exit", 1200, 3200, "move-up"],
    suv: ["SUV", 2000, 4900, "car"],
    car: ["Car", 1850, 4600, "car"],
    bike: ["Bike", 800, 2100, "bike"],
    scooter: ["Scooter", 750, 1850, "bike"],
  },
  "Measure & label": {
    dimension: ["Dimension", 2800, 240, "ruler"],
    measure: ["Measure", 0, 0, "move-horizontal"],
    label: ["Text label", 2200, 350, "type"],
  },
};
export const defs = Object.assign({}, ...Object.values(tools));
import { bearings } from "./architecture.js";
import { facing, linked } from "./planning.js";
const roles = {
  dressing: "Dressing room",
  storage: "Storage",
  living: "Living room",
  bed: "Bedroom",
  master: "Master bedroom",
  bed3: "Single bedroom",
  bath: "Bathroom",
  attached: "En suite",
  dining: "Dining",
  kitchen: "Kitchen",
  utility: "Utility",
  balcony: "Balcony",
  pooja: "Pooja",
  hall: "Hall",
  other: "Other",
};
const expanded = new Set(["Walls & spaces", "Doors & windows"]);
export function library(assets) {
  for (const [key, item] of Object.entries(assets)) {
    const group = ["Kitchen", "Bathroom"].includes(item.category)
      ? item.category + " fixtures"
      : "Furniture · " + item.category;
    const data = [item.name, item.w, item.h, "armchair"];
    (tools[group] ??= {})[key] = defs[key] = data;
  }
}
function categories() {
  return Object.entries(tools)
    .map(
      ([title, entries]) =>
        `<details class="palette" ${expanded.has(title) ? "open" : ""}><summary>${title}${icon("chevron-down")}</summary><div>${Object.entries(
          entries,
        )
          .map(
            ([key, [name, , , glyph]]) =>
              `<button draggable="${key !== "measure"}" data-tool="${key}" title="Place ${esc(name)}">${title.startsWith("Furniture") || title.endsWith("fixtures") ? `<img src="/assets/${key}.svg" alt=""/>` : icon(glyph)}${esc(name)}</button>`,
          )
          .join("")}</div></details>`,
    )
    .join("");
}
export function sync(o, p) {
  if (!$("obj-w")) return;
  for (const k of ["w", "h", "x", "y", "rotation"]) {
    const input = $("obj-" + k);
    if (input !== document.activeElement)
      input.value = +(o[k] / (k === "rotation" ? 1 : factors[p.unit])).toFixed(
        3,
      );
  }
  $("sizeRead").textContent =
    length(o.w, p.unit) +
    " × " +
    length(o.h, p.unit) +
    (o.kind === "room" ? " · " + area(o, p.unit) : "");
}
export function draftPanel(p, a, d) {
  $("selectionPanel").replaceChildren();
  const t = $("inputs"),
    scroll = t.scrollTop,
    u = p.unit,
    selected = d.selected(),
    o = selected.length === 1 ? selected[0] : null;
  $("leftTitle").innerHTML =
    icon("pencil-ruler") + (view.interior ? "Interior tools" : view.blueprint ? "Blueprint tools" : "Drawing tools");
  const locked = selected.some((e) => d.locked(e));
  let html = "";
  if (selected.length) {
    html = `<section class="properties fields"><div class="prophead"><strong>Properties · ${o ? esc(o.kind) : selected.length + " selected"}</strong>${button("release", "x", "", "", "Deselect")}</div>`;
    if (o) {
      html += `<div class="hint" id="sizeRead"></div>${check("fixed", "Lock object", o.fixed)}<label>Label<input id="obj-label" maxlength="80" ${o.fixed ? "disabled" : ""} value="${esc(o.label)}"/></label><fieldset class="fields" ${locked ? "disabled" : ""}>`;
      if (["stairs", "window", "door", "entry"].includes(o.kind)) {
        const types =
          o.kind === "stairs"
            ? { straight: "Straight", L: "L-shaped", U: "U-shaped" }
            : o.kind === "window"
              ? { plain: "Fixed", sliding: "Sliding", double: "Double" }
              : { plain: "Single", sliding: "Sliding", double: "Double" };
        html += option(
          "obj-variant",
          "Style",
          o.variant || Object.keys(types)[0],
          types,
        );
      }
      if (o.kind === "room")
        html += option("obj-role", "Room type", o.role, roles);
      if (
        ["entry", "door", "window", "passage", "partition", "wall"].includes(
          o.kind,
        )
      )
        html += option("obj-kind", "Element type", o.kind, {
          wall: "Wall",
          partition: "Partition",
          entry: "Entrance",
          door: "Door",
          window: "Window",
          passage: "Passage",
        });
      html +=
        row(
          number("obj-w", "Width", o.w, u),
          number("obj-h", "Depth", o.h, u),
        ) +
        row(
          number("obj-x", "Centre X", o.x, u),
          number("obj-y", "Centre Y", o.y, u),
        ) +
        row(
          number("obj-rotation", "Rotation", o.rotation, "°"),
          ["room","wall","partition"].includes(o.kind) ? "" : '<label>Colour<input id="obj-color" type="color" value="' +
            (o.color || "#557eb7") +
            '"></label>',
        ) +
        "</fieldset>";
      if (o.kind === "room")
        html += button("fillRoom", "armchair", "Furnish room", "outlineBtn");
      if (o.kind === "parking")
        html +=
          option("vehicle", "Parking layout", "car", {
            car: "Cars · 4.6 m",
            suv: "SUV · 4.9 m",
            bike: "Bikes · 2.1 m",
            scooter: "Scooters · 1.85 m",
          }) +
          button("fillLot", "square-parking", "Arrange parking", "outlineBtn");
    }
    if(o && !o.fixed && ["room","wall","partition"].includes(o.kind)){
      if(o.kind==="room")html+=option("finishSurface","Flooring",o.material||"",{"":"Plain",tile:"Tiles",marble:"Marble",granite:"Granite",oak:"Oak",walnut:"Walnut"});
      html+=`<label>Surface colour<input type="color" id="surfacePaint" value="${o.color||"#e1e5e9"}"></label>` + button("clearPaint","eraser","Remove finish","outlineBtn");
    }
    if (o) {
      html +=
        '<div class="hint">Facing · ' + facing(p, o) + " (local top)</div>";
      if (o.kind === "asset" && !locked)
        html += option("faceAsset", "Face towards", facing(p, o), Object.fromEntries(bearings.map(b => [b,b])));
      if (["room", "asset", "parking", "stairs"].includes(o.kind))
        html += option("zoneGoal", "Preferred location", p.config.preferences[o.id] || "", {"": "No preference", Centre:"Centre", ...Object.fromEntries(bearings.map(b => [b,b]))});
      if (o.kind === "room" || o.parent)
        html += button(
          "splitRoom",
          "split",
          linked(p, o) ? "Edit split / merge" : "Add attached room / split",
          "outlineBtn",
        );
    }
    html +=
      button("flipCad", "flip-horizontal", "Flip horizontal", "outlineBtn") +
      button("flipYcad", "flip-vertical", "Reverse facing", "outlineBtn");
    html += `<div class="cad-buttons">${button("cad-copy", "copy", "", "outlineBtn", "Duplicate (Ctrl+D)")}${button("cad-rotate", "rotate-cw", "", "outlineBtn", "Rotate (R)")}${selected.length === 2 ? button("cad-swap", "arrow-left-right", "", "outlineBtn", "Swap positions") : ""}${button("cad-delete", "trash-2", "", "outlineBtn", "Delete")}</div><p class="hint">Shift-click to select more. Select two to swap positions.</p></section>`;
  }
  html += `<div class="draft-options fields">${button("uploadPlan", "file-up", "Import plan", "outlineBtn")}`;
  if (!p.free)
    html +=
      button("detach", "ungroup", "Edit generated shapes", "outlineBtn") +
      '<p class="hint">Add overlays here or convert the connected plan to move each part independently.</p>';
  if (p.underlay)
    html += check("refLock","Lock reference scale",!!p.referenceLocked)+`<label>Reference opacity<input type="range" min="0" max="1" step=".05" id="refOpacity" value="${p.opacity??1}"></label><div class="hint">${p.calibrated ? "Scale set" : "Scale estimated"} · ${length(p.config.w, u)} wide. Check suggested rooms and openings.</div>${button("calibrate", "ruler", "Calibrate scale", "outlineBtn")}`;
  else if (p.free)
    html += button("sheetSize", "scaling", "Drawing size", "outlineBtn");
  html += `<details id="layersPanel"><summary>${icon("layers")}Layers &amp; units${icon("chevron-down")}</summary><div class="fields">${option("draft-unit", "Measurements", u, units)}${layersList
    .filter((k) => k !== "Original" || p.underlay)
    .map((k) => check("layer-" + k, k, !p.hidden.includes(k)))
    .join(
      "",
    )}${check("multi", "Select multiple", d.multi)}${check("align", "Align to nearby edges", view.wallSnap)}${p.drawing.length ? option("objectList", "Select an object", "", { "": "Find by name", ...Object.fromEntries(p.drawing.map((el, i) => [el.id, i + 1 + " · " + (el.label || el.kind)])) }) : ""}</div></details><p class="hint">Drag a tool onto the plan or choose one and click to place. Press Esc to cancel.</p></div>`;
  t.innerHTML =
    html +
    '<div class="fields draft-options">' +
    button("checkDrawing", "list-checks", "Review drawing", "outlineBtn") +
    '<label>Search tools<input type="search" id="findTool" placeholder="Try bed or door"></label></div>' +
    categories();
  if (view.interior) {
    const first = t.querySelector(".palette");
    let opened = false;
    for (const group of t.querySelectorAll(".palette")) {
      if (!group.querySelector("img")) continue;
      t.insertBefore(group, first);
      if (!opened) group.open = true;
      opened = true;
    }
  }
  if ($("refLock")) {
    $("refLock").onchange=e=>d.update({...p,referenceLocked:e.target.checked});
    $("refOpacity").oninput=e=>$("sheet").setAttribute("opacity",e.target.value);
    $("refOpacity").onchange=e=>d.update({...p,opacity:Number(e.target.value)});
    $("calibrate").disabled=!!p.referenceLocked;
  }
  if($("surfacePaint")){
    $("surfacePaint").onchange=e=>d.field("color",e.target.value);
    $("clearPaint").onclick=()=>d.field("color",null,{material:null});
    if($("finishSurface"))$("finishSurface").onchange=e=>d.field("material",e.target.value||null);
  }
  $("checkDrawing").onclick = a.review;
  $("findTool").oninput = (e) => {
    const q = e.target.value.toLowerCase();
    for (const folder of t.querySelectorAll(".palette")) {
      let matches = 0;
      for (const el of folder.querySelectorAll("[data-tool]")) {
        el.hidden = !el.textContent.toLowerCase().includes(q);
        if (!el.hidden) matches++;
      }
      folder.hidden = !matches;
      folder.open = q
        ? !!matches
        : expanded.has(folder.querySelector("summary").textContent);
    }
  };
  t.scrollTop = scroll;
  $("bottom").innerHTML = button(
    "arrange",
    "sparkles",
    "Auto interiors",
    "primary",
  );
  $("arrange").onclick = () => a.arrange("");
  $("uploadPlan").onclick = a.upload;
  if ($("calibrate")) $("calibrate").onclick = d.calibrate;
  if ($("sheetSize")) $("sheetSize").onclick = d.sheetSize;
  if ($("detach")) $("detach").onclick = d.detach;
  for (const el of t.querySelectorAll(".palette")) {
    const k = el.querySelector("summary").textContent;
    el.ontoggle = () => {
      if (!el.isConnected || $("findTool")?.value) return;
      if (el.open) expanded.add(k);
      else expanded.delete(k);
    };
  }
  $("layersPanel").open = d.layersOpen;
  $("layersPanel").ontoggle = (e) => {
    if (e.target.isConnected) d.layersOpen = e.target.open;
  };
  $("multi").onchange = (e) => (d.multi = e.target.checked);
  $("align").onchange = (e) => (view.wallSnap = e.target.checked);
  $("draft-unit").onchange = (e) => d.update({ ...p, unit: e.target.value });
  if ($("objectList"))
    $("objectList").onchange = (e) => d.choose(e.target.value);
  for (const k of layersList)
    if ($("layer-" + k))
      $("layer-" + k).onchange = (e) =>
        d.update({
          ...p,
          hidden: e.target.checked
            ? p.hidden.filter((l) => l !== k)
            : [...p.hidden, k],
        });
  for (const el of t.querySelectorAll("[data-tool]")) {
    el.classList.toggle("active", d.tool === el.dataset.tool);
    el.ondragstart = (e) =>
      e.dataTransfer.setData("application/drawing", el.dataset.tool);
    el.onclick = () => d.arm(el.dataset.tool);
  }
  if (selected.length) {
    $("flipCad").onclick = () => d.command("flipX");
    $("flipYcad").onclick = () => d.command("flipY");
    $("release").onclick = () => d.choose(null);
    for (const el of t.querySelectorAll(".cad-buttons button")) {
      el.disabled = locked && el.id !== "cad-copy";
      el.onclick = () => d.command(el.id.slice(4));
    }
  }
  if (o) {
    if ($("faceAsset")) $("faceAsset").onchange = e => {
      const delta = bearings.indexOf(e.target.value) - bearings.indexOf(facing(p,o));
      d.field("rotation", (Math.round(o.rotation / 45) * 45 + delta * 45 + 360) % 360);
    };
    if ($("zoneGoal")) $("zoneGoal").onchange = e => {
      const goals = {...p.config.preferences};
      if (e.target.value) goals[o.id] = e.target.value;
      else delete goals[o.id];
      a.preferences(goals);
    };
    if ($("splitRoom"))
      $("splitRoom").onclick = () => a.split(o.parent || o.id);
    sync(o, p);
    if (o.kind === "partition" && o.parent)
      $("sizeRead").textContent += " · Drag this divider to resize both rooms.";
    $("fixed").onchange = (e) => d.field("fixed", e.target.checked);
    for (const el of t.querySelectorAll('[id^="obj-"]')) {
      const key = el.id.slice(4);
      el.onchange = () => {
        if (el.type === "number" && !el.value) return sync(o, p);
        const v =
          el.type === "number"
            ? key === "rotation"
              ? ((+el.value % 360) + 360) % 360
              : Math.round(+el.value * factors[u])
            : el.value;
        d.field(key, v, key === "role" ? { label: roles[v] } : {});
      };
    }
    if ($("fillRoom")) $("fillRoom").onclick = () => a.arrange(o.id);
    if ($("fillLot"))
      $("fillLot").onclick = () => a.park(o.id, $("vehicle").value);
  }
  const properties = t.querySelector(".properties");
  if (
    properties &&
    innerWidth > 1160 &&
    !document.body.classList.contains("noRight")
  )
    $("selectionPanel").append(properties);
  icons();
}
