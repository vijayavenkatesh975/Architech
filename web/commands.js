import { bearings } from "./architecture.js";
import { facing } from "./planning.js";
import { view } from "./canvas.js";

// Resolve precise, reversible requests locally, including when Gemini is disabled.
export function command(text, p, d, a, online=false) {
  const s = text.toLowerCase().replaceAll("-", " ").trim().replace(/[.?!]+$/, "");
  const rooms = p.free
    ? p.drawing.filter((i) => i.kind === "room")
    : p.plan.rooms;
  const sel = p.free
    ? d.selected()[0]
    : p.plan.rooms.find((r) => r.id === view.arch?.id);
  const match = s.match(/bedroom\s*(\d)|master|second bedroom|first bedroom/);
  const bedrooms = rooms.filter((i) =>
    ["master", "bed", "bed3"].includes(i.role || i.kind),
  );
  let room = match
    ? bedrooms[(Number(match[1]) || (/second/.test(match[0]) ? 2 : 1)) - 1]
    : sel;
  if (/attached bath|en suite|ensuite|dressing room|storage room/.test(s)) {
    const remove = /remove|delete|merge/.test(s);
    if (remove && room?.parent) room = rooms.find((i) => i.id === room.parent);
    if (remove && !room) {
      const parents = rooms.filter((i) => i.parent);
      if (parents.length === 1)
        room = rooms.find((i) => i.id === parents[0].parent);
    }
    if (!room || !(room.kind === "room" || room.name))
      a.toast("Select the parent room or name the bedroom number.");
    else if (remove) {
      if (!p.drawing.some((i) => i.parent === room.id))
        a.toast("Choose a room with a subdivision.");
      else if (confirm("Merge the attached room back into " + room.label + "?"))
        a.divide(p, { room: room.id, merge: true });
    } else
      a.split(
        room.id,
        /dressing/.test(s)
          ? "dressing"
          : /storage/.test(s)
            ? "storage"
            : "attached",
      );
    return true;
  }
  const direction =
    bearings.find(
      (b) =>
        s.replaceAll(" ", "").endsWith(b.toLowerCase()) &&
        !["North", "South", "East", "West"].includes(b),
    ) ||
    bearings.find((b) => s.replace(/[.?!]$/, "").endsWith(b.toLowerCase()));
  if (
    direction &&
    /rotate|face|facing/.test(s) &&
    /bed\b|sofa|sink|stove|toilet|chair|desk/.test(s)
  ) {
    const list = p.free ? p.drawing.filter((i) => i.kind === "asset") : p.items;
    const key = s.match(/bed\b|sofa|sink|stove|toilet|chair|desk/)[0];
    const matches = list.filter((i) =>
      key === "bed"
        ? ["single", "double", "queen", "king"].includes(i.asset)
        : i.asset === (key === "toilet" ? "wc" : key),
    );
    const item =
      matches.find((i) => i.id === (p.free ? sel?.id : view.selected)) ||
      (matches.length === 1 ? matches[0] : null);
    if (!item) a.toast("Select one matching item first.");
    else {
      const rotation =
        (360 +
          45 *
            (bearings.indexOf(direction) -
              bearings.indexOf(facing(p, { ...item, rotation: 0 })))) %
        360;
      if (p.free) {
        d.choose(item.id);
        d.field("rotation", rotation);
      } else a.edit({ ...item, rotation });
    }
    return true;
  }
  if (
    !p.free &&
    /kitchen/.test(s) &&
    /width|wider/.test(s) &&
    /increase|wider/.test(s)
  ) {
    const n = s.match(
      /(one|two|three|\d+(?:\.\d+)?)\s*(feet|ft|foot|cm|inches|metres|meters)\b/,
    );
    const r = rooms.find((i) => i.kind === "kitchen");
    if (r && n) {
      const mm = Math.round(
        ({ one: 1, two: 2, three: 3 }[n[1]] || Number(n[1])) *
          ({ cm: 10, inches: 25.4, metres: 1000, meters: 1000 }[n[2]] || 304.8),
      );
      if (
        confirm(
          "Increase kitchen width by " + mm + " mm and adjust adjoining rooms?",
        )
      )
        a.apply({ kind: "room", id: r.id, width: r.w + mm });
      return true;
    }
  }
  if (p.free && /park|car|motorcycle/.test(s)) {
    const lots = p.drawing.filter((o) => o.kind === "parking");
    const lot =
      sel?.kind === "parking" ? sel : lots.length === 1 ? lots[0] : null;
    if (!lot) a.toast("Draw or select the parking area first.");
    else if (confirm("Arrange vehicles and reserve a clear access aisle?"))
      a.park(lot.id, /bike|motorcycle/.test(s)?"bike":/suv/.test(s) ? "suv" : "car", /two|2/.test(s) ? 2 : 0);
    return true;
  }
  if (p.free) {
    if (/furnish|interiors/.test(s)) a.arrange("");
    else if(online)return false;
    else
      a.toast(
        "In Draw, select a room and ask to add an attached bathroom, merge it, furnish rooms or rotate a selected item.",
      );
    return true;
  }
  return false;
}
