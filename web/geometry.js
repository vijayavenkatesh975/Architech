import { area, length, view } from "./canvas.js";
import { site } from "./planning.js";
const rad = (d) => (d * Math.PI) / 180;
const delta = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);
export const isWall = (o) => ["wall", "partition"].includes(o.kind);
export const portal = (o) =>
  ["entry", "door", "window", "passage"].includes(o.kind);
function project(w, p) {
  const a = rad(w.rotation),
    c = Math.cos(a),
    s = Math.sin(a);
  const pos = (p.x - w.x) * c + (p.y - w.y) * s;
  const t = Math.max(-w.w / 2, Math.min(w.w / 2, pos));
  return { x: Math.round(w.x + c * t), y: Math.round(w.y + s * t), t };
}
export function magnet(p, q, limit) {
  let best = q;
  if (view.wallSnap)
    for (const w of p.drawing.filter(isWall)) {
      const pt = project(w, q),
        a = rad(w.rotation);
      for (const j of [1, -1, 0]) {
        const end = j
          ? {
              x: w.x + (j * Math.cos(a) * w.w) / 2,
              y: w.y + (j * Math.sin(a) * w.w) / 2,
            }
          : pt;
        const dist = delta(end, q);
        if (dist < limit) {
          limit = j ? 0 : dist;
          best = end;
        }
      }
    }
  return { x: Math.round(best.x), y: Math.round(best.y) };
}
export function bindWalls(p, next) {
  const walls = next.drawing.filter(isWall);
  const old = new Map(p.drawing.map((o) => [o.id, o]));
  const spans = new Map();
  return next.drawing.map((o) => {
    if (!portal(o) || o.parent) return o;
    const before = old.get(o.id);
    const changed =
      !before ||
      o.x !== before.x ||
      o.y !== before.y ||
      o.w !== before.w ||
      o.kind !== before.kind;
    if (!changed && !o.wallId) return o;
    let wall = walls.find((w) => w.id === o.wallId);
    if (changed) {
      wall = walls
        .filter(
          (w) => w.w >= o.w && delta(project(w, o), o) < Math.max(350, w.h),
        )
        .sort((a, b) => delta(project(a, o), o) - delta(project(b, o), o))[0];
    }
    if (!wall || wall.w < o.w)
      throw Error(
        "Place the opening on a long enough wall. Remove its openings before deleting a wall.",
      );
    const prev = old.get(wall.id);
    const t =
      !changed && prev
        ? (project(prev, before).t * wall.w) / prev.w
        : project(wall, o).t;
    const offset = Math.sign(t) * Math.min(Math.abs(t), (wall.w - o.w) / 2);
    const entries = spans.get(wall.id) || [];
    if (
      entries.some(([x, width]) => Math.abs(x - offset) < (width + o.w) / 2 - 1)
    )
      throw Error("Openings overlap. Move the door or window along the wall.");
    entries.push([offset, o.w]);
    spans.set(wall.id, entries);
    const angle = rad(wall.rotation);
    const result = {
      ...o,
      x: Math.round(wall.x + offset * Math.cos(angle)),
      y: Math.round(wall.y + offset * Math.sin(angle)),
      rotation: wall.rotation,
      h: wall.h,
      wallId: wall.id,
    };
    if (
      o.fixed &&
      (result.x !== o.x || result.y !== o.y || result.rotation !== o.rotation)
    )
      throw Error("Unlock the opening before moving its wall.");
    return result;
  });
}
export function metrics(p, o) {
  const u = p.unit,
    m = site(p.config);
  const dist = Math.min(
    o.x + m.left,
    p.config.plotW - o.x - m.left,
    o.y + m.rear,
    p.config.plotH - o.y - m.rear,
  );
  const nearest = Math.min(
    ...p.drawing
      .filter((w) => w.id !== o.id && isWall(w))
      .map((w) => delta(project(w, o), o)),
  );
  return (
    length(o.w, u) +
    " × " +
    length(o.h, u) +
    (o.kind === "room" ? " · " + area(o, u) : "") +
    " · " +
    Math.round(o.rotation) +
    "° · centre to plot " +
    length(dist, u) +
    (isFinite(nearest) ? " · wall " + length(nearest, u) : "")
  );
}
export function polygon(points) {
  if (points.length < 3) throw Error("Mark at least three corners.");
  const xs = points.map((q) => q.x),
    ys = points.map((q) => q.y);
  const l = Math.min(...xs),
    t = Math.min(...ys),
    w = Math.max(...xs) - l,
    h = Math.max(...ys) - t;
  const cross = (a, b, c) =>
    (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  const n = points.length;
  for (let i = 0; i < n; i++)
    for (let j = i + 1; j < n; j++) {
      const a = points[i],
        b = points[(i + 1) % n],
        c = points[j],
        d = points[(j + 1) % n];
      if (
        cross(a, b, c) * cross(a, b, d) < 0 &&
        cross(c, d, a) * cross(c, d, b) < 0
      )
        throw Error("Edges cross. Press Esc and trace the outline in order.");
    }
  if (!w || !h) throw Error("Choose a wider outline.");
  return {
    x: Math.round(l + w / 2),
    y: Math.round(t + h / 2),
    w,
    h,
    points: points.map((q) => [q.x - l, q.y - t]),
  };
}
export function advance(p, objects) {
  // Resize rectangular neighbours sharing an entire edge, keeping the opposite edge fixed.
  const old = p.drawing;
  // A sliding full-length divider changes the two clear spans, not the outer footprint.
  const changed = objects.filter((o, i) => o !== old[i]);
  if (changed.length === 1 && isWall(changed[0])) {
    const wall = changed[0], before = old.find(o => o.id === wall.id);
    if (!before || wall.rotation !== before.rotation || wall.rotation % 90 ||
        wall.w !== before.w || wall.h !== before.h) return objects;
    const vertical = wall.rotation % 180 !== 0;
    const [axis, size, along, span] = vertical ? ["x","w","y","h"] : ["y","h","x","w"];
    const shift = wall[axis] - before[axis];
    if (!shift) return objects;
    const neighbours = old.filter(o => o.kind === "room" && !o.rotation &&
      Math.abs(o[span] - wall.w) <= 2 && Math.abs(o[along] - before[along]) <= 2 &&
      [0, wall.h / 2].some(gap => Math.abs(Math.abs(o[axis] - before[axis]) - o[size]/2 - gap) <= 2));
    if (neighbours.length !== 2 || (neighbours[0][axis]-before[axis]) * (neighbours[1][axis]-before[axis]) >= 0)
      return objects;
    if (wall[along] !== before[along]) wall[along] = before[along];
    return objects.map(o => {
      if (!neighbours.includes(o)) return o;
      const width = o[size] + Math.sign(before[axis] - o[axis]) * shift;
      if (width < 900 || o.fixed || o.parent || o.points?.length || old.some(c => c.parent === o.id))
        throw Error("The shared wall needs two unlocked rectangular rooms with at least 900 mm clear.");
      return {...o, [size]: width, [axis]: Math.round(o[axis] + shift / 2)};
    });
  }
  const moving = objects.filter((o, i) => o !== old[i] && o.kind === "room");
  if (moving.length !== 1) return objects;
  const r = moving[0],
    prev = old.find((x) => x.id === r.id);
  if (!prev || prev.rotation || r.rotation || r.points?.length) return objects;
  for (const axis of ["x", "y"]) {
    const k = axis === "x" ? "w" : "h",
      other = k === "w" ? "h" : "w",
      coord = axis === "x" ? "y" : "x";
    if (prev[k] === r[k]) continue;
    for (const sign of [-1, 1]) {
      const edge = prev[axis] + (sign * prev[k]) / 2,
        shift = r[axis] + (sign * r[k]) / 2 - edge;
      if (Math.abs(shift) < 1) continue;
      objects = objects.map((o) => {
        if (
          isWall(o) &&
          o.rotation % 180 === (axis === "x" ? 90 : 0) &&
          Math.abs(o[axis] - edge) < 2 &&
          Math.abs(o[coord] - prev[coord]) < 2 &&
          Math.abs(o.w - prev[other]) < 2
        ) {
          if (o.fixed || o.parent) throw Error("This wall is locked.");
          return { ...o, [axis]: Math.round(o[axis] + shift) };
        }
        if (
          o.kind !== "room" ||
          o.rotation ||
          o.id === r.id ||
          o[other] !== prev[other] ||
          o[coord] !== prev[coord] ||
          Math.abs(o[axis] - (sign * o[k]) / 2 - edge) > 1
        )
          return o;
        if (
          o.fixed ||
          o.parent ||
          o.points?.length ||
          o[k] - sign * shift < 900
        )
          throw Error("The neighbouring room is locked or too small.");
        return {
          ...o,
          [axis]: Math.round(o[axis] + shift / 2),
          [k]: Math.round(o[k] - sign * shift),
        };
      });
    }
  }
  return objects;
}
