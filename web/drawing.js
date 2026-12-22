import {
  view,
  add,
  layers,
  factors,
  stage,
  length,
  area,
  mode,
  setView,
  position,
  $,
} from "./canvas.js";
import { highlight, bearings } from "./architecture.js";
const images = {},
  textures = {};
let ink = "#203651",
  blue = "#43648b",
  glass = "#297ad1",
  violet = "#7454ed";
export function preload(keys) {
  return Promise.all(
    keys.flatMap((key) =>
      ["", "-line"].map(
        (suffix) =>
          new Promise((resolve) => {
            let name = key + suffix;
            if (images[name]?.complete) return resolve();
            const image = new Image();
            images[name] = image;
            image.onload = resolve;
            image.onerror = resolve;
            image.src = "/assets/" + name + ".svg";
          }),
      ),
    ),
  );
}
function texture(key) {
  if (textures[key]) return textures[key];
  const tile = document.createElement("canvas");
  const ctx = tile.getContext("2d");
  let seed = 487;
  const ran = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  tile.width = tile.height = 384;
  const wood = ["oak", "walnut"].includes(key);
  const palette = {
    oak: "#dec19e",
    walnut: "#a77a56",
    marble: "#ebe9e3",
    granite: "#a19d99",
    tile: "#dcdad5",
  };
  ctx.fillStyle = palette[key];
  ctx.fillRect(0, 0, 384, 384);
  if (wood) {
    for (let y = 0; y < 384; y += 32) {
      for (let x = -ran() * 192; x < 384; x += 192) {
        ctx.fillStyle = "rgba(110,58,11," + ran() * 0.14 + ")";
        ctx.fillRect(x, y, 192, 32);
        ctx.strokeStyle = "#623b1f3b";
        ctx.strokeRect(x, y, 192, 32);
        for (let j = 0; j < 36; j++) {
          const yy = y + ran() * 32;
          ctx.beginPath();
          ctx.moveTo(x, yy);
          ctx.bezierCurveTo(
            x + 80,
            yy + ran() * 6,
            x + 120,
            yy - 5,
            x + 192,
            yy,
          );
          ctx.strokeStyle = ran() < 0.5 ? "#6a35120a" : "#ffffff24";
          ctx.stroke();
        }
      }
    }
  } else {
    for (let j = 0; j < (key === "granite" ? 19000 : 3500); j++) {
      ctx.fillStyle = ran() < 0.5 ? "#ffffff42" : "#544a4218";
      ctx.fillRect(ran() * 384, ran() * 384, ran() * 3, ran() * 2);
    }
    if (key === "marble")
      for (let j = 0; j < 180; j++) {
        ctx.beginPath();
        ctx.moveTo(j * 3, 0);
        ctx.bezierCurveTo(60, 200, ran() * 400, 40, j * 3 - 210, 384);
        ctx.strokeStyle = "#625c5712";
        ctx.stroke();
      }
    for (let x = 0; x < 384; x += 128)
      for (let y = 0; y < 384; y += 128) {
        ctx.strokeStyle = "#978e8052";
        ctx.strokeRect(x, y, 128, 128);
        ctx.strokeStyle = "#ffffffb0";
        ctx.strokeRect(x + 1, y + 1, 126, 126);
      }
  }
  return (textures[key] = tile);
}
const line = (n, points, stroke = ink, strokeWidth = 20, attrs = {}) =>
  add(n, "Line", { points, stroke, strokeWidth, lineCap: "round", ...attrs });
