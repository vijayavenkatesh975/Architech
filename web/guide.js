import { $, area, length, view } from "./canvas.js";
import { esc } from "./panel.js";
import { bearings } from "./architecture.js";
import { explode, vector } from "./symbols.js";
import { site, siteSummary } from "./planning.js";

const sample =
  "I have a 40 × 50 feet plot. I want an independent 2BHK house with attached bathrooms, living room, dining area, kitchen, pooja room, one common bathroom, car parking, bike parking and a staircase leading to an open terrace. Ground floor only, facing east, optional Vastu.";
const topics = [
  [
    "Start with a house description",
    "Open AI Generator. Give plot width and depth, bedrooms, floors including ground, parking and facing. Review the assumptions before generating. The example includes terrace access without another storey. Local parsing is available without an API key.",
  ],
  [
    "Draw a room",
    "Choose Draw and search for Room. Drag across the drawing, then select a corner to resize. Enter exact measurements in Properties. Choose Polygon for an irregular room and press Enter to close it. The ruler toggles measurements. Zoom with the wheel or choose Pan to move the sheet.",
  ],
  [
    "Read a blueprint",
    "Blueprint shows building dimensions and wall faces. Width × depth is a span. A Max label shows the envelope of an irregular room. Select a subdivided room to see its individual edges. Wall thickness is the distance between wall faces. A 1:100 drawing represents one metre with one centimetre.",
  ],
  [
    "Add a bathroom",
    "Select a bedroom → Add attached room / split. Try 5 × 7 feet. Pick a corner away from openings and furniture. Drag its partition to resize. Edit split / merge restores the original outline. Conversion keeps the drawing editable but ends connected template editing. Save a JSON copy first.",
  ],
  [
    "Doors, windows and stairs",
    "Draw a wall first. Place a door or window near its centreline and adjust width and swing in Properties. Keep the arc clear. Add stairs for terrace access. Review drawing flags possible conflicts.",
  ],
  [
    "Import and trace",
    "Import a PNG, JPEG, PDF, SVG or ASCII DXF. Pick the PDF page when prompted. Calibrate scale by clicking both ends of a known distance and entering its length. Review automatic detections. Trace missing rooms with Polygon. Reference opacity helps you see the original. Convert DWG to DXF first.",
  ],
  [
    "Furniture, paint and flooring",
    "In Interior, search for a sofa, then click or drag it onto your plan. Select it to resize, rotate, flip or duplicate. On a traced room choose Flooring or Surface colour. Use Remove finish to clear it. On a generated plan use the room finish selector. Auto interiors needs calibrated rooms with correct room types.",
  ],
  [
    "Orientation and Vastu",
    "The compass sets the building front. Open the zone overlay to compare preferred locations. Select a fixture to change its facing. These optional traditional preferences are advisory.",
  ],
  [
    "Save, review and print",
    "Save stores the project in this browser on this site. Reopen with Resume. Clearing site data can erase it. Export JSON to keep a portable copy. Final Preview lists areas and warnings. Print at 100% with matching paper size, or choose Save as PDF. Finalizing records your review and you can keep editing.",
  ],
  [
    "Words used on the plan",
    "Plot = the land. Setbacks = spaces reserved around the building. Footprint = area covered on the ground. Built-up area includes walls. Carpet area refers to usable indoor area. The schedule gives model areas, not a certified carpet-area calculation. A floor plan looks down from above. An elevation looks at a building from the side.",
  ],
  [
    "Shortcuts and troubleshooting",
    "Ctrl+Z undoes. Ctrl+Y redoes. In Draw use Shift-click for multiple objects, Ctrl+C / Ctrl+V to copy, R to rotate and Esc to cancel. If a tool is missing, switch to Advanced or clear search. If a split fails, check locks, clearance and openings. If the layout is too small, increase the footprint or remove optional rooms.",
  ],
];
const button = (id, label) =>
  `<button type="button" id="${id}">${label}</button>`;
const check = (key, name, on) =>
  `<label><input type="checkbox" id="b-${key}" ${on ? "checked" : ""}>${name}</label>`;
const numeric = (key, name, value) =>
  `<label>${name}<input type="number" id="b-${key}" step="any" min="0" required value="${value}"></label>`;

