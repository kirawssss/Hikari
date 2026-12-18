// Hikari — wallpaper renderer. One instance per monitor (and one inside the library preview).
(function () {
  const params = new URLSearchParams(location.search);
  const PREVIEW = params.has("preview");
  const STUDIO = params.has("studio");
  const host = window.chrome && window.chrome.webview && !PREVIEW && !STUDIO ? window.chrome.webview : null;
  if (PREVIEW) document.body.classList.add("preview");
  if (STUDIO) document.body.classList.add("studio");
  // On the desktop the page gets no real mouse input (it sits behind the icons): clicks come from Hikari's mouse hook
  // and are matched with elementFromPoint, which only sees elements that take pointer events.
  if (!PREVIEW && !STUDIO) document.body.classList.add("desk");
  // general volume of every wallpaper (Réglages, or "Couper le son" near the clock), sent by Hikari
  let master = 1, blendOn = true;
  const speedOf = () => Math.max(0.1, Math.min(10, +S.speed || 1));

  const DEFAULTS = {
    fit: "auto", posX: 50, posY: 50, speed: 1, volume: 0, motionBlur: 0.35,
    brightness: 1, saturation: 1, contrast: 1, hue: 0, blur: 0, vignette: 0.25,
    effect: "none", effectDensity: 0.5, effectSpeed: 1, effectColor: "",
    parallax: 0, kenburns: false, audioReact: 0,
    visualizer: "none", vizColor: "#c084fc", vizPosition: 85, vizScale: 1,
    intensity: 1,
  };

  const screenEl = document.getElementById("screen");
  const wlayer = document.getElementById("wlayer");
  const stage = document.getElementById("stage");
  const fxCanvas = document.getElementById("fx");
  const vizCanvas = document.getElementById("viz");
  const vignette = document.getElementById("vignette");
  const errEl = document.getElementById("err");
  const effects = new HikariEffects(fxCanvas);
  const viz = new HikariVisualizer(vizCanvas);

  let S = Object.assign({}, DEFAULTS);
  let item = null;
  let layer = null;          // { el, media, type, shader?, video?, iframe?, dispose() }
  let fps = 60, renderScale = 0.75;
  let paused = false;
  let raf = 0, lastFrame = 0, lastTick = 0, clock = 0;
  const mouse = { x: 0.5, y: 0.5, tx: 0.5, ty: 0.5 };
  const audio = { b: new Array(48).fill(0), bass: 0, mid: 0, high: 0, sb: 0 };
  let audioStamp = 0;

  const send = (msg) => {
    if (host) host.postMessage(msg);
    else if ((PREVIEW || STUDIO) && window.parent !== window) window.parent.postMessage({ hikariRenderer: msg }, "*");
  };

  // ---------- host calls (answered by {t:"reply"}) ----------
  let rid = 0;
  const pending = new Map();
  function call(cmd, args, timeout) {
    return new Promise((res, rej) => {
      const id = ++rid;
      pending.set(id, { res, rej });
      send({ t: "host", rid: id, cmd, args: args || {} });
      setTimeout(() => { if (pending.has(id)) { pending.delete(id); rej(new Error("pas de réponse")); } }, timeout || 60000);
    });
  }

  // ---------- widgets ----------
  let persistTimer = 0;
  const engine = new HikariWidgets.Engine(wlayer, {
    action: (a) => call("wAction", { action: a }).catch(() => { }),
    persist: () => { clearTimeout(persistTimer); persistTimer = setTimeout(() => saveWidgets(engine.list), 600); },
    onChange: () => { scheduleHits(); if (window.HikariEditor) HikariEditor.changed(); },
    noEnter: false,
  });
  function saveWidgets(list) {
    if (!item || !item.id) return;
    call("wSave", { itemId: item.id, widgets: JSON.parse(JSON.stringify(list)) }).catch((e) => console.warn(e));
  }
  let hitTimer = 0, lastHits = "";
  function scheduleHits() { if (!hitTimer) hitTimer = setTimeout(sendHits, 120); }
  function sendHits() {
    hitTimer = 0;
    if (!host) return;
    const dpr = window.devicePixelRatio || 1;
    const ox = wlayer.offsetLeft, oy = wlayer.offsetTop;
    const rects = editing() ? [] : engine.hitRects().map((r) => [r[0] + ox, r[1] + oy, r[2], r[3]].map((v) => Math.round(v * dpr)));
    const k = JSON.stringify(rects);
    if (k === lastHits) return;
    lastHits = k;
    send({ t: "hits", rects });
  }
  setInterval(() => { if (!paused) sendHits(); }, 2000);
  const editing = () => !!(window.HikariEditor && HikariEditor.active());
  let fitRect = null;
  function fit(r) {
    fitRect = r;
    Object.assign(screenEl.style, r ? { left: r.left + "px", top: r.top + "px", width: r.width + "px", height: r.height + "px" } : { left: "0", top: "0", width: "100%", height: "100%" });
    size();
  }
  const R = {
    get screen() { return screenEl; },
    get area() { return wlayer; },
    get eng() { return engine; },
    fit, call, snapshot,
    save: (list) => saveWidgets(list),
    done: () => { if (host) send({ t: "editDone" }); else send({ t: "editDone" }); },
    announce: () => { announceNeeds(); scheduleHits(); kick(); },
  };

  /** The wallpaper exactly as it shows under the widget area, at most maxDim pixels wide or high (cutout assistance).
   *  Null when it cannot be read (web wallpapers). */
  function snapshot(maxDim) {
    const L = layer;
    if (!L || L.iframe) return null;
    const src = L.img || L.video || L.media.querySelector("canvas");
    if (!src) return null;
    const a = wlayer.getBoundingClientRect(), er = src.getBoundingClientRect();
    const nw = src.naturalWidth || src.videoWidth || src.width, nh = src.naturalHeight || src.videoHeight || src.height;
    if (!nw || !nh || !a.width || !a.height) return null;
    const k = Math.min(1, maxDim / Math.max(a.width, a.height));
    const c = document.createElement("canvas");
    c.width = Math.round(a.width * k); c.height = Math.round(a.height * k);
    const cs = getComputedStyle(src), fitM = src.tagName === "CANVAS" ? "fill" : cs.objectFit;
    let dw = er.width, dh = er.height;
    if (fitM === "cover" || fitM === "contain") { const s = (fitM === "cover" ? Math.max : Math.min)(er.width / nw, er.height / nh); dw = nw * s; dh = nh * s; }
    const pos = (cs.objectPosition || "50% 50%").split(" ").map((v) => (v.endsWith("%") ? parseFloat(v) / 100 : 0.5));
    const dx = er.left + (er.width - dw) * pos[0], dy = er.top + (er.height - dh) * (pos[1] ?? 0.5);
    try {
      c.getContext("2d", { willReadFrequently: true }).drawImage(src, (dx - a.left) * k, (dy - a.top) * k, dw * k, dh * k);
    } catch { return null; }
    return c;
  }

  // ---------- free area ----------
  // The host says how much of the screen the taskbar takes; widgets live in the rest. Nothing when it auto-hides.
  function setArea(a) {
    const pc = (v) => (Math.max(0, Math.min(0.4, +v || 0)) * 100).toFixed(3) + "%";
    Object.assign(wlayer.style, { left: pc(a.left), top: pc(a.top), right: pc(a.right), bottom: pc(a.bottom) });
    if (window.HikariEditor && HikariEditor.active()) HikariEditor.changed();
    kick(); scheduleHits();
  }

  // ---------- sizing ----------
  function size() {
    const w = screenEl.clientWidth || window.innerWidth, h = screenEl.clientHeight || window.innerHeight, dpr = window.devicePixelRatio || 1;
    engine.setUnit(Math.min(w, h) / 1080);
    effects.resize(Math.round(w * dpr), Math.round(h * dpr));
    viz.resize(Math.round(w * dpr), Math.round(h * dpr));
    if (layer && layer.shader) layer.shader.resize(w * dpr * renderScale, h * dpr * renderScale);
  }
  window.addEventListener("resize", () => { size(); if (layer && (layer.video || layer.img)) applySettings(); kick(); scheduleHits(); });

  // ---------- layers ----------
  function makeLayer(it) {
    const el = document.createElement("div");
    el.className = "layer";
    const media = document.createElement("div");
    media.className = "media";
    el.appendChild(media);
    const L = { el, media, type: it.type, ready: null, dispose() { } };

    if (it.type === "video") {
      const v = document.createElement("video");
      // the smooth slow-motion file, when there is one made for this speed: it is already slowed and plays at ×1
      L.smoothOn = wantSmooth();
      v.src = L.smoothOn ? it.smoothUrl : it.url; v.loop = true; v.muted = true; v.playsInline = true; v.autoplay = true;
      v.preload = "auto"; v.disablePictureInPicture = true;
      media.appendChild(v);
      L.video = v;
      L.ready = new Promise((res) => {
        v.addEventListener("playing", res, { once: true });
        v.addEventListener("error", () => { showError("Vidéo illisible (codec non pris en charge ?)"); res(); }, { once: true });
        setTimeout(res, 4000);
      });
      v.play().catch(() => { });
      v.addEventListener("loadedmetadata", () => { if (layer === L) applySettings(); });
      L.dispose = () => { if (L.blend) L.blend.stop = true; if (L.glide) L.glide.stop = true; v.pause(); v.removeAttribute("src"); v.load(); };
    } else if (it.type === "image") {
      const img = document.createElement("img");
      img.decoding = "async";
      img.src = it.url;
      media.appendChild(img);
      L.img = img;
      L.ready = img.decode().then(() => { if (layer === L) applySettings(); }).catch(() => showError("Image illisible"));
    } else if (it.type === "html") {
      const f = document.createElement("iframe");
      f.src = it.url;
      f.setAttribute("sandbox", "allow-scripts allow-same-origin");
      f.setAttribute("allow", "autoplay");
      media.appendChild(f);
      L.iframe = f;
      L.ready = new Promise((res) => { f.addEventListener("load", res, { once: true }); setTimeout(res, 3000); });
      L.dispose = () => { f.src = "about:blank"; };
    } else if (it.type === "shader") {
      const c = document.createElement("canvas");
      media.appendChild(c);
      try {
        L.shader = new ShaderCanvas(c);
        L.shader.setShader(it.shaderId);
        L.shaderDef = HIKARI_SHADERS[it.shaderId];
      } catch (e) { showError(String(e.message || e)); }
      L.ready = Promise.resolve();
      L.dispose = () => L.shader && L.shader.destroy();
    }
    return L;
  }

  async function load(it, settings) {
    errEl.textContent = "";
    item = it;
    S = Object.assign({}, DEFAULTS, settings || {});
    const next = makeLayer(it);
    stage.appendChild(next.el);
    const prev = layer;
    layer = next;
    size();
    applySettings();
    kick();
    await next.ready;
    requestAnimationFrame(() => next.el.classList.add("in"));
    if (prev) setTimeout(() => { prev.dispose(); prev.el.remove(); }, 950);
    if (paused) pauseMedia();
  }

  function showError(msg) { errEl.textContent = msg; }

  // ---------- settings ----------
  function applySettings() {
    if (!layer) return;
    const m = layer.media;
    const filters = [];
    if (S.brightness !== 1) filters.push(`brightness(${S.brightness})`);
    if (S.saturation !== 1) filters.push(`saturate(${S.saturation})`);
    if (S.contrast !== 1) filters.push(`contrast(${S.contrast})`);
    if (S.hue && layer.type !== "shader") filters.push(`hue-rotate(${S.hue}deg)`);
    if (S.blur > 0) filters.push(`blur(${S.blur}px)`);
    m.style.filter = filters.join(" ");
    const fitEl = layer.video || layer.img;
    if (fitEl) {
      const fit = fitMode();
      fitEl.style.objectFit = fit === "contain" || fit === "blur" ? "contain" : fit === "fill" ? "fill" : "cover";
      fitEl.style.objectPosition = `${S.posX}% ${S.posY}%`;
      setBackdrop(fit === "blur", filters.join(" "));
    }
    if (layer.video) {
      const v = layer.video, smooth = wantSmooth();
      if (smooth !== !!layer.smoothOn) {
        // speed changed to / away from the one the smooth file was made for: same moment, other file
        const t = v.currentTime, k = item.smoothSpeed || 1;
        layer.smoothOn = smooth;
        v.src = smooth ? item.smoothUrl : item.url;
        v.addEventListener("loadedmetadata", () => { try { v.currentTime = smooth ? t / k : t * k; } catch { } v.playbackRate = smooth ? 1 : speedOf(); }, { once: true });
        if (!paused) v.play().catch(() => { });
      }
      // slowed: fade between pictures (unless the smooth file already has them all), plus motion blur if wanted
      const mb = Math.max(0, Math.min(1, +S.motionBlur || 0)), slowed = speedOf() < 0.95;
      setBlend(slowed && ((blendOn && !smooth) || mb > 0));
      setGlide(!layer.blend && (S.parallax > 0 || !!S.kenburns));
      if (layer.glide) { layer.glide.style.objectFit = v.style.objectFit; layer.glide.style.objectPosition = v.style.objectPosition; }
      if (layer.blend) { layer.blend.interp = blendOn; layer.blend.mb = mb; }
      if (layer.blend) { layer.blend.out.style.objectFit = v.style.objectFit; layer.blend.out.style.objectPosition = v.style.objectPosition; }
      layer.video.playbackRate = smooth ? 1 : speedOf();
      const vol = Math.max(0, Math.min(1, (S.volume || 0) * master));
      layer.video.muted = vol === 0 || PREVIEW;
      layer.video.volume = vol;
    }
    vignette.style.setProperty("--v", String(S.vignette ?? 0.25));
    effects.configure(S);
    viz.configure(S);
    if (!viz.active) viz.g.clearRect(0, 0, vizCanvas.width, vizCanvas.height);
    m.style.transform = "";
    announceNeeds();
    kick();
  }

  function wantSmooth() {
    return !!(item && item.smoothUrl && item.smoothSpeed && Math.abs(speedOf() - item.smoothSpeed) < 0.006);
  }

  // A slowed video has fewer pictures a second (×0.1 turns 30 into 3): instead of jumping from one to the next, it
  // fades between the last two, so it stays smooth. The copies are no bigger than the screen needs.
  function setBlend(on) {
    const L = layer;
    if (!L || !L.video) return;
    if (!on || !L.video.requestVideoFrameCallback) {
      if (L.blend) { L.blend.stop = true; L.blend.out.remove(); L.blend = null; }
      return;
    }
    if (L.blend) return;
    const v = L.video, out = document.createElement("canvas");
    out.className = "blend";
    out.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block;opacity:0";
    const a = document.createElement("canvas"), b = document.createElement("canvas");
    const m = document.createElement("canvas");
    const B = { out, g: out.getContext("2d"), a, b, ga: a.getContext("2d"), gb: b.getContext("2d"), m, gm: m.getContext("2d"), have: 0, at: 0, gap: 0, stop: false, interp: true, mb: 0, fresh: true };
    const grab = () => {
      if (B.stop) return;
      if (v.videoWidth && v.videoHeight) {
        const d = window.devicePixelRatio || 1;
        const sw = (screenEl.clientWidth || innerWidth) * d, sh = (screenEl.clientHeight || innerHeight) * d;
        const k = Math.min(1, Math.max(sw / v.videoWidth, sh / v.videoHeight));
        const w = Math.max(2, Math.round(v.videoWidth * k)), h = Math.max(2, Math.round(v.videoHeight * k));
        if (out.width !== w || out.height !== h) { for (const c of [out, B.a, B.b, B.m]) { c.width = w; c.height = h; } B.have = 0; B.gap = 0; B.at = 0; B.fresh = true; }
        // the newest picture becomes the previous one, the new one is copied in
        [B.a, B.b] = [B.b, B.a]; [B.ga, B.gb] = [B.gb, B.ga];
        try { B.gb.drawImage(v, 0, 0, w, h); } catch { }
        const t = performance.now();
        if (B.at) { const g = t - B.at; B.gap = B.gap ? B.gap * 0.7 + g * 0.3 : g; }
        B.at = t; B.have = Math.min(2, B.have + 1);
        if (B.have === 2) out.style.opacity = "1";
      }
      v.requestVideoFrameCallback(grab);
    };
    v.requestVideoFrameCallback(grab);
    L.blend = B;
    L.media.appendChild(out);
    kick();
  }

  // A moving video (follows the mouse, slow zoom) is drawn by the browser snapped to whole pixels: it stands still,
  // then jumps a pixel, where a photo glides by fractions of a pixel. Each new video picture is copied into a canvas
  // instead, and the canvas moves exactly like a photo does.
  function setGlide(on) {
    const L = layer;
    if (!L || !L.video) return;
    if (!on || !L.video.requestVideoFrameCallback) {
      if (L.glide) { L.glide.stop = true; L.glide.remove(); L.glide = null; }
      return;
    }
    if (L.glide) return;
    const v = L.video, c = document.createElement("canvas");
    c.className = "glide";
    c.style.cssText = "position:absolute;inset:0;width:100%;height:100%;display:block;opacity:0";
    const g = c.getContext("2d", { alpha: false });
    const draw = () => {
      if (c.stop) return;
      if (v.videoWidth && v.videoHeight) {
        const d = window.devicePixelRatio || 1;
        // a little larger than the screen: the zoom and the mouse depth enlarge it by up to ~15 %
        const sw = (screenEl.clientWidth || innerWidth) * d * 1.2, sh = (screenEl.clientHeight || innerHeight) * d * 1.2;
        const k = Math.min(1, Math.max(sw / v.videoWidth, sh / v.videoHeight));
        const w = Math.max(2, Math.round(v.videoWidth * k)), h = Math.max(2, Math.round(v.videoHeight * k));
        if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
        g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high";
        try { g.drawImage(v, 0, 0, w, h); c.style.opacity = "1"; } catch { }
      }
      v.requestVideoFrameCallback(draw);
    };
    v.requestVideoFrameCallback(draw);
    L.glide = c;
    L.media.appendChild(c);
  }

  // Motion blur: each new screen picture is laid over the last one instead of replacing it, so what moves leaves a
  // short soft trail and the steps between pictures melt together.
  function drawBlend(B) {
    if (B.have < 2 || !B.gap) return;
    const t = B.interp ? Math.min(1, (performance.now() - B.at) / B.gap) : 1;
    const g = B.mb > 0 ? B.gm : B.g;
    g.globalAlpha = 1; g.drawImage(t < 1 ? B.a : B.b, 0, 0);
    if (t < 1) { g.globalAlpha = t; g.drawImage(B.b, 0, 0); }
    if (B.mb > 0) {
      B.g.globalAlpha = B.fresh ? 1 : 1 - B.mb * 0.75;
      B.g.drawImage(B.m, 0, 0);
      B.fresh = false;
    }
  }

  // "auto": a picture shaped like the screen fills it; one of the other shape (a landscape video on a portrait
  // monitor, or the reverse) is shown whole over a blurred, enlarged copy of itself instead of being cut down.
  function fitMode() {
    if (S.fit !== "auto") return S.fit;
    const el = layer.video || layer.img;
    const mw = layer.video ? el.videoWidth : el.naturalWidth, mh = layer.video ? el.videoHeight : el.naturalHeight;
    const sw = screenEl.clientWidth || innerWidth, sh = screenEl.clientHeight || innerHeight;
    if (!mw || !mh || !sw || !sh) return "cover";
    const r = (mw / mh) / (sw / sh);
    return r > 1.4 || r < 1 / 1.4 ? "blur" : "cover";
  }

  function setBackdrop(on, filter) {
    const L = layer;
    if (!on) { if (L.back) { L.back.stopped = true; L.back.el.remove(); L.back = null; } return; }
    if (!L.back) {
      let el;
      if (L.img) { el = document.createElement("img"); el.src = L.img.src; }
      else {
        // a tiny copy of the video, refreshed a few times a second: the blur hides the low resolution
        el = document.createElement("canvas"); el.width = 96; el.height = 96;
        const g = el.getContext("2d"), v = L.video, back = { el, stopped: false };
        let last = 0;
        const draw = (now) => {
          if (back.stopped) return;
          if (now - last > 66 && v.videoWidth) {
            last = now;
            const hh = Math.max(16, Math.round(96 * v.videoHeight / v.videoWidth));
            if (el.height !== hh) el.height = hh;
            try { g.drawImage(v, 0, 0, el.width, el.height); } catch { } }
          v.requestVideoFrameCallback ? v.requestVideoFrameCallback(draw) : setTimeout(() => draw(performance.now()), 100);
        };
        L.back = back;
        draw(0);
      }
      el.className = "backdrop";
      if (!L.back) L.back = { el, stopped: false };
      L.el.insertBefore(el, L.media);
    }
    L.back.el.style.filter = (filter ? filter + " " : "") + "blur(36px) brightness(.62) saturate(1.15)";
  }

  function announceNeeds() {
    const t = layer ? layer.type : "";
    const needsAudio = (S.audioReact > 0) || S.visualizer !== "none" || t === "html";
    const needsMouse = S.parallax > 0 || t === "html" || (t === "shader" && !!(layer && layer.shaderDef && layer.shaderDef.mouse)) || S.effect === "fireflies";
    send({ t: "needs", audio: needsAudio || engine.needsAudio(), mouse: needsMouse || engine.needsMouse(), feeds: engine.feeds() });
  }

  // ---------- animation loop (only runs when something actually animates) ----------
  function wantsLoop() {
    if (paused) return false;
    if (engine.wantsFrame()) return true;
    if (!layer) return false;
    return layer.type === "shader" || !!layer.blend || S.parallax > 0 || S.kenburns || effects.active || viz.active || S.audioReact > 0;
  }

  // ---------- motion measurement (diagnostics): while the mouse moves, every 3 s, tell the host
  // how often the wallpaper was really drawn, how big each step was, and how the video kept up ----------
  const perf = { msgs: 0, moved: 0, frames: 0, maxGap: 0, last: 0, maxStep: 0, sumStep: 0, ptx: 0, pty: 0, vf: 0, t0: 0, drop0: 0, tot0: 0 };
  const PERF = params.has("perf");   // only when asked for: it writes to the log every 3 s while the mouse moves
  function perfFrame(now, tx, ty) {
    if (!PERF || now - perf.moved > 500) { perf.t0 = 0; return; }   // only while the mouse is moving
    const v = layer && layer.video;
    if (!perf.t0) {
      Object.assign(perf, { t0: now, last: now, frames: 0, maxGap: 0, maxStep: 0, sumStep: 0, msgs: 0, vf: 0, ptx: tx, pty: ty });
      const q = v && v.getVideoPlaybackQuality ? v.getVideoPlaybackQuality() : null;
      perf.drop0 = q ? q.droppedVideoFrames : 0; perf.tot0 = q ? q.totalVideoFrames : 0;
      if (v && v.requestVideoFrameCallback && !v._perfCb) { v._perfCb = true; const cb = () => { perf.vf++; v.requestVideoFrameCallback(cb); }; v.requestVideoFrameCallback(cb); }
      return;
    }
    perf.frames++;
    perf.maxGap = Math.max(perf.maxGap, now - perf.last); perf.last = now;
    const step = Math.hypot(tx - perf.ptx, ty - perf.pty); perf.ptx = tx; perf.pty = ty;
    perf.maxStep = Math.max(perf.maxStep, step); perf.sumStep += step;
    const span = now - perf.t0;
    if (span < 3000) return;
    const q = v && v.getVideoPlaybackQuality ? v.getVideoPlaybackQuality() : null;
    const s = `${layer.type} ${Math.round(perf.frames * 1000 / span)} img/s (limite ${fps || "aucune"}), pire attente ${perf.maxGap.toFixed(0)} ms, ` +
      `pas moyen ${(perf.sumStep / Math.max(1, perf.frames)).toFixed(2)} px, plus grand pas ${perf.maxStep.toFixed(2)} px, souris ${Math.round(perf.msgs * 1000 / span)} msg/s` +
      (v ? `, video ${v.videoWidth}x${v.videoHeight} ${Math.round(perf.vf * 1000 / span)} img/s, perdues ${q ? q.droppedVideoFrames - perf.drop0 : "?"}/${q ? q.totalVideoFrames - perf.tot0 : "?"}` : "") +
      `, ecran ${screen.width}x${screen.height}@${devicePixelRatio}`;
    send({ t: "perf", s });
    perf.t0 = 0;
  }

  function kick() {
    if (!raf && wantsLoop()) { lastFrame = 0; lastTick = performance.now(); raf = requestAnimationFrame(loop); }
  }

  function loop(now) {
    raf = 0;
    if (!wantsLoop()) return;
    raf = requestAnimationFrame(loop);
    const minDelta = fps > 0 ? 1000 / fps - 1.5 : 0;
    if (lastFrame && now - lastFrame < minDelta) return;
    lastFrame = now;
    const dt = Math.min(0.1, (now - lastTick) / 1000);
    lastTick = now;
    engine.mouse.x = mouse.x; engine.mouse.y = mouse.y;
    if (!layer) { engine.bg = null; engine.frame(dt); return; }
    // the wallpaper's speed (0.1× to 10×) drives everything that moves in it: shader time, slow zoom, effects
    const sp = layer.type === "html" ? 1 : speedOf();
    clock += dt * sp;

    // ease mouse & audio
    mouse.x += (mouse.tx - mouse.x) * Math.min(1, dt * 4);
    mouse.y += (mouse.ty - mouse.y) * Math.min(1, dt * 4);
    if (performance.now() - audioStamp > 400) { audio.bass *= 0.9; audio.mid *= 0.9; audio.high *= 0.9; for (let i = 0; i < 48; i++) audio.b[i] *= 0.9; }
    audio.sb += (audio.bass - audio.sb) * Math.min(1, dt * 12);
    const ar = S.audioReact || 0;
    const a = { bass: audio.sb * ar, mid: audio.mid * ar, high: audio.high * ar };

    // media transform: parallax + ken burns + bass pulse
    if (layer.type !== "html") {
      let scale = 1, tx = 0, ty = 0;
      const rest = 1 + (S.parallax > 0 ? S.parallax * 0.08 : 0) + (S.kenburns ? 0.06 : 0);
      if (editing()) {
        // while editing the camera holds still at its resting framing: what you place or cut stays where you put it
        scale = rest;
      } else {
      if (S.parallax > 0) {
        scale += S.parallax * 0.08;
        tx = -(mouse.x - 0.5) * S.parallax * 60;
        ty = -(mouse.y - 0.5) * S.parallax * 40;
      }
      if (S.kenburns) {
        scale += 0.06 + 0.04 * Math.sin(clock * 0.05);
        tx += Math.sin(clock * 0.031) * 22;
        ty += Math.cos(clock * 0.027) * 14;
      }
      scale += a.bass * 0.035;
      }
      if (scale !== 1 || tx || ty || layer.mediaTf) {
        const tf = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) scale(${scale.toFixed(4)})`;
        if (tf !== layer.mediaTf) { layer.media.style.transform = tf; layer.mediaTf = tf; }
      }
      perfFrame(now, tx, ty);
      // Widgets pinned to the wallpaper follow the same motion, relative to the resting framing
      // (mouse centred, no beat) so the editor layout stays the reference.
      engine.bg = editing() ? null : { s: scale / rest, tx, ty };
    } else engine.bg = null;
    engine.frame(dt);
    // clickable areas move with the wallpaper: keep the desktop hit-test current
    if (engine.bg && now - (loop.hitAt || 0) > 300) { loop.hitAt = now; scheduleHits(); }

    if (layer.blend) drawBlend(layer.blend);
    if (layer.shader) {
      layer.shader.render(clock, mouse, a, (S.hue || 0) * Math.PI / 180, S.intensity ?? 1);
    }
    effects.frame(dt * (layer && layer.type !== "html" ? speedOf() : 1), mouse, { bass: audio.sb, mid: audio.mid, high: audio.high }, S.parallax || 0);
    viz.frame(audio.b);
  }

  // ---------- pause ----------
  function pauseMedia() {
    if (!layer) return;
    if (layer.video) layer.video.pause();
    if (layer.iframe) try { layer.iframe.contentWindow.postMessage({ hikari: "pause" }, "*"); } catch { }
  }

  function setPaused(p) {
    paused = p;
    engine.pause(p && !editing());
    if (p) { pauseMedia(); if (raf) cancelAnimationFrame(raf); raf = 0; }
    else {
      if (layer && layer.video) layer.video.play().catch(() => { });
      if (layer && layer.iframe) try { layer.iframe.contentWindow.postMessage({ hikari: "resume" }, "*"); } catch { }
      kick();
    }
  }

  // ---------- messages ----------
  function onMessage(m) {
    if (!m || typeof m !== "object") return;
    switch (m.t) {
      case "load":
        if (m.fps !== undefined) fps = m.fps;
        if (m.renderScale) renderScale = m.renderScale;
        if (m.master !== undefined) master = Math.max(0, Math.min(1, +m.master));
        if (m.blend !== undefined) blendOn = m.blend !== false;
        load(m.item, m.settings);
        engine.setLayout(Array.isArray(m.widgets) ? m.widgets : []);
        announceNeeds();
        break;
      case "widgets":
        if (item && m.itemId && m.itemId !== item.id) break;
        if (editing()) HikariEditor.external(m.widgets || []);
        else { engine.setLayout(m.widgets || [], { noEnter: true }); announceNeeds(); kick(); }
        break;
      case "data": engine.data(m.name, m.data); break;
      case "reply": {
        const p = pending.get(m.rid);
        if (p) { pending.delete(m.rid); m.ok ? p.res(m.data) : p.rej(new Error(m.error || "erreur")); }
        break;
      }
      case "presets": if (window.HikariEditor) HikariEditor.presets(m.presets); break;
      case "edit":
        if (m.on) {
          if (m.widgets && (!item || !m.itemId || m.itemId === item.id)) engine.setLayout(m.widgets, { noEnter: true });
          if (m.itemId && (!item || item.id !== m.itemId)) item = Object.assign({}, item || {}, { id: m.itemId });
          engine.pause(false);
          HikariEditor.start(R, m);
          lastHits = ""; send({ t: "hits", rects: [] });
        } else { HikariEditor.stop(); scheduleHits(); if (paused) engine.pause(true); }
        kick();
        break;
      case "press": case "click": case "wheel": case "hover": deskPointer(m); break;
      case "settings":
        S = Object.assign({}, DEFAULTS, m.settings || {});
        applySettings();
        break;
      case "master":
        master = Math.max(0, Math.min(1, +m.volume));
        if (m.blend !== undefined && blendOn !== (m.blend !== false)) { blendOn = m.blend !== false; applySettings(); }
        if (layer && layer.video) { const vol = Math.max(0, Math.min(1, (S.volume || 0) * master)); layer.video.muted = vol === 0 || PREVIEW; layer.video.volume = vol; }
        break;
      case "fps":
        fps = m.fps; if (m.renderScale) { renderScale = m.renderScale; size(); }
        break;
      case "area": setArea(m); break;
      case "pause": setPaused(true); break;
      case "resume": setPaused(false); break;
      case "audio":
        audioStamp = performance.now();
        audio.b = m.b; audio.bass = m.bass; audio.mid = m.mid; audio.high = m.high;
        engine.setAudio(m);
        if (layer && layer.iframe) try { layer.iframe.contentWindow.postMessage({ hikari: "audio", bands: m.b, bass: m.bass, mid: m.mid, high: m.high }, "*"); } catch { }
        if (!raf) kick();
        break;
      case "mouse":
        mouse.tx = m.x; mouse.ty = m.y;
        perf.msgs++; perf.moved = performance.now();
        if (layer && layer.iframe) try { layer.iframe.contentWindow.postMessage({ hikari: "mouse", x: m.x, y: m.y }, "*"); } catch { }
        break;
    }
  }

  if (host) host.addEventListener("message", (e) => onMessage(e.data));
  // Commands only come from Hikari: the native host on the desktop, or the library page that embeds this preview.
  // A web wallpaper or an HTML widget runs in a child frame here and must never be able to drive the renderer.
  window.addEventListener("message", (e) => {
    if (host || window.parent === window || e.source !== window.parent) return;
    if (e.data && e.data.hikariHost) onMessage(e.data.hikariHost);
  });
  if (PREVIEW || STUDIO) {
    window.addEventListener("mousemove", (e) => { const r = screenEl.getBoundingClientRect(); mouse.tx = (e.clientX - r.left) / r.width; mouse.ty = (e.clientY - r.top) / r.height; });
  }

  // clicks forwarded from the desktop (physical pixels relative to this window)
  let hoverEl = null;
  function deskPointer(m) {
    if (editing()) return;
    const dpr = window.devicePixelRatio || 1;
    const x = m.x / dpr, y = m.y / dpr;
    const el = m.x < 0 ? null : document.elementFromPoint(x, y);
    if (m.t === "hover") {
      const h = el && el.closest ? el.closest("[data-act], button") : null;
      if (h !== hoverEl) { hoverEl && hoverEl.classList.remove("hov"); hoverEl = h; h && h.classList.add("hov"); }
      return;
    }
    if (!el) return;
    if (m.t === "press") { const b = el.closest && el.closest("[data-act]"); if (b) { b.classList.remove("pressed"); void b.offsetWidth; } }
    else if (m.t === "click") engine.act(el, { x, y });
    else if (m.t === "wheel") engine.wheel(el, m.d);
  }
  // real clicks (library preview, studio test mode, desktop edit test mode)
  document.addEventListener("click", (e) => {
    if (editing() && !HikariEditor.testing()) return;
    if (!e.target.closest || !e.target.closest("#wlayer")) return;
    engine.act(e.target, { x: e.clientX, y: e.clientY });
  });
  document.addEventListener("wheel", (e) => {
    if (editing() && !HikariEditor.testing()) return;
    if (e.target.closest && e.target.closest("#wlayer")) engine.wheel(e.target, -e.deltaY);
  }, { passive: true });
  document.addEventListener("visibilitychange", () => { if (!document.hidden && !paused) kick(); });

  size();
  send({ t: "ready" });
})();
