// Small original illustrations for the "Qu'est-ce qui te plaît ?" mood cards (240×90, drawn over the card's gradient).
// The name sits bottom-left, so each scene keeps its subject in the middle and on the right.
window.THEME_ART = (() => {
  const svg = (body, defs = "") =>
    `<svg class="theme-art" viewBox="0 0 240 90" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><defs>${defs}</defs>${body}</svg>`;
  // deterministic scatter, so the cards look the same each time
  const rnd = (seed) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const stars = (n, seed, color = "#fff", maxY = 60) => {
    const r = rnd(seed); let s = "";
    for (let i = 0; i < n; i++) s += `<circle cx="${(r() * 240).toFixed(1)}" cy="${(r() * maxY).toFixed(1)}" r="${(0.4 + r() * 0.9).toFixed(2)}" fill="${color}" opacity="${(0.4 + r() * 0.6).toFixed(2)}"/>`;
    return s;
  };
  const sparkle = (x, y, s, c = "#fff", o = 1) =>
    `<path d="M${x} ${y - s}C${x + s * .15} ${y - s * .15} ${x + s * .15} ${y - s * .15} ${x + s} ${y}C${x + s * .15} ${y + s * .15} ${x + s * .15} ${y + s * .15} ${x} ${y + s}C${x - s * .15} ${y + s * .15} ${x - s * .15} ${y + s * .15} ${x - s} ${y}C${x - s * .15} ${y - s * .15} ${x - s * .15} ${y - s * .15} ${x} ${y - s}Z" fill="${c}" opacity="${o}"/>`;
  const petal = (x, y, rot, c = "#fff", o = .9, k = 1) =>
    `<path transform="translate(${x} ${y}) rotate(${rot}) scale(${k})" d="M0 -4C3 -4 4 -1 0 4C-4 -1 -3 -4 0 -4Z" fill="${c}" opacity="${o}"/>`;
  const windows = (x0, y0, w, h, seed, on, off = "none", cols = 3, rows = 6) => {
    const r = rnd(seed); let s = "";
    const cw = w / cols, rh = h / rows;
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
      const lit = r() < .55;
      if (!lit && off === "none") continue;
      s += `<rect x="${(x0 + i * cw + cw * .25).toFixed(1)}" y="${(y0 + j * rh + rh * .25).toFixed(1)}" width="${(cw * .5).toFixed(1)}" height="${(rh * .45).toFixed(1)}" fill="${lit ? on : off}"/>`;
    }
    return s;
  };

  return {
    anime: svg(
      `${stars(14, 7, "#fff", 50)}
       <circle cx="190" cy="22" r="40" fill="url(#an-glow)"/>
       <g transform="translate(176 40)">
         <path d="M-46 0C-30 -24 30 -24 46 0C30 20 -30 20 -46 0Z" fill="#fff" opacity=".95"/>
         <circle r="17" fill="url(#an-iris)"/>
         <circle r="8" fill="#1e1036"/>
         <ellipse cx="-6" cy="-7" rx="5" ry="4" fill="#fff"/>
         <circle cx="6" cy="6" r="2.2" fill="#fff" opacity=".9"/>
         <path d="M-50 -2C-32 -30 32 -30 50 -2" fill="none" stroke="#2a0f3d" stroke-width="4.5" stroke-linecap="round"/>
         <path d="M38 -14L52 -20M44 -8L58 -10M-38 -14L-50 -22" stroke="#2a0f3d" stroke-width="3" stroke-linecap="round"/>
       </g>
       ${sparkle(110, 18, 6)}${sparkle(226, 64, 4, "#fde7f3")}${sparkle(128, 60, 3)}
       ${petal(96, 40, 30, "#ffd1e8")}${petal(140, 78, -20, "#ffd1e8", .8)}${petal(232, 30, 60, "#ffd1e8")}`,
      `<radialGradient id="an-glow"><stop offset="0" stop-color="#fff" stop-opacity=".45"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
       <radialGradient id="an-iris" cx=".5" cy=".35"><stop offset="0" stop-color="#f9a8d4"/><stop offset=".6" stop-color="#a855f7"/><stop offset="1" stop-color="#4c1d95"/></radialGradient>`),

    rain: svg(
      `<circle cx="178" cy="56" r="34" fill="url(#rn-lamp)"/>
       <g fill="#0b1433" opacity=".9">
         <rect x="100" y="38" width="22" height="52"/><rect x="124" y="26" width="18" height="64"/><rect x="144" y="44" width="26" height="46"/>
         <rect x="200" y="30" width="20" height="60"/><rect x="222" y="48" width="18" height="42"/>
       </g>
       ${windows(124, 30, 18, 50, 3, "#fcd34d", "none", 2, 6)}${windows(200, 34, 20, 50, 5, "#fcd34d", "none", 2, 6)}
       <rect x="176" y="40" width="2.5" height="50" fill="#0b1433"/><path d="M170 40h15l-3 5h-9z" fill="#0b1433"/><circle cx="177.5" cy="46" r="3" fill="#fde68a"/>
       <g stroke="#bfdbfe" stroke-linecap="round" opacity=".7">
         ${(() => { const r = rnd(11); let s = ""; for (let i = 0; i < 46; i++) { const x = r() * 260, y = r() * 90, l = 6 + r() * 8; s += `<line x1="${x.toFixed(1)}" y1="${y.toFixed(1)}" x2="${(x - l * .3).toFixed(1)}" y2="${(y + l).toFixed(1)}" stroke-width="${(0.6 + r() * .6).toFixed(2)}"/>`; } return s; })()}
       </g>
       <ellipse cx="160" cy="88" rx="80" ry="4" fill="#93c5fd" opacity=".18"/>`,
      `<radialGradient id="rn-lamp"><stop offset="0" stop-color="#fde68a" stop-opacity=".55"/><stop offset="1" stop-color="#fde68a" stop-opacity="0"/></radialGradient>`),

    nature: svg(
      `<circle cx="196" cy="20" r="11" fill="#fef9c3"/><circle cx="196" cy="20" r="20" fill="#fef9c3" opacity=".25"/>
       <path d="M0 62C50 44 90 54 130 50C170 46 200 36 240 44V90H0Z" fill="#166534" opacity=".55"/>
       <path d="M0 74C60 60 110 70 160 62C200 56 220 60 240 58V90H0Z" fill="#14532d"/>
       ${[[118, 60, 1], [136, 54, 1.3], [158, 58, .9], [206, 50, 1.4], [226, 54, 1.1], [182, 56, 1]].map(([x, y, k]) =>
        `<g transform="translate(${x} ${y}) scale(${k})"><rect x="-1.2" y="0" width="2.4" height="8" fill="#3f2a14"/><path d="M0 -20L9 -4H-9Z" fill="#15803d"/><path d="M0 -14L11 4H-11Z" fill="#166534"/></g>`).join("")}
       <path d="M150 30q4 -3 8 0q4 -3 8 0" fill="none" stroke="#052e16" stroke-width="1.2" stroke-linecap="round"/>
       <path d="M170 22q3 -2 6 0q3 -2 6 0" fill="none" stroke="#052e16" stroke-width="1" stroke-linecap="round"/>`),

    cyberpunk: svg(
      `<circle cx="180" cy="30" r="18" fill="url(#cp-sun)"/>
       ${[0, 1, 2, 3].map((i) => `<rect x="160" y="${26 + i * 5}" width="40" height="1.6" fill="#7e22ce" opacity=".8"/>`).join("")}
       <g fill="#1e0b3a">
         <rect x="96" y="30" width="16" height="44"/><rect x="114" y="18" width="14" height="56"/><path d="M121 6v12" stroke="#1e0b3a" stroke-width="1.5"/>
         <rect x="130" y="36" width="20" height="38"/><rect x="204" y="24" width="16" height="50"/><rect x="222" y="34" width="18" height="40"/>
       </g>
       ${windows(114, 22, 14, 48, 21, "#22d3ee", "none", 2, 8)}${windows(204, 28, 16, 44, 23, "#f0abfc", "none", 2, 7)}${windows(96, 34, 16, 36, 29, "#f0abfc", "none", 2, 6)}
       <rect x="132" y="42" width="16" height="5" rx="1" fill="#f0abfc"/><rect x="206" y="30" width="3" height="18" fill="#22d3ee"/>
       <path d="M80 74H240V90H80Z" fill="#12052a"/>
       <g stroke="#e879f9" stroke-width=".8" opacity=".75">
         <line x1="80" y1="74" x2="240" y2="74"/><line x1="80" y1="79" x2="240" y2="79"/><line x1="80" y1="86" x2="240" y2="86"/>
         ${[-80, -40, 0, 40, 80, 120].map((d) => `<line x1="${170 + d * .4}" y1="74" x2="${170 + d * 1.4}" y2="90"/>`).join("")}
       </g>`,
      `<linearGradient id="cp-sun" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fde047"/><stop offset="1" stop-color="#ec4899"/></linearGradient>`),

    space: svg(
      `${stars(60, 41, "#fff", 90)}
       <circle cx="180" cy="44" r="26" fill="url(#sp-pl)"/>
       <ellipse cx="180" cy="44" rx="46" ry="9" fill="none" stroke="#c7d2fe" stroke-width="2.5" opacity=".85" transform="rotate(-14 180 44)"/>
       <path d="M154 40a26 26 0 0 1 52 0" fill="url(#sp-pl)" transform="rotate(-14 180 44)"/>
       <circle cx="226" cy="14" r="5" fill="#fca5a5"/><circle cx="224.5" cy="12.5" r="1.4" fill="#fff" opacity=".6"/>
       ${sparkle(126, 22, 4)}${sparkle(214, 74, 3, "#c7d2fe")}
       <path d="M100 70l26 -9" stroke="#fff" stroke-width="1" stroke-linecap="round" opacity=".7"/>`,
      `<radialGradient id="sp-pl" cx=".35" cy=".3"><stop offset="0" stop-color="#a5b4fc"/><stop offset=".55" stop-color="#6366f1"/><stop offset="1" stop-color="#1e1b4b"/></radialGradient>`),

    "night city": svg(
      `${stars(18, 53, "#fff", 30)}
       <circle cx="208" cy="16" r="8" fill="#fef3c7"/><circle cx="212" cy="13" r="7" fill="#25205a"/>
       <g fill="#120f2e">
         <rect x="90" y="40" width="18" height="50"/><rect x="110" y="26" width="16" height="64"/><rect x="128" y="34" width="22" height="56"/>
         <rect x="152" y="18" width="16" height="72"/><path d="M160 6l3 12h-6z"/><rect x="170" y="38" width="20" height="52"/>
         <rect x="192" y="30" width="18" height="60"/><rect x="212" y="44" width="28" height="46"/>
       </g>
       ${windows(110, 30, 16, 56, 61, "#fbbf24", "none", 2, 9)}${windows(152, 22, 16, 64, 67, "#fde68a", "none", 2, 10)}
       ${windows(192, 34, 18, 52, 71, "#fbbf24", "none", 2, 8)}${windows(128, 38, 22, 48, 73, "#fde68a", "none", 3, 7)}
       ${windows(212, 48, 28, 38, 79, "#fbbf24", "none", 3, 5)}${windows(90, 44, 18, 42, 83, "#fde68a", "none", 2, 6)}`),

    ocean: svg(
      `<circle cx="188" cy="26" r="12" fill="#fefce8"/><circle cx="188" cy="26" r="22" fill="#fefce8" opacity=".22"/>
       <path d="M0 48H240V90H0Z" fill="#0369a1" opacity=".55"/>
       <path d="M0 52q15 -5 30 0t30 0t30 0t30 0t30 0t30 0t30 0t30 0V90H0Z" fill="#075985"/>
       <path d="M0 64q20 -6 40 0t40 0t40 0t40 0t40 0t40 0V90H0Z" fill="#0c4a6e"/>
       <path d="M0 76q15 -5 30 0t30 0t30 0t30 0t30 0t30 0t30 0t30 0V90H0Z" fill="#082f49"/>
       <g fill="#fefce8" opacity=".7"><rect x="176" y="54" width="24" height="1.6" rx=".8"/><rect x="180" y="58" width="16" height="1.4" rx=".7"/><rect x="183" y="62" width="10" height="1.2" rx=".6"/></g>
       <path d="M132 62c2 -8 8 -12 10 -16c1 4 -2 8 -3 10c4 -2 9 -1 12 2c-6 0 -11 2 -14 6z" fill="#082f49"/>
       <path d="M150 34q3 -2 6 0q3 -2 6 0" fill="none" stroke="#0c4a6e" stroke-width="1" stroke-linecap="round"/>`),

    fantasy: svg(
      `${stars(16, 97, "#fff", 60)}
       <path d="M140 56C150 50 210 50 222 56C214 66 200 82 182 86C166 80 150 66 140 56Z" fill="#3b0764" opacity=".85"/>
       <path d="M146 56h70" stroke="#14b8a6" stroke-width="3" stroke-linecap="round"/>
       <g fill="#ede9fe">
         <rect x="160" y="30" width="10" height="26"/><path d="M158 30l7 -12l7 12z" fill="#7c3aed"/>
         <rect x="190" y="26" width="10" height="30"/><path d="M188 26l7 -14l7 14z" fill="#7c3aed"/>
         <rect x="170" y="38" width="20" height="18"/><path d="M170 38h20l-10 -10z" fill="#7c3aed"/>
         <rect x="177" y="46" width="6" height="10" rx="3" fill="#3b0764"/>
       </g>
       <circle cx="165" cy="36" r="1.4" fill="#fbbf24"/><circle cx="195" cy="33" r="1.4" fill="#fbbf24"/>
       <path d="M200 12l-3 5h6z" fill="none"/>
       ${sparkle(120, 30, 5, "#99f6e4")}${sparkle(228, 22, 4)}${sparkle(132, 74, 3, "#e9d5ff")}${sparkle(212, 80, 2.5, "#99f6e4")}
       <path d="M114 18q-4 -4 0 -8q4 4 0 8z" fill="#99f6e4" opacity=".6"/>`),

    games: svg(
      `<g transform="translate(176 46) rotate(-8)">
         <path d="M-38 -14C-30 -20 -14 -16 -8 -16H8C14 -16 30 -20 38 -14C46 -6 48 18 40 22C32 26 24 12 16 10H-16C-24 12 -32 26 -40 22C-48 18 -46 -6 -38 -14Z" fill="#1f0a0a"/>
         <path d="M-26 -4h4v-4h4v4h4v4h-4v4h-4v-4h-4z" fill="#fca5a5"/>
         <circle cx="20" cy="-6" r="3" fill="#fde047"/><circle cx="27" cy="0" r="3" fill="#4ade80"/><circle cx="13" cy="0" r="3" fill="#60a5fa"/><circle cx="20" cy="6" r="3" fill="#f87171"/>
         <circle cx="-6" cy="8" r="4" fill="#3f1515"/><circle cx="6" cy="8" r="4" fill="#3f1515"/>
       </g>
       ${[[112, 18], [126, 18], [228, 14]].map(([x, y]) => `<g transform="translate(${x} ${y}) scale(1.4)" fill="#fecaca"><rect x="1" y="0" width="2" height="1"/><rect x="5" y="0" width="2" height="1"/><rect x="0" y="1" width="8" height="2"/><rect x="1" y="3" width="6" height="1"/><rect x="2" y="4" width="4" height="1"/><rect x="3" y="5" width="2" height="1"/></g>`).join("")}
       <g fill="#fde047" opacity=".9"><rect x="130" y="74" width="3" height="3"/><rect x="138" y="70" width="3" height="3"/><rect x="226" y="72" width="3" height="3"/></g>`),

    minimalist: svg(
      `<circle cx="176" cy="34" r="16" fill="#fff" opacity=".9"/>
       <line x1="60" y1="64" x2="240" y2="64" stroke="#374151" stroke-width="1.2" opacity=".55"/>
       <g transform="translate(206 64)" fill="#1f2937">
         <rect x="-0.8" y="-16" width="1.6" height="16"/><circle cx="0" cy="-20" r="7"/>
       </g>
       <rect x="120" y="70" width="40" height="1" fill="#374151" opacity=".25"/>`),

    sakura: svg(
      `<path d="M240 4C210 10 188 14 160 30C140 42 128 44 110 42" fill="none" stroke="#5b2a3c" stroke-width="3.4" stroke-linecap="round"/>
       <path d="M196 16C190 26 186 34 172 40" fill="none" stroke="#5b2a3c" stroke-width="2" stroke-linecap="round"/>
       <path d="M150 34C148 42 140 50 132 52" fill="none" stroke="#5b2a3c" stroke-width="1.6" stroke-linecap="round"/>
       ${[[226, 8, 1.1], [208, 14, 1], [186, 20, 1.2], [168, 28, .9], [174, 42, 1.1], [150, 36, 1], [132, 50, .9], [116, 42, .8], [196, 26, .8], [140, 38, .7]].map(([x, y, k]) =>
        `<g transform="translate(${x} ${y}) scale(${k})">${[0, 72, 144, 216, 288].map((a) => `<ellipse cx="0" cy="-4" rx="3" ry="4.2" fill="#fff" opacity=".95" transform="rotate(${a})"/>`).join("")}<circle r="1.6" fill="#f472b6"/></g>`).join("")}
       ${petal(120, 70, 20, "#fff", .85)}${petal(160, 64, -30, "#fff", .8, 1.2)}${petal(214, 58, 50, "#fff", .85)}${petal(196, 80, 10, "#fff", .7)}${petal(100, 22, 80, "#fff", .7)}`),

    mountains: svg(
      `<circle cx="120" cy="20" r="8" fill="#fff" opacity=".8"/>
       <path d="M90 90L150 26L176 50L200 22L250 90Z" fill="#475569"/>
       <path d="M150 26L140 37L146 36L152 40L158 34L163 37Z" fill="#f8fafc"/>
       <path d="M200 22L190 33L196 32L202 36L208 31L212 34Z" fill="#f8fafc"/>
       <path d="M60 90L130 50L170 72L210 46L250 70V90Z" fill="#334155"/>
       <path d="M40 90C100 74 150 82 240 76V90Z" fill="#1e293b"/>
       <path d="M180 40q3 -2 6 0q3 -2 6 0" fill="none" stroke="#1e293b" stroke-width="1" stroke-linecap="round"/>`),

    cars: svg(
      `<path d="M60 90L150 54H170L240 90Z" fill="#0b0f19"/>
       <g stroke="#fde68a" stroke-width="1.6" opacity=".55"><line x1="160" y1="60" x2="160" y2="64"/><line x1="160" y1="70" x2="160" y2="76"/><line x1="160" y1="82" x2="160" y2="90"/></g>
       <path d="M110 52L180 46" stroke="#fca5a5" stroke-width="10" opacity=".08" stroke-linecap="round"/>
       <g transform="translate(176 52)">
         <path d="M-44 10C-44 2 -38 -1 -30 -2L-18 -12C-12 -16 12 -16 20 -12L32 -3C40 -2 46 2 46 10V14H-44Z" fill="#dc2626"/>
         <path d="M-14 -10C-10 -12 10 -12 16 -10L24 -3H-22Z" fill="#1f2937"/>
         <path d="M-44 6h8v3h-8zM38 6h8v3h-8z" fill="#fef3c7"/>
         <circle cx="-26" cy="14" r="7" fill="#111827"/><circle cx="-26" cy="14" r="3" fill="#6b7280"/>
         <circle cx="28" cy="14" r="7" fill="#111827"/><circle cx="28" cy="14" r="3" fill="#6b7280"/>
         <path d="M-40 4H40" stroke="#fff" stroke-width=".8" opacity=".35"/>
       </g>
       <path d="M222 58l18 -4v8z" fill="#fef3c7" opacity=".25"/>`),

    lofi: svg(
      `<rect x="128" y="8" width="96" height="62" rx="4" fill="#2e1065" opacity=".5"/>
       <rect x="132" y="12" width="88" height="54" fill="url(#lf-sky)"/>
       <circle cx="196" cy="40" r="10" fill="#fde68a" opacity=".9"/>
       <g fill="#3b0764" opacity=".8"><rect x="136" y="46" width="12" height="20"/><rect x="150" y="38" width="10" height="28"/><rect x="204" y="44" width="14" height="22"/></g>
       <path d="M176 12V66M132 39H220" stroke="#2e1065" stroke-width="2.4"/>
       <rect x="120" y="66" width="120" height="6" fill="#2e1065"/>
       <g fill="#1e0b3a" transform="translate(150 66)">
         <path d="M0 0C-2 -8 2 -14 8 -14L10 -20L13 -14L17 -14L19 -20L21 -13C25 -10 25 -4 22 0Z"/>
         <path d="M22 -2C30 -2 32 -8 28 -12" fill="none" stroke="#1e0b3a" stroke-width="2" stroke-linecap="round"/>
       </g>
       <g transform="translate(214 66)"><path d="M-6 0h12l-2 -8h-8z" fill="#7c2d12"/><path d="M0 -8C-6 -14 -8 -20 -2 -22M0 -8C4 -16 10 -18 10 -12M0 -8C0 -16 -2 -20 2 -24" stroke="#16a34a" stroke-width="2.2" fill="none" stroke-linecap="round"/></g>
       <path d="M98 20q6 -6 0 -12M104 26q10 -8 0 -22" fill="none" stroke="#fff" stroke-width="1" opacity=".4" stroke-linecap="round"/>
       <g fill="#fff" opacity=".75"><path d="M110 40v-8l6 -2v8"/><circle cx="108.5" cy="40" r="2"/><circle cx="114.5" cy="38" r="2"/></g>`,
      `<linearGradient id="lf-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f472b6"/><stop offset="1" stop-color="#fb923c"/></linearGradient>`),

    sunset: svg(
      `<circle cx="178" cy="52" r="22" fill="url(#ss-sun)"/>
       <path d="M0 52H240V90H0Z" fill="#9d174d" opacity=".85"/>
       <g fill="#fdba74" opacity=".8"><rect x="160" y="56" width="36" height="1.8" rx=".9"/><rect x="164" y="61" width="28" height="1.6" rx=".8"/><rect x="169" y="66" width="18" height="1.4" rx=".7"/><rect x="173" y="71" width="10" height="1.2" rx=".6"/></g>
       <path d="M0 52H240" stroke="#fed7aa" stroke-width=".8" opacity=".6"/>
       <g fill="none" stroke="#4c0519" stroke-width="1.3" stroke-linecap="round"><path d="M126 24q4 -3 8 0q4 -3 8 0"/><path d="M144 16q3 -2 6 0q3 -2 6 0"/><path d="M216 26q3 -2 6 0q3 -2 6 0"/></g>
       <path d="M222 90V60M222 60c-8 -2 -14 2 -16 6M222 60c8 -4 14 -2 16 2M222 60c-4 -6 -10 -8 -14 -6M222 60c4 -8 10 -8 12 -6" stroke="#4c0519" stroke-width="2" fill="none" stroke-linecap="round"/>`,
      `<linearGradient id="ss-sun" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fef08a"/><stop offset="1" stop-color="#fb923c"/></linearGradient>`),

    dark: svg(
      `${stars(22, 131, "#a1a1aa", 60)}
       <circle cx="186" cy="28" r="13" fill="#e4e4e7" opacity=".85"/><circle cx="192" cy="24" r="12" fill="#232327"/>
       <path d="M240 6C222 14 214 24 212 40M214 26C204 24 196 28 190 36M226 14C232 22 232 30 228 36" fill="none" stroke="#09090b" stroke-width="2.6" stroke-linecap="round"/>
       <path d="M0 74C60 66 140 72 240 66V90H0Z" fill="#09090b"/>
       <path d="M80 70C120 64 170 70 240 62" stroke="#71717a" stroke-width="6" opacity=".12" fill="none" stroke-linecap="round"/>
       <g fill="#fafafa"><circle cx="146" cy="70" r="1.1"/><circle cx="151" cy="70" r="1.1"/></g>`),
  };
})();