export function vehicles(p, b) {
  if (!b.car && !b.bike) return;
  const lot = [...p.plan.rooms, ...p.drawing].find((o) => o.kind === "parking");
  if (!lot || lot.w < 3400 || lot.h < 5300)
    throw Error(
      "Increase parking to at least 3.4 × 5.3 m or remove a vehicle.",
    );
  const x = lot.x - (p.free ? lot.w / 2 : 0),
    y = lot.y - (p.free ? lot.h / 2 : 0);
  for (const [kind, w, h, offset] of [
    ["car", 1850, 4600, 1240],
    ["bike", 800, 2100, 2780],
  ]) {
    if (!b[kind]) continue;
    p.drawing.push({
      id: crypto.randomUUID(),
      kind,
      label: kind,
      w,
      h,
      x: Math.round(x + offset),
      y: Math.round(y + lot.h / 2),
      rotation: 0,
    });
  }
}

export function surfaceCommand(text, p, a) {
  const s = text.toLowerCase();
  const material = ["marble", "granite", "oak", "tile", "walnut"].find((k) =>
    s.includes(k),
  );
  const color = Object.entries({
    cream: "#fff1cf",
    blue: "#b9dcf6",
    green: "#c8e6cd",
    white: "#ffffff",
    grey: "#d6d8df",
  }).find(([k]) => s.includes(k))?.[1];
  if ((!material && !color) || !/paint|floor|apply|colour|color/.test(s))
    return false;
  if (!p.free && material) return false;
  const list = p.free
    ? p.drawing.filter((o) => o.kind === "room")
    : p.plan.rooms;
  const matches = list.filter(
    (r) =>
      s.includes((r.label || r.name || "??").toLowerCase()) ||
      s.includes(r.role || r.kind),
  );
  if (matches.length !== 1) {
    a.toast(
      "Name one room exactly, for example Apply marble flooring to the kitchen.",
    );
    return true;
  }
  const room = matches[0];
  if (p.free) {
    if (room.fixed) {
      a.toast("Unlock this room first.");
      return true;
    }
    a.commit({
      ...p,
      drawing: p.drawing.map((o) =>
        o === room
          ? { ...o, material: material || null, color: color || null }
          : o,
      ),
    });
  } else if (material) a.finish(room.id, material);
  else a.commit({ ...p, roomPaint: { ...p.roomPaint, [room.id]: color } });
  return true;
}