const label = (text, x, y, fontSize, fill, options = {}) => {
  const t = add(5, "Text", {
    text,
    x,
    y,
    fontSize,
    fill,
    fontFamily: "Inter, Arial",
    align: "center",
    ...options,
  });
  t.offset({ x: t.width() / 2, y: t.height() / 2 });
  return t;
};
function architecturalDetails(r, c) {
  let { x, y, w, h, kind } = r;
  if (kind === "stairs") {
    for (let j = 1; j < 18; j++)
      line(2, [x, y + (j * h) / 18, x + w, y + (j * h) / 18], blue, 16);
    add(2, "Arrow", {
      points: [x + w * 0.45, y + h * 0.85, x + w * 0.45, y + h * 0.12],
      stroke: ink,
      strokeWidth: 25,
      pointerLength: 140,
      pointerWidth: 110,
      fill: ink,
    });
  }
  if (kind === "lift") {
    line(2, [x, y, x + w, y + h], blue);
    line(2, [x + w, y, x, y + h], blue);
  }
  if (kind === "balcony") {
    for (let i = x + 130; i < x + w - 100; i += 140)
      line(2, [i, y + c.wall / 2, i, y + h - c.wall / 2], "#95a9bb", 7);
    line(
      2,
      [
        x + 140,
        y + 100,
        x + 140,
        y + h - 100,
        x + w - 140,
        y + h - 100,
        x + w - 140,
        y + 100,
      ],
      blue,
      22,
    );
  }
}
function wall(p, w) {
  const { x, y, vertical: v, span } = w;
  let off = 0;
  const t = p.config.wall;
  const stroke = (start, end) => {
    for (const interior of [true, false]) {
      if (!interior) {
        for (const d of [-t/2, t/2])
          line(2, v ? [x+d, y+start, x+d, y+end] : [x+start, y+d, x+end, y+d],
            blue, 18, {name: "blueprint", lineCap: "butt"});
        continue;
      }
      line(
        2,
        v ? [x, y + start, x, y + end] : [x + start, y, x + end, y],
        interior ? p.wallColor : ink,
        t,
        {
          lineCap: "butt",
          name: interior ? "interior" : "blueprint",
          ...(interior
            ? {
                shadowColor: "#392716",
                shadowBlur: 6,
                shadowOpacity: 0.44,
                shadowOffset: { x: 36, y: 54 },
              }
            : {}),
        },
      );
    }
  };
  const openings = p.plan.openings
    .filter((o) => o.wall === w.id)
    .sort((a, b) => a.x + a.y - b.x - b.y);
  off = -t / 2;
  for (const o of openings) {
    const start = o.x + o.y - x - y;
    stroke(off, start);
    off = start + o.span;
  }
  stroke(off, span + t / 2);
}
function opening(o, c) {
  const { x, y, vertical: v, span: s, side: d, kind } = o;
  const map = (a, b) => (v ? [x + b, y + a] : [x + a, y + b]);
  const draw = (a, b, u, z, color, width) =>
    line(3, [...map(a, b), ...map(u, z)], color, width);
  if (kind === "window") {
    draw(0, 0, s, 0, "#e2f2ff", c.wall * 1.34);
    for (const y of [-0.57, 0, 0.57])
      draw(0, c.wall * y, s, c.wall * y, glass, y ? 22 : 15);
    for (const x of [0, 80, s / 2, s - 80, s])
      draw(x, -c.wall * 0.6, x, c.wall * 0.6, glass, 22);
  } else if (kind !== "passage") {
    const pts = [];
    for (let i = 0; i <= 32; i++) {
      const rad = (Math.PI * i) / 64;
      pts.push(...map(Math.cos(rad) * s, Math.sin(rad) * s * d));
    }
    line(3, pts, blue, 17);
    draw(0, 0, 0, s * d, ink, 42);
    draw(37, 0, 37, s * d, blue, 16);
    draw(0, s * d, 37, s * d, ink, 22);
    for (const n of [0, s]) draw(n, -c.wall / 2, n, c.wall / 2, ink, 35);
    if (kind === "entry")
      add(5, "Line", {
        points: [
          ...map(s / 2, -d * 155),
          ...map(s / 2 - 107, -d * 345),
          ...map(s / 2 + 107, -d * 345),
        ],
        closed: true,
        fill: ink,
      });
  }
}
function dimension(p, start, end, t, v, size, overall = false) {
  const map = (k, o) => (v ? [t + o, k] : [k, t + o]);
  const mid = (start + end) / 2,
    color = overall ? ink : blue;
  line(5, [...map(start - 85, 0), ...map(end + 85, 0)], color, 13);
  for (const k of [start, end]) {
    line(5, [...map(k, -90), ...map(k, overall ? 100 : 230)], color, 11);
    line(5, [...map(k - 60, 58), ...map(k + 60, -58)], color, 20);
  }
  label(length(end - start, p.unit), ...map(mid, -size * 0.74), size, color, {
    rotation: v ? -90 : 0,
    fontStyle: overall ? "bold" : "normal",
  });
}
function dimensions(p, u, exporting) {
  const { w, h, facing } = p.config;
  const size = Math.min(242 * u, Math.min(w, h) * 0.045);
  const m = size * 1.65;
  for (const r of p.plan.rooms) {
    if (!r.y) dimension(p, r.x, r.x + r.w, -m, false, size * 0.87);
    if (!r.x) dimension(p, r.y, r.y + r.h, -m, true, size * 0.87);
  }
  dimension(p, 0, w, h + m + size * 1.3, false, size * 1.07, true);
  dimension(p, 0, h, w + m + size * 1.3, true, size * 1.07, true);
  if (!exporting) {
    view.north = null;
    return;
  }
  let cx = w + size * (facing === "East" ? 1.23 : 1.75),
    cy = -size * 3.14;
  const a = 180 - 45 * bearings.indexOf(facing);
  view.north = { x: cx, y: cy, radius: size * 1.55 };
  const compass = add(5, "Group", { x: cx, y: cy, rotation: a });
  compass.add(
    new Konva.Circle({ radius: size * 1.36, stroke: blue, strokeWidth: 13 }),
  );
  compass.add(
    new Konva.Line({
      points: [
        0,
        -size * 1.13,
        -size * 0.62,
        size * 0.88,
        0,
        size * 0.54,
        size * 0.62,
        size * 0.88,
      ],
      closed: true,
      stroke: ink,
      fill: ink,
      strokeWidth: 12,
    }),
  );
  compass.add(
    new Konva.Line({
      points: [0, -size * 0.87, 0, size * 0.48, size * 0.49, size * 0.76],
      closed: true,
      fill: "#fff",
    }),
  );
  label(
    "N",
    cx + Math.sin((a * Math.PI) / 180) * size * 2.08,
    cy - Math.cos((a * Math.PI) / 180) * size * 2.08,
    size * 0.96,
    ink,
    { fontStyle: "bold" },
  );
  if (exporting)
    label(
      p.name +
        "   •   " +
        $("floor").selectedOptions[0].text +
        "   •   " +
        area(p.config, p.unit) +
        "   •   Concept only, verify professionally",
      w / 2,
      h + size * 5.5,
      size * 0.86,
      ink,
    );
}
function roomLabel(p, r, u) {
  const code = view.display.short && ({master:"M.BED",bed:"BED 2",bed3:"BED 3",living:"HALL",bath:"TOIL",attached:"A.TOIL",kitchen:"KIT"})[r.kind];
  const name = code || (
    r.kind === "parking" && p.floor > 0 ? "Terrace" : r.name
  ).toUpperCase();
  const dims = length(r.w, p.unit) + " × " + length(r.h, p.unit);
  const size = Math.min(
    u * 230,
    (r.w - 260) / Math.max(0.66 * name.length, 0.5 * dims.length),
    r.h * 0.18,
  );
  let x = r.x + r.w / 2,
    y = r.y + r.h / 2;
  const defaultY = {
    master: 0.64,
    bed: 0.62,
    bed3: 0.64,
    kitchen: 0.6,
    bath: 0.67,
    dining: 0.78,
    pooja: 0.68,
    balcony: 0.68,
    living: 0.34,
  };
  y = r.y + r.h * (defaultY[r.kind] || 0.5);
  for (const interior of [false, true]) {
    const style = {
      name: interior ? "interior" : "blueprint",
      stroke: interior ? "#f9f4ecd6" : dark ? "#202b40ec" : "#ffffffec",
      strokeWidth: size * 0.28,
      fillAfterStrokeEnabled: true,
      lineJoin: "round",
    };
    if(view.display.names) label(name, x, y - size * 1.08, size, interior ? "#282520" : ink, {
      fontStyle: "bold",
      letterSpacing: size * 0.02,
      ...style,
    });
    if(view.display.internal) label(
      dims,
      x,
      y + size * 0.05,
      size * 0.9,
      interior ? "#33302c" : blue,
      style,
    );
    if(view.display.areas) label(area(r,p.unit), x, y+size*1.1, size*.78, interior ? "#33302c" : blue, style);
  }
}
let current, callbacks, transformer, dark;
export function draw(p, events, exporting = false) {
  dark = view.dark && !exporting;
  ink = dark ? "#dce6ff" : "#203651";
  blue = dark ? "#aec6f5" : "#43648b";
  current = p;
  callbacks = events;
  for (const g of layers.slice(1)) g.destroyChildren();
  const c = p.config;
  setView(c, () => draw(current, callbacks));
  const u = Math.min(2, Math.max(0.65, Math.sqrt((c.w * c.h) / 111483648)));
  for (const r of p.plan.rooms) {
    const common = { x: r.x, y: r.y, width: r.w, height: r.h };
    const tile = texture(p.finishes[r.id] || "marble");
    for (const interior of [true, false]) {
      const floor = add(1, "Rect", {
        ...common,
        fill: interior && p.roomPaint?.[r.id] || (dark ? "#202b40" : "#fff"),
        name: interior ? "interior" : "blueprint",
        ...(interior
          ? {
              fillPatternImage: p.roomPaint?.[r.id] ? undefined : tile,
              fillPriority: "pattern",
              fillPatternScale: { x: 5, y: 5 },
            }
          : {}),
      });
      floor.on("click tap", () => view.interior && !view.pan && events.room(r));
    }
    architecturalDetails(r, c);
    roomLabel(p, r, u);
  }
  for (const w of p.plan.walls) wall(p, w);
  for (const o of p.plan.openings) opening(o, c);
  if (!p.free && exporting) dimensions(p, u, exporting);
  transformer = add(6, "Transformer", {
    rotateAnchorOffset: 25,
    anchorSize: 8,
    anchorCornerRadius: 2,
    anchorStroke: violet,
    borderStroke: violet,
    flipEnabled: false,
    keepRatio: false,
    rotationSnaps: [0, 90, 180, 270],
    rotationSnapTolerance: 4,
  });
  for (const i of p.items) object(i, p, events);
  if (view.selected && view.interior) selectItem(view.selected);
  if (!exporting) highlight(p);
  mode(view.interior);
  layers[5].visible(view.dimensions);
  position();
}
export function selectItem(id) {
  view.selected = id;
  const node = layers[4].getChildren().find((n) => n.id() === id);
  transformer.nodes(node ? [node] : []);
}
function object(i, p, events) {
  const attrs = {
    x: i.x,
    y: i.y,
    rotation: i.rotation,
    scaleX: i.flipX ? -1 : 1,
    scaleY: i.flipY ? -1 : 1,
  };
  const img = { width: i.w, height: i.h, offsetX: i.w / 2, offsetY: i.h / 2 };
  add(1, "Image", {
    ...attrs,
    ...img,
    name: "blueprint",
    image: images[i.asset + "-line"],
    opacity: dark ? 0.48 : 1,
    listening: false,
  });
  const node = add(4, "Group", { ...attrs, id: i.id, draggable: true });
  node.add(
    new Konva.Image({
      ...img,
      image: images[i.asset],
      shadowColor: "#281c12",
      shadowBlur: 5,
      shadowOffset: { x: 24, y: 48 },
      shadowOpacity: 0.34,
    }),
  );
  if (i.color)
    node.add(
      new Konva.Image({
        ...img,
        image: images[i.asset],
        filters: [Konva.Filters.RGBA],
        opacity: 0.45,
        listening: false,
      }),
    );
  if (i.color) {
    const tint = node.getChildren()[1];
    tint.red(parseInt(i.color.slice(1, 3), 16));
    tint.green(parseInt(i.color.slice(3, 5), 16));
    tint.blue(parseInt(i.color.slice(5, 7), 16));
    tint.alpha(0.85);
    tint.cache({ pixelRatio: Math.min(1, 560 / i.w) });
  }
  node.on("pointerdown", () => {
    node.draggable(!view.pan);
    if (!view.pan) {
      selectItem(i.id);
      events.select(i);
    }
  });
  function target() {
    return p.plan.rooms.find(
      (r) =>
        node.x() >= r.x &&
        node.x() < r.x + r.w &&
        node.y() >= r.y &&
        node.y() < r.y + r.h,
    );
  }
  node.on("dragmove", () => {
    const r = target();
    let { x, y } = node.position();
    if (view.snap) {
      x = Math.round(x / 100) * 100;
      y = Math.round(y / 100) * 100;
    }
    if (r && view.wallSnap) {
      const a = (i.rotation * Math.PI) / 180,
        cos = Math.abs(Math.cos(a)),
        sin = Math.abs(Math.sin(a));
      const dx = Math.ceil((i.w * cos + i.h * sin + p.config.wall) / 2) + 12,
        dy = Math.ceil((i.h * cos + i.w * sin + p.config.wall) / 2) + 12;
      for (const edge of [r.x + dx, r.x + r.w - dx])
        if (Math.abs(x - edge) < 120) x = edge;
      for (const edge of [r.y + dy, r.y + r.h - dy])
        if (Math.abs(y - edge) < 120) y = edge;
    }
    node.position({ x, y });
    layers[7].destroyChildren();
    if (!r || !within(node, r, p.config.wall / 2))
      add(7, "Rect", {
        ...node.getClientRect({ relativeTo: layers[4], skipShadow: true }),
        stroke: "#df4552",
        strokeWidth: 45,
      });
  });
  node.on("dragmove transform", () => {
    if (view.selected !== i.id) return;
    const values = {
      ix: node.x(),
      iy: node.y(),
      iw: i.w * Math.abs(node.scaleX()),
      ih: i.h * Math.abs(node.scaleY()),
    };
    for (const [id, mm] of Object.entries(values)) {
      if ($(id)) $(id).value = +(mm / factors[p.unit]).toFixed(3);
    }
    if ($("angle"))
      $("angle").value = +(((node.rotation() % 360) + 360) % 360).toFixed(2);
  });
  node.on("dragend transformend", () => {
    layers[7].destroyChildren();
    const sc = node.scale();
    events.edit({
      ...i,
      room: target()?.id || i.room,
      x: Math.round(node.x()),
      y: Math.round(node.y()),
      rotation: +(((node.rotation() % 360) + 360) % 360).toFixed(2),
      w: Math.round(i.w * Math.abs(sc.x)),
      h: Math.round(i.h * Math.abs(sc.y)),
      flipX: sc.x < 0,
      flipY: sc.y < 0,
    });
  });
}
function within(n, r, m) {
  const b = n.getClientRect({ relativeTo: layers[4], skipShadow: true });
  return (
    b.x >= r.x + m &&
    b.y >= r.y + m &&
    b.x + b.width <= r.x + r.w - m &&
    b.y + b.height <= r.y + r.h - m
  );
}
export function snapshot(p, interior) {
  const old = { ...view },
    dims = stage.size();
  try {
    const { w, h } = p.config,
      pad = Math.max(1800, Math.min(3700, Math.sqrt(w * h) * 0.17)),
      ratio = Math.min(3200 / (w + pad * 2), 4500 / (h + pad * 2));
    stage.size({
      width: Math.ceil((w + pad * 2) * ratio),
      height: Math.ceil((h + pad * 2) * ratio),
    });
    Object.assign(view, {
      interior,
      grid: false,
      selected: null,
      dimensions: true,
    });
    draw(p, callbacks, true);
    for (const g of layers.slice(1))
      g.setAttrs({
        x: pad * ratio,
        y: pad * ratio,
        scaleX: ratio,
        scaleY: ratio,
      });
    add(0, "Rect", {
      x: 0,
      y: 0,
      width: stage.width(),
      height: stage.height(),
      fill: "#fff",
    });
    stage.draw();
    return stage.toDataURL({ pixelRatio: 1 });
  } finally {
    Object.assign(view, old);
    stage.size(dims);
    draw(p, callbacks);
  }
}
