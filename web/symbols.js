import { dimensions } from "./dimensions.js";
import { overlay, site } from "./planning.js";
import { length, area } from "./canvas.js";
import { esc } from "./panel.js";
import { bearings } from "./architecture.js";

export const layersList = [
  "Original",
  "Spaces",
  "Structure",
  "Interiors",
  "Vehicles",
  "Annotations",
];
export const layerOf = (o) =>
  ["room", "balcony", "parking", "driveway", "path"].includes(o.kind)
    ? "Spaces"
    : o.kind === "asset"
      ? "Interiors"
      : ["car", "suv", "bike", "scooter"].includes(o.kind)
        ? "Vehicles"
        : ["dimension", "label"].includes(o.kind)
          ? "Annotations"
          : "Structure";
export const order = (o) =>
  layersList.indexOf(layerOf(o)) * 10 +
  (["door", "entry", "window", "passage", "driveway", "path"].includes(o.kind)
    ? 1
    : 0);
export const visibleObjects = (p) =>
  p.drawing
    .filter((o) => !p.hidden.includes(layerOf(o)))
    .sort((a, b) => order(a) - order(b));
export function explode(p, floor = p) {
  const segment = (w, kind) => ({
    id: crypto.randomUUID(),
    kind,
    label: kind,
    w: w.span,
    h: p.config.wall,
    x: Math.round(w.x + (w.vertical ? 0 : w.span / 2)),
    y: Math.round(w.y + (w.vertical ? w.span / 2 : 0)),
    rotation: w.vertical ? 90 : 0,
  });
  return [
    ...p.plan.rooms.map((r) => ({
      id: r.id,
      kind: r.kind === "parking" ? "parking" : "room",
      role: r.kind,
      material: floor.finishes[r.id] || null,
      color: floor.roomPaint?.[r.id] || null,
      label: r.name,
      x: Math.round(r.x + r.w / 2),
      y: Math.round(r.y + r.h / 2),
      w: r.w,
      h: r.h,
      rotation: 0,
    })),
    ...p.plan.walls.map((w) => ({
      ...segment(w, "wall"),
      id: "wall-" + w.id,
      color: floor.wallColor,
    })),
    ...p.plan.openings.map((o) => ({
      ...segment(o, o.kind),
      wallId: "wall-" + o.wall,
      flipY: o.vertical ? o.side > 0 : o.side < 0,
    })),
    ...floor.items.map(({ room, ...i }) => ({
      ...i,
      kind: "asset",
      label: i.asset,
    })),
  ];
}

const transform = (o) => `translate(${o.x} ${o.y}) rotate(${o.rotation})`;
// Split visible wall faces around linked openings, including rotated partitions.
export function drafted(objects) {
  const openings = new Map();
  for (const o of objects) if (o.wallId) {
    if (!openings.has(o.wallId)) openings.set(o.wallId, []);
    openings.get(o.wallId).push(o);
  }
  const ids = new Set(objects.map(o => o.id));
  const walls = objects.filter(o => o.kind === "wall" && o.id.startsWith("wall-"));
  const enclosed = r => r.kind === "room" && !r.rotation && walls.some(w =>
    w.rotation % 180 === 0 && Math.abs(Math.abs(w.y-r.y)-r.h/2)<2 &&
    Math.abs(w.x-r.x)<(w.w+r.w)/2-1);
  return objects.map(o => ({...o, enclosed: enclosed(o), cuts: openings.get(o.id) || [], cut: ids.has(o.wallId)}));
}

