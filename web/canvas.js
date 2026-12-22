// All geometry is drawn in model millimetres. Only the groups carry the view transform.
export const $ = (id) => document.getElementById(id);
export const factors = { ft: 304.8, in: 25.4, m: 1000, cm: 10 };
export function length(mm, unit) {
  if (unit === "ft") {
    if (mm < 0) return "−" + length(-mm, unit);
    const halves = Math.round(mm / 12.7);
    const n = Math.floor(halves / 2);
    return Math.floor(n / 12) + "′ " + (n % 12) + (halves % 2 ? "½" : "") + "″";
  }
  return +(mm / factors[unit]).toFixed(2) + " " + unit;
}
export function squareMM(c) {
  if (!c.points?.length) return c.w * c.h;
  return (
    Math.abs(
      c.points.reduce((sum, [x, y], i) => {
        const [a, b] = c.points[(i + 1) % c.points.length];
        return sum + x * b - y * a;
      }, 0),
    ) / 2
  );
}
export function area(c, u) {
  const metric = ["m", "cm"].includes(u);
  return (
    (squareMM(c) / (metric ? 1e6 : 92903.04)).toLocaleString("en-US", {
      maximumFractionDigits: metric ? 2 : 1,
    }) + (metric ? " m²" : " sq ft")
  );
}
const display={overall:true,internal:true,areas:true,names:true,openings:true,setbacks:true,furniture:true,compass:true,short:false,edges:false,thickness:false};
try {Object.assign(display,JSON.parse(localStorage.getItem("architech-display")||"{}"))} catch {}
export const view = {
  display,
  zoom: 1,
  x: 0,
  y: 0,
  pan: false,
  dimensions: true,
  grid: true,
  snap: false,
  wallSnap: true,
  interior: false,
  selected: null,
  arch: null,
};
export const stage = new Konva.Stage({ container: "stage" });
Konva.showWarnings = false; // Eight purpose-specific layers, also used for clean export.
export const layers = Array.from({ length: 8 }, (_, i) => {
  const layer = new Konva.Layer({ listening: [1, 4, 6].includes(i) });
  stage.add(layer);
  const g = new Konva.Group();
  layer.add(g);
  return g;
});
export const add = (n, type, props) => {
  const obj = new Konva[type](props);
  layers[n].add(obj);
  return obj;
};
export function zoom(z, p) {
  const prev = view.zoom;
  view.zoom = Math.max(0.4, Math.min(5, z));
  if (p) {
    view.x += (p.x - stage.width() / 2 - view.x) * (1 - view.zoom / prev);
    view.y += (p.y - stage.height() / 2 - view.y) * (1 - view.zoom / prev);
  }
  position();
}
export function fit() {
  view.x = view.y = 0;
  zoom(1);
}
let config, redraw;
export function scale(c, w, h) {
  const tiny = w < 650;
  return Math.min(
    (w - (tiny ? 68 : 116)) / Math.max(c.w, c.plotW),
    (h - (tiny ? 280 : 202)) / Math.max(c.h, c.plotH),
  );
}
export function position() {
  if (!config) return;
  const w = stage.width(),
    h = stage.height(),
    s = Math.max(0.003, scale(config, w, h)) * view.zoom;
  const x =
      (w - config.plotW * s) / 2 +
      (config.margins?.left ?? config.setback) * s +
      view.x,
    y =
      (h - config.plotH * s) / 2 +
      (config.margins?.rear ?? config.setback) * s +
      view.y;
  for (const g of layers.slice(1)) g.setAttrs({ x, y, scaleX: s, scaleY: s });
  $("percent").textContent = Math.round(view.zoom * 100) + "%";
  layers[0].destroyChildren();
  if (view.grid && view.cad && !view.blueprint && !view.interior) {
    let step = 500 * s;
    while (step < 11) step *= 2;
    add(0, "Shape", {
      sceneFunc(ctx) {
        ctx.fillStyle = view.dark ? "#3b455e" : "#ced4e1";
        for (let i = x % step; i < w; i += step)
          for (let j = y % step; j < h; j += step)
            ctx.fillRect(Math.round(i), Math.round(j), 1.45, 1.45);
      },
    });
  }
  stage.batchDraw();
  view.onPosition?.();
}
export function setView(c, render) {
  config = c;
  redraw = render;
  position();
}
export function mode(active) {
  view.interior = active;
  layers[4].visible(active && view.display.furniture);
  layers[6].visible(true);
  layers[7].visible(active);
  for (const layer of layers)
    for (const group of layer.find(".blueprint")) group.visible(!active);
  for (const layer of layers)
    for (const group of layer.find(".interior")) group.visible(active);
}
export function toolbar() {
  for (const [id, flag] of Object.entries({
    grid: "grid",
    measure: "dimensions",
    snap: "snap",
    pan: "pan",
    select: "pan",
  })) {
    $(id).classList.toggle("active", id === "select" ? !view.pan : view[flag]);
    $(id).onclick = () => {
      view[flag] = flag === "pan" ? id === "pan" : !view[flag];
      if (id === "measure") layers[5].visible(view.dimensions);
      if (id === "measure") view.onLayers?.();
      toolbar();
      position();
    };
  }
  stage.container().style.cursor = view.pan ? "grab" : "default";
  $("fit").onclick = $("percent").onclick = fit;
  $("plus").onclick = () => zoom(view.zoom * 1.15);
  $("minus").onclick = () => zoom(view.zoom / 1.15);
  $("full").onclick = async () =>
    document.fullscreenElement
      ? document.exitFullscreen()
      : $("workspace").requestFullscreen();
}
let start;
stage.on("wheel", (e) => {
  e.evt.preventDefault();
  zoom(
    view.zoom * (e.evt.deltaY > 0 ? 0.9 : 1.11111),
    stage.getPointerPosition(),
  );
});
stage.on("pointerdown", (e) => {
  if (view.pan || e.target === stage || e.evt.button === 1) {
    const p = stage.getPointerPosition();
    start = { x: p.x - view.x, y: p.y - view.y };
  }
});
stage.on("pointermove", () => {
  if (!start) return;
  const p = stage.getPointerPosition();
  view.x = p.x - start.x;
  view.y = p.y - start.y;
  position();
});
window.addEventListener("pointerup", () => (start = null));
window.addEventListener("pointercancel", () => (start = null));
new ResizeObserver(() => {
  stage.size({
    width: $("stage").clientWidth,
    height: $("stage").clientHeight,
  });
  if (redraw) redraw();
}).observe($("stage"));
toolbar();
