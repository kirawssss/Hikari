// Hikari — widget editor. Runs inside the renderer page, both in the library "Studio" and directly on the desktop.
(function () {
  "use strict";
  const HW = window.HikariWidgets, T = HW.TYPES, U = HW.util, esc = U.esc, clamp = U.clamp, ico = HW.ico;
  const ED = (window.HikariEditor = {});
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const h = (html) => { const t = document.createElement("template"); t.innerHTML = html.trim(); return t.content.firstElementChild; };
  const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
  const clone = (o) => JSON.parse(JSON.stringify(o));

  let R = null;     // renderer api
  let E = null;     // editor state
  let root = null;

  const STYLE_ICONS = { none: "minus", glass: "sparkles", liquid: "drop", solid: "image", gradient: "sun", outline: "image", neon: "power", paper: "book", hud: "cpu", pixel: "gamepad" };

  // ======================================================================
  // lifecycle
  // ======================================================================
  ED.active = () => !!E;
  ED.testing = () => !!(E && E.test);

  ED.start = async function (api, init) {
    if (E) ED.stop(true);
    R = api;
    E = {
      mode: init.mode || "desk", itemId: init.itemId, title: init.title || "", own: !!init.own,
      sel: [], hist: [], fut: [], snap: true, test: false, tab: "w", left: "add", cat: "all", q: "",
      clip: null, styleClip: null, presets: init.presets || [], screen: init.screen || { w: innerWidth, h: innerHeight }, panels: true, burst: false,
    };
    document.body.classList.add("editing", "ed-" + E.mode);
    root = h(`<div id="ed">
      <div id="ed-ov"><svg id="ed-guides"></svg><div id="ed-boxes"></div></div>
      <aside id="ed-left" class="edp"></aside>
      <aside id="ed-right" class="edp"></aside>
      <div id="ed-bar" class="edp"></div>
      <div id="ed-toasts"></div>
    </div>`);
    document.body.appendChild(root);
    HW.loadFont("Outfit");
    bindPointer();
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("resize", onResize);
    onResize();
    renderBar(); renderLeft(); renderRight(); drawBoxes();
    if (init.cut) { startCut(true); return; }
    if (E.mode === "desk") {
      try { const p = await R.call("wPresets", {}); if (Array.isArray(p)) { E.presets = p; if (E.left === "presets") renderLeft(); } } catch { }
      toast("Mode édition : déplace tes widgets directement sur l'écran", "sparkles");
    }
  };

  ED.stop = function (silent) {
    if (!E) return;
    if (E.saveTimer) { flushSave(); }
    window.removeEventListener("keydown", onKey, true);
    window.removeEventListener("resize", onResize);
    document.body.classList.remove("editing", "ed-desk", "ed-studio", "ed-test", "ed-clean", "ed-nosel", "ed-nopanels", "ed-drawing");
    if (root) root.remove();
    root = null; E = null;
    R && R.fit(null);
    if (!silent) R && R.announce();
  };

  /** Layout replaced from outside (other editor, preset applied elsewhere). */
  ED.external = function (widgets) {
    if (!E) return;
    R.eng.setLayout(widgets, { noEnter: true });
    E.sel = E.sel.filter((id) => R.eng.list.some((w) => w.id === id));
    renderLeft(); renderRight(); drawBoxes();
  };

  ED.presets = function (list) { if (!E) return; E.presets = list || []; if (E.left === "presets") renderLeft(); };
  ED.changed = () => { if (E && !E.dragging) scheduleBoxes(); };

  function onResize() {
    if (!E) return;
    if (E.mode === "studio") {
      const insp = E.panels && E.sel.length > 0;
      const L = E.panels ? 288 : 12, Rr = insp ? 324 : 12, B = 64, T0 = 12;
      const aw = Math.max(200, innerWidth - L - Rr), ah = Math.max(150, innerHeight - B - T0);
      const s = Math.min(aw / E.screen.w, ah / E.screen.h);
      const w = Math.round(E.screen.w * s), hh = Math.round(E.screen.h * s);
      R.fit({ left: L + (aw - w) / 2, top: T0 + (ah - hh) / 2, width: w, height: hh });
      const bar = $("#ed-bar"); if (bar) bar.style.left = L + aw / 2 + "px";
    } else R.fit(null);
    placeOverlay();
    drawBoxes();
  }

  function placeOverlay() {
    const r = R.area.getBoundingClientRect(), ov = $("#ed-ov");
    if (!ov) return;
    Object.assign(ov.style, { left: r.left + "px", top: r.top + "px", width: r.width + "px", height: r.height + "px" });
  }

  // ======================================================================
  // model helpers
  // ======================================================================
  const list = () => R.eng.list;
  const byId = (id) => list().find((w) => w.id === id);
  const selW = () => E.sel.map(byId).filter(Boolean);
  const one = () => (E.sel.length === 1 ? byId(E.sel[0]) : null);
  const typeName = (w) => (T[w.type] ? T[w.type].name : w.type);
  const varLabel = (w) => { const v = (T[w.type]?.variants || []).find((x) => x.v === w.p?.variant); return v ? v.label : ""; };
  const layerName = (w) => w.name || typeName(w) + (varLabel(w) ? " · " + varLabel(w) : "");

  // ---------------- groups ----------------
  // Members of a group share w.g; w.gm holds the group's motion (the same object on each member) and w.gn its name.
  const grouped = (w) => !!(w && w.g && R.eng.inGroup(w));
  const membersOf = (gid) => list().filter((w) => w.g === gid);
  /** Clicking a member picks the whole group (Alt + click picks it alone). */
  const groupIds = (id) => { const w = byId(id); return grouped(w) ? membersOf(w.g).map((x) => x.id) : [id]; };
  /** The group id when the selection is exactly one whole group. */
  const selGroup = () => {
    const s = selW();
    if (s.length < 2 || !s[0].g) return null;
    const gid = s[0].g;
    return s.every((w) => w.g === gid) && membersOf(gid).length === s.length ? gid : null;
  };
  const MOTION = ["anim", "animSpeed", "beat", "parallax", "follow"];
  function motionOf(w) {
    const s = Object.assign({}, HW.STYLE_DEFAULTS, T[w.type]?.style || {}, w.s || {});
    return { anim: s.anim || "none", animSpeed: s.animSpeed ?? 1, beat: s.beat || 0, parallax: s.parallax || 0, follow: s.follow !== false };
  }
  /** Leaving a group, a widget keeps the group's motion as its own. */
  function dissolve(w) {
    w.s = w.s || {};
    for (const k of MOTION) if (w.gm && k in w.gm) w.s[k] = w.gm[k];
    delete w.g; delete w.gm; delete w.gn;
  }
  /** A group left with a single widget is no group. */
  function normGroups() {
    const n = {};
    for (const w of list()) if (w.g) n[w.g] = (n[w.g] || 0) + 1;
    for (const w of list()) if (w.g && n[w.g] < 2) dissolve(w);
  }
  /** Copies (duplicate, paste, preset) form their own groups. */
  function regid(ws) { const m = {}; for (const w of ws) if (w.g) w.g = m[w.g] ||= U.uid(); return ws; }

  function groupSel() {
    const ws = selW();
    if (ws.length < 2) return toast("Sélectionne au moins deux widgets (Maj + clic)", "x");
    snapshot();
    const gid = U.uid();
    // the group starts with the motion of the first member that has one
    const lead = ws.find((w) => { const m = motionOf(w); return m.anim !== "none" || m.beat > 0 || m.parallax > 0; }) || ws[0];
    const gm = motionOf(lead);
    const names = new Set(list().filter((w) => w.g && !ws.includes(w)).map((w) => w.gn));
    let n = 1; while (names.has(`Groupe ${n}`)) n++;
    for (const w of ws) { w.g = gid; w.gm = clone(gm); w.gn = `Groupe ${n}`; }
    // members side by side in the layer order, where the highest of them was
    const L = list(), top = Math.max(...ws.map((w) => L.indexOf(w)));
    const rest = L.filter((w) => w.g !== gid), at = L.slice(0, top + 1).filter((w) => w.g !== gid).length;
    rest.splice(at, 0, ...L.filter((w) => w.g === gid));
    L.splice(0, L.length, ...rest);
    normGroups();
    R.eng.setLayout(L, { noEnter: true });
    E.sel = ws.map((w) => w.id);
    afterBulk();
    toast(`${ws.length} widgets accrochés ensemble`, "link");
  }

  function ungroupSel() {
    const gid = selGroup() || (one() && one().g);
    if (!gid) return;
    snapshot();
    const ms = membersOf(gid);
    ms.forEach(dissolve);
    R.eng.setLayout(list(), { noEnter: true });
    E.sel = ms.map((w) => w.id);
    afterBulk();
    toast("Groupe défait", "minus");
  }

  let histArmed = true, histTimer = 0;
  /** Call before every change. Groups quick successive edits (slider drags) into one undo step. */
  function snapshot(group) {
    if (group && !histArmed) { clearTimeout(histTimer); histTimer = setTimeout(() => (histArmed = true), 700); return; }
    E.hist.push(JSON.stringify(list()));
    if (E.hist.length > 120) E.hist.shift();
    E.fut = [];
    if (group) { histArmed = false; clearTimeout(histTimer); histTimer = setTimeout(() => (histArmed = true), 700); }
    renderBarState();
  }
  function restore(json) {
    R.eng.setLayout(JSON.parse(json), { noEnter: true });
    E.sel = E.sel.filter((id) => byId(id));
    renderLeft(); renderRight(); drawBoxes(); queueSave(); R.announce();
  }
  function undo() { if (!E.hist.length) return; E.fut.push(JSON.stringify(list())); restore(E.hist.pop()); renderBarState(); }
  function redo() { if (!E.fut.length) return; E.hist.push(JSON.stringify(list())); restore(E.fut.pop()); renderBarState(); }

  function queueSave() { clearTimeout(E.saveTimer); E.saveTimer = setTimeout(flushSave, 350); E.own = true; }
  function flushSave() { if (!E) return; clearTimeout(E.saveTimer); E.saveTimer = 0; R.save(list()); }

  /** Apply a change to one widget and redraw what needs it. */
  function changed(w, kind) {
    if (kind === "p" || w.type === "shape" || kind === "full") R.eng.refresh(w.id);
    else R.eng.restyle(w.id);
    R.eng.restack();
    scheduleBoxes();
    queueSave();
    if (kind !== "geo") R.announce();
  }

  function select(ids, add) {
    ids = ids.filter(Boolean);
    E.sel = add ? [...new Set(E.sel.concat(ids))] : ids;
    const cw = E.sel.length === 1 && byId(E.sel[0])?.type === "cutout" ? E.sel[0] : null;
    if (!cw || (E.cutZone && E.cutZone.id !== cw)) E.cutZone = null;
    R.eng.markCut(cw ? { id: cw, z: E.cutZone ? E.cutZone.z : null } : null);
    drawBoxes(); renderRight(); if (E.left === "layers") renderLeft();
  }

  function addWidget(type, x = 0.5, y = 0.5) {
    snapshot();
    const w = HW.newWidget(type, x, y);
    list().push(w);
    R.eng.refresh(w.id);
    select([w.id]);
    E.tab = "w";
    renderRight(); queueSave(); R.announce();
    toast(`« ${T[type].name} » ajouté`, "plus");
  }

  function removeSel() {
    if (!E.sel.length) return;
    snapshot();
    const ids = new Set(E.sel);
    R.eng.list.splice(0, R.eng.list.length, ...list().filter((w) => !ids.has(w.id)));
    normGroups();
    ids.forEach((id) => R.eng.refresh(id));
    E.sel = [];
    renderLeft(); renderRight(); drawBoxes(); queueSave(); R.announce();
  }

  function duplicateSel(offset = 0.025) {
    if (!E.sel.length) return;
    snapshot();
    const copies = regid(selW().map((w) => { const c = clone(w); c.id = U.uid(); c.x = clamp(w.x + offset, 0, 1); c.y = clamp(w.y + offset, 0, 1); c.locked = false; return c; }));
    list().push(...copies);
    normGroups();
    R.eng.setLayout(list(), { noEnter: true });
    select(copies.map((c) => c.id)); renderLeft(); queueSave(); R.announce();
  }

  function pasteClip() {
    if (!E.clip || !E.clip.length) return;
    snapshot();
    const copies = regid(E.clip.map((w) => { const c = clone(w); c.id = U.uid(); c.x = clamp(c.x + 0.02, 0, 1); c.y = clamp(c.y + 0.02, 0, 1); return c; }));
    list().push(...copies);
    normGroups();
    R.eng.setLayout(list(), { noEnter: true });
    select(copies.map((c) => c.id)); renderLeft(); queueSave(); R.announce();
  }

  function moveOrder(w, how) {
    snapshot();
    const L = list(), i = L.indexOf(w);
    L.splice(i, 1);
    const j = how === "top" ? L.length : how === "bottom" ? 0 : how === "up" ? Math.min(L.length, i + 1) : Math.max(0, i - 1);
    L.splice(j, 0, w);
    R.eng.restack(); renderLeft(); queueSave();
  }

  // ======================================================================
  // selection boxes, handles and guides
  // ======================================================================
  let boxRaf = 0;
  function scheduleBoxes() { if (!boxRaf) boxRaf = requestAnimationFrame(() => { boxRaf = 0; drawBoxes(); }); }

  function drawBoxes() {
    if (!E) return;
    const box = $("#ed-boxes");
    if (!box) return;
    placeOverlay();
    const W = R.area.clientWidth, H = R.area.clientHeight;
    box.innerHTML = "";
    if (E.test) return;
    const wholeGroup = !!selGroup();
    for (const w of selW()) {
      const inst = R.eng.inst.get(w.id); if (!inst) continue;
      const [ax, ay] = HW.ANCHORS[w.anchor || "c"] || [0.5, 0.5];
      const bw = inst.el.offsetWidth, bh = inst.el.offsetHeight;
      const resW = widthKey(w), resH = heightKey(w);
      const b = h(`<div class="ed-box ${w.locked ? "locked" : ""}" data-id="${w.id}">
        <div class="ed-tag">${esc(layerName(w))}${w.locked ? " · verrouillé" : ""}</div>
        ${w.locked ? "" : `<i class="hd h-nw" data-h="scale"></i><i class="hd h-ne" data-h="scale"></i><i class="hd h-sw" data-h="scale"></i><i class="hd h-se" data-h="scale"></i>
        <i class="hd h-rot" data-h="rot"></i>${resW ? '<i class="hd h-e" data-h="w"></i>' : ""}${resH ? '<i class="hd h-s" data-h="h"></i>' : ""}<i class="anc" style="left:${ax * 100}%;top:${ay * 100}%"></i>`}
      </div>`);
      Object.assign(b.style, {
        left: w.x * W + "px", top: w.y * H + "px", width: bw + "px", height: bh + "px",
        transform: `translate(${-ax * 100}%, ${-ay * 100}%) rotate(${w.rot || 0}deg)`, transformOrigin: `${ax * 100}% ${ay * 100}%`,
      });
      if (E.sel.length > 1) b.classList.add("multi");
      if (wholeGroup) b.classList.add("ingrp");
      box.appendChild(b);
    }
    // a whole group: one outline around all its members
    const gid = selGroup();
    if (gid) {
      const rs = E.sel.map(relRect).filter(Boolean);
      if (rs.length) {
        const l = Math.min(...rs.map((r) => r.l)), t = Math.min(...rs.map((r) => r.t)), r = Math.max(...rs.map((x) => x.r)), b = Math.max(...rs.map((x) => x.b));
        const g = h(`<div class="ed-gbox"><div class="ed-tag">${ico("link")}${esc(byId(E.sel[0]).gn || "Groupe")}</div></div>`);
        Object.assign(g.style, { left: l - 6 + "px", top: t - 6 + "px", width: r - l + 12 + "px", height: b - t + 12 + "px" });
        box.appendChild(g);
      }
    }
  }
  const widthKey = (w) => (typeof w.p?.w === "number" ? "w" : typeof w.p?.width === "number" && w.p.width > 0 ? "width" : typeof w.p?.size === "number" && w.type === "cover" ? "size" : null);
  const heightKey = (w) => (typeof w.p?.h === "number" ? "h" : null);

  function guides(lines) {
    const svg = $("#ed-guides"); if (!svg) return;
    const W = R.area.clientWidth, H = R.area.clientHeight;
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg.innerHTML = lines.map(([k, v]) => (k === "x" ? `<line x1="${v}" x2="${v}" y1="0" y2="${H}"/>` : `<line y1="${v}" y2="${v}" x1="0" x2="${W}"/>`)).join("");
  }

  // ======================================================================
  // pointer: select, move, scale, rotate, resize, drop new widgets
  // ======================================================================
  function bindPointer() {
    const scr = R.area;
    const down = (e) => {
      if (!E || E.test || e.button !== 0) return;
      const handle = e.target.closest(".hd");
      if (handle) { startHandle(e, handle); return; }
      // a cutout is picked by its chip or by one of its zones
      const zoneEl = e.target.closest("#wlayer [data-cut]");
      const wEl = e.target.closest("#wlayer .w") || (zoneEl && R.eng.inst.get(zoneEl.dataset.cut)?.el);
      // the zone under the pointer of the cutout already selected counts too, even under other widgets
      const zAt = zoneEl || document.elementsFromPoint(e.clientX, e.clientY).find((el) => el.dataset && el.dataset.cut && E.sel.includes(el.dataset.cut));
      E.cutZone = zAt ? { id: zAt.dataset.cut, z: +zAt.dataset.z } : null;
      if (!wEl || !scr.contains(wEl)) {
        if (e.target.closest("#ed-left, #ed-right, #ed-bar, .ed-modal")) return;
        if (scr.contains(e.target) || e.target.closest("#ed-ov")) { select([]); }
        return;
      }
      e.preventDefault();
      let id = wEl.dataset.id;
      // Clicking where the selected widget sits picks the one just under it (each click goes one deeper, then
      // back to the top). The switch happens on release, so the selected widget can still be dragged.
      if (!e.shiftKey && !e.ctrlKey && E.sel.length) {
        const stack = [...new Set(document.elementsFromPoint(e.clientX, e.clientY)
          .map((el) => el.closest("#wlayer .w") || (el.closest("#wlayer [data-cut]") && R.eng.inst.get(el.closest("#wlayer [data-cut]").dataset.cut)?.el))
          .filter((el) => el && scr.contains(el) && (getComputedStyle(el).visibility !== "hidden" || el.classList.contains("t-cutout")))
          .map((el) => el.dataset.id))].filter((x) => byId(x) && !byId(x).hidden);
        const at = stack.findIndex((x) => E.sel.includes(x));
        if (at >= 0 && stack.length > 1) {
          id = stack[at];
          // skip the rest of the selected group
          let k = at + 1; while (k < stack.length && E.sel.includes(stack[k])) k++;
          const next = stack[k % stack.length];
          if (next && !E.sel.includes(next)) {
            const x0 = e.clientX, y0 = e.clientY;
            const up = (ev) => {
              document.removeEventListener("pointerup", up, true);
              if (Math.hypot(ev.clientX - x0, ev.clientY - y0) >= 3) return;
              const zEl = document.elementsFromPoint(x0, y0).find((el) => el.dataset && el.dataset.cut === next);
              E.cutZone = zEl ? { id: next, z: +zEl.dataset.z } : null;
              select(e.altKey ? [next] : groupIds(next));
              const nw = byId(next);
              toast(`« ${layerName(nw)} » sélectionné ${k >= stack.length ? "(retour au-dessus)" : "(en dessous)"}`, "open");
            };
            document.addEventListener("pointerup", up, true);
          }
        }
      }
      const ids = e.altKey ? [id] : groupIds(id);
      if (e.shiftKey || e.ctrlKey) { E.sel.includes(id) ? select(E.sel.filter((x) => !ids.includes(x))) : select(ids, true); return; }
      if (!E.sel.includes(id) || (e.altKey && E.sel.length > 1)) select(ids);
      else if (E.cutZone && E.cutZone.id === id) { R.eng.markCut({ id, z: E.cutZone.z }); renderRight(); }
      const w = byId(id);
      if (!w || w.locked) return;
      startMove(e);
    };
    E.downHandler = down;
    document.addEventListener("pointerdown", down, true);
    root.addEventListener("remove", () => document.removeEventListener("pointerdown", down, true));
    scr.addEventListener("dblclick", (e) => {
      if (!E || E.test) return;
      const wEl = e.target.closest("#wlayer .w"); if (!wEl) return;
      select([wEl.dataset.id]); E.tab = "w"; renderRight();
      const ta = $("#ed-right textarea, #ed-right input[type=text]"); if (ta) { ta.focus(); ta.select && ta.select(); }
    });
  }

  // Drag a widget from the palette onto the wallpaper. Done with pointer events rather than HTML5 drag and drop,
  // which does not work in the desktop wallpaper window. A plain click still adds the widget in the middle.
  function paletteDrag(e, tile, type) {
    if (e.button !== 0 || !T[type]) return;
    const sx = e.clientX, sy = e.clientY, id = e.pointerId;
    let ghost = null;
    // the wallpaper runs under the floating panels: dropping on a panel or the bar adds nothing
    const inArea = (x, y) => {
      const r = R.area.getBoundingClientRect();
      if (x < r.left || x > r.right || y < r.top || y > r.bottom) return null;
      const over = document.elementFromPoint(x, y);
      return over && over.closest("#ed-left, #ed-right, #ed-bar, .ed-modal, .ed-toast") ? null : r;
    };
    const move = (ev) => {
      if (ev.pointerId !== id) return;
      if (!ghost) {
        if (Math.hypot(ev.clientX - sx, ev.clientY - sy) < 6) return;
        ghost = tile.cloneNode(true);
        ghost.className = "ec-type tile ec-ghost";
        ghost.style.width = tile.offsetWidth + "px";
        document.body.appendChild(ghost);
        document.body.classList.add("ed-dragging");
      }
      ghost.style.left = ev.clientX + "px"; ghost.style.top = ev.clientY + "px";
      document.body.classList.toggle("ed-drop-ok", !!inArea(ev.clientX, ev.clientY));
    };
    const up = (ev) => {
      if (ev.pointerId !== id) return;
      window.removeEventListener("pointermove", move, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", up, true);
      if (!ghost) return; // a plain click: onclick handles it
      tile._dragged = true; setTimeout(() => (tile._dragged = false), 0);
      ghost.remove();
      document.body.classList.remove("ed-dragging", "ed-drop-ok");
      const r = ev.type === "pointerup" && inArea(ev.clientX, ev.clientY);
      if (r) addWidget(type, clamp((ev.clientX - r.left) / r.width, 0, 1), clamp((ev.clientY - r.top) / r.height, 0, 1));
    };
    window.addEventListener("pointermove", move, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", up, true);
  }

  function screenPt(e) { const r = R.area.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top, W: r.width, H: r.height }; }

  function relRect(id) {
    const inst = R.eng.inst.get(id); if (!inst) return null;
    const r = inst.body.getBoundingClientRect(), s = R.area.getBoundingClientRect();
    return { l: r.left - s.left, t: r.top - s.top, r: r.right - s.left, b: r.bottom - s.top, w: r.width, h: r.height };
  }

  function startMove(e) {
    const p0 = screenPt(e), ws = selW().filter((w) => !w.locked);
    const start = ws.map((w) => ({ w, x: w.x, y: w.y, shapes: w.type === "cutout" ? clone(w.p.shapes || []) : null }));
    const main = byId(E.sel[0]) || ws[0];
    const r0 = relRect(main.id);
    const others = list().filter((w) => !E.sel.includes(w.id) && !w.hidden).map((w) => relRect(w.id)).filter(Boolean);
    let moved = false;
    E.dragging = true;
    const move = (ev) => {
      const p = screenPt(ev);
      let dx = p.x - p0.x, dy = p.y - p0.y;
      if (!moved && Math.hypot(dx, dy) < 3) return;
      if (!moved) { snapshot(); moved = true; document.body.classList.add("ed-moving"); }
      const lines = [];
      if (E.snap && !ev.altKey && r0) {
        const th = 7, W = p.W, H = p.H;
        const cx = [0, W / 2, W, W * 0.04, W * 0.96], cy = [0, H / 2, H, H * 0.04, H * 0.96];
        for (const o of others) { cx.push(o.l, o.l + o.w / 2, o.r); cy.push(o.t, o.t + o.h / 2, o.b); }
        const fx = [r0.l + dx, r0.l + r0.w / 2 + dx, r0.r + dx], fy = [r0.t + dy, r0.t + r0.h / 2 + dy, r0.b + dy];
        let bx = null, by = null;
        for (const a of fx) for (const c of cx) if (Math.abs(a - c) < th && (!bx || Math.abs(a - c) < Math.abs(bx.d))) bx = { d: c - a, c };
        for (const a of fy) for (const c of cy) if (Math.abs(a - c) < th && (!by || Math.abs(a - c) < Math.abs(by.d))) by = { d: c - a, c };
        // side by side: the moved widget's edge lands a small gap away from a neighbour's opposite edge
        const gap = Math.round(Math.min(W, H) * 0.012);
        for (const o of others) {
          const nearY = r0.b + dy > o.t - 40 && r0.t + dy < o.b + 40, nearX = r0.r + dx > o.l - 40 && r0.l + dx < o.r + 40;
          if (nearX) for (const [a, c] of [[r0.t + dy, o.b + gap], [r0.b + dy, o.t - gap]]) if (Math.abs(a - c) < th * 1.5 && (!by || Math.abs(a - c) < Math.abs(by.d))) by = { d: c - a, c: a < c ? o.b : o.t };
          if (nearY) for (const [a, c] of [[r0.l + dx, o.r + gap], [r0.r + dx, o.l - gap]]) if (Math.abs(a - c) < th * 1.5 && (!bx || Math.abs(a - c) < Math.abs(bx.d))) bx = { d: c - a, c: a < c ? o.r : o.l };
        }
        if (bx) { dx += bx.d; lines.push(["x", bx.c]); }
        if (by) { dy += by.d; lines.push(["y", by.c]); }
      }
      if (ev.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
      for (const s of start) {
        s.w.x = clamp(s.x + dx / p.W, -0.2, 1.2); s.w.y = clamp(s.y + dy / p.H, -0.2, 1.2); R.eng.restyle(s.w.id);
        if (s.shapes) { const mx = (s.w.x - s.x), my = (s.w.y - s.y); s.w.p.shapes = s.shapes.map((z) => z.map(([x, y]) => [+(x + mx).toFixed(4), +(y + my).toFixed(4)])); }
      }
      if (start.some((s) => s.shapes)) R.eng.restack();
      guides(lines);
      drawBoxes();
      if (E.tab === "pos") updatePosFields();
    };
    const up = () => {
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerup", up);
      document.body.classList.remove("ed-moving");
      E.dragging = false;
      guides([]);
      if (moved) { for (const s of start) { s.w.x = +s.w.x.toFixed(4); s.w.y = +s.w.y.toFixed(4); } queueSave(); renderRight(); }
    };
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerup", up);
  }

  function startHandle(e, hd) {
    e.preventDefault(); e.stopPropagation();
    const id = hd.closest(".ed-box").dataset.id, w = byId(id), inst = R.eng.inst.get(id);
    if (!w || !inst) return;
    const kind = hd.dataset.h, p0 = screenPt(e);
    const [ax, ay] = HW.ANCHORS[w.anchor || "c"] || [0.5, 0.5];
    const A = { x: w.x * p0.W, y: w.y * p0.H };
    const bw = inst.el.offsetWidth, bh = inst.el.offsetHeight, rad = ((w.rot || 0) * Math.PI) / 180;
    const off = { x: (0.5 - ax) * bw, y: (0.5 - ay) * bh };
    const C = { x: A.x + off.x * Math.cos(rad) - off.y * Math.sin(rad), y: A.y + off.x * Math.sin(rad) + off.y * Math.cos(rad) };
    const ref = Math.abs(ax - 0.5) < 0.01 && Math.abs(ay - 0.5) < 0.01 ? A : C;
    const d0 = Math.max(8, Math.hypot(p0.x - (kind === "scale" ? A.x : C.x), p0.y - (kind === "scale" ? A.y : C.y)));
    const s0 = w.scale || 1, r0 = w.rot || 0, a0 = Math.atan2(p0.y - C.y, p0.x - C.x);
    const fs = parseFloat(getComputedStyle(inst.body).fontSize) || 16;
    const wk = widthKey(w), hk = heightKey(w);
    const w0 = wk ? w.p[wk] : 0, h0 = hk ? (w.p[hk] || inst.body.offsetHeight / fs) : 0;
    snapshot();
    E.dragging = true;
    let raf = 0, last = null;
    const apply = () => {
      raf = 0;
      const p = last;
      if (kind === "scale") {
        const d = Math.hypot(p.x - A.x, p.y - A.y);
        w.scale = +clamp(s0 * (d / d0), 0.08, 40).toFixed(3);
        R.eng.restyle(id);
      } else if (kind === "rot") {
        let r = r0 + ((Math.atan2(p.y - C.y, p.x - C.x) - a0) * 180) / Math.PI;
        r = ((r + 540) % 360) - 180;
        if (p.shift) r = Math.round(r / 15) * 15;
        else if (E.snap) for (const k of [-180, -90, 0, 90, 180]) if (Math.abs(r - k) < 4) r = k;
        w.rot = +r.toFixed(1);
        R.eng.restyle(id);
      } else {
        const dx = p.x - p0.x, dy = p.y - p0.y;
        const lx = dx * Math.cos(-rad) - dy * Math.sin(-rad), ly = dx * Math.sin(-rad) + dy * Math.cos(-rad);
        if (kind === "w" && wk) w.p[wk] = +Math.max(0.2, w0 + (lx / fs) * (ax === 0.5 ? 2 : 1) * (ax === 1 ? -1 : 1)).toFixed(2);
        if (kind === "h" && hk) w.p[hk] = +Math.max(0.1, h0 + (ly / fs) * (ay === 0.5 ? 2 : 1) * (ay === 1 ? -1 : 1)).toFixed(2);
        R.eng.refresh(id);
      }
      drawBoxes();
      void ref;
    };
    const move = (ev) => { const p = screenPt(ev); last = { x: p.x, y: p.y, shift: ev.shiftKey }; if (!raf) raf = requestAnimationFrame(apply); };
    const up = () => {
      document.removeEventListener("pointermove", move); document.removeEventListener("pointerup", up);
      E.dragging = false; queueSave(); renderRight(); R.announce();
    };
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerup", up);
  }

  // ======================================================================
  // keyboard
  // ======================================================================
  function onKey(e) {
    if (!E) return;
    const t = e.target;
    const typing = t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);
    const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
    if (k === "escape") {
      if (E.drawKey) { E.drawKey("escape"); e.preventDefault(); return; }
      if ($(".ed-modal")) { $(".ed-modal").remove(); return; }
      if (typing) { t.blur(); return; }
      if (E.sel.length) select([]);
      else if (E.mode === "desk") R.done();
      e.preventDefault();
      return;
    }
    if (typing) return;
    if (E.drawKey) {
      // while drawing: Enter validates, Ctrl+Z takes back the last zone, nothing else
      if (E.drawKey && E.drawKey(k, mod)) e.preventDefault();
      return;
    }
    if (mod && k === "z") { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
    if (mod && k === "y") { e.preventDefault(); redo(); return; }
    if (mod && k === "a") { e.preventDefault(); select(list().map((w) => w.id)); return; }
    if (mod && k === "d") { e.preventDefault(); duplicateSel(); return; }
    if (mod && k === "g") { e.preventDefault(); e.shiftKey ? ungroupSel() : groupSel(); return; }
    if (mod && k === "c") { E.clip = clone(selW()); if (E.clip.length) toast("Copié", "check"); return; }
    if (mod && k === "v") { e.preventDefault(); pasteClip(); return; }
    if (mod && k === "s") { e.preventDefault(); flushSave(); toast("Enregistré", "check"); return; }
    if (k === "delete" || k === "backspace") { e.preventDefault(); removeSel(); return; }
    if (k.startsWith("arrow") && E.sel.length) {
      e.preventDefault();
      snapshot(true);
      const step = e.shiftKey ? 10 : 1, W = R.area.clientWidth, H = R.area.clientHeight;
      for (const w of selW()) {
        if (w.locked) continue;
        if (k === "arrowleft") w.x -= step / W; if (k === "arrowright") w.x += step / W;
        if (k === "arrowup") w.y -= step / H; if (k === "arrowdown") w.y += step / H;
        R.eng.restyle(w.id);
      }
      drawBoxes(); queueSave(); if (E.tab === "pos") updatePosFields();
    }
  }

  // ======================================================================
  // UI controls
  // ======================================================================
  const FMT = {
    pct: (v) => Math.round(v * 100) + " %", x: (v) => "×" + (+v).toFixed(2), em: (v) => (+v).toFixed(1), em0: (v) => (v ? (+v).toFixed(1) : "Auto"),
    s: (v) => (v > 0 ? "+" : "") + (+v).toFixed(1) + " s", deg: (v) => Math.round(v) + "°", int: (v) => String(Math.round(v)), min: (v) => v + " min", px: (v) => (+v).toFixed(0) + " px",
    raw: (v) => String(+(+v).toFixed(2)),
  };
  function rowEl(label, ctrl, hint, cls = "") {
    const r = h(`<div class="ec-row ${cls}">${label ? `<label>${esc(label)}</label>` : ""}</div>`);
    if (ctrl) r.appendChild(ctrl);
    if (hint) r.appendChild(h(`<small class="ec-hint">${hint}</small>`));
    return r;
  }
  function range(label, value, min, max, step, fmt, onInput) {
    const f = typeof fmt === "function" ? fmt : FMT[fmt] || FMT.raw;
    const el = h(`<div class="ec-range"><div class="ec-rh"><label>${esc(label)}</label><output></output></div><input type="range" min="${min}" max="${max}" step="${step}"></div>`);
    const inp = $("input", el), out = $("output", el);
    const paint = () => { inp.style.setProperty("--p", ((inp.value - min) / (max - min)) * 100 + "%"); out.textContent = f(+inp.value); };
    inp.value = value ?? min; paint();
    inp.addEventListener("input", () => { paint(); onInput(+inp.value); });
    out.title = "Double-clic pour saisir une valeur";
    out.addEventListener("dblclick", () => { const v = prompt(label, inp.value); if (v != null && !isNaN(+v)) { inp.value = +v; paint(); onInput(+v); } });
    return el;
  }
  function toggle(label, value, onChange, hint) {
    const el = h(`<div class="ec-tg"><div><b>${esc(label)}</b>${hint ? `<small>${hint}</small>` : ""}</div><button class="tg ${value ? "on" : ""}" role="switch" aria-checked="${!!value}"></button></div>`);
    const b = $("button", el);
    b.onclick = () => { const v = !b.classList.contains("on"); b.classList.toggle("on", v); b.setAttribute("aria-checked", v); onChange(v); };
    return el;
  }
  function dropdown(label, options, value, onChange) {
    const el = h(`<div class="ec-row"><label>${esc(label)}</label><select class="ec-in">${options.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(value) ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></div>`);
    $("select", el).onchange = (e) => onChange(e.target.value);
    return el;
  }
  function color(label, value, onChange, clearable, autoLabel = "Auto") {
    const el = h(`<div class="ec-color"><label>${esc(label)}</label><div class="ec-cw"><input type="color" value="${/^#[0-9a-f]{6}$/i.test(value || "") ? value : "#ffffff"}"><input class="ec-in hex" value="${esc(value || "")}" placeholder="${clearable ? autoLabel : "#ffffff"}" spellcheck="false">${clearable ? `<button class="ec-mini" title="Automatique">${ico("reset")}</button>` : ""}</div></div>`);
    const pick = $("input[type=color]", el), hex = $(".hex", el);
    pick.addEventListener("input", () => { hex.value = pick.value; onChange(pick.value); });
    hex.addEventListener("change", () => { const v = hex.value.trim(); if (!v && clearable) { onChange(""); return; } if (/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(v)) { if (v.length === 7) pick.value = v; onChange(v); } });
    const c = $("button", el); if (c) c.onclick = () => { hex.value = ""; onChange(""); };
    return el;
  }
  function text(label, value, onChange, ph, mono) {
    const el = h(`<div class="ec-row"><label>${esc(label)}</label><input class="ec-in ${mono ? "mono" : ""}" value="${esc(value ?? "")}" placeholder="${esc(ph || "")}" spellcheck="false"></div>`);
    $("input", el).addEventListener("input", debounce((e) => onChange(e.target.value), 220));
    return el;
  }
  function area(label, value, onChange, rows = 4, mono, tokens) {
    const el = h(`<div class="ec-row"><label>${esc(label)}</label><textarea class="ec-in ${mono ? "mono" : ""}" rows="${rows}" spellcheck="false">${esc(value ?? "")}</textarea></div>`);
    const ta = $("textarea", el);
    ta.addEventListener("input", debounce(() => onChange(ta.value), mono ? 600 : 220));
    ta.addEventListener("keydown", (e) => { if (e.key === "Tab" && mono) { e.preventDefault(); ta.setRangeText("  ", ta.selectionStart, ta.selectionEnd, "end"); } e.stopPropagation(); });
    if (tokens) {
      const tk = h(`<div class="ec-tokens"></div>`);
      for (const [t, l] of HW.TOKENS) {
        const b = h(`<button title="${esc(l)}">${esc(t)}</button>`);
        b.onclick = () => { ta.setRangeText(t, ta.selectionStart, ta.selectionEnd, "end"); ta.focus(); onChange(ta.value); };
        tk.appendChild(b);
      }
      el.appendChild(tk);
    }
    return el;
  }
  function seg(label, options, value, onChange) {
    const el = h(`<div class="ec-row">${label ? `<label>${esc(label)}</label>` : ""}<div class="ec-seg"></div></div>`);
    const s = $(".ec-seg", el);
    for (const [v, l, ic] of options) {
      const b = h(`<button class="${String(v) === String(value) ? "on" : ""}" title="${esc(l)}">${ic ? ico(ic) : ""}${ic && !l ? "" : `<span>${esc(l)}</span>`}</button>`);
      b.onclick = () => { $$("button", s).forEach((x) => x.classList.toggle("on", x === b)); onChange(v); };
      s.appendChild(b);
    }
    return el;
  }
  function cards(options, value, onChange, cls = "") {
    const g = h(`<div class="ec-cards ${cls}"></div>`);
    for (const o of options) {
      const b = h(`<button class="${o.v === value ? "on" : ""}">${o.icon ? ico(o.icon) : ""}<span>${esc(o.label)}</span></button>`);
      if (o.font) { b.style.fontFamily = `"${o.font}"`; HW.loadFont(o.font); }
      b.onclick = () => { $$("button", g).forEach((x) => x.classList.toggle("on", x === b)); onChange(o.v, o); };
      g.appendChild(b);
    }
    return g;
  }
  function fontPicker(value, onChange) {
    const el = h(`<div class="ec-row"><label>Police</label><button class="ec-in ec-font" style="font-family:'${esc(value)}'">${esc(value)}</button></div>`);
    HW.loadFont(value);
    $("button", el).onclick = () => {
      const m = modal(`<h3>Choisir une police</h3><input class="ec-in" placeholder="Rechercher, ou taper le nom d'une police installée…"><div class="ec-fonts"></div>`, "fonts");
      const box = $(".ec-fonts", m), q = $("input", m);
      const draw = () => {
        const s = q.value.trim().toLowerCase();
        box.innerHTML = "";
        for (const [cat, ...fonts] of HW.FONTS) {
          const f = fonts.filter(([n]) => !s || n.toLowerCase().includes(s));
          if (!f.length) continue;
          box.appendChild(h(`<div class="ec-sect">${esc(cat)}</div>`));
          for (const [n] of f) {
            HW.loadFont(n);
            const b = h(`<button class="${n === value ? "on" : ""}" style="font-family:'${esc(n)}'"><span>${esc(n)}</span><em>Hikari 光 12:34</em></button>`);
            b.onclick = () => { onChange(n); m.remove(); };
            box.appendChild(b);
          }
        }
        if (s && !HW.FONTS.some(([, ...f]) => f.some(([n]) => n.toLowerCase() === s))) {
          const b = h(`<button class="custom"><span>Utiliser « ${esc(q.value.trim())} »</span><em>Police Windows ou Google Fonts</em></button>`);
          b.onclick = () => { onChange(q.value.trim()); m.remove(); };
          box.prepend(b);
        }
      };
      q.addEventListener("input", draw);
      q.addEventListener("keydown", (e) => e.stopPropagation());
      draw(); q.focus();
    };
    return el;
  }
  function multi(label, options, value, onChange) {
    const cur = new Set(value || []);
    const el = h(`<div class="ec-row"><label>${esc(label)}</label><div class="ec-chips"></div></div>`);
    for (const [v, l] of options) {
      const b = h(`<button class="${cur.has(v) ? "on" : ""}">${esc(l)}</button>`);
      b.onclick = () => { cur.has(v) ? cur.delete(v) : cur.add(v); b.classList.toggle("on"); onChange(options.map((o) => o[0]).filter((x) => cur.has(x))); };
      $(".ec-chips", el).appendChild(b);
    }
    return el;
  }
  function imagePick(label, value, onChange) {
    const el = h(`<div class="ec-row"><label>${esc(label)}</label><div class="ec-img">${value ? `<div class="th" style="background-image:url('${esc(value)}')"></div>` : ""}<button class="ec-btn">${ico("image")}<span>Choisir un fichier</span></button></div><input class="ec-in" placeholder="…ou coller l'adresse d'une image / d'un GIF" value="${esc(/^https:\/\/media\.hikari\//.test(value || "") ? "" : value || "")}"></div>`);
    $("button", el).onclick = async () => {
      try { const r = await R.call("wPickImage", {}); if (r && r.url) onChange(r.url); }
      catch (e) { toast("Impossible : " + e.message, "x"); }
    };
    $("input", el).addEventListener("change", (e) => { const v = e.target.value.trim(); if (/^https?:\/\//.test(v)) onChange(v); });
    return el;
  }
  function anchorPicker(value, onChange) {
    const el = h(`<div class="ec-row"><label>Point d'ancrage</label><div class="ec-anchor"></div><small class="ec-hint">Le point qui reste fixe quand le contenu change de taille (ex. à droite pour un widget collé au bord droit).</small></div>`);
    const g = $(".ec-anchor", el);
    for (const k of ["tl", "t", "tr", "l", "c", "r", "bl", "b", "br"]) {
      const b = h(`<button class="${k === (value || "c") ? "on" : ""}" title="${k}"><i></i></button>`);
      b.onclick = () => { $$("button", g).forEach((x) => x.classList.toggle("on", x === b)); onChange(k); };
      g.appendChild(b);
    }
    return el;
  }
  // ---------------- cutout drawing ----------------
  function cutTools(w) {
    const n = (w.p.shapes || []).length;
    const box = h(`<div class="ec-cut"><div class="ec-note">${ico("edit")}<span><b>${n ? n + " zone" + (n > 1 ? "s" : "") + " tracée" + (n > 1 ? "s" : "") : "Aucune zone pour l'instant"}.</b> Trace le contour de ce qui doit passer devant tes widgets (ton personnage, un arbre…). Tu peux tracer plusieurs zones.</span></div><div class="ec-row"></div></div>`);
    const row = $(".ec-row", box);
    row.append(
      btn("Tracer une zone", "edit", () => (E.mode === "studio" ? startCut(false) : drawCut(w)), "primary"),
      btn("Annuler la dernière", "reset", () => { if (!n) return; snapshot(); w.p.shapes = w.p.shapes.slice(0, -1); changed(w, "full"); renderRight(); }, n ? "" : "dim"),
      btn("Tout effacer", "minus", () => { if (!n) return; snapshot(); w.p.shapes = []; changed(w, "full"); renderRight(); }, n ? "danger" : "dim"),
    );
    // the zone clicked on the screen can go on its own
    const zi = E.cutZone && E.cutZone.id === w.id ? E.cutZone.z : null;
    if (zi != null && zi < n) row.prepend(btn(`Supprimer la zone cliquée`, "minus", () => {
      snapshot(); w.p.shapes = w.p.shapes.filter((_, i) => i !== zi); E.cutZone = null;
      changed(w, "full"); R.eng.markCut({ id: w.id, z: null }); renderRight();
    }, "danger"));
    return box;
  }
  /** The cutout everything is drawn into: the highest one, or a new one on top of every widget. */
  function cutWidget() {
    const cs = list().filter((w) => w.type === "cutout");
    if (cs.length) return cs[cs.length - 1];
    snapshot();
    const w = HW.newWidget("cutout", 0.06, 0.08);
    list().push(w);
    R.eng.refresh(w.id); R.eng.restack(); queueSave();
    return w;
  }
  /** Drawing happens at full size on the desktop. From the studio, the desktop takes over for the time of the cut;
   *  opened just for the cut, finishing closes the editor and everything is back as before. */
  function startCut(only) {
    if (E.mode === "studio") {
      flushSave();
      R.call("wEditDesktop", { itemId: E.itemId, cut: true }).catch((err) => toast(err.message, "x"));
      return;
    }
    E.cutOnly = only;
    drawCut(cutWidget());
  }
  // ---------------- cutout assistance ----------------
  // Light help that guesses what was meant: the line is pulled onto the nearest strong edge of the picture
  // (a hand-drawn line running along the character's outline means « cut here »), then smoothed and lightened.
  const ASSIST_KEY = "hikari.cutAssist";
  const assistOn = () => { try { return localStorage.getItem(ASSIST_KEY) !== "0"; } catch { return true; } };
  const setAssist = (v) => { try { localStorage.setItem(ASSIST_KEY, v ? "1" : "0"); } catch { } };
  /** Edge strength of the wallpaper as it is on screen, 0 to 1, at a reduced size. Null when it cannot be read. */
  function edgeMap() {
    const snap = R.snapshot && R.snapshot(900);
    if (!snap) return null;
    try {
      const c = snap, W = c.width, H = c.height;
      const d = c.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, W, H).data;
      const G = new Float32Array(W * H);
      for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
        let m = 0;
        for (let ch = 0; ch < 3; ch++) {
          const at = (dx, dy) => d[((y + dy) * W + x + dx) * 4 + ch];
          const gx = at(1, -1) + 2 * at(1, 0) + at(1, 1) - at(-1, -1) - 2 * at(-1, 0) - at(-1, 1);
          const gy = at(-1, 1) + 2 * at(0, 1) + at(1, 1) - at(-1, -1) - 2 * at(0, -1) - at(1, -1);
          m = Math.max(m, gx * gx + gy * gy);
        }
        G[y * W + x] = Math.sqrt(m);
      }
      // scale on the pixels that do have some edge (flat areas would drag it to zero)
      const sample = []; for (let i = 0; i < G.length; i += 3) if (G[i] > 24) sample.push(G[i]);
      if (sample.length < G.length / 3 / 500) return null; // a blank frame (nothing readable)
      sample.sort((u, v) => u - v);
      const top = Math.max(120, sample[Math.floor(sample.length * 0.7)]);
      for (let i = 0; i < G.length; i++) G[i] = Math.min(1, G[i] / top);
      return { G, W, H };
    } catch { return null; }
  }
  /** pts: normalized [x, y] of a closed outline. Returns the assisted outline. */
  function assist(pts, edges) {
    const A = R.area.getBoundingClientRect(), AW = A.width, AH = A.height;
    // evenly spaced points, in screen pixels
    const src = pts.map(([x, y]) => [x * AW, y * AH]), P = [], step = 4;
    for (let i = 0; i < src.length; i++) {
      const a = src[i], b = src[(i + 1) % src.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (let t = 0; t < L; t += step) P.push([a[0] + ((b[0] - a[0]) * t) / L, a[1] + ((b[1] - a[1]) * t) / L]);
    }
    const n = P.length;
    if (n < 6) return pts;
    const at = (i) => P[((i % n) + n) % n];
    if (edges) {
      const sx = edges.W / AW, sy = edges.H / AH;
      const g = (x, y) => {
        x *= sx; y *= sy;
        const x0 = Math.floor(x), y0 = Math.floor(y);
        if (x0 < 0 || y0 < 0 || x0 >= edges.W - 1 || y0 >= edges.H - 1) return 0;
        const fx = x - x0, fy = y - y0, G = edges.G, i = y0 * edges.W + x0;
        return G[i] * (1 - fx) * (1 - fy) + G[i + 1] * fx * (1 - fy) + G[i + edges.W] * (1 - fx) * fy + G[i + edges.W + 1] * fx * fy;
      };
      const RAD = 16, off = new Float32Array(n), nrm = [];
      for (let i = 0; i < n; i++) {
        const a = at(i - 2), b = at(i + 2);
        let nx = -(b[1] - a[1]), ny = b[0] - a[0];
        const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l; nrm.push([nx, ny]);
        let best = 0, bs = -1, bv = 0;
        for (let t = -RAD; t <= RAD; t++) {
          const v = g(P[i][0] + nx * t, P[i][1] + ny * t), sc = v - (Math.abs(t) / RAD) * 0.35;
          if (sc > bs) { bs = sc; best = t; bv = v; }
        }
        // no clear edge nearby: the hand line is kept as it is
        off[i] = bv > 0.32 ? best : NaN;
      }
      // neighbours agree: a jump of a single point to another edge is ignored
      const o2 = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const w = []; for (let k = -3; k <= 3; k++) { const v = off[(i + k + n) % n]; w.push(isNaN(v) ? 0 : v); }
        w.sort((u, v) => u - v); o2[i] = w[3];
      }
      for (let i = 0; i < n; i++) {
        let sum = 0; for (let k = -2; k <= 2; k++) sum += o2[(i + k + n) % n];
        const o = sum / 5;
        P[i] = [P[i][0] + nrm[i][0] * o, P[i][1] + nrm[i][1] * o];
      }
    }
    // smoothing: the trembles of the hand go away, the shape stays
    let Q = P;
    for (let pass = 0; pass < 2; pass++) Q = Q.map((_, i) => {
      let x = 0, y = 0; for (let k = -2; k <= 2; k++) { const q = Q[(i + k + n) % n]; x += q[0]; y += q[1]; }
      return [x / 5, y / 5];
    });
    // fewer points where the line is straight (Douglas-Peucker)
    const keep = new Uint8Array(n); keep[0] = keep[n - 1] = 1;
    const rdp = (i0, i1) => {
      const a = Q[i0], b = Q[i1], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
      let md = 0, mi = -1;
      for (let i = i0 + 1; i < i1; i++) { const dd = Math.abs((Q[i][0] - a[0]) * dy - (Q[i][1] - a[1]) * dx) / L; if (dd > md) { md = dd; mi = i; } }
      if (md > 0.9 && mi > 0) { keep[mi] = 1; rdp(i0, mi); rdp(mi, i1); }
    };
    rdp(0, n - 1);
    return Q.filter((_, i) => keep[i]).map(([x, y]) => [clamp(x / AW, 0, 1), clamp(y / AH, 0, 1)]);
  }

  /** Drawing over the wallpaper. Drag: a freehand zone, closed on release. Click: points joined by lines,
   *  closed on the first point, by double-click or Enter (drags in between add freehand bits to it). */
  function drawCut(w) {
    if (E.drawEnd) return;
    const r = R.area.getBoundingClientRect();
    const ov = h(`<div id="ed-draw"><svg viewBox="0 0 1000 1000" preserveAspectRatio="none"><g class="old"></g><g class="auto"></g><path class="cur"/><path class="band"/><path class="dots"/><path class="first"/><path class="apos"/><path class="aneg"/></svg>
      <div class="ed-draw-top"><div class="ed-cutmode"><button data-m="draw" title="Trace la zone toi-même">${ico("edit")}<span>Tracer</span></button><button data-m="auto" title="Clique sur un objet : Hikari trouve son contour">${ico("sparkles")}<span>Auto</span></button></div>
      <span class="tx"><span></span></span><span class="ed-auto-st" hidden></span>
      <label class="ed-assist" title="Lisse ton tracé et l'accroche aux contours du fond quand il passe tout près"><input type="checkbox"><i></i><span>Assistance</span></label></div>
      <div class="ed-draw-tip"></div></div>`);
    Object.assign(ov.style, { left: r.left + "px", top: r.top + "px", width: r.width + "px", height: r.height + "px" });
    const path = $("path.cur", ov), band = $("path.band", ov), dots = $("path.dots", ov), first = $("path.first", ov), old = $("g.old", ov);
    const chk = $(".ed-assist input", ov);
    chk.checked = assistOn();
    chk.onchange = () => { setAssist(chk.checked); toast(chk.checked ? "Assistance activée : lissage et accroche aux contours" : "Assistance désactivée : ton tracé est gardé tel quel", chk.checked ? "sparkles" : "minus"); };
    // zones already traced, so you see what is cut while drawing the next one
    const showOld = () => { old.innerHTML = (w.p.shapes || []).map((z) => `<path d="${HW.cutPath(z)}"/>`).join(""); };
    showOld();
    ov.addEventListener("dragstart", (e) => e.preventDefault());
    ov.addEventListener("contextmenu", (e) => e.preventDefault());

    // ---- « Auto »: click an object, the model finds its outline (MobileSAM, run by the app) ----
    const MODE_KEY = "hikari.cutMode";
    const HINTS = {
      draw: "<b>Glisse</b> pour tracer à main levée · <b>clique</b> pour poser des points, puis clique le premier point pour fermer · <b>Entrée</b> pour valider",
      auto: "<b>Clique</b> sur ce que tu veux découper · <b>clic droit</b> pour en retirer une partie · <b>molette</b> : zone plus petite ou plus grande · <b>Entrée</b> pour l'ajouter",
    };
    const hint = $(".ed-draw-top .tx > span", ov), stEl = $(".ed-auto-st", ov);
    const ag = $("g.auto", ov), apos = $("path.apos", ov), aneg = $("path.aneg", ov);
    const A = { prepared: false, preparing: null, points: [], zones: [], idx: -1, seq: 0 };
    let mode = "draw";
    const status = (t) => { stEl.hidden = !t; stEl.innerHTML = t || ""; };
    const showAuto = () => {
      const z = A.zones[A.idx];
      ag.innerHTML = z ? z.shapes.map((sh) => `<path d="${HW.cutPath(sh)}"/>`).join("") : "";
      const dotsOf = (l) => A.points.filter((q) => q[2] === l).map(([x, y]) => `M${f(x)} ${f(y)}l0 0`).join("");
      apos.setAttribute("d", dotsOf(1)); aneg.setAttribute("d", dotsOf(0));
      if (mode === "auto" && !A.preparing) status(z && A.zones.length > 1 ? `Taille ${A.idx + 1} / ${A.zones.length}` : "");
    };
    const autoClear = () => { A.seq++; A.points = []; A.zones = []; A.idx = -1; showAuto(); };
    /** Asks before the one-time model download. Resolves true to go on. */
    const askDownload = (mb) => new Promise((done) => {
      const box = h(`<span class="ed-auto-ask">La découpe auto utilise un modèle de ${mb} Mo, téléchargé une seule fois.</span>`);
      const close = (v) => { box.parentNode && box.parentNode.removeChild(box); done(v); };
      box.append(btn("Télécharger", "download", () => close(true), "primary"), btn("Plus tard", "", () => close(false)));
      $(".ed-draw-top", ov).appendChild(box);
    });
    function autoPrepare() {
      if (A.prepared) return Promise.resolve(true);
      if (A.preparing) return A.preparing;
      A.preparing = (async () => {
        const st = await R.call("wCutState");
        if (!st.ready) {
          if (!(await askDownload(st.sizeMB))) return false;
          status("Téléchargement du modèle…");
          await R.call("wCutDownload", {}, 20 * 60000);
        }
        const snap = R.snapshot && R.snapshot(1024);
        if (!snap) { toast("Ce fond ne se lit pas : la découpe auto marche sur les images et les vidéos", "x"); return false; }
        status("Lecture du fond…");
        await R.call("wCutPrepare", { image: snap.toDataURL("image/jpeg", 0.92) }, 120000);
        return (A.prepared = true);
      })().catch((err) => { toast("Découpe auto impossible : " + err.message, "x"); return false; })
        .finally(() => { A.preparing = null; status(""); showAuto(); });
      return A.preparing;
    }
    async function autoRun() {
      const my = ++A.seq;
      if (!A.points.length) { A.zones = []; A.idx = -1; showAuto(); return; }
      try {
        const res = await R.call("wCutPoint", { points: A.points });
        if (my !== A.seq) return;
        const prev = A.zones[A.idx];
        A.zones = res.zones || [];
        if (!A.zones.length) { A.idx = -1; toast("Rien de net à cet endroit : essaie un peu à côté", "x"); }
        else if (prev && A.points.length > 1) {
          // refining: stay near the size that was chosen
          A.idx = A.zones.reduce((b, z, i) => (Math.abs(z.area - prev.area) < Math.abs(A.zones[b].area - prev.area) ? i : b), 0);
        } else A.idx = A.zones.reduce((b, z, i) => (z.score > A.zones[b].score ? i : b), 0); // the zone the model is surest of
        showAuto();
      } catch (err) { if (my === A.seq) toast("Découpe auto impossible : " + err.message, "x"); }
    }
    async function autoClick(p, label) {
      if (!(await autoPrepare())) { if (!A.prepared) setMode("draw"); return; }
      if (!A.points.length && label === 0) return toast("Clique d'abord sur ce que tu veux découper", "x");
      A.points.push([+p[0].toFixed(4), +p[1].toFixed(4), label]);
      showAuto();
      autoRun();
    }
    const autoCommit = () => {
      const z = A.zones[A.idx];
      if (!z) return false;
      snapshot();
      w.p.shapes = (w.p.shapes || []).concat(z.shapes.map((sh) => sh.map(([x, y]) => [+x.toFixed(4), +y.toFixed(4)])));
      changed(w, "full"); renderRight(); showOld(); count();
      autoClear();
      toast("Zone ajoutée · clique un autre objet, ou Entrée pour valider", "check");
      return true;
    };
    function setMode(m) {
      mode = m === "auto" ? "auto" : "draw";
      try { localStorage.setItem(MODE_KEY, mode); } catch { }
      $$(".ed-cutmode button", ov).forEach((b) => b.classList.toggle("on", b.dataset.m === mode));
      ov.classList.toggle("auto", mode === "auto");
      hint.innerHTML = HINTS[mode];
      poly = free = null; press = null; hover = null; show();
      autoClear(); status("");
      if (mode === "auto") autoPrepare().then((ok) => { if (!ok && mode === "auto" && !A.prepared) setMode("draw"); });
    }
    $$(".ed-cutmode button", ov).forEach((b) => (b.onclick = () => setMode(b.dataset.m)));
    ov.addEventListener("wheel", (e) => {
      if (mode !== "auto" || A.zones.length < 2) return;
      e.preventDefault();
      A.idx = clamp(A.idx + (e.deltaY > 0 ? 1 : -1), 0, A.zones.length - 1);
      showAuto();
    }, { passive: false });

    const f = (v) => (v * 1000).toFixed(1);
    const norm = (e) => [clamp((e.clientX - r.left) / r.width, 0, 1), clamp((e.clientY - r.top) / r.height, 0, 1)];
    const scr = (p) => [r.left + p[0] * r.width, r.top + p[1] * r.height];
    let free = null;      // freehand zone being drawn
    let poly = null;      // { pts, marks: indexes of clicked points }
    let press = null;     // pointer held: { x, y, drag }
    let hover = null;
    const nearFirst = (e) => poly && poly.marks.length >= 3 && Math.hypot(e.clientX - scr(poly.pts[0])[0], e.clientY - scr(poly.pts[0])[1]) < 14;
    const show = () => {
      const line = free || (poly && poly.pts);
      path.setAttribute("d", line && line.length > 1 ? "M" + line.map(([x, y]) => `${f(x)} ${f(y)}`).join("L") : "");
      const lastP = poly && poly.pts[poly.pts.length - 1];
      band.setAttribute("d", poly && hover && !press ? `M${f(lastP[0])} ${f(lastP[1])}L${f(hover[0])} ${f(hover[1])}` : "");
      dots.setAttribute("d", poly ? poly.marks.map((i) => `M${f(poly.pts[i][0])} ${f(poly.pts[i][1])}l0 0`).join("") : "");
      first.setAttribute("d", poly ? `M${f(poly.pts[0][0])} ${f(poly.pts[0][1])}l0 0` : "");
      first.classList.toggle("near", !!(poly && hover && hover.near));
    };
    let warned = false;
    const commit = (z) => {
      if (z.length < 3) return toast("Il faut au moins trois points", "x");
      const A = r.width * r.height;
      let area = 0; for (let i = 0; i < z.length; i++) { const a = z[i], b = z[(i + 1) % z.length]; area += (a[0] * b[1] - b[0] * a[1]) * A; }
      if (Math.abs(area / 2) < 150) return toast("Trace un contour un peu plus grand", "x");
      let out = z;
      if (chk.checked) {
        const edges = edgeMap();
        if (!edges && !warned) { warned = true; toast("Ce fond ne se lit pas : l'assistance lisse seulement ton tracé", "sparkles"); }
        out = assist(z, edges);
      }
      snapshot();
      w.p.shapes = (w.p.shapes || []).concat([out.map(([x, y]) => [+x.toFixed(4), +y.toFixed(4)])]);
      changed(w, "full"); renderRight(); showOld(); count();
      toast("Zone ajoutée · Entrée pour valider, ou trace une autre zone", "check");
    };
    const closePoly = () => {
      if (!poly) return false;
      const z = poly.pts; poly = null; show();
      // a double-click leaves the same point twice
      commit(z.filter((p, i) => i === 0 || Math.hypot((p[0] - z[i - 1][0]) * r.width, (p[1] - z[i - 1][1]) * r.height) > 3));
      return true;
    };

    ov.addEventListener("pointerdown", (e) => {
      if (e.target.closest(".ed-draw-tip, .ed-draw-top")) return;
      if (mode === "auto") {
        if (e.button !== 0 && e.button !== 2) return;
        e.preventDefault(); e.stopPropagation();
        autoClick(norm(e), e.button === 2 || e.altKey ? 0 : 1);
        return;
      }
      if (e.button !== 0) return;
      e.preventDefault(); e.stopPropagation();
      ov.setPointerCapture(e.pointerId);
      if (nearFirst(e)) { closePoly(); press = null; return; }
      press = { x: e.clientX, y: e.clientY, drag: false, last: [e.clientX, e.clientY] };
      show();
    });
    ov.addEventListener("pointermove", (e) => {
      if (!press) {
        if (poly) { hover = Object.assign(norm(e), { near: nearFirst(e) }); show(); }
        return;
      }
      if (!press.drag && Math.hypot(e.clientX - press.x, e.clientY - press.y) < 5) return;
      if (!press.drag) {
        press.drag = true;
        if (poly) poly.pts.push(norm({ clientX: press.x, clientY: press.y }));
        else free = [norm({ clientX: press.x, clientY: press.y })];
      }
      // a point every few pixels: smooth enough, and the saved outline stays small
      if (Math.hypot(e.clientX - press.last[0], e.clientY - press.last[1]) < 4) return;
      press.last = [e.clientX, e.clientY];
      (poly ? poly.pts : free).push(norm(e));
      show();
    });
    const up = (e) => {
      if (!press) return;
      const p = press; press = null;
      if (!p.drag) {
        // a click: one more point
        const q = norm(e);
        if (!poly) poly = { pts: [q], marks: [0] };
        else { poly.pts.push(q); poly.marks.push(poly.pts.length - 1); }
      } else if (free) { const z = free; free = null; commit(z); }
      else if (poly) { poly.marks.push(poly.pts.length - 1); }
      show();
    };
    ov.addEventListener("pointerup", up);
    ov.addEventListener("pointercancel", () => { press = null; free = null; show(); });
    ov.addEventListener("dblclick", (e) => { if (!e.target.closest(".ed-draw-tip, .ed-draw-top") && poly && poly.marks.length >= 3) closePoly(); });

    E.drawUndo = () => { if (!(w.p.shapes || []).length) return; snapshot(); w.p.shapes = w.p.shapes.slice(0, -1); changed(w, "full"); renderRight(); showOld(); count(); };
    /** Keys while drawing. Returns true when the key was used. */
    E.drawKey = (k, mod) => {
      if (k === "enter") { if (!(mode === "auto" ? autoCommit() : closePoly())) E.drawEnd(); return true; }
      if (k === "escape") {
        if (mode === "auto" && A.points.length) { autoClear(); toast("Sélection effacée", "minus"); }
        else if (poly || free) { poly = free = null; show(); toast("Tracé en cours effacé", "minus"); } else E.drawEnd();
        return true;
      }
      if (mode === "auto" && A.points.length && (k === "backspace" || (mod && k === "z"))) { A.points.pop(); autoRun(); return true; }
      if (k === "backspace" || (mod && k === "z")) {
        if (poly) {
          // back to the previous clicked point
          poly.marks.pop();
          if (!poly.marks.length) poly = null; else poly.pts.length = poly.marks[poly.marks.length - 1] + 1;
          show();
        } else if (mod) E.drawUndo();
        return true;
      }
      return false;
    };
    root.appendChild(ov);
    const back = btn("Annuler la dernière zone", "reset", () => E.drawUndo && E.drawUndo());
    // every cutout of this wallpaper goes, the other widgets stay
    const wipe = btn("Supprimer les découpes", "minus", () => {
      const cs = list().filter((x) => x.type === "cutout" && ((x.p.shapes || []).length || x !== w));
      if (!cs.length && !(w.p.shapes || []).length) return;
      snapshot();
      w.p.shapes = [];
      const gone = new Set(list().filter((x) => x.type === "cutout" && x !== w).map((x) => x.id));
      R.eng.list.splice(0, R.eng.list.length, ...list().filter((x) => !gone.has(x.id)));
      gone.forEach((id) => R.eng.refresh(id));
      changed(w, "full"); renderRight(); showOld(); count();
      toast("Découpes supprimées · Ctrl+Z pour les récupérer", "minus");
    }, "danger");
    const done = btn("Valider", "check", () => { if (!(mode === "auto" ? autoCommit() : closePoly())) E.drawEnd(); }, "primary");
    $(".ed-draw-tip", ov).append(wipe, back, done);
    const count = () => {
      back.classList.toggle("dim", !(w.p.shapes || []).length);
      wipe.classList.toggle("dim", !list().some((x) => x.type === "cutout" && (x.p.shapes || []).length));
    };
    count();
    setMode((() => { try { return localStorage.getItem(MODE_KEY); } catch { return null; } })() === "auto" ? "auto" : "draw");
    document.body.classList.add("ed-drawing");
    select([]);
    E.drawEnd = () => {
      ov.remove(); document.body.classList.remove("ed-drawing"); E.drawEnd = E.drawUndo = E.drawKey = null;
      // a cutout left empty is no use: it goes
      if (!(w.p.shapes || []).length && list().includes(w)) { R.eng.list.splice(R.eng.list.indexOf(w), 1); R.eng.refresh(w.id); R.eng.restack(); }
      flushSave();
      if (E.cutOnly) { E.cutOnly = false; R.done(); return; }
      if (!list().includes(w)) { select([]); renderLeft(); return; }
      select([w.id]); renderLeft();
      toast("Découpe enregistrée : monte un widget au-dessus d'elle dans « Calques » pour qu'il reste devant", "check");
    };
    renderRight();
  }

  function btn(label, icon, onClick, cls = "") { const b = h(`<button class="ec-btn ${cls}">${icon ? ico(icon) : ""}<span>${esc(label)}</span></button>`); b.onclick = onClick; return b; }
  function sect(t) { return h(`<div class="ec-sect">${esc(t)}</div>`); }

  function modal(inner, cls = "") {
    const m = h(`<div class="ed-modal ${cls}"><div class="ed-mbox edp">${inner}<button class="ec-close" title="Fermer">${ico("minus")}</button></div></div>`);
    m.addEventListener("pointerdown", (e) => { if (e.target === m) m.remove(); });
    $(".ec-close", m).onclick = () => m.remove();
    root.appendChild(m);
    return m;
  }

  function toast(msg, icon = "check") {
    const box = $("#ed-toasts"); if (!box) return;
    const t = h(`<div class="ed-toast edp">${ico(icon)}<span>${esc(msg)}</span></div>`);
    box.appendChild(t);
    setTimeout(() => { t.classList.add("out"); setTimeout(() => t.remove(), 400); }, 2600);
  }
  ED.toast = toast;

  // ======================================================================
  // bottom bar
  // ======================================================================
  function renderBar() {
    const bar = $("#ed-bar");
    bar.innerHTML = `
      <div class="eb-grp"><button data-b="undo" title="Annuler (Ctrl+Z)">${ico("reset")}</button><button data-b="redo" title="Rétablir (Ctrl+Y)" class="flip">${ico("reset")}</button></div>
      <div class="eb-grp">
        <button data-b="snap" class="lbl ${E.snap ? "on" : ""}" title="Aimanter aux bords, au centre et aux autres widgets (Alt pour ignorer)">${ico("flag")}<span>Aimants</span></button>
        <button data-b="test" class="lbl ${E.test ? "on" : ""}" title="Essayer les boutons des widgets">${ico("play")}<span>Tester</span></button>
        <button data-b="clean" class="lbl" title="Voir le résultat sans les cadres">${ico("sparkles")}<span>Aperçu</span></button>
        <button data-b="panels" class="lbl ${E.panels ? "on" : ""}" title="Afficher / masquer les panneaux">${ico("open")}<span>Panneaux</span></button>
        <button data-b="cut" class="lbl" title="Trace le contour de ton personnage : les widgets placés sous la découpe passent derrière">${ico("edit")}<span>Découpe</span></button>
      </div>
      <button data-b="help" class="ghost" title="Raccourcis">?</button>
      ${E.mode === "desk" ? `<button data-b="done" class="primary">${ico("check")}<span>Terminé</span></button>` : `<span class="eb-saved" title="Enregistré automatiquement">${ico("check")}</span>`}`;
    bar.onclick = (e) => {
      const b = e.target.closest("[data-b]")?.dataset.b; if (!b) return;
      if (b === "undo") undo();
      if (b === "redo") redo();
      if (b === "snap") { E.snap = !E.snap; renderBar(); }
      if (b === "test") { E.test = !E.test; document.body.classList.toggle("ed-test", E.test); renderBar(); drawBoxes(); toast(E.test ? "Clique sur les boutons des widgets pour les essayer" : "Retour à l'édition", E.test ? "play" : "edit"); }
      if (b === "clean") { const on = document.body.classList.toggle("ed-clean"); e.target.closest("button").classList.toggle("on", on); }
      if (b === "panels") { E.panels = !E.panels; document.body.classList.toggle("ed-nopanels", !E.panels); renderBar(); onResize(); }
      if (b === "help") toast("Glisser : déplacer · Coins : agrandir · Rond du haut : tourner · Ctrl+Z annuler · Ctrl+D dupliquer · Suppr effacer · Maj+clic : plusieurs · Alt : sans aimant", "sparkles");
      if (b === "done") { flushSave(); R.done(); }
      if (b === "cut") startCut(false);
    };
    renderBarState();
  }
  function renderBarState() {
    const u = $('#ed-bar [data-b="undo"]'), r = $('#ed-bar [data-b="redo"]');
    if (u) u.disabled = !E.hist.length;
    if (r) r.disabled = !E.fut.length;
  }

  // ======================================================================
  // left panel: add · layers · presets
  // ======================================================================
  function renderLeft() {
    const L = $("#ed-left"); if (!L) return;
    const scroll = $(".ec-scroll", L)?.scrollTop || 0;
    L.innerHTML = `<div class="ec-tabs"><button data-l="add" class="${E.left === "add" ? "on" : ""}">${ico("plus")}<span>Ajouter</span></button><button data-l="layers" class="${E.left === "layers" ? "on" : ""}">${ico("open")}<span>Calques <em>${list().length}</em></span></button><button data-l="presets" class="${E.left === "presets" ? "on" : ""}">${ico("star")}<span>Presets</span></button></div><div class="ec-scroll"></div>`;
    $$(".ec-tabs button", L).forEach((b) => (b.onclick = () => { E.left = b.dataset.l; renderLeft(); }));
    const box = $(".ec-scroll", L);
    if (E.left === "add") renderAdd(box);
    else if (E.left === "layers") renderLayers(box);
    else renderPresets(box);
    if (E.left === E.lastLeft) box.scrollTop = scroll;
    E.lastLeft = E.left;
  }

  function renderAdd(box) {
    const q = h(`<input class="ec-in" placeholder="Rechercher un widget…" value="${esc(E.q)}">`);
    q.addEventListener("input", debounce(() => { E.q = q.value; drawList(); }, 120));
    q.addEventListener("keydown", (e) => e.stopPropagation());
    const chips = h(`<div class="ec-chips cats"></div>`);
    for (const [k, l] of [["all", "Tout"]].concat(HW.CATS)) {
      const b = h(`<button class="${E.cat === k ? "on" : ""}">${esc(l)}</button>`);
      b.onclick = () => { E.cat = k; $$("button", chips).forEach((x) => x.classList.toggle("on", x === b)); drawList(); };
      chips.appendChild(b);
    }
    const listEl = h(`<div class="ec-types"></div>`);
    box.append(q, chips, listEl);
    function drawList() {
      listEl.innerHTML = "";
      const s = E.q.trim().toLowerCase();
      for (const [cat, catName] of HW.CATS) {
        if (E.cat !== "all" && E.cat !== cat) continue;
        const types = Object.values(T).filter((t) => !t.noAdd && t.cat === cat && (!s || (t.name + " " + t.desc).toLowerCase().includes(s)));
        if (!types.length) continue;
        listEl.appendChild(h(`<div class="ec-sect">${esc(catName)}</div>`));
        for (const t of types) {
          const c = h(`<button class="ec-type tile" title="${esc((t.desc || t.name) + (t.interactive ? " · Cliquable sur le bureau" : ""))}"><span class="ic">${ico(t.icon)}</span><b>${esc(t.name)}</b>${t.variants.length > 1 ? `<em>${t.variants.length}</em>` : ""}${t.interactive ? `<i class="clk" aria-label="Cliquable">${ico("play")}</i>` : ""}</button>`);
          c.onclick = () => { if (!c._dragged) addWidget(t.type); c._dragged = false; };
          c.addEventListener("pointerdown", (e) => paletteDrag(e, c, t.type));
          listEl.appendChild(c);
        }
      }
      if (!listEl.childElementCount) listEl.appendChild(h(`<div class="ec-empty">Aucun widget ne correspond.</div>`));
    }
    drawList();
  }

  function renderLayers(box) {
    const L = list();
    if (!L.length) { box.appendChild(h(`<div class="ec-empty">${ico("plus")}<b>Aucun widget sur ce fond</b><span>Ajoute-en depuis l'onglet « Ajouter », ou applique un preset.</span></div>`)); return; }
    box.appendChild(h(`<small class="ec-hint">Le premier de la liste passe devant les autres.</small>`));
    for (let i = L.length - 1; i >= 0; i--) {
      const w = L[i];
      const inG = grouped(w);
      // a group: one header above its members (they sit side by side in the order)
      if (inG && (i === L.length - 1 || L[i + 1].g !== w.g)) {
        const ms = membersOf(w.g), all = ms.every((m) => E.sel.includes(m.id)) && E.sel.length === ms.length;
        const gh = h(`<div class="ec-layer grp ${all ? "on" : ""}" title="Clique pour choisir tout le groupe"><span class="ic">${ico("link")}</span><span class="nm">${esc(w.gn || "Groupe")} · ${ms.length}</span>
          <button data-a="ungroup" title="Défaire le groupe">${ico("x")}</button></div>`);
        gh.onclick = (e) => {
          if (e.target.closest("[data-a]")) { select(ms.map((m) => m.id)); ungroupSel(); return; }
          select(ms.map((m) => m.id), e.shiftKey || e.ctrlKey);
        };
        box.appendChild(gh);
      }
      const r = h(`<div class="ec-layer ${inG ? "in-grp" : ""} ${E.sel.includes(w.id) ? "on" : ""} ${w.hidden ? "off" : ""}" data-id="${w.id}">
        <span class="ic">${ico(T[w.type]?.icon || "sparkles")}</span><span class="nm">${esc(layerName(w))}</span>
        <button data-a="up" title="Monter">${ico("up")}</button><button data-a="down" title="Descendre">${ico("down")}</button>
        <button data-a="hide" title="${w.hidden ? "Afficher" : "Masquer"}" class="${w.hidden ? "act" : ""}">${ico(w.hidden ? "minus" : "sparkles")}</button>
        <button data-a="lock" title="${w.locked ? "Déverrouiller" : "Verrouiller"}" class="${w.locked ? "act" : ""}">${ico("check")}</button></div>`);
      r.onclick = (e) => {
        const a = e.target.closest("[data-a]")?.dataset.a;
        if (a === "up") return moveOrder(w, "up");
        if (a === "down") return moveOrder(w, "down");
        if (a === "hide") { snapshot(); w.hidden = !w.hidden; changed(w, "s"); renderLeft(); return; }
        if (a === "lock") { snapshot(); w.locked = !w.locked; changed(w, "geo"); renderLeft(); return; }
        select([w.id], e.shiftKey || e.ctrlKey);
      };
      box.appendChild(r);
    }
  }

  function presetCard(p, own) {
    const types = [...new Set((p.widgets || []).map((w) => T[w.type]?.icon || "sparkles"))].slice(0, 6);
    const c = h(`<div class="ec-preset"><div class="ph"><b>${esc(p.name)}</b><small>${(p.widgets || []).length} widget${(p.widgets || []).length > 1 ? "s" : ""}</small><span class="ics">${types.map((t) => ico(t)).join("")}</span></div>
      <div class="pa"><button data-a="replace" class="primary">Utiliser</button><button data-a="add">Ajouter</button><button data-a="to" title="Appliquer à d'autres fonds">${ico("open")}<span>Autres fonds…</span></button>${own ? `<button data-a="update" title="Remplacer ce preset par la mise en page actuelle">${ico("download")}</button><button data-a="del" title="Supprimer" class="danger">${ico("minus")}</button>` : ""}</div></div>`);
    c.onclick = async (e) => {
      const a = e.target.closest("[data-a]")?.dataset.a; if (!a) return;
      const fresh = () => regid(clone(p.widgets || []).map((w) => ({ ...w, id: U.uid() })));
      if (a === "replace") { snapshot(); R.eng.setLayout(fresh(), { noEnter: false }); E.sel = []; afterBulk(); toast(`Preset « ${p.name} » appliqué`, "star"); }
      if (a === "add") { snapshot(); const add = fresh(); list().push(...add); R.eng.setLayout(list(), { noEnter: true }); select(add.map((w) => w.id)); afterBulk(); toast(`${add.length} widget(s) ajouté(s)`, "plus"); }
      if (a === "to") applyToOthers(p.widgets || [], p.name);
      if (a === "update") { const r = await R.call("wPresetSave", { id: p.id, name: p.name, widgets: clone(list()) }); E.presets = r || E.presets; renderLeft(); toast("Preset mis à jour", "check"); }
      if (a === "del") { if (!confirmBox(`Supprimer le preset « ${p.name} » ?`)) return; const r = await R.call("wPresetDelete", { id: p.id }); E.presets = r || []; renderLeft(); toast("Preset supprimé", "minus"); }
    };
    return c;
  }
  const confirmBox = (msg) => window.confirm(msg);
  function afterBulk() { renderLeft(); renderRight(); drawBoxes(); queueSave(); R.announce(); }

  function renderPresets(box) {
    const save = h(`<div class="ec-card"><b>Enregistrer comme preset</b><small>Garde cette mise en page pour la remettre sur n'importe quel fond.</small><div class="ec-line"><input class="ec-in" placeholder="Nom du preset" value=""><button class="ec-btn primary">${ico("star")}<span>Enregistrer</span></button></div></div>`);
    const inp = $("input", save);
    inp.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter") $("button", save).click(); });
    $("button", save).onclick = async () => {
      if (!list().length) return toast("Ajoute d'abord des widgets", "x");
      const name = inp.value.trim() || `Preset ${E.presets.length + 1}`;
      try { const r = await R.call("wPresetSave", { name, widgets: clone(list()) }); E.presets = r || E.presets; renderLeft(); toast(`Preset « ${name} » enregistré`, "star"); }
      catch (e) { toast("Échec : " + e.message, "x"); }
    };
    box.appendChild(save);
    const share = h(`<div class="ec-card"><b>Partager</b><small>Enregistre cette mise en page dans un petit fichier à envoyer à un ami, ou ouvre celui qu'on t'a envoyé.</small><div class="ec-line wrap"></div></div>`);
    $(".ec-line", share).append(
      btn("Exporter", "download", async () => {
        if (!list().length) return toast("Ajoute d'abord des widgets", "x");
        try { const r = await R.call("wExport", { name: E.title || "Mise en page", widgets: clone(list()) }); if (r && r.saved) toast(`Enregistré : ${r.file}`, "check"); }
        catch (e) { toast("Échec : " + e.message, "x"); }
      }),
      btn("Importer", "open", async () => {
        try {
          const r = await R.call("wImport", {});
          if (!r || !Array.isArray(r.widgets)) return;
          presetCard({ name: r.name, widgets: r.widgets }, false).querySelector('[data-a="replace"]').click();
        } catch (e) { toast(e.message, "x"); }
      }));
    box.appendChild(share);
    box.appendChild(sect("Mes presets"));
    if (!E.presets.length) box.appendChild(h(`<div class="ec-empty small">Tes presets apparaîtront ici.</div>`));
    E.presets.forEach((p) => box.appendChild(presetCard(p, true)));
    const builtins = HW.BUILTIN_PRESETS();
    box.appendChild(sect("Kits prêts à l'emploi"));
    box.appendChild(h(`<div class="ec-note">Des widgets déjà groupés : ils bougent et réagissent à la musique ensemble.</div>`));
    builtins.filter((p) => p.kit).forEach((p) => box.appendChild(presetCard(p, false)));
    box.appendChild(sect("Presets Hikari"));
    builtins.filter((p) => !p.kit).forEach((p) => box.appendChild(presetCard(p, false)));
    box.appendChild(sect("Mise en page par défaut"));
    const def = h(`<div class="ec-card"><small>Elle s'affiche sur tous les fonds qui n'ont pas leurs propres widgets.</small><div class="ec-line wrap"></div></div>`);
    const line = $(".ec-line", def);
    line.append(
      btn("Utiliser celle-ci par défaut", "check", async () => { await R.call("wSetDefault", { widgets: clone(list()) }); toast("Mise en page par défaut enregistrée", "check"); }),
      btn("Aucune par défaut", "minus", async () => { await R.call("wSetDefault", { widgets: null }); toast("Plus de mise en page par défaut", "minus"); }),
    );
    if (E.own) line.append(btn("Ce fond suit la mise en page par défaut", "reset", async () => {
      if (!confirmBox("Les widgets propres à ce fond seront remplacés par la mise en page par défaut. Continuer ?")) return;
      snapshot(); const r = await R.call("wClear", { itemId: E.itemId }); E.own = false; R.eng.setLayout((r && r.widgets) || [], { noEnter: true }); E.sel = []; renderLeft(); renderRight(); drawBoxes(); R.announce(); toast("Ce fond suit maintenant la mise en page par défaut", "check");
    }));
    box.appendChild(def);
  }

  async function applyToOthers(widgets, name) {
    let lib = [];
    try { lib = (await R.call("wLibrary", {})) || []; } catch (e) { return toast("Bibliothèque indisponible", "x"); }
    const chosen = new Set();
    let mode = "replace";
    const m = modal(`<h3>Appliquer « ${esc(name)} » à d'autres fonds</h3><small class="ec-hint">Les widgets sont copiés : chaque fond garde ensuite sa propre version, que tu peux retoucher.</small>
      <div class="ec-line"><button class="ec-btn" data-q="all">Tout sélectionner</button><button class="ec-btn" data-q="fav">${ico("heart")}<span>Favoris</span></button><button class="ec-btn" data-q="none">Aucun</button><span class="eb-sp"></span><span class="ec-count">0 fond</span></div>
      <div class="ec-pick"></div><div class="ec-line"></div><div class="ec-line end"><button class="ec-btn" data-x>Annuler</button><button class="ec-btn primary" data-ok>${ico("check")}<span>Appliquer</span></button></div>`, "wide");
    const grid = $(".ec-pick", m);
    const paint = () => { $$(".pk", grid).forEach((k) => k.classList.toggle("on", chosen.has(k.dataset.id))); $(".ec-count", m).textContent = `${chosen.size} fond${chosen.size > 1 ? "s" : ""}`; };
    for (const it of lib) {
      if (it.id === E.itemId) continue;
      const sh = it.type === "shader" && window.HIKARI_SHADERS ? (window.HIKARI_SHADERS[it.shaderId] || {}).thumb : null;
      const k = h(`<button class="pk" data-id="${esc(it.id)}"><i style="${it.thumbUrl ? `background-image:url('${esc(it.thumbUrl)}')` : sh ? `background:${sh}` : "background:#1a1030"}"></i><span>${esc(it.title)}</span>${it.hasWidgets ? `<em title="A déjà des widgets">${ico("sparkles")}</em>` : ""}<b>${ico("check")}</b></button>`);
      k.onclick = () => { chosen.has(it.id) ? chosen.delete(it.id) : chosen.add(it.id); paint(); };
      grid.appendChild(k);
    }
    $$("[data-q]", m).forEach((b) => (b.onclick = () => {
      chosen.clear();
      if (b.dataset.q === "all") lib.forEach((x) => x.id !== E.itemId && chosen.add(x.id));
      if (b.dataset.q === "fav") lib.forEach((x) => x.favorite && x.id !== E.itemId && chosen.add(x.id));
      paint();
    }));
    $$(".ec-line", m)[1].appendChild(seg("Sur ces fonds", [["replace", "Remplacer leurs widgets"], ["add", "Ajouter aux leurs"]], mode, (v) => (mode = v)));
    $("[data-x]", m).onclick = () => m.remove();
    $("[data-ok]", m).onclick = async () => {
      if (!chosen.size) return toast("Choisis au moins un fond", "x");
      try {
        const r = await R.call("wPresetApply", { widgets: clone(widgets), itemIds: [...chosen], mode });
        m.remove(); toast(`Appliqué à ${(r && r.count) || chosen.size} fond(s)`, "star");
      } catch (e) { toast("Échec : " + e.message, "x"); }
    };
  }

  // ======================================================================
  // right panel: inspector
  // ======================================================================
  function renderRight() {
    const P = $("#ed-right"); if (!P) return;
    const keepScroll = $(".ec-scroll", P)?.scrollTop || 0, sameSel = E.lastInspect === E.sel.join() + E.tab;
    P.innerHTML = "";
    const sel = selW();
    const none = !sel.length;
    if (document.body.classList.contains("ed-nosel") !== none) {
      document.body.classList.toggle("ed-nosel", none);
      if (E.mode === "studio") onResize();
    }
    if (none) {
      P.appendChild(h(`<div class="ec-empty big">${ico("sparkles")}<b>Clique sur un widget pour le régler</b></div>`));
      E.lastInspect = "";
      return;
    }
    if (sel.length > 1) {
      const gid = selGroup();
      if (gid) renderGroup(P, sel, gid); else renderMulti(P, sel);
      E.lastInspect = "";
      return;
    }
    const w = sel[0], d = T[w.type];
    const head = h(`<div class="ec-head"><span class="ic">${ico(d.icon)}</span><div><b>${esc(d.name)}</b><small>${esc(varLabel(w) || d.desc || "")}</small></div></div>`);
    const tabs = h(`<div class="ec-tabs small"></div>`);
    for (const [k, l] of [["w", "Widget"], ["txt", "Texte"], ["bg", "Fond"], ["fx", "Effets"], ["pos", "Position"]]) {
      const b = h(`<button class="${E.tab === k ? "on" : ""}">${l}</button>`);
      b.onclick = () => { E.tab = k; renderRight(); };
      tabs.appendChild(b);
    }
    const body = h(`<div class="ec-scroll"></div>`);
    const foot = h(`<div class="ec-foot"></div>`);
    foot.append(
      btn("Dupliquer", "plus", () => duplicateSel()),
      btn("Copier le style", "edit", () => { E.styleClip = clone(w.s || {}); toast("Style copié : sélectionne un autre widget et colle-le", "edit"); }),
      btn("Coller le style", "download", () => { if (!E.styleClip) return toast("Copie d'abord le style d'un widget", "x"); snapshot(); w.s = clone(E.styleClip); changed(w, "full"); renderRight(); }, E.styleClip ? "" : "dim"),
      btn("Supprimer", "minus", removeSel, "danger"),
    );
    P.append(head, tabs, body, foot);
    const s = Object.assign({}, HW.STYLE_DEFAULTS, d.style || {}, w.s || {});
    const setS = (k) => (v) => { snapshot(true); w.s = w.s || {}; w.s[k] = v; changed(w, "s"); };
    const setP = (k) => (v) => { snapshot(true); w.p[k] = v; changed(w, "p"); };
    const add = (...els) => els.forEach((e) => e && body.appendChild(e));

    if (E.tab === "w") {
      if (d.interactive) {
        const on = s.interactive !== false;
        const c = h(`<div class="ec-note clk">${ico("play")}<span><b>Cliquable sur ton bureau.</b> Ses boutons marchent directement sur le fond d'écran, sans ouvrir Hikari.</span></div>`);
        add(c, toggle("Cliquable sur le bureau", on, (v) => { snapshot(); w.s.interactive = v; changed(w, "s"); renderRight(); }, "Désactive-le si le widget gêne tes icônes"));
      }
      for (const f of d.props || []) {
        if (f.show && !f.show(w.p)) continue;
        if (f.t === "variants") {
          if (d.variants.length < 2) continue;
          add(sect("Style"), cards(d.variants.map((v) => ({ v: v.v, label: v.label, font: v.s && v.s.font })), w.p.variant, (v, o) => {
            snapshot(); w.p.variant = v;
            const vs = (d.variants.find((x) => x.v === v) || {}).s;
            // keep the user's own choices, but bring the variant's signature look
            w.s = Object.assign({}, d.style || {}, vs || {});
            changed(w, "full"); renderRight(); void o;
          }, "variants"));
          add(sect("Réglages"));
          continue;
        }
        if (f.t === "cutdraw") { add(cutTools(w)); continue; }
        if (f.t === "hint") { const el = h(`<div class="ec-note">${f.html}</div>`); if (f.action) el.appendChild(btn(f.action[1], "folder", () => R.call(f.action[0], {}))); add(el); continue; }
        add(field(f, w.p[f.k], setP(f.k), w));
      }
      if (!(d.props || []).some((f) => f.t !== "variants" && f.t !== "hint")) add(h(`<div class="ec-note">Ce widget n'a pas de réglage particulier : personnalise-le dans les onglets Texte, Fond et Effets.</div>`));
    }

    if (E.tab === "txt") {
      add(fontPicker(s.font, (v) => { setS("font")(v); renderRight(); }));
      add(range("Graisse", s.weight, 100, 900, 100, "int", setS("weight")));
      add(range("Taille du texte", s.size, 0.3, 4, 0.05, "x", setS("size")));
      add(seg("Alignement", [["left", "", "minus"], ["center", "Centre"], ["right", "Droite"]].map(([v, l]) => [v, v === "left" ? "Gauche" : l]), s.align, setS("align")));
      add(toggle("Italique", s.italic, setS("italic")), toggle("MAJUSCULES", s.upper, setS("upper")));
      add(range("Espacement des lettres", s.spacing, -10, 60, 1, "int", setS("spacing")));
      add(range("Interligne", s.lineH, 0.6, 2.2, 0.05, "x", setS("lineH")));
      add(sect("Couleurs"));
      add(color("Couleur du texte", s.color, setS("color")));
      add(color("Dégradé vers…", s.color2, (v) => { setS("color2")(v); }, true, "Pas de dégradé"));
      if (s.color2) add(range("Angle du dégradé", s.gradAngle, 0, 360, 5, "deg", setS("gradAngle")));
      add(color("Couleur d'accent", s.accent, setS("accent")));
      add(toggle("Accent = couleur de la pochette", s.accentAuto === "cover", (v) => setS("accentAuto")(v ? "cover" : "none"), "S'accorde à la musique en cours"));
      add(sect("Relief"));
      add(range("Ombre du texte", s.tshadow, 0, 1, 0.01, "pct", setS("tshadow")));
      add(range("Contour", s.stroke, 0, 6, 0.1, "raw", setS("stroke")));
      if (s.stroke > 0) add(color("Couleur du contour", s.strokeColor, setS("strokeColor")));
    }

    if (E.tab === "bg") {
      const BG = [["none", "Aucun"], ["glass", "Verre"], ["liquid", "Liquid glass"], ["solid", "Uni"], ["gradient", "Dégradé"], ["outline", "Contour"], ["neon", "Néon"], ["paper", "Papier"], ["hud", "HUD"], ["pixel", "Pixel"]];
      add(cards(BG.map(([v, l]) => ({ v, label: l, icon: STYLE_ICONS[v] })), s.bg, (v) => { setS("bg")(v); renderRight(); }, "bgs"));
      if (s.bg !== "none") {
        add(color("Couleur", s.bgColor, setS("bgColor")));
        if (s.bg === "gradient") add(color("Couleur 2", s.bgColor2, setS("bgColor2")));
        add(range("Opacité du fond", s.bgAlpha, 0, 1, 0.01, "pct", setS("bgAlpha")));
        if (["glass", "liquid", "hud"].includes(s.bg)) add(range("Flou derrière", s.blur, 0, 60, 1, "px", setS("blur")));
        add(range("Arrondi", s.radius, 0, 6, 0.05, (v) => (v >= 6 ? "Max" : v.toFixed(2)), (v) => setS("radius")(v >= 6 ? 40 : v)));
        add(range("Marge intérieure", s.pad, 0, 4, 0.05, "raw", setS("pad")));
        if (["glass", "liquid", "gradient", "outline"].includes(s.bg)) {
          add(range("Bordure", s.border, 0, 8, 0.5, "px", setS("border")));
          add(color("Couleur de bordure", s.borderColor, setS("borderColor")));
          add(range("Opacité de la bordure", s.borderAlpha, 0, 1, 0.01, "pct", setS("borderAlpha")));
        }
        add(range("Ombre portée", s.shadow, 0, 1, 0.01, "pct", setS("shadow")));
      } else add(h(`<div class="ec-note">Sans fond, le widget flotte directement sur ton fond d'écran.</div>`));
    }

    if (E.tab === "fx") {
      add(sect("Lumière"));
      add(range("Halo lumineux", s.glow, 0, 2, 0.02, "pct", setS("glow")));
      if (s.glow > 0) add(color("Couleur du halo", s.glowColor, setS("glowColor"), true, "Accent"));
      if (grouped(w)) {
        // its motion is the group's: set it there, so all the members move exactly together
        const note = h(`<div class="ec-note">Ce widget fait partie de « ${esc(w.gn || "Groupe")} » : il bouge avec le groupe (animation, basses, profondeur). Règle le mouvement sur le groupe.</div>`);
        note.appendChild(btn("Régler le groupe", "link", () => select(membersOf(w.g).map((m) => m.id))));
        add(sect("Mouvement"), note);
      } else {
      add(sect("Animation en continu"));
      const AN = [["none", "Aucune", "minus"], ["float", "Flotter", "up"], ["sway", "Balancer", "wind"], ["pulse", "Pulser", "sparkles"], ["bounce", "Rebondir", "down"], ["breathe", "Respirer", "drop"], ["flicker", "Néon qui grésille", "power"], ["rainbow", "Arc-en-ciel", "sun"], ["glitch", "Glitch", "code"], ["spin", "Tourner", "reset"], ["wobble", "Gélatine", "wave"], ["hover3d", "Lévitation 3D", "star"]];
      add(cards(AN.map(([v, l, i]) => ({ v, label: l, icon: i })), s.anim, (v) => { setS("anim")(v); renderRight(); }, "anims"));
      if (s.anim !== "none") add(range("Vitesse de l'animation", s.animSpeed, 0.2, 4, 0.05, "x", setS("animSpeed")));
      add(seg("Apparition", [["none", "Aucune"], ["fade", "Fondu"], ["rise", "Monte"], ["pop", "Pop"], ["blur", "Flou"], ["slide", "Glisse"]], s.enter, (v) => { setS("enter")(v); }));
      add(sect("Interaction"));
      add(range("Danse sur les basses", s.beat, 0, 1, 0.01, (v) => (v ? Math.round(v * 100) + " %" : "Non"), setS("beat")));
      add(toggle("Accroché au fond d'écran", s.follow !== false, (v) => setS("follow")(v), "Bouge et zoome avec le fond quand il suit ta souris"));
      add(range("Profondeur (suit la souris)", s.parallax, 0, 1, 0.01, (v) => (v ? Math.round(v * 100) + " %" : "Non"), setS("parallax")));
      }
      add(sect("Transformations"));
      add(range("Inclinaison 3D verticale", s.tiltX, -60, 60, 1, "deg", setS("tiltX")));
      add(range("Inclinaison 3D horizontale", s.tiltY, -60, 60, 1, "deg", setS("tiltY")));
      add(range("Teinte", s.hue, -180, 180, 1, "deg", setS("hue")));
      add(range("Opacité", s.opacity, 0.05, 1, 0.01, "pct", setS("opacity")));
      add(dropdown("Mode de fusion", [["normal", "Normal"], ["screen", "Superposition claire (screen)"], ["overlay", "Incrustation (overlay)"], ["soft-light", "Lumière douce"], ["multiply", "Produit (multiply)"], ["difference", "Différence"], ["exclusion", "Exclusion"], ["color-dodge", "Densité couleur -"], ["luminosity", "Luminosité"]], s.blend, setS("blend")));
      add(sect("CSS personnalisé"));
      add(area("Règles CSS (« & » = ce widget)", s.css, setS("css"), 5, true));
      add(h(`<div class="ec-note">Ex. <code>letter-spacing: .3em; filter: blur(.5px);</code> ou <code>& .tt { color: gold }</code></div>`));
    }

    if (E.tab === "pos") {
      add(range("Position horizontale", +(w.x * 100).toFixed(1), -10, 110, 0.1, (v) => v.toFixed(1) + " %", (v) => { snapshot(true); w.x = v / 100; changed(w, "geo"); }));
      add(range("Position verticale", +(w.y * 100).toFixed(1), -10, 110, 0.1, (v) => v.toFixed(1) + " %", (v) => { snapshot(true); w.y = v / 100; changed(w, "geo"); }));
      add(range("Taille", w.scale || 1, 0.1, 12, 0.01, "x", (v) => { snapshot(true); w.scale = v; changed(w, "geo"); }));
      add(range("Rotation", w.rot || 0, -180, 180, 0.5, "deg", (v) => { snapshot(true); w.rot = v; changed(w, "geo"); }));
      add(anchorPicker(w.anchor, (k) => {
        // keep the widget where it is on screen while its anchor moves
        snapshot();
        const r = relRect(w.id), W = R.area.clientWidth, H = R.area.clientHeight, [ax, ay] = HW.ANCHORS[k];
        w.anchor = k;
        if (r && !w.rot) { w.x = +((r.l + r.w * ax) / W).toFixed(4); w.y = +((r.t + r.h * ay) / H).toFixed(4); }
        changed(w, "geo"); renderRight();
      }));
      add(sect("Aligner sur l'écran"));
      const al = h(`<div class="ec-line wrap"></div>`);
      const alignTo = (k, val, anc) => () => { snapshot(); const [ax, ay] = HW.ANCHORS[w.anchor || "c"]; const r = relRect(w.id), W = R.area.clientWidth, H = R.area.clientHeight; if (!r) return; const m = 0.03;
        if (k === "x") w.x = +(val === 0 ? m + (r.w / W) * ax : val === 1 ? 1 - m - (r.w / W) * (1 - ax) : 0.5 - (r.w / W) * (0.5 - ax)).toFixed(4);
        else w.y = +(val === 0 ? m + (r.h / H) * ay : val === 1 ? 1 - m - (r.h / H) * (1 - ay) : 0.5 - (r.h / H) * (0.5 - ay)).toFixed(4);
        changed(w, "geo"); renderRight(); void anc; };
      al.append(btn("Gauche", null, alignTo("x", 0)), btn("Centre", null, alignTo("x", 0.5)), btn("Droite", null, alignTo("x", 1)), btn("Haut", null, alignTo("y", 0)), btn("Milieu", null, alignTo("y", 0.5)), btn("Bas", null, alignTo("y", 1)));
      add(al);
      add(sect("Calque"));
      const ord = h(`<div class="ec-line wrap"></div>`);
      ord.append(btn("Tout devant", "up", () => moveOrder(w, "top")), btn("Avancer", "up", () => moveOrder(w, "up")), btn("Reculer", "down", () => moveOrder(w, "down")), btn("Tout derrière", "down", () => moveOrder(w, "bottom")));
      add(ord);
      add(text("Nom du calque", w.name || "", (v) => { w.name = v.trim() || undefined; queueSave(); drawBoxes(); }, layerName(w)));
      add(toggle("Verrouiller", w.locked, (v) => { snapshot(); w.locked = v; changed(w, "geo"); }, "Empêche de le déplacer par erreur"));
      add(toggle("Masquer", w.hidden, (v) => { snapshot(); w.hidden = v; changed(w, "s"); }));
    }
    if (sameSel) body.scrollTop = keepScroll;
    E.lastInspect = E.sel.join() + E.tab;
  }

  function updatePosFields() {
    if (E.tab !== "pos" || E.sel.length !== 1) return;
    const w = one(); if (!w) return;
    const rs = $$("#ed-right .ec-range");
    const setR = (el, v) => { if (!el) return; const i = $("input", el); i.value = v; i.dispatchEvent(new Event("paint")); const min = +i.min, max = +i.max; i.style.setProperty("--p", ((v - min) / (max - min)) * 100 + "%"); $("output", el).textContent = (+v).toFixed(1) + " %"; };
    setR(rs[0], +(w.x * 100).toFixed(1)); setR(rs[1], +(w.y * 100).toFixed(1));
  }

  function field(f, value, set, w) {
    switch (f.t) {
      case "toggle": return toggle(f.l, value, set, f.hint);
      case "range": return range(f.l, value, f.min, f.max, f.step, f.f, set);
      case "select": return dropdown(f.l, f.o, value, set);
      case "color": return color(f.l, value, set, f.clear);
      case "text": return text(f.l, value, set, f.ph);
      case "area": { const el = area(f.l, value, set, f.rows || 4, false, f.tokens); if (f.hint) el.appendChild(h(`<small class="ec-hint">${f.hint}</small>`)); return el; }
      case "code": return area(f.l, value, set, f.rows || 6, true);
      case "datetime": { const el = h(`<div class="ec-row"><label>${esc(f.l)}</label><input type="datetime-local" class="ec-in" value="${esc(value || "")}"></div>`); $("input", el).onchange = (e) => set(e.target.value); return el; }
      case "image": return imagePick(f.l, value, (v) => { set(v); renderRight(); });
      case "multi": return multi(f.l, f.o, value, set);
      default: void w; return null;
    }
  }

  /** Inspector of one whole group: its name, its shared motion, its size and place. */
  function renderGroup(P, sel, gid) {
    const gm = Object.assign(motionOf(sel[0]), sel[0].gm || {});
    const body = h(`<div class="ec-scroll"></div>`);
    P.append(h(`<div class="ec-head"><span class="ic">${ico("link")}</span><div><b>${esc(sel[0].gn || "Groupe")}</b><small>${sel.length} widgets accrochés : ils bougent ensemble</small></div></div>`), body);
    const add = (...els) => els.forEach((e) => e && body.appendChild(e));
    const setGM = (k) => (v) => {
      snapshot(true);
      for (const w of sel) { w.gm = Object.assign({}, gm, w.gm || {}); w.gm[k] = v; }
      gm[k] = v;
      R.eng.restyleGroup(gid); queueSave(); R.announce();
    };
    add(text("Nom du groupe", sel[0].gn || "", (v) => { for (const w of sel) w.gn = v.trim() || "Groupe"; queueSave(); drawBoxes(); if (E.left === "layers") renderLeft(); }, "Groupe"));

    add(sect("Mouvement commun"));
    add(h(`<div class="ec-note">Appliqué au groupe entier, autour de son centre : chaque widget fait exactement le même mouvement, au même instant.</div>`));
    const AN = [["none", "Aucune", "minus"], ["float", "Flotter", "up"], ["sway", "Balancer", "wind"], ["pulse", "Pulser", "sparkles"], ["bounce", "Rebondir", "down"], ["breathe", "Respirer", "drop"], ["flicker", "Néon qui grésille", "power"], ["rainbow", "Arc-en-ciel", "sun"], ["glitch", "Glitch", "code"], ["spin", "Tourner", "reset"], ["wobble", "Gélatine", "wave"], ["hover3d", "Lévitation 3D", "star"]];
    add(cards(AN.map(([v, l, i]) => ({ v, label: l, icon: i })), gm.anim, (v) => { setGM("anim")(v); renderRight(); }, "anims"));
    if (gm.anim !== "none") add(range("Vitesse de l'animation", gm.animSpeed, 0.2, 4, 0.05, "x", setGM("animSpeed")));
    add(range("Danse sur les basses", gm.beat, 0, 1, 0.01, (v) => (v ? Math.round(v * 100) + " %" : "Non"), setGM("beat")));
    add(toggle("Accroché au fond d'écran", gm.follow !== false, setGM("follow"), "Bouge et zoome avec le fond quand il suit ta souris"));
    add(range("Profondeur (suit la souris)", gm.parallax, 0, 1, 0.01, (v) => (v ? Math.round(v * 100) + " %" : "Non"), setGM("parallax")));

    // size and place of the whole group, around its centre
    const W = R.area.clientWidth, H = R.area.clientHeight;
    const rs = sel.map((w) => relRect(w.id)).filter(Boolean);
    const box = rs.length ? { l: Math.min(...rs.map((r) => r.l)), t: Math.min(...rs.map((r) => r.t)), r: Math.max(...rs.map((r) => r.r)), b: Math.max(...rs.map((r) => r.b)) } : null;
    add(sect("Taille et position"));
    if (box) {
      const px = (box.l + box.r) / 2 / W, py = (box.t + box.b) / 2 / H;
      const base = sel.map((w) => ({ w, x: w.x, y: w.y, s: w.scale || 1 }));
      let armed = true;
      add(range("Taille du groupe", 1, 0.3, 3, 0.01, "x", (v) => {
        if (armed) { snapshot(); armed = false; }
        for (const b of base) { b.w.scale = +(b.s * v).toFixed(3); b.w.x = +(px + (b.x - px) * v).toFixed(4); b.w.y = +(py + (b.y - py) * v).toFixed(4); R.eng.restyle(b.w.id); }
        R.eng.restyleGroup(gid); drawBoxes(); queueSave();
      }));
      const m = 0.03, bw = (box.r - box.l) / W, bh = (box.b - box.t) / H;
      const place = (dx, dy) => () => { snapshot(); for (const w of sel) { w.x = +(w.x + dx).toFixed(4); w.y = +(w.y + dy).toFixed(4); R.eng.restyle(w.id); } R.eng.restyleGroup(gid); drawBoxes(); queueSave(); renderRight(); };
      const al = h(`<div class="ec-line wrap"></div>`);
      al.append(
        btn("Gauche", null, place(m - box.l / W, 0)), btn("Centre", null, place(0.5 - bw / 2 - box.l / W, 0)), btn("Droite", null, place(1 - m - bw - box.l / W, 0)),
        btn("Haut", null, place(0, m - box.t / H)), btn("Milieu", null, place(0, 0.5 - bh / 2 - box.t / H)), btn("Bas", null, place(0, 1 - m - bh - box.t / H)));
      add(al);
    }
    add(h(`<small class="ec-hint">Glisse un widget du groupe pour déplacer tout le groupe. Alt + clic choisit un seul widget pour régler son contenu.</small>`));
    const foot = h(`<div class="ec-foot"></div>`);
    foot.append(btn("Dégrouper", "x", ungroupSel), btn("Dupliquer", "plus", () => duplicateSel()), btn("Supprimer", "minus", removeSel, "danger"));
    P.appendChild(foot);
  }

  function renderMulti(P, sel) {
    const body = h(`<div class="ec-scroll"></div>`);
    P.append(h(`<div class="ec-head"><span class="ic">${ico("open")}</span><div><b>${sel.length} widgets sélectionnés</b><small>Déplace-les ensemble ou aligne-les</small></div></div>`), body);
    const rects = sel.map((w) => ({ w, r: relRect(w.id) })).filter((x) => x.r);
    const W = R.area.clientWidth, H = R.area.clientHeight;
    const align = (fn) => () => { snapshot(); for (const x of rects) { fn(x); R.eng.restyle(x.w.id); } drawBoxes(); queueSave(); };
    const minL = Math.min(...rects.map((x) => x.r.l)), maxR = Math.max(...rects.map((x) => x.r.r)), minT = Math.min(...rects.map((x) => x.r.t)), maxB = Math.max(...rects.map((x) => x.r.b));
    const shiftX = (x, dx) => (x.w.x += dx / W), shiftY = (x, dy) => (x.w.y += dy / H);
    const line1 = h(`<div class="ec-line wrap"></div>`), line2 = h(`<div class="ec-line wrap"></div>`);
    line1.append(btn("Aligner à gauche", null, align((x) => shiftX(x, minL - x.r.l))), btn("Centrer", null, align((x) => shiftX(x, (minL + maxR) / 2 - (x.r.l + x.r.w / 2)))), btn("Aligner à droite", null, align((x) => shiftX(x, maxR - x.r.r))));
    line2.append(btn("Aligner en haut", null, align((x) => shiftY(x, minT - x.r.t))), btn("Milieu", null, align((x) => shiftY(x, (minT + maxB) / 2 - (x.r.t + x.r.h / 2)))), btn("Aligner en bas", null, align((x) => shiftY(x, maxB - x.r.b))));
    const dist = h(`<div class="ec-line wrap"></div>`);
    dist.append(
      btn("Répartir à l'horizontale", null, () => { const s = rects.slice().sort((a, b) => a.r.l - b.r.l); if (s.length < 3) return; snapshot(); const total = s.reduce((a, x) => a + x.r.w, 0), gap = (maxR - minL - total) / (s.length - 1); let cur = minL; for (const x of s) { shiftX(x, cur - x.r.l); cur += x.r.w + gap; R.eng.restyle(x.w.id); } drawBoxes(); queueSave(); }),
      btn("Répartir à la verticale", null, () => { const s = rects.slice().sort((a, b) => a.r.t - b.r.t); if (s.length < 3) return; snapshot(); const total = s.reduce((a, x) => a + x.r.h, 0), gap = (maxB - minT - total) / (s.length - 1); let cur = minT; for (const x of s) { shiftY(x, cur - x.r.t); cur += x.r.h + gap; R.eng.restyle(x.w.id); } drawBoxes(); queueSave(); }),
    );
    body.append(sect("Alignement"), line1, line2, sect("Répartition"), dist);
    body.append(range("Taille de tous", 1, 0.3, 3, 0.01, "x", (() => { const base = sel.map((w) => w.scale || 1); let armed = true; return (v) => { if (armed) { snapshot(); armed = false; } sel.forEach((w, i) => { w.scale = +(base[i] * v).toFixed(3); R.eng.restyle(w.id); }); drawBoxes(); queueSave(); }; })()));
    const foot = h(`<div class="ec-foot"></div>`);
    body.prepend(h(`<div class="ec-note">Accroche-les en un groupe pour les déplacer, les agrandir et les animer comme un seul objet (Ctrl + G).</div>`));
    foot.append(btn("Grouper", "link", groupSel, "primary"), btn("Dupliquer", "plus", () => duplicateSel()), btn("Coller le style", "download", () => { if (!E.styleClip) return toast("Copie d'abord le style d'un widget", "x"); snapshot(); sel.forEach((w) => { w.s = clone(E.styleClip); changed(w, "full"); }); }), btn("Supprimer", "minus", removeSel, "danger"));
    P.appendChild(foot);
  }
})();
