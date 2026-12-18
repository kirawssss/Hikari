// Hikari — library UI.
(() => {
  "use strict";

  // ======================================================================
  // helpers
  // ======================================================================
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const h = (html) => { const t = document.createElement("template"); t.innerHTML = html.trim(); return t.content.firstElementChild; };
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
  const fmtBytes = (b) => { if (!b) return "0 o"; const u = ["o", "Ko", "Mo", "Go", "To"]; const i = Math.min(4, Math.floor(Math.log(b) / Math.log(1024))); return (b / 1024 ** i).toFixed(i > 1 ? 1 : 0) + " " + u[i]; };
  const resLabel = (w, h) => { const m = Math.max(w || 0, h || 0); return m >= 3800 ? "4K" : m >= 2500 ? "1440p" : m >= 1900 ? "1080p" : m ? m + "p" : ""; };
  const cssUrl = (u) => `url("${String(u).replace(/"/g, "%22")}")`;
  const SHADERS = window.HIKARI_SHADERS || {};

  // ======================================================================
  // bridge
  // ======================================================================
  const wv = window.chrome && window.chrome.webview;
  let seq = 0;
  const pending = new Map();
  const listeners = {};
  function call(cmd, args = {}, files) {
    if (!wv) return Mock.call(cmd, args);
    const id = String(++seq);
    return new Promise((res, rej) => {
      pending.set(id, { res, rej });
      const msg = { id, cmd, args };
      if (files && files.length && wv.postMessageWithAdditionalObjects) wv.postMessageWithAdditionalObjects(msg, files);
      else wv.postMessage(msg);
    });
  }
  const on = (name, fn) => (listeners[name] ||= []).push(fn);
  if (wv) wv.addEventListener("message", (e) => {
    const m = e.data;
    if (!m) return;
    if (m.t === "reply") {
      const p = pending.get(m.id); if (!p) return;
      pending.delete(m.id);
      m.ok ? p.res(m.data) : p.rej(new Error(m.error || "Erreur"));
    } else if (m.t === "event") (listeners[m.name] || []).forEach((f) => f(m.data));
  });

  // Browser-only mock so the UI can be previewed outside the app.
  const Mock = {
    lib: Object.keys(SHADERS).map((id) => ({ id: "shader-" + id, title: SHADERS[id].name, type: "shader", source: "builtin", shaderId: id, settings: {}, favorite: id === "aurora" })),
    async call(cmd, a) {
      await new Promise((r) => setTimeout(r, 120));
      const grad = (i) => "data:image/svg+xml;utf8," + encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='16' height='10'><defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='hsl(${260 + i * 17},70%,${30 + (i % 3) * 10}%)'/><stop offset='1' stop-color='hsl(${320 + i * 11},70%,20%)'/></linearGradient></defs><rect width='16' height='10' fill='url(%23g)'/></svg>`);
      switch (cmd) {
        case "getState": return {
          settings: { fpsLimit: 60, gameMode: true, pauseAllMonitors: true, startWithWindows: false, cacheLimitMB: 4096, pexelsKey: "", pixabayKey: "", wallhavenKey: "", renderScale: 0.75, reducedMotion: false, catalogUrls: [] },
          monitors: [
            { id: "\\\\.\\DISPLAY1", name: "Écran 1", x: 0, y: 0, w: 1920, h: 1080, primary: true, itemId: "shader-aurora", paused: false },
            { id: "\\\\.\\DISPLAY2", name: "Écran 2", x: 1920, y: -420, w: 1080, h: 1920, primary: false, itemId: "shader-sakura-night", paused: false },
          ],
          library: this.lib, playlists: [], paused: false, cacheBytes: 812345678, version: "1.0.0",
          update: { current: "1.0.0", available: { version: "1.1.0", notes: "- Mises à jour automatiques\n- Widgets accrochés au fond d'écran\n- Paroles plus fluides", page: "", size: 7300000 }, status: "idle", progress: 0 },
        };
        case "search":
          if (a.source === "pexels") return { items: [], hasMore: false, error: "NEEDKEY:pexels" };
          return { items: Array.from({ length: 18 }, (_, i) => ({ source: a.source, remoteId: a.page + "-" + i, title: ["Sakura street", "Night city", "Lofi room", "Sunset sea", "Starry sky", "Rainy alley"][i % 6], type: a.source === "wallhaven" ? "image" : "video", thumb: grad(i), url: a.source === "wallhaven" ? "https://demo.invalid/full-" + a.page + "-" + i + ".jpg" : "", width: 3840, height: 2160, author: "demo" })), hasMore: a.page < 3 };
        case "taste": (window.__mockTaste ||= []).push(...a.events); return null;
        case "tasteSeed": case "undo": case "lockScreenNow": return a && cmd === "undo" ? true : {};
        case "download": return { id: "dl-" + a.item.remoteId, title: a.item.title, type: a.item.type, source: a.item.source, settings: {} };
        case "tasteMoreLike": return { query: (a.item.title || "").split(" ")[0] };
        case "diskUsage": return [{ id: "x1", title: "Night city", size: 412e6, type: "video", inUse: true }, { id: "x2", title: "Rainy alley", size: 251e6, type: "video", stale: true }, { id: "x3", title: "Starry sky", size: 18e6, type: "image", favorite: true }];
        case "freeSpace": return { count: 1, bytes: 251e6 };
        case "smoothStart": {
          const job = { id: "j" + Date.now(), itemId: a.id, title: (this.lib.find((x) => x.id === a.id) || {}).title || "Vidéo", speed: a.speed, state: "running", progress: 0, secondsLeft: null };
          (this.jobs ||= []).unshift(job);
          const emit = () => (listeners.smooth || []).forEach((f) => f(this.jobs.map((j) => ({ ...j }))));
          const tick = setInterval(() => {
            if (job.state !== "running") return clearInterval(tick);
            job.progress = Math.min(1, job.progress + 0.05); job.secondsLeft = Math.round((1 - job.progress) * 180);
            if (job.progress >= 1) { job.state = "done"; clearInterval(tick); }
            emit();
          }, 400);
          setTimeout(emit, 50);
          return { started: true };
        }
        case "smoothCancel": { const j = (this.jobs || []).find((x) => x.id === a.job); if (j) { if (j.state === "running") j.state = "cancelled"; else this.jobs.splice(this.jobs.indexOf(j), 1); } (listeners.smooth || []).forEach((f) => f((this.jobs || []).map((x) => ({ ...x })))); return true; }
        case "smoothClear": this.jobs = (this.jobs || []).filter((x) => x.state === "running"); (listeners.smooth || []).forEach((f) => f(this.jobs.map((x) => ({ ...x })))); return true;
        case "aiState": return { ready: !!this.aiModel, sizeMB: 168, score: (this.ai ||= {})[a.url] ?? null, threshold: 0.42 };
        case "aiCheck": {
          const send = (stage, progress) => (listeners.aiCheck || []).forEach((f) => f({ url: a.url, stage, progress }));
          if (!this.aiModel) { for (let p = 0; p <= 1; p += 0.25) { send("model", p); await new Promise((r) => setTimeout(r, 250)); } this.aiModel = true; }
          send("image", 0.5); await new Promise((r) => setTimeout(r, 300)); send("scan", 0); await new Promise((r) => setTimeout(r, 900));
          const score = /-[02468]\.jpg$/.test(a.url) ? 0.87 : 0.05;
          return { score: ((this.ai ||= {})[a.url] = score), threshold: 0.42 };
        }
        case "tasteTop": return [{ feature: "rain", pref: 0.6 }, { feature: "cyberpunk", pref: 0.5 }, { feature: "night", pref: 0.3 }];
        default: return null;
      }
    },
  };

  // ======================================================================
  // state
  // ======================================================================
  const st = {
    settings: {}, monitors: [], library: [], playlists: [], paused: false, cacheBytes: 0, version: "", update: null, updHidden: "",
    target: "all", page: "discover",
    discover: { kind: "video", source: "foryou", query: "", page: 1, orientation: "landscape", sort: "top", items: [], hasMore: false, loading: false, error: null, token: 0, filters: { color: "", tone: "", noPeople: false } },
    libFilter: "all", libQuery: "",
    downloads: new Map(),
    selMonitor: null,
  };
  const libById = (id) => st.library.find((i) => i.id === id);
  const monitorName = (id) => (st.monitors.find((m) => m.id === id) || {}).name || "écran";
  const targetLabel = () => st.target === "all" ? "tous les écrans" : monitorName(st.target);
  const targetMonitor = () => st.monitors.find((m) => m.id === st.target) || st.monitors.find((m) => m.primary) || st.monitors[0];

  function itemThumbStyle(it) {
    if (!it) return "background:#120a22";
    if (it.type === "shader") return `background:${(SHADERS[it.shaderId] || {}).thumb || "#1a1030"}`;
    if (it.thumbUrl) return `background-image:${cssUrl(it.thumbUrl)}`;
    if (it.type === "html") return "background:radial-gradient(circle at 30% 30%,#7c3aed,transparent 60%),radial-gradient(circle at 70% 70%,#db2777,transparent 55%),#12081f";
    return "background:#120a22";
  }

  // ======================================================================
  // effects: toasts, ripple, burst, springy segmented control
  // ======================================================================
  function toast(msg, kind = "ok", ic = "check", action) {
    const t = h(`<div class="toast glass ${kind}"><span class="ti">${icon(kind === "err" ? "x" : ic)}</span><span>${esc(msg)}</span></div>`);
    const out = () => { if (t.classList.contains("out")) return; t.classList.add("out"); setTimeout(() => t.remove(), 320); };
    if (action) {
      const b = h(`<button class="toast-act">${icon(action.icon || "undo")}<span>${esc(action.label)}</span></button>`);
      b.onclick = () => { out(); action.fn(); };
      t.appendChild(b);
    }
    $("#toasts").appendChild(t);
    // a toast with a button stays longer, and waits while the cursor is on it
    let timer = 0;
    const arm = () => { clearTimeout(timer); timer = setTimeout(out, action ? 7000 : kind === "err" ? 4800 : 2800); };
    if (action) { t.addEventListener("pointerenter", () => clearTimeout(timer)); t.addEventListener("pointerleave", arm); }
    arm();
  }
  // Every change of wallpaper made here can be taken back from its toast. A wallpaper downloaded just for this goes away too.
  function appliedToast(where, freshId) {
    toast(`Appliqué sur ${where || targetLabel()}`, "ok", "sparkles", {
      label: "Annuler", icon: "undo",
      fn: async () => {
        try {
          await call("undo");
          if (freshId) {
            await call("remove", { itemId: freshId });
            st.library = st.library.filter((i) => i.id !== freshId); updateNavCount();
            for (const it of st.discover.items) if (it.libraryId === freshId) {
              it.libraryId = null;
              const c = $(`.card[data-key="${CSS.escape(it.source + ":" + it.remoteId)}"]`);
              if (c) c.replaceWith(remoteCard(it, 0));
            }
          }
          toast(freshId ? "Fond précédent remis, le nouveau est retiré" : "Fond précédent remis", "ok", "undo");
        } catch (e) { toast(e.message, "err"); }
      },
    });
  }

  document.addEventListener("pointerdown", (e) => {
    const b = e.target.closest(".btn");
    if (!b) return;
    const r = b.getBoundingClientRect(), d = Math.max(r.width, r.height) * 2.2;
    const rip = h(`<span class="ripple"></span>`);
    Object.assign(rip.style, { width: d + "px", height: d + "px", left: e.clientX - r.left - d / 2 + "px", top: e.clientY - r.top - d / 2 + "px" });
    b.appendChild(rip);
    setTimeout(() => rip.remove(), 700);
  });

  const burstCanvas = $("#burst"), bctx = burstCanvas.getContext("2d");
  let bparts = [], braf = 0;
  function burst(x, y, n = 46) {
    if (st.settings.reducedMotion) return;
    burstCanvas.width = innerWidth * devicePixelRatio; burstCanvas.height = innerHeight * devicePixelRatio;
    const cols = ["#c4b5fd", "#a78bfa", "#f0abfc", "#f9a8d4", "#ffffff"];
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = 2 + Math.random() * 7;
      bparts.push({ x: x * devicePixelRatio, y: y * devicePixelRatio, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 3, life: 1, r: 1.5 + Math.random() * 3.5, c: cols[i % cols.length], star: Math.random() < 0.35 });
    }
    if (!braf) braf = requestAnimationFrame(stepBurst);
  }
  function stepBurst() {
    bctx.clearRect(0, 0, burstCanvas.width, burstCanvas.height);
    bparts = bparts.filter((p) => p.life > 0);
    for (const p of bparts) {
      p.x += p.vx * devicePixelRatio; p.y += p.vy * devicePixelRatio; p.vy += 0.22; p.vx *= 0.98; p.life -= 0.018;
      bctx.globalAlpha = Math.max(0, p.life);
      bctx.fillStyle = p.c;
      bctx.beginPath();
      if (p.star) { const r = p.r * 2.2 * devicePixelRatio; bctx.moveTo(p.x, p.y - r); bctx.lineTo(p.x + r * 0.25, p.y - r * 0.25); bctx.lineTo(p.x + r, p.y); bctx.lineTo(p.x + r * 0.25, p.y + r * 0.25); bctx.lineTo(p.x, p.y + r); bctx.lineTo(p.x - r * 0.25, p.y + r * 0.25); bctx.lineTo(p.x - r, p.y); bctx.lineTo(p.x - r * 0.25, p.y - r * 0.25); }
      else bctx.arc(p.x, p.y, p.r * devicePixelRatio, 0, Math.PI * 2);
      bctx.fill();
    }
    braf = bparts.length ? requestAnimationFrame(stepBurst) : 0;
    if (!braf) bctx.clearRect(0, 0, burstCanvas.width, burstCanvas.height);
  }
  const burstFrom = (el) => { if (!el) return; const r = el.getBoundingClientRect(); burst(r.left + r.width / 2, r.top + r.height / 2); };

  /** Segmented control with a liquid blob that springs between options. */
  function seg(options, value, onChange) {
    const el = h(`<div class="seg"><div class="seg-blob"></div></div>`);
    for (const o of options) {
      const b = h(`<button data-v="${esc(o.v)}" class="${o.v === value ? "on" : ""}">${o.icon ? icon(o.icon) : ""}<span>${esc(o.label)}</span></button>`);
      b.addEventListener("click", () => {
        $$("button", el).forEach((x) => x.classList.toggle("on", x === b));
        placeBlob(el);
        onChange(o.v);
      });
      el.appendChild(b);
    }
    requestAnimationFrame(() => placeBlob(el, true));
    return el;
  }
  function placeBlob(el, instant) {
    const blob = $(".seg-blob", el), on = $("button.on", el);
    if (!blob) return;
    if (!on) { blob.style.width = "0px"; return; }
    if (instant) blob.style.transition = "none";
    blob.style.left = on.offsetLeft + "px";
    blob.style.width = on.offsetWidth + "px";
    if (instant) requestAnimationFrame(() => (blob.style.transition = ""));
  }

  function toggle(value, onChange) {
    const t = h(`<button class="toggle ${value ? "on" : ""}" role="switch" aria-checked="${!!value}"></button>`);
    t.addEventListener("click", () => { const v = !t.classList.contains("on"); t.classList.toggle("on", v); t.setAttribute("aria-checked", v); onChange(v); });
    return t;
  }

  function range(label, value, min, max, step, fmt, onInput) {
    const el = h(`<div class="range"><label>${esc(label)}</label><output></output><input type="range" min="${min}" max="${max}" step="${step}"></div>`);
    const inp = $("input", el), out = $("output", el);
    const paint = () => { const p = ((inp.value - min) / (max - min)) * 100; inp.style.setProperty("--p", p + "%"); out.textContent = fmt(+inp.value); };
    inp.value = value; paint();
    inp.addEventListener("input", () => { paint(); onInput(+inp.value); });
    return el;
  }

  // Speed from 0.1× to 10×: the slider is logarithmic, so 1× sits in the middle and both ends get the same room;
  // the chips jump straight to the usual values.
  function speedRange(label, value, onInput) {
    const toT = (v) => Math.log(Math.max(0.1, Math.min(10, v || 1)) / 0.1) / Math.log(100);
    const toV = (t) => { const v = 0.1 * Math.pow(100, t); return v < 1 ? Math.round(v * 100) / 100 : Math.round(v * 10) / 10; };
    const fmt = (v) => "×" + String(v).replace(".", ",");
    const el = h(`<div class="range speed"><label>${esc(label)}</label><output></output><input type="range" min="0" max="1000" step="1" aria-label="${esc(label)}">
      <div class="speed-chips">${[0.1, 0.25, 0.5, 1, 2, 5, 10].map((v) => `<button class="chip" data-v="${v}">${fmt(v)}</button>`).join("")}</div></div>`);
    const inp = $("input", el), out = $("output", el);
    const paint = (v) => { inp.style.setProperty("--p", inp.value / 10 + "%"); out.textContent = fmt(v); $$(".chip", el).forEach((c) => c.classList.toggle("on", +c.dataset.v === v)); };
    inp.value = Math.round(toT(value) * 1000); paint(toV(inp.value / 1000));
    inp.addEventListener("input", () => { const v = toV(inp.value / 1000); paint(v); onInput(v); });
    $$(".chip", el).forEach((c) => c.onclick = () => { const v = +c.dataset.v; inp.value = Math.round(toT(v) * 1000); paint(v); onInput(v); });
    return el;
  }

  // ======================================================================
  // shell: titlebar, nav, sidebar "now playing"
  // ======================================================================
  $$("[data-win]").forEach((b) => b.addEventListener("click", () => call("win", { action: b.dataset.win })));
  $$("[data-drag]").forEach((d) => {
    d.addEventListener("mousedown", (e) => { if (e.button === 0 && e.detail === 1) call("win", { action: "drag" }); });
    d.addEventListener("dblclick", () => call("win", { action: "maximize" }));
  });

  let spotRaf = 0, sx = 0, sy = 0;
  window.addEventListener("pointermove", (e) => {
    sx = e.clientX; sy = e.clientY;
    if (!spotRaf) spotRaf = requestAnimationFrame(() => { spotRaf = 0; const s = $("#spot").style; s.setProperty("--sx", sx + "px"); s.setProperty("--sy", sy + "px"); });
  });
  document.addEventListener("visibilitychange", () => document.body.classList.toggle("hidden-win", document.hidden));

  const NAV = [
    { id: "discover", label: "Découvrir", icon: "compass" },
    { id: "library", label: "Bibliothèque", icon: "grid" },
    { id: "screens", label: "Écrans", icon: "monitor" },
    { id: "widgets", label: "Widgets", icon: "sparkles" },
    { id: "playlists", label: "Playlists", icon: "list" },
    { id: "settings", label: "Réglages", icon: "settings" },
  ];
  // a dot on the pages that got something new since the last version the user opened, until they visit them
  const NEWS = { discover: "1.4.2", widgets: "1.4.2", settings: "1.4.2" };
  const veteran = !!localStorage.getItem("hikari.tourDone");
  const isNew = (id) => veteran && NEWS[id] && localStorage.getItem("hikari.seen." + id) !== NEWS[id];
  function renderNav() {
    const nav = $("#nav");
    $$(".nav-item", nav).forEach((n) => n.remove());
    NAV.forEach((n, i) => {
      const b = h(`<button class="nav-item" data-page="${n.id}" style="--i:${i}">${icon(n.icon)}<span>${n.label}</span>${n.id === "library" ? `<span class="count">${st.library.length}</span>` : ""}${isNew(n.id) ? `<span class="newdot" title="Nouveau"></span>` : ""}</button>`);
      b.addEventListener("click", () => go(n.id));
      nav.appendChild(b);
    });
    markNav();
  }
  function markNav() {
    const items = $$(".nav-item");
    items.forEach((n) => n.classList.toggle("on", n.dataset.page === st.page));
    const on = items.find((n) => n.dataset.page === st.page);
    if (on) $("#nav-blob").style.transform = `translateY(${on.offsetTop}px)`;
  }
  function updateNavCount() { const c = $('.nav-item[data-page="library"] .count'); if (c) c.textContent = st.library.length; }

  function renderTargetPicker() {
    const tp = $("#target-picker");
    tp.innerHTML = `<span class="lbl">Appliquer sur</span>`;
    const opts = [{ v: "all", label: "Tous" }].concat(st.monitors.map((m) => ({ v: m.id, label: m.name + (m.h > m.w ? " ↕" : ""), icon: "monitor" })));
    if (!opts.some((o) => o.v === st.target)) st.target = "all";
    tp.appendChild(seg(opts, st.target, (v) => {
      st.target = v;
      const m = st.monitors.find((x) => x.id === v);
      if (m && st.page === "discover") {
        const o = m.h > m.w ? "portrait" : "landscape";
        if (o !== st.discover.orientation) { st.discover.orientation = o; resetDiscover(); render(); }
      }
      renderNow();
    }));
  }

  function layoutScreens(monitors, W, H, pad = 0) {
    if (!monitors.length) return { s: 1, ox: 0, oy: 0 };
    const minX = Math.min(...monitors.map((m) => m.x)), minY = Math.min(...monitors.map((m) => m.y));
    const maxX = Math.max(...monitors.map((m) => m.x + m.w)), maxY = Math.max(...monitors.map((m) => m.y + m.h));
    const s = Math.min((W - pad * 2) / (maxX - minX), (H - pad * 2) / (maxY - minY));
    return { s, ox: (W - (maxX - minX) * s) / 2 - minX * s, oy: (H - (maxY - minY) * s) / 2 - minY * s };
  }

  function renderNow() {
    const now = $("#now");
    const W = 198, H = 92, gap = 4;
    const L = layoutScreens(st.monitors, W, H);
    now.innerHTML = `<h4><span>En ce moment</span><span>${st.paused ? "En pause" : ""}</span></h4><div class="mini-screens"></div><div class="now-row"></div>`;
    const box = $(".mini-screens", now);
    for (const m of st.monitors) {
      const it = libById(m.itemId);
      const el = h(`<div class="mini-screen ${st.target === m.id ? "sel" : ""}" data-monitor="${esc(m.id)}" title="${esc(m.name)} : ${esc(it ? it.title : "")}"><span class="ms-label">${esc(m.name.replace("Écran ", ""))}</span>${m.paused ? '<span class="paused">PAUSE</span>' : ""}</div>`);
      el.setAttribute("style", itemThumbStyle(it) + ";background-size:cover;background-position:center");
      Object.assign(el.style, { left: L.ox + m.x * L.s + gap / 2 + "px", top: L.oy + m.y * L.s + gap / 2 + "px", width: m.w * L.s - gap + "px", height: m.h * L.s - gap + "px" });
      el.addEventListener("click", () => { st.selMonitor = m.id; go("screens"); });
      bindDrop(el, m.id);
      box.appendChild(el);
    }
    const row = $(".now-row", now);
    const pb = h(`<button class="btn sm">${icon(st.paused ? "play" : "pause")}<span>${st.paused ? "Reprendre" : "Pause"}</span></button>`);
    pb.addEventListener("click", async () => { await call("setPaused", { paused: !st.paused }); st.paused = !st.paused; renderNow(); });
    const nb = h(`<button class="btn sm">${icon("next")}<span>Suivant</span></button>`);
    nb.addEventListener("click", () => call("next", { monitor: st.target === "all" ? "" : st.target }));
    row.append(pb, nb);
  }

  // Drag a library card onto a monitor to apply it there.
  function bindDrop(el, monitorId) {
    el.addEventListener("dragover", (e) => { if (e.dataTransfer.types.includes("text/hikari-item")) { e.preventDefault(); el.classList.add("drop"); } });
    el.addEventListener("dragleave", () => el.classList.remove("drop"));
    el.addEventListener("drop", async (e) => {
      const id = e.dataTransfer.getData("text/hikari-item");
      el.classList.remove("drop");
      if (!id) return;
      e.preventDefault(); e.stopPropagation();
      await call("apply", { itemId: id, monitor: monitorId });
      burstFrom(el);
      appliedToast(monitorName(monitorId));
    });
  }

  // ======================================================================
  // routing
  // ======================================================================
  const PAGES = {};
  let leaving = null;
  function go(page) {
    if (page === st.page && $("#page").childElementCount) { render(); return; }
    st.page = page;
    if (NEWS[page]) { localStorage.setItem("hikari.seen." + page, NEWS[page]); $(`.nav-item[data-page="${page}"] .newdot`)?.remove(); }
    markNav();
    const el = $("#page");
    if (el.childElementCount && !st.settings.reducedMotion) {
      el.classList.remove("page-enter");
      el.classList.add("page-leave");
      clearTimeout(leaving);
      leaving = setTimeout(() => { el.classList.remove("page-leave"); render(true); }, 200);
    } else render(true);
  }
  function render(animate) {
    stopShaderPreview();
    if (studio.frame && st.page !== "widgets") { studio.frame = null; setTimeout(pushFeeds, 50); }
    const el = $("#page");
    el.innerHTML = "";
    if (animate) { el.classList.remove("page-enter"); void el.offsetWidth; el.classList.add("page-enter"); el.scrollTop = 0; }
    // a page that breaks must never take the window down with it: the menu, the other pages and the update stay usable
    try { PAGES[st.page](el); }
    catch (e) {
      reportError("page " + st.page, e);
      el.innerHTML = "";
      const box = h(`<div class="empty glass"><div><div class="big">${icon("x")}</div><h3>Cette page n'a pas pu s'afficher</h3><p>Le reste de Hikari fonctionne. Essaie une autre page, ou recharge la fenêtre.</p><div class="row"><button class="btn primary" data-r>${icon("refresh")}<span>Recharger</span></button>${st.page !== "discover" ? `<button class="btn" data-d>${icon("compass")}<span>Aller à Découvrir</span></button>` : ""}</div></div></div>`);
      $("[data-r]", box).onclick = () => location.reload();
      $("[data-d]", box)?.addEventListener("click", () => go("discover"));
      el.appendChild(box);
    }
  }
  // errors of the window go to Hikari's log, so a bug can be found from a user's report
  let reported = 0;
  function reportError(where, e) {
    if (++reported > 20) return; // an error repeating on every frame must not fill the log
    try { console.error(where, e); call("uiError", { where, message: String((e && e.stack) || e).slice(0, 2000) }).catch(() => {}); } catch { }
  }
  addEventListener("error", (e) => reportError("window", e.error || e.message));
  addEventListener("unhandledrejection", (e) => reportError("promise", e.reason));

  // ======================================================================
  // cards (shared by discover & library)
  // ======================================================================
  const page = $("#page");
  page.addEventListener("pointermove", (e) => {
    const c = e.target.closest(".card");
    if (!c || st.settings.reducedMotion) return;
    // measured once, flat, when the cursor comes in: a card measured while tilted reads a shifted box, and the tilt
    // fed on itself. The angle can never go past its small maximum.
    let r = c._flat;
    if (!r || r.y !== page.scrollTop) {
      const b = c.getBoundingClientRect();
      r = c._flat = { cx: b.left + b.width / 2, cy: b.top + b.height / 2, w: c.offsetWidth || b.width, h: c.offsetHeight || b.height, y: page.scrollTop };
    }
    const clamp01 = (v) => Math.min(1, Math.max(0, v));
    const px = clamp01(0.5 + (e.clientX - r.cx) / r.w), py = clamp01(0.5 + (e.clientY - r.cy) / r.h);
    c.style.setProperty("--ry", ((px - 0.5) * 10).toFixed(2) + "deg");
    c.style.setProperty("--rx", ((0.5 - py) * 8).toFixed(2) + "deg");
    c.style.setProperty("--cx", (px * 100).toFixed(1) + "%");
    c.style.setProperty("--cy", (py * 100).toFixed(1) + "%");
  });
  page.addEventListener("pointerout", (e) => {
    const c = e.target.closest(".card");
    if (c && !c.contains(e.relatedTarget)) { c._flat = null; c.style.setProperty("--rx", "0deg"); c.style.setProperty("--ry", "0deg"); }
  });

  // hover previews (video files and live shaders)
  // While the list scrolls, cards slide under a still cursor: they must not each start a preview.
  let hoverTimer = 0, scrolledAt = 0, hoverCard = null;
  page.addEventListener("scroll", () => { scrolledAt = performance.now(); clearTimeout(hoverTimer); hoverTimer = 0; }, { passive: true });
  function schedulePreview(c) {
    clearTimeout(hoverTimer);
    hoverTimer = setTimeout(() => {
      hoverTimer = 0;
      if (performance.now() - scrolledAt < 250 || !c.matches(":hover")) return;
      hoverCard = c; startPreview(c);
    }, 220);
  }
  page.addEventListener("pointerover", (e) => {
    const c = e.target.closest(".card");
    if (!c || c.contains(e.relatedTarget)) return;
    schedulePreview(c);
  });
  // the cursor moves again after a scroll: preview the card it rests on
  page.addEventListener("pointermove", (e) => {
    if (hoverTimer) return;
    const c = e.target.closest(".card");
    if (c && c !== hoverCard) schedulePreview(c);
  });
  page.addEventListener("pointerout", (e) => {
    const c = e.target.closest(".card");
    if (!c || c.contains(e.relatedTarget)) return;
    clearTimeout(hoverTimer); hoverTimer = 0;
    if (hoverCard === c) hoverCard = null;
    stopPreview(c);
  });

  function startPreview(card) {
    const shader = card.dataset.shader;
    if (shader) return startShaderPreview(card, shader);
    const src = card.dataset.preview;
    if (!src) return;
    let v = $("video.preview", card);
    if (!v) {
      v = h(`<video class="preview" muted loop playsinline preload="auto"></video>`);
      v.src = src;
      card.insertBefore(v, $(".shade", card));
      v.addEventListener("playing", () => v.classList.add("on"), { once: true });
    }
    v.play().catch(() => { });
  }
  function stopPreview(card) {
    const v = $("video.preview", card);
    if (v) { v.classList.remove("on"); setTimeout(() => { if (!v.classList.contains("on")) { v.pause(); v.removeAttribute("src"); v.load(); v.remove(); } }, 500); }
    if (card.dataset.shader) stopShaderPreview();
  }

  // One shared WebGL canvas that hops between hovered shader cards.
  const sp = { canvas: null, sc: null, raf: 0, card: null, t0: 0 };
  function startShaderPreview(card, id) {
    try {
      if (!sp.canvas) { sp.canvas = document.createElement("canvas"); sp.canvas.className = "preview"; sp.sc = new ShaderCanvas(sp.canvas); }
      sp.sc.setShader(id);
    } catch (e) { return; }
    sp.card = card;
    card.insertBefore(sp.canvas, $(".shade", card));
    const r = card.getBoundingClientRect();
    sp.sc.resize(r.width * 0.75, r.height * 0.75);
    sp.t0 = performance.now();
    const fake = { bass: 0, mid: 0, high: 0 };
    const loop = (t) => {
      const s = (t - sp.t0) / 1000;
      fake.bass = Math.pow(Math.max(0, Math.sin(s * 4.2)), 6) * 0.8; fake.mid = 0.3 + 0.2 * Math.sin(s * 2.1); fake.high = 0.25;
      sp.sc.render(s + 3, { x: 0.5, y: 0.5 }, fake, 0, 1);
      sp.raf = requestAnimationFrame(loop);
    };
    cancelAnimationFrame(sp.raf);
    sp.raf = requestAnimationFrame(loop);
    requestAnimationFrame(() => sp.canvas.classList.add("on"));
  }
  function stopShaderPreview() {
    cancelAnimationFrame(sp.raf); sp.raf = 0;
    if (sp.canvas) { sp.canvas.classList.remove("on"); sp.canvas.remove(); }
    sp.card = null;
  }

  function ringHtml(p) {
    const C = 2 * Math.PI * 26;
    return `<div class="progress"><svg class="ring" viewBox="0 0 64 64"><circle class="bgc" cx="32" cy="32" r="26"/><circle class="fgc" cx="32" cy="32" r="26" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - p)}"/></svg><span>${Math.round(p * 100)}%</span></div>`;
  }
  // ======================================================================
  // CHEER: next to every progress bar, a button that cheers it on. It does nothing to the bar, it is only for fun:
  // big tilted pale-pink words with little text faces pop up around it, and quick presses build a combo.
  // ======================================================================
  const CHEER_WORDS = ["Tu peux le faire !", "On croit en toi !", "Allez la barre !", "Courage !", "Tu gères !", "Encore un effort !",
    "Fighting !", "La meilleure des barres ♡", "Presque !", "Trop forte !", "Vas-y vas-y !", "Fière de toi ♡"];
  const CHEER_FACES = ["(˶˃ ᵕ ˂˶)", "(๑˃ᴗ˂)ﻭ", "٩(ˊᗜˋ*)و", "(ﾉ◕ヮ◕)ﾉ*:･ﾟ✧", "(｡•̀ᴗ-)✧", "(*˘︶˘*).｡.:*♡", "ᕙ( •̀ ᗜ •́ )ᕗ", "(⸝⸝> ᴗ •⸝⸝)", "( ˶ˆᗜˆ˵ )", "(っ˘ω˘ς )", "ʕ•ᴥ•ʔ♡", "(≧◡≦) ♡"];
  const cheerBtn = () => `<button class="cheer" type="button" data-cheer title="Ça ne change rien à la barre, mais ça lui fait plaisir">♡ Encourager la barre</button>`;
  let combo = 0, comboAt = 0, cheerAudio = null, cheerOut = null;
  // An autoclicker can press hundreds of times a second: every press counts in the combo, but the effects are
  // gathered once per frame and spaced out (a few words, sounds and sparkles a second, a fixed number on screen),
  // so spamming the button costs no more than pressing it fast by hand.
  const CHEER_MAX_POPS = 8, CHEER_MAX_SPARKS = 30, CHEER_POP_GAP = 90, CHEER_SOUND_GAP = 70, CHEER_SPARK_GAP = 50;
  let cheerPending = 0, cheerFrom = null, cheerRaf = 0, lastPop = 0, lastSound = 0, lastSpark = 0, lastHop = 0;
  const cheerPops = [], cheerSparks = [];
  const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  // a tiny cute "pop-bling", made on the spot (no sound file): two soft bell notes going up, a little higher with
  // every step of the combo, and a sparkle on top at 5 and 10
  function cheerSound(milestone) {
    try {
      const ac = cheerAudio ||= new (window.AudioContext || window.webkitAudioContext)();
      if (ac.state === "suspended") ac.resume();
      const t0 = ac.currentTime, step = Math.min(combo - 1, 12);
      const out = cheerOut ||= (() => { const g = ac.createGain(); g.gain.value = 0.16; g.connect(ac.destination); return g; })();
      const note = (freq, at, len, type = "sine", vol = 1) => {
        const o = ac.createOscillator(), g = ac.createGain();
        o.type = type; o.frequency.setValueAtTime(freq, t0 + at);
        o.frequency.exponentialRampToValueAtTime(freq * 1.02, t0 + at + len);
        g.gain.setValueAtTime(0.0001, t0 + at);
        g.gain.exponentialRampToValueAtTime(vol, t0 + at + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + len);
        o.connect(g); g.connect(out); o.start(t0 + at); o.stop(t0 + at + len + 0.02);
      };
      const base = 880 * Math.pow(2, step / 12);               // one semitone higher per combo step
      note(base, 0, 0.16, "triangle", 0.9);                      // "pop"
      note(base * 1.5, 0.07, 0.22, "sine", 0.7);                 // "bling" a fifth above
      note(base * 3, 0.07, 0.12, "sine", 0.15);                  // a little shine
      if (milestone)
        [0, 0.06, 0.12, 0.18].forEach((d, i) => note(base * 2 * Math.pow(2, i * 4 / 12), 0.2 + d, 0.18, "sine", 0.5));
    } catch { }
  }
  // keeps at most `max` effects of one kind on screen: the oldest goes first
  function cheerKeep(list, el, max) {
    list.push(el);
    el.addEventListener("animationend", () => { el.remove(); const i = list.indexOf(el); if (i >= 0) list.splice(i, 1); }, { once: true });
    while (list.length > max) list.shift().remove();
  }
  function cheer(from) {
    cheerPending++; cheerFrom = from;
    if (!cheerRaf) cheerRaf = requestAnimationFrame(cheerFrame);
  }
  function cheerFrame() {
    cheerRaf = 0;
    const presses = cheerPending, from = cheerFrom;
    cheerPending = 0; cheerFrom = null;
    const now = performance.now(), before = now - comboAt < 2200 ? combo : 0;
    combo = before + presses;
    comboAt = now;
    if (!from || !from.isConnected) return;
    // the sparkle on top of the sound at 5, 10, 15… even when several presses land in the same frame
    const milestone = combo >= 5 && Math.floor(combo / 5) > Math.floor(before / 5);
    if (now - lastSound >= CHEER_SOUND_GAP || milestone) { lastSound = now; cheerSound(milestone); }
    let layer = $("#cheers");
    if (!layer) { layer = h(`<div id="cheers" aria-hidden="true"></div>`); document.body.appendChild(layer); }
    const r = from.getBoundingClientRect(), W = innerWidth, H = innerHeight;
    const pick = (a) => a[Math.floor(Math.random() * a.length)];
    const still = calm();
    if (now - lastPop >= CHEER_POP_GAP) {
      lastPop = now;
      // around the button, on its left or right in turn, never off the window; the combo stays above them all
      const side = combo % 2 ? -1 : 1, ang = (0.15 + Math.random() * 0.55) * Math.PI, dist = 150 + Math.random() * 90;
      const x = Math.max(150, Math.min(W - 150, r.left + r.width / 2 + side * Math.abs(Math.cos(ang)) * dist * 1.6));
      const y = Math.max(140, Math.min(H - 80, r.top - Math.sin(ang) * dist * 0.7));
      const size = Math.min(1.6, 1 + combo * 0.06);
      const pop = h(`<div class="cheer-pop"><b></b><span></span></div>`);
      $("b", pop).textContent = pick(CHEER_WORDS);
      $("span", pop).textContent = pick(CHEER_FACES);
      pop.style.cssText = `left:${x}px;top:${y}px;--rot:${(Math.random() * 24 - 12).toFixed(1)}deg;--s:${size}`;
      layer.appendChild(pop);
      cheerKeep(cheerPops, pop, CHEER_MAX_POPS);
    }
    if (combo >= 2) {
      let c = $(".cheer-combo", layer);
      if (!c) { c = h(`<div class="cheer-combo"></div>`); layer.appendChild(c); }
      c.textContent = `COMBO ×${combo} ${combo >= 10 ? "(ﾉ≧∀≦)ﾉ" : combo >= 5 ? "(˶˃ ᵕ ˂˶)" : "♡"}`;
      c.style.cssText = `left:${Math.max(120, Math.min(W - 120, r.left + r.width / 2))}px;top:${Math.max(50, r.top - 260)}px;--s:${Math.min(1.8, 0.9 + combo * 0.08)}`;
      if (!still) {
        // restarted without forcing a layout (the old remove/offsetWidth/add trick cost a full reflow per press)
        c._hit?.cancel();
        const s = Math.min(1.8, 0.9 + combo * 0.08);
        c._hit = c.animate([{ transform: `rotate(-8deg) scale(${s * 1.45})` }, { transform: `rotate(-8deg) scale(${s})` }],
          { duration: 350, easing: "cubic-bezier(.3, 1.8, .5, 1)" });
      }
      clearTimeout(c._t); c._t = setTimeout(() => c.remove(), 2200);
    }
    // a few little hearts and sparkles fly out of the button
    if (!still && now - lastSpark >= CHEER_SPARK_GAP) {
      lastSpark = now;
      for (let i = 0; i < 6; i++) {
        const s = h(`<i class="cheer-spark">${pick(["♡", "✧", "♡", "⋆", "˚"])}</i>`);
        const a = Math.random() * Math.PI * 2, d = 40 + Math.random() * 60;
        s.style.cssText = `left:${r.left + r.width / 2}px;top:${r.top + r.height / 2}px;--dx:${(Math.cos(a) * d).toFixed(0)}px;--dy:${(Math.sin(a) * d - 30).toFixed(0)}px`;
        layer.appendChild(s);
        cheerKeep(cheerSparks, s, CHEER_MAX_SPARKS);
      }
    }
    // the bar it belongs to does a little happy hop
    if (!still && now - lastHop >= 120) {
      lastHop = now;
      const bar = from.closest(".progress, .yt-progress, .job, .upd") || from;
      bar._hop?.cancel();
      bar._hop = bar.animate([{ transform: "none" }, { transform: "translateY(-5px) scale(1.03)", offset: 0.3 }, { transform: "none" }],
        { duration: 450, easing: "cubic-bezier(.3, 1.6, .5, 1)" });
    }
  }
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-cheer]");
    if (!b) return;
    e.preventDefault(); e.stopPropagation();
    cheer(b);
  }, true);

  function setCardProgress(card, p) {
    let pr = $(".progress", card);
    if (!pr) { pr = h(ringHtml(p)); pr.appendChild(h(cheerBtn())); card.appendChild(pr); return; }
    const C = 2 * Math.PI * 26;
    $(".fgc", pr).style.strokeDashoffset = C * (1 - p);
    $("span", pr).textContent = Math.round(p * 100) + "%";
  }

  // ======================================================================
  // DISCOVER
  // ======================================================================
  const SOURCES = [
    { v: "foryou", kind: "both", label: "Pour toi", icon: "heart", desc: "Choisis pour toi d'après ce que tu regardes, ouvres, télécharges et gardes. Plus tu explores, plus c'est juste. Tout reste sur ton PC." },
    { v: "allimage", kind: "image", label: "Tous les sites", icon: "search", desc: "Tous les fonds d'écran en une seule recherche." },
    { v: "allvideo", kind: "video", label: "Tous les sites", icon: "search", desc: "Tous les fonds animés en une seule recherche." },
    { v: "wallgeneral", kind: "image", label: "Fonds d'écran", icon: "image", desc: "Paysages, villes, espace, nature, art numérique, minimalisme : des centaines de milliers de fonds en haute définition, animés par Hikari." },
    { v: "wallhaven", kind: "image", label: "Anime", icon: "sparkles", desc: "Des centaines de milliers d'illustrations anime et manga, animées par Hikari : parallaxe, pétales de sakura, pluie, lucioles…" },
    { v: "catalog", kind: "both", label: "Mon catalogue", icon: "link", desc: "Tes propres liens et les catalogues partagés que tu as ajoutés dans les réglages." },
  ];
  // Display names of the partner sites (used when one of them does not answer).
  const CREDIT = {
    motionbgs: "MotionBGs", moewalls: "MoeWalls", desktophut: "DesktopHut", wallpaperwaifu: "Wallpaper Waifu", livewallpapers4free: "LiveWallpapers4Free",
    uhdpaper: "UHDPaper", wallpaperscraft: "WallpapersCraft", wallpapercave: "WallpaperCave", desktopnexus: "Desktop Nexus", wallpaperscom: "Wallpapers.com",
  };
  const TAGS = {
    motionbgs: ["anime", "games", "nature", "rain", "cyberpunk", "japan", "city", "night", "dark", "car", "space", "samurai", "sunset", "lofi"],
    allvideo: ["anime", "rain", "nature", "cyberpunk", "space", "games", "city", "night", "car", "fantasy", "sunset", "japan", "ocean", "dark"],
    allimage: ["landscape", "city", "space", "nature", "minimalist", "anime", "mountains", "night", "abstract", "forest", "ocean", "neon"],
    moewalls: ["anime", "genshin", "honkai", "naruto", "one piece", "demon slayer", "rain", "night", "sunset", "cyberpunk"],
    desktophut: ["anime", "nature", "space", "car", "cyberpunk", "rain", "ocean", "fantasy", "dark", "city"],
    livewallpapers4free: ["anime", "nature", "games", "cat", "space", "rain", "car", "fantasy", "city", "ocean"],
    uhdpaper: ["anime", "cyberpunk", "landscape", "space", "games", "car", "fantasy", "minimalist", "night", "nature"],
    wallpaperscraft: ["nature", "city", "space", "anime", "minimalism", "night", "mountains", "abstract", "ocean", "art"],
    wallpapercave: ["aesthetic", "nature", "anime", "space", "city", "dark", "cute", "ocean", "neon", "forest"],
    desktopnexus: ["nature", "landscape", "space", "fantasy", "abstract", "city", "animals", "water", "winter", "flowers"],
    wallpaperscom: ["nature", "anime", "aesthetic", "space", "dark", "city", "cars", "cute", "ocean", "gaming"],
    wallpaperwaifu: ["anime", "fantasy", "games", "landscape", "rain", "night", "sakura", "neon", "girl", "dragon"],
    wallgeneral: ["nature", "mountains", "city", "night", "space", "ocean", "forest", "minimalist", "abstract", "sunset", "aurora", "rain", "architecture", "cars", "landscape"],
    wallhaven: ["sakura", "night city", "scenery", "rain", "lofi", "sunset", "stars", "cyberpunk", "ocean", "train", "school", "forest", "snow", "space", "Studio Ghibli", "Your Name", "Demon Slayer", "Genshin Impact"],
    pexels: ["neon", "nature", "abstract", "space", "rain", "ocean", "city night", "clouds", "particles", "fire", "aurora", "forest", "underwater"],
    pixabay: ["loop", "abstract", "galaxy", "neon", "waterfall", "sakura", "snow", "fireplace", "particles", "waves", "tunnel"],
    catalog: [],
  };
  const KEY_INFO = {
    pexels: { name: "Pexels", url: "https://www.pexels.com/api/new/", field: "pexelsKey" },
    pixabay: { name: "Pixabay", url: "https://pixabay.com/api/docs/", field: "pixabayKey" },
  };

  // Filters: a colour and a light or dark mood are added to the search (the sites search their tags); "Sans personnage"
  // hides wallpapers whose title names a person or a character.
  const COLORS = [
    { v: "red", label: "Rouge", c: "#ef4444" }, { v: "orange", label: "Orange", c: "#f97316" }, { v: "yellow", label: "Jaune", c: "#eab308" },
    { v: "green", label: "Vert", c: "#22c55e" }, { v: "blue", label: "Bleu", c: "#3b82f6" }, { v: "purple", label: "Violet", c: "#8b5cf6" },
    { v: "pink", label: "Rose", c: "#ec4899" }, { v: "monochrome", label: "Noir et blanc", c: "linear-gradient(135deg,#fff 50%,#111 50%)" },
  ];
  const PEOPLE = /\b(girls?|boys?|wom[ae]n|m[ae]n|guys?|lady|ladies|kids?|child(ren)?|people|person|characters?|waifu|husbando|princess|prince|warrior|samurai|ninja|knight|witch|maid|idol|selfie|portrait|face|couple|hero(ine)?|villain|soldier|elf|mage|chan|kun|san|loli|cosplay)\b/i;
  const effQuery = (d) => [d.query, d.filters.color, d.filters.tone].filter(Boolean).join(" ");
  const filterCount = (d) => (d.filters.color ? 1 : 0) + (d.filters.tone ? 1 : 0) + (d.filters.noPeople ? 1 : 0) + (st.settings.hideAi ? 1 : 0);
  function openFilters(anchor, onChange) {
    const d = st.discover, f = d.filters;
    $(".filters-pop")?.remove();
    const pop = h(`<div class="filters-pop glass" role="dialog" aria-label="Filtres">
      <div class="section-title">Couleur dominante</div>
      <div class="swatches">${COLORS.map((c) => `<button class="sw ${f.color === c.v ? "on" : ""}" data-c="${c.v}" title="${c.label}" aria-label="${c.label}" aria-pressed="${f.color === c.v}" style="background:${c.c}"></button>`).join("")}</div>
      <div class="section-title">Ambiance</div>
      <div class="tones"><button class="chip ${f.tone === "bright" ? "on" : ""}" data-t="bright">${icon("sun")}Clair</button><button class="chip ${f.tone === "dark" ? "on" : ""}" data-t="dark">${icon("moon")}Sombre</button></div>
      <label class="np"><input type="checkbox" data-np ${f.noPeople ? "checked" : ""}><span>Sans personnage</span></label>
      <label class="np" title="Cache les fonds d'écran faits avec une IA (gardé pour les prochaines fois)"><input type="checkbox" data-ai ${st.settings.hideAi ? "checked" : ""}><span>Sans IA</span></label>
      <div class="fp-foot"><button class="btn sm ghost" data-reset>Tout effacer</button></div></div>`);
    const r = anchor.getBoundingClientRect();
    Object.assign(pop.style, { left: Math.min(innerWidth - 300, r.left) + "px", top: r.bottom + 8 + "px" });
    const changed = () => { onChange(); pop.remove(); };
    pop.addEventListener("click", (e) => {
      const sw = e.target.closest("[data-c]"), tn = e.target.closest("[data-t]");
      if (sw) { f.color = f.color === sw.dataset.c ? "" : sw.dataset.c; changed(); }
      else if (tn) { f.tone = f.tone === tn.dataset.t ? "" : tn.dataset.t; changed(); }
      else if (e.target.closest("[data-reset]")) { Object.assign(f, { color: "", tone: "", noPeople: false }); (st.settings.hideAi ? setHideAi(false) : Promise.resolve()).then(changed); }
    });
    $("[data-np]", pop).addEventListener("change", (e) => { f.noPeople = e.target.checked; changed(); });
    $("[data-ai]", pop).addEventListener("change", async (e) => { await setHideAi(e.target.checked); changed(); });
    document.body.appendChild(pop);
    const away = (e) => { if (!pop.contains(e.target) && e.target !== anchor && !anchor.contains(e.target)) { pop.remove(); removeEventListener("pointerdown", away, true); removeEventListener("keydown", esc_, true); } };
    const esc_ = (e) => { if (e.key === "Escape") { pop.remove(); anchor.focus(); removeEventListener("keydown", esc_, true); } };
    addEventListener("pointerdown", away, true); addEventListener("keydown", esc_, true);
    $("button", pop).focus();
  }

  /** « Sans IA » is kept between sessions: it is a setting, saved before the next search runs. */
  async function setHideAi(v) {
    st.settings.hideAi = v;
    try { const s = await call("saveSettings", { settings: st.settings }); if (s) Object.assign(st.settings, s); } catch (err) { toast(err.message, "err", "x"); }
    toast(v ? "Les fonds faits avec une IA sont masqués" : "Les fonds IA sont de nouveau affichés", "ok", "filter");
  }
  function resetDiscover() { Object.assign(st.discover, { page: 1, items: [], hasMore: false, error: null }); st.discover.token++; }
  const personalize = () => st.settings.personalize !== false;
  const tagsOf = (d) => d.source === "foryou" ? TAGS["all" + d.kind] : TAGS[d.source] || [];

  // ---------------- "Pour toi": what the user looks at (sent to Hikari, kept on this PC) ----------------
  // A card counts as seen once 60 % of it stays on screen for 0.8 s; a hover counts once the cursor rests 1.2 s;
  // an opened preview counts, and so does how long it stays open. Downloads, favourites and deletions are seen by Hikari itself.
  const taste = (() => {
    let queue = [], timer = 0;
    const seen = new Set(), visible = new Map();
    const pack = (it) => ({ source: it.source, remoteId: it.remoteId, title: it.title, type: it.type, width: it.width, height: it.height, via: it.via || "" });
    const flush = () => { clearTimeout(timer); timer = 0; if (!queue.length) return; const events = queue; queue = []; call("taste", { events }).catch(() => {}); };
    const push = (kind, it, ms) => {
      if (!personalize() || !it || !it.remoteId) return;
      queue.push({ kind, item: pack(it), ms: Math.round(ms || 0), query: st.discover.source === "foryou" ? "" : st.discover.query });
      if (queue.length >= 60) flush(); else if (!timer) timer = setTimeout(flush, 4000);
    };
    const io = new IntersectionObserver((ents) => {
      for (const e of ents) {
        const c = e.target;
        if (e.isIntersecting && e.intersectionRatio >= 0.6) {
          if (!visible.has(c)) visible.set(c, setTimeout(() => { visible.delete(c); io.unobserve(c); const k = c.dataset.key; if (!seen.has(k)) { seen.add(k); push("impression", c._it); } }, 800));
        } else if (visible.has(c)) { clearTimeout(visible.get(c)); visible.delete(c); }
      }
    }, { root: page, threshold: [0, 0.6] });
    addEventListener("beforeunload", flush);
    return {
      push, flush, pack,
      watch(card) { if (personalize() && !seen.has(card.dataset.key)) io.observe(card); },
      reset() { seen.clear(); },
    };
  })();
  // hovers that last
  let dwellCard = null, dwellAt = 0;
  page.addEventListener("pointerover", (e) => {
    const c = e.target.closest(".card");
    if (!c || c === dwellCard || !c._it) return;
    dwellCard = c; dwellAt = performance.now();
  });
  page.addEventListener("pointerout", (e) => {
    const c = e.target.closest(".card");
    if (!c || c !== dwellCard || c.contains(e.relatedTarget)) return;
    const ms = performance.now() - dwellAt;
    dwellCard = null;
    if (ms >= 1200 && performance.now() - scrolledAt > 300) taste.push("dwell", c._it, ms);
  });

  PAGES.discover = (el) => {
    const d = st.discover;
    if (d.source === "foryou" && !personalize()) { d.source = "all" + d.kind; resetDiscover(); }
    const src = SOURCES.find((s) => s.v === d.source);
    el.appendChild(h(`<div class="hero"><div><h1>Découvrir</h1><p>${esc(src.desc)}</p></div></div>`));

    const tb = h(`<div class="toolbar"></div>`);
    // first choose images or videos, then where they come from
    const kindBox = h(`<div class="glass pill" style="padding:4px;height:44px;display:flex;align-items:center"></div>`);
    kindBox.appendChild(seg([{ v: "image", label: "Images", icon: "image" }, { v: "video", label: "Vidéos", icon: "film" }], d.kind, (v) => {
      d.kind = v; if (src.kind !== "both") d.source = SOURCES.find((s) => s.kind === v).v;
      if (d.source === "foryou") taste.reset();
      d.query = ""; resetDiscover(); render();
    }));
    tb.appendChild(kindBox);
    const srcBox = h(`<select class="input src-pick glass" title="Site">${SOURCES.filter((s) => (s.kind === d.kind || s.kind === "both") && (s.v !== "foryou" || personalize())).map((s) => `<option value="${s.v}" ${s.v === d.source ? "selected" : ""}>${esc(s.label)}</option>`).join("")}</select>`);
    srcBox.addEventListener("change", () => { d.source = srcBox.value; d.query = ""; resetDiscover(); render(); });
    tb.appendChild(srcBox);
    const search = h(`<label class="search glass">${icon("search")}<input placeholder="${d.source === "wallhaven" ? "Rechercher : personnage, anime, ambiance…" : d.kind === "image" ? "Rechercher : montagne, ville, espace…" : "Rechercher des vidéos…"}" value="${esc(d.query)}"></label>`);
    const inp = $("input", search);
    const doSearch = () => { if (inp.value.trim() === d.query) return; d.query = inp.value.trim(); resetDiscover(); renderResults(); markChips(); };
    inp.addEventListener("keydown", (e) => { if (e.key === "Enter") doSearch(); });
    inp.addEventListener("input", debounce(doSearch, 650));
    tb.appendChild(search);
    if (d.source !== "catalog") {
      const n = filterCount(d);
      const fb = h(`<button class="btn ${n ? "primary" : ""}" style="height:44px;border-radius:16px" aria-haspopup="dialog">${icon("filter")}<span>Filtres${n ? " · " + n : ""}</span></button>`);
      fb.onclick = () => openFilters(fb, () => { resetDiscover(); render(); });
      tb.appendChild(fb);
    }
    tb.appendChild(h(`<div class="grow"></div>`));
    if (d.source !== "catalog") {
      const o = h(`<div class="glass pill" style="padding:4px;height:44px;display:flex;align-items:center"></div>`);
      o.appendChild(seg([{ v: "landscape", label: "Paysage" }, { v: "portrait", label: "Portrait" }], d.orientation, (v) => { d.orientation = v; resetDiscover(); renderResults(); }));
      tb.appendChild(o);
    }
    if (d.source === "wallhaven" || d.source === "wallgeneral") {
      const o = h(`<div class="glass pill" style="padding:4px;height:44px;display:flex;align-items:center"></div>`);
      o.appendChild(seg([{ v: "top", label: "Top" }, { v: "latest", label: "Récents" }, { v: "views", label: "Populaires" }, { v: "random", label: "Aléatoire" }], d.sort, (v) => { d.sort = v; resetDiscover(); renderResults(); }));
      tb.appendChild(o);
    }
    const ytb = h(`<button class="btn" style="height:44px;border-radius:16px">${icon("film")}<span>Lien YouTube</span></button>`);
    ytb.onclick = () => openYouTube();
    tb.appendChild(ytb);
    if (d.source === "catalog") {
      const add = h(`<button class="btn primary">${icon("plus")}<span>Ajouter un lien</span></button>`);
      add.addEventListener("click", openCatalogModal);
      tb.appendChild(add);
    }
    el.appendChild(tb);

    const chips = h(`<div class="chips"></div>`);
    for (const t of tagsOf(d)) {
      const c = h(`<button class="chip">${esc(t)}</button>`);
      c.addEventListener("click", () => { inp.value = d.query === t ? "" : t; d.query = inp.value; resetDiscover(); renderResults(); markChips(); });
      chips.appendChild(c);
    }
    const markChips = () => $$(".chip", chips).forEach((c) => c.classList.toggle("on", c.textContent === d.query));
    markChips();
    if (tagsOf(d).length) el.appendChild(chips);

    el.appendChild(h(`<div id="results"></div>`));
    const note = d.source === "foryou" ? "Hikari apprend de ce que tu regardes, sur ce PC uniquement. Rien n'est envoyé. Tu peux tout effacer dans les réglages." : d.source === "catalog" ? "Format d'un catalogue : liste JSON de { title, url, thumb, type, tags }" : "";
    if (note) el.appendChild(h(`<div class="note">${note}</div>`));
    if (d.items.length) renderResults(true); else renderResults();
  };

  function renderResults(keep) {
    const d = st.discover;
    const box = $("#results");
    if (!box) return;
    if (!keep) { box.innerHTML = ""; d.items = []; d.page = 1; }
    if (keep) {
      box.innerHTML = "";
      const grid = gridFor(box);
      d.items.forEach((it, i) => grid.appendChild(remoteCard(it, i)));
      addSentinel(box);
      return;
    }
    loadPage();
  }

  function gridFor(box) {
    let grid = $(".grid", box);
    if (!grid) { grid = h(`<div class="grid ${st.discover.orientation === "portrait" && st.discover.source !== "catalog" ? "portrait" : ""}"></div>`); box.appendChild(grid); }
    return grid;
  }

  async function loadPage() {
    const d = st.discover;
    const box = $("#results");
    if (!box || d.loading) return;
    d.loading = true;
    const token = d.token;
    const grid = gridFor(box);
    const skels = Array.from({ length: d.page === 1 ? 12 : 6 }, () => h(`<div class="skeleton"></div>`));
    skels.forEach((s) => grid.appendChild(s));
    let res;
    taste.flush();   // so a new "Pour toi" page already knows what was just looked at
    // every site's answer is shown as soon as it arrives (combined searches): the page fills in while slower sites still load
    const shown = new Set(d.items.map((it) => it.source + ":" + it.remoteId));
    let n = 0;
    const add = (items) => {
      for (const it of items) {
        const k = it.source + ":" + it.remoteId;
        if (shown.has(k)) continue;
        if (d.source === "catalog" && it.type !== d.kind) continue;
        if (d.filters.noPeople && PEOPLE.test(it.title || "")) continue;
        shown.add(k); d.items.push(it);
        const sk = $(".skeleton", grid);
        const c = remoteCard(it, n++);
        if (sk) sk.replaceWith(c); else grid.appendChild(c);
      }
    };
    const stream = d.source.startsWith("all") ? ++streamSeq : 0;
    streamAdd = stream ? (m) => { if (m.stream === stream && token === d.token && document.body.contains(box)) add(m.items); } : null;
    try { res = await call("search", { source: d.source, kind: d.kind, query: effQuery(d), page: d.page, orientation: d.orientation, sort: d.sort, stream }); }
    catch (e) { res = { items: [], error: e.message }; }
    d.loading = false;
    streamAdd = null;
    if (token !== d.token || !document.body.contains(box)) return;
    if (res.error && !n) { skels.forEach((s) => s.remove()); return showDiscoverError(box, res.error); }
    add(res.items);
    $$(".skeleton", grid).forEach((s) => s.remove());
    d.hasMore = res.hasMore;
    showDown(box, res.down || []);
    if (!d.items.length) {
      box.innerHTML = "";
      box.appendChild(h(`<div class="empty glass"><div><div class="big">${icon(d.source === "catalog" ? "link" : "search")}</div><h3>${d.source === "catalog" ? "Ton catalogue est vide" : "Aucun résultat"}</h3><p>${d.source === "catalog" ? "Ajoute des liens directs vers des vidéos (.mp4, .webm) ou des images : Hikari les télécharge et les anime." : "Essaie un autre mot-clé, en anglais de préférence."}</p></div></div>`));
      if (d.source === "catalog") { const b = h(`<button class="btn primary">${icon("plus")}<span>Ajouter un lien</span></button>`); b.onclick = openCatalogModal; $(".empty > div", box).appendChild(b); }
      return;
    }
    d.page++;
    addSentinel(box);
  }

  let streamSeq = 0, streamAdd = null;
  on("searchPart", (m) => streamAdd && streamAdd(m));

  // a partner site that did not answer: say so quietly, the others are still shown
  function showDown(box, down) {
    $(".down-note", box)?.remove();
    if (!down.length) return;
    const names = down.map((s) => CREDIT[s] || (SOURCES.find((x) => x.v === s) || {}).label || s);
    const note = h(`<div class="down-note">${icon("globe")}<span>${names.length > 1 ? "Quelques sites ne répondent" : "Un site ne répond"} pas en ce moment : les autres sont affichés.</span></div>`);
    box.prepend(note);
  }

  function addSentinel(box) {
    $(".loadmore", box)?.remove();
    if (!st.discover.hasMore) return;
    const s = h(`<div class="loadmore"></div>`);
    box.appendChild(s);
    const io = new IntersectionObserver((ents) => { if (ents.some((e) => e.isIntersecting)) { io.disconnect(); s.remove(); loadPage(); } }, { root: page, rootMargin: "900px" });
    io.observe(s);
  }

  function showDiscoverError(box, err) {
    box.innerHTML = "";
    if (err.startsWith("NEEDKEY:")) {
      const k = KEY_INFO[err.slice(8)];
      const e = h(`<div class="empty glass"><div>
        <div class="big">${icon("key")}</div>
        <h3>Une clé gratuite ${k.name} est nécessaire</h3>
        <p>Crée un compte gratuit sur ${k.name}, copie ta clé d'API et colle-la ici. Elle reste sur ton PC.</p>
        <div class="row"><button class="btn" data-open>${icon("external")}<span>Obtenir ma clé ${k.name}</span></button></div>
        <div class="keybox" style="margin-top:14px"><input class="input" placeholder="Colle ta clé ${k.name} ici"><button class="btn primary" data-save>${icon("check")}<span>Enregistrer</span></button></div>
      </div></div>`);
      $("[data-open]", e).onclick = () => call("openUrl", { url: k.url });
      $("[data-save]", e).onclick = async () => {
        const v = $("input", e).value.trim();
        if (!v) return;
        st.settings[k.field] = v;
        await call("saveSettings", { settings: st.settings });
        toast("Clé enregistrée", "ok", "key");
        resetDiscover(); renderResults();
      };
      box.appendChild(e);
      return;
    }
    const e = h(`<div class="empty glass"><div><div class="big">${icon("globe")}</div><h3>Impossible de charger</h3><p>${esc(err)}</p><div class="row"><button class="btn primary">${icon("refresh")}<span>Réessayer</span></button></div></div></div>`);
    $("button", e).onclick = () => { resetDiscover(); renderResults(); };
    box.appendChild(e);
  }

  function remoteCard(it, i) {
    const key = it.source + ":" + it.remoteId;
    const inLib = it.libraryId && libById(it.libraryId);
    const c = h(`<div class="card" style="--i:${i % 12}" data-key="${esc(key)}" tabindex="0" role="button" aria-label="${esc(it.title)}, ouvrir l'aperçu">
      <div class="thumb"></div><div class="shade"></div><div class="sheen"></div><div class="rim"></div>
      ${personalize() ? `<div class="tacts"><button class="btn sm icon" data-act="more" title="Plus comme ça" aria-label="Plus comme ça">${icon("more")}</button><button class="btn sm icon" data-act="nope" title="Pas pour moi" aria-label="Pas pour moi">${icon("dislike")}</button></div>` : ""}
      <div class="badges">
        <span class="badge">${icon(it.type === "video" ? "film" : "image")}${esc(resLabel(it.width, it.height) || (it.type === "video" ? "Vidéo" : "Image"))}</span>
        ${inLib ? `<span class="badge ok">${icon("check")}Téléchargé</span>` : ""}
        ${it.via && st.discover.source === "foryou" ? `<span class="badge" title="Thème : ${esc(it.via)}">${icon("heart")}${esc(it.via)}</span>` : ""}
      </div>
      <div class="meta"><div class="t"><b>${esc(it.title)}</b></div>
        <div class="acts">
          ${inLib ? "" : `<button class="btn sm icon" data-act="dl" title="Ajouter à la bibliothèque">${icon("download")}</button>`}
          <button class="btn sm primary" data-act="apply">${icon("play", "fill")}<span>Appliquer</span></button>
        </div></div></div>`);
    if (it.thumb) $(".thumb", c).style.backgroundImage = cssUrl(it.thumb);
    else $(".thumb", c).setAttribute("style", "background:linear-gradient(135deg,#2e1065,#831843)");
    if (it.type === "video" && it.preview) c.dataset.preview = it.preview;
    if (st.downloads.has(key)) setCardProgress(c, st.downloads.get(key));
    c.addEventListener("click", (e) => {
      const act = e.target.closest("[data-act]")?.dataset.act;
      if (act === "dl") return downloadRemote(it, c, false, e.target.closest("button"));
      if (act === "apply") return downloadRemote(it, c, true, e.target.closest("button"));
      if (act === "nope") return notForMe(it, c);
      if (act === "more") return moreLike(it);
      openLightbox(it, c);
    });
    // keyboard: Enter opens the preview, A applies, Delete says "not for me"
    c.addEventListener("keydown", (e) => {
      if (e.target !== c) return;
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openLightbox(it, c); }
      else if (e.key === "a" || e.key === "A") { e.preventDefault(); downloadRemote(it, c, true, $('[data-act="apply"]', c)); }
      else if (e.key === "Delete" && personalize()) { e.preventDefault(); notForMe(it, c); }
    });
    c._it = it;
    taste.watch(c);
    return c;
  }

  // "Pas pour moi": the clearest no, and the card goes away
  function notForMe(it, card) {
    taste.push("dislike", it); taste.flush();
    const next = card.nextElementSibling || card.previousElementSibling;
    card.classList.add("gone");
    setTimeout(() => card.remove(), 380);
    st.discover.items = st.discover.items.filter((x) => x !== it);
    if (next && next.classList.contains("card") && card.contains(document.activeElement)) next.focus();
    toast("Compris : moins de fonds comme celui-ci", "ok", "dislike");
  }
  // "Plus comme ça": a strong like, then a page of wallpapers like it, ranked for the user
  async function moreLike(it) {
    let q = "";
    try { q = ((await call("tasteMoreLike", { item: taste.pack(it) })) || {}).query || ""; } catch { }
    if (!q) q = (it.title || "").split(/\s+/).slice(0, 2).join(" ");
    const d = st.discover;
    d.source = personalize() ? "foryou" : "all" + d.kind;
    d.query = q;
    resetDiscover(); render();
    $("#page")?.scrollTo({ top: 0, behavior: st.settings.reducedMotion ? "auto" : "smooth" });
    toast(`Plus de fonds comme « ${it.title} »`, "ok", "more");
  }

  async function downloadRemote(it, card, apply, btn) {
    const key = it.source + ":" + it.remoteId;
    if (it.libraryId && libById(it.libraryId)) {
      if (apply) { await call("apply", { itemId: it.libraryId, monitor: st.target }); burstFrom(btn); appliedToast(); }
      return;
    }
    if (st.downloads.has(key)) return;
    st.downloads.set(key, 0);
    if (card) setCardProgress(card, 0);
    try {
      const item = await call("download", { item: it, apply: apply ? st.target : "", query: st.discover.source === "foryou" ? "" : st.discover.query });
      it.libraryId = item.id;
      if (!libById(item.id)) st.library.unshift(item);
      updateNavCount();
      const fresh = card && document.body.contains(card) ? card : $(`.card[data-key="${CSS.escape(key)}"]`);
      if (fresh) {
        $(".progress", fresh)?.remove();
        const b = $(".badges", fresh); if (b && !$(".badge.ok", b)) b.appendChild(h(`<span class="badge ok">${icon("check")}Téléchargé</span>`));
        $('[data-act="dl"]', fresh)?.remove();
        burstFrom(apply ? $('[data-act="apply"]', fresh) : fresh);
      }
      if (apply) appliedToast(null, item.id); else toast("Ajouté à ta bibliothèque", "ok", "download");
    } catch (e) {
      toast("Téléchargement impossible : " + e.message, "err");
      const fresh = $(`.card[data-key="${CSS.escape(key)}"]`);
      $(".progress", fresh || card)?.remove();
    } finally { st.downloads.delete(key); }
  }

  on("download", ({ key, progress }) => {
    if (!st.downloads.has(key)) return;
    st.downloads.set(key, progress);
    const c = $(`.card[data-key="${CSS.escape(key)}"]`);
    if (c) setCardProgress(c, progress);
  });

  function openLightbox(it, card) {
    const wrap = h(`<div class="modal-wrap"><div class="modal glass wide" style="padding:16px;gap:12px">
      <div style="position:relative;border-radius:16px;overflow:hidden;background:#000;aspect-ratio:${it.width && it.height ? it.width + "/" + it.height : "16/9"};margin:0 auto;width:min(100%, calc(64vh * ${it.width && it.height ? it.width + " / " + it.height : "16 / 9"}))"></div>
      <div class="row-line"><div class="lbl"><b>${esc(it.title)}</b><small>${esc([resLabel(it.width, it.height), it.width && it.height ? it.width + "×" + it.height : ""].filter(Boolean).join(" · "))}</small></div>
      <div style="display:flex;gap:8px">
      ${canAi(it) ? `<button class="btn" data-a="ai" title="Cherche des traces d'image générée par IA dans l'image entière">${icon("sparkles")}<span>Analyser (IA ?)</span></button>` : ""}
      <button class="btn" data-a="dl">${icon("download")}<span>Bibliothèque</span></button>
      <button class="btn primary" data-a="apply">${icon("play", "fill")}<span>Appliquer sur ${esc(targetLabel())}</span></button></div></div>
      <div class="ai-out" data-ai-out hidden></div></div></div>`);
    const box = $(".modal > div", wrap);
    if (canAi(it)) aiPanel(it, wrap);
    if (it.type === "video" && (it.preview || it.url)) {
      const v = h(`<video autoplay muted loop playsinline style="width:100%;height:100%;object-fit:contain"></video>`);
      v.src = it.preview || it.url; if (it.thumb) v.poster = it.thumb;
      box.appendChild(v);
    } else {
      const img = h(`<img style="width:100%;height:100%;object-fit:contain;display:block" alt="">`);
      img.src = it.thumb || "";
      if (it.type === "image" && it.url && it.source === "wallhaven") { const full = new Image(); full.onload = () => (img.src = it.url); full.src = it.url; }
      box.appendChild(img);
    }
    taste.push("open", it);
    const openedAt = performance.now();
    let closed = false;
    const close = () => {
      if (closed) return; closed = true;
      taste.push("look", it, performance.now() - openedAt);
      wrap.style.animation = "fadeIn .2s reverse forwards"; setTimeout(() => wrap.remove(), 200);
    };
    wrap.addEventListener("click", (e) => {
      if (e.target === wrap) return close();
      const a = e.target.closest("[data-a]")?.dataset.a;
      if (a === "src") call("openUrl", { url: it.page });
      if (a === "ai" || a === "ai-ok") wrap.aiRun?.(a === "ai-ok");
      if (a === "dl" || a === "apply") { close(); downloadRemote(it, card, a === "apply", null); }
    });
    $("#modal-root").appendChild(wrap);
  }

  // ---------- "Is it AI?" check (on demand, full image, local detector) ----------
  const canAi = (it) => it.type === "image" && /^https:\/\//i.test(it.url || "");
  const aiWatch = new Map(); // url -> progress callback
  on("aiCheck", ({ url, stage, progress }) => aiWatch.get(url)?.(stage, progress));

  async function aiPanel(it, wrap) {
    const out = $("[data-ai-out]", wrap), btn = $('[data-a="ai"]', wrap);
    const lbl = $("span", btn);
    const note = `<small>Repère environ une image IA sur deux : un résultat négatif ne prouve rien. Pensé pour l'anime et le dessin. Détecteur Slopscan-Anime (Dominik72, CC BY-NC 4.0).</small>`;
    const show = (score, thr) => {
      const ai = score >= thr, pct = Math.round(score * 100);
      out.hidden = false;
      out.innerHTML = `<div class="ai-res ${ai ? "is-ai" : "no-ai"}"><b>${ai ? "IA probable" : "Aucun signe d'IA repéré"}</b><span>${pct} %</span></div>${note}`;
      btn.disabled = true; lbl.textContent = ai ? "IA probable" : "Analysé";
    };
    let busy = false;
    wrap.aiRun = async (confirmed) => {
      if (busy) return;
      const s = await call("aiState", { url: it.url });
      if (s.score != null) return show(s.score, s.threshold);
      if (!s.ready && !confirmed) {
        out.hidden = false;
        out.innerHTML = `<div class="ai-ask"><span>Le détecteur pèse ${s.sizeMB} Mo. Il se télécharge une seule fois, puis chaque analyse prend quelques secondes.</span><button class="btn sm primary" data-a="ai-ok">${icon("download")}<span>Télécharger et analyser</span></button></div>${note}`;
        return;
      }
      busy = true; btn.disabled = true; out.hidden = false;
      out.innerHTML = `<div class="ai-ask"><span data-ai-st>Préparation…</span></div>`;
      const stEl = $("[data-ai-st]", out);
      aiWatch.set(it.url, (stage, p) => {
        const pct = Math.round(p * 100);
        stEl.textContent = stage === "model" ? `Téléchargement du détecteur… ${pct} %` : stage === "image" ? `Chargement de l'image entière… ${pct} %` : "Analyse en cours…";
      });
      try {
        const r = await call("aiCheck", { url: it.url });
        if (document.body.contains(wrap)) show(r.score, r.threshold);
        else toast(`${it.title} : ${r.score >= r.threshold ? "IA probable" : "aucun signe d'IA"} (${Math.round(r.score * 100)} %)`, "ok", "sparkles");
      } catch (e) {
        btn.disabled = false;
        out.innerHTML = `<div class="ai-ask"><span>Analyse impossible : ${esc(e.message)}</span></div>`;
      } finally { busy = false; aiWatch.delete(it.url); }
    };
    // Already checked earlier in this session: show it straight away.
    try { const s = await call("aiState", { url: it.url }); if (s.score != null) show(s.score, s.threshold); } catch { }
  }

  function openCatalogModal() {
    const m = modal(`<h2>Ajouter un lien</h2><div class="sub">Colle un lien direct vers une vidéo (.mp4, .webm) ou une image. Il sera ajouté à « Mon catalogue ».</div>
      <div class="field"><label>Lien du fichier</label><input class="input" name="url" placeholder="https://…/fond.mp4"></div>
      <div class="field"><label>Titre</label><input class="input" name="title" placeholder="Ruelle sous la pluie"></div>
      <div class="field"><label>Miniature (facultatif)</label><input class="input" name="thumb" placeholder="https://…/miniature.jpg"></div>
      <div class="field"><label>Mots-clés (séparés par des virgules)</label><input class="input" name="tags" placeholder="anime, pluie, nuit"></div>
      <div class="field"><label>Type</label><div data-type></div></div>
      <div class="foot"><button class="btn ghost" data-close>Annuler</button><button class="btn primary" data-ok>${icon("plus")}<span>Ajouter</span></button></div>`);
    let type = "video";
    $("[data-type]", m).appendChild(seg([{ v: "video", label: "Vidéo", icon: "film" }, { v: "image", label: "Image", icon: "image" }], type, (v) => (type = v)));
    const urlIn = $('[name="url"]', m);
    urlIn.addEventListener("input", () => { if (/\.(png|jpe?g|webp|gif|avif)(\?|$)/i.test(urlIn.value)) { type = "image"; $$("[data-type] button", m).forEach((b) => b.classList.toggle("on", b.dataset.v === "image")); placeBlob($("[data-type] .seg", m)); } });
    $("[data-ok]", m).onclick = async () => {
      const url = urlIn.value.trim();
      if (!/^https?:\/\//i.test(url)) { toast("Le lien doit commencer par https://", "err"); return; }
      await call("addCatalog", { url, title: $('[name="title"]', m).value.trim() || url.split("/").pop(), thumb: $('[name="thumb"]', m).value.trim(), tags: $('[name="tags"]', m).value, type });
      m.close();
      toast("Ajouté à ton catalogue", "ok", "link");
      if (st.page === "discover" && st.discover.source === "catalog") { resetDiscover(); renderResults(); }
    };
  }

  function modal(inner, wide) {
    const wrap = h(`<div class="modal-wrap"><div class="modal glass ${wide ? "wide" : ""}">${inner}</div></div>`);
    wrap.close = () => { wrap.style.animation = "fadeIn .2s reverse forwards"; setTimeout(() => wrap.remove(), 200); };
    wrap.addEventListener("click", (e) => { if (e.target === wrap || e.target.closest("[data-close]")) wrap.close(); });
    $("#modal-root").appendChild(wrap);
    setTimeout(() => $("input", wrap)?.focus(), 80);
    return wrap;
  }

  // ======================================================================
  // SMOOTH SLOW MOTION: a slowed video has fewer pictures a second. Meanwhile it fades from one picture to the
  // next; on request (or always, in the settings), ffmpeg draws the missing pictures once, in the background.
  // ======================================================================
  st.smoothJobs = [];
  let slowTimer = 0;
  const slowAsked = new Set();
  const smoothActive = () => st.smoothJobs.filter((j) => j.state === "queued" || j.state === "running");
  const fmtLeft = (s) => s == null ? "calcul du temps restant…" : s < 60 ? "moins d'une minute" : s < 3600 ? `environ ${Math.round(s / 60)} min` : `environ ${Math.floor(s / 3600)} h ${String(Math.round((s % 3600) / 60)).padStart(2, "0")}`;
  const fmtSpeed = (v) => "×" + String(+(+v).toFixed(2)).replace(".", ",");

  function slowHint(it, v) {
    clearTimeout(slowTimer);
    slowTimer = setTimeout(() => {
      const pref = st.settings.slowMotion || "ask";
      if (v >= 0.95 || pref === "never" || it.type !== "video" || it.source === "builtin") return;
      if (it.smoothFile && Math.abs((it.smoothSpeed || 0) - v) < 0.006) return;
      if (smoothActive().some((j) => j.itemId === it.id && Math.abs(j.speed - v) < 0.006)) return;
      if (pref === "always") return startSmooth(it, v);
      const key = it.id + "@" + v.toFixed(2);
      if (slowAsked.has(key)) return;
      slowAsked.add(key);
      toast("Au ralenti, ta vidéo a moins d'images par seconde. Hikari peut calculer les images manquantes pour qu'elle reste fluide (quelques minutes).", "info", "sparkles",
        { label: "Rendre fluide", icon: "sparkles", fn: () => startSmooth(it, v) });
    }, 1400);
  }

  async function startSmooth(it, v) {
    let r;
    try { r = await call("smoothStart", { id: it.id, speed: v }); }
    catch (e) { return toast(e.message, "err"); }
    if (r && r.needTools) {
      const m = modal(`<h2>Installer ffmpeg ?</h2>
        <p style="color:var(--ink-2)">Pour calculer les images manquantes, Hikari utilise ffmpeg, un outil gratuit (le même que pour les vidéos YouTube). Il s'installe une seule fois, avec le gestionnaire de Windows.</p>
        <div class="row" style="justify-content:flex-end;gap:8px"><button class="btn ghost" data-close>Plus tard</button><button class="btn primary" data-go>${icon("download")}<span>Installer</span></button></div>`);
      $("[data-go]", m).onclick = async (e) => {
        const b = e.currentTarget; b.disabled = true; b.querySelector("span").textContent = "Installation…";
        try { const ok = await call("smoothInstall"); m.close(); if (ok && ok.ok) startSmooth(it, v); else toast("ffmpeg n'a pas pu être installé", "err"); }
        catch (err) { m.close(); toast(err.message, "err"); }
      };
      return;
    }
    if (r && r.already) return toast("Cette vidéo est déjà fluide à cette vitesse", "ok", "sparkles");
    toast("Ta vidéo est en cours d'amélioration. Elle sera plus fluide dans quelques minutes ; en attendant, elle passe en fondu d'une image à l'autre.", "info", "sparkles",
      { label: "Suivre", icon: "clock", fn: openSmooth });
  }

  function smoothList(box) {
    box.innerHTML = "";
    if (!st.smoothJobs.length) { box.appendChild(h(`<small style="color:var(--ink-3)">Aucun calcul en cours. Ralentis une vidéo pour qu'Hikari te le propose.</small>`)); return; }
    for (const j of st.smoothJobs) {
      const label = { queued: "En attente", running: fmtLeft(j.secondsLeft), done: "Prêt, déjà en place", error: "Échec : " + (j.error || ""), cancelled: "Annulé" }[j.state] || j.state;
      const row = h(`<div class="job ${j.state}">
        <div class="job-top"><b>${esc(j.title || "Vidéo")}</b><span class="job-sp">${fmtSpeed(j.speed)}</span></div>
        <div class="job-bar"><i style="width:${Math.round((j.state === "done" ? 1 : j.progress || 0) * 100)}%"></i></div>
        <div class="job-bot"><small>${esc(label)}</small>${j.state === "running" ? cheerBtn() : ""}<small>${j.state === "running" ? Math.round((j.progress || 0) * 100) + " %" : ""}</small>
        <button class="btn sm ghost">${j.state === "queued" || j.state === "running" ? "Annuler" : "Retirer"}</button></div></div>`);
      $("button", row).onclick = () => call("smoothCancel", { job: j.id });
      box.appendChild(row);
    }
  }

  let smoothModal = null;
  function openSmooth() {
    smoothModal = modal(`<h2>Ralenti fluide</h2>
      <p style="color:var(--ink-2);margin-top:-4px">Hikari calcule les images manquantes des vidéos ralenties, une à la fois, sans gêner le reste du PC. Tu peux fermer cette fenêtre : le calcul continue.</p>
      <div class="jobs-list"></div>
      <div class="row" style="justify-content:flex-end;gap:8px"><button class="btn ghost" data-clear>Effacer les terminés</button><button class="btn" data-close>Fermer</button></div>`);
    smoothList($(".jobs-list", smoothModal));
    $("[data-clear]", smoothModal).onclick = () => call("smoothClear");
  }

  function renderJobs() {
    const el = $("#jobs");
    if (!el) return;
    const act = smoothActive();
    if (!act.length) { el.innerHTML = ""; return; }
    const run = act.find((j) => j.state === "running") || act[0];
    const p = Math.round((run.progress || 0) * 100);
    el.innerHTML = `<button class="jobs-chip glass" title="Suivre le ralenti fluide">${icon("sparkles")}<span><b>Amélioration ${p} %</b><small>${esc(act.length > 1 ? act.length + " vidéos" : run.state === "queued" ? "en attente" : fmtLeft(run.secondsLeft))}</small></span><i style="--p:${p}%"></i></button>`;
    $("button", el).onclick = openSmooth;
  }

  on("smooth", (jobs) => {
    const before = new Map(st.smoothJobs.map((j) => [j.id, j.state]));
    st.smoothJobs = jobs || [];
    for (const j of st.smoothJobs) {
      const was = before.get(j.id);
      if (was && was !== "done" && j.state === "done") toast(`Ralenti fluide prêt : ${j.title}`, "ok", "sparkles");
      if (was && was !== "error" && j.state === "error") toast(`Ralenti fluide impossible : ${j.error || "erreur"}`, "err");
    }
    renderJobs();
    if (smoothModal && smoothModal.isConnected) smoothList($(".jobs-list", smoothModal));
    const box = $("#set-jobs"); if (box) smoothList(box);
  });

  // ======================================================================
  // YOUTUBE: paste a link, pick the part to keep
  // ======================================================================
  const fmtT = (s) => { s = Math.max(0, s); const m = Math.floor(s / 60), r = s - m * 60; const h = Math.floor(m / 60); const ss = r.toFixed(1).padStart(4, "0"); return h ? `${h}:${String(m % 60).padStart(2, "0")}:${ss}` : `${m}:${ss}`; };
  const parseT = (v) => { const p = String(v).trim().replace(",", ".").split(":").map(Number); if (p.some(isNaN)) return NaN; return p.reduce((a, x) => a * 60 + x, 0); };
  const isYT = (u) => /^https?:\/\/(www\.|m\.|music\.)?(youtube\.com|youtu\.be)\//i.test(String(u || "").trim());

  function openYouTube(prefill) {
    const m = modal(`<h2 style="display:flex;align-items:center;gap:10px">${icon("film")}Importer depuis YouTube</h2>
      <div class="sub">Colle le lien d'une vidéo, choisis le passage à garder. Hikari ne conserve que ce passage, découpé proprement pour tourner en boucle sur ton bureau.</div>
      <div style="display:flex;gap:8px"><label class="search glass" style="max-width:none;min-width:0">${icon("link")}<input data-url placeholder="https://www.youtube.com/watch?v=…" value="${esc(prefill || "")}"></label><button class="btn primary" data-go style="height:44px">${icon("search")}<span>Analyser</span></button></div>
      <div data-body></div>`, true);
    const body = $("[data-body]", m), urlIn = $("[data-url]", m);
    let yt = null; // { url, info, start, end, height, audio, frame, cur }
    const analyse = async () => {
      const url = urlIn.value.trim();
      if (!isYT(url)) { toast("Colle un lien youtube.com ou youtu.be", "err"); return; }
      body.innerHTML = `<div class="skeleton" style="aspect-ratio:16/9;margin-top:6px"></div>`;
      try {
        const info = await call("ytInfo", { url });
        if (info && info.needTools) return showTools(info.tools);
        showEditor(url, info);
      } catch (e) {
        body.innerHTML = "";
        body.appendChild(h(`<div class="empty" style="padding:30px"><div><div class="big">${icon("x")}</div><h3>Impossible de lire cette vidéo</h3><p>${esc(e.message)}</p></div></div>`));
      }
    };
    $("[data-go]", m).onclick = analyse;
    urlIn.addEventListener("keydown", (e) => { if (e.key === "Enter") analyse(); });
    urlIn.addEventListener("paste", () => setTimeout(() => { if (isYT(urlIn.value)) analyse(); }, 30));

    function showTools(t) {
      body.innerHTML = "";
      const e = h(`<div class="empty" style="padding:30px"><div><div class="big">${icon("download")}</div>
        <h3>Deux outils gratuits sont nécessaires</h3>
        <p>Hikari utilise <b>yt-dlp</b> (lecture YouTube) et <b>ffmpeg</b> (découpe vidéo). Manquant : ${[!t.ytdlp && "yt-dlp", !t.ffmpeg && "ffmpeg"].filter(Boolean).join(" et ")}. Ils seront installés avec winget, l'installateur officiel de Windows.</p>
        <div class="row"><button class="btn primary">${icon("download")}<span>Installer les outils</span></button></div></div></div>`);
      $("button", e).onclick = async (ev) => {
        const b = ev.currentTarget; b.disabled = true; $("span", b).textContent = "Installation en cours…";
        try { await call("ytInstallTools"); toast("Outils installés", "ok", "check"); analyse(); }
        catch (err) { toast(err.message, "err"); b.disabled = false; $("span", b).textContent = "Réessayer"; }
      };
      body.appendChild(e);
    }

    function showEditor(url, info) {
      const dur = info.duration;
      const heights = [720, 1080, 1440, 2160].filter((x) => !info.heights || !info.heights.length || info.heights.some((y) => y >= x * 0.9));
      if (!heights.length) heights.push(720);
      const mon = targetMonitor();
      const wantH = mon ? Math.min(mon.w, mon.h) >= 1400 ? 1440 : 1080 : 1080;
      yt = { url, info, start: 0, end: Math.min(dur, 30), height: heights.includes(wantH) ? wantH : heights[heights.length - 1], audio: false, cur: 0 };
      body.innerHTML = `
        <div style="display:grid;grid-template-columns:1.35fr 1fr;gap:18px;margin-top:4px">
          <div style="border-radius:16px;overflow:hidden;background:#000;aspect-ratio:16/9;box-shadow:0 0 0 1px rgba(255,255,255,.12);position:relative">
            <iframe data-player allow="autoplay; encrypted-media" style="position:absolute;inset:0;width:100%;height:100%;border:0"></iframe>
          </div>
          <div style="display:flex;flex-direction:column;gap:12px;min-width:0">
            <div><b style="font-size:15px;display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${esc(info.title)}">${esc(info.title)}</b><small style="color:var(--ink-3)">${esc(info.uploader || "")} · ${fmtT(dur)}</small></div>
            <div class="section-title" style="margin:0">Qualité max</div><div data-q></div>
            <div class="row-line"><div class="lbl"><b>Garder le son</b><small>Sinon la vidéo est muette (plus léger)</small></div><div data-a></div></div>
          </div>
        </div>
        <div class="yt-timeline">
          <div class="yt-track"><div class="yt-fill"></div><div class="yt-head"></div></div>
          <input type="range" data-s min="0" max="${dur}" step="0.1" value="${yt.start}">
          <input type="range" data-e min="0" max="${dur}" step="0.1" value="${yt.end}">
        </div>
        <div class="yt-times">
          <div class="field"><label>Début</label><input class="input" data-ts value="${fmtT(yt.start)}"></div>
          <button class="btn sm" data-setstart title="Placer le début à la position du lecteur">${icon("download")}<span>Ici</span></button>
          <div class="yt-len"><span data-len></span><small>sélection</small></div>
          <button class="btn sm" data-setend title="Placer la fin à la position du lecteur">${icon("download")}<span>Ici</span></button>
          <div class="field"><label>Fin</label><input class="input" data-te value="${fmtT(yt.end)}"></div>
        </div>
        <div class="foot" style="align-items:center">
          <button class="btn" data-preview>${icon("play", "fill")}<span>Voir le passage en boucle</span></button>
          <div style="flex:1"></div>
          <button class="btn" data-dl>${icon("download")}<span>Ajouter à la bibliothèque</span></button>
          <button class="btn primary" data-apply>${icon("sparkles")}<span>Télécharger et appliquer sur ${esc(targetLabel())}</span></button>
        </div>`;
      $("[data-q]", body).appendChild(seg(heights.map((x) => ({ v: String(x), label: x === 2160 ? "4K" : x + "p" })), String(yt.height), (v) => (yt.height = +v)));
      $("[data-a]", body).appendChild(toggle(false, (v) => (yt.audio = v)));

      // --- YouTube player (IFrame API over postMessage)
      const frame = $("[data-player]", body);
      frame.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(info.id)}?enablejsapi=1&playsinline=1&rel=0&modestbranding=1&mute=1&start=0&origin=${encodeURIComponent(location.origin)}`;
      const cmd = (func, args = []) => { try { frame.contentWindow.postMessage(JSON.stringify({ event: "command", func, args }), "*"); } catch { } };
      frame.addEventListener("load", () => { try { frame.contentWindow.postMessage(JSON.stringify({ event: "listening", id: 1, channel: "widget" }), "*"); } catch { } });
      let looping = false;
      const onYT = (e) => {
        if (e.source !== frame.contentWindow) return;
        let d; try { d = typeof e.data === "string" ? JSON.parse(e.data) : e.data; } catch { return; }
        if (d && d.info && typeof d.info.currentTime === "number") {
          yt.cur = d.info.currentTime;
          $(".yt-head", body).style.left = (yt.cur / dur) * 100 + "%";
          if (looping && (yt.cur >= yt.end || yt.cur < yt.start - 0.5)) cmd("seekTo", [yt.start, true]);
        }
      };
      window.addEventListener("message", onYT);
      const obs = new MutationObserver(() => { if (!document.body.contains(m)) { window.removeEventListener("message", onYT); obs.disconnect(); } });
      obs.observe($("#modal-root"), { childList: true });

      // --- dual range
      const sIn = $("[data-s]", body), eIn = $("[data-e]", body), ts = $("[data-ts]", body), te = $("[data-te]", body);
      const paint = () => {
        $(".yt-fill", body).style.left = (yt.start / dur) * 100 + "%";
        $(".yt-fill", body).style.width = ((yt.end - yt.start) / dur) * 100 + "%";
        const len = yt.end - yt.start;
        $("[data-len]", body).textContent = len.toFixed(1) + " s";
        $("[data-len]", body).style.color = len > 120 ? "#fda4af" : "";
        $(".yt-len small", body).textContent = len > 120 ? "long : fichier lourd" : "sélection";
      };
      const setStart = (v, seek = true) => { yt.start = Math.max(0, Math.min(v, yt.end - 1)); sIn.value = yt.start; ts.value = fmtT(yt.start); paint(); if (seek) cmd("seekTo", [yt.start, true]); };
      const setEnd = (v, seek = true) => { yt.end = Math.min(dur, Math.max(v, yt.start + 1)); eIn.value = yt.end; te.value = fmtT(yt.end); paint(); if (seek) cmd("seekTo", [Math.max(yt.start, yt.end - 2), true]); };
      sIn.addEventListener("input", () => setStart(+sIn.value));
      eIn.addEventListener("input", () => setEnd(+eIn.value));
      ts.addEventListener("change", () => { const v = parseT(ts.value); isNaN(v) ? (ts.value = fmtT(yt.start)) : setStart(v); });
      te.addEventListener("change", () => { const v = parseT(te.value); isNaN(v) ? (te.value = fmtT(yt.end)) : setEnd(v); });
      $("[data-setstart]", body).onclick = () => setStart(yt.cur, false);
      $("[data-setend]", body).onclick = () => setEnd(yt.cur, false);
      $("[data-preview]", body).onclick = (e) => {
        looping = !looping;
        const b = e.currentTarget;
        b.classList.toggle("primary", looping);
        $("span", b).textContent = looping ? "Arrêter la boucle" : "Voir le passage en boucle";
        if (looping) { cmd("seekTo", [yt.start, true]); cmd("playVideo"); } else cmd("pauseVideo");
      };
      paint();

      const go = async (apply, btn) => {
        const key = "youtube:" + info.id;
        st.downloads.set(key, 0);
        cmd("pauseVideo");
        const over = h(`<div class="yt-progress">${ringHtml(0)}<b>Téléchargement puis découpe…</b><small>${fmtT(yt.start)} → ${fmtT(yt.end)} · ${yt.height === 2160 ? "4K" : yt.height + "p"}${yt.audio ? " · avec son" : ""}</small>${cheerBtn()}<button class="btn sm" data-cancel>${icon("x")}<span>Annuler</span></button></div>`);
        $(".modal", m).appendChild(over);
        $("[data-cancel]", over).onclick = () => call("cancelDownload", { key });
        const onProg = ({ key: k, progress }) => { if (k !== key) return; const C = 2 * Math.PI * 26; $(".fgc", over).style.strokeDashoffset = C * (1 - progress); $(".progress span", over).textContent = Math.round(progress * 100) + "%"; };
        (listeners.download ||= []).push(onProg);
        try {
          const item = await call("ytDownload", { url, info, start: yt.start, end: yt.end, height: yt.height, audio: yt.audio, apply: apply ? st.target : "" });
          if (!libById(item.id)) st.library.unshift(item);
          updateNavCount();
          burstFrom(btn);
          if (apply) appliedToast(); else toast("Passage ajouté à ta bibliothèque", "ok", "download");
          m.close();
          if (st.page === "library") renderLibGrid();
        } catch (e) {
          over.remove();
          if (!/annul|cancel/i.test(e.message)) toast("Échec : " + e.message, "err");
        } finally {
          st.downloads.delete(key);
          listeners.download = listeners.download.filter((f) => f !== onProg);
        }
      };
      $("[data-dl]", body).onclick = (e) => go(false, e.currentTarget);
      $("[data-apply]", body).onclick = (e) => go(true, e.currentTarget);
    }

    if (prefill) analyse();
  }

  // Paste a YouTube link anywhere (outside a text field) to open the importer.
  document.addEventListener("paste", (e) => {
    if (e.target.closest && e.target.closest("input, textarea")) return;
    const t = (e.clipboardData && e.clipboardData.getData("text")) || "";
    if (isYT(t)) { e.preventDefault(); openYouTube(t.trim()); }
  });

  // ======================================================================
  // LIBRARY
  // ======================================================================
  const TYPE_LABEL = { video: "Vidéo", image: "Image", html: "Web", shader: "Shader" };
  const TYPE_ICON = { video: "film", image: "image", html: "code", shader: "wand" };

  PAGES.library = (el) => {
    el.appendChild(h(`<div class="hero"><div><h1>Bibliothèque</h1><p>Tous tes fonds : téléchargés, importés et générés. Glisse une carte sur un écran (en bas à gauche) pour l'y appliquer.</p></div></div>`));
    const tb = h(`<div class="toolbar"></div>`);
    const f = h(`<div class="glass pill" style="padding:4px;height:44px;display:flex;align-items:center"></div>`);
    f.appendChild(seg([{ v: "all", label: "Tout" }, { v: "fav", label: "Favoris", icon: "heart" }, { v: "video", label: "Vidéos" }, { v: "image", label: "Images" }, { v: "html", label: "Web" }, { v: "shader", label: "Shaders" }], st.libFilter, (v) => { st.libFilter = v; renderLibGrid(); }));
    tb.appendChild(f);
    const search = h(`<label class="search glass" style="min-width:220px;max-width:320px">${icon("search")}<input placeholder="Filtrer…" value="${esc(st.libQuery)}"></label>`);
    $("input", search).addEventListener("input", debounce((e) => { st.libQuery = e.target.value.trim().toLowerCase(); renderLibGrid(); }, 200));
    tb.appendChild(search);
    tb.appendChild(h(`<div class="grow"></div>`));
    const imp = h(`<button class="btn primary">${icon("upload")}<span>Importer des fichiers</span></button>`);
    imp.onclick = () => doImport({});
    const impF = h(`<button class="btn">${icon("code")}<span>Dossier web</span></button>`);
    impF.title = "Importer un fond d'écran HTML (dossier contenant index.html)";
    impF.onclick = () => doImport({ folder: true });
    const ytb = h(`<button class="btn">${icon("film")}<span>Lien YouTube</span></button>`);
    ytb.onclick = () => openYouTube();
    tb.append(ytb, impF, imp);
    el.appendChild(tb);
    el.appendChild(h(`<div id="libgrid"></div>`));
    renderLibGrid();
  };

  function liveOn(itemId) { return st.monitors.filter((m) => m.itemId === itemId); }

  function renderLibGrid() {
    const box = $("#libgrid");
    if (!box) return;
    stopShaderPreview();
    box.innerHTML = "";
    let items = st.library.slice();
    if (st.libFilter === "fav") items = items.filter((i) => i.favorite);
    else if (st.libFilter !== "all") items = items.filter((i) => i.type === st.libFilter);
    if (st.libQuery) items = items.filter((i) => (i.title || "").toLowerCase().includes(st.libQuery));
    if (!items.length) {
      box.appendChild(h(`<div class="empty glass"><div><div class="big">${icon(st.libFilter === "fav" ? "heart" : "grid")}</div><h3>${st.libFilter === "fav" ? "Pas encore de favoris" : "Rien ici pour l'instant"}</h3><p>${st.libFilter === "fav" ? "Clique sur le cœur d'un fond pour le retrouver ici et le faire tourner avec « Suivant »." : "Télécharge des fonds depuis Découvrir ou glisse tes propres fichiers dans la fenêtre."}</p></div></div>`));
      return;
    }
    const grid = h(`<div class="grid"></div>`);
    items.forEach((it, i) => grid.appendChild(libCard(it, i)));
    box.appendChild(grid);
  }

  function libCard(it, i) {
    const live = liveOn(it.id);
    const c = h(`<div class="card" style="--i:${Math.min(i, 16)}" data-id="${esc(it.id)}" draggable="true">
      <div class="thumb"></div><div class="shade"></div><div class="sheen"></div><div class="rim"></div>
      <div class="badges"><span class="badge">${icon(TYPE_ICON[it.type])}${TYPE_LABEL[it.type]}</span>${live.length ? `<span class="badge live">${esc(live.map((m) => m.name.replace("Écran ", "É")).join(" · "))}</span>` : ""}</div>
      <button class="fav ${it.favorite ? "on" : ""}" data-act="fav" title="Favori">${icon("heart")}</button>
      <div class="meta"><div class="t"><b>${esc(it.title)}</b><small>${esc(it.source === "builtin" ? "Hikari · temps réel" : it.source === "local" ? "Importé" : it.type === "video" ? "Vidéo" : it.type === "image" ? "Image" : "Fond d'écran")}${it.sizeBytes ? " · " + fmtBytes(it.sizeBytes) : ""}</small></div>
        <div class="acts"><button class="btn sm icon" data-act="edit" title="Personnaliser">${icon("sliders")}</button><button class="btn sm primary" data-act="apply">${icon("play", "fill")}<span>Appliquer</span></button></div></div></div>`);
    const th = $(".thumb", c);
    th.setAttribute("style", itemThumbStyle(it));
    th.style.backgroundSize = "cover"; th.style.backgroundPosition = "center";
    // portrait wallpapers are shown whole, over a blurred copy of themselves
    if (it.height > it.width && it.type !== "html" && it.type !== "shader") {
      c.classList.add("tall");
      th.style.backgroundSize = "contain"; th.style.backgroundRepeat = "no-repeat";
      const back = h(`<div class="thumb-back"></div>`);
      back.setAttribute("style", itemThumbStyle(it));
      c.insertBefore(back, th);
    }
    if (it.type === "video" && !it.thumbUrl && it.mediaUrl) {
      const v = h(`<video class="thumb" muted preload="metadata" style="width:100%;height:100%;object-fit:cover"></video>`);
      v.src = it.mediaUrl + "#t=1.5";
      th.replaceWith(v);
    }
    if (it.type === "video" && it.mediaUrl) c.dataset.preview = it.mediaUrl;
    if (it.type === "shader") c.dataset.shader = it.shaderId;
    if (it.type === "html") $(".thumb", c).innerHTML = `<div style="position:absolute;inset:0;display:grid;place-items:center;opacity:.5">${icon("code")}</div>`;
    c.addEventListener("dragstart", (e) => { e.dataTransfer.setData("text/hikari-item", it.id); e.dataTransfer.effectAllowed = "copy"; stopPreview(c); });
    c.addEventListener("click", async (e) => {
      const act = e.target.closest("[data-act]")?.dataset.act;
      if (act === "fav") {
        it.favorite = !it.favorite;
        e.target.closest(".fav").classList.toggle("on", it.favorite);
        if (it.favorite) burstFrom(e.target.closest(".fav"));
        await call("favorite", { itemId: it.id, value: it.favorite });
        return;
      }
      if (act === "apply") {
        await call("apply", { itemId: it.id, monitor: st.target });
        burstFrom(e.target.closest("button"));
        appliedToast();
        return;
      }
      openDrawer(it);
    });
    return c;
  }

  async function doImport(args, files) {
    try {
      const added = await call("import", args, files);
      if (added && added.length) {
        added.forEach((a) => { if (!libById(a.id)) st.library.unshift(a); });
        updateNavCount();
        toast(added.length === 1 ? `« ${added[0].title} » importé` : `${added.length} fonds importés`, "ok", "upload");
        if (st.page !== "library") go("library"); else renderLibGrid();
      } else if (files && files.length) toast("Aucun fichier compatible (vidéo, image, GIF, HTML)", "err");
    } catch (e) { toast("Import impossible : " + e.message, "err"); }
  }

  // file drop anywhere on the window
  let dragDepth = 0;
  const isFileDrag = (e) => e.dataTransfer && Array.from(e.dataTransfer.types).includes("Files");
  window.addEventListener("dragenter", (e) => { if (!isFileDrag(e)) return; dragDepth++; $("#dropzone").classList.add("on"); $(".dz-icon").innerHTML = icon("upload"); });
  window.addEventListener("dragleave", (e) => { if (!isFileDrag(e)) return; if (--dragDepth <= 0) { dragDepth = 0; $("#dropzone").classList.remove("on"); } });
  window.addEventListener("dragover", (e) => { if (isFileDrag(e)) e.preventDefault(); });
  window.addEventListener("drop", (e) => {
    if (!isFileDrag(e)) return;
    e.preventDefault();
    dragDepth = 0; $("#dropzone").classList.remove("on");
    const files = Array.from(e.dataTransfer.files || []);
    if (files.length) doImport({}, files);
  });

  // ======================================================================
  // CUSTOMIZE DRAWER
  // ======================================================================
  const DEF = {
    fit: "auto", posX: 50, posY: 50, speed: 1, volume: 0, motionBlur: 0.35, brightness: 1, saturation: 1, contrast: 1, hue: 0, blur: 0, vignette: 0.25,
    effect: "none", effectDensity: 0.5, effectSpeed: 1, effectColor: "", parallax: 0, kenburns: false, audioReact: 0,
    visualizer: "none", vizColor: "#c084fc", vizPosition: 85, vizScale: 1, intensity: 1,
  };
  const dw = { item: null, cur: null, frame: null, tab: "look", sim: 0 };

  function openDrawer(it) {
    dw.item = it;
    dw.cur = Object.assign({}, DEF, it.settings || {});
    dw.tab = "look";
    const m = targetMonitor() || { w: 16, h: 9 };
    const ratio = m.w / m.h;
    const drawer = $("#drawer");
    drawer.innerHTML = `
      <div class="dw-head"><input value="${esc(it.title)}" title="Renommer" ${it.source === "builtin" ? "readonly" : ""}><button class="btn icon ghost" data-close>${icon("x")}</button></div>
      <div class="dw-preview" style="aspect-ratio:${ratio};${ratio < 1 ? "height:300px;margin:0 auto;width:auto" : ""}"><iframe src="../renderer/renderer.html?preview=1" title="Aperçu"></iframe><span class="badge sim" style="display:none">${icon("music")}Audio simulé</span></div>
      <div class="dw-tabs"></div>
      <div class="dw-body"></div>
      <div class="dw-foot">
        ${it.source !== "builtin" ? `<button class="btn danger" data-del>${icon("trash")}<span>Supprimer</span></button>` : ""}
        <button class="btn ghost" data-reset>${icon("refresh")}<span>Réinitialiser</span></button>
        <div class="grow"></div>
        <button class="btn primary" data-apply>${icon("play", "fill")}<span>Appliquer sur ${esc(targetLabel())}</span></button>
      </div>`;
    dw.frame = $("iframe", drawer);
    dw.frame.addEventListener("load", () => postPreview({ t: "load", item: { type: it.type, url: it.mediaUrl, shaderId: it.shaderId, id: it.id }, settings: dw.cur, widgets: layoutOf(it), fps: 60, renderScale: 0.6 }));
    const tabs = [{ v: "look", label: "Rendu", icon: "eye" }];
    if (it.type !== "html") tabs.push({ v: "fx", label: "Effets", icon: "sparkles" }, { v: "motion", label: "Mouvement", icon: "compass" });
    tabs.push({ v: "audio", label: "Audio", icon: "music" });
    const tw = h(`<div class="glass pill" style="padding:4px;display:inline-flex"></div>`);
    tw.appendChild(seg(tabs, dw.tab, (v) => { dw.tab = v; renderDrawerBody(); }));
    $(".dw-tabs", drawer).appendChild(tw);
    renderDrawerBody();

    const title = $(".dw-head input", drawer);
    title.addEventListener("change", async () => { it.title = title.value.trim() || it.title; await call("updateItem", { itemId: it.id, title: it.title }); });
    $("[data-close]", drawer).onclick = closeDrawer;
    $("[data-reset]", drawer).onclick = () => { dw.cur = Object.assign({}, DEF); pushSettings(true); renderDrawerBody(); };
    $("[data-apply]", drawer).onclick = async (e) => { await call("apply", { itemId: it.id, monitor: st.target }); burstFrom(e.currentTarget); appliedToast(); };
    const del = $("[data-del]", drawer);
    if (del) del.onclick = () => {
      const m2 = modal(`<h2>Supprimer « ${esc(it.title)} » ?</h2><div class="sub">Le fichier sera effacé de ton PC. Tu pourras le retélécharger depuis Découvrir.</div><div class="foot"><button class="btn ghost" data-close>Annuler</button><button class="btn primary" data-ok style="background:linear-gradient(135deg,#f43f5e,#be123c)">${icon("trash")}<span>Supprimer</span></button></div>`);
      $("[data-ok]", m2).onclick = async () => {
        await call("remove", { itemId: it.id });
        st.library = st.library.filter((x) => x.id !== it.id);
        m2.close(); closeDrawer(); updateNavCount();
        if (st.page === "library") renderLibGrid();
        toast("Supprimé", "ok", "trash");
      };
    };
    $("#drawer-scrim").classList.add("on");
    drawer.classList.add("on");
  }

  function closeDrawer() {
    $("#drawer").classList.remove("on");
    $("#drawer-scrim").classList.remove("on");
    clearInterval(dw.sim); dw.sim = 0;
    setTimeout(() => { if (!$("#drawer").classList.contains("on")) $("#drawer").innerHTML = ""; }, 600);
    dw.item = null;
  }
  $("#drawer-scrim").addEventListener("click", closeDrawer);
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    const m = $$(".modal-wrap").pop();
    if (m) { m.close ? m.close() : m.remove(); return; }
    if (dw.item) closeDrawer();
  });

  function postPreview(msg) { try { dw.frame?.contentWindow?.postMessage({ hikariHost: msg }, "*"); } catch { } }

  const persist = debounce(async () => {
    if (!dw.item) return;
    const it = dw.item;
    it.settings = Object.assign({}, dw.cur);
    await call("updateItem", { itemId: it.id, settings: it.settings });
  }, 160);

  function pushSettings(now) {
    postPreview({ t: "settings", settings: dw.cur });
    updateSim();
    persist();
    if (now) persist();
  }

  // Fake beat so audio-reactive settings can be previewed without music.
  function updateSim() {
    const needs = dw.cur.audioReact > 0 || dw.cur.visualizer !== "none";
    const badge = $(".dw-preview .sim");
    if (badge) badge.style.display = needs ? "" : "none";
    if (needs && !dw.sim) {
      const t0 = performance.now();
      dw.sim = setInterval(() => {
        const t = (performance.now() - t0) / 1000;
        const beat = Math.pow(Math.max(0, Math.sin(t * Math.PI * 2 * 2)), 8);
        const b = Array.from({ length: 48 }, (_, i) => Math.max(0, Math.min(1, (i < 8 ? beat * 0.9 : 0.15 + 0.35 * Math.abs(Math.sin(t * 3 + i * 0.45))) * (1 - i / 70) + Math.random() * 0.05)));
        postPreview({ t: "audio", b, bass: beat * 0.9, mid: 0.4 + 0.2 * Math.sin(t * 3), high: 0.3 + 0.2 * Math.sin(t * 5) });
      }, 33);
    } else if (!needs && dw.sim) { clearInterval(dw.sim); dw.sim = 0; }
  }

  function renderDrawerBody() {
    const body = $("#drawer .dw-body");
    if (!body) return;
    body.innerHTML = "";
    body.style.animation = "none"; void body.offsetWidth; body.style.animation = "pageIn .5s var(--ease-out) both";
    const it = dw.item, S = dw.cur;
    const set = (k) => (v) => { S[k] = v; pushSettings(); };
    const pct = (v) => Math.round(v * 100) + " %";
    const x = (v) => "×" + v.toFixed(2);
    const deg = (v) => Math.round(v) + "°";
    const px = (v) => v.toFixed(1) + " px";
    const add = (...els) => els.forEach((e) => body.appendChild(e));
    const title = (t) => h(`<div class="section-title">${esc(t)}</div>`);

    if (dw.tab === "look") {
      if (it.type === "video" || it.type === "image") {
        add(title("Cadrage"));
        const w = h(`<div class="glass pill" style="padding:4px;display:inline-flex;align-self:flex-start"></div>`);
        w.appendChild(seg([{ v: "auto", label: "Auto" }, { v: "cover", label: "Remplir" }, { v: "blur", label: "Entier + flou" }, { v: "contain", label: "Ajuster" }, { v: "fill", label: "Étirer" }], S.fit, set("fit")));
        const fitHint = (h(`<small class="hint" style="color:var(--ink-2);margin-top:-4px">Auto : un fond pensé pour l'autre sens d'écran (horizontal sur un écran vertical, ou l'inverse) est montré en entier sur une copie floutée de lui-même.</small>`));
        add(w, fitHint,
          range("Position horizontale", S.posX, 0, 100, 1, (v) => v + " %", set("posX")),
          range("Position verticale", S.posY, 0, 100, 1, (v) => v + " %", set("posY")));
      }
      if (it.type === "video") add(title("Lecture"), speedRange("Vitesse", S.speed, (v) => { set("speed")(v); slowHint(it, v); }),
        range("Flou de mouvement au ralenti", S.motionBlur ?? 0.35, 0, 1, 0.01, (v) => (v === 0 ? "Désactivé" : Math.round(v * 100) + " %"), set("motionBlur")), range("Son de la vidéo", S.volume, 0, 1, 0.01, (v) => (v === 0 ? "Muet" : pct(v)), set("volume")),
        h(`<small class="hint" style="color:var(--ink-2);margin-top:-4px">Aux vitesses extrêmes, le son de la vidéo est coupé. Le volume général et « Couper le son » sont dans les réglages.</small>`));
      if (it.type === "image") add(title("Mouvement"), speedRange("Vitesse des animations", S.speed, set("speed")));
      if (it.type === "shader") add(title("Shader"), speedRange("Vitesse d'animation", S.speed, set("speed")), range("Intensité", S.intensity, 0.3, 1.6, 0.01, pct, set("intensity")));
      add(title("Couleurs"),
        range("Luminosité", S.brightness, 0.3, 1.6, 0.01, pct, set("brightness")),
        range("Saturation", S.saturation, 0, 2, 0.01, pct, set("saturation")),
        range("Contraste", S.contrast, 0.5, 1.6, 0.01, pct, set("contrast")),
        range("Teinte", S.hue, -180, 180, 1, deg, set("hue")),
        range("Flou", S.blur, 0, 20, 0.5, px, set("blur")),
        range("Vignette", S.vignette, 0, 1, 0.01, pct, set("vignette")));
    }

    if (dw.tab === "fx") {
      add(title("Particules"));
      const FX = [["none", "Aucun", "none"], ["sakura", "Sakura", "petal"], ["rain", "Pluie", "rain"], ["snow", "Neige", "snow"], ["fireflies", "Lucioles", "firefly"], ["stars", "Étoiles", "star"], ["embers", "Braises", "flame"]];
      const g = h(`<div class="opt-grid"></div>`);
      for (const [v, l, ic] of FX) {
        const b = h(`<button class="opt ${S.effect === v ? "on" : ""}">${icon(ic)}<span>${l}</span></button>`);
        b.onclick = () => { S.effect = v; $$(".opt", g).forEach((o) => o.classList.toggle("on", o === b)); pushSettings(); };
        g.appendChild(b);
      }
      add(g,
        range("Densité", S.effectDensity, 0.05, 1, 0.01, pct, set("effectDensity")),
        range("Vitesse", S.effectSpeed, 0.2, 2.5, 0.05, x, set("effectSpeed")));
      const colorRow = h(`<div class="row-line"><div class="lbl"><b>Couleur</b><small>Laisse « Auto » pour la couleur naturelle de l'effet</small></div><div style="display:flex;gap:8px;align-items:center"><input type="color" value="${S.effectColor || "#ffb3d4"}"><button class="btn sm">Auto</button></div></div>`);
      $("input", colorRow).addEventListener("input", (e) => { S.effectColor = e.target.value; pushSettings(); });
      $("button", colorRow).onclick = () => { S.effectColor = ""; pushSettings(); };
      add(colorRow);
    }

    if (dw.tab === "motion") {
      add(title("Profondeur"),
        range("Parallaxe à la souris", S.parallax, 0, 1, 0.01, (v) => (v === 0 ? "Désactivée" : pct(v)), set("parallax")));
      const kb = h(`<div class="row-line"><div class="lbl"><b>Zoom cinématique</b><small>Lent travelling façon générique d'anime (effet Ken Burns)</small></div></div>`);
      kb.appendChild(toggle(S.kenburns, set("kenburns")));
      add(kb);
      add(h(`<div class="note" style="text-align:left;margin:0">Bouge la souris sur l'aperçu pour tester la parallaxe.</div>`));
    }

    if (dw.tab === "audio") {
      if (it.type === "html") add(h(`<div class="note" style="text-align:left;margin:0">Les fonds web reçoivent le spectre audio via <code>window.addEventListener("message")</code> (message <code>{hikari:"audio", bands, bass, mid, high}</code>).</div>`));
      add(title("Réaction à la musique"),
        range("Intensité de la réaction", S.audioReact, 0, 1, 0.01, (v) => (v === 0 ? "Désactivée" : pct(v)), set("audioReact")));
      add(title("Visualiseur"));
      const VZ = [["none", "Aucun", "none"], ["bars", "Barres", "bars"], ["ring", "Anneau", "ring"], ["wave", "Onde", "wave"]];
      const g = h(`<div class="opt-grid"></div>`);
      for (const [v, l, ic] of VZ) {
        const b = h(`<button class="opt ${S.visualizer === v ? "on" : ""}">${icon(ic)}<span>${l}</span></button>`);
        b.onclick = () => { S.visualizer = v; $$(".opt", g).forEach((o) => o.classList.toggle("on", o === b)); pushSettings(); };
        g.appendChild(b);
      }
      add(g);
      const colorRow = h(`<div class="row-line"><div class="lbl"><b>Couleur du visualiseur</b></div><input type="color" value="${S.vizColor}"></div>`);
      $("input", colorRow).addEventListener("input", (e) => { S.vizColor = e.target.value; pushSettings(); });
      add(colorRow,
        range("Position verticale", S.vizPosition, 30, 97, 1, (v) => v + " %", set("vizPosition")),
        range("Taille", S.vizScale, 0.5, 1.8, 0.01, x, set("vizScale")));
    }
  }

  // ======================================================================
  // SCREENS
  // ======================================================================
  PAGES.screens = (el) => {
    if (!st.selMonitor || !st.monitors.some((m) => m.id === st.selMonitor)) st.selMonitor = (st.monitors.find((m) => m.primary) || st.monitors[0] || {}).id;
    el.appendChild(h(`<div class="hero"><div><h1>Écrans</h1><p>Chaque écran a son propre fond. Clique sur un écran pour le régler, ou glisses-y une carte de ta bibliothèque.</p></div></div>`));
    const stage = h(`<div class="screens-stage glass"><div class="screens-inner"></div></div>`);
    el.appendChild(stage);
    const inner = $(".screens-inner", stage);
    const W = 760, H = 290;
    inner.style.width = W + "px"; inner.style.height = H + "px";
    const L = layoutScreens(st.monitors, W, H, 10);
    for (const m of st.monitors) {
      const it = libById(m.itemId);
      const s = h(`<div class="scr ${m.id === st.selMonitor ? "sel" : ""}"><div class="face"></div><div class="tag"><b>${esc(m.name)}</b> · ${m.w}×${m.h}${m.primary ? " · principal" : ""}</div>${m.paused ? '<div class="pz">EN PAUSE</div>' : ""}</div>`);
      $(".face", s).setAttribute("style", itemThumbStyle(it) + ";background-size:cover;background-position:center");
      const gap = 14;
      Object.assign(s.style, { left: L.ox + m.x * L.s + gap / 2 + "px", top: L.oy + m.y * L.s + gap / 2 - 14 + "px", width: m.w * L.s - gap + "px", height: m.h * L.s - gap + "px" });
      s.onclick = () => { st.selMonitor = m.id; render(); };
      bindDrop(s, m.id);
      inner.appendChild(s);
    }

    const m = st.monitors.find((x) => x.id === st.selMonitor);
    if (!m) return;
    const it = libById(m.itemId);
    const cols = h(`<div class="two-col"></div>`);
    const left = h(`<div class="panel glass" style="display:flex;gap:16px;align-items:center">
      <div style="width:150px;aspect-ratio:${m.w}/${m.h};max-height:150px;border-radius:12px;flex:none;box-shadow:0 0 0 1px rgba(255,255,255,.12);${itemThumbStyle(it)};background-size:cover;background-position:center"></div>
      <div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:10px">
        <div><div class="section-title">${esc(m.name)} · en ce moment</div><h3 style="font-size:19px;margin-top:4px">${esc(it ? it.title : "—")}</h3>${m.playlistId ? `<small style="color:var(--ink-3)">Playlist « ${esc((st.playlists.find((p) => p.id === m.playlistId) || {}).name || "")} »</small>` : ""}</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn primary" data-a="edit">${icon("sliders")}<span>Personnaliser</span></button>
          <button class="btn" data-a="next">${icon("next")}<span>Suivant</span></button>
          <button class="btn" data-a="pick">${icon("grid")}<span>Changer</span></button>
          <button class="btn" data-a="all" title="Mettre ce fond sur tous les écrans">${icon("monitor")}<span>Partout</span></button>
          <button class="btn" data-a="widgets">${icon("sparkles")}<span>Widgets</span></button>
        </div></div></div>`);
    left.onclick = async (e) => {
      const a = e.target.closest("[data-a]")?.dataset.a;
      if (a === "edit" && it) { st.target = m.id; renderTargetPicker(); openDrawer(it); }
      if (a === "next") await call("next", { monitor: m.id });
      if (a === "widgets") { studio.monitor = m.id; studio.itemId = m.itemId; go("widgets"); }
      if (a === "pick") { st.target = m.id; renderTargetPicker(); go("library"); }
      if (a === "all" && it) { await call("apply", { itemId: it.id, monitor: "all" }); burstFrom(e.target.closest("button")); appliedToast("tous les écrans"); }
    };
    const right = h(`<div class="panel glass" style="display:flex;flex-direction:column;gap:12px">
      <div class="section-title">Playlist sur cet écran</div>
      <select class="input"><option value="">Aucune : fond fixe</option>${st.playlists.map((p) => `<option value="${esc(p.id)}" ${p.id === m.playlistId ? "selected" : ""}>${esc(p.name)} (${p.itemIds.length})</option>`).join("")}</select>
      <small style="color:var(--ink-3)">Les fonds de la playlist défilent automatiquement selon l'intervalle choisi. Ils restent en pause pendant que tu joues.</small>
      <div><button class="btn" data-pl>${icon("list")}<span>Gérer les playlists</span></button></div></div>`);
    $("select", right).onchange = async (e) => {
      const v = e.target.value;
      if (v) await call("applyPlaylist", { playlistId: v, monitor: m.id });
      else if (it) await call("apply", { itemId: it.id, monitor: m.id });
      toast(v ? "Playlist lancée" : "Playlist retirée", "ok", "list");
    };
    $("[data-pl]", right).onclick = () => go("playlists");
    cols.append(left, right);
    el.appendChild(cols);
  };

  // ======================================================================
  // WIDGETS (studio editor running inside a renderer frame)
  // ======================================================================
  const studio = { frame: null, monitor: null, itemId: null };
  const frameFeeds = new Map(); // window -> { feeds, audio }
  const layoutOf = (it) => (it && Array.isArray(it.widgets) ? it.widgets : Array.isArray(st.settings.defaultWidgets) ? st.settings.defaultWidgets : []);
  function liveFrames() { return [studio.frame, dw.frame].filter((f) => f && f.isConnected && f.contentWindow); }
  function postFrames(msg, only) { for (const f of liveFrames()) if (!only || f === only) try { f.contentWindow.postMessage({ hikariHost: msg }, "*"); } catch { } }
  function pushFeeds() {
    const live = new Set(liveFrames().map((f) => f.contentWindow));
    const feeds = new Set(); let audio = false;
    for (const [w, n] of frameFeeds) { if (!live.has(w)) { frameFeeds.delete(w); continue; } n.feeds.forEach((x) => feeds.add(x)); audio = audio || n.audio; }
    const key = [...feeds].sort().join() + audio;
    if (key === pushFeeds.last) return;
    pushFeeds.last = key;
    call("wFeeds", { feeds: [...feeds], audio }).catch(() => { });
  }
  window.addEventListener("message", async (e) => {
    const m = e.data && e.data.hikariRenderer;
    if (!m || !e.source) return;
    const src = e.source;
    // only our own preview / studio frames may talk to the host, never a page nested inside them (web wallpapers)
    if (!liveFrames().some((f) => f.contentWindow === src)) return;
    if (m.t === "needs") { frameFeeds.set(src, { feeds: m.feeds || [], audio: !!m.audio }); pushFeeds(); }
    else if (m.t === "host") {
      if (m.cmd === "wSave") { const it = libById(m.args.itemId); if (it) it.widgets = m.args.widgets; }
      if (m.cmd === "wEditDesktop") m.args = Object.assign({ monitor: studio.monitor }, m.args || {});
      let reply;
      try { reply = { t: "reply", rid: m.rid, ok: true, data: await call(m.cmd, m.args || {}) }; }
      catch (err) { reply = { t: "reply", rid: m.rid, ok: false, error: err.message }; }
      try { src.postMessage({ hikariHost: reply }, "*"); } catch { }
      if (m.cmd === "wSetDefault") { st.settings.defaultWidgets = m.args.widgets || null; }
    }
  });
  on("data", (d) => postFrames({ t: "data", name: d.name, data: d.data }));
  on("audio", (a) => postFrames(a));
  on("widgets", (d) => {
    const it = libById(d.itemId); if (it) it.widgets = d.widgets;
    if (studio.frame && studio.itemId === d.itemId) postFrames({ t: "widgets", itemId: d.itemId, widgets: d.widgets }, studio.frame);
  });
  on("presets", (list) => { st.presets = list; postFrames({ t: "presets", presets: list }); });

  PAGES.widgets = (el) => {
    if (!studio.monitor || !st.monitors.some((m) => m.id === studio.monitor)) studio.monitor = (st.monitors.find((m) => m.id === st.target) || st.monitors.find((m) => m.primary) || st.monitors[0] || {}).id;
    const mon = st.monitors.find((m) => m.id === studio.monitor) || { w: 1920, h: 1080 };
    if (!studio.itemId || !libById(studio.itemId)) studio.itemId = mon.itemId || (st.library[0] || {}).id;
    const it = libById(studio.itemId);
    const head = h(`<div class="wd-head"><h1>Widgets</h1><div class="wd-tools"></div></div>`);
    const tools = $(".wd-tools", head);
    tools.appendChild(seg(st.monitors.map((m) => ({ v: m.id, label: m.name + (m.h > m.w ? " ↕" : ""), icon: "monitor" })), studio.monitor, (v) => {
      studio.monitor = v; const m = st.monitors.find((x) => x.id === v); if (m && m.itemId) studio.itemId = m.itemId; render();
    }));
    const pick = h(`<select class="input wd-pick" title="Fond dont tu modifies les widgets">${st.library.map((x) => `<option value="${esc(x.id)}" ${x.id === studio.itemId ? "selected" : ""}>${esc(x.title)}${st.monitors.some((m) => m.itemId === x.id) ? " ●" : ""}</option>`).join("")}</select>`);
    pick.onchange = () => { studio.itemId = pick.value; render(); };
    const desk = h(`<button class="btn primary">${icon("monitor")}<span>Éditer sur le bureau</span></button>`);
    desk.onclick = async () => {
      try { await call("wEditDesktop", { monitor: studio.monitor, itemId: studio.itemId }); toast("Le bureau passe en mode édition : clique « Terminé » quand tu as fini", "ok", "sparkles"); }
      catch (err) { toast(err.message, "err", "x"); }
    };
    // the cutout is drawn right on the desktop, at full size, then everything goes back as it was
    const cut = h(`<button class="btn" title="Trace le contour de ton personnage : les widgets passent derrière">${icon("edit")}<span>Découpe</span></button>`);
    cut.onclick = async () => {
      try { await call("wEditDesktop", { monitor: studio.monitor, itemId: studio.itemId, cut: true }); }
      catch (err) { toast(err.message, "err", "x"); }
    };
    // the cutouts of this wallpaper can be removed from here, without opening the editor
    const cuts = layoutOf(it).filter((w) => w.type === "cutout");
    const cutDel = h(`<button class="btn danger" title="Supprimer les découpes de ce fond">${icon("trash")}<span>Découpes</span></button>`);
    cutDel.onclick = () => {
      const m2 = modal(`<h2>Supprimer les découpes ?</h2><div class="sub">Les zones tracées sur « ${esc(it.title)} » seront effacées : tes widgets repasseront tous devant le fond. Tes widgets, eux, restent.</div><div class="foot"><button class="btn ghost" data-close>Annuler</button><button class="btn primary" data-ok style="background:linear-gradient(135deg,#f43f5e,#be123c)">${icon("trash")}<span>Supprimer</span></button></div>`);
      $("[data-ok]", m2).onclick = async () => {
        try {
          const widgets = layoutOf(it).filter((w) => w.type !== "cutout");
          await call("wSave", { itemId: it.id, widgets });
          it.widgets = widgets;
          if (studio.frame) postFrames({ t: "widgets", itemId: it.id, widgets }, studio.frame);
          m2.close(); render();
          toast("Découpes supprimées", "ok", "trash");
        } catch (err) { toast(err.message, "err", "x"); }
      };
    };
    tools.append(pick, cut);
    if (cuts.length) tools.append(cutDel);
    tools.append(desk);
    el.appendChild(head);
    if (!it) { el.appendChild(h(`<div class="empty glass"><div><div class="big">${icon("sparkles")}</div><h3>Aucun fond</h3><p>Ajoute d'abord un fond d'écran pour y poser des widgets.</p></div></div>`)); return; }
    const box = h(`<div class="wd-studio glass"><iframe src="../renderer/renderer.html?studio=1" title="Éditeur de widgets" allow="autoplay"></iframe></div>`);
    box.style.setProperty("--ratio", `${mon.w} / ${mon.h}`);
    el.appendChild(box);
    const f = $("iframe", box);
    studio.frame = f;
    f.addEventListener("load", () => {
      postFrames({ t: "load", item: { type: it.type, url: it.mediaUrl, shaderId: it.shaderId, id: it.id, title: it.title }, settings: it.settings || {}, widgets: layoutOf(it), fps: 60, renderScale: 0.6 }, f);
      postFrames({ t: "edit", on: true, mode: "studio", itemId: it.id, title: it.title, own: Array.isArray(it.widgets), widgets: layoutOf(it), screen: { w: mon.w, h: mon.h }, presets: st.presets || [] }, f);
    });
  };

  // ======================================================================
  // PLAYLISTS
  // ======================================================================
  PAGES.playlists = (el) => {
    const hero = h(`<div class="hero"><div><h1>Playlists</h1><p>Fais défiler tes fonds automatiquement. Une playlist par écran, avec ou sans ordre aléatoire.</p></div></div>`);
    const nb = h(`<button class="btn primary">${icon("plus")}<span>Nouvelle playlist</span></button>`);
    nb.onclick = () => editPlaylist(null);
    hero.appendChild(nb);
    el.appendChild(hero);
    if (!st.playlists.length) {
      const e = h(`<div class="empty glass"><div><div class="big">${icon("list")}</div><h3>Aucune playlist</h3><p>Crée une playlist « Nuit », « Chill » ou « Gaming » et laisse Hikari changer de fond toutes les X minutes.</p></div></div>`);
      const b = h(`<button class="btn primary">${icon("plus")}<span>Créer ma première playlist</span></button>`); b.onclick = () => editPlaylist(null);
      $(".empty > div", e).appendChild(b);
      el.appendChild(e);
      return;
    }
    const grid = h(`<div class="grid" style="grid-template-columns:repeat(auto-fill,minmax(300px,1fr))"></div>`);
    st.playlists.forEach((p, i) => {
      const thumbs = p.itemIds.map(libById).filter(Boolean).slice(0, 3);
      const c = h(`<div class="pl-card glass" style="--i:${i}">
        <div class="pl-stack">${[0, 1, 2].map((k) => `<div style="left:${k * 15}%;z-index:${3 - k};${itemThumbStyle(thumbs[k])};background-size:cover;background-position:center;opacity:${thumbs[k] ? 1 : 0.25}"></div>`).join("")}</div>
        <div><h3>${esc(p.name)}</h3><div class="meta">${p.itemIds.length} fond${p.itemIds.length > 1 ? "s" : ""} · toutes les ${p.intervalMinutes} min${p.shuffle ? " · aléatoire" : ""}</div></div>
        <div style="display:flex;gap:8px"><button class="btn primary sm" data-a="run">${icon("play", "fill")}<span>Lancer sur ${esc(targetLabel())}</span></button><div style="flex:1"></div><button class="btn sm icon" data-a="edit" title="Modifier">${icon("sliders")}</button><button class="btn sm icon danger" data-a="del" title="Supprimer">${icon("trash")}</button></div></div>`);
      c.onclick = async (e) => {
        const a = e.target.closest("[data-a]")?.dataset.a;
        if (a === "run") { if (!p.itemIds.length) return toast("Cette playlist est vide", "err"); await call("applyPlaylist", { playlistId: p.id, monitor: st.target }); burstFrom(e.target.closest("button")); toast(`Playlist lancée sur ${targetLabel()}`, "ok", "list"); }
        if (a === "edit") editPlaylist(p);
        if (a === "del") { await call("deletePlaylist", { id: p.id }); st.playlists = st.playlists.filter((x) => x.id !== p.id); render(); toast("Playlist supprimée", "ok", "trash"); }
      };
      grid.appendChild(c);
    });
    el.appendChild(grid);
  };

  function editPlaylist(p) {
    const cur = p ? JSON.parse(JSON.stringify(p)) : { id: Math.random().toString(36).slice(2, 12), name: "Ma playlist", itemIds: [], intervalMinutes: 15, shuffle: false };
    const m = modal(`<h2>${p ? "Modifier la playlist" : "Nouvelle playlist"}</h2>
      <div style="display:grid;grid-template-columns:1fr 180px auto;gap:12px;align-items:end">
        <div class="field"><label>Nom</label><input class="input" name="n" value="${esc(cur.name)}"></div>
        <div class="field"><label>Changer toutes les</label><select class="input" name="i">${[1, 2, 5, 10, 15, 30, 60, 120, 240].map((v) => `<option value="${v}" ${v === cur.intervalMinutes ? "selected" : ""}>${v < 60 ? v + " min" : v / 60 + " h"}</option>`).join("")}</select></div>
        <div class="field"><label>Aléatoire</label><div data-sh></div></div>
      </div>
      <div class="section-title">Fonds (<span data-c>${cur.itemIds.length}</span> sélectionnés)</div>
      <div class="scroll"><div class="pick-grid"></div></div>
      <div class="foot"><button class="btn ghost" data-close>Annuler</button><button class="btn primary" data-ok>${icon("check")}<span>Enregistrer</span></button></div>`, true);
    $("[data-sh]", m).appendChild(toggle(cur.shuffle, (v) => (cur.shuffle = v)));
    const g = $(".pick-grid", m);
    for (const it of st.library) {
      const k = h(`<div class="pick ${cur.itemIds.includes(it.id) ? "on" : ""}"><div class="ck">${icon("check")}</div><span>${esc(it.title)}</span></div>`);
      k.setAttribute("style", itemThumbStyle(it) + ";background-size:cover;background-position:center");
      k.onclick = () => {
        const i = cur.itemIds.indexOf(it.id);
        i >= 0 ? cur.itemIds.splice(i, 1) : cur.itemIds.push(it.id);
        k.classList.toggle("on", i < 0);
        $("[data-c]", m).textContent = cur.itemIds.length;
      };
      g.appendChild(k);
    }
    $("[data-ok]", m).onclick = async () => {
      cur.name = $('[name="n"]', m).value.trim() || "Playlist";
      cur.intervalMinutes = +$('[name="i"]', m).value;
      const saved = await call("savePlaylist", { playlist: cur });
      const idx = st.playlists.findIndex((x) => x.id === cur.id);
      if (idx >= 0) st.playlists[idx] = saved || cur; else st.playlists.push(saved || cur);
      m.close();
      toast("Playlist enregistrée", "ok", "list");
      if (st.page === "playlists") render();
    };
  }

  // ======================================================================
  // SETTINGS
  // ======================================================================
  const saveSettings = debounce(async () => {
    try { const s = await call("saveSettings", { settings: st.settings }); if (s) Object.assign(st.settings, s); }
    catch (e) { toast("Réglages non enregistrés : " + e.message, "err"); }
  }, 300);

  PAGES.settings = (el) => {
    const S = st.settings;
    el.appendChild(h(`<div class="hero"><div><h1>Réglages</h1><p>Hikari est pensé pour ne rien coûter quand tu joues : le rendu s'arrête complètement dès qu'un jeu passe en plein écran.</p></div></div>`));
    const wrap = h(`<div class="settings"></div>`);
    let n = 0;
    const card = (ic, t) => { const c = h(`<div class="set-card glass" style="--i:${n++}"><h3>${icon(ic)}${esc(t)}</h3></div>`); wrap.appendChild(c); return c; };
    const line = (title, sub, ctrl) => { const r = h(`<div class="row-line"><div class="lbl"><b>${esc(title)}</b>${sub ? `<small>${esc(sub)}</small>` : ""}</div></div>`); r.appendChild(ctrl); return r; };

    const perf = card("bolt", "Performances");
    const fpsW = h(`<div class="glass pill" style="padding:4px;display:inline-flex;align-self:flex-start"></div>`);
    fpsW.appendChild(seg([{ v: 30, label: "30 FPS" }, { v: 60, label: "60" }, { v: 120, label: "120" }, { v: 144, label: "144" }, { v: 0, label: "Illimité" }].map((o) => ({ ...o, v: String(o.v) })), String(S.fpsLimit), (v) => { S.fpsLimit = +v; saveSettings(); }));
    perf.append(h(`<div class="section-title" style="margin:0">Images par seconde maximum</div>`), fpsW,
      range("Résolution des shaders", S.renderScale, 0.4, 1, 0.05, (v) => Math.round(v * 100) + " %", (v) => { S.renderScale = v; saveSettings(); }),
      h(`<small style="color:var(--ink-3)">Les vidéos utilisent le décodage matériel de ta carte graphique. Les shaders et effets respectent la limite de FPS. Une animation fixe (vidéo sans effet) ne consomme presque rien.</small>`));

    const snd = card("music", "Son et téléchargements");
    const mute = toggle(!!S.muteAll, (v) => { S.muteAll = v; saveSettings(); });
    snd.append(
      range("Volume général des fonds", S.masterVolume ?? 1, 0, 1, 0.01, (v) => (v === 0 ? "Muet" : Math.round(v * 100) + " %"), (v) => { S.masterVolume = v; saveSettings(); }),
      line("Couper le son de tous les fonds", "Aussi dans le menu de l'icône près de l'horloge", mute),
      h(`<div class="section-title" style="margin:0">Qualité des téléchargements</div>`));
    const q = h(`<div class="glass pill" style="padding:4px;display:inline-flex;align-self:flex-start;flex-wrap:wrap"></div>`);
    q.appendChild(seg([{ v: "0", label: "Mon écran" }, { v: "720", label: "720p" }, { v: "1080", label: "1080p" }, { v: "1440", label: "1440p" }, { v: "2160", label: "4K" }, { v: "-1", label: "Maximum" }],
      String(S.downloadQuality ?? 2160), (v) => { S.downloadQuality = +v; saveSettings(); resetDiscover(); }));
    snd.append(q, h(`<small style="color:var(--ink-3)">La plus grande taille que Hikari télécharge, quand le site en propose plusieurs (Pexels, Pixabay, MotionBGs, LiveWallpapers4Free). « Mon écran » prend la taille de ton plus grand écran, « Maximum » le plus gros fichier disponible (jusqu'à 8K). Les autres sites n'ont qu'une taille.</small>`));

    const slow = card("sparkles", "Ralenti fluide");
    const sm = h(`<div class="glass pill" style="padding:4px;display:inline-flex;align-self:flex-start"></div>`);
    sm.appendChild(seg([{ v: "ask", label: "Me le proposer" }, { v: "always", label: "Toujours" }, { v: "never", label: "Jamais" }], S.slowMotion || "ask", (v) => { S.slowMotion = v; saveSettings(); }));
    slow.append(
      h(`<small style="color:var(--ink-2)">Une vidéo ralentie a moins d'images par seconde. Quand tu en ralentis une, Hikari peut calculer les images manquantes, une seule fois, et garder le résultat.</small>`),
      sm,
      line("Fondu entre les images", "En attendant (ou sans calcul), la vidéo passe en douceur d'une image à l'autre", toggle(S.slowBlend !== false, (v) => { S.slowBlend = v; saveSettings(); })),
      h(`<div class="section-title" style="margin:0">Calculs</div>`));
    const jobsBox = h(`<div id="set-jobs" class="jobs-list"></div>`);
    slow.appendChild(jobsBox);
    smoothList(jobsBox);

    const game = card("gamepad", "Mode jeu");
    game.append(
      line("Pause automatique en plein écran", "Rendu stoppé et gelé (0 % GPU) quand un jeu ou une vidéo est en plein écran", toggle(S.gameMode, (v) => { S.gameMode = v; saveSettings(); })),
      line("Mettre tous les écrans en pause", "Sinon, seul l'écran du jeu est mis en pause", toggle(S.pauseAllMonitors, (v) => { S.pauseAllMonitors = v; saveSettings(); })));

    const daily = card("keyboard", "Au quotidien");
    daily.append(
      line("Raccourcis clavier", "Partout dans Windows : Ctrl+Alt+→ fond suivant, Ctrl+Alt+Espace pause, Ctrl+Alt+F favori (fond sous la souris)", toggle(S.hotkeys !== false, (v) => { S.hotkeys = v; saveSettings(); })),
      line("Pause sur batterie", "Sur un portable débranché, les fonds restent figés pour économiser la batterie. Ils repartent dès que tu rebranches.", toggle(S.pauseOnBattery !== false, (v) => { S.pauseOnBattery = v; saveSettings(); })));
    const lockErr = h(`<small style="color:#fda4af;display:none"></small>`);
    const showLockErr = (e) => { lockErr.style.display = e ? "" : "none"; lockErr.textContent = e ? "Windows a refusé de changer l'écran de verrouillage : " + e : ""; };
    showLockErr(st.lockScreenError);
    const lockNow = h(`<button class="btn sm">${icon("refresh")}<span>Mettre à jour</span></button>`);
    lockNow.onclick = async () => { lockNow.disabled = true; try { const r = await call("lockScreenNow"); showLockErr(r && r.error); if (!(r && r.error)) toast("Écran de verrouillage mis à jour", "ok", "lock"); } finally { lockNow.disabled = false; } };
    daily.append(
      line("Écran de verrouillage assorti", "Une image du fond de ton écran principal, widgets compris, devient l'écran de verrouillage de Windows à chaque changement.", toggle(!!S.lockScreenSync, (v) => { S.lockScreenSync = v; saveSettings(); lockNow.style.display = v ? "" : "none"; })),
      lockErr);
    lockNow.style.display = S.lockScreenSync ? "" : "none";
    daily.lastElementChild.previousElementSibling.appendChild(lockNow);

    // wallpapers that follow the time of day
    const sch = (S.schedule ||= { enabled: false });
    const when = card("clock", "Selon l'heure");
    const slots = [["morning", "Matin", "6 h", "sun"], ["day", "Journée", "10 h", "sun"], ["evening", "Soirée", "18 h", "sparkles"], ["night", "Nuit", "22 h", "moon"]];
    const pickable = st.library;
    const slotBox = h(`<div class="slots"></div>`);
    for (const [k, label, at, ic] of slots) {
      const sel = h(`<select class="input" aria-label="${label}"><option value="">Garder le précédent</option>${pickable.map((i) => `<option value="${esc(i.id)}" ${sch[k] === i.id ? "selected" : ""}>${esc(i.title)}</option>`).join("")}</select>`);
      sel.onchange = () => { sch[k] = sel.value || null; saveSettings(); };
      const r = h(`<div class="slot"><span class="sl">${icon(ic)}<b>${label}</b><small>dès ${at}</small></span></div>`);
      r.appendChild(sel); slotBox.appendChild(r);
    }
    slotBox.classList.toggle("off", !sch.enabled);
    when.append(
      line("Changer de fond selon le moment de la journée", "Sur tous les écrans. Une case vide garde le fond du moment précédent.", toggle(!!sch.enabled, (v) => { sch.enabled = v; slotBox.classList.toggle("off", !v); saveSettings(); })),
      slotBox);

    const sys = card("settings", "Système");
    sys.append(
      line("Lancer avec Windows", "Hikari démarre discrètement près de l'horloge", toggle(S.startWithWindows, (v) => { S.startWithWindows = v; saveSettings(); })),
      line("Langue", "Langue de l'interface (redémarre la fenêtre)", seg([{ v: "auto", label: "Auto" }, { v: "fr", label: "Français" }, { v: "en", label: "English" }], (window.HikariI18n && HikariI18n.pref) || "auto", (v) => { S.language = v; if (window.HikariI18n) HikariI18n.set(v); saveSettings(); setTimeout(() => location.reload(), 450); })),
      line("Guide de démarrage", "Revoir la visite rapide de Hikari", (() => { const b = h(`<button class="btn">${icon("sparkles")}<span>Revoir le guide</span></button>`); b.onclick = () => startTour(); return b; })()),
      line("Mes ambiances", "Rechoisir ce qui te plaît, pour guider « Pour toi »", (() => { const b = h(`<button class="btn">${icon("heart")}<span>Choisir mes ambiances</span></button>`); b.onclick = () => pickThemes(); return b; })()),
      line("Animations réduites", "Interface plus sobre, moins d'effets", toggle(S.reducedMotion, (v) => { S.reducedMotion = v; document.body.classList.toggle("reduced", v); applyUiBg(); saveSettings(); })),
      line("Fond de l'interface", "Graphe : des nœuds reliés qui suivent ta souris (clique dans le vide pour les disperser). Aurore : des nappes de couleur.", seg([{ v: "graph", label: "Graphe", icon: "globe" }, { v: "aurora", label: "Aurore", icon: "sparkles" }], S.uiBackground || "graph", (v) => { S.uiBackground = v; applyUiBg(); saveSettings(); })));

    // "Pour toi": on by default, private, and easy to see and erase
    const fy = card("heart", "Pour toi");
    const tastesBox = h(`<div class="chips" style="margin:0"></div>`);
    const showTastes = async () => {
      tastesBox.innerHTML = "";
      if (!personalize()) return;
      let top = [];
      try { top = (await call("tasteTop")) || []; } catch { }
      if (!top.length) { tastesBox.appendChild(h(`<small style="color:var(--ink-3)">Rien encore : explore « Pour toi » ou Découvrir, Hikari apprendra.</small>`)); return; }
      for (const t of top) tastesBox.appendChild(h(`<span class="chip on" style="cursor:default">${esc(t.feature)}</span>`));
    };
    fy.append(
      line("Recommandations « Pour toi »", "Hikari retient les fonds que tu regardes, ouvres, télécharges et gardes pour t'en proposer d'autres. Tout reste sur ce PC, rien n'est envoyé.",
        toggle(personalize(), (v) => { S.personalize = v; saveSettings(); showTastes(); if (!v && st.discover.source === "foryou") { st.discover.source = "all" + st.discover.kind; resetDiscover(); } })),
      h(`<div class="section-title" style="margin:0">Ce que Hikari pense que tu aimes</div>`), tastesBox,
      line("Oublier mes goûts", "Efface tout ce que Hikari a appris. « Pour toi » repart de zéro.", (() => {
        const b = h(`<button class="btn">${icon("trash")}<span>Oublier</span></button>`);
        b.onclick = async () => { await call("tasteForget"); taste.reset(); toast("Hikari a tout oublié", "ok", "check"); showTastes(); };
        return b;
      })()));
    showTastes();

    const keys = card("key", "Bibliothèques en ligne");
    const keyField = (label, field, url, hint) => {
      const f = h(`<div class="field"><label>${esc(label)}</label><div style="display:flex;gap:8px"><input class="input" style="flex:1" type="password" placeholder="${esc(hint)}" value="${esc(S[field] || "")}"><button class="btn icon" title="Obtenir une clé">${icon("external")}</button></div></div>`);
      const i = $("input", f);
      i.addEventListener("focus", () => (i.type = "text"));
      i.addEventListener("blur", () => (i.type = "password"));
      i.addEventListener("input", () => { S[field] = i.value.trim(); saveSettings(); });
      $("button", f).onclick = () => call("openUrl", { url });
      return f;
    };
    keys.append(
      keyField("Clé Pexels (vidéos)", "pexelsKey", "https://www.pexels.com/api/new/", "Gratuite, à créer sur pexels.com"),
      keyField("Clé Pixabay (vidéos)", "pixabayKey", "https://pixabay.com/api/docs/", "Gratuite, à créer sur pixabay.com"),
      keyField("Clé Wallhaven (facultative)", "wallhavenKey", "https://wallhaven.cc/settings/account", "Pas nécessaire pour l'anime tout public"));

    const store = card("hdd", "Stockage");
    const used = st.cacheBytes || 0, lim = (S.cacheLimitMB || 4096) * 1024 * 1024;
    const meter = h(`<div><div class="row-line" style="margin-bottom:8px"><span>${fmtBytes(used)} utilisés</span><small style="color:var(--ink-3)">limite ${fmtBytes(lim)}</small></div><div class="meter"><i style="width:0"></i></div></div>`);
    requestAnimationFrame(() => requestAnimationFrame(() => ($("i", meter).style.width = Math.min(100, (used / lim) * 100) + "%")));
    const ob = h(`<button class="btn">${icon("folder")}<span>Ouvrir le dossier</span></button>`);
    ob.onclick = () => call("openFolder");
    store.append(meter,
      range("Taille max des téléchargements", (S.cacheLimitMB || 4096) / 1024, 1, 50, 1, (v) => v + " Go", (v) => { S.cacheLimitMB = v * 1024; saveSettings(); }),
      h(`<small style="color:var(--ink-3)">Au-delà, les fonds téléchargés les plus anciens sont effacés. Tes favoris et tes imports ne le sont jamais.</small>`),
      h(`<div></div>`));
    store.lastChild.appendChild(ob);
    const big = h(`<div class="big-list"></div>`);
    store.append(h(`<div class="section-title" style="margin:0">Ce qui prend le plus de place</div>`), big);
    const drawBig = async () => {
      let rows = [];
      try { rows = (await call("diskUsage")) || []; } catch { }
      big.innerHTML = "";
      if (!rows.length) { big.appendChild(h(`<small style="color:var(--ink-3)">Aucun fond téléchargé pour l'instant.</small>`)); return; }
      for (const r of rows.slice(0, 6)) {
        const row = h(`<div class="u">${icon(r.type === "video" ? "film" : "image")}<span>${esc(r.title)}</span><small>${fmtBytes(r.size)}${r.inUse ? " · affiché" : r.favorite ? " · favori" : ""}</small><button class="btn sm icon ghost" title="Supprimer" aria-label="Supprimer ${esc(r.title)}" ${r.inUse ? "disabled" : ""}>${icon("trash")}</button></div>`);
        $("button", row).onclick = async () => {
          if (!confirm(`Supprimer « ${r.title} » de ta bibliothèque (${fmtBytes(r.size)}) ?`)) return;
          await call("remove", { itemId: r.id });
          st.library = st.library.filter((i) => i.id !== r.id); st.cacheBytes = Math.max(0, st.cacheBytes - r.size); updateNavCount();
          toast("Supprimé", "ok", "trash"); drawBig();
        };
        big.appendChild(row);
      }
      const stale = rows.filter((r) => r.stale);
      if (stale.length) {
        const bytes = stale.reduce((a, r) => a + r.size, 0);
        const fb = h(`<button class="btn">${icon("trash")}<span>Libérer ${fmtBytes(bytes)}</span></button>`);
        fb.onclick = async () => {
          if (!confirm(`Supprimer ${stale.length} fond${stale.length > 1 ? "s" : ""} pas utilisé${stale.length > 1 ? "s" : ""} depuis un mois (ni favori, ni affiché) ? ${fmtBytes(bytes)} libérés.`)) return;
          const res = await call("freeSpace");
          const gone = new Set(stale.map((r) => r.id));
          st.library = st.library.filter((i) => !gone.has(i.id)); st.cacheBytes = Math.max(0, st.cacheBytes - ((res && res.bytes) || bytes)); updateNavCount();
          toast(`${(res && res.count) || stale.length} fond(s) supprimé(s), ${fmtBytes((res && res.bytes) || bytes)} libérés`, "ok", "trash");
          drawBig();
        };
        big.appendChild(line("Libérer de l'espace", `${stale.length} fond${stale.length > 1 ? "s" : ""} pas utilisé${stale.length > 1 ? "s" : ""} depuis plus d'un mois. Tes favoris et les fonds affichés sont gardés.`, fb));
      }
    };
    drawBig();

    const cat = card("globe", "Catalogues partagés");
    const list = h(`<div class="url-list"></div>`);
    const drawList = () => {
      list.innerHTML = "";
      (S.catalogUrls || []).forEach((u, i) => {
        const r = h(`<div class="u">${icon("link")}<span>${esc(u)}</span><button class="btn sm icon ghost">${icon("x")}</button></div>`);
        $("button", r).onclick = () => { S.catalogUrls.splice(i, 1); drawList(); saveSettings(); };
        list.appendChild(r);
      });
      if (!(S.catalogUrls || []).length) list.appendChild(h(`<small style="color:var(--ink-3)">Ajoute l'URL d'un fichier JSON (sur GitHub, par exemple) pour partager une collection avec tes amis.</small>`));
    };
    drawList();
    const addRow = h(`<div style="display:flex;gap:8px"><input class="input" style="flex:1" placeholder="https://raw.githubusercontent.com/…/catalogue.json"><button class="btn">${icon("plus")}</button></div>`);
    $("button", addRow).onclick = () => { const v = $("input", addRow).value.trim(); if (!/^https?:\/\//.test(v)) return; (S.catalogUrls ||= []).push(v); $("input", addRow).value = ""; drawList(); saveSettings(); };
    cat.append(list, addRow);

    const upd = card("download", "Mises à jour");
    const updLine = h(`<div class="row-line"><div class="lbl"><b></b><small></small></div></div>`);
    const checkBtn = h(`<button class="btn">${icon("refresh")}<span>Rechercher</span></button>`);
    updLine.appendChild(checkBtn);
    const drawUpd = () => {
      const u = st.update || {};
      $("b", updLine).textContent = "Version installée : " + (st.version || "?");
      $("small", updLine).textContent = u.status === "checking" ? "Recherche en cours…"
        : u.available ? `La version ${u.available.version} est disponible.` : u.error ? u.error : "Tu as la dernière version.";
      checkBtn.disabled = u.status === "checking" || u.status === "downloading" || u.status === "installing";
    };
    drawUpd();
    upd.drawUpd = drawUpd;
    checkBtn.onclick = async () => {
      st.updHidden = "";
      try {
        const r = await call("updCheck");
        if (r) st.update = r;
        drawUpd(); renderUpdate();
        if (r && !r.available && !r.error) toast("Tu as la dernière version de Hikari");
        if (r && r.error) toast(r.error, "err");
      } catch (e) { toast(e.message, "err"); }
    };
    upd.append(updLine,
      line("Rechercher automatiquement", "Au démarrage, à chaque ouverture et toutes les heures, Hikari regarde s'il existe une nouvelle version sur GitHub. Rien n'est installé sans ton accord.", toggle(S.autoUpdate !== false, (v) => { S.autoUpdate = v; saveSettings(); })));

    const about = card("sparkles", "À propos");
    about.append(h(`<div style="display:flex;gap:14px;align-items:center"><img src="../icon.png" width="54" height="54" style="border-radius:16px;box-shadow:0 10px 30px -10px rgba(139,92,246,.9)" alt=""><div><b style="font-size:16px">Hikari ${esc(st.version || "")}</b><br><small style="color:var(--ink-3)">Moteur de fonds d'écran animés. Vidéos, images animées, pages web, shaders GPU et réaction à la musique.</small></div></div>`));

    el.appendChild(wrap);
  };

  // ======================================================================
  // host events
  // ======================================================================
  on("state", (s) => {
    st.monitors = s.monitors; st.paused = s.paused;
    renderNow();
    if (st.page === "screens" && !$(".modal-wrap")) render();
    if (st.page === "library") {
      $$(".card[data-id]").forEach((c) => {
        const live = liveOn(c.dataset.id);
        const b = $(".badges", c);
        $(".badge.live", b)?.remove();
        if (live.length) b.appendChild(h(`<span class="badge live">${esc(live.map((m) => m.name.replace("Écran ", "É")).join(" · "))}</span>`));
      });
    }
  });
  on("library", (lib) => {
    const before = st.library.map((i) => i.id).join();
    st.library = lib;
    updateNavCount();
    if (st.page === "library" && before !== lib.map((i) => i.id).join()) renderLibGrid();
    renderNow();
  });

  // ---------- window hidden (minimized or covered): freeze every animation, resume instantly ----------
  let uiFrozen = false;
  on("uiHidden", (v) => {
    if (v === uiFrozen) return;
    uiFrozen = v;
    document.body.classList.toggle("ui-frozen", v);
    if (graph) graph.freeze(v);
    postFrames({ t: v ? "pause" : "resume" });
    postPreview({ t: v ? "pause" : "resume" });
    for (const vd of document.querySelectorAll("video")) {
      if (v) { vd.dataset.frozePlay = vd.paused ? "" : "1"; vd.pause(); }
      else if (vd.dataset.frozePlay) { vd.dataset.frozePlay = ""; vd.play().catch(() => { }); }
    }
  });

  // ---------- updates ----------
  function renderUpdate() {
    const box = $("#upd"); if (!box) return;
    const u = st.update, a = u && u.available;
    const busy = u && (u.status === "downloading" || u.status === "installing");
    const show = a && (busy || st.updHidden !== a.version);
    let el = $(".upd", box);
    if (!show) { if (el) { el.classList.add("out"); setTimeout(() => el.remove(), 300); } return; }
    if (!el || el.dataset.v !== a.version) {
      box.innerHTML = "";
      el = h(`<div class="upd glass" data-v="${esc(a.version)}" role="status">
        <div class="upd-top"><span class="upd-ic">${icon("download")}</span><div class="upd-t"><b>Hikari ${esc(a.version)} est disponible</b><small></small></div>
          <button class="btn sm icon ghost upd-x" title="Plus tard">${icon("x")}</button></div>
        <div class="upd-notes"></div>
        <div class="meter" hidden><i style="width:0"></i></div>
        <div class="upd-cheer" hidden>${cheerBtn()}</div>
        <div class="upd-act"><button class="btn ghost upd-more">Nouveautés</button><button class="btn primary upd-go">${icon("download")}<span>Mettre à jour</span></button></div>
      </div>`);
      $(".upd-notes", el).textContent = (a.notes || "").replace(/\r/g, "").replace(/^#+\s*/gm, "").trim().slice(0, 1500) || "Pas de notes pour cette version.";
      $(".upd-x", el).onclick = () => { st.updHidden = a.version; renderUpdate(); };
      $(".upd-more", el).onclick = () => el.classList.toggle("open");
      $(".upd-go", el).onclick = async () => {
        try { await call("updInstall"); }
        catch (e) { toast(e.message, "err"); }
      };
      box.appendChild(el);
    }
    const mb = a.size ? ` · ${(a.size / 1048576).toFixed(1)} Mo` : "";
    $(".upd-t small", el).textContent = u.status === "downloading" ? `Téléchargement… ${Math.round((u.progress || 0) * 100)} %`
      : u.status === "installing" ? "Installation, Hikari va redémarrer…"
      : u.status === "error" ? (u.error || "La mise à jour a échoué")
      : `Version actuelle : ${st.version}${mb}`;
    const meter = $(".meter", el);
    meter.hidden = !busy;
    $(".upd-cheer", el).hidden = !busy;
    $("i", meter).style.width = (u.status === "installing" ? 100 : Math.round((u.progress || 0) * 100)) + "%";
    $(".upd-go", el).disabled = busy;
    $(".upd-x", el).style.visibility = busy ? "hidden" : "";
    $(".upd-go span", el).textContent = u.status === "error" ? "Réessayer" : busy ? "En cours…" : "Mettre à jour";
  }
  on("update", (u) => {
    st.update = u;
    renderUpdate();
    const c = $(".set-card")?.parentElement && [...$$(".set-card")].find((x) => x.drawUpd);
    if (c) c.drawUpd();
  });

  // animated window background: node graph (default) or aurora blobs
  const graph = window.HikariGraph ? new HikariGraph($("#graph")) : null;
  function applyUiBg() {
    const mode = st.settings.uiBackground || "graph";
    document.body.classList.toggle("bg-graph", mode === "graph");
    if (!graph) return;
    graph.reduced = !!st.settings.reducedMotion;
    if (mode === "graph") { graph.start(); graph.wake(); } else graph.disable();
  }

  // ======================================================================
  // first-launch tour: a light that moves from one part of the window to the next
  // ======================================================================
  const TOUR = [
    { sel: '.nav-item[data-page="discover"]', page: "discover", t: "Trouve un fond", d: "Choisis Images ou Vidéos, cherche un thème, puis clique « Appliquer » sur une carte. C'est tout." },
    { sel: "#target-picker", t: "Choisis l'écran", d: "Ici, tu décides quel écran reçoit le fond : tous, ou un seul." },
    { sel: '.nav-item[data-page="library"]', t: "Ta bibliothèque", d: "Tous tes fonds sont rangés ici. Glisse tes propres vidéos et images dans la fenêtre pour les ajouter." },
    { sel: '.nav-item[data-page="widgets"]', t: "Ajoute des widgets", d: "Horloge, musique, météo… posés sur ton fond d'écran, là où tu veux." },
    { sel: '.nav-item[data-page="settings"]', t: "Réglages", d: "Hikari se met en pause tout seul quand tu joues. Tu peux aussi le lancer avec Windows et revoir ce guide." },
  ];
  // ---------------- first launch: "Qu'est-ce qui te plaît ?" ----------------
  const THEMES = [
    { v: "anime", label: "Anime", bg: "linear-gradient(135deg,#f472b6,#7c3aed)" },
    { v: "rain", label: "Pluie", bg: "linear-gradient(160deg,#1e3a8a,#0f172a 70%)" },
    { v: "nature", label: "Nature", bg: "linear-gradient(135deg,#15803d,#84cc16)" },
    { v: "cyberpunk", label: "Cyberpunk", bg: "linear-gradient(135deg,#06b6d4,#d946ef)" },
    { v: "space", label: "Espace", bg: "radial-gradient(circle at 30% 30%,#6366f1,#020617 65%)" },
    { v: "night city", label: "Ville la nuit", bg: "linear-gradient(180deg,#1e1b4b,#f59e0b)" },
    { v: "ocean", label: "Océan", bg: "linear-gradient(180deg,#38bdf8,#0c4a6e)" },
    { v: "fantasy", label: "Fantasy", bg: "linear-gradient(135deg,#a855f7,#14b8a6)" },
    { v: "games", label: "Jeux vidéo", bg: "linear-gradient(135deg,#ef4444,#7c2d12)" },
    { v: "minimalist", label: "Minimaliste", bg: "linear-gradient(135deg,#e5e7eb,#9ca3af)" },
    { v: "sakura", label: "Sakura", bg: "linear-gradient(135deg,#fbcfe8,#f472b6)" },
    { v: "mountains", label: "Montagnes", bg: "linear-gradient(180deg,#93c5fd,#334155)" },
    { v: "cars", label: "Voitures", bg: "linear-gradient(135deg,#111827,#dc2626)" },
    { v: "lofi", label: "Lo-fi", bg: "linear-gradient(135deg,#fb923c,#6d28d9)" },
    { v: "sunset", label: "Coucher de soleil", bg: "linear-gradient(180deg,#f97316,#be185d)" },
    { v: "dark", label: "Sombre", bg: "linear-gradient(135deg,#18181b,#3f3f46)" },
  ];
  function pickThemes(after) {
    const chosen = new Set();
    const m = modal(`<h2 style="display:flex;align-items:center;gap:10px">${icon("heart")}Qu'est-ce qui te plaît ?</h2>
      <div class="sub">Choisis au moins 3 ambiances : « Pour toi » partira de là, puis apprendra de ce que tu regardes. Tout reste sur ce PC.</div>
      <div class="themes">${THEMES.map((t) => `<button class="theme" data-v="${esc(t.v)}" aria-pressed="false" style="--bg:${t.bg}"><b class="theme-pic"></b><span>${esc(t.label)}</span><i>${icon("check")}</i></button>`).join("")}</div>
      <div class="actions"><button class="btn ghost" data-skip>Passer</button><button class="btn primary" data-go disabled>${icon("sparkles")}<span>Choisis encore 3</span></button></div>`, true);
    // a real wallpaper from each mood, faded in over the card's colour once it has loaded (kept for next time)
    const showCovers = (covers) => $$(".theme", m).forEach((b) => {
      const url = covers && covers[b.dataset.v], pic = $(".theme-pic", b);
      if (!url || !pic) return;
      const img = new Image();
      img.onload = () => { pic.style.backgroundImage = `url("${url.replace(/"/g, "%22")}")`; pic.classList.add("in"); };
      img.src = url;
    });
    let cached = null;
    try { cached = JSON.parse(localStorage.getItem("hikari.themeCovers") || "null"); } catch { }
    if (cached) showCovers(cached);
    else call("themeCovers", { themes: THEMES.map((t) => t.v) }).then((c) => {
      if (c && Object.keys(c).length) { localStorage.setItem("hikari.themeCovers", JSON.stringify(c)); showCovers(c); }
    }).catch(() => { });
    const go_ = $("[data-go]", m), lbl = $("span", go_);
    const update = () => { const left = 3 - chosen.size; go_.disabled = left > 0; lbl.textContent = left > 0 ? `Choisis encore ${left}` : "C'est parti"; };
    $$(".theme", m).forEach((b) => b.onclick = () => {
      const v = b.dataset.v;
      chosen.has(v) ? chosen.delete(v) : chosen.add(v);
      b.classList.toggle("on", chosen.has(v)); b.setAttribute("aria-pressed", chosen.has(v));
      update();
    });
    const done = () => { localStorage.setItem("hikari.themesDone", "1"); m.close(); after && after(); };
    $("[data-skip]", m).onclick = done;
    m.addEventListener("click", (e) => { if (e.target === m) { localStorage.setItem("hikari.themesDone", "1"); after && after(); } });
    go_.onclick = async () => {
      try { await call("tasteSeed", { themes: [...chosen] }); } catch { }
      st.tasteSignals = chosen.size;
      Object.assign(st.discover, { source: "foryou", query: "" });
      resetDiscover();
      if (st.page === "discover") render(); else go("discover");
      toast("Voilà une première sélection pour toi", "ok", "heart");
      done();
    };
  }

  function startTour() {
    $("#tour")?.remove();
    let i = 0;
    const el = h(`<div id="tour"><div class="tour-ring"></div><div class="tour-bub glass"><small class="tour-n"></small><h3></h3><p></p><div class="tour-acts"><button class="btn ghost" data-t="skip">Passer</button><button class="btn primary" data-t="next"></button></div></div></div>`);
    document.body.appendChild(el);
    const ring = $(".tour-ring", el), bub = $(".tour-bub", el);
    const close = () => { localStorage.setItem("hikari.tourDone", "1"); el.classList.add("out"); setTimeout(() => el.remove(), 300); removeEventListener("keydown", key, true); removeEventListener("resize", place); };
    const key = (e) => { if (e.key === "Escape") { e.preventDefault(); close(); } else if (e.key === "Enter" || e.key === "ArrowRight") { e.preventDefault(); next(); } };
    function place() {
      const s = TOUR[i], t = $(s.sel);
      if (!t) return;
      const r = t.getBoundingClientRect(), pad = 6;
      Object.assign(ring.style, { left: r.left - pad + "px", top: r.top - pad + "px", width: r.width + pad * 2 + "px", height: r.height + pad * 2 + "px" });
      const bw = 320, bh = bub.offsetHeight || 170;
      let x = r.right + 18, y = r.top + r.height / 2 - bh / 2;
      if (x + bw > innerWidth - 12) { x = Math.min(innerWidth - bw - 12, Math.max(12, r.left + r.width / 2 - bw / 2)); y = r.bottom + 16; }
      bub.style.left = x + "px"; bub.style.top = Math.max(12, Math.min(innerHeight - bh - 12, y)) + "px";
    }
    function show() {
      const s = TOUR[i];
      if (s.page && st.page !== s.page) go(s.page);
      $(".tour-n", bub).textContent = `${i + 1} / ${TOUR.length}`;
      $("h3", bub).textContent = s.t; $("p", bub).textContent = s.d;
      $('[data-t="next"]', bub).textContent = i === TOUR.length - 1 ? "C'est parti" : "Suivant";
      bub.classList.remove("in"); void bub.offsetWidth; bub.classList.add("in");
      place();
    }
    function next() { if (++i >= TOUR.length) close(); else show(); }
    bub.onclick = (e) => { const a = e.target.closest("[data-t]")?.dataset.t; if (a === "skip") close(); if (a === "next") next(); };
    addEventListener("keydown", key, true);
    addEventListener("resize", place);
    show();
  }

  // ======================================================================
  // boot
  // ======================================================================
  (async () => {
    try {
      const s = await call("getState");
      Object.assign(st, { presets: s.presets || [], settings: s.settings, monitors: s.monitors, library: s.library, playlists: s.playlists, paused: s.paused, cacheBytes: s.cacheBytes, version: s.version, update: s.update || null, tasteSignals: s.tasteSignals || 0, lockScreenError: s.lockScreenError || null, smoothJobs: s.smoothJobs || [] });
      renderJobs();
      // the language chosen in the settings also applies to the wallpaper pages (they share this storage)
      if (window.HikariI18n && s.settings && s.settings.language && s.settings.language !== HikariI18n.pref) { HikariI18n.set(s.settings.language); location.reload(); return; }
      const ju = s.update && s.update.justUpdated;
      if (ju === "ok") { setTimeout(() => toast(`Hikari est à jour : version ${s.version}`, "ok", "sparkles"), 900); call("updSeen"); }
      else if (ju === "failed") { setTimeout(() => toast("La mise à jour n'a pas pu être installée. Tes fichiers n'ont pas changé.", "err"), 900); call("updSeen"); }
    } catch (e) { console.error(e); }
    // each step on its own: whatever fails, the window still shows its menu and the update notice
    const step = (name, fn) => { try { fn(); } catch (e) { reportError("start " + name, e); } };
    step("update", renderUpdate);
    step("motion", () => document.body.classList.toggle("reduced", !!st.settings.reducedMotion));
    step("background", applyUiBg);
    step("nav", renderNav);
    step("target", renderTargetPicker);
    step("now", renderNow);
    step("page", () => go(st.library.some((i) => i.source !== "builtin") ? "library" : "discover"));
    requestAnimationFrame(() => document.body.classList.remove("booting"));
    setTimeout(markNav, 50);
    // first launch: pick a few themes so "Pour toi" is right from its first page, then the short tour
    const tour = () => { if (!localStorage.getItem("hikari.tourDone")) setTimeout(startTour, 500); };
    if (personalize() && !st.tasteSignals && !localStorage.getItem("hikari.themesDone")) setTimeout(() => pickThemes(tour), 700);
    else if (!localStorage.getItem("hikari.tourDone")) setTimeout(startTour, 1100);
  })();
})();
