import { $, view, factors, length } from "./canvas.js";
export const esc = (v) =>
  String(v)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
export const icon = (n) => '<i data-lucide="' + n + '"></i>';
export const icons = () => lucide.createIcons();
export const button = (id, glyph, text, style = "", title = text) =>
  '<button type="button" id="' +
  id +
  '" class="' +
  style +
  '" title="' +
  esc(title) +
  '">' +
  icon(glyph) +
  esc(text) +
  "</button>";
const row = (a, b) => '<div class="grid grid-cols-2 gap-3">' + a + b + "</div>";
const check = (id, name, value) =>
  '<label class="flex items-center gap-2"><input type="checkbox" id="' +
  id +
  '" ' +
  (value ? "checked" : "") +
  ">" +
  name +
  "</label>";
const option = (id, name, value, choices) =>
  "<label>" +
  name +
  '<select id="' +
  id +
  '">' +
  Object.entries(choices)
    .map(
      ([key, v]) =>
        '<option value="' +
        esc(key) +
        '" ' +
        (String(value) === key ? "selected" : "") +
        ">" +
        esc(v) +
        "</option>",
    )
    .join("") +
  "</select></label>";
const number = (id, name, value, unit, disabled = false) =>
  "<label>" +
  name +
  '<div class="field"><input type="number" step="any" id="' +
  id +
  '" value="' +
  +(value / (factors[unit] || 1)).toFixed(3) +
  '" ' +
  (disabled ? "disabled" : "") +
  ">" +
  unit +
  "</div></label>";
export const units = {
  ft: "Feet (ft)",
  in: "Inches (in)",
  m: "Metres (m)",
  cm: "Centimetres (cm)",
};
export { number, option, row, check };
import { facing, site, siteSummary, sides } from "./planning.js";
const directions = Object.fromEntries(
  [
    "North",
    "Northeast",
    "East",
    "Southeast",
    "South",
    "Southwest",
    "West",
    "Northwest",
  ].map((d) => [d, d]),
);
const mats = {
  marble: "Marble",
  oak: "Light oak",
  walnut: "Walnut",
  tile: "Ceramic tile",
  granite: "Granite",
};
const expanded = new Set(["plot", "building"]);
let placement = "",
  pending,
  chosenRoom,
  cat = "",
  query = "";
