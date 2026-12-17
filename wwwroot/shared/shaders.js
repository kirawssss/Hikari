// Hikari — built-in GPU wallpapers (WebGL2 / GLSL ES 3.00). Shared by the wallpaper renderer and the library previews.
(function () {
  const HEADER = `#version 300 es
precision highp float;
uniform float iTime;
uniform vec3 iResolution;
uniform vec2 iMouse;
uniform vec4 iAudio;   // bass, mid, high, level
uniform float uHue;
uniform float uIntensity;
out vec4 fragColor;

float hash(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.0-2.0*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),u.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),u.x), u.y); }
float fbm(vec2 p){ float v=0.0, a=0.5; for(int i=0;i<5;i++){ v+=a*noise(p); p=p*2.03+vec2(1.7,9.2); a*=0.5; } return v; }
vec3 hueShift(vec3 c, float a){ const vec3 k=vec3(0.57735); float ca=cos(a); return c*ca + cross(k,c)*sin(a) + k*dot(k,c)*(1.0-ca); }
`;

  const FOOTER = `
void main(){
  vec4 c = vec4(0.0);
  mainImage(c, gl_FragCoord.xy);
  vec3 col = hueShift(max(c.rgb, 0.0), uHue) * uIntensity;
  // tiny dither to kill banding on smooth gradients
  col += (hash(gl_FragCoord.xy + fract(iTime)) - 0.5) / 255.0;
  fragColor = vec4(col, 1.0);
}`;

  const S = {};

  S["aurora"] = { name: "Aurore violette", mouse: true, thumb: "linear-gradient(160deg,#120726 10%,#5b21b6 45%,#14b8a6 80%,#0b0418)", src: `
void mainImage(out vec4 o, vec2 fc){
  vec2 uv = fc/iResolution.xy; float ar = iResolution.x/iResolution.y;
  vec2 p = vec2(uv.x*ar, uv.y);
  vec3 col = mix(vec3(0.02,0.01,0.05), vec3(0.09,0.03,0.16), uv.y);
  float s = hash(floor(fc/2.0));
  col += vec3(step(0.9982, s)) * (0.55+0.45*sin(iTime*2.0+s*90.0)) * smoothstep(0.2,1.0,uv.y);
  float t = iTime*0.07;
  for(int i=0;i<3;i++){
    float fi = float(i);
    float n = fbm(vec2(p.x*1.1 + t*(1.0+fi*0.4) + fi*3.0, t*0.6 + fi));
    float y = 0.52 + 0.08*fi + (n-0.5)*0.55 + (iMouse.y-0.5)*0.04;
    float d = uv.y - y;
    float band = exp(-d*d*55.0) * smoothstep(-0.35, 0.2, d+0.22);
    float curtain = fbm(vec2(p.x*7.0 + t*5.0 + fi*10.0, uv.y*1.2 - t*2.0));
    vec3 c = mix(vec3(0.58,0.22,1.0), vec3(0.12,0.95,0.82), clamp(fi*0.45 + 0.35*sin(p.x*0.8+t*3.0), 0.0, 1.0));
    col += c * band * (0.35 + curtain*0.9) * (0.75 + iAudio.x*0.9);
  }
  col += vec3(0.3,0.1,0.5) * pow(1.0-uv.y, 3.0) * 0.35;
  o = vec4(col, 1.0);
}` };

  S["sakura-night"] = { name: "Nuit de sakura", mouse: true, thumb: "radial-gradient(circle at 72% 30%,#ffe4f1 0 6%,#f9a8d4 9%,transparent 30%),linear-gradient(180deg,#0f0a24 0%,#3b1d4a 60%,#f472b6 100%)", src: `
void mainImage(out vec4 o, vec2 fc){
  vec2 uv = fc/iResolution.xy; float ar = iResolution.x/iResolution.y; vec2 p = vec2(uv.x*ar, uv.y);
  vec2 par = (iMouse-0.5)*0.015;
  vec3 col = mix(vec3(0.95,0.5,0.72)*0.38, vec3(0.04,0.03,0.13), pow(uv.y, 0.55));
  vec2 mp = vec2(ar*0.72, 0.73) + par*2.0;
  float d = length(p-mp);
  float moon = smoothstep(0.102, 0.098, d);
  vec2 mq = (p - mp) / 0.1;
  float limb = sqrt(max(0.0, 1.0 - dot(mq, mq)));
  float maria = smoothstep(0.42, 0.68, fbm(mq*2.2 + 3.0));
  vec3 mc = vec3(1.0, 0.9, 0.95) * (0.62 + 0.3*limb) - vec3(0.2, 0.17, 0.1)*maria;
  col += vec3(1.0,0.62,0.86) * 0.28 * exp(-d*5.5) * (1.0+iAudio.x*0.6) * (1.0 - moon);
  col = mix(col, mc, moon);
  float cl = fbm(vec2(p.x*1.8 + iTime*0.015, uv.y*5.0));
  col += vec3(0.95,0.55,0.85) * 0.13 * smoothstep(0.5, 0.85, cl) * smoothstep(0.35, 0.85, uv.y);
  float s = hash(floor(fc/2.0));
  col += step(0.9978, s) * smoothstep(0.45, 1.0, uv.y) * (0.6+0.4*sin(iTime*3.0+s*50.0)) * (1.0-moon);
  float m1 = 0.30 + 0.09*fbm(vec2((p.x+par.x)*1.4, 1.0));
  float m2 = 0.17 + 0.07*fbm(vec2((p.x+par.x*2.5)*2.8 + 5.0, 2.0));
  col = mix(col, vec3(0.2,0.08,0.26), smoothstep(m1+0.003, m1, uv.y));
  col += vec3(1.0,0.55,0.8) * 0.09 * exp(-abs(uv.y-m1+0.02)*30.0);
  col = mix(col, vec3(0.07,0.03,0.1), smoothstep(m2+0.003, m2, uv.y));
  col += vec3(0.95,0.5,0.8) * 0.1 * exp(-abs(uv.y-0.2)*10.0) * (0.6+0.4*fbm(vec2(p.x*3.0 - iTime*0.05, 0.0)));
  o = vec4(col, 1.0);
}` };

  S["synthwave"] = { name: "Synthwave infini", mouse: false, thumb: "radial-gradient(circle at 50% 42%,#fde047 0 10%,#f472b6 16%,transparent 26%),linear-gradient(180deg,#1e0638 0%,#be185d 52%,#0d0221 53%,#2b0a4a 100%)", src: `
void mainImage(out vec4 o, vec2 fc){
  vec2 uv = (fc - 0.5*iResolution.xy)/iResolution.y;
  float horizon = -0.04;
  vec3 col = mix(vec3(0.07,0.0,0.16), vec3(0.95,0.28,0.58), smoothstep(0.55, horizon, uv.y));
  float st = hash(floor(fc/2.0));
  col += step(0.998, st) * smoothstep(0.1, 0.5, uv.y);
  vec2 sc = uv - vec2(0.0, 0.17);
  float sd = length(sc);
  vec3 sunCol = mix(vec3(1.0,0.88,0.3), vec3(1.0,0.18,0.62), smoothstep(0.28, -0.25, sc.y));
  float gap = smoothstep(0.06, -0.26, sc.y) * 0.75;
  float stripe = sc.y > 0.06 ? 1.0 : step(gap, fract(sc.y*22.0 - iTime*0.35));
  float sun = smoothstep(0.27, 0.265, sd) * stripe;
  col = mix(col, sunCol, sun);
  col += sunCol * 0.35 * exp(-sd*4.5) * (1.0 + iAudio.x*1.2);
  // mountains
  float mx = uv.x*3.0;
  float mh = horizon + 0.06*abs(sin(mx*1.3)) * smoothstep(0.1, 0.6, abs(uv.x)) + 0.03*noise(vec2(mx*4.0, 0.0))*smoothstep(0.1,0.6,abs(uv.x));
  if (uv.y < mh && uv.y > horizon) col = mix(vec3(0.12,0.02,0.22), vec3(0.6,0.1,0.5), smoothstep(horizon, mh, uv.y)*0.3);
  if (uv.y < horizon) {
    float z = 0.32/(horizon - uv.y + 0.0005);
    vec2 grid = vec2(uv.x*z, z + iTime*1.6);
    vec2 fw = fwidth(grid);
    vec2 gg = abs(fract(grid - 0.5) - 0.5) / max(fw*1.2, 1e-4);
    float line = 1.0 - min(min(gg.x, gg.y), 1.0);
    vec3 ground = vec3(0.04,0.0,0.09);
    ground += vec3(1.0,0.22,0.9) * line * exp(-z*0.035) * (1.0 + iAudio.y*1.5);
    ground += vec3(0.95,0.25,0.6) * 0.35 * exp(-(horizon-uv.y)*14.0);
    col = ground;
  }
  o = vec4(col, 1.0);
}` };

  S["nebula"] = { name: "Nébuleuse", mouse: true, thumb: "radial-gradient(circle at 35% 40%,#a855f7 0,transparent 45%),radial-gradient(circle at 70% 65%,#38bdf8 0,transparent 40%),radial-gradient(circle at 60% 30%,#f9a8d4 0,transparent 30%),#07031a", src: `
void mainImage(out vec4 o, vec2 fc){
  vec2 uv = (fc - 0.5*iResolution.xy)/iResolution.y;
  uv += (iMouse - 0.5)*0.04;
  float t = iTime*0.025;
  vec2 q = vec2(fbm(uv*1.8 + t), fbm(uv*1.8 + vec2(5.2,1.3) - t));
  vec2 r = vec2(fbm(uv*1.8 + 4.0*q + vec2(1.7,9.2) + t*2.0), fbm(uv*1.8 + 4.0*q + vec2(8.3,2.8) - t));
  float f = fbm(uv*1.8 + 4.0*r);
  vec3 col = mix(vec3(0.04,0.02,0.1), vec3(0.45,0.1,0.72), clamp(f*f*2.2, 0.0, 1.0));
  col = mix(col, vec3(0.1,0.5,0.95), clamp(length(q)*0.6, 0.0, 1.0)*0.45);
  col = mix(col, vec3(1.0,0.5,0.82), clamp(r.x*r.x, 0.0, 1.0)*0.5);
  col *= f*1.7 + 0.15;
  col += iAudio.x*0.12*vec3(0.6,0.3,1.0);
  o = vec4(col, 1.0);
}` };

  S["plasma"] = { name: "Plasma néon", mouse: false, thumb: "conic-gradient(from 30deg at 50% 50%,#7c3aed,#ec4899,#22d3ee,#7c3aed)", src: `
void mainImage(out vec4 o, vec2 fc){
  vec2 uv = (fc - 0.5*iResolution.xy)/iResolution.y*3.0;
  float t = iTime*0.35;
  float v = sin(uv.x + t) + sin(uv.y*1.3 + t*1.1) + sin((uv.x+uv.y)*0.7 + t*0.7)
          + sin(length(uv + vec2(sin(t*0.5), cos(t*0.3))*2.0)*1.5);
  vec3 col = 0.5 + 0.5*cos(v*1.1 + vec3(0.0,2.0,4.0) + 3.6);
  col = pow(col, vec3(1.7)) * vec3(0.85,0.55,1.0);
  float lines = smoothstep(0.92, 1.0, abs(sin(v*3.0)));
  col += vec3(1.0,0.45,1.0) * lines * (0.45 + iAudio.y);
  o = vec4(col, 1.0);
}` };

  S["lavalamp"] = { name: "Lampe à lave", mouse: false, thumb: "radial-gradient(circle at 30% 70%,#fb7185 0 14%,transparent 15%),radial-gradient(circle at 65% 35%,#a855f7 0 18%,transparent 19%),radial-gradient(circle at 55% 80%,#f472b6 0 9%,transparent 10%),linear-gradient(#12021f,#2e0638)", src: `
void mainImage(out vec4 o, vec2 fc){
  vec2 uv = fc/iResolution.y; float ar = iResolution.x/iResolution.y;
  float f = 0.0;
  for(int i=0;i<10;i++){
    float fi = float(i);
    vec2 c = vec2(ar*(0.1 + 0.8*fract(fi*0.371)) + 0.09*sin(iTime*0.25 + fi*2.0),
                  0.5 + 0.47*sin(iTime*(0.08 + 0.025*fi) + fi*1.7));
    float r = 0.07 + 0.05*fract(fi*0.731) + iAudio.x*0.02;
    vec2 d = uv - c;
    f += r*r / max(dot(d,d), 1e-4);
  }
  vec3 bg = mix(vec3(0.05,0.01,0.1), vec3(0.18,0.02,0.24), uv.y);
  float m = smoothstep(0.92, 1.08, f);
  vec3 blob = mix(vec3(1.0,0.32,0.55), vec3(0.62,0.22,1.0), uv.y);
  vec3 col = mix(bg, blob, m);
  col += blob * 0.28 * smoothstep(0.25, 1.0, f) * (1.0 - m);
  col += vec3(1.0,0.85,1.0) * 0.22 * smoothstep(1.1, 1.7, f) * (1.0 - smoothstep(1.7, 3.5, f));
  o = vec4(col, 1.0);
}` };

  S["kaleido"] = { name: "Kaléidoscope", mouse: false, thumb: "repeating-conic-gradient(from 0deg at 50% 50%,#4c1d95 0 15deg,#db2777 15deg 30deg,#0e7490 30deg 45deg)", src: `
void mainImage(out vec4 o, vec2 fc){
  vec2 uv = (fc - 0.5*iResolution.xy)/iResolution.y;
  float r = length(uv);
  float a = atan(uv.y, uv.x) + iTime*0.03;
  float seg = 6.28318/8.0;
  a = mod(a, seg); a = abs(a - seg*0.5);
  vec2 z = vec2(cos(a), sin(a))*r*2.2 + vec2(0.3*sin(iTime*0.05), 0.0);
  float t = iTime*0.15;
  float acc = 0.0;
  for(int i=0;i<7;i++){
    z = abs(z)/max(dot(z,z), 0.06) - vec2(0.92 + 0.08*sin(t), 0.62 + 0.05*cos(t*0.7));
    acc += exp(-length(z)*1.6);
  }
  vec3 col = 0.5 + 0.5*cos(acc*1.25 + t + vec3(0.0,1.2,2.6) + 3.8);
  col *= acc*0.38 * (0.9 + iAudio.x*0.7);
  col *= smoothstep(1.4, 0.2, r) + 0.15;
  o = vec4(col, 1.0);
}` };

  S["audio-rings"] = { name: "Ondes sonores", mouse: false, thumb: "repeating-radial-gradient(circle at 50% 50%,#0b0418 0 14px,#a855f7 15px 17px,#0b0418 18px 30px)", src: `
void mainImage(out vec4 o, vec2 fc){
  vec2 uv = (fc - 0.5*iResolution.xy)/iResolution.y;
  float r = length(uv); float a = atan(uv.y, uv.x);
  vec3 col = vec3(0.03,0.01,0.07) * (1.2 - r);
  for(int i=0;i<6;i++){
    float fi = float(i);
    float amp = i < 2 ? iAudio.x : (i < 4 ? iAudio.y : iAudio.z);
    float rr = 0.1 + fi*0.065 + amp*0.05 + 0.008*sin(a*(3.0+fi) + iTime*(0.8+fi*0.3))*(1.0 + amp*5.0);
    float w = 0.0025 + amp*0.006;
    float ring = w / max(abs(r - rr), 1e-3);
    vec3 c = mix(0.5 + 0.5*cos(fi*0.7 + iTime*0.15 + vec3(0.0,2.0,4.0)), vec3(0.72,0.35,1.0), 0.55);
    col += c * ring * 0.32;
  }
  col += vec3(0.6,0.2,1.0) * 0.06/(r + 0.05) * (0.4 + iAudio.x*1.4);
  col = 1.0 - exp(-col*1.3);
  o = vec4(col, 1.0);
}` };

  S["hyperspace"] = { name: "Hyperespace", mouse: true, thumb: "radial-gradient(circle at 50% 50%,#c4b5fd 0,#6d28d9 8%,#1e0a3c 30%,#05010d 70%)", src: `
void mainImage(out vec4 o, vec2 fc){
  vec2 uv = (fc - 0.5*iResolution.xy)/iResolution.y;
  uv += (iMouse - 0.5)*0.08;
  vec3 col = vec3(0.0);
  for(int l=0;l<5;l++){
    float fl = float(l);
    float depth = fract(fl*0.2 + iTime*0.06);
    float scale = mix(24.0, 0.6, depth);
    float fade = depth * smoothstep(1.0, 0.85, depth);
    vec2 g = uv*scale + fl*17.3;
    vec2 id = floor(g); vec2 f = fract(g) - 0.5;
    float h = hash(id);
    vec2 off = vec2(hash(id + 1.3), hash(id + 7.1)) - 0.5;
    float d = length(f - off*0.7);
    float star = 0.018/max(d, 1e-3) * step(0.55, h);
    col += star * fade * mix(vec3(0.62,0.5,1.0), vec3(1.0,0.62,0.9), h);
  }
  col += vec3(0.35,0.12,0.6) * 0.35 * exp(-length(uv)*2.2) * (1.0 + iAudio.x);
  col = 1.0 - exp(-col);
  o = vec4(col, 1.0);
}` };

  S["rain-city"] = { name: "Néons sous la pluie", mouse: false, thumb: "radial-gradient(circle at 20% 70%,#f472b6aa 0 6%,transparent 9%),radial-gradient(circle at 60% 60%,#22d3eeaa 0 5%,transparent 8%),radial-gradient(circle at 80% 80%,#a855f7aa 0 7%,transparent 10%),linear-gradient(#05030d,#2a0c3d)", src: `
void mainImage(out vec4 o, vec2 fc){
  vec2 uv = fc/iResolution.xy; float ar = iResolution.x/iResolution.y; vec2 p = vec2(uv.x*ar, uv.y);
  vec3 col = mix(vec3(0.02,0.02,0.06), vec3(0.13,0.04,0.2), 1.0 - uv.y);
  for(int i=0;i<44;i++){
    float fi = float(i);
    vec2 c = vec2(hash(vec2(fi,1.0))*ar, hash(vec2(fi,2.0))*0.62);
    c.x += sin(iTime*0.04 + fi)*0.02;
    float r = 0.018 + 0.06*hash(vec2(fi,3.0));
    float d = length(p - c);
    float b = smoothstep(r, r*0.78, d)*0.22 + exp(-d/r*2.0)*0.07;
    vec3 bc = mix(0.5 + 0.5*cos(6.2831*hash(vec2(fi,4.0)) + vec3(0.0,2.0,4.0)), vec3(1.0,0.3,0.8), 0.4);
    col += bc * b * (0.65 + 0.35*sin(iTime*(0.4 + hash(vec2(fi,5.0))) + fi)) * (1.0 + iAudio.x*0.5);
  }
  float streak = fbm(vec2(p.x*38.0, p.y*1.6 + iTime*0.25));
  col *= 0.88 + 0.24*streak;
  o = vec4(col, 1.0);
}` };

  const VERT = `#version 300 es
in vec2 pos; void main(){ gl_Position = vec4(pos, 0.0, 1.0); }`;

  class ShaderCanvas {
    constructor(canvas) {
      this.canvas = canvas;
      this.gl = canvas.getContext("webgl2", { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: "high-performance", preserveDrawingBuffer: false });
      if (!this.gl) throw new Error("WebGL2 indisponible");
      const gl = this.gl;
      this.buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      this.prog = null;
      this.id = null;
    }
    setShader(id) {
      if (this.id === id) return true;
      const def = S[id];
      if (!def) return false;
      const gl = this.gl;
      const compile = (type, src) => {
        const sh = gl.createShader(type);
        gl.shaderSource(sh, src); gl.compileShader(sh);
        if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) { const log = gl.getShaderInfoLog(sh); gl.deleteShader(sh); throw new Error(id + ": " + log); }
        return sh;
      };
      const vs = compile(gl.VERTEX_SHADER, VERT);
      const fs = compile(gl.FRAGMENT_SHADER, HEADER + def.src + FOOTER);
      const p = gl.createProgram();
      gl.attachShader(p, vs); gl.attachShader(p, fs);
      gl.bindAttribLocation(p, 0, "pos");
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      if (this.prog) gl.deleteProgram(this.prog);
      this.prog = p; this.id = id;
      this.u = {};
      for (const n of ["iTime", "iResolution", "iMouse", "iAudio", "uHue", "uIntensity"]) this.u[n] = gl.getUniformLocation(p, n);
      gl.useProgram(p);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      return true;
    }
    resize(w, h) {
      w = Math.max(2, Math.round(w)); h = Math.max(2, Math.round(h));
      if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    }
    render(time, mouse, audio, hue, intensity) {
      const gl = this.gl, u = this.u;
      if (!this.prog) return;
      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      gl.uniform1f(u.iTime, time);
      gl.uniform3f(u.iResolution, this.canvas.width, this.canvas.height, 1);
      gl.uniform2f(u.iMouse, mouse.x, 1 - mouse.y);
      gl.uniform4f(u.iAudio, audio.bass, audio.mid, audio.high, (audio.bass + audio.mid + audio.high) / 3);
      gl.uniform1f(u.uHue, hue);
      gl.uniform1f(u.uIntensity, intensity);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    destroy() {
      try { this.gl.getExtension("WEBGL_lose_context")?.loseContext(); } catch { }
    }
  }

  window.HIKARI_SHADERS = S;
  window.ShaderCanvas = ShaderCanvas;
})();
