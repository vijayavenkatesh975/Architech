import { $, view, area, fit, layers } from "./canvas.js";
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

import {
  bindArchitecture,
  compassDialog,
  inspector,
  syncInspector,
} from "./architecture.js";
import { createDraft } from "./draft.js";
import { vector, rasterize } from "./symbols.js";
import { splitForm, zonesButton, freeCopy } from "./planning.js";
let draft;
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
  dialog.classList.remove("wide");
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
import { bindGuide, vehicles, surfaceCommand, suggest } from "./guide.js";
import { localProjects } from "./storage.js";
async function api(path, data, method) {
  if (path === "projects" || path.startsWith("projects/"))
    return localProjects(path, data, method);
  const res = await fetch(
    "/api/" + path,
    data instanceof FormData
      ? { method: "POST", body: data }
      : {
          method: method || (data ? "POST" : "GET"),
          headers: { "Content-Type": "application/json" },
          body: data ? JSON.stringify(data) : undefined,
        },
  );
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
  $("send").disabled = value || !!(p?.free && !p.drawing.length);
}
async function run(task, msg) {
  if (busy) return;
  loading(true, msg);
  try {
    await task();
  } catch (e) {
    toast(e.message, true);
    if (p) {
      panel();
      draw(p, actions);
    }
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
  if (save) { stash(); if (p?.finalized && result.project.finalized) result.project.finalized=false; }
  if (!save && p?.name !== result.project.name) view.arch = null;
  const changed =
    p?.config.w !== result.project.config.w ||
    p?.config.h !== result.project.config.h;
  cancelPreview();
  if (view.arch) {
    const list =
      result.project.plan[
        view.arch.kind === "room"
          ? "rooms"
          : view.arch.kind === "wall"
            ? "walls"
            : "openings"
      ];
    if (!list.some((n) => n.id === view.arch.id)) view.arch = null;
  }
  p = result.project;
  if (p.free && (p.underlay || p.drawing.length)) view.cad = true;
  if (!save && p.free && !p.underlay && !p.drawing.length) {
    view.cad = false;
    view.interior = false;
  }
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
  cancelPreview();
  const old = from.pop();
  if (old.p.free !== p.free) {
    view.cad = old.p.free && !!(old.p.underlay || old.p.drawing.length);
    view.interior = false;
  }
  p = old.p;
  draft.reset(true);
  analysis = old.analysis;
  if (!p.items.some(i => i.id === view.selected)) view.selected = null;
  if (view.arch && ![...p.plan.rooms, ...p.plan.walls, ...p.plan.openings].some(i => i.id === view.arch.id)) view.arch = null;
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
function displayCompass() {
  compassDialog(p, analysis, modal, actions);
  zonesButton(p, actions);
}
function showVastu() {
  if (p.drawing.length)
    return run(async () => {
      const data = await api("validate", p);
      analysis = data.vastu;
      displayCompass();
    });
  displayCompass();
}
let serial = 0,
  queued = null,
  active = false,
  fieldTimer;
function cancelPreview() {
  clearTimeout(fieldTimer);
  serial++;
  queued = null;
  $("gestureTip").hidden = true;
}
async function preview(edit) {
  queued = edit;
  if (active) return;
  active = true;
  while (queued) {
    const change = queued,
      version = serial,
      base = p;
    queued = null;
    try {
      const data = await api("edit?preview=true", {
        project: base,
        edit: change,
      });
      if (version !== serial || base !== p) continue;
      const draft = {
        ...p,
        plan: data.plan,
        config: data.config,
        items: data.items,
      };
      draw(draft, actions);
      syncInspector(draft);
      $("gestureTip").hidden = true;
    } catch (e) {
      if (version !== serial || base !== p) continue;
      $("gestureTip").textContent = e.message;
      $("gestureTip").hidden = false;
    }
  }
  active = false;
}
function resetWorkspace(data, label) {
  id = revision = null;
  undo = [];
  redo = [];
  dirty = false;
  view.interior = false;
  view.blueprint = false;
  view.cad = !!(
    data.project.free &&
    (data.project.underlay || data.project.drawing.length)
  );
  view.arch = view.selected = null;
  draft.reset();
  focusRoom(null);
  accept(data, false);
  fit();
  saved(label);
}
function upload() {
  dialog.close();
  $("upload").value = "";
  $("upload").onchange = () => {
    const file = $("upload").files[0];
    if (!file) return;
    if (/\.dwg$/i.test(file.name))
      return modal(
        "Convert DWG to DXF",
        '<p class="copy">Open the file in AutoCAD or ODA File Converter. Export the floor in model space as an ASCII DXF (2013). Explode blocks for best results. Import that DXF here, or print a single floor to PDF.</p>',
      );
    run(async () => {
      if (file.size > 8000000) throw Error("Maximum plan size is 8 MB.");
      const body = new FormData();
      body.append("file", file);
      let page = 1;
      if (/\.pdf$/i.test(file.name)) {
        const info = await api("import?inspect=true",body);
        if(info.pages>1){
          const answer = prompt("Choose a page from 1 to "+info.pages, "1");
          if(answer===null)return;
          page=Number(answer);
          if(!Number.isInteger(page)||page<1||page>info.pages)throw Error("Choose an available page number.");
        }
      }
      const result = await api("import?page="+page, body);
      if (dirty && !(await persist())) return;
      resetWorkspace(result, "Imported drawing");
      modified();
      actions.showTools();
      modal(
        "Review your drawing",
        '<div class="fields"><p class="copy">' +
          result.project.drawing.filter((o) => o.kind === "room").length +
          ' possible rooms. Check the suggested boundaries, names and openings against the original. Select any suggestion to edit or delete it. PDF uses the first page.</p><p class="hint">' +
          (p.calibrated
            ? "DXF units detected. Check the scale before furnishing."
            : "Scale is estimated. Mark a known distance before auto placement.") +
          "</p>" +
          button("manualMode", "pencil", "Manual interior", "outlineBtn") +
          button("scaleMode", "ruler", "Calibrate scale", "outlineBtn") +
          button("autoMode", "sparkles", "Automatic interior", "primary") +
          "</div>",
      );
      $("manualMode").onclick = () => {
        dialog.close();
        switchMode(true);
      };
      $("scaleMode").onclick = () => {
        dialog.close();
        draft.calibrate();
      };
      $("autoMode").onclick = () => {
        dialog.close();
        if (!p.calibrated) {
          draft.calibrate(true);
          return;
        }
        actions.arrange("");
      };
    }, "Reading drawing…");
  };
  $("upload").click();
}
const actions = {
  review() {
    return run(async () => {
      const issues = await api("review", p);
      modal(
        "Review drawing",
        '<div class="fields">' +
          (issues.length
            ? issues.map((s) => "<p>" + esc(s) + "</p>").join("")
            : "No issues found in the checks performed.") +
          '<p class="hint">Concept checks only. Verify circulation, setbacks and vehicle access manually.</p></div>',
      );
    });
  },
  split(id, role) {
    splitForm(p, id, actions, role);
  },
  divide(source, req) {
    return run(async () => {
      const result = await api("divide", { project: source, ...req });
      if (!p.free) view.interior = false;
      view.cad = true;
      view.arch = null;
      draft.reset();
      accept(result);
      draft.choose(req.room);
    }, "Checking partitions…");
  },
  commit,
  modal,
  upload,
  showTools() {
    toggle("Left", true);
    if (innerWidth <= 900) toggle("Right", false);
  },
  arrange(room) {
    if (!p.free && !p.drawing.some((o) => o.kind === "room"))
      return actions.furnish();
    return run(async () => {
      const next = await api("arrange?room=" + encodeURIComponent(room), p);
      view.interior = p.free;
      view.cad = true;
      accept(next);
    }, "Checking furniture clearances…");
  },
  park(key, vehicle, count = 0) {
    return run(
      async () =>
        accept(
          await api(
            "parking/" + key + "?vehicle=" + vehicle + "&count=" + count,
            p,
          ),
        ),
      "Checking access aisle…",
    );
  },
  toast,
  current: () => p,
  busy: () => busy,
  vastu: showVastu,
  preview,
  fieldPreview(change) {
    clearTimeout(fieldTimer);
    fieldTimer = setTimeout(() => preview(change), 120);
  },
  pick(s) {
    cancelPreview();
    view.arch = s;
    if (s?.kind === "room") focusRoom(s.id);
    if (s && !visible("Left") && innerWidth > 900) toggle("Left", true);
    panel();
    $("inputs").scrollTop = 0;
    draw(p, actions);
  },
  apply(change) {
    cancelPreview();
    if (dialog.open) dialog.close();
    if (p.free && change.kind === "orient")
      return edit((n) => {
        n.config[change.id] = change.direction;
      });
    return run(async () => {
      try {
        const result = await api("edit", { project: p, edit: change });
        if (change.kind === "orient") toast("Direction updated");
        accept(result);
      } catch (e) {
        panel();
        throw e;
      }
    }, "Checking layout…");
  },
  preferences(preferences) {
    dialog.close();
    return edit((n) => {
      n.config.preferences = preferences;
      n.config.vastu = "off";
    });
  },
  restore(key, room) {
    run(async () => {
      const data = await api(
        "restore/" + key + "?room=" + encodeURIComponent(room),
        p,
      );
      view.selected = key;
      accept(data);
      $("inputs").scrollTop = 0;
    });
  },
  lock: () => commit({ ...p, locked: !p.locked }),
  room: (r) => {
    focusRoom(r.id);
    actions.select(null);
    if (!visible("Left")) toggle("Left", true);
    if (!view.interior) $("section-rooms").scrollIntoView({ block: "nearest" });
  },
  select: (i) => {
    if (i) focusRoom(i.room);
    if (i && !visible("Left")) toggle("Left", true);
    selectItem(i?.id || null);
    panel();
    if (i) $("inputs").scrollTop = 0;
  },
  generate: (config, allSuites = false, brief=null) =>
    run(async () => {
      if (
        config.floors < p.config.floors &&
        !confirm("Remove the upper floor interiors? You can undo this change.")
      )
        return;
      if (
        allSuites &&
        !confirm(
          "Create attached bathrooms on the ground floor in Draw? This uses independent shapes instead of the generated template. Undo restores your starting point.",
        )
      )
        return;
      const source = brief ? await api("blank") : null;
      if(brief && dirty && !(await persist()))return;
      let result = await api("generate", { project: source?.project || p, config });
      if (allSuites) {
        const notes = result.notes.slice();
        const bedrooms = result.project.plan.rooms.filter((r) =>
          ["master", "bed", "bed3"].includes(r.kind),
        );
        let converted = freeCopy(result.project);
        for (const room of bedrooms) {
          try {
            result = await api("divide", {
              project: converted,
              room: room.id,
              corner: "auto",
            });
            converted = result.project;
          } catch (err) {
            throw Error(
              room.name +
                " · " +
                err.message +
                " Uncheck automatic bathrooms and split the room manually.",
            );
          }
        }
        result.notes = [
          ...notes,
          bedrooms.length +
            " attached bathrooms added. Select a partition to adjust it.",
        ];
      }
      if (
        result.project.unplaced?.length > p.unplaced?.length &&
        !confirm("Some pieces won't fit. Keep them in Unplaced for later?")
      )
        return;
      if(brief){
        const n=result.project;
        n.brief=brief.text;
        n.assumptions=brief.assumptions;
        n.name=brief.name;
        vehicles(n,brief);
        const generatedNotes=result.notes;
        result=await api("validate",n);
        result.notes=[...new Set([...generatedNotes,...result.notes])];
        resetWorkspace(result,"Generated from your brief");
        modified();
        switchMode(false);
        return;
      }
      view.arch = null;
      accept(result);
      if (!result.notes.length)
        toast("Plan generated · " + area(p.config, p.unit));
    }, "Generating floor plan…"),
  furnish: () =>
    run(async () => {
      if (
        p.items.length &&
        !confirm(
          "Replace the current furniture with an automatic layout? You can undo this.",
        )
      )
        return;
      const result = await api("furnish", p);
      view.cad = false;
      view.interior = true;
      view.arch = null;
      focusRoom(null);
      accept(result);
      if (!result.notes.length) toast(p.items.length + " objects placed");
    }, "Placing furniture…"),
  add: (key, room, point) =>
    run(async () => {
      const result = await api(
        "add/" +
          key +
          "?room=" +
          encodeURIComponent(room) +
          (point ? "&x=" + point.x + "&y=" + point.y : ""),
        p,
      );
      const added = result.project.items.at(-1);
      view.selected = added.id;
      accept(result);
      toast(
        assets[key].name +
          " added to " +
          p.plan.rooms.find((r) => r.id === added.room).name +
          ". Drag to move.",
      );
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
  if (view.cad) return draft.panel();
  $("selectionPanel").replaceChildren();
  settingsPanel(p, actions);
  inspector(p, actions);
  if ($("inspector") && innerWidth > 1160 && visible("Right"))
    $("selectionPanel").append($("inspector"));
}
function switchMode(interior, cad = false) {
  if (busy) return;
  cancelPreview();
  draft.reset(true);
  view.blueprint = !cad && !interior;
  view.cad = cad || !!(p.free && (interior || p.drawing.length || p.underlay));
  view.interior = interior;
  if (interior) focusRoom(null);
  if (view.cad || interior) actions.showTools();
  render();
  $("inputs").scrollTop = 0;
}
function controls() {
  const blank = p.free && !p.drawing.length && !p.underlay;
  $("start").hidden = !(blank && !view.cad);
  $("cad").classList.toggle("active", view.cad && !view.interior && !view.blueprint);
  $("blue").classList.toggle("active", !view.interior && (!view.cad || view.blueprint));
  $("inside").classList.toggle("active", view.interior);
  $("furnish").hidden = view.interior || view.cad || p.free;
  $("lock").innerHTML = icon(p.locked ? "lock-keyhole" : "lock-keyhole-open");
  $("lock").classList.toggle("active", p.locked);
  $("lock").title = p.locked ? "Unlock architecture" : "Lock architecture";
  $("undo").disabled = !undo.length;
  $("redo").disabled = !redo.length;
  $("name").textContent = p.name;
  $("area").innerHTML =
    icon("scan-line") +
    (blank && !view.cad
      ? "No plan yet"
      : p.underlay && !p.calibrated
        ? "Scale estimated"
        : area(p.config, p.unit));
  $("vastuScore").innerHTML =
    icon("compass") +
    (analysis.score == null
      ? "Compass & Vastu"
      : "My Vastu " + analysis.score + "%");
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
  draft.refresh();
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
      " storage in this browser on this device. Clearing site data deletes projects. Export JSON for a portable backup.</p></div>",
  );
  const switches={overall:"Overall dimensions",internal:"Room spans",areas:"Room areas",names:"Room names",openings:"Opening widths",setbacks:"Setbacks",furniture:"Furniture",compass:"Compass",short:"Short room labels",edges:"All room edges",thickness:"Wall thickness"};
  $("unit").parentElement.insertAdjacentHTML("afterend",'<details><summary>Blueprint display</summary><div class="fields">'+Object.entries(switches).map(([k,v])=>`<label><input type="checkbox" id="display-${k}" ${view.display[k]?"checked":""}> ${v}</label>`).join("")+'</div></details>');
  for(const k in switches)$("display-"+k).onchange=e=>{
    view.display[k]=e.target.checked;
    localStorage.setItem("architech-display",JSON.stringify(view.display));
    render();
  };
  $("unit").onchange = () => {
    commit({ ...p, unit: $("unit").value });
    dialog.close();
  };
}
function bind() {
  draft = createDraft(actions);
  bindGuide({current:()=>p,modal,api,run,commit,toast,exportMenu,generate:actions.generate,save:persist,mode:switchMode});
  view.onLayers = () => draft.scene();
  bindArchitecture(actions);
  $("north").onclick = showVastu;
  $("bring").onclick = upload;
  $("begin").onclick = () => {
    actions.showTools();
    $("section-plot").open = true;
    $("plotW").focus();
  };
  $("beginDraw").onclick = () => switchMode(false, true);
  $("resume").onclick = () => {
    projectMenu();
    $("open").click();
  };
  $("cad").onclick = () => switchMode(false, true);
  function theme() {
    view.dark = document.documentElement.dataset.theme === "dark";
    $("theme").innerHTML = icon(view.dark ? "sun" : "moon");
    $("theme").title = view.dark ? "Use light theme" : "Use dark theme";
    icons();
    if (p) {
      draw(p, actions);
      draft.scene();
    }
  }
  theme();
  $("theme").onclick = () => {
    const key = view.dark ? "light" : "dark";
    document.documentElement.dataset.theme = key;
    localStorage.setItem("planora-theme", key);
    theme();
  };
  const stageEl = $("stage");
  stageEl.ondragover = (e) => {
    if (view.interior && e.dataTransfer.types.includes("application/planora")) {
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
    }
  };
  stageEl.ondrop = (e) => {
    e.preventDefault();
    const key = e.dataTransfer.getData("application/planora");
    if (!view.interior || !Object.hasOwn(assets, key)) return;
    const rect = stageEl.getBoundingClientRect(),
      g = layers[4];
    const snap = (v) => (view.snap ? Math.round(v / 100) * 100 : Math.round(v));
    actions.add(key, "", {
      x: snap((e.clientX - rect.left - g.x()) / g.scaleX()),
      y: snap((e.clientY - rect.top - g.y()) / g.scaleY()),
    });
  };
  toggle("Left", innerWidth > 900);
  toggle("Right", innerWidth > 1160);
  for (const side of ["Left", "Right"]) {
    $("hide" + side).onclick = () => {
      toggle(side, false);
      panel();
    };
    $("show" + side).onclick = () => {
      if (innerWidth <= 900) toggle(side === "Left" ? "Right" : "Left", false);
      toggle(side, true);
      panel();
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
  $("blue").onclick = () => {
    switchMode(false);
  };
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
    if (view.cad && !busy && draft.keyboard(e)) return;
    if (e.ctrlKey || e.metaKey) {
      if (["y", "z", "s", "d"].includes(k)) e.preventDefault();
      if (k === "s") persist(true);
      if (k === "z" || k === "y") history(k === "z" && !e.shiftKey);
      if (k === "d" && view.selected)
        actions.duplicate(p.items.find((i) => i.id === view.selected));
    } else if (k === "delete" && view.selected) actions.remove();
    else if (k === "escape")
      view.interior ? actions.select(null) : actions.pick(null);
    else if (["f", "v", "h"].includes(k))
      $({ f: "fit", v: "select", h: "pan" }[k]).click();
  });
}
async function boot() {
  try {
    const [info, library] = await Promise.all([
      api("status"),
      api("catalog"),
      document.fonts.ready,
    ]);
    assets = library;
    actions.assets = assets;
    status = info;
    const [sample] = await Promise.all([
      api("blank"),
      preload(Object.keys(assets)),
      document.fonts.load("bold 13px Inter"),
    ]);
    bind();
    resetWorkspace(sample, "New project");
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
  $("prompt").disabled = $("send").disabled = p.free && !p.drawing.length;
  if (p.free && status.gemini) $("model").innerHTML = icon("zap") + "Gemini + local";
  $("prompt").placeholder = p.free
    ? p.drawing.length
      ? "Try “Add an attached bathroom to Bedroom 1”"
      : "Draw or generate a room first"
    : "Ask Architech to edit your plan…";
  if (p.free) {
    $("chat").innerHTML =
      '<div class="intro"><div class="star">' +
      icon("sparkles") +
      "</div><h3>" +
      (view.cad ? "Drawing tips" : "Design assistant") +
      "</h3><p>" +
      (view.cad
        ? "Choose a tool and click the plan. Drag handles to resize, or use Properties for exact dimensions. Use Auto interiors after reviewing room types."
        : "Generate a plan to edit rooms and furniture with the assistant.") +
      '</p></div><div class="eyebrow">Quick start</div>' +
      button("tryHouse", "house", "Try a 2BHK house", "suggestion") +
      button("showProjects", "folder-open", "Open a project", "suggestion") +
      button("drawHelp", "keyboard", "Keyboard shortcuts", "suggestion");
    $("tryHouse").onclick = () => {
      projectMenu();
      $("houseExample").click();
    };
    $("showProjects").onclick = () => {
      projectMenu();
      $("open").click();
    };
    $("drawHelp").onclick = () =>
      modal(
        "Keyboard shortcuts",
        '<p class="copy">Ctrl + S saves. Ctrl + Z undoes and Ctrl + Y redoes. V selects, H pans and F fits the sheet. In Draw, Shift-click adds to the selection, Ctrl + D duplicates, R rotates, arrow keys nudge, Delete removes and Esc cancels.</p>',
      );
    icons();
    return;
  }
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
        ["compass", "Make the house face east"],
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
      if (manual)
        toast(
          "Saved on this device. Clearing site data deletes local projects. Export JSON for a backup.",
        );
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
  draft.reset();
  view.interior = false;
  view.cad = false;
  view.arch = null;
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
      ["houseExample", "house", "Try a 2BHK house · unfurnished"],
      ["sampleExample", "armchair", "Open furnished example"],
      ["importPlan", "file-up", "Import drawing"],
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
  $("importPlan").onclick = upload;
  $("sampleExample").onclick = () => {
    dialog.close();
    run(async () => {
      if (dirty && !(await persist())) return;
      resetWorkspace(await api("sample"), "Furnished example");
    });
  };
  $("houseExample").onclick = () => {
    dialog.close();
    run(async () => {
      if (dirty && !(await persist())) return;
      if (saving) await saving;
      const data = await api("house");
      resetWorkspace(data, "2BHK test house");
      toast("Click Interior to add your own furniture.");
    });
  };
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
                ? await api("blank")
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
        if (file.size > 10000000) throw Error("The project exceeds 10 MB.");
        const data = await api("validate", JSON.parse(await file.text()));
        if (dirty && !(await persist())) return;
        resetWorkspace(data, "Imported project");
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
      resetWorkspace(await api("blank"), "New project");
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
    "Vector SVG",
    "DXF outlines",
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
  const settings = {
    ...view.display,
    names: view.display.names,
    measurements: true,
    furniture: view.display.furniture,
    zones: p.zones,
    plot: true,
    setbacks: view.display.setbacks,
    compass: view.display.compass,
  };
  $("dialogBody").insertAdjacentHTML(
    "afterbegin",
    "<details><summary>Visual export options</summary><div class='fields'>" +
      Object.keys(settings)
        .map(
          (k) =>
            '<label><input id="ex-' +
            k +
            '" type="checkbox" ' +
            (settings[k] ? "checked" : "") +
            "> " +
            k +
            "</label>",
        )
        .join("") +
      "</div></details>",
  );
  options.forEach(
    (name, k) =>
      ($("out" + k).onclick = () => {
        dialog.close();
        run(async () => {
          const opts = Object.fromEntries(
            Object.keys(settings).map((k) => [k, $("ex-" + k).checked]),
          );
          if (k === 6) {
            const { explode, visibleObjects } = await import("./symbols.js");
            const result = await api("dxf", {
              elements: [...explode(p), ...visibleObjects(p)].filter(
                (o) =>
                  opts.furniture ||
                  !["asset", "bike", "scooter", "car", "suv"].includes(o.kind),
              ),
              names: opts.names,
            });
            const url = URL.createObjectURL(
              new Blob([result.text], { type: "application/dxf" }),
            );
            download(url, p.name + ".dxf");
            setTimeout(() => URL.revokeObjectURL(url), 5000);
            return;
          }
          if (k === 5) {
            const { svg } = await vector(p, view.interior || (view.cad && !view.blueprint), opts);
            const url = URL.createObjectURL(
              new Blob([svg], { type: "image/svg+xml" }),
            );
            download(url, p.name + ".svg");
            setTimeout(() => URL.revokeObjectURL(url), 5000);
            return;
          }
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
          if (k >= 2 && !p.items.length && !p.drawing.length && !p.underlay)
            throw Error("Generate interiors or place an object first.");
          const data =
            k < 2 ||
            p.free ||
            p.drawing.length ||
            opts.zones ||
            Object.entries(opts).some(([k,v])=>["short","edges","thickness","zones"].includes(k)?v:!v) ||
            p.config.plotW !== p.config.w ||
            p.config.plotH !== p.config.h
              ? await rasterize(p, k >= 2, opts)
              : snapshot(p, k >= 2);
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
import { command } from "./commands.js";
function send(text) {
  text = text.trim();
  if (!text || busy) return;
  $("prompt").value = "";
  const historyCommand = text.toLowerCase().match(/^(?:please )?(undo|redo)(?: (?:the )?last (?:edit|change|action))?[.!]?$/);
  if (historyCommand) {
    const back = historyCommand[1] === "undo";
    if (!(back ? undo : redo).length) return toast("No changes to " + historyCommand[1] + ".");
    return history(back);
  }
  if (surfaceCommand(text,p,actions))return;
  if (command(text, p, draft, actions, status.gemini)) return;
  if (p.free) return run(()=>suggest(text,p,draft,actions,api,accept),"Checking your drawing…");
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
          element: view.arch,
        });
        const action = result.action;
        if (
          [
            "generate",
            "add_bath",
            "resize",
            "exchange",
            "wall",
            "move_room",
            "furnish",
            "kitchen_se",
          ].includes(action) &&
          !confirm(result.reply + "\nApply these changes?")
        ) {
          chat();
          return;
        }

        if (action === "undo") {
          if (!undo.length)
            throw Error("There are no earlier changes in this session.");
          redo.push({ p, analysis });
          const before = undo.pop();
          if (before.p.free !== p.free) {
            view.cad = before.p.free;
            view.interior = false;
          }
          result.project = {...before.p};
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
        ) {
          if (!p.free) view.cad = false;
          view.interior = true;
          view.arch = null;
        }
        if (
          [
            "resize",
            "exchange",
            "opening",
            "wall",
            "orient",
            "move_room",
            "generate",
            "add_bath",
            "add_window",
            "kitchen_se",
          ].includes(action)
        ) {
          if (!p.free) view.cad = false;
          view.interior = false;
          view.selected = null;
          if (result.selection) view.arch = result.selection;
        }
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