export function focusRoom(id) {
  chosenRoom = id;
  placement = id;
  expanded.add("rooms");
}
export function settingsPanel(p, a) {
  if (pending?.project !== p)
    pending = {
      project: p,
      config: p.free
        ? {
            ...structuredClone(p.config),
            bhk: null,
            plotW: 0,
            plotH: 0,
            w: 0,
            h: 0,
          }
        : structuredClone(p.config),
    };
  let c = pending.config,
    u = p.unit;
  const r = p.plan.rooms.find((r) => r.id === chosenRoom) ||
    p.plan.rooms[0] || { id: "", w: 0, h: 0 };
  chosenRoom = r.id;
  const s = c.sizes[r.id] || {};
  const val = (id, unit = u) =>
    Math.round(Number($(id).value) * (factors[unit] || 1));
  const dim = (key, title) => number(key, title, c[key], u);
  const section = (id, glyph, title, body) =>
    '<details id="section-' +
    id +
    '" ' +
    (expanded.has(id) ? "open" : "") +
    "><summary>" +
    icon(glyph) +
    title +
    icon("chevron-down") +
    '</summary><div class="fields">' +
    body +
    "</div></details>";
  const rooms = Object.fromEntries(
    p.plan.rooms.map((r) => [
      r.id,
      (r.id[1] === "_" ? r.id[0].toUpperCase() + " · " : "") + r.name,
    ]),
  );
  const lock = (key, txt) => check(key, txt, s[key]);
  const target = $("inputs"),
    scroll = target.scrollTop;
  if (!rooms[placement]) placement = "";
  const title = view.interior ? "Interiors" : "Plan settings";
  $("leftTitle").innerHTML =
    icon(view.interior ? "armchair" : "sliders-horizontal") + title;
  if (!view.interior) {
    const building =
      option("building", "Building type", c.building, {
        House: "Independent house",
        Apartment: "Apartment",
      }) +
      '<div><div class="label">Configuration</div><div class="segments">' +
      [1, 2, 3]
        .map(
          (k) =>
            '<button type="button" data-bhk="' +
            k +
            '" class="' +
            (c.bhk === k ? "active" : "") +
            '">' +
            k +
            " BHK</button>",
        )
        .join("") +
      "</div></div>" +
      row(
        option("floors", "Floors", c.floors, {
          1: "Ground",
          2: "G + 1",
          3: "G + 2",
        }),
        '<div id="flatField" ' +
          (c.building === "House" ? "hidden" : "") +
          ">" +
          option("flats", "Flats / floor", c.flats, {
            1: "1 flat",
            2: "2 flats",
          }) +
          "</div>",
      );
    const options = {
      attached: "En suite",
      pooja: "Pooja",
      balcony: "Balcony",
      utility: "Utility",
      stairs: "Staircase",
      lift: "Lift",
      parking: "Parking",
      compact: "Compact service rooms",
      mirror: "Mirror plan",
      reverse: "Swap zones",
    };
    target.innerHTML =
      "<fieldset " +
      (p.locked ? "disabled" : "") +
      ">" +
      section(
        "plot",
        "scaling",
        "Plot dimensions",
        row(dim("plotW", "Width"), dim("plotH", "Length")) +
          option("facing", "Building facing", c.facing, directions) +
          option("road", "Road facing", c.road, directions) +
          option("entrance", "Entrance sector", c.entrance || "", {
            "": "Follow house front",
            ...directions,
          }),
      ) +
      section("building", "building-2", "Building details", building) +
      section(
        "rooms",
        "layout-panel-top",
        "Room configuration",
        (p.free
          ? check("allSuites", "Attached bathroom in each bedroom", false) +
            '<p class="hint">Creates 5 × 7 ft subdivisions in Draw. Keeps the common bathroom.</p>'
          : "") +
          '<div class="grid grid-cols-2 gap-3">' +
          Object.keys(options)
            .map((k) => check(k, options[k], c[k]))
            .join("") +
          "</div>" +
          '<div class="fields" ' +
          (p.free ? "hidden" : "") +
          ">" +
          option("room", "Room measurements", r.id, rooms) +
          row(
            number("rw", "Width", s.w || r.w, u, s.lockW),
            number("rh", "Length", s.h || r.h, u, s.lockH),
          ) +
          row(lock("lockW", "Lock width"), lock("lockH", "Lock length")) +
          check("extra", "Second window", c.extraWindows.includes(r.id)) +
          button(
            "clearSizes",
            "rotate-ccw",
            "Reset measurements",
            "outlineBtn text-xs",
          ) +
          "</div>",
      ) +
      section(
        "size",
        "ruler",
        "Footprint & setbacks",
        dim("setback", "Set all sides") +
          row(
            ...sides
              .slice(0, 2)
              .map((k) => number("margin-" + k, k, site(c)[k], u)),
          ) +
          row(
            ...sides
              .slice(2)
              .map((k) => number("margin-" + k, k, site(c)[k], u)),
          ) +
          '<p class="hint" id="siteRead"></p><p class="hint">Your planning assumptions only. Verify local rules.</p>' +
          row(dim("w", "Width"), dim("h", "Length")) +
          '<p class="hint">Dimensions are measured between wall centrelines.</p>',
      ) +
      section(
        "openings",
        "door-open",
        "Walls, doors & windows",
        number("wall", "Wall thickness", c.wall, "mm") +
          row(
            number("door", "Door width", c.door, "mm"),
            number("window", "Window", c.window, "mm"),
          ),
      ) +
      section(
        "vastu",
        "compass",
        "Vastu preferences",
        (p.free
          ? Object.entries({
              master: "Master bedroom",
              bed: "Bedroom 2",
              bed3: "Bedroom 3",
              kitchen: "Kitchen",
              living: "Living",
              dining: "Dining",
              pooja: "Pooja",
              bath: "Bathroom",
              attached: "En suite",
              balcony: "Balcony",
              utility: "Utility",
              stairs: "Stairs",
              parking: "Parking",
            })
              .map(([key, name]) =>
                option("wish-" + key, name, c.preferences[key] || "", {
                  "": "No preference",
                  ...directions,
                }),
              )
              .join("")
          : "") +
          button("report", "compass", "Open compass", "outlineBtn") +
          '<p class="hint">Choose a room to set a personal direction preference. No automatic rules.</p>',
      ) +
      "</fieldset>";
    $("bottom").innerHTML = p.locked
      ? button("unlock", "lock-keyhole-open", "Unlock architecture", "primary")
      : button("generate", "sparkles", "Generate plan", "primary");
    target.querySelectorAll("details").forEach(
      (d) =>
        (d.ontoggle = () => {
          const k = d.id.slice(8);
          if (d.open) expanded.add(k);
          else expanded.delete(k);
        }),
    );
    if (p.free) {
      for (const id of ["plotW", "plotH", "w", "h"])
        if (!c[id]) {
          $(id).value = "";
          $(id).placeholder = id.toLowerCase().endsWith("w")
            ? "Width"
            : "Length";
          $(id).min = 0.001;
          $(id).required = true;
        }
    }
    function recalc() {
      const b = site(c);
      for (const key of ["w", "h"]) {
        c[key] = b[key];
        $(key).value = +(b[key] / factors[u]).toFixed(3);
      }
      $("siteRead").textContent = siteSummary(c, u);
    }
    $("siteRead").textContent = siteSummary(c, u);
    for (const side of sides)
      $("margin-" + side).oninput = () => {
        c.margins = { ...c.margins, [side]: val("margin-" + side) };
        recalc();
      };
    const apply = () => {
      if (p.free) {
        for (const id of ["plotW", "plotH"])
          if (!$(id).reportValidity()) return;
        if (!c.bhk) {
          $("section-building").open = true;
          return a.toast("Choose 1, 2 or 3 BHK first.", true);
        }
      }
      a.generate(c, !!$("allSuites")?.checked);
    };
    if (p.locked) $("unlock").onclick = a.lock;
    else $("generate").onclick = apply;
    if ($("allSuites"))
      $("allSuites").onchange = () => {
        $("attached").disabled = $("allSuites").checked;
        if ($("allSuites").checked) {
          $("attached").checked = false;
          c.attached = false;
        }
      };
    $("report").onclick = a.vastu;
    for (const el of target.querySelectorAll('[id^="wish-"]'))
      el.onchange = () => {
        const key = el.id.slice(5);
        if (el.value) c.preferences[key] = el.value;
        else delete c.preferences[key];
      };
    for (const id of [
      "w",
      "h",
      "plotW",
      "plotH",
      "setback",
      "wall",
      "door",
      "window",
    ]) {
      $(id).onchange = () => {
        c[id] = val(id, ["door", "window", "wall"].includes(id) ? "mm" : u);
        if (id === "setback") {
          c.margins = {};
          for (const k of sides) $("margin-" + k).value = $(id).value;
        }
        if (["plotW", "plotH", "setback"].includes(id)) recalc();
        else $("siteRead").textContent = siteSummary(c, u);
      };
    }
    for (const id of [
      "floors",
      "flats",
      "facing",
      "road",
      "building",
      "entrance",
    ])
      $(id).onchange = () => {
        c[id] = ["floors", "flats"].includes(id)
          ? Number($(id).value)
          : $(id).value;
        if (id === "entrance") c.entrance = c.entrance || null;
        if (id === "building") {
          $("flatField").hidden = c.building === "House";
          if (c.building === "House") {
            c.flats = 1;
            $("flats").value = "1";
          }
        }
        if (id === "flats" && c.flats === 2) {
          c.building = "Apartment";
          $("building").value = c.building;
        }
      };
    target.querySelectorAll("[data-bhk]").forEach(
      (b) =>
        (b.onclick = () => {
          c.bhk = +b.dataset.bhk;
          target
            .querySelectorAll("[data-bhk]")
            .forEach((t) => t.classList.toggle("active", b === t));
        }),
    );
    for (const id in options) $(id).onchange = () => (c[id] = $(id).checked);
    $("room").onchange = () => {
      chosenRoom = $("room").value;
      settingsPanel(p, a);
    };
    for (const axis of ["w", "h"]) {
      const key = "lock" + axis.toUpperCase();
      $("r" + axis).onchange = () => {
        s[axis] = val("r" + axis);
        c.sizes[r.id] = s;
      };
      $(key).onchange = () => {
        s[key] = $(key).checked;
        if (s[key]) s[axis] = s[axis] || r[axis];
        $("r" + axis).disabled = s[key];
        c.sizes[r.id] = s;
      };
    }
    $("extra").onchange = () => {
      c.extraWindows = $("extra").checked
        ? [...c.extraWindows, r.id]
        : c.extraWindows.filter((k) => k !== r.id);
    };
    $("clearSizes").onclick = () => {
      if (Object.values(c.sizes).some((v) => v.lockW || v.lockH))
        return a.toast("Unlock room measurements first.");
      c.sizes = {};
      c.partition = {};
      c.extraWindows = [];
      apply();
    };
  } else {
    const item = p.items.find((i) => i.id === view.selected);
    const assets = a.assets;
    let editor = "";
    if (item) {
      const i = item;
      editor =
        '<div class="fields"><div class="flex justify-between items-center"><h2>' +
        esc(assets[i.asset].name) +
        " · " +
        facing(p, i) +
        "</h2>" +
        button("deselect", "x", "", "", "Deselect") +
        "</div>" +
        row(number("iw", "Width", i.w, u), number("ih", "Length", i.h, u)) +
        row(number("ix", "X", i.x, u), number("iy", "Y", i.y, u)) +
        row(
          number("angle", "Rotation", i.rotation, "°"),
          '<label>Tint<input type="color" id="tint" value="' +
            (i.color || "#e2cab0") +
            '"></label>',
        ) +
        '<div class="grid grid-cols-4 gap-1">' +
        [
          ["rotate", "rotate-cw", "Rotate 90°"],
          ["flipX", "flip-horizontal", "Flip horizontally"],
          ["flipY", "flip-vertical", "Flip vertically"],
          ["copy", "copy", "Duplicate"],
          ["raise", "bring-to-front", "Bring forward"],
          ["lower", "send-to-back", "Send backward"],
          ["neutral", "paint-bucket", "Clear tint"],
          ["remove", "trash-2", "Remove"],
        ]
          .map(([id, n, t]) => button(id, n, "", "outlineBtn", t))
          .join("") +
        "</div>" +
        option(
          "replace",
          "Replace with",
          i.asset,
          Object.fromEntries(
            Object.entries(assets).map(([k, v]) => [k, v.name]),
          ),
        ) +
        "</div>";
    }
    const tray = p.unplaced?.length
      ? '<h2>Unplaced</h2><p class="hint">Choose a room, then restore.</p>' +
        p.unplaced
          .map((i) =>
            button(
              "restore-" + i.id,
              "plus",
              assets[i.asset].name,
              "outlineBtn",
            ),
          )
          .join("")
      : "";
    target.innerHTML =
      '<div class="p-4">' +
      editor +
      tray +
      '<div class="fields">' +
      option("room", "Add furniture to", placement, {
        "": "Auto · suitable room",
        ...rooms,
      }) +
      row(
        option(
          "finish",
          placement ? "Flooring" : "All floors in view",
          placement ? p.finishes[placement] || "marble" : "",
          { "": "Choose finish", ...mats },
        ),
        '<label>Wall colour<input type="color" id="paint" value="' +
          p.wallColor +
          '"></label>',
      ) +
      (placement ? '<label>Room paint<input type="color" id="roomTint" value="'+(p.roomPaint?.[placement]||"#fff1cf")+'"></label>' + button("clearRoomTint","eraser","Clear room paint","outlineBtn") : "") +
      check("wallSnap", "Snap furniture to walls", view.wallSnap) +
      '</div><h2 class="mb-3">Furniture library</h2><p class="copy mb-3">Drag onto the plan or click a piece to place it. Select any piece to edit it.</p><input type="search" id="search" placeholder="Search furniture…" value="' +
      esc(query) +
      '">' +
      option(
        "category",
        "",
        cat,
        Object.fromEntries(
          ["", ...new Set(Object.values(assets).map((v) => v.category))].map(
            (v) => [v, v || "All categories"],
          ),
        ),
      ) +
      '<div class="grid grid-cols-2 gap-2 mt-3" id="library"></div></div>';
    $("bottom").innerHTML = button(
      "build",
      "sparkles",
      p.items.length ? "Regenerate interiors" : "Generate interiors",
      "primary",
    );
    for (const i of p.unplaced || [])
      $("restore-" + i.id).onclick = () => a.restore(i.id, placement);
    $("build").onclick = a.furnish;
    $("wallSnap").onchange = () => (view.wallSnap = $("wallSnap").checked);
    $("room").onchange = () => {
      placement = $("room").value;
      if (placement) chosenRoom = placement;
      settingsPanel(p, a);
    };
    $("finish").onchange = () =>
      $("finish").value && a.finish($("room").value, $("finish").value);
    if($("roomTint")){
      $("roomTint").onchange=e=>a.commit({...p,roomPaint:{...p.roomPaint,[placement]:e.target.value}});
      $("clearRoomTint").onclick=()=>{const roomPaint={...p.roomPaint};delete roomPaint[placement];a.commit({...p,roomPaint})};
    }
    $("paint").onchange = () => a.paint($("paint").value);
    const library = () => {
      cat = $("category").value;
      query = $("search").value;
      $("library").innerHTML =
        Object.entries(assets)
          .filter(
            ([k, v]) =>
              (!cat || cat === v.category) &&
              v.name.toLowerCase().includes(query.toLowerCase()),
          )
          .map(
            ([k, v]) =>
              '<button type="button" draggable="true" class="tile flex-col whitespace-normal text-xs p-2" data-add="' +
              k +
              '" title="Add ' +
              v.name +
              '"><img draggable="false" alt="" class="h-14 w-full object-contain" src="/assets/' +
              k +
              '.svg">' +
              v.name +
              "</button>",
          )
          .join("") || "No matches";
      $("library")
        .querySelectorAll("button")
        .forEach((b) => {
          b.onclick = () => a.add(b.dataset.add, placement);
          b.ondragstart = (e) => {
            e.dataTransfer.setData("application/planora", b.dataset.add);
            e.dataTransfer.effectAllowed = "copy";
          };
        });
    };
    $("search").oninput = $("category").onchange = library;
    library();
    if (item) {
      const i = item,
        edit = (changes) => a.edit({ ...i, ...changes });
      for (const k of ["w", "h", "x", "y"])
        $("i" + k).onchange = () => edit({ [k]: val("i" + k) });
      $("angle").onchange = () =>
        edit({ rotation: ((+$("angle").value % 360) + 360) % 360 });
      $("tint").onchange = () => edit({ color: $("tint").value });
      $("rotate").onclick = () => edit({ rotation: (i.rotation + 90) % 360 });
      $("neutral").onclick = () => edit({ color: null });
      for (const k of ["flipX", "flipY"])
        $(k).onclick = () => edit({ [k]: !i[k] });
      $("deselect").onclick = () => a.select(null);
      $("remove").onclick = a.remove;
      $("copy").onclick = () => a.duplicate(i);
      $("raise").onclick = () => a.order(1);
      $("lower").onclick = () => a.order(-1);
      $("replace").onchange = () => {
        const asset = $("replace").value;
        edit({ asset, w: assets[asset].w, h: assets[asset].h });
      };
    }
  }
  target.scrollTop = scroll;
  icons();
}
