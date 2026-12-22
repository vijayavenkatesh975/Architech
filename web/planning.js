import { $, area, length, factors, view } from "./canvas.js";
import { option, number, row, button, esc, icons } from "./panel.js";
import { bearings } from "./architecture.js";
import { explode } from "./symbols.js";

export const sides = ["front", "rear", "left", "right"];
export function site(c) {
  const [front, rear, left, right] = sides.map(
    (k) => c.margins?.[k] ?? c.setback,
  );
  return {
    front,
    rear,
    left,
    right,
    w: c.plotW - left - right,
    h: c.plotH - rear - front,
  };
}
export function siteSummary(c, u) {
  const b = site(c),
    total = c.plotW * c.plotH,
    actual = c.w * c.h;
  if (b.w <= 0 || b.h <= 0) return "Enter plot dimensions and check setbacks.";
  return (
    [
      ["Plot", total],
      ["Buildable", b.w * b.h],
      ["Footprint", actual],
      ["Open", total - actual],
    ]
      .map(([k, n]) => k + " " + area({ w: n, h: 1 }, u))
      .join(" · ") +
    (c.w > b.w || c.h > b.h ? " · Footprint exceeds limits" : "")
  );
}
export function overlay(p, opts = {}) {
  const c = p.config,
    b = site(c),
    w = c.w,
    h = c.h;
  let html = "";
  if (opts.plot !== false && (c.plotW > w || c.plotH > h)) {
    html += `<rect x="${-b.left}" y="${-b.rear}" width="${c.plotW}" height="${c.plotH}" fill="none" stroke="#139c7e" stroke-width="35" stroke-dasharray="160 75"/>`;
    if (opts.setbacks !== false)
      html += `<path fill="#3fbd85" fill-opacity=".12" fill-rule="evenodd" d="M${-b.left} ${-b.rear}h${c.plotW}v${c.plotH}h-${c.plotW}Z M0 0h${b.w}v${b.h}H0Z"/><rect width="${b.w}" height="${b.h}" fill="none" stroke="#139c7e" stroke-width="20"/>`;
  }
  if (opts.zones ?? p.zones) {
    const dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
    const order = [7, 0, 1, 6, -1, 2, 5, 4, 3];
    for (let i = 0; i < 9; i++) {
      const x = ((i % 3) * w) / 3,
        y = (Math.floor(i / 3) * h) / 3,
        label =
          i === 4
            ? "Centre"
            : dirs[(order[i] + bearings.indexOf(c.facing) + 4) % 8];
      html += `<rect x="${x}" y="${y}" width="${w / 3}" height="${h / 3}" fill="${i % 2 ? "#8355ff" : "#0da990"}" fill-opacity=".09" stroke="#7969bf" stroke-width="15" stroke-dasharray="80 45"/><text x="${x + w / 55}" y="${y + h / 26}" text-anchor="start" font-size="${Math.min(w, h) / 37}" fill="#8255de" stroke="white" stroke-width="12" paint-order="stroke">${label}</text>`;
    }
  }
  return html;
}
export function facing(p, o) {
  return bearings[
    (Math.round(o.rotation / 45) +
      bearings.indexOf(p.config.facing) +
      4 +
      (o.flipY ? 4 : 0)) %
      8
  ];
}
export function freeCopy(source) {
  const p = structuredClone(source);
  if (!p.free) {
    for (const floor of [p, ...Object.values(p.otherFloors)]) {
      floor.drawing = [...explode(p, floor), ...floor.drawing];
      floor.items = [];
      floor.finishes = {};
    }
    p.free = true;
    p.plan = { rooms: [], walls: [], openings: [] };
  }
  return p;
}
export function splitForm(p, id, a, role = "attached") {
  const source = freeCopy(p),
    r = source.drawing.find((i) => i.id === id),
    old = source.drawing.find((i) => i.parent === id && i.kind === "room");
  if (!r || r.fixed || p.locked) return a.toast("Unlock this room first.");
  const u = p.unit;
  a.modal(
    old ? "Edit subdivision" : "Split " + (r.label || "room"),
    `<form id="divideForm" class="fields">${option("partRole", "New space", old?.role || role, { attached: "Attached bathroom", dressing: "Dressing room", storage: "Storage", utility: "Utility", bath: "Bathroom", bed: "Bedroom", kitchen: "Kitchen", other: "Custom room" })}${option("corner", "Position", old?.corner || "auto", { auto: "Find a clear corner", NW: "Top left", NE: "Top right", SW: "Bottom left", SE: "Bottom right", left: "Full depth · left", right: "Full depth · right" })}${row(number("partW", "Clear width", old?.w || 1524, u), number("partH", "Clear depth", old?.h || 2134, u))}<div class="hint" id="balance"></div><p class="hint">${p.free ? "" : "Converts generated floors to Draw. Template regeneration and floor textures will be unavailable. Undo restores them. "}Existing furniture stays in place. If the corner is blocked, move the object first.</p><button class="primary">Apply subdivision</button>${old ? button("restoreRoom", "merge", "Merge into parent", "outlineBtn") : ""}</form>`,
  );
  const mm = (k) => Math.round(+$(k).value * factors[u]);
  function display() {
    const full = ["left", "right"].includes($("corner").value);
    $("partH").disabled = full;
    const net =
      r.w * r.h -
      (mm("partW") + p.config.wall) *
        (full ? r.h : mm("partH") + p.config.wall);
    $("balance").textContent =
      net > 0
        ? "Remaining " +
          area({ w: net, h: 1 }, u) +
          " · partition " +
          p.config.wall +
          " mm"
        : "Reduce the new room size.";
  }
  $("divideForm").oninput = display;
  display();
  function apply(merge) {
    const req = {
      room: id,
      role: $("partRole").value,
      corner: $("corner").value,
      w: mm("partW"),
      h: mm("partH"),
      merge,
    };
    document.querySelector("dialog").close();
    a.divide(source, req);
  }
  $("divideForm").onsubmit = (e) => {
    e.preventDefault();
    apply(false);
  };
  if (old) $("restoreRoom").onclick = () => apply(true);
}
export function linked(p, o) {
  return o.parent || p.drawing.some((i) => i.parent === o.id);
}
export function zonesButton(p, a) {
  const el = document.createElement("button");
  el.className = "outlineBtn";
  el.id = "zones";
  el.textContent = p.zones ? "Hide Vastu zones" : "Show Vastu zones";
  el.onclick = () => {
    document.querySelector("dialog").close();
    a.commit({ ...p, zones: !p.zones });
  };
  $("dialogBody").querySelector(".fields").prepend(el);
}