export function symbol(
  o,
  unit,
  dark = false,
  sources = {},
  interior = true,
  original = false,
) {
  const printed = original && o.detected && o.printed;
  const { w, h, kind: k } = o,
    x = -w / 2,
    y = -h / 2;
  const ink = dark ? "#dce6ff" : "#253955",
    blue = dark ? "#96ccff" : "#236dad",
    tint = o.color || blue;
  const rect = `x="${x}" y="${y}" width="${w}" height="${h}"`;
  const text = (s, offset = 0, size = 240, fill = ink) =>
    `<text x="0" y="${offset}" fill="${fill}" stroke="none" text-anchor="middle" dominant-baseline="central" font-size="${Math.min(size, (w * 1.64) / Math.max(1, [...s].length))}" font-family="Inter,Arial,sans-serif" font-weight="600">${esc(s)}</text>`;
  const line = (d, opts = "") => `<path d="${d}" ${opts}/>`;
  let body = "";
  const abbr={master:"M.BED",bed:"BED 2",bed3:"BED 3",living:"HALL",bath:"TOIL",attached:"A.TOIL",kitchen:"KIT"};
  const name = (o.short && k==="room" && abbr[o.role]) || o.label || k;
  const span = n => length(n,unit).replace("′ ", "′");
  if (k === "asset") {
    const key = o.asset + (interior ? "" : "-line");
    body =
      `<image ${rect} preserveAspectRatio="none" href="${sources[key] || "/assets/" + key + ".svg"}"/>` +
      (o.color
        ? `<rect ${rect} fill="${o.color}" opacity=".25" stroke="none"/>`
        : "");
  } else if (["wall", "partition"].includes(k)) {
    if (interior && !o.cuts?.length) body = `<rect ${rect} stroke="none" fill="${o.color || (k === "wall" ? ink : "#8191a5")}"/>`;
    else {
      const angle = o.rotation*Math.PI/180;
      const spans = (o.cuts || []).map(d => {
        const at = (d.x-o.x)*Math.cos(angle)+(d.y-o.y)*Math.sin(angle);
        return [at-d.w/2,at+d.w/2];
      }).sort((a,b)=>a[0]-b[0]);
      let start = x;
      for (const [a,b] of [...spans,[-x,-x]]) {
        if (a>start && interior) body+=`<rect x="${start}" y="${y}" height="${h}" width="${a-start}" fill="${o.color||(k==="partition"?"#8191a5":ink)}" stroke="none"/>`;
        else if (a>start) body += line(`M${start} ${y}H${a}M${start} ${-y}H${a}`, `stroke="${blue}" stroke-width="17"`);
        start = Math.max(start,b);
      }
    }
  } else if (["door", "entry", "window", "passage"].includes(k)) {
    body = o.cut ? "" : `<rect ${rect} fill="${dark ? "#202b40" : "white"}" stroke="none"/>`;
    if (k === "window")
      body += `<rect ${rect} stroke="${tint}" />` + line(`M${x} 0H${-x}`);
    if (o.variant === "sliding")
      body += line(`M${x} ${y / 2}H${w * 0.1} M${-w * 0.1} ${-y / 2}H${-x}`);
    else if (o.variant === "double" && k === "window")
      body += line(`M0 ${y}v${h}`);
    else if (o.variant === "double")
      body += line(
        `M${x} 0v${-x}A${-x} ${-x} 0 0 0 0 0 M${-x} 0v${-x}A${-x} ${-x} 0 0 1 0 0`,
      );
    else if (k === "door" || k === "entry")
      body += line(
        `M${x} 0v${w} A${w} ${w} 0 0 0 ${-x} 0`,
        `stroke="${k === "entry" ? "#109e87" : ink}"`,
      );
  } else if (k === "dimension") {
    body =
      line(`M${x} 0H${-x}M${x} ${y}v${h}M${-x} ${y}v${h}`) +
      text(length(w, unit), -h * 0.65, h * 0.82, tint);
  } else if (k === "label")
    body = printed ? "" : text(name, 0, h * 0.84, o.color || ink);
  else if (k === "car" || k === "suv") {
    body = `<svg ${rect} viewBox="0 0 100 240" preserveAspectRatio="none" stroke-width="2" stroke="#213653"><rect x="4" y="2" width="92" height="236" rx="22" fill="${o.color || "#91acc7"}"/><path d="M10 53Q50 39 90 53L80 86H20ZM19 160H81L90 190Q50 201 10 190ZM10 73L16 89V162L10 179ZM90 73L84 89V162L90 179Z" fill="#32475d"/><path d="M13 17l17 -8M87 17L70 9" stroke="white" stroke-width="6"/><path d="M14 224h18M68 224h18" stroke="#c34059" stroke-width="6"/></svg>`;
  } else if (["bike", "scooter"].includes(k)) {
    body = `<svg ${rect} viewBox="0 0 80 200" preserveAspectRatio="none" stroke="#263854" stroke-width="4"><path d="M40 10V190" stroke-width="16" stroke-linecap="round"/><rect x="14" y="39" width="52" height="130" rx="25" fill="${o.color || (k === "bike" ? "#c47e52" : "#83c7c3")}"/><rect x="20" y="93" width="40" height="65" rx="15" fill="#334961"/><path d="M3 58L40 44L77 58" stroke-width="6"/></svg>`;
  } else {
    const parking = ["parking", "driveway", "path"].includes(k);
    const fill = parking ? "#1d987b" : o.color || "#6c70de";
    const technical = k === "room" && !interior;
    const outline = technical ? (o.enclosed ? "none" : blue) : fill;
    body = `<rect ${rect} stroke="${outline}" fill="${fill}" fill-opacity="${technical ? 0 : .085}" ${parking ? 'stroke-dasharray="110 60"' : ""}/>`;
    if (o.points?.length)
      body = `<polygon points="${o.points.map(([a, b]) => [a + x, b + y].join(",")).join(" ")}" stroke="${outline}" fill="${fill}" fill-opacity="${technical ? 0 : .09}"/>`;

    if (k === "room" && interior && (o.color || o.material)) {
      const colours = {marble:"#e1e5e9", oak:"#ddb486", walnut:"#996942", tile:"#b2d1d5", granite:"#b3b3ac"};
      const id = "surface-"+o.id;
      const wood = ["oak","walnut"].includes(o.material);
      const base = o.color || colours[o.material];
      const detail = wood ? "M0 0H600V150H0V0M200 45h300M50 90h350" :
        o.material==="marble" ? "M0 300Q140 340 330 170T600 0M200 600L600 200" :
        o.material==="granite" ? "M30 60h26M300 200h45M135 380h55M400 480h40" : "M0 0H600V600H0Z";
      const pattern = `<defs><pattern id="${id}" width="600" height="${wood?150:600}" patternUnits="userSpaceOnUse"><rect width="600" height="600" fill="${base}"/><path d="${detail}" stroke="#334155" stroke-opacity=".35" stroke-width="${o.material==="granite"?25:9}" fill="none"/></pattern></defs>`;
      body = (o.material ? pattern : "") + body.replace('fill="'+fill+'"','fill="'+(o.material?"url(#"+id+")":base)+'"').replace(/fill-opacity="[^"]+"/,'fill-opacity="'+(original?.52:.88)+'"');
    }
    if(k==="room" && o.role==="stairs"){
      for(let i=0;i<=12;i++)body+=line(`M${x+180} ${y+220+(h-440)*i/12}h${w*.3}`, 'stroke-width="14"');
      body+=line(`M${x+w*.2} ${h*.34}v${-h*.68}l-125 170m125 -170l125 170`, 'stroke-width="33"');
    }
    if(k==="room" && o.role==="lift")body+=line(`M${x} ${y}L${-x} ${-y}M${-x} ${y}L${x} ${-y}`);
    if (k === "stairs")
      for (let j = 1; j < 13; j++)
        body += line(`M${x} ${y + (h * j) / 13}h${w}`);
    if (k === "lift")
      body += line(`M${x} ${y}L${-x} ${-y}M${-x} ${y}L${x} ${-y}`);
    if (k === "balcony") body += line(`M${x} ${y + 100}h${w}`);
    if (k === "stairs" && o.variant === "L")
      body += line(
        `M${x * 0.6} ${-y * 0.75}V0 H${-x * 0.8}l-120 -120m120 120l-120 120`,
        'stroke-width="45"',
      );
    else if (k === "stairs" && o.variant === "U")
      body += line(
        `M${x * 0.5} ${-y * 0.7}V${y * 0.7}H${-x * 0.5}V${-y * 0.7}l-120 -120m120 120l120 -120`,
        'stroke-width="45"',
      );
    else if (k === "stairs" || k === "path")
      body += line(
        `M0 ${h * 0.38}V${-h * 0.38}l-140 170m140 -170l140 170`,
        `stroke-width="42"`,
      );
    else if (k !== "lift") {
      let size = Math.min(265, h / 5, w / 7);
      let labelTransform = "";
      if (o.points?.length) {
        const levels = [...new Set(o.points.map((pt) => pt[1]))].sort(
          (a, b) => a - b,
        );
        let best = 0;
        for (let j = 1; j < levels.length; j++) {
          const cy = (levels[j] + levels[j - 1]) / 2;
          const cuts = [];
          o.points.forEach(([ax, ay], i) => {
            const [bx, by] = o.points[(i + 1) % o.points.length];
            if (ay > cy !== by > cy)
              cuts.push(ax + ((cy - ay) * (bx - ax)) / (by - ay));
          });
          cuts.sort((a, b) => a - b);
          for (let i = 1; i < cuts.length; i += 2) {
            const score = (levels[j] - levels[j - 1]) * (cuts[i] - cuts[i - 1]);
            if (score > best) {
              best = score;
              size = Math.min(265, (cuts[i]-cuts[i-1])/8, (levels[j]-levels[j-1])/4);
              labelTransform = `translate(${x + (cuts[i] + cuts[i - 1]) / 2} ${cy + y})`;
            }
          }
        }
      }

      if (labelTransform) body += `<g transform="${labelTransform}">`;
      if (k === "room") {
        const irregular = o.points?.length;
        const label = name.replace(/^Attached Bathroom/i, "Bath");
        if (o.parent) size = Math.min(size, h*.108);
        const ext = axis => {
          if (!irregular) return axis ? h : w;
          const coords = o.points.map(pt => pt[axis]);
          return Math.max(...coords)-Math.min(...coords);
        };
        const linear = (irregular && o.points.length > 4 ? "Max " : "") + span(ext(0)) + " × " + span(ext(1));
        const offset = o.parent ? h*.27 : 0;
        if(o.role==="stairs"){body+=`<g transform="translate(${w*.15} 0)">`;size=Math.min(w/13,size);}
        if (!printed && !o.hideName) body += text(label, offset-(o.hideSize ? 0 : size*1.13),size);
        if (!o.hideSize && o.internal!==false) body += text(linear,offset,size*.89,tint);
        if (!o.hideSize && o.areas!==false) body += text(area(o,unit),offset+size*1.09,size*.79,tint);
        if(o.role==="stairs")body+="</g>";
      } else body +=
        (printed || o.hideName ? "" : text(name, -size * 0.55, size)) +
        text(
          o.hideSize
            ? ""
            : length(w, unit) + " × " + length(h, unit),
          size * (printed ? 1.35 : 0.68),
          size * 0.77,
          tint,
        );
      if (labelTransform) body += "</g>";
    }
  }
  return `<g data-object="${o.id}" transform="${transform(o)}" fill="none" stroke="${ink}" stroke-width="22" opacity="${o.detected ? 0.62 : 1}"><rect ${rect} stroke="none" fill="transparent" pointer-events="${o.points?.length ? "none" : "all"}"/><g transform="scale(${o.flipX ? -1 : 1} ${o.flipY ? -1 : 1})">${body}</g></g>`;
}