export function bindGuide(ctx) {
  const { current, modal, api, run, generate, commit, save, exportMenu } = ctx;
  const dialog = document.querySelector("dialog");
  function show(title, body) {
    modal(title, '<section class="guide">' + body + "</section>");
    dialog.classList.add("wide");
    dialog.scrollTop = 0;
  }
  const level = document.createElement("button");
  level.id = "level";
  $("hideLeft").before(level);
  function refresh() {
    const easy = localStorage.getItem("architech-level") === "beginner";
    document.body.classList.toggle("beginner", easy);
    level.textContent = easy ? "Beginner" : "Advanced";
    level.title = "Switch between Beginner and Advanced controls";
  }
  level.onclick = () => {
    localStorage.setItem(
      "architech-level",
      document.body.classList.contains("beginner") ? "advanced" : "beginner",
    );
    refresh();
  };
  refresh();
  function tour(i) {
    const [title, copy] = topics[i];
    show(
      `${i + 1} / ${topics.length} · ${title}`,
      `<p>${copy}</p><div class="actions">${button("backStep", "Back")}${button("nextStep", i === topics.length - 1 ? "Finish" : "Next")}</div>`,
    );
    $("backStep").onclick = () => (i ? tour(i - 1) : manual());
    $("nextStep").onclick = () =>
      i === topics.length - 1 ? dialog.close() : tour(i + 1);
  }
  function manual() {
    show(
      "User Manual",
      `<h3>From a plot to a printable plan</h3><p>Start with a description, draw rooms yourself or import a drawing. Switch between Draw, Blueprint and Interior at any time.</p><div class="actions">${button("tour", "Guided tour")}${button("tryBrief", "Try a 2BHK")}${button("contextHelp", "Help for this view")}</div>
   ${topics.map(([title, copy], i) => `<details><summary>${title}</summary><p>${copy}</p>${i === 2 ? '<img src="/blueprint-house.png" alt="Two bedroom plan with dimension lines"><p>Top and left ticks mark boundary spans. The lower line shows the full footprint. Each bedroom has a 5 × 7 ft bath.</p>' : ""}</details>`).join("")}`,
    );
    $("tour").onclick = () => tour(0);
    $("contextHelp").onclick = () =>
      tour(view.interior ? 6 : view.cad && !view.blueprint ? 1 : 2);
    $("tryBrief").onclick = describe;
  }
  function describe() {
    show(
      "AI House Generator",
      `<p>Describe one independent home. Start with the land dimensions and number of bedrooms. Check every field before generating a new project.</p><textarea id="request" maxlength="4000">${esc(current().brief || sample)}</textarea>${check("offline", "Use local parser only", false)}<p class="hint">With Gemini enabled, the description is sent to Google. Leave out personal details.</p><div class="actions">${button("interpret", "Review requirements")}</div>`,
    );
    $("interpret").onclick = () => {
      const text = $("request").value;
      const offline = $("b-offline").checked;
      dialog.close();
      run(
        async () => reviewBrief(text, await api("brief", { text, offline })),
        "Reading your requirements…",
      );
    };
  }
  function reviewBrief(text, { brief: b, source }) {
    const flags = {
      attached: "Bath per bedroom",
      car: "One car",
      bike: "One bike",
      stairs: "Stairs / terrace",
      pooja: "Pooja",
      utility: "Utility",
      balcony: "Balcony",
      lift: "Lift",
    };
    show(
      "Check your requirements",
      `<p>${esc(source)} · ${esc(text)}</p><form id="buildBrief"><label>Project name<input id="houseName" required maxlength="80" value="My home"></label>
   <h3>Plot and building</h3><div class="columns">${numeric("width", "Width (ft)", b.width || "")}${numeric("depth", "Depth (ft)", b.depth || "")}${numeric("bedrooms", "Bedrooms (1–3)", b.bedrooms || "")}${numeric("floors", "Floors incl. ground", b.floors)}
   <label>Front and entrance<select id="face">${bearings.map((d) => `<option ${d === b.facing ? "selected" : ""}>${d}</option>`).join("")}</select></label></div>
   <h3>Setbacks in feet</h3><div class="columns">${["front", "rear", "left", "right"].map((k, i) => numeric(k, k, i === 0 ? Math.max(0, b.depth - 35) : i === 1 ? 3 : 1)).join("")}${numeric("wall", "Wall (mm)", 140)}</div>
   <h3>Included spaces</h3><div class="columns">${Object.entries(flags)
     .map(([k, n]) => check(k, n, b[k]))
     .join("")}</div>
   <p>Living, dining, kitchen and one common bathroom included. Attached baths are 5 × 7 ft on the ground floor. Parking assumes a straight approach. Stairs alone do not add another floor. Use the compass to adjust preferences later.</p>
   <details><summary>Optional Vastu preferences</summary><p>Compare four layout orientations. Leave blank for no preference.</p><div class="columns">${Object.entries(
     {
       master: "Main bedroom",
       kitchen: "Kitchen",
       living: "Living",
       dining: "Dining",
     },
   )
     .map(
       ([id, name]) =>
         `<label>${name}<select data-zone="${id}"><option value="">Any</option>${[...bearings, "Centre"].map((d) => `<option>${d}</option>`).join("")}</select></label>`,
     )
     .join("")}</div></details>
   <p id="calc"></p><div class="actions"><button class="primary" id="createHome">Generate new design</button>${button("revise", "Revise description")}</div></form>`,
    );
    const mm = (k) => Math.round(Number($("b-" + k).value) * 304.8);
    const read = () => {
      const margins = Object.fromEntries(
        ["front", "rear", "left", "right"].map((k) => [k, mm(k)]),
      );
      const plotW = mm("width"),
        plotH = mm("depth");
      const w = plotW - margins.left - margins.right,
        h = plotH - margins.front - margins.rear;
      return { plotW, plotH, w, h, margins };
    };
    const update = () => {
      $("calc").textContent = siteSummary(read(), "ft");
    };
    $("buildBrief").oninput = update;
    update();
    $("revise").onclick = () => {
      describe();
      $("request").value = text;
    };
    $("buildBrief").onsubmit = (e) => {
      e.preventDefault();
      const fields = Object.fromEntries(
        Object.keys(flags).map((k) => [k, $("b-" + k).checked]),
      );
      const { attached, car, bike, ...extras } = fields;
      const facing = $("face").value;
      const preferences = Object.fromEntries(
        [...$("buildBrief").querySelectorAll("[data-zone]")]
          .filter((el) => el.value)
          .map((el) => [el.dataset.zone, el.value]),
      );
      const config = {
        preferences,
        ...read(),
        ...extras,
        wall: Number($("b-wall").value),
        compact: true,
        parking: car || bike,
        bhk: Number($("b-bedrooms").value),
        floors: Number($("b-floors").value),
        facing,
        road: facing,
      };
      if (
        ![1, 2, 3].includes(config.bhk) ||
        ![1, 2, 3].includes(config.floors) ||
        Math.min(config.w, config.h) <= 0
      ) {
        $("calc").textContent =
          "Check bedrooms, floors and setbacks. The building must fit inside the plot.";
        return;
      }
      const name = $("houseName").value.trim();
      const assumptions = `${config.wall} mm walls. ${config.floors} floor(s). ${car ? "One car." : ""} ${bike ? "One bike." : ""} ${attached ? "Ground-floor en suites." : ""} Room spans follow wall centrelines. Check site access and local setbacks.`;
      dialog.close();
      generate(config, attached, { name, text, assumptions, car, bike });
    };
  }
  $("manual").onclick = manual;
  $("generator").onclick = describe;
  $("finalPreview").onclick = () => preview(ctx, show);
}

