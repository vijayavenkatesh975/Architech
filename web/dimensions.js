import { length } from "./canvas.js";
import { site } from "./planning.js";

// Coordinates and annotation sizes are in model millimetres, including exports.
export function dimensions(p, objects, opts = {}, dark = false) {
  if (
    (p.underlay && !p.calibrated) ||
    opts.measurements === false ||
    (!p.underlay && !objects.length)
  )
    return "";
  const c = p.config,
    b = site(c);
  const plot = opts.plot !== false;
  const x = plot ? -b.left : 0,
    y = plot ? -b.rear : 0;
  const W = plot ? c.plotW : c.w,
    H = plot ? c.plotH : c.h;
  const u = Math.min(W, H, Math.max(W, H) * 0.56) / 36;
  const ink = dark ? "#a5d8ff" : "#15559d";
  const bg = dark ? "#202b40" : "white";
  let out = "";
  const fmt = (n) => length(n, p.unit).replace("′ ", "′");
  function dim(a, end, at, vertical, title = "") {
    const span = end - a;
    if (span < 1) return;
    const label = title + fmt(span);
    const size = Math.min(u, (span * 1.55) / label.length);
    const tick = u * 0.32;
    const transform = vertical
      ? "translate(" + at + " " + end + ") rotate(-90)"
      : "translate(" + a + " " + at + ")";
    out += `<g transform="${transform}"><path d="M0 0H${span} M0 ${-tick * 1.5}V${tick * 1.5} M${span} ${-tick * 1.5}V${tick * 1.5} M${-tick} ${tick}l${2 * tick} ${-2 * tick} M${span - tick} ${tick}l${2 * tick} ${-2 * tick}" stroke="${ink}" stroke-width="${u * 0.055}"/><text x="${span / 2}" y="${-u * 0.25}" font-size="${size}">${label}</text></g>`;
  }
  if (opts.overall !== false)
    for (const v of [false, true]) {
      const total = v ? H : W,
        start = v ? y : x,
        span = v ? c.h : c.w;
      const side = v ? x : y,
        far = side + (v ? W : H);
      const cuts = new Set([0, span]);
      for (const r of objects) {
        if (!["room", "parking", "balcony"].includes(r.kind) || r.rotation)
          continue;
        const low = v ? r.y - r.h / 2 : r.x - r.w / 2;
        if (Math.abs(v ? r.x - r.w / 2 : r.y - r.h / 2) > 1) continue;
        for (const n of [low, low + (v ? r.h : r.w)])
          if (n > 1 && n < span - 1) cuts.add(Math.round(n));
      }
      const pts = [...cuts].sort((a, b) => a - b);
      for (let i = 1; i < pts.length; i++)
        dim(pts[i - 1], pts[i], side - u * 1.45, v);
      if (plot && opts.setbacks !== false) {
        dim(start, 0, side - u * 1.45, v);
        dim(span, start + total, side - u * 1.45, v);
      }
      dim(0, span, far + u * 2.15, v);
      if (total !== span) dim(start, start + total, side - u * 3, v, "Plot ");
    }
  // Render widths in world coordinates so door flips cannot mirror text.
  if (opts.openings)
    for (const o of objects) {
      if (!["door", "window", "entry"].includes(o.kind)) continue;
      const angle = ((o.rotation + 90) % 180) - 90;
      const size = Math.min(u * 0.82, (o.w * 1.6) / fmt(o.w).length);
      out += `<text transform="translate(${o.x} ${o.y}) rotate(${angle})" y="${size * 0.32}" stroke-width="${size * 0.42}" font-size="${size}">${fmt(o.w)}</text>`;
    }
  for (const o of objects) {
    if (
      (opts.edges && o.kind === "room") ||
      (opts.thickness && ["wall", "partition"].includes(o.kind))
    )
      out += selectedEdges(o, p.unit);
  }
  return `<g data-dimensions="true" pointer-events="none" font-family="Arial" font-weight="600" text-anchor="middle" fill="${ink}" stroke="${bg}" stroke-width="${u * 0.1}" paint-order="stroke">${out}</g>`;
}

// Use actual segment lengths, not the bounding rectangle of a cut-out room.
export function selectedEdges(o, unit) {
  if (
    ![
      "room",
      "wall",
      "partition",
      "entry",
      "door",
      "window",
      "parking",
    ].includes(o.kind)
  )
    return "";
  const { w, h } = o;
  const pts = (
    o.points?.length
      ? o.points
      : [
          [0, 0],
          [w, 0],
          [w, h],
          [0, h],
        ]
  ).map(([x, y]) => [
    (x - w / 2) * (o.flipX ? -1 : 1),
    (y - h / 2) * (o.flipY ? -1 : 1),
  ]);
  const room = ["room", "parking"].includes(o.kind);
  const labels = pts.map(([x, y], i) => {
    if (!room && i > 0) return "";
    const [a, b] = pts[(i + 1) % pts.length];
    const span = Math.hypot(a - x, b - y);
    const angle = (Math.atan2(b - y, a - x) * 180) / Math.PI;
    const flip = (angle + o.rotation + 450) % 360 >= 180;
    const text =
      length(span, unit) +
      (!room && ["wall", "partition"].includes(o.kind)
        ? " × " + length(h, unit)
        : "");
    const size = Math.min(205, (span * 1.5) / text.length);
    return `<text transform="translate(${(x + a) / 2} ${(y + b) / 2}) rotate(${angle + (flip ? 180 : 0)})" y="${-size * 0.9}" font-size="${size}">${text}</text>`;
  });
  return `<g data-edges="true" transform="translate(${o.x} ${o.y}) rotate(${o.rotation})" pointer-events="none" fill="#164b98" font-family="Arial" font-weight="600" text-anchor="middle" stroke="white" stroke-width="42" paint-order="stroke">${labels.join("")}</g>`;
}
