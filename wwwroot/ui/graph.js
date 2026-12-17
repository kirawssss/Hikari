// Hikari — "graph" background for the library window: a living network of linked nodes
// (in the spirit of a notes-app graph view) whose links reach for the mouse.
(function () {
  "use strict";
  const TAU = Math.PI * 2;
  const COL = {
    node: [205, 196, 235], link: [180, 168, 230], hot: [167, 139, 250], hot2: [240, 171, 252], cursor: [216, 200, 255],
  };
  const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a.toFixed(3)})`;

  class Graph {
    constructor(canvas) {
      this.c = canvas; this.g = canvas.getContext("2d");
      this.nodes = []; this.edges = []; this.pulses = [];
      this.m = { x: -1e4, y: -1e4, tx: -1e4, ty: -1e4, in: false, down: 0 };
      this.on = false; this.raf = 0; this.t = 0; this.last = 0; this.hover = null; this.reduced = false;
      this.resize = this.resize.bind(this); this.loop = this.loop.bind(this);
      window.addEventListener("resize", this.resize);
      window.addEventListener("pointermove", (e) => { this.m.tx = e.clientX; this.m.ty = e.clientY; if (!this.m.in) { this.m.x = e.clientX; this.m.y = e.clientY; } this.m.in = true; this.wake(); });
      document.addEventListener("pointerleave", () => { this.m.in = false; });
      window.addEventListener("blur", () => { this.m.in = false; });
      window.addEventListener("pointerdown", (e) => { if (!e.target.closest("button, input, select, textarea, a, .card, iframe")) this.shock(e.clientX, e.clientY); });
      document.addEventListener("visibilitychange", () => (document.hidden ? this.stop() : this.wake()));
    }

    start() { this.on = true; this.c.style.display = ""; this.resize(); this.wake(); }
    stop() { cancelAnimationFrame(this.raf); this.raf = 0; }
    /** Frozen while the window cannot be seen: keeps the last frame, resumes exactly where it was. */
    freeze(v) { this.frozen = v; if (v) this.stop(); else this.wake(); }
    disable() { this.on = false; this.stop(); this.c.style.display = "none"; }
    wake() { if (this.on && !this.raf && !document.hidden && !this.frozen) { this.last = performance.now(); this.raf = requestAnimationFrame(this.loop); } }

    resize() {
      if (!this.on) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const W = innerWidth, H = innerHeight;
      this.c.width = Math.round(W * dpr); this.c.height = Math.round(H * dpr);
      this.c.style.width = W + "px"; this.c.style.height = H + "px";
      this.g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const old = this.W ? { W: this.W, H: this.H } : null;
      this.W = W; this.H = H;
      if (!this.nodes.length) this.build();
      else if (old) for (const n of this.nodes) { n.x *= W / old.W; n.y *= H / old.H; n.hx *= W / old.W; n.hy *= H / old.H; }
      if (!this.raf) this.draw(0);
    }

    /** Clusters around a few hubs, each node tied to its nearest earlier neighbours: reads like a real knowledge graph. */
    build() {
      const W = this.W, H = this.H;
      const count = Math.max(46, Math.min(150, Math.round((W * H) / 9000)));
      const hubs = Math.max(5, Math.round(count / 16));
      const N = [];
      for (let i = 0; i < hubs; i++) {
        const x = W * (0.08 + 0.84 * Math.random()), y = H * (0.1 + 0.8 * Math.random());
        N.push({ x, y, hx: x, hy: y, vx: 0, vy: 0, r: 4.2 + Math.random() * 3, hub: true, deg: 0, ph: Math.random() * TAU, glow: 0 });
      }
      for (let i = hubs; i < count; i++) {
        const p = N[(Math.random() * hubs) | 0];
        const a = Math.random() * TAU, d = 40 + Math.random() * Math.min(W, H) * 0.28;
        const x = Math.max(10, Math.min(W - 10, p.x + Math.cos(a) * d)), y = Math.max(10, Math.min(H - 10, p.y + Math.sin(a) * d));
        N.push({ x, y, hx: x, hy: y, vx: 0, vy: 0, r: 1.5 + Math.random() * 1.8, hub: false, deg: 0, ph: Math.random() * TAU, glow: 0 });
      }
      const E = [], seen = new Set();
      const link = (a, b) => {
        if (a === b) return;
        const k = a < b ? a + "-" + b : b + "-" + a;
        if (seen.has(k)) return;
        seen.add(k);
        const A = N[a], B = N[b];
        E.push({ a, b, len: Math.hypot(A.x - B.x, A.y - B.y) });
        A.deg++; B.deg++;
      };
      for (let i = 1; i < N.length; i++) {
        const near = [];
        for (let j = 0; j < i; j++) near.push([Math.hypot(N[i].x - N[j].x, N[i].y - N[j].y), j]);
        near.sort((p, q) => p[0] - q[0]);
        link(i, near[0][1]);
        if (Math.random() < 0.35 && near[1]) link(i, near[1][1]);
      }
      // a few long-range bridges between hubs
      for (let i = 0; i < hubs; i++) if (Math.random() < 0.6) link(i, (Math.random() * hubs) | 0);
      for (const n of N) if (!n.hub) n.r += Math.min(2.2, n.deg * 0.45);
      this.nodes = N; this.edges = E;
      this.adj = N.map(() => []);
      E.forEach((e, i) => { this.adj[e.a].push(i); this.adj[e.b].push(i); });
    }

    shock(x, y) {
      for (const n of this.nodes) {
        const dx = n.x - x, dy = n.y - y, d = Math.hypot(dx, dy) || 1;
        if (d < 260) { const f = (1 - d / 260) * 9; n.vx += (dx / d) * f; n.vy += (dy / d) * f; n.glow = Math.max(n.glow, 1 - d / 260); }
      }
      this.wake();
    }

    step(dt) {
      const N = this.nodes, E = this.edges, m = this.m, W = this.W, H = this.H;
      const k = Math.min(1, dt * 60);
      m.x += (m.tx - m.x) * Math.min(1, dt * 10); m.y += (m.ty - m.y) * Math.min(1, dt * 10);
      // springs along links
      for (const e of E) {
        const A = N[e.a], B = N[e.b];
        const dx = B.x - A.x, dy = B.y - A.y, d = Math.hypot(dx, dy) || 1;
        const f = ((d - e.len) / d) * 0.0026 * k;
        A.vx += dx * f; A.vy += dy * f; B.vx -= dx * f; B.vy -= dy * f;
      }
      // gentle repulsion so clusters breathe instead of collapsing
      for (let i = 0; i < N.length; i++) {
        const A = N[i];
        for (let j = i + 1; j < N.length; j++) {
          const B = N[j], dx = B.x - A.x, dy = B.y - A.y, d2 = dx * dx + dy * dy;
          if (d2 > 3600 || d2 < 0.01) continue;
          const f = (0.35 / d2) * k * 60;
          A.vx -= dx * f; A.vy -= dy * f; B.vx += dx * f; B.vy += dy * f;
        }
      }
      const R = 210;
      let best = null, bd = 46;
      for (const n of N) {
        n.ph += dt * 0.4;
        // drift around home + pull back home
        n.vx += (Math.cos(n.ph * 1.3) * 0.012 + (n.hx - n.x) * 0.0007) * k;
        n.vy += (Math.sin(n.ph) * 0.012 + (n.hy - n.y) * 0.0007) * k;
        if (m.in) {
          const dx = m.x - n.x, dy = m.y - n.y, d = Math.hypot(dx, dy);
          if (d < R && d > 0.1) {
            // nodes lean toward the cursor (strongest mid-range, never collapse onto it)
            const s = Math.sin((d / R) * Math.PI) * (n.hub ? 0.022 : 0.05) * k;
            n.vx += (dx / d) * s; n.vy += (dy / d) * s;
          }
          if (d < bd) { bd = d; best = n; }
        }
        n.vx *= Math.pow(0.9, k); n.vy *= Math.pow(0.9, k);
        n.x += n.vx * k; n.y += n.vy * k;
        if (n.x < 4) n.vx += 0.3; if (n.x > W - 4) n.vx -= 0.3; if (n.y < 4) n.vy += 0.3; if (n.y > H - 4) n.vy -= 0.3;
        n.glow = Math.max(0, n.glow - dt * 0.9);
      }
      this.hover = best;
      // pulses travelling along links
      if (Math.random() < dt * (this.hover ? 6 : 1.4) && E.length) {
        const pool = this.hover ? this.adj[N.indexOf(this.hover)] : null;
        const ei = pool && pool.length ? pool[(Math.random() * pool.length) | 0] : (Math.random() * E.length) | 0;
        const e = E[ei], fromHover = this.hover && N[e.b] === this.hover;
        this.pulses.push({ e: ei, t: 0, dir: fromHover ? -1 : 1, sp: 0.5 + Math.random() * 0.6 });
      }
      for (const p of this.pulses) p.t += dt * p.sp;
      this.pulses = this.pulses.filter((p) => p.t < 1);
      for (const p of this.pulses) if (p.t > 0.96) { const e = E[p.e]; const n = N[p.dir > 0 ? e.b : e.a]; n.glow = Math.max(n.glow, 0.7); }
    }

    draw() {
      const g = this.g, N = this.nodes, E = this.edges, m = this.m, hv = this.hover;
      g.clearRect(0, 0, this.W, this.H);
      const hi = hv ? new Set([N.indexOf(hv)]) : null;
      if (hv) for (const ei of this.adj[N.indexOf(hv)]) { hi.add(E[ei].a); hi.add(E[ei].b); }
      const dim = hv ? 0.35 : 1;
      // links
      g.lineCap = "round";
      for (const e of E) {
        const A = N[e.a], B = N[e.b];
        const on = hv && (A === hv || B === hv);
        g.strokeStyle = on ? rgba(COL.hot, 0.75) : rgba(COL.link, 0.2 * dim + Math.max(A.glow, B.glow) * 0.25);
        g.lineWidth = on ? 1.6 : 1;
        g.beginPath(); g.moveTo(A.x, A.y); g.lineTo(B.x, B.y); g.stroke();
      }
      // connectors reaching for the mouse
      if (m.in) {
        const R = 210;
        for (const n of N) {
          const d = Math.hypot(m.x - n.x, m.y - n.y);
          if (d > R) continue;
          const a = Math.pow(1 - d / R, 1.6);
          const grad = g.createLinearGradient(n.x, n.y, m.x, m.y);
          grad.addColorStop(0, rgba(COL.hot, a * 0.65)); grad.addColorStop(1, rgba(COL.hot2, a * 0.08));
          g.strokeStyle = grad; g.lineWidth = 0.6 + a * 1.1;
          // a slight curve so the threads feel alive
          const mx = (n.x + m.x) / 2 + (m.y - n.y) * 0.08, my = (n.y + m.y) / 2 - (m.x - n.x) * 0.08;
          g.beginPath(); g.moveTo(n.x, n.y); g.quadraticCurveTo(mx, my, m.x, m.y); g.stroke();
        }
        const cg = g.createRadialGradient(m.x, m.y, 0, m.x, m.y, 16);
        cg.addColorStop(0, rgba(COL.cursor, 0.55)); cg.addColorStop(1, rgba(COL.cursor, 0));
        g.fillStyle = cg; g.beginPath(); g.arc(m.x, m.y, 16, 0, TAU); g.fill();
        g.fillStyle = rgba(COL.cursor, 0.9); g.beginPath(); g.arc(m.x, m.y, 2.2, 0, TAU); g.fill();
      }
      // pulses
      for (const p of this.pulses) {
        const e = E[p.e], A = N[e.a], B = N[e.b], t = p.dir > 0 ? p.t : 1 - p.t;
        const x = A.x + (B.x - A.x) * t, y = A.y + (B.y - A.y) * t, a = Math.sin(p.t * Math.PI);
        const pg = g.createRadialGradient(x, y, 0, x, y, 7);
        pg.addColorStop(0, rgba(COL.hot2, 0.9 * a)); pg.addColorStop(1, rgba(COL.hot2, 0));
        g.fillStyle = pg; g.beginPath(); g.arc(x, y, 7, 0, TAU); g.fill();
      }
      // nodes
      for (let i = 0; i < N.length; i++) {
        const n = N[i], isHi = hi && hi.has(i), isHv = n === hv;
        const r = n.r * (isHv ? 1.55 : isHi ? 1.2 : 1);
        if (n.hub || isHi || n.glow > 0.05) {
          const gr = r * (n.hub ? 4 : 3.2) + n.glow * 10;
          const c = isHi || n.glow > 0.3 ? COL.hot : COL.node;
          const hg = g.createRadialGradient(n.x, n.y, 0, n.x, n.y, gr);
          hg.addColorStop(0, rgba(c, (isHi ? 0.42 : 0.16) + n.glow * 0.3)); hg.addColorStop(1, rgba(c, 0));
          g.fillStyle = hg; g.beginPath(); g.arc(n.x, n.y, gr, 0, TAU); g.fill();
        }
        g.fillStyle = isHv ? "#fff" : isHi ? rgba(COL.hot, 1) : rgba(COL.node, (n.hub ? 0.85 : 0.6) * (hv ? 0.55 : 1) + n.glow * 0.4);
        g.beginPath(); g.arc(n.x, n.y, r, 0, TAU); g.fill();
      }
    }

    loop(now) {
      this.raf = 0;
      if (!this.on || document.hidden) return;
      const dt = Math.min(0.05, (now - this.last) / 1000 || 0.016);
      this.last = now;
      if (!this.reduced) this.step(dt);
      else { this.m.x = this.m.tx; this.m.y = this.m.ty; let b = null, bd = 46; for (const n of this.nodes) { const d = Math.hypot(this.m.x - n.x, this.m.y - n.y); if (this.m.in && d < bd) { bd = d; b = n; } } this.hover = b; this.pulses.length = 0; }
      this.draw();
      // reduced motion: only redraw on mouse movement
      if (!this.reduced) this.raf = requestAnimationFrame(this.loop);
    }
  }
  window.HikariGraph = Graph;
})();