function preview(ctx, show) {
  const { current, api, run, commit, save, exportMenu } = ctx;
  const p = current(),
    c = p.config;
  if (!p.drawing.length && !p.plan.rooms.length && !p.underlay)
    return ctx.toast("Generate, draw or import a plan first.");
  const estimated = p.underlay && !p.calibrated;
  if (estimated)
    return ctx.toast(
      "Calibrate a known length before preparing a measured report.",
      true,
    );
  run(async () => {
    const objects = [...explode(p), ...p.drawing];
    const warnings = await api("review", p);
    const quantities = await api("schedule", p);
    const measure = (mm2) => area({ w: mm2, h: 1 }, p.unit);
    const rooms = objects.filter((o) => ["room", "parking"].includes(o.kind));
    const fmt = (n) => length(n, p.unit);
    const margin = site(c);
    const floor = p.floor ? "Level " + p.floor : "Ground floor";
    show(
      "Final Preview & Export",
      `<div class="columns"><label>Sheet<select id="paperSize"><option>A3</option><option>A4</option></select></label><label>Orientation<select id="orientPrint"><option>landscape</option><option>portrait</option></select></label><label>Scale<select id="printScale"><option value="0">Fit page</option><option value="50">1:50</option><option value="100">1:100</option></select></label>${check("mono", "Black and white", false)}${check("abbrev", "Short labels", false)}</div><p id="fitMessage"></p>
  <iframe title="Print preview" id="report"></iframe>
  <div class="actions">${button("approve", p.finalized ? "Reopen for edits" : "Finalize design")}${button("printPlan", "Print / Save PDF")}${button("files", "Export individual files")}${button("backEdit", "Return to editor")}</div>`,
    );
    const dialog = document.querySelector("dialog");
    $("files").onclick = exportMenu;
    $("backEdit").onclick = () => dialog.close();
    $("approve").onclick = async () => {
      commit({ ...p, finalized: !p.finalized });
      await save(true);
      preview(ctx, show);
    };
    $("printPlan").onclick = () => $("report").contentWindow.print();
    let version = 0;
    async function draw() {
      const token = ++version;
      const size = $("paperSize").value,
        orientation = $("orientPrint").value;
      let [w, h] = size === "A3" ? [420, 297] : [297, 210];
      if (orientation === "portrait") [w, h] = [h, w];
      const scale = Number($("printScale").value);
      const opts = {
        ...view.display,
        zones: p.zones,
        short: $("b-abbrev").checked,
      };
      const drawings = await Promise.all([
        vector(p, false, opts),
        vector(p, true, opts),
      ]);
      if (token !== version || !$("report")) return;
      const fits =
        !scale ||
        drawings.every(
          (d) => d.width / scale <= w - 24 && d.height / scale <= h - 48,
        );
      $("printPlan").disabled = !fits;
      $("fitMessage").textContent = fits
        ? "Print at 100% with matching paper and no browser headers. Vector linework, raster reference images."
        : "This scale exceeds the printable area. Select a larger sheet or Fit page.";
      const footer =
        "Conceptual architectural prototype · Verify dimensions and obtain professional review before construction.";
      const sheet = (title, content) =>
        `<article><h2>${esc(p.name)} · ${title}</h2>${content}<footer>${footer}</footer></article>`;
      const schedule = rooms
        .map(
          (r) =>
            `<tr><td>${esc(r.label)}</td><td>${r.points?.length ? "Envelope " : ""}${fmt(r.w)} × ${fmt(r.h)}</td><td>${area(r, p.unit)}</td><td>${measure(quantities.rooms[r.id].clear)}</td><td>${esc(r.material || "")} ${esc(r.color || "")}</td></tr>`,
        )
        .join("");
      const summary = sheet(
        floor,
        `<p>${esc(p.brief || "Custom plan")}</p><p>${esc(p.assumptions || "Confirm wall and site dimensions.")}</p><b>${p.finalized ? "Finalized" : "Draft"} · ${c.floors} floor(s) · Front ${c.facing}</b><p>${fmt(c.plotW)} × ${fmt(c.plotH)} · ${siteSummary(c, p.unit)}</p><p>Setbacks · ${["front", "rear", "left", "right"].map((k) => k + " " + fmt(margin[k])).join(" · ")}. Wall ${c.wall} mm.</p>
    <table><tr><th>Room</th><th>Span</th><th>Model area</th><th>Clear estimate</th><th>Finish</th></tr>${schedule}</table><p>Modeled coverage incl. walls and parking ${measure(quantities.covered)}. Clear estimates deduct overlapping wall and partition footprints. For imports the sheet can include margins. These values do not certify carpet or built-up areas.</p>
    <h3>Review notes</h3>${warnings.length ? warnings.map((s) => "<p>" + esc(s) + "</p>").join("") : "No warnings in the available checks."}`,
      );
      $("report").srcdoc =
        `<!doctype html><style>@page{size:${size} ${orientation};margin:10mm}body{font:11pt Arial;color:#18324b;margin:0}article{break-after:page;padding:1mm}article:last-child{break-after:auto}h2{font-size:15pt;margin:2mm 0}footer{margin-top:2mm;font-size:9pt}table{width:100%;border-collapse:collapse}td,th{border-bottom:1px solid #ddd;text-align:left;padding:4px}article>svg{display:block;margin:auto;width:100%;height:auto;max-height:65vh;${$("b-mono").checked ? "filter:grayscale(1)" : ""}}@media print{article>svg{max-height:none;width:${scale && fits ? drawings[0].width / scale : w - 24}mm;height:${scale && fits ? drawings[0].height / scale : h - 48}mm}}</style>${summary}${drawings.map((d, i) => sheet(floor + " · " + (i ? "Interior" : "Blueprint") + " · " + (scale && fits ? "1:" + scale : "Fit"), d.svg)).join("")}`;
    }
    for (const id of [
      "paperSize",
      "orientPrint",
      "printScale",
      "b-mono",
      "b-abbrev",
    ])
      $(id).onchange = draw;
    await draw();
  }, "Preparing the report…");
}