export function handles(o, s, multiple) {
  const x = o.w / 2,
    y = o.h / 2,
    r = 5 / s;
  let out = `<rect x="${-x}" y="${-y}" width="${o.w}" height="${o.h}" fill="none" pointer-events="none"/>`;
  if (!multiple && !o.fixed) {
    out += `<path d="M0 ${-y}v${-5 * r}"/>`;
    for (const [id, a, b, cursor] of [
      ["nw", -x, -y, "nwse"],
      ["ne", x, -y, "nesw"],
      ["se", x, y, "nwse"],
      ["sw", -x, y, "nesw"],
      ["e", x, 0, "ew"],
      ["w", -x, 0, "ew"],
      ["s", 0, y, "ns"],
      ["n", 0, -y, "ns"],
      ["rotate", 0, -y - r * 5, "grab"],
    ]) {
      out += `<circle data-handle="${id}" data-id="${o.id}" cx="${a}" cy="${b}" r="${r}" style="cursor:${cursor === "grab" ? cursor : cursor + "-resize"}" fill="${id === "rotate" ? "#8357ff" : "white"}"/>`;
    }
  }
  return `<g transform="${transform(o)}" stroke="#7754ed" stroke-width="${1.6 / s}">${out}</g>`;
}

export function extent(p) {
  let x = 0,
    y = 0,
    right = p.config.w,
    bottom = p.config.h;
  for (const o of visibleObjects(p)) {
    const angle = (o.rotation * Math.PI) / 180,
      c = Math.abs(Math.cos(angle)),
      s = Math.abs(Math.sin(angle));
    const h = ["door", "entry"].includes(o.kind) ? o.w * 2 : o.h;
    const a = (o.w * c + h * s) / 2,
      b = (o.w * s + h * c) / 2;
    x = Math.min(x, o.x - a);
    y = Math.min(y, o.y - b);
    right = Math.max(right, o.x + a);
    bottom = Math.max(bottom, o.y + b);
  }
  return { x, y, w: right - x, h: bottom - y };
}
export async function vector(p, interior, opts = {}) {
  const objects = [...explode(p), ...visibleObjects(p)]
    .filter(
      (o) =>
        (opts.furniture !== false ||
          !["asset", "car", "suv", "bike", "scooter"].includes(o.kind)) &&
        (opts.measurements !== false || o.kind !== "dimension"),
    )
    .map((o) => ({
      ...o,
      short:opts.short, internal:opts.internal, areas:opts.areas,
      hideName: opts.names === false,
      hideSize: opts.measurements === false || !!(p.underlay && !p.calibrated),
    }))
    .sort((a, b) => order(a) - order(b));
  const sources = {};
  await Promise.all(
    [
      ...new Set(
        objects
          .filter((o) => o.kind === "asset")
          .map((o) => o.asset + (interior ? "" : "-line")),
      ),
    ].map(async (key) => {
      const res = await fetch("/assets/" + key + ".svg");
      if (!res.ok) throw Error("Could not embed " + key);
      sources[key] =
        "data:image/svg+xml;base64," +
        btoa(String.fromCharCode(...new Uint8Array(await res.arrayBuffer())));
    }),
  );
  let { x, y, w, h } = extent(p);
  if (opts.plot !== false) {
    const b = site(p.config),
      left = Math.min(x, -b.left),
      top = Math.min(y, -b.rear);
    w = Math.max(x + w, p.config.plotW - b.left) - left;
    h = Math.max(y + h, p.config.plotH - b.rear) - top;
    x = left;
    y = top;
  }
  const pad = Math.max(w, h) * 0.125,
    width = w + pad * 2,
    height = h + pad * 2;
  const original =
    p.underlay && !p.hidden.includes("Original")
      ? `<image opacity="${p.opacity ?? 1}" width="${p.config.w}" height="${p.config.h}" href="${p.underlay}"/>`
      : "";
  const compass = 180 - bearings.indexOf(p.config.facing) * 45;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(width)}" height="${Math.round(height)}" viewBox="${x - pad} ${y - pad} ${width} ${height}"><rect x="${x - pad}" y="${y - pad}" width="${width}" height="${height}" fill="white"/>${original}${drafted(objects).map((o) => symbol(o, p.unit, false, sources, interior, !!original)).join("")}${overlay(p, opts)}${dimensions(p, objects, {...opts, openings: !interior && opts.openings!==false})}<g font-family="Arial" fill="#203651" font-size="${pad * 0.22}"><text x="${x}" y="${y + h + pad * 0.64}">${esc(p.name)} · ${opts.measurements === false || (p.underlay && !p.calibrated) ? "" : length(p.config.w, p.unit) + " × " + length(p.config.h, p.unit)} · Concept plan</text><g display="${opts.compass === false ? "none" : "inline"}" transform="translate(${x + w + pad * 0.4} ${y - pad * 0.38}) rotate(${compass})"><text text-anchor="middle" y="${-pad * 0.17}">N</text><path d="M0 ${-pad * 0.12}l${-pad * 0.1} ${pad * 0.31}l${pad * 0.1} ${-pad * 0.05}l${pad * 0.1} ${pad * 0.05}Z"/></g></g></svg>`;
  return { svg, width, height };
}
export async function rasterize(p, interior, opts) {
  const { svg, width, height } = await vector(p, interior, opts);
  const img = new Image(),
    url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    img.src = url;
    await img.decode();
    const canvas = document.createElement("canvas"),
      ratio = 3200 / Math.max(width, height);
    canvas.width = Math.ceil(width * ratio);
    canvas.height = Math.ceil(height * ratio);
    canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL();
  } finally {
    URL.revokeObjectURL(url);
  }
}
