import { $, view, area, fit, mode } from "./canvas.js";
import { draw, preload, selectItem, snapshot } from "./drawing.js";
import {
  settingsPanel,
  focusRoom,
  icon,
  icons,
  esc,
  button,
  units,
} from "./panel.js";

let p,
  analysis,
  assets,
  status,
  id,
  revision,
  timer,
  notice,
  busy = false,
  dirty = false,
  saving = false;
let undo = [],
  redo = [];
const clone = structuredClone;
const dialog = document.querySelector("dialog");
const toggle = (key, on) => document.body.classList.toggle("no" + key, !on);
const visible = (side) => !document.body.classList.contains("no" + side);
function toast(message, error = false) {
  clearTimeout(notice);
  $("toast").classList.toggle("error", error);
  $("toast").textContent = message;
  $("toast").hidden = false;
  notice = setTimeout(() => ($("toast").hidden = true), error ? 6400 : 3400);
}
function modal(title, body) {
  $("dialogBody").innerHTML =
    "<h2>" +
    esc(title) +
    button("close", "x", "", "", "Close") +
    "</h2>" +
    body;
  $("close").onclick = () => dialog.close();
  icons();
  if (!dialog.open) dialog.showModal();
}
dialog.onclick = (e) => {
  if (e.target === dialog) dialog.close();
};
async function api(path, data, method) {
  const res = await fetch("/api/" + path, {
    method: method || (data ? "POST" : "GET"),
    headers: { "Content-Type": "application/json" },
    body: data ? JSON.stringify(data) : undefined,
  });
  const result = await res
    .json()
    .catch(() => ({ detail: "The server could not complete this request." }));
  if (!res.ok) {
    let msg = result.detail;
    if (Array.isArray(msg))
      msg = msg
        .slice(0, 3)
        .map((m) => m.loc.slice(-2).join(" · ") + " — " + m.msg)
        .join("\n");
    throw new Error(msg || "Request failed.");
  }
  return result;
}
function loading(value, msg = "Updating plan…") {
  busy = value;
  $("loading").hidden = !value;
  $("loading").innerHTML = "<span></span>" + esc(msg);
  $("send").disabled = value;
}
async function run(task, msg) {
  if (busy) return;
  loading(true, msg);
  try {
    await task();
  } catch (e) {
    toast(e.message, true);
    if (p) draw(p, actions);
  } finally {
    loading(false);
  }
}
function stash() {
  undo.push({ p, analysis });
  if (undo.length > 45) undo.shift();
  redo = [];
}
function accept(result, save = true) {
  if (save) stash();
  const changed =
    JSON.stringify(p?.plan) !== JSON.stringify(result.project.plan);
  p = result.project;
  analysis = result.vastu;
  if (!p.items.some((i) => i.id === view.selected)) view.selected = null;
  render();
  if (changed) fit();
  if (save) modified();
  if (result.notes?.length) toast(result.notes.slice(0, 4).join("\n"));
}
function commit(next) {
  accept({ project: next, vastu: analysis });
}
function history(back = true) {
  if (busy) return;
  const from = back ? undo : redo,
    to = back ? redo : undo;
  if (!from.length) return;
  to.push({ p, analysis });
  const old = from.pop();
  p = old.p;
  analysis = old.analysis;
  view.selected = null;
  render();
  modified();
}
function edit(mutator) {
  return run(async () => {
    const next = clone(p);
    mutator(next);
    try {
      accept(await api("validate", next));
    } catch (e) {
      panel();
      throw e;
    }
  });
}
function showVastu() {
  const rules = analysis.rules
    .map(
      (r) =>
        '<div class="flex gap-3 items-start py-2 border-b">' +
        icon(r.ok ? "circle-check" : "circle-alert") +
        "<div><strong>" +
        esc(r.name) +
        "</strong> · " +
        r.direction +
        '<p class="copy">' +
        (r.ok ? "Preference satisfied" : "Try " + r.suggestion) +
        "</p></div></div>",
    )
    .join("");
  modal(
    "Vastu preferences" +
      (analysis.score == null ? "" : " · " + analysis.score + "%"),
    '<p class="copy">Optional traditional preferences. The front entrance faces ' +
      p.config.facing +
      ". The road is on the " +
      p.config.road.toLowerCase() +
      " side.</p>" +
      rules +
      '<p class="hint mt-4">Choose Optimize layout in Plan settings to compare template arrangements.</p>',
  );
}
const actions = {
  toast,
  vastu: showVastu,
  lock: () => commit({ ...p, locked: !p.locked }),
  room: (r) => {
    focusRoom(r.id);
    actions.select(null);
    if (!visible("Left")) toggle("Left", true);
    if (!view.interior) $("section-rooms").scrollIntoView({ block: "nearest" });
  },
  select: (i) => {
    if (i) focusRoom(i.room);
    selectItem(i?.id || null);
    panel();
    if (i) $("inputs").scrollTop = 0;
  },
  generate: (config) =>
    run(async () => {
      if (
        config.floors < p.config.floors &&
        !confirm("Remove the upper floor interiors? You can undo this change.")
      )
        return;
      let result = await api("generate", { project: p, config });
      if (
        p.items.length &&
        JSON.stringify(result.project.plan) !== JSON.stringify(p.plan) &&
        !confirm(
          "The new layout will refit the furniture on each storey. You can undo this change.",
        )
      )
        return;
      accept(result);
      if (!result.notes.length)
        toast("Plan generated · " + area(p.config, p.unit));
    }, "Generating floor plan…"),
  furnish: () =>
    run(async () => {
      if (
        p.items.length &&
        view.interior &&
        !confirm(
          "Replace the current furniture with an automatic layout? You can undo this.",
        )
      )
        return;
      const result = await api("furnish", p);
      view.interior = true;
      accept(result);
      if (!result.notes.length) toast(p.items.length + " objects placed");
    }, "Placing furniture…"),
  add: (key, room) =>
    run(async () => {
      const result = await api(
        "add/" + key + "?room=" + encodeURIComponent(room),
        p,
      );
      view.selected = result.project.items.at(-1).id;
      accept(result);
      $("inputs").scrollTop = 0;
    }),
  edit: (i) =>
    edit((n) => {
      n.items[n.items.findIndex((j) => j.id === i.id)] = i;
    }),
  remove: () =>
    edit((n) => (n.items = n.items.filter((i) => i.id !== view.selected))),
  duplicate: (i) =>
    run(async () => {
      const result = await api("duplicate/" + i.id, p);
      view.selected = result.project.items.at(-1).id;
      accept(result);
    }),
  order: (step) =>
    edit((n) => {
      const index = n.items.findIndex((i) => i.id === view.selected);
      const [i] = n.items.splice(index, 1);
      n.items.splice(Math.max(0, index + step), 0, i);
    }),
  finish: (key, material) =>
    edit((n) => {
      for (const r of n.plan.rooms)
        if (!key || key === r.id) n.finishes[r.id] = material;
    }),
  paint: (color) => commit({ ...p, wallColor: color }),
};
function panel() {
  settingsPanel(p, actions);
}
function switchMode(interior) {
  view.selected = null;
  selectItem(null);
  mode(interior);
  controls();
  panel();
  chat();
}
function controls() {
  $("blue").classList.toggle("active", !view.interior);
  $("inside").classList.toggle("active", view.interior);
  $("furnish").hidden = view.interior;
  $("lock").innerHTML = icon(p.locked ? "lock-keyhole" : "lock-keyhole-open");
  $("lock").classList.toggle("active", p.locked);
  $("lock").title = p.locked ? "Unlock architecture" : "Lock architecture";
  $("undo").disabled = !undo.length;
  $("redo").disabled = !redo.length;
  $("name").textContent = p.name;
  $("area").innerHTML = icon("scan-line") + area(p.config, p.unit);
  $("vastuScore").innerHTML =
    icon("compass") +
    "Vastu " +
    (analysis.score == null ? "off" : analysis.score + "%");
  icons();
}
function render() {
  const index = p.floor;
  $("floor").innerHTML = ["Ground floor", "First floor", "Second floor"]
    .slice(0, p.config.floors)
    .map((t, k) => '<option value="' + k + '">' + t + "</option>")
    .join("");
  $("floor").selectedIndex = Math.min(index, p.config.floors - 1);
  controls();
  panel();
  draw(p, actions);
  chat();
}
function settings() {
  modal(
    "Workspace settings",
    '<div class="fields"><label>Measurement units<select id="unit">' +
      Object.entries(units)
        .map(
          ([k, n]) =>
            '<option value="' +
            k +
            '" ' +
            (p.unit === k ? "selected" : "") +
            ">" +
            n +
            "</option>",
        )
        .join("") +
      "</select></label>" +
      '<p class="copy">Measurements use integer millimetres internally. Feet are shown with inches on the plan. Furniture X and Y indicate the centre from the top left.</p>' +
      '<h2>Design assistant</h2><p class="copy">' +
      (status.gemini
        ? "Gemini is enabled. Messages include the current project."
        : "Local commands are active. For general conversation, configure GEMINI_API_KEY on the server and restart Planora.") +
      "</p>" +
      '<p class="copy">Projects use ' +
      esc(status.storage) +
      " storage, associated with this browser cookie. Export JSON for a portable backup.</p></div>",
  );
  $("unit").onchange = () => {
    commit({ ...p, unit: $("unit").value });
    dialog.close();
  };
}
function bind() {
  toggle("Left", innerWidth > 900);
  toggle("Right", innerWidth > 1160);
  for (const side of ["Left", "Right"]) {
    $("hide" + side).onclick = () => toggle(side, false);
    $("show" + side).onclick = () => {
      if (innerWidth <= 900) toggle(side === "Left" ? "Right" : "Left", false);
      toggle(side, true);
    };
  }
  $("floor").onchange = () =>
    run(async () => {
      view.selected = null;
      accept(await api("floor/" + $("floor").value, p));
      toast(
        "Storeys share the architecture. Furniture edits apply to this floor.",
      );
    });
  $("settings").onclick = $("model").onclick = settings;
  $("undo").onclick = () => history();
  $("redo").onclick = () => history(false);
  $("blue").onclick = () => switchMode(false);
  $("inside").onclick = () => switchMode(true);
  $("furnish").onclick = actions.furnish;
  $("lock").onclick = actions.lock;
  $("vastuScore").onclick = showVastu;
  $("save").onclick = () => persist(true);
  $("projectMenu").onclick = projectMenu;
  $("export").onclick = exportMenu;
  $("clearChat").onclick = () => commit({ ...p, chat: [] });
  $("composer").onsubmit = (e) => {
    e.preventDefault();
    send($("prompt").value);
  };
  $("prompt").onkeydown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      $("composer").requestSubmit();
    }
  };
  window.addEventListener("beforeunload", (e) => {
    if (dirty) {
      e.preventDefault();
      e.returnValue = true;
    }
  });
  window.addEventListener("keydown", (e) => {
    if (
      dialog.open ||
      ["TEXTAREA", "INPUT", "SELECT"].includes(e.target.tagName)
    )
      return;
    const k = e.key.toLowerCase();
    if (e.ctrlKey || e.metaKey) {
      if (["y", "z", "s", "d"].includes(k)) e.preventDefault();
      if (k === "s") persist(true);
      if (k === "z" || k === "y") history(k === "z" && !e.shiftKey);
      if (k === "d" && view.selected)
        actions.duplicate(p.items.find((i) => i.id === view.selected));
    } else if (k === "delete" && view.selected) actions.remove();
    else if (k === "escape") actions.select(null);
    else if (["f", "v", "h"].includes(k))
      $({ f: "fit", v: "select", h: "pan" }[k]).click();
  });
}
async function boot() {
  try {
    const [info, library, list] = await Promise.all([
      api("status"),
      api("catalog"),
      api("projects"),
      document.fonts.ready,
    ]);
    assets = library;
    actions.assets = assets;
    status = info;
    const [sample] = await Promise.all([
      api("sample"),
      preload(Object.keys(assets)),
      document.fonts.load("bold 13px Inter"),
    ]);
    bind();
    if (list.length) await openProject(list[0].id);
    else {
      accept(sample, false);
      saved("Sample project");
    }
    loading(false);
  } catch (e) {
    $("loading").textContent = "Could not load studio. " + e.message;
    console.error(e);
  }
}
function saved(msg) {
  $("status").innerHTML = icon("cloud-check") + esc(msg);
  icons();
}
function chat() {
  $("model").innerHTML =
    icon("zap") + (status.gemini ? "Gemini" : "Local commands");
  const suggestions = view.interior
    ? [
        ["rotate-cw", "Rotate the sofa 90°"],
        ["paint-bucket", "Change flooring to marble"],
        ["armchair", "Add a chair"],
        ["lock-keyhole", "Lock the walls"],
      ]
    : [
        ["bed-double", "Make this a 3 BHK"],
        ["bath", "Add an attached bathroom"],
        ["compass", "Check Vastu compatibility"],
        ["armchair", "Generate interiors"],
      ];
  const body = p.chat
    .map((m) => '<div class="bubble ' + m.role + '">' + esc(m.text) + "</div>")
    .join("");
  $("chat").innerHTML =
    body ||
    '<div class="intro"><div class="star">' +
      icon("sparkles") +
      '</div><h3>How can I help?</h3><p>Describe a change to your floor plan or choose a suggestion below.</p></div><div class="eyebrow">Suggested actions</div>' +
      suggestions
        .map(
          ([glyph, text]) =>
            '<button class="suggestion">' +
            icon(glyph) +
            text +
            icon("arrow-up-right") +
            "</button>",
        )
        .join("");
  for (const b of $("chat").querySelectorAll(".suggestion"))
    b.onclick = () => send(b.textContent);
  icons();
  $("chat").scrollTop = body ? $("chat").scrollHeight : 0;
}
function modified() {
  dirty = true;
  saved("Unsaved changes");
  clearTimeout(timer);
  timer = setTimeout(() => persist(), 1200);
}
async function persist(manual = false) {
  clearTimeout(timer);
  if (saving) {
    await saving;
    if (!dirty) return true;
  }
  const data = p;
  saving = (async () => {
    try {
      saved("Saving…");
      const info = await api(
        "projects" + (id ? "/" + id + "?revision=" + revision : ""),
        data,
        id ? "PUT" : "POST",
      );
      id = info.id;
      revision = info.revision;
      dirty = data !== p;
      saved(dirty ? "Unsaved changes" : "All changes saved");
      if (manual) toast("Saved " + info.name);
      return true;
    } catch (e) {
      dirty = true;
      saved("Save failed");
      toast(e.message, true);
      return false;
    } finally {
      saving = false;
    }
  })();
  return saving;
}
async function openProject(key) {
  const obj = await api("projects/" + key);
  const data = await api("validate", obj.project);
  id = key;
  revision = obj.revision;
  dirty = false;
  undo = [];
  redo = [];
  view.selected = null;
  accept(data, false);
  fit();
  saved("All changes saved");
}
function projectMenu() {
  modal(
    p.name,
    [
      ["new", "file-plus", "New project"],
      ["open", "folder-open", "Open project"],
      ["rename", "pencil", "Rename"],
      ["copyProject", "copy", "Duplicate"],
      ["load", "file-up", "Import JSON"],
      ["prefs", "settings", "Settings"],
      ["deleteProject", "trash-2", "Delete project"],
    ]
      .map(([id, g, t]) => button(id, g, t, "menu"))
      .join(""),
  );
  $("prefs").onclick = settings;
  for (const op of ["new", "rename", "copyProject"])
    $(op).onclick = () => {
      const initial = {
        new: "Untitled residence",
        rename: p.name,
        copyProject: p.name + " copy",
      }[op];
      modal(
        $(op).textContent,
        '<form id="naming" class="fields"><label>Project name<input id="newName" required maxlength="80" value="' +
          esc(initial) +
          '"></label><button class="primary">Continue</button></form>',
      );
      $("newName").select();
      $("naming").onsubmit = (e) => {
        e.preventDefault();
        const name = $("newName").value.trim();
        if (!name) return;
        dialog.close();
        run(async () => {
          if (op === "rename") commit({ ...p, name });
          else {
            if (op === "new" && dirty && !(await persist())) return;
            if (saving) await saving;
            const data =
              op === "new"
                ? await api("sample")
                : { project: clone(p), vastu: analysis };
            if (op === "new") {
              data.project.items = [];
              data.project.finishes = {};
              view.interior = false;
            }
            data.project.name = name;
            id = null;
            undo = [];
            redo = [];
            accept(data, false);
          }
          await persist(true);
        });
      };
    };
  $("open").onclick = async () => {
    try {
      const list = await api("projects");
      modal(
        "Open project",
        list.map((d) => button(d.id, "folder", d.name, "menu")).join("") ||
          "<p>No saved projects yet.</p>",
      );
      for (const obj of list)
        $(obj.id).onclick = () => {
          dialog.close();
          run(async () => {
            if (dirty && !(await persist())) return;
            await openProject(obj.id);
          });
        };
    } catch (e) {
      toast(e.message, true);
    }
  };
  $("load").onclick = () => {
    $("import").onchange = () => {
      const file = $("import").files[0];
      if (!file) return;
      dialog.close();
      run(async () => {
        if (file.size > 2000000) throw Error("The project exceeds 2 MB.");
        const data = await api("validate", JSON.parse(await file.text()));
        if (dirty && !(await persist())) return;
        id = null;
        undo = [];
        redo = [];
        accept(data, false);
        await persist(true);
      });
      $("import").value = "";
    };
    $("import").click();
  };
  $("deleteProject").disabled = !id;
  $("deleteProject").onclick = () => {
    if (!confirm("Permanently delete " + p.name + " and its snapshots?"))
      return;
    dialog.close();
    clearTimeout(timer);
    run(async () => {
      if (saving) await saving;
      await api("projects/" + id, null, "DELETE");
      id = null;
      undo = [];
      redo = [];
      dirty = false;
      accept(await api("sample"), false);
      saved("Sample project");
    });
  };
}
function download(url, file) {
  const a = document.createElement("a");
  a.href = url;
  a.download = file;
  a.click();
}
function exportMenu() {
  const options = [
    "Blueprint PNG",
    "Blueprint PDF",
    "Furnished PNG",
    "Furnished PDF",
    "Editable JSON",
  ];
  modal(
    "Export project",
    options
      .map((text, k) =>
        button(
          "out" + k,
          k === 4 ? "braces" : k % 2 ? "file-text" : "image",
          text,
          "menu",
        ),
      )
      .join(""),
  );
  options.forEach(
    (name, k) =>
      ($("out" + k).onclick = () => {
        dialog.close();
        run(async () => {
          if (k === 4) {
            const url = URL.createObjectURL(
              new Blob([JSON.stringify(p, null, 2)], {
                type: "application/json",
              }),
            );
            download(url, p.name + ".json");
            setTimeout(() => URL.revokeObjectURL(url), 5000);
            return;
          }
          if (k >= 2 && !p.items.length)
            throw Error("Generate interiors or place an object first.");
          const data = snapshot(p, k >= 2);
          const title = p.name + " - " + name.split(" ")[0];
          if (k % 2) {
            const { jsPDF } = window.jspdf;
            const pdf = new jsPDF({
              orientation: p.config.w >= p.config.h ? "landscape" : "portrait",
              format: "a3",
            });
            const img = pdf.getImageProperties(data);
            const { pageSize } = pdf.internal;
            const scale = Math.min(
              (pageSize.width - 16) / img.width,
              (pageSize.height - 16) / img.height,
            );
            pdf.addImage(
              data,
              "PNG",
              (pageSize.width - img.width * scale) / 2,
              (pageSize.height - img.height * scale) / 2,
              img.width * scale,
              img.height * scale,
              undefined,
              "FAST",
            );
            pdf.save(title + ".pdf");
          } else download(data, title + ".png");
        }, "Exporting…");
      }),
  );
}
function send(text) {
  text = text.trim();
  if (!text || busy) return;
  $("prompt").value = "";
  run(
    async () => {
      const lines = [...p.chat, { role: "user", text }];
      $("chat").innerHTML += '<div class="bubble user">' + esc(text) + "</div>";
      $("chat").scrollTop = $("chat").scrollHeight;
      try {
        const result = await api("chat", {
          project: p,
          text,
          selected: view.selected,
        });
        const action = result.action;
        if (action === "undo") {
          if (!undo.length)
            throw Error("There are no earlier changes in this session.");
          redo.push({ p, analysis });
          const before = undo.pop();
          result.project = before.p;
          result.vastu = before.analysis;
          result.reply = "Undid the last change.";
        }
        if (
          [
            "add",
            "floor",
            "rotate",
            "opposite",
            "replace",
            "swap",
            "move_washer",
            "face_tv",
            "furnish",
          ].includes(action)
        )
          view.interior = true;
        const changed = JSON.stringify(p) !== JSON.stringify(result.project);
        result.project.chat = [
          ...lines,
          {
            role: status.gemini ? "assistant" : "system",
            text: [result.reply, ...result.notes].join("\n").slice(0, 5900),
          },
        ].slice(-100);
        accept(result, changed && action !== "undo");
        modified();
      } catch (e) {
        p = {
          ...p,
          chat: [
            ...lines,
            { role: "system", text: e.message.slice(0, 3000) },
          ].slice(-100),
        };
        chat();
        modified();
      }
    },
    status.gemini ? "Asking Gemini…" : "Checking your request…",
  );
}
boot();