export async function suggest(text, p, draft, a, api, accept) {
  const selected = draft.selected()[0]?.id;
  const choice = await api("suggest", { project: p, text, selected });
  const op = choice.action;
  if (op === "answer")
    return a.modal("Design assistant", "<p>" + esc(choice.reply) + "</p>");
  const next = structuredClone(p);
  const room = next.drawing.find(
    (o) => o.id === choice.room && o.kind === "room",
  );
  const item = next.drawing.find(
    (o) => o.id === (choice.object_id || selected) && o.kind === "asset",
  );
  let url = "validate",
    data = next,
    summary = "";
  if (op === "orient" && choice.target === "facing" && choice.direction) {
    next.config.facing = choice.direction;
    summary = "Change facing to " + choice.direction;
  } else if (room && op === "preference" && choice.direction) {
    next.config.preferences[room.id] = choice.direction;
    summary = "Prefer " + choice.direction + " for " + room.label;
  } else if (room && !room.fixed && op === "floor" && choice.material) {
    room.material = choice.material;
    room.color = null;
    summary = "Apply " + choice.material + " to " + room.label;
  } else if (room && op === "add_bath") {
    data = { project: next, room: room.id, corner: "auto" };
    url = "divide";
    summary = "Split " + room.label + " for an attached bathroom";
  } else if (room && (op === "furnish" || (op === "add" && choice.asset))) {
    url =
      "arrange?room=" +
      encodeURIComponent(room.id) +
      (op === "add" ? "&asset=" + encodeURIComponent(choice.asset) : "");
    summary = "Place " + (choice.asset || "furniture") + " in " + room.label;
  } else if (
    item &&
    !item.fixed &&
    ["move_item", "resize_item", "rotate"].includes(op)
  ) {
    if (op === "move_item") {
      item.x += choice.dx;
      item.y += choice.dy;
    }
    if (op === "resize_item") {
      item.w = choice.width || item.w;
      item.h = choice.length || item.h;
    }
    if (op === "rotate")
      item.rotation = (item.rotation + choice.rotation + 360) % 360;
    summary = `${item.label} · ${item.w} × ${item.h} mm at ${item.x}, ${item.y} · ${item.rotation}°`;
  } else
    throw Error(
      "Select one unlocked item or name one room, then describe a supported change.",
    );
  const result = await api(url, data);
  const issues = await api("review", result.project);
  const prior = await api("review", p);
  const conflicts = issues.filter((s) => !prior.includes(s));
  if (conflicts.length) throw Error(conflicts.slice(0, 2).join("\n"));
  if (confirm(summary + "?\n" + result.notes.join("\n"))) accept(result);
}
