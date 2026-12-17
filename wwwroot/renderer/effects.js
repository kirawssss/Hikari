// Hikari — particle overlays and audio visualizers drawn on a 2D canvas.
(function () {
  const TAU = Math.PI * 2;
  const rand = (a, b) => a + Math.random() * (b - a);

  function sprite(size, draw) {
    const c = document.createElement("canvas");
    c.width = c.height = size;
    draw(c.getContext("2d"), size);
    return c;
  }

  function petalSprite(color) {
    return sprite(64, (g, s) => {
      g.translate(s / 2, s / 2);
      const grad = g.createLinearGradient(0, -26, 0, 26);
      grad.addColorStop(0, color || "#ffd1e6");
      grad.addColorStop(0.55, color ? color : "#ffb3d4");
      grad.addColorStop(1, "#f472b6");
      g.fillStyle = grad;
      g.beginPath();
      // Five-petal sakura blossom petal: rounded with a notch at the tip.
      g.moveTo(0, 26);
      g.bezierCurveTo(-22, 12, -20, -18, -6, -24);
      g.lineTo(0, -17);
      g.lineTo(6, -24);
      g.bezierCurveTo(20, -18, 22, 12, 0, 26);
      g.fill();
      g.globalAlpha = 0.35;
      g.strokeStyle = "#fff";
      g.lineWidth = 1.2;
      g.beginPath(); g.moveTo(0, 22); g.lineTo(0, -12); g.stroke();
    });
  }

  function glowSprite(color, size = 64) {
    return sprite(size, (g, s) => {
      const r = s / 2;
      const grad = g.createRadialGradient(r, r, 0, r, r, r);
      grad.addColorStop(0, "#ffffff");
      grad.addColorStop(0.18, color);
      grad.addColorStop(0.45, color + "55");
      grad.addColorStop(1, color + "00");
      g.fillStyle = grad;
      g.fillRect(0, 0, s, s);
    });
  }

  function snowSprite() {
    return sprite(32, (g, s) => {
      const r = s / 2;
      const grad = g.createRadialGradient(r, r, 0, r, r, r);
      grad.addColorStop(0, "rgba(255,255,255,1)");
      grad.addColorStop(0.4, "rgba(255,255,255,0.8)");
      grad.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = grad; g.fillRect(0, 0, s, s);
    });
  }

  const BASE = { sakura: 90, rain: 520, snow: 260, fireflies: 70, stars: 260, embers: 140 };

  class Effects {
    constructor(canvas) {
      this.canvas = canvas;
      this.g = canvas.getContext("2d");
      this.kind = "none";
      this.parts = [];
      this.time = 0;
      this.shooting = null;
      this.sprites = {};
    }

    resize(w, h) {
      if (this.canvas.width !== w || this.canvas.height !== h) {
        this.canvas.width = w; this.canvas.height = h;
        if (this.kind !== "none") this.configure(this.opts, true);
      }
    }

    configure(opts, force) {
      const kind = opts.effect || "none";
      const sameKind = kind === this.kind;
      const target = Math.round((BASE[kind] || 0) * Math.max(0, opts.effectDensity ?? 0.5) * 2 *
        Math.max(0.35, (this.canvas.width * this.canvas.height) / (1920 * 1080)));
      const colorChanged = !this.opts || this.opts.effectColor !== opts.effectColor;
      this.opts = Object.assign({}, opts);
      this.kind = kind;
      if (colorChanged || !sameKind) this.sprites = {};
      if (kind === "none") { this.parts = []; this.clear(); return; }
      if (!sameKind || force) this.parts = [];
      while (this.parts.length < target) this.parts.push(this.spawn(true));
      if (this.parts.length > target) this.parts.length = target;
    }

    color(def) { return this.opts.effectColor || def; }

    spawn(initial) {
      const W = this.canvas.width, H = this.canvas.height;
      const z = rand(0.35, 1);
      switch (this.kind) {
        case "sakura": return { x: rand(-0.1, 1.1) * W, y: initial ? rand(-0.1, 1) * H : rand(-0.15, -0.02) * H, z, rot: rand(0, TAU), vr: rand(-1.5, 1.5), flip: rand(0, TAU), vf: rand(1, 3), sway: rand(0, TAU), size: rand(10, 20) * z };
        case "rain": return { x: rand(-0.2, 1.1) * W, y: initial ? rand(0, 1) * H : rand(-0.2, 0) * H, z, len: rand(14, 34) * z, speed: rand(900, 1500) * z };
        case "snow": return { x: rand(0, 1) * W, y: initial ? rand(0, 1) * H : -10, z, r: rand(1.2, 4.2) * z, sway: rand(0, TAU), speed: rand(30, 90) * z };
        case "fireflies": return { x: rand(0, 1) * W, y: rand(0.25, 1) * H, z, phase: rand(0, TAU), speed: rand(0.2, 0.6), ang: rand(0, TAU), r: rand(10, 26) * z };
        case "stars": return { x: rand(0, 1) * W, y: rand(0, 1) * H, z, r: rand(0.4, 1.6) * z, tw: rand(0.5, 3), ph: rand(0, TAU) };
        case "embers": return { x: rand(0, 1) * W, y: initial ? rand(0, 1) * H : H + 10, z, vy: rand(40, 120) * z, sway: rand(0, TAU), r: rand(4, 12) * z, life: rand(0.5, 1) };
      }
      return {};
    }

    clear() { this.g.clearRect(0, 0, this.canvas.width, this.canvas.height); }

    get active() { return this.kind !== "none"; }

    /** dt in seconds, mouse 0..1, audio {bass,mid,high} */
    frame(dt, mouse, audio, parallax) {
      if (this.kind === "none") return;
      const g = this.g, W = this.canvas.width, H = this.canvas.height, o = this.opts;
      const spd = (o.effectSpeed ?? 1) * (1 + audio.bass * (o.audioReact || 0) * 1.5);
      const px = (mouse.x - 0.5) * parallax * 60, py = (mouse.y - 0.5) * parallax * 40;
      this.time += dt;
      g.clearRect(0, 0, W, H);
      const P = this.parts;

      switch (this.kind) {
        case "sakura": {
          const spr = this.sprites.p || (this.sprites.p = petalSprite(o.effectColor));
          const wind = 40 + Math.sin(this.time * 0.3) * 30 + (mouse.x - 0.5) * 60;
          for (let i = 0; i < P.length; i++) {
            const p = P[i];
            p.sway += dt * 1.2;
            p.flip += dt * p.vf * spd;
            p.rot += dt * p.vr * spd;
            p.x += (wind * p.z + Math.sin(p.sway) * 25) * dt * spd;
            p.y += (55 + 50 * p.z) * dt * spd;
            if (p.y > H + 30 || p.x > W + 60) P[i] = this.spawn(false);
            const s = p.size / 26;
            g.setTransform(s, 0, 0, s * Math.cos(p.flip), p.x + px * p.z, p.y + py * p.z);
            g.rotate(p.rot);
            g.globalAlpha = 0.55 + 0.45 * p.z;
            g.drawImage(spr, -32, -32);
          }
          g.setTransform(1, 0, 0, 1, 0, 0);
          g.globalAlpha = 1;
          break;
        }
        case "rain": {
          g.strokeStyle = this.color("#c7d2fe");
          g.lineCap = "round";
          const slant = 0.18 + (mouse.x - 0.5) * 0.2;
          for (let layer = 0; layer < 3; layer++) {
            g.beginPath();
            g.globalAlpha = 0.15 + layer * 0.12;
            g.lineWidth = 0.8 + layer * 0.5;
            for (let i = layer; i < P.length; i += 3) {
              const p = P[i];
              p.y += p.speed * dt * spd;
              p.x += p.speed * slant * dt * spd;
              if (p.y > H + 40) P[i] = this.spawn(false);
              const x = p.x + px * p.z, y = p.y + py * p.z;
              g.moveTo(x, y);
              g.lineTo(x - p.len * slant, y - p.len);
            }
            g.stroke();
          }
          g.globalAlpha = 1;
          break;
        }
        case "snow": {
          const spr = this.sprites.s || (this.sprites.s = snowSprite());
          for (let i = 0; i < P.length; i++) {
            const p = P[i];
            p.sway += dt * 0.8;
            p.y += p.speed * dt * spd;
            p.x += (Math.sin(p.sway) * 18 + (mouse.x - 0.5) * 30) * dt * spd;
            if (p.y > H + 10) P[i] = this.spawn(false);
            const d = p.r * 4;
            g.globalAlpha = 0.4 + 0.6 * p.z;
            g.drawImage(spr, p.x + px * p.z - d / 2, p.y + py * p.z - d / 2, d, d);
          }
          g.globalAlpha = 1;
          break;
        }
        case "fireflies": {
          const spr = this.sprites.f || (this.sprites.f = glowSprite(this.color("#facc15")));
          g.globalCompositeOperation = "lighter";
          for (const p of P) {
            p.phase += dt * 1.6;
            p.ang += (Math.sin(this.time * 0.7 + p.phase) * 1.2) * dt;
            p.x += Math.cos(p.ang) * 22 * p.speed * dt * spd;
            p.y += Math.sin(p.ang) * 14 * p.speed * dt * spd;
            // drift gently towards the cursor
            p.x += ((mouse.x * W) - p.x) * 0.02 * dt * (parallax > 0 ? 1 : 0);
            p.y += ((mouse.y * H) - p.y) * 0.02 * dt * (parallax > 0 ? 1 : 0);
            if (p.x < -40) p.x = W + 30; if (p.x > W + 40) p.x = -30;
            if (p.y < H * 0.1) p.ang = Math.PI / 2; if (p.y > H + 30) p.ang = -Math.PI / 2;
            const glow = 0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin(p.phase), 3) + audio.high * 0.5;
            const d = p.r * 2 * (1 + audio.bass * (o.audioReact || 0));
            g.globalAlpha = Math.min(1, glow);
            g.drawImage(spr, p.x + px * p.z - d / 2, p.y + py * p.z - d / 2, d, d);
          }
          g.globalCompositeOperation = "source-over";
          g.globalAlpha = 1;
          break;
        }
        case "stars": {
          g.fillStyle = this.color("#ffffff");
          for (const p of P) {
            const a = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(this.time * p.tw + p.ph));
            g.globalAlpha = a * (0.6 + audio.high * 0.6);
            g.beginPath();
            g.arc(p.x + px * p.z, p.y + py * p.z, p.r * (1 + audio.bass * (o.audioReact || 0)), 0, TAU);
            g.fill();
          }
          // occasional shooting star
          if (!this.shooting && Math.random() < dt * 0.08) this.shooting = { x: rand(0.1, 0.9) * W, y: rand(0, 0.4) * H, t: 0, a: rand(0.35, 0.7) };
          if (this.shooting) {
            const s = this.shooting; s.t += dt;
            const len = 180, k = s.t * 900;
            const x = s.x + Math.cos(s.a) * k, y = s.y + Math.sin(s.a) * k;
            const grad = g.createLinearGradient(x, y, x - Math.cos(s.a) * len, y - Math.sin(s.a) * len);
            grad.addColorStop(0, "rgba(255,255,255,0.9)"); grad.addColorStop(1, "rgba(255,255,255,0)");
            g.globalAlpha = Math.max(0, 1 - s.t / 0.9);
            g.strokeStyle = grad; g.lineWidth = 2;
            g.beginPath(); g.moveTo(x, y); g.lineTo(x - Math.cos(s.a) * len, y - Math.sin(s.a) * len); g.stroke();
            if (s.t > 0.9) this.shooting = null;
          }
          g.globalAlpha = 1;
          break;
        }
        case "embers": {
          const spr = this.sprites.e || (this.sprites.e = glowSprite(this.color("#fb923c"), 48));
          g.globalCompositeOperation = "lighter";
          for (let i = 0; i < P.length; i++) {
            const p = P[i];
            p.sway += dt * 2;
            p.y -= p.vy * dt * spd;
            p.x += Math.sin(p.sway) * 20 * dt;
            if (p.y < -20) P[i] = this.spawn(false);
            const fade = Math.min(1, p.y / H * 1.4);
            g.globalAlpha = fade * p.life * (0.7 + audio.bass * 0.5);
            const d = p.r * 2;
            g.drawImage(spr, p.x + px * p.z - d / 2, p.y + py * p.z - d / 2, d, d);
          }
          g.globalCompositeOperation = "source-over";
          g.globalAlpha = 1;
          break;
        }
      }
    }
  }

  class Visualizer {
    constructor(canvas) {
      this.canvas = canvas;
      this.g = canvas.getContext("2d");
      this.kind = "none";
      this.smooth = new Float32Array(48);
    }
    resize(w, h) { if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; } }
    get active() { return this.kind !== "none"; }
    configure(opts) {
      this.kind = opts.visualizer || "none";
      this.color = opts.vizColor || "#c084fc";
      this.posY = (opts.vizPosition ?? 85) / 100;
      this.scale = opts.vizScale ?? 1;
      if (this.kind === "none") this.g.clearRect(0, 0, this.canvas.width, this.canvas.height);
    }
    frame(bands) {
      if (this.kind === "none") return;
      const g = this.g, W = this.canvas.width, H = this.canvas.height;
      const n = 48;
      for (let i = 0; i < n; i++) this.smooth[i] += ((bands[i] || 0) - this.smooth[i]) * 0.5;
      g.clearRect(0, 0, W, H);
      g.globalCompositeOperation = "lighter";
      const grad = g.createLinearGradient(0, H * this.posY - 200, 0, H * this.posY);
      grad.addColorStop(0, "#ffffff");
      grad.addColorStop(0.4, this.color);
      grad.addColorStop(1, this.color + "44");
      if (this.kind === "bars") {
        const total = Math.min(W * 0.7, 1400) * this.scale;
        const bw = total / (n * 2);
        const x0 = W / 2, y0 = H * this.posY;
        g.fillStyle = grad;
        for (let pass = 0; pass < 2; pass++) {
          g.globalAlpha = pass === 0 ? 0.25 : 0.9;
          const blur = pass === 0 ? 4 : 0;
          for (let i = 0; i < n; i++) {
            const h = Math.max(3, this.smooth[i] * 220 * this.scale);
            const w = bw * 0.62 + blur;
            g.fillRect(x0 + i * bw - w / 2 + bw / 2, y0 - h - blur, w, h + blur * 2);
            g.fillRect(x0 - i * bw - w / 2 - bw / 2, y0 - h - blur, w, h + blur * 2);
          }
        }
        // reflection
        g.globalAlpha = 0.12;
        for (let i = 0; i < n; i++) {
          const h = this.smooth[i] * 80 * this.scale;
          g.fillRect(x0 + i * bw + bw * 0.2, y0 + 4, bw * 0.62, h);
          g.fillRect(x0 - i * bw - bw * 0.8, y0 + 4, bw * 0.62, h);
        }
      } else if (this.kind === "ring") {
        const cx = W / 2, cy = H * Math.min(this.posY, 0.5 + (this.posY - 0.5) * 0.3);
        const R = Math.min(W, H) * 0.16 * this.scale;
        g.strokeStyle = this.color;
        g.lineCap = "round";
        for (let pass = 0; pass < 2; pass++) {
          g.globalAlpha = pass === 0 ? 0.25 : 0.95;
          g.lineWidth = pass === 0 ? 9 : 3.5;
          g.beginPath();
          for (let i = 0; i < n * 2; i++) {
            const v = this.smooth[i < n ? i : 2 * n - 1 - i];
            const a = (i / (n * 2)) * TAU - Math.PI / 2;
            const r1 = R, r2 = R + 8 + v * 110 * this.scale;
            g.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
            g.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
          }
          g.stroke();
        }
        g.globalAlpha = 0.5;
        g.lineWidth = 1.5;
        g.beginPath(); g.arc(cx, cy, R - 6, 0, TAU); g.stroke();
      } else if (this.kind === "wave") {
        const y0 = H * this.posY;
        g.strokeStyle = this.color;
        for (let pass = 0; pass < 2; pass++) {
          g.globalAlpha = pass === 0 ? 0.25 : 0.95;
          g.lineWidth = pass === 0 ? 10 : 3;
          g.beginPath();
          for (let x = 0; x <= W; x += 8) {
            const t = x / W;
            const idx = Math.min(n - 1, Math.floor((1 - Math.abs(t * 2 - 1)) * (n - 1)));
            const y = y0 - this.smooth[idx] * 140 * this.scale * Math.sin(t * Math.PI);
            x === 0 ? g.moveTo(x, y) : g.lineTo(x, y);
          }
          g.stroke();
        }
      }
      g.globalCompositeOperation = "source-over";
      g.globalAlpha = 1;
    }
  }

  window.HikariEffects = Effects;
  window.HikariVisualizer = Visualizer;
})();
