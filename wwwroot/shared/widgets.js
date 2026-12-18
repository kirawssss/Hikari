// Hikari — desktop widgets: registry, styles, live data and the runtime that draws them over a wallpaper.
(function () {
  "use strict";
  const HW = (window.HikariWidgets = {});

  // ======================================================================
  // helpers
  // ======================================================================
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const pad2 = (n) => String(n).padStart(2, "0");
  const uid = () => Math.random().toString(36).slice(2, 10);
  const num = (v, d = 0) => (typeof v === "number" && isFinite(v) ? v : d);
  function hexA(c, a = 1) {
    if (!c) return `rgba(0,0,0,${a})`;
    let m = /^#([0-9a-f]{3})$/i.exec(c);
    if (m) c = "#" + m[1].split("").map((x) => x + x).join("");
    m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(c);
    if (!m) return c;
    const n = parseInt(m[1], 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  }
  const fmtBytes = (b) => { b = num(b); if (b < 1024) return Math.round(b) + " o/s"; const u = ["Ko", "Mo", "Go"]; let i = -1; do { b /= 1024; i++; } while (b >= 1024 && i < 2); return (b >= 100 ? b.toFixed(0) : b.toFixed(1)).replace(".", ",") + " " + u[i] + "/s"; };
  const fmtDur = (s) => { s = Math.max(0, Math.floor(num(s))); const m = Math.floor(s / 60); return m + ":" + pad2(s % 60); };
  HW.util = { esc, clamp, hexA, uid, fmtBytes };

  // Small stroke icons used inside widgets (24×24).
  const IC = {
    play: '<path d="M8 5.5v13l10.5-6.5z" fill="currentColor" stroke="none"/>',
    pause: '<path d="M8.5 5.5v13M15.5 5.5v13" stroke-width="3"/>',
    next: '<path d="M6 6l9 6-9 6z" fill="currentColor" stroke="none"/><path d="M18 6v12" stroke-width="2.4"/>',
    prev: '<path d="M18 6l-9 6 9 6z" fill="currentColor" stroke="none"/><path d="M6 6v12" stroke-width="2.4"/>',
    vol: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M15.5 9a4.5 4.5 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11"/>',
    mute: '<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>',
    plus: '<path d="M12 5v14M5 12h14"/>', minus: '<path d="M5 12h14"/>',
    headphones: '<path d="M4 15v-3a8 8 0 0 1 16 0v3"/><rect x="3" y="14" width="4.5" height="6.5" rx="1.8"/><rect x="16.5" y="14" width="4.5" height="6.5" rx="1.8"/>',
    speaker: '<rect x="5" y="3" width="14" height="18" rx="3"/><circle cx="12" cy="14.5" r="3.2"/><circle cx="12" cy="7.5" r="1"/>',
    hdmi: '<rect x="3" y="5" width="18" height="11" rx="2"/><path d="M8 20h8M12 16v4"/>',
    cpu: '<rect x="6" y="6" width="12" height="12" rx="2"/><rect x="9.5" y="9.5" width="5" height="5" rx="1"/><path d="M9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3"/>',
    gpu: '<rect x="2.5" y="6.5" width="19" height="11" rx="2"/><circle cx="9" cy="12" r="3"/><circle cx="16" cy="12" r="2"/><path d="M5 17.5v2"/>',
    ram: '<rect x="3" y="7" width="18" height="10" rx="1.5"/><path d="M7 10v4M11 10v4M15 10v4M6 17v2.5M18 17v2.5"/>',
    temp: '<path d="M10 14.5V5a2 2 0 0 1 4 0v9.5a4 4 0 1 1-4 0z"/><path d="M12 9v7"/>',
    fan: '<circle cx="12" cy="12" r="2"/><path d="M12 10c0-5 4-7 6-5s-1 5-4 6M14 12c5 0 7 4 5 6s-5-1-6-4M12 14c0 5-4 7-6 5s1-5 4-6M10 12c-5 0-7-4-5-6s5 1 6 4"/>',
    power: '<path d="M13 2.5L5 13.5h6l-1 8 8-11h-6z"/>',
    down: '<path d="M12 4v15M6 13l6 6 6-6"/>', up: '<path d="M12 20V5M6 11l6-6 6 6"/>',
    disk: '<ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
    heart: '<path d="M12 20s-7.5-4.6-9.2-9.3C1.7 7.5 3.9 4.5 7.1 4.5c2 0 3.5 1.1 4.9 2.9 1.4-1.8 2.9-2.9 4.9-2.9 3.2 0 5.4 3 4.3 6.2C19.5 15.4 12 20 12 20z"/>',
    shuffle: '<path d="M16 4h4v4M4 18l16-14M16 20h4v-4M14.5 14.5L20 20M4 6l5 5"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
    open: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M3 9h18"/>',
    reset: '<path d="M4 12a8 8 0 1 0 2.5-5.8L4 8.5M4 4v4.5h4.5"/>',
    skip: '<path d="M5 5l7 7-7 7M13 5l7 7-7 7"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    music: '<path d="M9 18V5.5l11-2V16"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>',
    folder: '<path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H9l2 2.5h7.5A2.5 2.5 0 0 1 21 10v7.5a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 17.5z"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z"/>',
    gamepad: '<rect x="2.5" y="7" width="19" height="11" rx="5.5"/><path d="M7 11v3M5.5 12.5h3"/><circle cx="15.5" cy="11.5" r="1"/><circle cx="18" cy="13.5" r="1"/>',
    code: '<path d="M8.5 7L3.5 12l5 5M15.5 7l5 5-5 5"/>',
    terminal: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M7 9l3 3-3 3M12.5 15H17"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3.5 7l8.5 6 8.5-6"/>',
    chat: '<path d="M4 5h16v11H9l-5 4z"/>',
    image: '<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="9.5" r="1.8"/><path d="M21 16l-5-5-9 9"/>',
    film: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>',
    download: '<path d="M12 4v11M7 10.5l5 5 5-5M5 20h14"/>',
    star: '<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z"/>',
    home: '<path d="M4 11l8-7 8 7v8.5a1.5 1.5 0 0 1-1.5 1.5H14v-6h-4v6H5.5A1.5 1.5 0 0 1 4 19.5z"/>',
    cloud: '<path d="M7 18h10a4 4 0 0 0 .5-7.97A6 6 0 0 0 6.1 9.5 4.25 4.25 0 0 0 7 18z"/>',
    book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5zM4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5"/>',
    camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
    sparkles: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8"/>',
    drop: '<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/>',
    wind: '<path d="M3 9h11a3 3 0 1 0-3-3M3 15h15a3 3 0 1 1-3 3"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
    minus: '<path d="M5 12h14"/>',
    up: '<path d="M6 15l6-6 6 6"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    wave: '<path d="M2 12c2.5-5 4.5-5 7 0s4.5 5 7 0 4.5-5 6 0"/>',
    link: '<path d="M10 14a4.5 4.5 0 0 0 6.4 0l3.2-3.2a4.5 4.5 0 0 0-6.4-6.4l-1.4 1.4"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3.2 3.2a4.5 4.5 0 0 0 6.4 6.4l1.4-1.4"/>',
  };
  const ico = (n, cls = "") => `<svg class="wi ${cls}" viewBox="0 0 24 24" aria-hidden="true">${IC[n] || ""}</svg>`;
  HW.icons = IC;
  HW.ico = ico;

  // ======================================================================
  // fonts (Google Fonts, loaded on demand) + Windows fonts
  // ======================================================================
  const FONTS = [
    ["Moderne", ["Outfit", "wght@100..900"], ["Inter", "wght@100..900"], ["Poppins", "wght@300;400;600;700;800"], ["Montserrat", "wght@100..900"], ["Space Grotesk", "wght@300..700"], ["Syne", "wght@400..800"], ["Unbounded", "wght@200..900"], ["Fredoka", "wght@300..700"], ["Comfortaa", "wght@300..700"]],
    ["Affiche", ["Bebas Neue"], ["Anton"], ["Archivo Black"], ["Bungee"], ["Righteous"], ["Rubik Mono One"], ["Dela Gothic One"]],
    ["Néon & futur", ["Orbitron", "wght@400..900"], ["Audiowide"], ["Michroma"], ["Tilt Neon"], ["Monoton"], ["Nabla"], ["Rubik Glitch"]],
    ["Rétro & pixel", ["Press Start 2P"], ["VT323"], ["Silkscreen", "wght@400;700"], ["Share Tech Mono"], ["JetBrains Mono", "wght@100..800"], ["Major Mono Display"]],
    ["Manuscrit", ["Caveat", "wght@400..700"], ["Pacifico"], ["Permanent Marker"], ["Shadows Into Light"], ["Dancing Script", "wght@400..700"]],
    ["Élégant", ["Playfair Display", "wght@400..900"], ["Cinzel", "wght@400..900"], ["DM Serif Display"], ["Cormorant Garamond", "wght@300;400;600;700"]],
    ["Japonais", ["Noto Sans JP", "wght@100..900"], ["Zen Maru Gothic", "wght@300;400;500;700;900"], ["M PLUS Rounded 1c", "wght@300;400;500;700;800"], ["Shippori Mincho", "wght@400;500;600;700;800"], ["Yusei Magic"], ["Reggae One"], ["RocknRoll One"], ["Rampart One"], ["Mochiy Pop One"], ["Kaisei Decol", "wght@400;500;700"]],
    ["Windows", ["Segoe UI Variable Display", null], ["Bahnschrift", null], ["Cascadia Code", null], ["Consolas", null], ["Georgia", null], ["Impact", null], ["Yu Gothic UI", null]],
  ];
  const FONT_SPEC = {};
  for (const [, ...list] of FONTS) for (const [n, spec] of list) FONT_SPEC[n] = spec === undefined ? "" : spec;
  HW.FONTS = FONTS;
  const loaded = new Set();
  HW.loadFont = function (name) {
    if (!name || loaded.has(name)) return;
    loaded.add(name);
    const spec = FONT_SPEC[name];
    if (spec === null) return; // installed on Windows
    if (spec === undefined && !/^[\w ]+$/.test(name)) return;
    const l = document.createElement("link");
    l.rel = "stylesheet";
    l.href = "https://fonts.googleapis.com/css2?family=" + name.trim().replace(/ /g, "+") + (spec ? ":" + spec : "") + "&display=swap";
    document.head.appendChild(l);
  };
  const fontStack = (f) => `"${String(f || "Outfit").replace(/"/g, "")}", "Segoe UI Variable Display", "Segoe UI", "Yu Gothic UI", system-ui, sans-serif`;

  // ======================================================================
  // time & calendar helpers
  // ======================================================================
  const DAYS = (window.HIKARI_DATES && HIKARI_DATES.days) || ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
  const MONTHS = (window.HIKARI_DATES && HIKARI_DATES.months) || ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
  const JP_DAYS = ["日曜日", "月曜日", "火曜日", "水曜日", "木曜日", "金曜日", "土曜日"];
  const fmtCache = {};
  function tparts(tz) {
    const d = new Date();
    if (tz) {
      try {
        const f = (fmtCache[tz] ||= new Intl.DateTimeFormat("en-GB", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric", weekday: "short" }));
        const o = {};
        for (const p of f.formatToParts(d)) o[p.type] = p.value;
        const wd = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(o.weekday);
        return { h: +o.hour % 24, m: +o.minute, s: +o.second, ms: d.getMilliseconds(), Y: +o.year, M: +o.month - 1, D: +o.day, wd, d };
      } catch { /* bad zone: fall back to local */ }
    }
    return { h: d.getHours(), m: d.getMinutes(), s: d.getSeconds(), ms: d.getMilliseconds(), Y: d.getFullYear(), M: d.getMonth(), D: d.getDate(), wd: d.getDay(), d };
  }
  const KJ = ["〇", "一", "二", "三", "四", "五", "六", "七", "八", "九"];
  function kanji(n) {
    if (n < 10) return KJ[n];
    const t = Math.floor(n / 10), u = n % 10;
    return (t > 1 ? KJ[t] : "") + "十" + (u ? KJ[u] : "");
  }
  const FR = ["zéro", "une", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf", "dix", "onze", "douze", "treize", "quatorze", "quinze", "seize"];
  function frNum(n, fem = false) {
    if (n === 1) return fem ? "une" : "un";
    if (n < 17) return FR[n];
    if (n < 20) return "dix-" + FR[n - 10];
    const T = ["", "", "vingt", "trente", "quarante", "cinquante"];
    const t = Math.floor(n / 10), u = n % 10;
    if (!u) return T[t];
    if (u === 1) return T[t] + " et " + (fem ? "une" : "un");
    return T[t] + "-" + FR[u];
  }
  function frHour(h) {
    if (h === 0) return "minuit";
    if (h === 12) return "midi";
    return frNum(h, true) + (h === 1 ? " heure" : " heures");
  }
  function frWords(h, m) {
    if (m === 0) return ["Il est", frHour(h), h === 0 || h === 12 ? "" : "pile"];
    if (m === 15) return ["Il est", frHour(h), "et quart"];
    if (m === 30) return ["Il est", frHour(h), h === 0 || h === 12 ? "et demie" : "et demie"];
    if (m === 45) return ["Il est", frHour((h + 1) % 24), "moins le quart"];
    if (m > 45) return ["Il est", frHour((h + 1) % 24), "moins " + frNum(60 - m)];
    return ["Il est", frHour(h), frNum(m)];
  }
  const greetFr = (h) => (h >= 5 && h < 12 ? "Bonjour" : h < 18 && h >= 12 ? "Bon après-midi" : h >= 18 && h < 22 ? "Bonsoir" : "Bonne nuit");
  const greetJp = (h) => (h >= 5 && h < 11 ? "おはよう" : h >= 11 && h < 18 ? "こんにちは" : h >= 18 && h < 23 ? "こんばんは" : "おやすみ");
  const hm = (t, p) => { const h = p.h24 === false ? ((t.h + 11) % 12) + 1 : t.h; return { H: p.h24 === false ? String(h) : pad2(h), M: pad2(t.m), S: pad2(t.s), ap: t.h < 12 ? "AM" : "PM" }; };
  const dateLine = (t) => `${DAYS[t.wd]} ${t.D} ${MONTHS[t.M]}`;

  const MOON_NAMES = ["Nouvelle lune", "Premier croissant", "Premier quartier", "Gibbeuse croissante", "Pleine lune", "Gibbeuse décroissante", "Dernier quartier", "Dernier croissant"];
  function moonPhase(date = new Date()) {
    const P = 29.530588853, ref = Date.UTC(2000, 0, 6, 18, 14);
    const age = ((((date.getTime() - ref) / 86400000) % P) + P) % P;
    const f = age / P;
    return { age, f, illum: (1 - Math.cos(2 * Math.PI * f)) / 2, name: MOON_NAMES[Math.floor(((f * 8) + 0.5)) % 8] };
  }
  function moonPath(f, r = 50) {
    const k = Math.cos(2 * Math.PI * f), wax = f < 0.5;
    return `M0,${-r} A${r},${r} 0 0 ${wax ? 1 : 0} 0,${r} A${(r * Math.abs(k)).toFixed(2)},${r} 0 0 ${(k > 0) === wax ? 0 : 1} 0,${-r} Z`;
  }

  // ======================================================================
  // built-in content
  // ======================================================================
  const WORDS = [
    ["光", "ひかり", "hikari", "lumière"], ["桜", "さくら", "sakura", "cerisier en fleurs"], ["夢", "ゆめ", "yume", "rêve"], ["空", "そら", "sora", "ciel"],
    ["月", "つき", "tsuki", "lune"], ["星", "ほし", "hoshi", "étoile"], ["風", "かぜ", "kaze", "vent"], ["雨", "あめ", "ame", "pluie"],
    ["雪", "ゆき", "yuki", "neige"], ["花火", "はなび", "hanabi", "feu d'artifice"], ["海", "うみ", "umi", "mer"], ["森", "もり", "mori", "forêt"],
    ["猫", "ねこ", "neko", "chat"], ["友達", "ともだち", "tomodachi", "ami"], ["心", "こころ", "kokoro", "cœur, esprit"], ["勇気", "ゆうき", "yūki", "courage"],
    ["希望", "きぼう", "kibō", "espoir"], ["約束", "やくそく", "yakusoku", "promesse"], ["旅", "たび", "tabi", "voyage"], ["夜明け", "よあけ", "yoake", "aube"],
    ["夕焼け", "ゆうやけ", "yūyake", "coucher de soleil rougeoyant"], ["木漏れ日", "こもれび", "komorebi", "soleil filtrant à travers les feuilles"],
    ["一期一会", "いちごいちえ", "ichigo ichie", "une rencontre unique, à chérir"], ["生きがい", "いきがい", "ikigai", "raison d'être"],
    ["物の哀れ", "もののあわれ", "mono no aware", "douce mélancolie des choses éphémères"], ["侘寂", "わびさび", "wabi-sabi", "beauté de l'imparfait"],
    ["頑張って", "がんばって", "ganbatte", "courage, tu vas y arriver"], ["ありがとう", "ありがとう", "arigatō", "merci"], ["大丈夫", "だいじょうぶ", "daijōbu", "ça va aller"],
    ["静か", "しずか", "shizuka", "calme, silencieux"], ["音楽", "おんがく", "ongaku", "musique"], ["時間", "じかん", "jikan", "temps"], ["未来", "みらい", "mirai", "futur"],
    ["思い出", "おもいで", "omoide", "souvenir"], ["魔法", "まほう", "mahō", "magie"], ["龍", "りゅう", "ryū", "dragon"], ["狐", "きつね", "kitsune", "renard"],
    ["蛍", "ほたる", "hotaru", "luciole"], ["紅葉", "こうよう", "kōyō", "feuilles d'automne"], ["朝", "あさ", "asa", "matin"], ["夜", "よる", "yoru", "nuit"],
    ["ゲーム", "ゲーム", "gēmu", "jeu vidéo"], ["冒険", "ぼうけん", "bōken", "aventure"], ["永遠", "えいえん", "eien", "éternité"], ["笑顔", "えがお", "egao", "sourire"],
  ];
  const QUOTES = [
    ["七転び八起き", "Tombe sept fois, relève-toi huit.", "Proverbe japonais"],
    ["継続は力なり", "La persévérance est une force.", "Proverbe japonais"],
    ["猿も木から落ちる", "Même les singes tombent des arbres.", "Proverbe japonais"],
    ["花より団子", "Les dango avant les fleurs.", "Proverbe japonais"],
    ["急がば回れ", "Si tu es pressé, fais le détour.", "Proverbe japonais"],
    ["石の上にも三年", "Trois ans sur une pierre finissent par la réchauffer.", "Proverbe japonais"],
    ["千里の道も一歩から", "Un voyage de mille lieues commence par un pas.", "Lao Tseu"],
    ["雨降って地固まる", "Après la pluie, le sol se raffermit.", "Proverbe japonais"],
    ["案ずるより産むが易し", "Faire est plus facile que s'inquiéter.", "Proverbe japonais"],
    ["十人十色", "Dix personnes, dix couleurs.", "Proverbe japonais"],
    ["出る杭は打たれる", "Le clou qui dépasse appelle le marteau.", "Proverbe japonais"],
    ["井の中の蛙大海を知らず", "La grenouille du puits ne connaît pas l'océan.", "Proverbe japonais"],
    ["笑う門には福来る", "Le bonheur vient à la porte de ceux qui rient.", "Proverbe japonais"],
    ["塵も積もれば山となる", "La poussière accumulée devient montagne.", "Proverbe japonais"],
    ["明日は明日の風が吹く", "Demain soufflera le vent de demain.", "Proverbe japonais"],
    ["", "Le bonheur n'est pas une destination, c'est une façon de voyager.", "Margaret Lee Runbeck"],
    ["", "Ce n'est pas la montagne que nous conquérons, mais nous-mêmes.", "Edmund Hillary"],
    ["", "La simplicité est la sophistication suprême.", "Léonard de Vinci"],
    ["", "Celui qui déplace une montagne commence par déplacer de petites pierres.", "Confucius"],
    ["", "Il n'y a pas de chemin vers le bonheur. Le bonheur est le chemin.", "Bouddha"],
  ];

  // ======================================================================
  // weather
  // ======================================================================
  const WX = {
    0: "Ciel dégagé", 1: "Plutôt dégagé", 2: "Partiellement nuageux", 3: "Couvert", 45: "Brouillard", 48: "Brouillard givrant",
    51: "Bruine légère", 53: "Bruine", 55: "Bruine dense", 56: "Bruine verglaçante", 57: "Bruine verglaçante",
    61: "Pluie faible", 63: "Pluie", 65: "Forte pluie", 66: "Pluie verglaçante", 67: "Pluie verglaçante",
    71: "Neige faible", 73: "Neige", 75: "Forte neige", 77: "Grains de neige", 80: "Averses", 81: "Averses", 82: "Fortes averses",
    85: "Averses de neige", 86: "Averses de neige", 95: "Orage", 96: "Orage et grêle", 99: "Orage et grêle",
  };
  const wxKind = (c) => c === 0 ? "clear" : c <= 2 ? "partly" : c === 3 ? "cloudy" : c <= 48 ? "fog" : c <= 57 ? "drizzle" : c <= 67 || (c >= 80 && c <= 82) ? "rain" : c <= 77 || c === 85 || c === 86 ? "snow" : "thunder";
  const CLOUD = '<path class="cl" d="M7 18h10a4 4 0 0 0 .5-7.97A6 6 0 0 0 6.1 9.5 4.25 4.25 0 0 0 7 18z"/>';
  function wxIcon(code, day = true) {
    const k = wxKind(num(code));
    const sun = '<g class="sun"><circle cx="12" cy="12" r="4.2"/><g class="rays"><path d="M12 2.5v2.4M12 19.1v2.4M2.5 12h2.4M19.1 12h2.4M5.3 5.3l1.7 1.7M17 17l1.7 1.7M5.3 18.7L7 17M17 7l1.7-1.7"/></g></g>';
    const moon = '<g class="moon"><path d="M15.5 4.5a7.5 7.5 0 1 0 4 12.5A6.5 6.5 0 0 1 15.5 4.5z"/><circle class="tw" cx="6" cy="5.5" r=".6"/><circle class="tw t2" cx="19.5" cy="8" r=".5"/></g>';
    let inner = "";
    if (k === "clear") inner = day ? sun : moon;
    else if (k === "partly") inner = `<g transform="translate(4 -3) scale(.7)">${day ? sun : moon}</g><g class="drift">${CLOUD}</g>`;
    else if (k === "cloudy") inner = `<g class="drift" transform="translate(3 -3) scale(.75)" opacity=".55">${CLOUD}</g><g class="drift d2">${CLOUD}</g>`;
    else if (k === "fog") inner = '<g class="fog"><path d="M4 9h16M2.5 13h15M6 17h14"/></g>';
    else if (k === "rain" || k === "drizzle") inner = `<g transform="translate(0 -3)">${CLOUD}</g><g class="rain"><path d="M8 18l-1 3M12 18l-1 3M16 18l-1 3"/></g>`;
    else if (k === "snow") inner = `<g transform="translate(0 -3)">${CLOUD}</g><g class="snowf"><circle cx="8" cy="19" r=".9"/><circle cx="12" cy="20.5" r=".9"/><circle cx="16" cy="19" r=".9"/></g>`;
    else inner = `<g transform="translate(0 -3)">${CLOUD}</g><path class="bolt" d="M12.5 14l-2.5 4h3l-1.5 4"/>`;
    return `<svg class="wx wx-${k}" viewBox="0 0 24 24" aria-hidden="true">${inner}</svg>`;
  }

  // ======================================================================
  // style defaults (shared by every widget)
  // ======================================================================
  const SD = {
    font: "Outfit", weight: 600, italic: false, upper: false, spacing: 0, lineH: 1.15, align: "center", size: 1,
    color: "#ffffff", color2: "", gradAngle: 90, accent: "#c084fc", accentAuto: "none",
    tshadow: 0.35, stroke: 0, strokeColor: "#000000",
    bg: "none", bgColor: "#140a28", bgColor2: "#7c3aed", bgAlpha: 0.35, blur: 18, radius: 1.3, pad: 1.1,
    border: 1, borderColor: "#ffffff", borderAlpha: 0.16, shadow: 0.35,
    glow: 0, glowColor: "", opacity: 1, blend: "normal", hue: 0, tiltX: 0, tiltY: 0,
    anim: "none", animSpeed: 1, enter: "rise", beat: 0, parallax: 0, css: "", interactive: true,
  };
  HW.STYLE_DEFAULTS = SD;
  const GLASS = { bg: "glass", bgAlpha: 0.28 };

  // ======================================================================
  // widget registry
  // ======================================================================
  const T = {};
  HW.TYPES = T;
  HW.CATS = [
    ["time", "Heure & date"], ["music", "Musique"], ["sound", "Son"], ["pc", "PC"], ["sky", "Météo & ciel"],
    ["text", "Texte"], ["deco", "Déco & images"], ["tools", "Pratique"], ["adv", "Avancé"],
  ];
  const def = (type, o) => { o.type = type; o.defaults = o.defaults || {}; o.variants = o.variants || []; T[type] = o; };
  const variant = (inst) => inst.w.p.variant || (inst.def.variants[0] || {}).v;
  const P = (inst) => inst.w.p;
  const tzOptions = [["", "Heure locale"], ["Europe/Paris", "Paris"], ["Indian/Reunion", "La Réunion"], ["America/Martinique", "Martinique"], ["Asia/Tokyo", "Tokyo"], ["Asia/Seoul", "Séoul"], ["Asia/Shanghai", "Shanghai"], ["America/New_York", "New York"], ["America/Los_Angeles", "Los Angeles"], ["Europe/London", "Londres"], ["America/Montreal", "Montréal"], ["Africa/Dakar", "Dakar"], ["Australia/Sydney", "Sydney"], ["UTC", "UTC"]];

  // ---------- 7-segment and dot-matrix digits ----------
  const SEG = { 0: "abcdef", 1: "bc", 2: "abdeg", 3: "abcdg", 4: "bcfg", 5: "acdfg", 6: "acdefg", 7: "abc", 8: "abcdefg", 9: "abcdfg" };
  const SEGR = { a: [12, 2, 32, 8], g: [12, 46, 32, 8], d: [12, 90, 32, 8], f: [4, 8, 8, 38], b: [44, 8, 8, 38], e: [4, 54, 8, 38], c: [44, 54, 8, 38] };
  function seg7(str) {
    let x = 0, out = "";
    for (const ch of str) {
      if (ch === ":") { out += `<g transform="translate(${x} 0)"><circle cx="8" cy="34" r="4.5" class="on"/><circle cx="8" cy="68" r="4.5" class="on blink"/></g>`; x += 18; continue; }
      const on = SEG[ch] || "";
      out += `<g transform="translate(${x} 0)">` + Object.entries(SEGR).map(([k, [rx, ry, w, h]]) => `<rect x="${rx}" y="${ry}" width="${w}" height="${h}" rx="4" class="${on.includes(k) ? "on" : "off"}"/>`).join("") + "</g>";
      x += 62;
    }
    return `<svg class="seg7" viewBox="-6 0 ${x + 6} 100" style="width:${(x + 6) / 100 * 1.6}em"><g transform="skewX(-7)">${out}</g></svg>`;
  }
  const DOTS = {
    0: ["01110", "10001", "10011", "10101", "11001", "10001", "01110"], 1: ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
    2: ["01110", "10001", "00001", "00010", "00100", "01000", "11111"], 3: ["11111", "00010", "00100", "00010", "00001", "10001", "01110"],
    4: ["00010", "00110", "01010", "10010", "11111", "00010", "00010"], 5: ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
    6: ["00110", "01000", "10000", "11110", "10001", "10001", "01110"], 7: ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
    8: ["01110", "10001", "10001", "01110", "10001", "10001", "01110"], 9: ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
    ":": ["0", "0", "1", "0", "1", "0", "0"],
  };
  function dotMatrix(str) {
    let x = 0, out = "";
    for (const ch of str) {
      const g = DOTS[ch]; if (!g) continue;
      g.forEach((row, y) => [...row].forEach((b, i) => { out += `<circle cx="${x + i * 10 + 5}" cy="${y * 10 + 5}" r="3.6" class="${b === "1" ? "on" : "off"}"/>`; }));
      x += g[0].length * 10 + 8;
    }
    return `<svg class="dotm" viewBox="0 0 ${x - 8} 70" style="width:${(x - 8) / 70 * 1.6}em">${out}</svg>`;
  }

  // ---------- CLOCK ----------
  def("clock", {
    name: "Horloge", cat: "time", icon: "clock", desc: "12 styles : néon, LCD, flip, kanji, binaire…", every: 1000,
    variants: [
      { v: "minimal", label: "Minimal" },
      { v: "neon", label: "Néon", s: { font: "Tilt Neon", glow: 0.9, color: "#f5d0fe", glowColor: "#e879f9", weight: 400 } },
      { v: "outline", label: "Contour", s: { font: "Unbounded", weight: 800, stroke: 2.5, strokeColor: "#ffffff", color: "#ffffff00", tshadow: 0 } },
      { v: "split", label: "Fin & gras", s: { font: "Outfit" } },
      { v: "terminal", label: "Terminal", s: { font: "VT323", color: "#86efac", glow: 0.5, glowColor: "#22c55e", weight: 400 } },
      { v: "lcd", label: "LCD", s: { color: "#fda4af", glow: 0.6, glowColor: "#fb7185" } },
      { v: "dots", label: "Matrice", s: { color: "#fde68a", glow: 0.5, glowColor: "#f59e0b" } },
      { v: "flip", label: "Flip", s: { font: "Bebas Neue", weight: 400 } },
      { v: "stack", label: "Empilé", s: { font: "Anton", weight: 400, lineH: 0.88 } },
      { v: "kanji", label: "Kanji", s: { font: "Shippori Mincho", weight: 700 } },
      { v: "words", label: "En lettres", s: { font: "Playfair Display", weight: 600, align: "left" } },
      { v: "binary", label: "Binaire", s: { color: "#a5f3fc", glow: 0.4, glowColor: "#22d3ee" } },
      { v: "capsule", label: "Capsule", s: { font: "Outfit", weight: 500 } },
      { v: "sunset", label: "Rétro 80", s: { font: "Audiowide", weight: 400, color: "#fde047", color2: "#f472b6", gradAngle: 180, glow: 0.35, glowColor: "#f472b6" } },
    ],
    defaults: { variant: "minimal", h24: true, seconds: false, blink: true, date: false, tz: "", label: "", vertical: false },
    style: { weight: 300, tshadow: 0.45 },
    props: [
      { k: "variant", t: "variants" },
      { k: "seconds", l: "Afficher les secondes", t: "toggle" },
      { k: "h24", l: "Format 24 h", t: "toggle" },
      { k: "blink", l: "Deux-points qui clignotent", t: "toggle", show: (p) => !["words", "kanji", "binary"].includes(p.variant) },
      { k: "date", l: "Date en dessous", t: "toggle" },
      { k: "vertical", l: "Écriture verticale", t: "toggle", show: (p) => p.variant === "kanji" },
      { k: "tz", l: "Fuseau horaire", t: "select", o: tzOptions },
      { k: "label", l: "Légende", t: "text", ph: "ex. Tokyo, Maison…" },
    ],
    mount(inst) { inst.c.innerHTML = `<div class="ck"></div>${variant(inst) === "sunset" ? '<div class="grid80"></div>' : ""}${P(inst).label ? `<div class="sub cap gt">${esc(P(inst).label)}</div>` : ""}<div class="sub dt gt"></div>`; inst.st.last = ""; },
    tick(inst) {
      const p = P(inst), v = variant(inst), t = tparts(p.tz), x = hm(t, p);
      const box = inst.c.firstChild;
      const colon = `<span class="col ${p.blink && t.s % 2 ? "dim" : ""}">:</span>`;
      const sec = p.seconds;
      let html = "";
      if (v === "flip") return flipUpdate(inst, box, [x.H, x.M].concat(sec ? [x.S] : []), p.h24 === false ? x.ap : "");
      if (v === "minimal" || v === "neon" || v === "outline") html = `<span class="gt big">${x.H}${colon}${x.M}${sec ? `<small>${colon}${x.S}</small>` : ""}</span>${p.h24 === false ? `<span class="ap">${x.ap}</span>` : ""}`;
      else if (v === "split") html = `<span class="gt big"><b>${x.H}</b><i>${x.M}</i>${sec ? `<sup>${x.S}</sup>` : ""}</span>`;
      else if (v === "capsule") html = `<span class="cpl"><span class="gt big">${x.H}${colon}${x.M}${sec ? `<small>${colon}${x.S}</small>` : ""}${p.h24 === false ? `<span class="ap">${x.ap}</span>` : ""}</span><i style="--f:${((t.s + 1) / 60).toFixed(3)}"></i></span>`;
      else if (v === "sunset") html = `<span class="gt big">${x.H}${colon}${x.M}${sec ? `<small>${colon}${x.S}</small>` : ""}</span>`;
      else if (v === "terminal") html = `<span class="gt big">&gt; ${x.H}${colon}${x.M}${sec ? colon + x.S : ""}<span class="cur">█</span></span>`;
      else if (v === "lcd") html = seg7(x.H + ":" + x.M + (sec ? ":" + x.S : ""));
      else if (v === "dots") html = dotMatrix(x.H + ":" + x.M + (sec ? ":" + x.S : ""));
      else if (v === "stack") html = `<div class="gt big">${x.H}</div><div class="gt big">${x.M}</div>${sec ? `<div class="gt s">${x.S}</div>` : ""}`;
      else if (v === "kanji") html = `<span class="gt big ${p.vertical ? "vert" : ""}">${kanji(t.h)}<small>時</small>${kanji(t.m)}<small>分</small>${sec ? kanji(t.s) + "<small>秒</small>" : ""}</span>`;
      else if (v === "words") { const w = frWords(t.h, t.m); html = `<div class="gt l1">${w[0]}</div><div class="gt l2">${w[1]}</div>${w[2] ? `<div class="gt l3">${w[2]}</div>` : ""}`; }
      else if (v === "binary") {
        const cols = [x.H[0], x.H[1], x.M[0], x.M[1]].concat(sec ? [x.S[0], x.S[1]] : []).map(Number);
        html = `<div class="bin">${cols.map((n) => `<div>${[8, 4, 2, 1].map((b) => `<i class="${n & b ? "on" : ""}"></i>`).join("")}</div>`).join("")}</div>`;
      }
      if (html !== inst.st.last) { box.innerHTML = html; inst.st.last = html; }
      const dt = inst.c.querySelector(".dt");
      if (dt) { dt.style.display = p.date ? "" : "none"; if (p.date) dt.textContent = dateLine(t); }
    },
  });
  function flipUpdate(inst, box, groups, ap) {
    if (!inst.st.flip || inst.st.flip.length !== groups.length) {
      box.innerHTML = `<div class="flips">${groups.map(() => `<div class="flip"><span class="fv gt"></span><div class="leaf"><span class="gt"></span></div></div>`).join('<span class="fsep">:</span>')}${ap ? `<span class="ap">${ap}</span>` : ""}</div>`;
      inst.st.flip = groups.map(() => "");
    }
    const cards = box.querySelectorAll(".flip");
    groups.forEach((g, i) => {
      if (inst.st.flip[i] === g) return;
      const c = cards[i], old = inst.st.flip[i];
      c.querySelector(".fv").textContent = g;
      if (old) {
        const leaf = c.querySelector(".leaf");
        leaf.firstChild.textContent = old;
        leaf.classList.remove("go"); void leaf.offsetWidth; leaf.classList.add("go");
      }
      inst.st.flip[i] = g;
    });
    const dt = inst.c.querySelector(".dt");
    if (dt) { const p = P(inst); dt.style.display = p.date ? "" : "none"; if (p.date) dt.textContent = dateLine(tparts(p.tz)); }
  }

  // ---------- ANALOG ----------
  def("analog", {
    name: "Horloge à aiguilles", cat: "time", icon: "clock", desc: "Classique, néon, romaine, orbites…", every: 1000,
    variants: [{ v: "classic", label: "Classique" }, { v: "minimal", label: "Minimal" }, { v: "neon", label: "Néon", s: { glow: 0.8, glowColor: "#c084fc" } }, { v: "roman", label: "Romaine", s: { font: "Cinzel" } }, { v: "dots", label: "Points" }, { v: "orbit", label: "Orbites" }, { v: "bauhaus", label: "Bauhaus", s: { bg: "none" } }],
    defaults: { variant: "classic", seconds: true, smooth: true, numbers: "quarters", tz: "" },
    style: { ...GLASS, radius: 30, pad: 0.7 },
    props: [
      { k: "variant", t: "variants" },
      { k: "seconds", l: "Trotteuse", t: "toggle" },
      { k: "smooth", l: "Trotteuse fluide", t: "toggle", show: (p) => p.seconds },
      { k: "numbers", l: "Chiffres", t: "select", o: [["none", "Aucun"], ["quarters", "12 · 3 · 6 · 9"], ["all", "Tous"]], show: (p) => ["classic", "roman", "neon"].includes(p.variant) },
      { k: "tz", l: "Fuseau horaire", t: "select", o: tzOptions },
    ],
    frame: (p) => p.seconds && p.smooth,
    mount(inst) {
      const p = P(inst), v = variant(inst);
      let face = "";
      if (v === "orbit") face = `<circle r="88" class="trk"/><circle r="66" class="trk"/><circle r="44" class="trk"/>`;
      else if (v === "bauhaus") face = `<circle r="94" class="bh-face"/><circle cy="-74" r="7" class="bh-12"/><rect x="66" y="-4" width="16" height="8" rx="4" class="bh-3"/><path d="M-8 70 L8 70 L0 82 Z" class="bh-6"/><circle cx="-74" r="4" class="bh-9"/>`;
      else {
        for (let i = 0; i < 60; i++) {
          const a = (i / 60) * Math.PI * 2, big = i % 5 === 0;
          if (v === "dots") { if (big) face += `<circle cx="${(Math.sin(a) * 82).toFixed(1)}" cy="${(-Math.cos(a) * 82).toFixed(1)}" r="${i % 15 === 0 ? 5 : 3}" class="tk"/>`; continue; }
          if (v === "minimal" && !(i % 15 === 0)) continue;
          const r1 = big ? 78 : 84, r2 = 90;
          face += `<line x1="${(Math.sin(a) * r1).toFixed(1)}" y1="${(-Math.cos(a) * r1).toFixed(1)}" x2="${(Math.sin(a) * r2).toFixed(1)}" y2="${(-Math.cos(a) * r2).toFixed(1)}" class="${big ? "tk b" : "tk"}"/>`;
        }
        if (p.numbers !== "none" && ["classic", "roman", "neon"].includes(v)) {
          const R = ["XII", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI"];
          for (let i = 0; i < 12; i++) {
            if (p.numbers === "quarters" && i % 3) continue;
            const a = (i / 12) * Math.PI * 2;
            face += `<text x="${(Math.sin(a) * 62).toFixed(1)}" y="${(-Math.cos(a) * 62).toFixed(1)}" class="num">${v === "roman" ? R[i] : i || 12}</text>`;
          }
        }
      }
      const hands = v === "orbit"
        ? `<g class="hh"><circle cy="-44" r="9" class="acc"/></g><g class="mh"><circle cy="-66" r="7"/></g><g class="sh"><circle cy="-88" r="5" class="acc2"/></g>`
        : `<g class="hh"><line y1="10" y2="-46" class="h"/></g><g class="mh"><line y1="12" y2="-70" class="m"/></g>${p.seconds ? `<g class="sh"><line y1="18" y2="-80" class="s"/><circle r="4" class="acc"/></g>` : ""}<circle r="5.5" class="pin"/>`;
      inst.c.innerHTML = `<svg class="ana" viewBox="-100 -100 200 200">${face}${hands}</svg>`;
      inst.st.hh = inst.c.querySelector(".hh"); inst.st.mh = inst.c.querySelector(".mh"); inst.st.sh = inst.c.querySelector(".sh");
    },
    tick(inst) { this.frame2(inst); },
    frame2(inst) {
      const p = P(inst), t = tparts(p.tz);
      const s = t.s + (p.smooth ? t.ms / 1000 : 0), m = t.m + s / 60, hr = (t.h % 12) + m / 60;
      inst.st.hh.setAttribute("transform", `rotate(${(hr * 30).toFixed(2)})`);
      inst.st.mh.setAttribute("transform", `rotate(${(m * 6).toFixed(2)})`);
      if (inst.st.sh) inst.st.sh.setAttribute("transform", `rotate(${(s * 6).toFixed(2)})`);
    },
    onFrame(inst) { this.frame2(inst); },
  });

  // ---------- RINGS ----------
  const arc = (r, f) => { const c = 2 * Math.PI * r; return `stroke-dasharray="${(c * clamp(f, 0, 1)).toFixed(1)} ${c.toFixed(1)}"`; };
  def("rings", {
    name: "Horloge anneaux", cat: "time", icon: "clock", desc: "Heures, minutes et secondes en anneaux", every: 1000,
    variants: [{ v: "bold", label: "Épais" }, { v: "thin", label: "Fin" }, { v: "dual", label: "Double" }, { v: "glow", label: "Lumineux", s: { accent: "#f472b6", color2: "#22d3ee" } }],
    defaults: { variant: "bold", center: true, tz: "" },
    style: { color2: "", accent: "#f472b6" },
    props: [{ k: "variant", t: "variants" }, { k: "center", l: "Heure au centre", t: "toggle" }, { k: "tz", l: "Fuseau horaire", t: "select", o: tzOptions }],
    mount(inst) {
      const v = variant(inst), w = v === "thin" ? 4 : v === "dual" ? 9 : 12;
      const rings = (v === "dual" ? [86, 66] : [86, 66, 46]).map((r, i) => `<circle r="${r}" class="bg" stroke-width="${w}"/><circle r="${r}" class="fg r${i}" stroke-width="${w}" transform="rotate(-90)"/>`).join("");
      inst.c.innerHTML = `<div class="rg"><svg viewBox="-100 -100 200 200">${rings}</svg><div class="ctr gt"></div></div>`;
    },
    tick(inst) {
      const p = P(inst), t = tparts(p.tz), x = hm(t, p);
      const fr = [((t.h % 12) + t.m / 60) / 12, (t.m + t.s / 60) / 60, t.s / 60];
      inst.c.querySelectorAll(".fg").forEach((c, i) => c.setAttribute("stroke-dasharray", arc(+c.getAttribute("r"), fr[i]).match(/"(.*)"/)[1]));
      const ctr = inst.c.querySelector(".ctr");
      ctr.style.display = p.center ? "" : "none";
      ctr.textContent = `${x.H}:${x.M}`;
    },
  });

  // ---------- WORLD CLOCK ----------
  def("worldclock", {
    name: "Horloges du monde", cat: "time", icon: "globe", desc: "Plusieurs villes d'un coup d'œil", every: 1000,
    variants: [{ v: "list", label: "Liste" }, { v: "cards", label: "Cartes" }, { v: "compact", label: "Compact" }, { v: "daynight", label: "Jour / nuit" }],
    defaults: { variant: "list", zones: "Tokyo | Asia/Tokyo\nNew York | America/New_York\nLa Réunion | Indian/Reunion", h24: true },
    style: { ...GLASS, align: "left", weight: 500 },
    props: [{ k: "variant", t: "variants" }, { k: "zones", l: "Villes (Nom | fuseau)", t: "area", rows: 4, hint: "Fuseaux au format IANA : Europe/Paris, Asia/Tokyo, America/New_York…" }, { k: "h24", l: "Format 24 h", t: "toggle" }],
    mount(inst) { inst.c.innerHTML = `<div class="wc-list"></div>`; },
    tick(inst) {
      const p = P(inst), here = new Date();
      const rows = String(p.zones || "").split("\n").map((l) => l.split("|").map((s) => s.trim())).filter((r) => r[0]);
      inst.c.firstChild.innerHTML = rows.map(([name, tz]) => {
        const t = tparts(tz || ""), x = hm(t, p);
        const diff = Math.round(((Date.UTC(t.Y, t.M, t.D, t.h, t.m) - Date.UTC(here.getFullYear(), here.getMonth(), here.getDate(), here.getHours(), here.getMinutes())) / 3600000) * 2) / 2;
        const night = t.h < 6 || t.h >= 20;
        if (p.variant === "daynight") return `<div class="row dn"><span class="nm">${esc(name)}<small>${diff === 0 ? "ici" : (diff > 0 ? "+" : "") + String(diff).replace(".", ",") + " h"}</small></span><div class="dnb"><i style="left:${(((t.h * 60 + t.m) / 1440) * 100).toFixed(2)}%" class="${night ? "n" : ""}"></i></div><b class="gt">${x.H}:${x.M}${p.h24 === false ? `<small> ${x.ap}</small>` : ""}</b></div>`;
        return `<div class="row"><span class="nm">${esc(name)}<small>${diff === 0 ? "ici" : (diff > 0 ? "+" : "") + String(diff).replace(".", ",") + " h"}${night ? " · nuit" : ""}</small></span><b class="gt">${x.H}:${x.M}${p.h24 === false ? `<small> ${x.ap}</small>` : ""}</b></div>`;
      }).join("");
    },
  });

  // ---------- DATE ----------
  def("date", {
    name: "Date", cat: "time", icon: "clock", desc: "Ligne, grand jour, éphéméride, japonais…", every: 1000,
    variants: [{ v: "line", label: "Ligne" }, { v: "big", label: "Grand jour" }, { v: "page", label: "Éphéméride" }, { v: "pill", label: "Pastille" }, { v: "jp", label: "Japonais", s: { font: "Shippori Mincho" } }, { v: "stamp", label: "Tampon", s: { font: "Bebas Neue", weight: 400, accent: "#f472b6" } }],
    defaults: { variant: "line", year: false, tz: "" },
    style: { weight: 500 },
    props: [{ k: "variant", t: "variants" }, { k: "year", l: "Afficher l'année", t: "toggle" }, { k: "tz", l: "Fuseau horaire", t: "select", o: tzOptions }],
    mount(inst) { inst.st.k = ""; },
    tick(inst) {
      const p = P(inst), v = variant(inst), t = tparts(p.tz);
      const key = v + t.D + t.M + p.year;
      if (key === inst.st.k) return;
      inst.st.k = key;
      const Y = p.year ? " " + t.Y : "";
      let html;
      if (v === "line") html = `<span class="gt">${DAYS[t.wd]} ${t.D} ${MONTHS[t.M]}${Y}</span>`;
      else if (v === "big") html = `<div class="d-big"><b class="gt">${t.D}</b><div><span class="gt">${DAYS[t.wd]}</span><small class="gt">${MONTHS[t.M]}${Y}</small></div></div>`;
      else if (v === "page") html = `<div class="d-page"><div class="top">${MONTHS[t.M]}${Y}</div><b>${t.D}</b><span>${DAYS[t.wd]}</span></div>`;
      else if (v === "pill") html = `<span class="d-pill"><i>${DAYS[t.wd].slice(0, 3)}</i><b class="gt">${t.D}</b><i>${MONTHS[t.M].slice(0, 4).replace(/\.$/, "")}</i></span>`;
      else if (v === "stamp") html = `<div class="d-stamp"><small>${DAYS[t.wd]}</small><b>${t.D}</b><small>${MONTHS[t.M]}${Y}</small></div>`;
      else html = `<span class="gt vert">${kanji(t.M + 1)}月${kanji(t.D)}日<small>${JP_DAYS[t.wd]}</small></span>`;
      inst.c.innerHTML = html;
    },
  });

  // ---------- CALENDAR ----------
  def("calendar", {
    name: "Calendrier", cat: "time", icon: "clock", desc: "Le mois en cours, aujourd'hui en surbrillance", every: 60000,
    variants: [{ v: "grid", label: "Grille" }, { v: "minimal", label: "Minimal" }, { v: "bold", label: "Bulles" }, { v: "week", label: "Semaine" }],
    defaults: { variant: "grid", weekends: true, others: true },
    style: { ...GLASS, weight: 500, size: 0.8 },
    props: [{ k: "variant", t: "variants" }, { k: "weekends", l: "Week-ends en couleur", t: "toggle" }, { k: "others", l: "Jours des autres mois", t: "toggle" }],
    mount(inst) { inst.st.k = ""; },
    tick(inst) {
      const p = P(inst), t = tparts(), key = t.Y + "-" + t.M + "-" + t.D + p.weekends + p.others;
      if (key === inst.st.k) return;
      inst.st.k = key;
      if (variant(inst) === "week") {
        const mon = new Date(t.Y, t.M, t.D - ((t.wd + 6) % 7));
        const L = (window.HIKARI_DATES && HIKARI_DATES.weekLetters) || ["L", "M", "M", "J", "V", "S", "D"];
        inst.c.innerHTML = `<div class="cal-wk"><div class="cal-h gt">${MONTHS[t.M]} <small>${t.Y}</small></div><div class="wk">${L.map((l, i) => { const d = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + i); const today = d.getDate() === t.D && d.getMonth() === t.M; return `<div class="${today ? "today" : ""} ${p.weekends && i >= 5 ? "we" : ""} ${d < new Date(t.Y, t.M, t.D) ? "past" : ""}"><u>${l}</u><b>${d.getDate()}</b></div>`; }).join("")}</div></div>`;
        return;
      }
      const first = new Date(t.Y, t.M, 1), startDow = (first.getDay() + 6) % 7, dim = new Date(t.Y, t.M + 1, 0).getDate(), prevDim = new Date(t.Y, t.M, 0).getDate();
      let cells = "";
      for (let i = 0; i < 42; i++) {
        const n = i - startDow + 1, out = n < 1 || n > dim, day = out ? (n < 1 ? prevDim + n : n - dim) : n, dow = i % 7;
        if (i >= 35 && n > dim && (i - startDow + 1 - dim) > 0 && Math.floor((startDow + dim - 1) / 7) < 5) break;
        cells += `<i class="${out ? "out" : ""} ${!out && n === t.D ? "today" : ""} ${p.weekends && dow >= 5 ? "we" : ""}">${out && !p.others ? "" : day}</i>`;
      }
      inst.c.innerHTML = `<div class="cal"><div class="cal-h gt">${MONTHS[t.M]} <small>${t.Y}</small></div><div class="cal-g">${((window.HIKARI_DATES && HIKARI_DATES.weekLetters) || ["L", "M", "M", "J", "V", "S", "D"]).map((d) => `<u>${d}</u>`).join("")}${cells}</div></div>`;
    },
  });

  // ---------- COUNTDOWN ----------
  const nextNewYear = () => `${new Date().getFullYear() + 1}-01-01T00:00`;
  def("countdown", {
    name: "Compte à rebours", cat: "time", icon: "flag", desc: "Jusqu'à un anniversaire, une sortie, les vacances…", every: 1000,
    variants: [{ v: "blocks", label: "Blocs" }, { v: "text", label: "Texte" }, { v: "big", label: "Énorme", s: { font: "Bebas Neue", weight: 400 } }, { v: "pill", label: "Pastille" }],
    defaults: { variant: "blocks", target: "", label: "Nouvel an", done: "C'est le jour J !", seconds: true },
    style: { weight: 600 },
    props: [{ k: "variant", t: "variants" }, { k: "label", l: "Événement", t: "text" }, { k: "target", l: "Date et heure", t: "datetime" }, { k: "seconds", l: "Secondes", t: "toggle" }, { k: "done", l: "Message une fois arrivé", t: "text" }],
    tick(inst) {
      const p = P(inst), v = variant(inst);
      const target = new Date(p.target || nextNewYear());
      let ms = target - Date.now();
      if (!isFinite(ms)) ms = 0;
      if (ms <= 0) { inst.c.innerHTML = `<div class="gt cd-done">${esc(p.done || "")}</div>`; return; }
      const d = Math.floor(ms / 86400000), h = Math.floor(ms / 3600000) % 24, m = Math.floor(ms / 60000) % 60, s = Math.floor(ms / 1000) % 60;
      const lbl = p.label ? `<div class="sub gt">${esc(p.label)}</div>` : "";
      if (v === "blocks") inst.c.innerHTML = `${lbl}<div class="cd-b">${[[d, "jours"], [h, "heures"], [m, "min"]].concat(p.seconds ? [[s, "sec"]] : []).map(([n, l]) => `<div><b class="gt">${pad2(n)}</b><small>${l}</small></div>`).join("")}</div>`;
      else if (v === "pill") inst.c.innerHTML = `<span class="cd-pill"><i>${esc(p.label || "J")}</i><b class="gt">${d ? `J-${d}` : `${pad2(h)}:${pad2(m)}`}</b><small>${d ? `${h} h ${pad2(m)}` : p.seconds ? pad2(s) + " s" : "min"}</small></span>`;
      else if (v === "big") inst.c.innerHTML = `<div class="gt cd-big">J-${d}</div>${lbl}<div class="sub gt">${pad2(h)}:${pad2(m)}${p.seconds ? ":" + pad2(s) : ""}</div>`;
      else inst.c.innerHTML = `<span class="gt">${d ? `${d} jour${d > 1 ? "s" : ""}, ` : ""}${h} h ${pad2(m)}${p.seconds ? ` min ${pad2(s)} s` : ""} avant ${esc(p.label || "l'événement")}</span>`;
    },
  });

  // ---------- PROGRESS ----------
  function periodProgress(per) {
    const n = new Date(); let a, b, l;
    if (per === "day") { a = new Date(n.getFullYear(), n.getMonth(), n.getDate()); b = new Date(a.getTime() + 86400000); l = "Journée"; }
    else if (per === "week") { const d = (n.getDay() + 6) % 7; a = new Date(n.getFullYear(), n.getMonth(), n.getDate() - d); b = new Date(a.getTime() + 7 * 86400000); l = "Semaine"; }
    else if (per === "month") { a = new Date(n.getFullYear(), n.getMonth(), 1); b = new Date(n.getFullYear(), n.getMonth() + 1, 1); l = MONTHS[n.getMonth()]; }
    else { a = new Date(n.getFullYear(), 0, 1); b = new Date(n.getFullYear() + 1, 0, 1); l = "Année " + n.getFullYear(); }
    return { f: (n - a) / (b - a), l };
  }
  def("progress", {
    name: "Progression du temps", cat: "time", icon: "clock", desc: "Où en est la journée, la semaine, l'année", every: 10000,
    variants: [{ v: "bar", label: "Barre" }, { v: "ring", label: "Anneau" }, { v: "battery", label: "Batterie" }, { v: "text", label: "Texte" }, { v: "dots", label: "Grille de points" }],
    defaults: { variant: "bar", period: "year", decimals: false },
    style: { weight: 500 },
    props: [{ k: "variant", t: "variants" }, { k: "period", l: "Période", t: "select", o: [["day", "Journée"], ["week", "Semaine"], ["month", "Mois"], ["year", "Année"]] }, { k: "decimals", l: "Décimales", t: "toggle" }],
    tick(inst) {
      const p = P(inst), v = variant(inst), { f, l } = periodProgress(p.period);
      const pct = (f * 100).toFixed(p.decimals ? 2 : 0).replace(".", ",") + " %";
      if (v === "bar") inst.c.innerHTML = `<div class="pg"><div class="pg-h"><span class="gt">${esc(l)}</span><b class="gt">${pct}</b></div><div class="bar"><i style="width:${f * 100}%"></i></div></div>`;
      else if (v === "ring") inst.c.innerHTML = `<div class="rg sm"><svg viewBox="-100 -100 200 200"><circle r="80" class="bg" stroke-width="16"/><circle r="80" class="fg r0" stroke-width="16" transform="rotate(-90)" ${arc(80, f)}/></svg><div class="ctr gt">${pct}<small>${esc(l)}</small></div></div>`;
      else if (v === "dots") {
        // one dot per hour / day of the period: the ones behind are filled, the current one breathes
        const n = new Date(), per = p.period;
        const total = per === "day" ? 24 : per === "week" ? 7 : per === "month" ? new Date(n.getFullYear(), n.getMonth() + 1, 0).getDate() : Math.round((new Date(n.getFullYear() + 1, 0, 1) - new Date(n.getFullYear(), 0, 1)) / 86400000);
        const done = Math.min(total - 1, Math.floor(f * total)), cols = per === "day" ? 12 : per === "year" ? 30 : 7;
        const key = per + total + done + pct;
        if (key === inst.st.dk) return;
        inst.st.dk = key;
        let dots = "";
        for (let i = 0; i < total; i++) dots += `<i class="${i < done ? "on" : i === done ? "now" : ""}"></i>`;
        inst.c.innerHTML = `<div class="pg-dots"><div class="pg-h"><span class="gt">${esc(l)}</span><b class="gt">${pct}</b></div><div class="dg ${per}" style="grid-template-columns:repeat(${cols},1fr)">${dots}</div></div>`;
      }
      else if (v === "battery") inst.c.innerHTML = `<div class="batt"><div class="cell"><i style="width:${f * 100}%"></i><span>${pct}</span></div><div class="nub"></div></div><div class="sub gt">${esc(l)}</div>`;
      else inst.c.innerHTML = `<span class="gt">${esc(l)} : ${pct}</span>`;
    },
  });

  // ---------- GREETING ----------
  def("greeting", {
    name: "Salutation", cat: "text", icon: "sparkles", desc: "« Bonsoir, … » selon l'heure", every: 30000,
    variants: [{ v: "simple", label: "Simple" }, { v: "big", label: "Grand", s: { font: "Syne", weight: 800 } }, { v: "jp", label: "Japonais", s: { font: "Zen Maru Gothic", weight: 700 } }, { v: "sky", label: "Ciel", s: { font: "Fredoka", weight: 600 } }],
    defaults: { variant: "simple", name: "", sub: true },
    style: { weight: 500, align: "left" },
    props: [{ k: "variant", t: "variants" }, { k: "name", l: "Prénom ou pseudo", t: "text", ph: "Facultatif" }, { k: "sub", l: "Petite ligne en dessous", t: "toggle" }],
    tick(inst) {
      const p = P(inst), v = variant(inst), t = tparts();
      const g = v === "jp" ? greetJp(t.h) : greetFr(t.h);
      const name = p.name ? (v === "jp" ? "、" + esc(p.name) + "さん" : ", " + esc(p.name)) : "";
      const sub = v === "jp" ? `${kanji(t.M + 1)}月${kanji(t.D)}日 ${JP_DAYS[t.wd]}` : `On est ${DAYS[t.wd]} ${t.D} ${MONTHS[t.M]}`;
      if (v === "sky") {
        // the sun or the moon of the moment beside the greeting; redrawn only when something changes (keeps its animation)
        const day = t.h >= 7 && t.h < 19, key = g + name + sub + day + p.sub;
        if (key === inst.st.k) return;
        inst.st.k = key;
        inst.c.innerHTML = `<div class="g-sky">${wxIcon(0, day)}<div><div class="gt g-main">${g}${name}</div>${p.sub ? `<div class="sub gt">${sub}</div>` : ""}</div></div>`;
        return;
      }
      inst.c.innerHTML = `<div class="gt g-main">${g}${name}</div>${p.sub ? `<div class="sub gt">${sub}</div>` : ""}`;
    },
  });

  // ---------- MOON ----------
  def("moon", {
    name: "Phase de lune", cat: "sky", icon: "sun", desc: "La lune de ce soir, calculée en direct", every: 600000,
    variants: [{ v: "real", label: "Réaliste" }, { v: "line", label: "Trait" }, { v: "glow", label: "Halo", s: { glow: 1, glowColor: "#fef3c7" } }, { v: "week", label: "7 nuits" }],
    defaults: { variant: "real", name: true, pct: true },
    style: { weight: 500, size: 0.9 },
    props: [{ k: "variant", t: "variants" }, { k: "name", l: "Nom de la phase", t: "toggle" }, { k: "pct", l: "Pourcentage éclairé", t: "toggle" }],
    tick(inst) {
      const p = P(inst), v = variant(inst), m = moonPhase();
      if (v === "week") {
        // tonight and the six next nights, at 22 h
        const base = new Date(); base.setHours(22, 0, 0, 0);
        inst.c.innerHTML = `<div class="moon-wk">${Array.from({ length: 7 }, (_, i) => {
          const d = new Date(base.getTime() + i * 86400000), mm = moonPhase(d);
          return `<div class="${i ? "" : "now"}"><svg viewBox="-56 -56 112 112"><circle r="50" class="dark"/><path d="${moonPath(mm.f)}" class="lit"/></svg><small>${i ? DAYS[d.getDay()].slice(0, 3) : "ce soir"}</small>${p.pct ? `<i>${Math.round(mm.illum * 100)}%</i>` : ""}</div>`;
        }).join("")}</div>${p.name ? `<div class="sub gt">${m.name}</div>` : ""}`;
        return;
      }
      const lit = `<path d="${moonPath(m.f)}" class="lit"/>`;
      const svg = v === "line"
        ? `<svg class="moon" viewBox="-56 -56 112 112"><circle r="50" class="ring"/>${lit}</svg>`
        : `<svg class="moon" viewBox="-56 -56 112 112"><defs><radialGradient id="mg-${inst.w.id}" cx="40%" cy="38%" r="70%"><stop offset="0" stop-color="#fffbe8"/><stop offset=".7" stop-color="#e8e2cc"/><stop offset="1" stop-color="#b9b29a"/></radialGradient></defs><circle r="50" class="dark"/><path d="${moonPath(m.f)}" fill="url(#mg-${inst.w.id})"/><g class="mare" clip-path="none"><circle cx="-14" cy="-12" r="9"/><circle cx="12" cy="8" r="12"/><circle cx="-6" cy="22" r="6"/></g></svg>`;
      inst.c.innerHTML = `${svg}${p.name ? `<div class="sub gt">${m.name}</div>` : ""}${p.pct ? `<div class="sub dim gt">${Math.round(m.illum * 100)} % éclairée</div>` : ""}`;
      if (v !== "line") { const mare = inst.c.querySelector(".mare"); mare.setAttribute("clip-path", `path('${moonPath(m.f)}')`); mare.style.clipPath = `path("${moonPath(m.f).replace(/,/g, " ")}")`; }
    },
  });

  // ---------- WORD OF THE DAY ----------
  def("word", {
    name: "Mot japonais du jour", cat: "text", icon: "book", desc: "Un mot, sa lecture et sa traduction", every: 60000,
    variants: [{ v: "card", label: "Carte" }, { v: "minimal", label: "Minimal" }, { v: "vertical", label: "Vertical" }, { v: "hanko", label: "Sceau", s: { bg: "none" } }],
    defaults: { variant: "card", kana: true, romaji: true },
    style: { font: "Shippori Mincho", weight: 700, ...GLASS },
    props: [{ k: "variant", t: "variants" }, { k: "kana", l: "Lecture en kana", t: "toggle" }, { k: "romaji", l: "Romaji", t: "toggle" }],
    tick(inst) {
      const p = P(inst), v = variant(inst), t = tparts();
      const day = Math.floor(Date.UTC(t.Y, t.M, t.D) / 86400000);
      const [jp, kana, ro, fr] = WORDS[day % WORDS.length];
      if (v === "hanko") { inst.c.innerHTML = `<div class="wd-hk"><div class="seal ${jp.length > 2 ? "long" : ""}"><span>${jp}</span></div><div class="txt">${p.kana && kana !== jp ? `<div class="kana">${kana}</div>` : ""}${p.romaji ? `<div class="ro">${ro}</div>` : ""}<div class="fr gt">${esc(fr)}</div></div></div>`; return; }
      inst.c.innerHTML =`<div class="wd ${v === "vertical" ? "vert" : ""}"><div class="jp gt">${jp}</div>${p.kana && kana !== jp ? `<div class="kana">${kana}</div>` : ""}${p.romaji ? `<div class="ro">${ro}</div>` : ""}<div class="fr">${esc(fr)}</div></div>`;
    },
  });

  // ---------- QUOTE ----------
  def("quote", {
    name: "Citation", cat: "text", icon: "book", desc: "Proverbes japonais ou tes propres phrases", every: 1000,
    variants: [{ v: "elegant", label: "Élégant", s: { font: "Cormorant Garamond", italic: true, weight: 600 } }, { v: "minimal", label: "Minimal" }, { v: "card", label: "Carte", s: GLASS }, { v: "vertical", label: "Vertical jp", s: { font: "Shippori Mincho" } }, { v: "bubble", label: "Bulle", s: { font: "Fredoka", weight: 500, tshadow: 0 } }],
    defaults: { variant: "elegant", source: "builtin", custom: "", every: 30, width: 26, jp: true },
    style: { weight: 500 },
    props: [
      { k: "variant", t: "variants" },
      { k: "source", l: "Citations", t: "select", o: [["builtin", "Proverbes intégrés"], ["custom", "Les miennes"], ["both", "Les deux"]] },
      { k: "custom", l: "Mes citations (une par ligne, « texte — auteur »)", t: "area", rows: 4, show: (p) => p.source !== "builtin" },
      { k: "every", l: "Changer toutes les", t: "range", min: 1, max: 240, step: 1, f: "min" },
      { k: "jp", l: "Texte japonais", t: "toggle" },
      { k: "width", l: "Largeur", t: "range", min: 10, max: 60, step: 1, f: "em" },
    ],
    tick(inst) {
      const p = P(inst), v = variant(inst);
      let list = [];
      if (p.source !== "custom") list = list.concat(QUOTES);
      if (p.source !== "builtin") list = list.concat(String(p.custom || "").split("\n").map((l) => l.trim()).filter(Boolean).map((l) => { const [a, b] = l.split(/\s+[—–-]\s+/); return ["", a, b || ""]; }));
      if (!list.length) list = QUOTES;
      const i = Math.floor(Date.now() / (60000 * Math.max(1, p.every || 30))) % list.length;
      if (inst.st.i === i && inst.st.v === v) return;
      inst.st.i = i; inst.st.v = v;
      const [jp, fr, who] = list[i];
      inst.c.innerHTML = `<div class="qt ${v === "vertical" ? "vert" : v === "bubble" ? "bubble" : ""}" style="${v === "vertical" ? "" : `width:${p.width || 26}em`}">${v === "elegant" ? '<span class="qm gt">“</span>' : ""}${p.jp && jp ? `<div class="jp gt">${jp}</div>` : ""}<div class="tx gt">${esc(fr)}</div>${who ? `<div class="who">— ${esc(who)}</div>` : ""}</div>`;
      inst.c.firstChild.classList.add("fadein");
    },
  });

  // ---------- TEXT (with live tokens) ----------
  const TOKENS = [
    ["{time}", "heure"], ["{h}", "heures"], ["{m}", "minutes"], ["{s}", "secondes"], ["{date}", "date"], ["{day}", "jour"], ["{month}", "mois"], ["{year}", "année"],
    ["{greeting}", "bonjour/bonsoir"], ["{title}", "titre en lecture"], ["{artist}", "artiste"], ["{album}", "album"], ["{lyric}", "parole en cours"],
    ["{cpu}", "% CPU"], ["{gpu}", "% GPU"], ["{gpuTemp}", "°C GPU"], ["{ram}", "% RAM"], ["{volume}", "volume"], ["{device}", "sortie audio"],
    ["{temp}", "température"], ["{weather}", "météo"], ["{city}", "ville"], ["{uptime}", "allumé depuis"],
  ];
  HW.TOKENS = TOKENS;
  function tokenFeeds(text, city) {
    const f = [];
    if (/\{(title|artist|album)\}/.test(text)) f.push("media");
    if (/\{lyric\}/.test(text)) f.push("media", "lyrics");
    if (/\{(cpu|gpu|gpuTemp|ram|uptime)\}/.test(text)) f.push("sys");
    if (/\{(volume|device)\}/.test(text)) f.push("audioOut");
    if (/\{(temp|weather|city)\}/.test(text)) f.push("weather:" + (city || "Paris").trim());
    return f;
  }
  function fillTokens(text, eng, city) {
    const t = tparts(), D = eng.D, m = D.media || {}, s = D.sys || {}, a = D.audioOut || {}, w = D.weather[(city || "Paris").trim()] || {};
    const up = num(s.uptime), upS = up ? `${Math.floor(up / 86400) ? Math.floor(up / 86400) + " j " : ""}${Math.floor(up / 3600) % 24} h ${pad2(Math.floor(up / 60) % 60)}` : "…";
    const map = {
      time: pad2(t.h) + ":" + pad2(t.m), h: pad2(t.h), m: pad2(t.m), s: pad2(t.s), date: dateLine(t), day: DAYS[t.wd], month: MONTHS[t.M], year: t.Y,
      greeting: greetFr(t.h), title: m.title || "", artist: m.artist || "", album: m.album || "", lyric: eng.currentLyric() || "",
      cpu: s.cpu != null ? Math.round(s.cpu) : "…", gpu: s.gpu != null && s.gpu >= 0 ? Math.round(s.gpu) : "…", gpuTemp: s.gpuTemp != null && s.gpuTemp >= 0 ? Math.round(s.gpuTemp) : "…", ram: s.ram != null ? Math.round(s.ram) : "…",
      volume: a.volume != null ? Math.round(a.volume * 100) : "…", device: a.name || "", temp: w.temp != null ? w.temp : "…", weather: w.code != null ? WX[w.code] || "" : "…", city: w.city || city || "", uptime: upS,
    };
    return text.replace(/\{(\w+)\}/g, (all, k) => (k in map ? map[k] : all));
  }
  def("text", {
    name: "Texte libre", cat: "text", icon: "edit", desc: "N'importe quel texte, avec des infos en direct : {time}, {title}…", every: 1000,
    variants: [{ v: "plain", label: "Normal" }, { v: "typewriter", label: "Machine à écrire", s: { font: "JetBrains Mono" } }, { v: "marquee", label: "Défilant" }, { v: "shimmer", label: "Reflet" }, { v: "wave", label: "Vague" }, { v: "glitch", label: "Glitch", s: { font: "Rubik Glitch", weight: 400 } }, { v: "vertical", label: "Vertical", s: { font: "Shippori Mincho" } }, { v: "aurora", label: "Aurore", s: { font: "Syne", weight: 800 } }, { v: "echo", label: "Écho", s: { font: "Unbounded", weight: 800 } }],
    defaults: { variant: "plain", text: "光 Hikari", width: 0, speed: 1, city: "Paris" },
    style: { weight: 700, size: 2 },
    props: [
      { k: "variant", t: "variants" },
      { k: "text", l: "Texte", t: "area", rows: 3, tokens: true },
      { k: "width", l: "Largeur (0 = automatique)", t: "range", min: 0, max: 80, step: 1, f: "em0" },
      { k: "speed", l: "Vitesse de l'effet", t: "range", min: 0.2, max: 3, step: 0.05, f: "x", show: (p) => ["typewriter", "marquee", "shimmer", "wave", "aurora"].includes(p.variant) },
      { k: "city", l: "Ville pour {temp} et {weather}", t: "text", show: (p) => /\{(temp|weather|city)\}/.test(p.text || "") },
    ],
    feeds: (p) => tokenFeeds(p.text || "", p.city),
    mount(inst) { inst.st.last = null; inst.st.tw = 0; },
    tick(inst) {
      const p = P(inst), v = variant(inst), txt = fillTokens(String(p.text ?? ""), inst.eng, p.city);
      const sp = Math.max(0.2, p.speed || 1);
      if (v === "typewriter") {
        if (txt !== inst.st.full) { inst.st.full = txt; inst.st.tw = 0; }
        clearInterval(inst.st.twTimer);
        const step = () => {
          inst.st.tw++;
          const n = inst.st.tw % (txt.length + 25);
          inst.c.innerHTML = `<span class="gt tw" style="${p.width ? `width:${p.width}em;white-space:normal;display:inline-block` : ""}">${esc(txt.slice(0, Math.min(n, txt.length))).replace(/\n/g, "<br>")}<span class="cur">▍</span></span>`;
        };
        if (!inst.st.twOn) { inst.st.twOn = true; step(); }
        inst.st.twTimer = setInterval(step, 90 / sp);
        inst.cleanup = () => clearInterval(inst.st.twTimer);
        return;
      }
      const key = v + txt + p.width + sp;
      if (key === inst.st.last) return;
      inst.st.last = key;
      const w = p.width ? `width:${p.width}em;` : "";
      const lines = esc(txt).replace(/\n/g, "<br>");
      if (v === "marquee") inst.c.innerHTML = `<div class="mq" style="width:${p.width || 20}em"><span class="gt" style="animation-duration:${Math.max(4, txt.length * 0.35) / sp}s">${esc(txt)}&emsp;&emsp;${esc(txt)}&emsp;&emsp;</span></div>`;
      else if (v === "wave") inst.c.innerHTML = `<span class="gt wave" style="${w}">${[...txt].map((ch, i) => ch === "\n" ? "<br>" : `<span style="animation-delay:${(i * 0.08 / sp).toFixed(2)}s;animation-duration:${(1.6 / sp).toFixed(2)}s">${ch === " " ? "&nbsp;" : esc(ch)}</span>`).join("")}</span>`;
      else if (v === "shimmer") inst.c.innerHTML = `<span class="shim" style="${w}animation-duration:${(3 / sp).toFixed(2)}s">${lines}</span>`;
      else if (v === "glitch") inst.c.innerHTML = `<span class="gt glitch" data-t="${esc(txt)}" style="${w}">${lines}</span>`;
      else if (v === "vertical") inst.c.innerHTML = `<span class="gt vert">${lines}</span>`;
      else if (v === "aurora") inst.c.innerHTML = `<span class="aur" style="${w}${p.width ? "display:inline-block;white-space:normal;" : ""}animation-duration:${(7 / sp).toFixed(2)}s">${lines}</span>`;
      else if (v === "echo") inst.c.innerHTML = `<span class="echo" data-t="${esc(txt)}" style="${w}"><span class="gt">${lines}</span></span>`;
      else inst.c.innerHTML = `<span class="gt" style="${w}${p.width ? "display:inline-block;white-space:normal" : ""}">${lines}</span>`;
    },
  });

  // ---------- MEDIA (now playing) ----------
  const mediaEmpty = (inst, txt) => `<div class="np-idle"><span>${ico("music")}</span><span>${esc(txt || "Rien en lecture")}</span></div>`;
  const controlsHtml = (m, extra = "") => `<div class="ctl"><button data-act="media:prev" title="Précédent">${ico("prev")}</button><button data-act="media:playPause" class="pp" title="Lecture / pause">${ico(m.playing ? "pause" : "play")}</button><button data-act="media:next" title="Suivant">${ico("next")}</button>${extra}</div>`;
  const coverHtml = (m, cls = "") => m.cover ? `<div class="cv ${cls}" style="background-image:url('${m.cover}')"></div>` : `<div class="cv none ${cls}">${ico("music")}</div>`;
  def("nowplaying", {
    name: "Musique en cours", cat: "music", icon: "music", desc: "Spotify, YouTube, Deezer… avec pochette et contrôles", every: 500, interactive: true,
    variants: [
      { v: "card", label: "Carte", s: GLASS }, { v: "bar", label: "Lecteur", s: GLASS }, { v: "pill", label: "Île", s: { bg: "solid", bgColor: "#000000", bgAlpha: 0.75, radius: 3, pad: 0.45 } },
      { v: "minimal", label: "Minimal", s: { align: "left" } }, { v: "vinyl", label: "Vinyle" }, { v: "cover", label: "Pochette" },
      { v: "ticker", label: "Défilant" }, { v: "poster", label: "Affiche", s: { font: "Anton", weight: 400, upper: true, align: "left" } },
      { v: "cassette", label: "Cassette", s: { font: "Permanent Marker", weight: 400, align: "center" } },
    ],
    defaults: { variant: "card", controls: true, progress: true, hideIdle: false, idleText: "Rien en lecture", width: 22 },
    style: { weight: 600, accentAuto: "cover", align: "left" },
    props: [
      { k: "variant", t: "variants" },
      { k: "controls", l: "Boutons lecture", t: "toggle" },
      { k: "progress", l: "Barre de progression", t: "toggle" },
      { k: "width", l: "Largeur", t: "range", min: 12, max: 50, step: 1, f: "em", show: (p) => ["card", "bar", "ticker", "poster", "minimal", "cassette"].includes(p.variant) },
      { k: "hideIdle", l: "Cacher quand rien ne joue", t: "toggle" },
      { k: "idleText", l: "Texte quand rien ne joue", t: "text", show: (p) => !p.hideIdle },
      { t: "hint", html: "Fonctionne avec Spotify, les navigateurs (YouTube, Deezer, SoundCloud…) et toute appli qui affiche la musique dans Windows." },
    ],
    feeds: () => ["media"],
    mount(inst) { inst.st.k = ""; },
    data(inst) { this.tick(inst, true); },
    tick(inst, force) {
      const p = P(inst), v = variant(inst), m = inst.eng.D.media || {};
      const active = !!m.active;
      inst.el.classList.toggle("w-hide", !active && p.hideIdle);
      const key = [v, active, m.title, m.artist, m.cover, m.playing, p.controls, p.progress, p.width, p.idleText].join("|");
      if (key !== inst.st.k || force === true) {
        inst.st.k = key;
        if (!active) { inst.c.innerHTML = mediaEmpty(inst, p.idleText); return; }
        const t = `<div class="tt gt">${esc(m.title)}</div>`, ar = `<div class="ar">${esc(m.artist)}</div>`;
        const pr = p.progress ? `<div class="prog"><i></i></div><div class="times"><span class="pos"></span><span class="dur"></span></div>` : "";
        const ctl = p.controls ? controlsHtml(m) : "";
        const W = `style="width:${p.width || 22}em"`;
        let html;
        if (v === "card") html = `<div class="np card" ${W}>${coverHtml(m)}<div class="info">${t}${ar}${pr}${ctl}</div></div>`;
        else if (v === "bar") html = `<div class="np nbar" ${W}>${coverHtml(m)}<div class="info">${t}${ar}</div>${ctl}${p.progress ? `<div class="prog full"><i></i></div>` : ""}</div>`;
        else if (v === "pill") html = `<div class="np pill">${coverHtml(m, "round")}<div class="info"><div class="mq"><span class="tt">${esc(m.title)} · <em>${esc(m.artist)}</em>&emsp;&emsp;${esc(m.title)} · <em>${esc(m.artist)}</em>&emsp;&emsp;</span></div></div><div class="eq ${m.playing ? "on" : ""}"><i></i><i></i><i></i><i></i></div>${p.controls ? `<button data-act="media:playPause" class="pp">${ico(m.playing ? "pause" : "play")}</button>` : ""}</div>`;
        else if (v === "minimal") html = `<div class="np min" ${W}>${t}${ar}${pr}${ctl}</div>`;
        else if (v === "vinyl") html = `<div class="np vinyl"><div class="disc ${m.playing ? "spin" : ""}">${m.cover ? `<div class="lbl" style="background-image:url('${m.cover}')"></div>` : '<div class="lbl"></div>'}</div><div class="arm ${m.playing ? "on" : ""}"></div><div class="info">${t}${ar}${pr}${ctl}</div></div>`;
        else if (v === "cover") html = `<div class="np big">${m.cover ? `<div class="glowc" style="background-image:url('${m.cover}')"></div>` : ""}${coverHtml(m)}<div class="info">${t}${ar}${pr}${ctl}</div></div>`;
        else if (v === "cassette") html = `<div class="np cass" ${W}><div class="tape"><div class="lbl" style="${m.cover ? `--cv:url('${m.cover}')` : ""}"><div class="tt">${esc(m.title)}</div><div class="ar">${esc(m.artist)}</div></div><div class="win"><i class="reel ${m.playing ? "spin" : ""}"></i><i class="band"></i><i class="reel ${m.playing ? "spin" : ""}"></i></div><div class="foot"></div></div>${pr}${ctl}</div>`;
        else if (v === "ticker") html =`<div class="np tick" ${W}><span class="note">${ico("music")}</span><div class="mq"><span class="gt">${esc(m.title)} — ${esc(m.artist)}&emsp;&emsp;&emsp;${esc(m.title)} — ${esc(m.artist)}&emsp;&emsp;&emsp;</span></div></div>`;
        else html = `<div class="np poster" ${W}><div class="ar">${esc(m.artist)}</div><div class="tt gt">${esc(m.title)}</div>${pr}${ctl}</div>`;
        inst.c.innerHTML = html;
        const mq = inst.c.querySelector(".mq > span");
        if (mq) mq.style.animationDuration = Math.max(8, (m.title.length + m.artist.length) * 0.4) + "s";
      }
      if (!active) return;
      const pos = inst.eng.mediaPos(), dur = num(m.duration);
      inst.c.querySelectorAll(".prog i").forEach((i) => (i.style.width = (dur > 0 ? clamp(pos / dur, 0, 1) * 100 : 0) + "%"));
      const ps = inst.c.querySelector(".pos"), ds = inst.c.querySelector(".dur");
      if (ps) ps.textContent = fmtDur(pos);
      if (ds) ds.textContent = dur > 0 ? fmtDur(dur) : "";
    },
  });

  def("controls", {
    name: "Télécommande", cat: "music", icon: "play", desc: "Précédent, lecture, suivant et volume, cliquables", interactive: true,
    variants: [{ v: "glass", label: "Verre" }, { v: "minimal", label: "Minimal" }, { v: "big", label: "Gros bouton" }, { v: "vertical", label: "Vertical" }, { v: "capsule", label: "Capsule" }],
    defaults: { variant: "glass", volume: false },
    style: { accentAuto: "cover" },
    props: [{ k: "variant", t: "variants" }, { k: "volume", l: "Boutons de volume", t: "toggle" }],
    feeds: () => ["media"],
    data(inst) { this.mount(inst); },
    mount(inst) {
      const p = P(inst), m = inst.eng.D.media || {};
      inst.c.innerHTML = `<div class="rc v-${variant(inst)}">${p.volume ? `<button data-act="vol:down">${ico("minus")}</button>` : ""}<button data-act="media:prev">${ico("prev")}</button><button data-act="media:playPause" class="pp">${ico(m.playing ? "pause" : "play")}</button><button data-act="media:next">${ico("next")}</button>${p.volume ? `<button data-act="vol:up">${ico("plus")}</button>` : ""}</div>`;
    },
  });

  def("cover", {
    name: "Pochette", cat: "music", icon: "image", desc: "La pochette du titre en cours, en grand", feeds: () => ["media"],
    variants: [{ v: "square", label: "Carrée" }, { v: "round", label: "Ronde" }, { v: "vinyl", label: "Vinyle" }, { v: "glow", label: "Halo" }, { v: "polaroid", label: "Polaroïd", s: { font: "Caveat", weight: 600 } }, { v: "tilt", label: "3D" }, { v: "cd", label: "CD" }],
    defaults: { variant: "glow", size: 10, hideIdle: true, caption: true },
    props: [{ k: "variant", t: "variants" }, { k: "size", l: "Taille", t: "range", min: 4, max: 30, step: 0.5, f: "em" }, { k: "caption", l: "Titre sous la pochette", t: "toggle", show: (p) => p.variant === "polaroid" }, { k: "hideIdle", l: "Cacher quand rien ne joue", t: "toggle" }],
    mount(inst) { inst.st.k = ""; this.data(inst); },
    data(inst) {
      const p = P(inst), v = variant(inst), m = inst.eng.D.media || {};
      inst.el.classList.toggle("w-hide", !m.active && p.hideIdle);
      const key = v + m.cover + m.playing + p.size + p.caption + m.title;
      if (key === inst.st.k) return;
      inst.st.k = key;
      const st = `width:${p.size}em;height:${p.size}em;`;
      const img = m.cover ? `background-image:url('${m.cover}')` : "";
      if (v === "vinyl") inst.c.innerHTML = `<div class="np vinyl solo"><div class="disc ${m.playing ? "spin" : ""}" style="${st}"><div class="lbl" style="${img}"></div></div></div>`;
      else if (v === "cd") inst.c.innerHTML = `<div class="cdw"><div class="cd ${m.playing ? "spin" : ""}" style="${st}${img}"></div></div>`;
      else if (v === "polaroid") inst.c.innerHTML = `<div class="pola"><div class="cv" style="${st}${img}"></div>${p.caption ? `<div class="cap">${esc(m.title || "")}</div>` : ""}</div>`;
      else inst.c.innerHTML = `<div class="cvw v-${v}">${v === "glow" && m.cover ? `<div class="glowc" style="${img}"></div>` : ""}<div class="cv ${m.cover ? "" : "none"}" style="${st}${img}">${m.cover ? "" : ico("music")}</div></div>`;
    },
  });

  def("trackbar", {
    name: "Progression du titre", cat: "music", icon: "music", desc: "Barre et temps du morceau en cours", every: 250, feeds: () => ["media"],
    variants: [{ v: "line", label: "Fine" }, { v: "thick", label: "Épaisse" }, { v: "dots", label: "Points" }, { v: "wave", label: "Onde" }, { v: "laser", label: "Laser" }],
    defaults: { variant: "line", width: 24, times: true },
    style: { accentAuto: "cover", weight: 500, size: 0.8 },
    props: [{ k: "variant", t: "variants" }, { k: "width", l: "Largeur", t: "range", min: 8, max: 80, step: 1, f: "em" }, { k: "times", l: "Afficher les temps", t: "toggle" }],
    mount(inst) {
      const p = P(inst), v = variant(inst);
      const bars = v === "wave" ? Array.from({ length: 48 }, (_, i) => `<i style="height:${(30 + 70 * Math.abs(Math.sin(i * 0.7) * Math.cos(i * 0.23))).toFixed(0)}%"></i>`).join("") : v === "dots" ? Array.from({ length: 30 }, () => "<i></i>").join("") : "<i></i>";
      inst.c.innerHTML = `<div class="tb v-${v}" style="width:${p.width}em"><div class="track">${bars}</div>${p.times ? `<div class="times"><span class="pos"></span><span class="dur"></span></div>` : ""}</div>`;
    },
    tick(inst) {
      const m = inst.eng.D.media || {}, pos = inst.eng.mediaPos(), dur = num(m.duration), f = dur > 0 ? clamp(pos / dur, 0, 1) : 0, v = variant(inst);
      const tr = inst.c.querySelector(".track");
      if (v === "line" || v === "thick" || v === "laser") tr.firstChild.style.width = f * 100 + "%";
      else [...tr.children].forEach((b, i, a) => b.classList.toggle("on", i / a.length < f));
      const ps = inst.c.querySelector(".pos"), ds = inst.c.querySelector(".dur");
      if (ps) ps.textContent = m.active ? fmtDur(pos) : "–:––";
      if (ds) ds.textContent = m.active && dur ? fmtDur(dur) : "–:––";
    },
  });

  // ---------- LYRICS ----------
  def("lyrics", {
    name: "Paroles", cat: "music", icon: "music", desc: "Paroles synchronisées du titre en cours (karaoké)", every: 100,
    variants: [
      { v: "karaoke", label: "Karaoké" }, { v: "fill", label: "Remplissage", s: { weight: 800 } }, { v: "single", label: "Une ligne" },
      { v: "kinetic", label: "Mot à mot", s: { font: "Syne", weight: 800 } }, { v: "subtitle", label: "Sous-titres", s: { bg: "solid", bgColor: "#000000", bgAlpha: 0.55, radius: 0.5, pad: 0.6 } },
      { v: "typing", label: "Machine à écrire", s: { font: "JetBrains Mono", weight: 600, size: 1.1 } },
    ],
    defaults: { variant: "karaoke", lines: 5, offset: 0, width: 34, hideNone: false, showTitle: false },
    style: { weight: 700, size: 1.4, accentAuto: "cover" },
    props: [
      { k: "variant", t: "variants" },
      { k: "lines", l: "Lignes visibles", t: "range", min: 1, max: 11, step: 2, f: "int", show: (p) => p.variant === "karaoke" },
      { k: "width", l: "Largeur", t: "range", min: 10, max: 80, step: 1, f: "em" },
      { k: "offset", l: "Décalage", t: "range", min: -3, max: 3, step: 0.1, f: "s", hint: "Si les paroles arrivent trop tôt ou trop tard" },
      { k: "showTitle", l: "Titre au-dessus", t: "toggle" },
      { k: "hideNone", l: "Cacher sans paroles", t: "toggle" },
      { t: "hint", html: "Paroles synchronisées gratuites (LRCLIB). Tu peux aussi déposer tes propres fichiers .lrc dans le dossier des paroles.", action: ["wLyricsFolder", "Ouvrir le dossier des paroles"] },
    ],
    feeds: () => ["media", "lyrics"],
    frame: (p) => p.variant === "fill" || p.variant === "karaoke" || p.variant === "typing",
    mount(inst) { inst.st.key = ""; inst.st.idx = -2; },
    // A media update (position, play/pause…) must NOT rebuild the lyrics: only a new track or new lyrics do (see key).
    data(inst) { this.tick(inst); },
    tick(inst) {
      const p = P(inst), v = variant(inst), eng = inst.eng, L = eng.D.lyrics, m = eng.D.media || {};
      const lyrKey = (m.title || "") + "\u0001" + (m.artist || "");
      const ok = m.active && L && L.key === lyrKey && L.status === "ok";
      inst.el.classList.toggle("w-hide", !ok && p.hideNone);
      const k = [v, p.lines, p.width, p.showTitle, m.active, L && L.key, L && L.status, lyrKey].join("|");
      const head = p.showTitle && m.active ? `<div class="ly-head">${esc(m.title)} · ${esc(m.artist)}</div>` : "";
      if (k !== inst.st.key) {
        inst.st.key = k; inst.st.idx = -2;
        if (!m.active) { inst.c.innerHTML = `<div class="ly" style="width:${p.width}em">${head}<div class="ly-msg">${ico("music")} En attente de musique</div></div>`; return; }
        if (!L || L.key !== lyrKey || L.status === "loading") { inst.c.innerHTML = `<div class="ly" style="width:${p.width}em">${head}<div class="ly-msg">Recherche des paroles…</div></div>`; return; }
        if (L.status !== "ok") { inst.c.innerHTML = `<div class="ly" style="width:${p.width}em">${head}<div class="ly-msg">${L.status === "error" ? "Paroles indisponibles (hors ligne ?)" : "Pas de paroles pour ce titre"}</div></div>`; return; }
        inst.st.shown = null;
        if (v === "karaoke") inst.c.innerHTML = `<div class="ly kara" style="width:${p.width}em;height:${(p.lines || 5) * 1.7}em">${head}<div class="ly-roll">${L.lines.map((l) => `<div class="ln">${esc(l.x) || "♪"}</div>`).join("")}</div></div>`;
        else inst.c.innerHTML = `<div class="ly ${v}" style="width:${p.width}em">${head}<div class="ly-cur"></div>${v === "single" ? '<div class="ly-next"></div>' : ""}</div>`;
      }
      if (!ok) return;
      const t = eng.mediaPos() + num(p.offset);
      const lines = L.lines;
      let idx = -1;
      if (L.synced) { for (let i = 0; i < lines.length; i++) { if (lines[i].t <= t) idx = i; else break; } }
      else idx = Math.floor(clamp(t / Math.max(1, num(m.duration)), 0, 0.999) * lines.length);
      const cur = lines[idx], nxt = lines[idx + 1];
      const span = cur && nxt && L.synced ? Math.max(0.3, nxt.t - cur.t) : 4;
      const f = cur && L.synced ? clamp((t - cur.t) / span, 0, 1) : 0;
      inst.st.f = f;
      if (idx !== inst.st.idx) {
        inst.st.idx = idx;
        if (v === "karaoke") {
          const roll = inst.c.querySelector(".ly-roll"), els = roll.children;
          [...els].forEach((e, i) => { e.className = "ln" + (i === idx ? " on" : Math.abs(i - idx) === 1 ? " near" : ""); });
          const target = els[Math.max(0, idx)];
          const prev = inst.st.shown;
          // Smooth glide between neighbouring lines; an actual seek (or the first placement) snaps without scrolling through the song.
          const snap = prev == null || prev < -1 || Math.abs(idx - prev) > 2;
          inst.st.shown = idx;
          if (target) {
            if (snap) roll.style.transition = "none";
            roll.style.transform = `translateY(${-(target.offsetTop + target.offsetHeight / 2)}px)`;
            if (snap) { void roll.offsetHeight; roll.style.transition = ""; }
          }
        } else {
          const c = inst.c.querySelector(".ly-cur");
          const text = cur ? cur.x || "♪" : "♪";
          if (v === "kinetic") {
            const words = text.split(/\s+/);
            c.innerHTML = words.map((w2, i) => `<span class="kw" data-i="${i}">${esc(w2)}</span>`).join(" ");
            inst.st.words = words.length;
          } else if (v === "fill") c.innerHTML = `<span class="fl" data-t="${esc(text)}">${esc(text)}</span>`;
          else if (v === "typing") { c.innerHTML = `<span class="gt ty"></span><span class="cur">▍</span>`; inst.st.tyFull = text; inst.st.tyN = -1; }
          else c.innerHTML = `<span class="gt">${esc(text)}</span>`;
          c.classList.remove("in"); void c.offsetWidth; c.classList.add("in");
          const n = inst.c.querySelector(".ly-next");
          if (n) n.textContent = nxt ? nxt.x : "";
        }
      }
      if (v === "kinetic") {
        const shown = Math.ceil(f * (inst.st.words || 1) * 1.15 + 0.01);
        inst.c.querySelectorAll(".kw").forEach((e, i) => e.classList.toggle("on", i < shown));
      }
      if (v === "typing") {
        // typed along with the line: finished a little before the next one starts
        const full = inst.st.tyFull || "", n = L.synced ? Math.ceil(clamp(f * 1.35, 0, 1) * full.length) : full.length;
        if (n !== inst.st.tyN) { inst.st.tyN = n; const e = inst.c.querySelector(".ty"); if (e) e.textContent = full.slice(0, n); }
      }
    },
    onFrame(inst) {
      // follow the music every frame so a line changes exactly on time (the 1 s tick alone lags)
      if (variant(inst) === "karaoke" || variant(inst) === "typing") { this.tick(inst); return; }
      if (variant(inst) !== "fill") return;
      this.tick(inst);
      const fl = inst.c.querySelector(".fl");
      if (fl) {
        const p = P(inst), L = inst.eng.D.lyrics, m = inst.eng.D.media || {};
        if (!L || L.status !== "ok" || !L.synced) return;
        const t = inst.eng.mediaPos() + num(p.offset), i = inst.st.idx, cur = L.lines[i], nxt = L.lines[i + 1];
        const f = cur ? clamp((t - cur.t) / Math.max(0.3, (nxt ? nxt.t : cur.t + 4) - cur.t), 0, 1) : 0;
        fl.style.setProperty("--f", (f * 100).toFixed(1) + "%");
        void m;
      }
    },
  });

  // ---------- VISUALIZER ----------
  def("visualizer", {
    name: "Visualiseur", cat: "sound", icon: "music", desc: "Spectre de la musique : barres, anneau, onde, blob…", audio: () => true, frame: () => true,
    variants: [{ v: "bars", label: "Barres" }, { v: "mirror", label: "Miroir" }, { v: "ring", label: "Anneau" }, { v: "wave", label: "Onde" }, { v: "dots", label: "Points" }, { v: "blob", label: "Blob" }, { v: "line", label: "Ligne" }, { v: "circle", label: "Cercle" }, { v: "arc", label: "Arc" }],
    defaults: { variant: "bars", w: 26, h: 8, count: 48, sens: 1, gap: 0.3, round: true, peaks: false, c1: "", c2: "" },
    style: { accentAuto: "cover" },
    props: [
      { k: "variant", t: "variants" },
      { k: "w", l: "Largeur", t: "range", min: 4, max: 120, step: 0.5, f: "em" }, { k: "h", l: "Hauteur", t: "range", min: 2, max: 60, step: 0.5, f: "em" },
      { k: "count", l: "Nombre de barres", t: "range", min: 8, max: 128, step: 1, f: "int" },
      { k: "sens", l: "Sensibilité", t: "range", min: 0.3, max: 3, step: 0.05, f: "x" },
      { k: "gap", l: "Espacement", t: "range", min: 0, max: 0.8, step: 0.02, f: "pct", show: (p) => ["bars", "mirror", "circle", "dots", "arc"].includes(p.variant) },
      { k: "round", l: "Bouts arrondis", t: "toggle" }, { k: "peaks", l: "Repères de crête", t: "toggle", show: (p) => p.variant === "bars" },
      { k: "c1", l: "Couleur 1 (vide = accent)", t: "color", clear: true }, { k: "c2", l: "Couleur 2 (dégradé)", t: "color", clear: true },
    ],
    mount(inst) {
      const p = P(inst);
      inst.c.innerHTML = `<canvas class="vz" style="width:${p.w}em;height:${p.h}em"></canvas>`;
      inst.st.cv = inst.c.firstChild; inst.st.g = inst.st.cv.getContext("2d"); inst.st.sm = []; inst.st.pk = [];
      // size known without reading the layout every frame (a read right after the frame's style writes forces a full relayout)
      inst.st.ro = new ResizeObserver((es) => { const r = es[es.length - 1].contentRect; inst.st.cw = r.width; inst.st.ch = r.height; });
      inst.st.ro.observe(inst.st.cv);
    },
    onFrame(inst) {
      const p = P(inst), v = variant(inst), cv = inst.st.cv, g = inst.st.g, eng = inst.eng;
      const W = Math.round((inst.st.cw ?? cv.clientWidth) * eng.dpr), H = Math.round((inst.st.ch ?? cv.clientHeight) * eng.dpr);
      if (!W || !H) return;
      if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
      g.clearRect(0, 0, W, H);
      const n = clamp(Math.round(p.count || 48), 4, 128), src = eng.audio.b, sm = inst.st.sm, pk = inst.st.pk;
      for (let i = 0; i < n; i++) {
        const x = (i / n) * (src.length - 1), a = Math.floor(x), b = Math.min(src.length - 1, a + 1);
        const val = clamp((src[a] * (1 - (x - a)) + src[b] * (x - a)) * (p.sens || 1), 0, 1);
        sm[i] = (sm[i] || 0) + (val - (sm[i] || 0)) * (val > (sm[i] || 0) ? 0.55 : 0.18);
        pk[i] = Math.max((pk[i] || 0) - 0.008, sm[i]);
      }
      const acc = getComputedStyle(inst.body).getPropertyValue("--acc").trim() || "#c084fc";
      const c1 = p.c1 || acc, c2 = p.c2 || c1;
      const grad = v === "ring" || v === "circle" || v === "blob" ? g.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, Math.min(W, H) / 2) : g.createLinearGradient(0, H, 0, 0);
      grad.addColorStop(0, c1); grad.addColorStop(1, c2);
      g.fillStyle = grad; g.strokeStyle = grad;
      g.lineCap = p.round ? "round" : "butt"; g.lineJoin = "round";
      const gap = clamp(p.gap ?? 0.3, 0, 0.9);
      if (v === "bars" || v === "mirror" || v === "dots") {
        const bw = W / n, w = Math.max(1, bw * (1 - gap));
        for (let i = 0; i < n; i++) {
          const x = i * bw + (bw - w) / 2, hh = Math.max(w * 0.6, sm[i] * H * (v === "mirror" ? 0.5 : 1));
          if (v === "dots") {
            const dots = Math.max(1, Math.round(sm[i] * 12)), r = w / 2;
            for (let k = 0; k < dots; k++) { g.beginPath(); g.arc(x + r, H - r - k * (H / 12), r * 0.9, 0, 7); g.fill(); }
            continue;
          }
          const y = v === "mirror" ? H / 2 - hh : H - hh, h2 = v === "mirror" ? hh * 2 : hh;
          if (p.round && g.roundRect) { g.beginPath(); g.roundRect(x, y, w, h2, w / 2); g.fill(); } else g.fillRect(x, y, w, h2);
          if (p.peaks && v === "bars") g.fillRect(x, H - pk[i] * H - 3 * eng.dpr, w, 2 * eng.dpr);
        }
      } else if (v === "wave" || v === "line") {
        g.lineWidth = Math.max(1.5, H * 0.035);
        g.beginPath();
        for (let i = 0; i <= n; i++) {
          const val = sm[Math.min(n - 1, i)], x = (i / n) * W;
          const y = v === "wave" ? H / 2 + Math.sin(i * 0.9 + performance.now() / 300) * val * H * 0.45 : H - val * H * 0.92 - g.lineWidth;
          i ? g.lineTo(x, y) : g.moveTo(x, y);
        }
        g.stroke();
        if (v === "line") { g.lineTo(W, H); g.lineTo(0, H); g.globalAlpha = 0.25; g.fill(); g.globalAlpha = 1; }
      } else if (v === "arc") {
        // a rainbow of bars rising from a half circle at the bottom, bass on the left, treble on the right
        const cx = W / 2, cy = H * 0.98, R = Math.min(W / 2, H * 0.96), r0 = R * 0.42;
        g.lineWidth = Math.max(1.5, ((Math.PI * r0) / n) * (1 - gap));
        for (let i = 0; i < n; i++) {
          const a = Math.PI + ((i + 0.5) / n) * Math.PI, len = 2 + sm[i] * (R - r0) * 0.95;
          g.beginPath(); g.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); g.lineTo(cx + Math.cos(a) * (r0 + len), cy + Math.sin(a) * (r0 + len)); g.stroke();
        }
        g.lineWidth = 2 * eng.dpr; g.globalAlpha = 0.35 + eng.audio.sb * 0.5;
        g.beginPath(); g.arc(cx, cy, r0 * 0.88, Math.PI, Math.PI * 2); g.stroke(); g.globalAlpha = 1;
      } else {
        const R = Math.min(W, H) / 2, r0 = R * (v === "blob" ? 0.5 : 0.42), cx = W / 2, cy = H / 2;
        if (v === "blob") {
          g.beginPath();
          for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2 - Math.PI / 2, rr = r0 + sm[i % n] * (R - r0) * 0.95; const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr; i ? g.lineTo(x, y) : g.moveTo(x, y); }
          g.closePath(); g.globalAlpha = 0.85; g.fill(); g.globalAlpha = 1;
        } else {
          g.lineWidth = Math.max(1.5, ((Math.PI * 2 * r0) / n) * (1 - gap));
          for (let i = 0; i < n; i++) {
            const a = (i / n) * Math.PI * 2 - Math.PI / 2, len = 2 + sm[i] * (R - r0) * 0.95;
            g.beginPath(); g.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); g.lineTo(cx + Math.cos(a) * (r0 + len), cy + Math.sin(a) * (r0 + len)); g.stroke();
          }
          if (v === "ring") { g.lineWidth = 2 * eng.dpr; g.beginPath(); g.arc(cx, cy, r0 * 0.9 + eng.audio.sb * r0 * 0.12, 0, 7); g.stroke(); }
        }
      }
    },
  });

  // ---------- AUDIO OUTPUT ----------
  const devIcon = (k) => (k === "headphones" ? "headphones" : k === "hdmi" ? "hdmi" : "speaker");
  def("audioout", {
    name: "Sortie audio", cat: "sound", icon: "vol", desc: "Casque ou enceintes, volume et niveau en direct", interactive: true,
    variants: [{ v: "card", label: "Carte", s: GLASS }, { v: "pill", label: "Pastille", s: { ...GLASS, radius: 3, pad: 0.55 } }, { v: "minimal", label: "Minimal" }, { v: "ring", label: "Anneau" }, { v: "slider", label: "Curseur vertical", s: GLASS }, { v: "knob", label: "Molette", s: { align: "center" } }],
    defaults: { variant: "card", meter: true, name: true },
    style: { weight: 600, align: "left", size: 0.9 },
    props: [{ k: "variant", t: "variants" }, { k: "name", l: "Nom de l'appareil", t: "toggle" }, { k: "meter", l: "Niveau du son en direct", t: "toggle" }, { t: "hint", html: "Clique sur la barre pour régler le volume, molette pour l'ajuster, icône pour couper le son." }],
    feeds: () => ["audioOut"],
    mount(inst) { inst.st.k = ""; this.data(inst); },
    data(inst) {
      const p = P(inst), v = variant(inst), a = inst.eng.D.audioOut;
      if (!a) { inst.c.innerHTML = `<div class="ao-wait">${ico("vol")} …</div>`; inst.st.k = ""; return; }
      const key = v + a.name + a.kind + a.muted + p.meter + p.name;
      if (key !== inst.st.k) {
        inst.st.k = key;
        const icon = `<button class="ao-ic" data-act="vol:mute" title="Couper le son">${ico(a.muted ? "mute" : devIcon(a.kind))}</button>`;
        const label = a.kind === "headphones" ? "Casque" : a.kind === "hdmi" ? "Écran" : "Enceintes";
        const bar = `<div class="ao-bar" data-act="vol:set" data-axis="x"><i class="lv"></i><i class="vl"></i></div>`;
        if (v === "card") inst.c.innerHTML = `<div class="ao card">${icon}<div class="ao-i"><div class="ao-n">${p.name ? esc(a.name) : label}</div>${bar}</div><b class="ao-p"></b></div>`;
        else if (v === "pill") inst.c.innerHTML = `<div class="ao pill">${icon}${bar}<b class="ao-p"></b></div>`;
        else if (v === "minimal") inst.c.innerHTML = `<div class="ao min">${icon}<b class="ao-p gt"></b>${p.name ? `<span class="ao-n">${esc(a.name)}</span>` : ""}</div>`;
        else if (v === "ring") inst.c.innerHTML = `<div class="ao ring"><div class="rg sm"><svg viewBox="-100 -100 200 200"><circle r="80" class="bg" stroke-width="14"/><circle r="80" class="fg r0" stroke-width="14" transform="rotate(-90)"/><circle r="62" class="lvr" /></svg><div class="ctr">${icon}<b class="ao-p"></b></div></div>${p.name ? `<div class="sub">${esc(a.name)}</div>` : ""}</div>`;
        else if (v === "knob") inst.c.innerHTML = `<div class="ao knob"><div class="kn" data-act="vol:mute" title="Molette : volume · clic : couper le son"><i class="kn-dot"></i><span class="kn-ic">${ico(a.muted ? "mute" : devIcon(a.kind))}</span></div><b class="ao-p"></b>${p.name ? `<span class="ao-n">${esc(a.name)}</span>` : ""}</div>`;
        else inst.c.innerHTML = `<div class="ao vert"><b class="ao-p"></b><div class="ao-bar v" data-act="vol:set" data-axis="y"><i class="lv"></i><i class="vl"></i></div>${icon}</div>`;
        inst.root.dataset.wheel = "vol";
      }
      const vol = Math.round(a.volume * 100);
      inst.c.querySelectorAll(".ao-p").forEach((e) => (e.textContent = a.muted ? "Muet" : vol + " %"));
      const vert = v === "slider";
      inst.c.querySelectorAll(".ao-bar .vl").forEach((e) => (e.style[vert ? "height" : "width"] = (a.muted ? 0 : vol) + "%"));
      inst.c.querySelectorAll(".ao-bar .lv").forEach((e) => { e.style.display = p.meter ? "" : "none"; e.style[vert ? "height" : "width"] = Math.round(clamp(a.peak, 0, 1) * vol) + "%"; });
      const fg = inst.c.querySelector(".ring .fg");
      if (fg) fg.setAttribute("stroke-dasharray", `${(2 * Math.PI * 80 * (a.muted ? 0 : a.volume)).toFixed(1)} 600`);
      const kn = inst.c.querySelector(".kn");
      if (kn) { kn.style.setProperty("--v", (a.muted ? 0 : a.volume).toFixed(3)); kn.style.setProperty("--pk", p.meter ? clamp(a.peak, 0, 1).toFixed(3) : "0"); }
      const lvr = inst.c.querySelector(".lvr");
      if (lvr) lvr.style.opacity = p.meter ? (0.1 + a.peak * 0.6).toFixed(2) : 0;
    },
  });

  def("vumeter", {
    name: "VU-mètre", cat: "sound", icon: "bars", desc: "Le niveau réel qui sort de ton casque", feeds: () => ["audioOut"], frame: () => true,
    variants: [{ v: "leds", label: "LED" }, { v: "needle", label: "Aiguille", s: { font: "Michroma" } }, { v: "bars", label: "Barres" }, { v: "pulse", label: "Pulsation" }, { v: "tubes", label: "Tubes" }],
    defaults: { variant: "leds", stereo: true, segments: 20, colors: true },
    style: { size: 0.9 },
    props: [{ k: "variant", t: "variants" }, { k: "stereo", l: "Gauche / droite séparés", t: "toggle" }, { k: "segments", l: "Segments", t: "range", min: 8, max: 40, step: 1, f: "int", show: (p) => p.variant === "leds" }, { k: "colors", l: "Vert → rouge", t: "toggle" }],
    mount(inst) {
      const p = P(inst), v = variant(inst), ch = p.stereo ? ["L", "R"] : ["M"];
      if (v === "leds") inst.c.innerHTML = `<div class="vu leds">${ch.map((c) => `<div class="row"><small>${c}</small>${Array.from({ length: p.segments }, (_, i) => `<i class="${p.colors ? (i / p.segments > 0.85 ? "r" : i / p.segments > 0.65 ? "y" : "g") : ""}"></i>`).join("")}</div>`).join("")}</div>`;
      else if (v === "needle") inst.c.innerHTML = `<div class="vu needle">${ch.map((c) => `<svg viewBox="-60 -62 120 70"><path d="M-48 -8 A50 50 0 0 1 48 -8" class="sc"/><path d="M28 -40 A50 50 0 0 1 48 -8" class="red"/>${[-50, -30, -10, 10, 30, 50].map((a) => `<line x1="0" y1="-44" x2="0" y2="-52" transform="rotate(${a})"/>`).join("")}<text y="-18">VU ${c === "M" ? "" : c}</text><line class="nd" x1="0" y1="0" x2="0" y2="-50"/><circle r="4"/></svg>`).join("")}</div>`;
      else if (v === "bars") inst.c.innerHTML = `<div class="vu bars">${ch.map(() => `<div class="col"><i></i><b></b></div>`).join("")}</div>`;
      else if (v === "tubes") inst.c.innerHTML = `<div class="vu tubes ${p.colors ? "hot" : ""}">${ch.map((c) => `<div class="tube"><div class="gl"><i></i><b></b></div><small>${c === "M" ? "" : c}</small></div>`).join("")}</div>`;
      else inst.c.innerHTML = `<div class="vu pulse"><i></i><i></i><i></i></div>`;
      inst.st.lv = [0, 0]; inst.st.pk = [0, 0];
    },
    onFrame(inst) {
      const p = P(inst), v = variant(inst), a = inst.eng.D.audioOut || { l: 0, r: 0, peak: 0 };
      const target = p.stereo ? [a.l || 0, a.r || 0] : [a.peak || 0];
      target.forEach((x, i) => {
        const db = x > 0 ? clamp((20 * Math.log10(x) + 48) / 48, 0, 1) : 0;
        inst.st.lv[i] += (db - inst.st.lv[i]) * (db > inst.st.lv[i] ? 0.5 : 0.12);
        inst.st.pk[i] = Math.max(inst.st.pk[i] - 0.006, inst.st.lv[i]);
      });
      if (v === "leds") inst.c.querySelectorAll(".row").forEach((r, i) => { const segs = r.querySelectorAll("i"), n = Math.round(inst.st.lv[i] * segs.length), pk = Math.round(inst.st.pk[i] * segs.length) - 1; segs.forEach((s, k) => s.classList.toggle("on", k < n || k === pk)); });
      else if (v === "needle") inst.c.querySelectorAll(".nd").forEach((n, i) => n.setAttribute("transform", `rotate(${(-50 + inst.st.lv[i] * 100).toFixed(1)})`));
      else if (v === "tubes") inst.c.querySelectorAll(".gl").forEach((c, i) => { c.firstChild.style.transform = `scaleY(${inst.st.lv[i].toFixed(3)})`; c.lastChild.style.bottom = (inst.st.pk[i] * 100).toFixed(1) + "%"; });
      else if (v === "bars") inst.c.querySelectorAll(".col").forEach((c, i) => { c.firstChild.style.height = inst.st.lv[i] * 100 + "%"; c.lastChild.style.bottom = inst.st.pk[i] * 100 + "%"; });
      else inst.c.querySelectorAll(".pulse i").forEach((e, i) => (e.style.transform = `scale(${(0.4 + inst.st.lv[0] * (0.6 + i * 0.35)).toFixed(3)})`));
    },
  });

  // ---------- PC STATS ----------
  const MET = {
    cpu: { l: "CPU", u: " %", ic: "cpu", get: (s) => s.cpu, max: 100 },
    gpu: { l: "GPU", u: " %", ic: "gpu", get: (s) => (s.gpu >= 0 ? s.gpu : null), max: 100 },
    ram: { l: "RAM", u: " %", ic: "ram", get: (s) => s.ram, sub: (s) => `${s.ramUsed} / ${s.ramTotal} Go`, max: 100 },
    vram: { l: "VRAM", u: " %", ic: "gpu", get: (s) => (s.vramTotal > 0 ? (s.vramUsed / s.vramTotal) * 100 : null), sub: (s) => `${s.vramUsed} / ${s.vramTotal} Go`, max: 100 },
    gpuTemp: { l: "Temp. GPU", u: " °C", ic: "temp", get: (s) => (s.gpuTemp >= 0 ? s.gpuTemp : null), max: 95, warn: [65, 80] },
    gpuPower: { l: "Conso GPU", u: " W", ic: "power", get: (s) => (s.gpuPower >= 0 ? s.gpuPower : null), max: 200 },
    gpuFan: { l: "Ventilo GPU", u: " %", ic: "fan", get: (s) => (s.gpuFan >= 0 ? s.gpuFan : null), max: 100 },
    netDown: { l: "Réception", ic: "down", get: (s) => s.netDown, fmt: fmtBytes, auto: true },
    netUp: { l: "Envoi", ic: "up", get: (s) => s.netUp, fmt: fmtBytes, auto: true },
    disk: { l: "Disque", ic: "disk", u: " %", get: (s) => (s.diskTotal ? (1 - s.diskFree / s.diskTotal) * 100 : null), sub: (s) => `${s.diskFree} Go libres`, max: 100 },
  };
  HW.METRICS = MET;
  const metOpts = Object.entries(MET).map(([k, m]) => [k, m.l]);
  function metVal(eng, k) {
    const s = eng.D.sys, m = MET[k];
    if (!s || !m) return { v: null, txt: "…", f: 0, m };
    const v = m.get(s);
    if (v == null || !isFinite(v)) return { v: null, txt: "–", f: 0, m };
    const hist = eng.hist[k] || [];
    const max = m.auto ? Math.max(1, ...hist) : m.max;
    return { v, txt: m.fmt ? m.fmt(v) : Math.round(v) + m.u, f: clamp(v / max, 0, 1), m, sub: m.sub ? m.sub(s) : "" };
  }
  const warnColor = (k, v) => { const w = MET[k].warn || [60, 85]; return v >= w[1] ? "#f87171" : v >= w[0] ? "#fbbf24" : ""; };
  function spark(hist, max, w = 100, h = 30) {
    if (!hist.length) return "";
    const mx = Math.max(max || 1, ...hist), pts = hist.map((v, i) => `${((i / Math.max(1, hist.length - 1)) * w).toFixed(1)},${(h - (v / mx) * h).toFixed(1)}`).join(" ");
    return `<svg class="spk" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none"><polyline points="0,${h} ${pts} ${w},${h}" class="fillp"/><polyline points="${pts}"/></svg>`;
  }
  def("stat", {
    name: "Mesure PC", cat: "pc", icon: "cpu", desc: "CPU, GPU, températures, RAM, réseau…", feeds: () => ["sys"],
    variants: [{ v: "ring", label: "Anneau" }, { v: "gauge", label: "Jauge" }, { v: "bar", label: "Barre" }, { v: "number", label: "Chiffre", s: { font: "Orbitron", weight: 700 } }, { v: "spark", label: "Courbe", s: GLASS }, { v: "card", label: "Carte", s: GLASS }, { v: "battery", label: "Batterie" }],
    defaults: { variant: "ring", metric: "cpu", label: "", warn: true },
    style: { weight: 600, size: 0.9 },
    props: [{ k: "variant", t: "variants" }, { k: "metric", l: "Mesure", t: "select", o: metOpts }, { k: "label", l: "Nom affiché", t: "text", ph: "Automatique" }, { k: "warn", l: "Couleur selon la charge", t: "toggle" }],
    mount(inst) { this.data(inst); },
    data(inst) {
      const p = P(inst), v = variant(inst), r = metVal(inst.eng, p.metric), label = esc(p.label || r.m.l);
      const col = p.warn && r.v != null && !r.m.auto ? warnColor(p.metric, r.m.u === " %" ? r.v : (r.v / (r.m.max || 100)) * 100) : "";
      inst.body.style.setProperty("--warn", col || "var(--acc)");
      const hist = inst.eng.hist[p.metric] || [];
      if (v === "ring") inst.c.innerHTML = `<div class="rg sm st"><svg viewBox="-100 -100 200 200"><circle r="80" class="bg" stroke-width="14"/><circle r="80" class="fg wv" stroke-width="14" transform="rotate(-90)" ${arc(80, r.f)}/></svg><div class="ctr"><b class="gt">${r.txt}</b><small>${label}</small></div></div>`;
      else if (v === "gauge") inst.c.innerHTML = `<div class="gauge"><svg viewBox="-100 -100 200 120"><path d="M-80 0 A80 80 0 0 1 80 0" class="bg"/><path d="M-80 0 A80 80 0 0 1 80 0" class="fg wv" stroke-dasharray="${(Math.PI * 80 * r.f).toFixed(1)} 999"/></svg><div class="gv"><b class="gt">${r.txt}</b><small>${label}</small></div></div>`;
      else if (v === "bar") inst.c.innerHTML = `<div class="pg st"><div class="pg-h"><span>${ico(r.m.ic)} ${label}</span><b class="gt">${r.txt}</b></div><div class="bar"><i class="wv" style="width:${r.f * 100}%"></i></div>${r.sub ? `<small class="dim">${esc(r.sub)}</small>` : ""}</div>`;
      else if (v === "battery") inst.c.innerHTML = `<div class="batt st"><div class="cell"><i class="wv" style="width:${(r.f * 100).toFixed(1)}%"></i><span>${r.txt}</span></div><div class="nub"></div></div><div class="sub">${ico(r.m.ic)} ${label}</div>`;
      else if (v === "number") inst.c.innerHTML = `<div class="num-st"><b class="gt">${r.txt}</b><small>${label}</small></div>`;
      else if (v === "spark") inst.c.innerHTML = `<div class="spark-st"><div class="pg-h"><span>${ico(r.m.ic)} ${label}</span><b class="gt">${r.txt}</b></div>${spark(hist, r.m.auto ? 0 : r.m.max)}</div>`;
      else inst.c.innerHTML = `<div class="card-st"><span class="ic">${ico(r.m.ic)}</span><div><small>${label}</small><b class="gt">${r.txt}</b>${r.sub ? `<small class="dim">${esc(r.sub)}</small>` : ""}</div>${spark(hist, r.m.auto ? 0 : r.m.max, 60, 24)}</div>`;
    },
  });

  def("sysmon", {
    name: "Moniteur PC", cat: "pc", icon: "gpu", desc: "Tout ton PC dans un panneau façon HUD", feeds: () => ["sys"],
    variants: [{ v: "hud", label: "HUD", s: { font: "Share Tech Mono", weight: 400, bg: "hud", bgAlpha: 0.25, color: "#a5f3fc", accent: "#22d3ee" } }, { v: "list", label: "Liste", s: GLASS }, { v: "tiles", label: "Tuiles", s: GLASS }, { v: "line", label: "Ligne" }, { v: "rings", label: "Anneaux" }],
    defaults: { variant: "hud", metrics: ["cpu", "gpu", "gpuTemp", "ram", "vram", "netDown"], names: true, title: "SYSTÈME" },
    style: { align: "left", size: 0.85, weight: 500 },
    props: [{ k: "variant", t: "variants" }, { k: "metrics", l: "Mesures", t: "multi", o: metOpts }, { k: "title", l: "Titre", t: "text", show: (p) => p.variant === "hud" }, { k: "names", l: "Noms du processeur / de la carte graphique", t: "toggle", show: (p) => p.variant !== "line" }],
    mount(inst) { this.data(inst); },
    data(inst) {
      const p = P(inst), v = variant(inst), s = inst.eng.D.sys || {}, ms = (p.metrics || []).filter((k) => MET[k]);
      const rows = ms.map((k) => ({ k, ...metVal(inst.eng, k) }));
      if (v === "line") { inst.c.innerHTML = `<span class="gt">${rows.map((r) => `${r.m.l} ${r.txt}`).join("  ·  ")}</span>`; return; }
      const names = p.names && (s.cpuName || s.gpuName) ? `<div class="names">${esc(s.cpuName || "")}${s.gpuName ? `<br>${esc(s.gpuName)}` : ""}</div>` : "";
      if (v === "rings") {
        // up to five metrics as nested rings, each with its colour in the legend
        const RC = ["var(--acc)", "#22d3ee", "#f472b6", "#4ade80", "#fbbf24"], rr = rows.slice(0, 5);
        inst.c.innerHTML = `<div class="sm-rings"><div class="rg"><svg viewBox="-100 -100 200 200">${rr.map((r, i) => { const R = 88 - i * 17; return `<circle r="${R}" class="bg" stroke-width="11"/><circle r="${R}" class="fg" stroke-width="11" transform="rotate(-90)" style="stroke:${RC[i]}" ${arc(R, r.f)}/>`; }).join("")}</svg></div><div class="lg">${rr.map((r, i) => `<div><i style="background:${RC[i]}"></i><span>${r.m.l}</span><b class="gt">${r.txt}</b></div>`).join("")}</div></div>${names}`;
        return;
      }
      if (v === "tiles") { inst.c.innerHTML = `<div class="tiles">${rows.map((r) => `<div class="tl"><div class="rg xs"><svg viewBox="-100 -100 200 200"><circle r="78" class="bg" stroke-width="18"/><circle r="78" class="fg" stroke-width="18" transform="rotate(-90)" ${arc(78, r.f)}/></svg></div><b class="gt">${r.txt}</b><small>${r.m.l}</small></div>`).join("")}</div>${names}`; return; }
      inst.c.innerHTML = `${v === "hud" && p.title ? `<div class="hud-t">${esc(p.title)}<span></span></div>` : ""}<div class="sm-list">${rows.map((r) => `<div class="row"><span>${ico(r.m.ic)}${r.m.l}</span><div class="bar"><i style="width:${r.f * 100}%"></i></div><b class="gt">${r.txt}</b></div>`).join("")}</div>${names}`;
    },
  });

  // ---------- WEATHER ----------
  const cityFeed = (p) => ["weather:" + String(p.city || "Paris").trim()];
  const wxData = (inst) => inst.eng.D.weather[String(P(inst).city || "Paris").trim()];
  def("weather", {
    name: "Météo", cat: "sky", icon: "sun", desc: "Météo en direct de ta ville, icônes animées", feeds: cityFeed,
    variants: [{ v: "big", label: "Grande" }, { v: "card", label: "Carte", s: GLASS }, { v: "sky", label: "Ciel", s: { radius: 1.6, pad: 1.2 } }, { v: "minimal", label: "Minimal" }, { v: "line", label: "Ligne" }, { v: "poster", label: "Affiche", s: { font: "Anton", weight: 400, upper: true } }],
    defaults: { variant: "big", city: "Paris", details: true },
    style: { weight: 500, align: "left" },
    props: [{ k: "variant", t: "variants" }, { k: "city", l: "Ville", t: "text", ph: "Paris, Saint-Denis, Tokyo…" }, { k: "details", l: "Détails (ressenti, vent, humidité)", t: "toggle", show: (p) => ["card", "sky", "big", "poster"].includes(p.variant) }],
    mount(inst) { this.data(inst); },
    data(inst) {
      const p = P(inst), v = variant(inst), w = wxData(inst);
      if (!w) { inst.c.innerHTML = `<div class="wx-wait">${wxIcon(1)}<span>Météo de ${esc(p.city || "…")}…</span></div>`; return; }
      if (w.error) { inst.c.innerHTML = `<div class="wx-wait"><span>${esc(w.error)}</span></div>`; return; }
      const desc = WX[w.code] || "", icon = wxIcon(w.code, w.isDay);
      const det = p.details ? `<div class="wx-det"><span>${ico("temp")} ressenti ${w.feels}°</span><span>${ico("wind")} ${w.wind} km/h</span><span>${ico("drop")} ${w.humidity} %</span></div>` : "";
      const d0 = (w.days || [])[0] || {};
      if (v === "big") inst.c.innerHTML = `<div class="wx-big">${icon}<div><b class="gt">${w.temp}°</b><div class="d">${desc}</div><div class="c">${esc(w.city)} · ${d0.max}° / ${d0.min}°</div></div></div>${det}`;
      else if (v === "card") inst.c.innerHTML = `<div class="wx-card"><div class="top"><div><div class="c">${esc(w.city)}</div><b class="gt">${w.temp}°</b></div>${icon}</div><div class="d">${desc} · ${d0.max}° / ${d0.min}°</div>${det}</div>`;
      else if (v === "sky") { inst.body.dataset.sky = wxKind(w.code) + (w.isDay ? "-d" : "-n"); inst.c.innerHTML = `<div class="wx-sky">${icon}<b class="gt">${w.temp}°</b><div class="d">${desc}</div><div class="c">${esc(w.city)}</div>${det}</div>`; }
      else if (v === "poster") inst.c.innerHTML = `<div class="wx-poster"><div class="c">${esc(w.city)}</div><b class="gt">${w.temp}°</b><div class="d">${icon}<span>${desc}<small>${d0.max}° / ${d0.min}°</small></span></div>${det}</div>`;
      else if (v === "minimal") inst.c.innerHTML = `<div class="wx-min">${icon}<b class="gt">${w.temp}°</b></div>`;
      else inst.c.innerHTML = `<div class="wx-line">${icon}<span class="gt">${w.temp}° · ${desc} · ${esc(w.city)}</span></div>`;
    },
  });

  def("forecast", {
    name: "Prévisions", cat: "sky", icon: "sun", desc: "Les prochains jours ou les prochaines heures", feeds: cityFeed,
    variants: [{ v: "row", label: "En ligne", s: GLASS }, { v: "column", label: "En colonne", s: GLASS }, { v: "chips", label: "Bulles" }, { v: "graph", label: "Courbe", s: GLASS }],
    defaults: { variant: "row", city: "Paris", mode: "days", count: 5 },
    style: { weight: 500, size: 0.85 },
    props: [{ k: "variant", t: "variants" }, { k: "city", l: "Ville", t: "text" }, { k: "mode", l: "Afficher", t: "select", o: [["days", "Les jours"], ["hours", "Les heures"]] }, { k: "count", l: "Combien", t: "range", min: 2, max: 7, step: 1, f: "int" }],
    mount(inst) { this.data(inst); },
    data(inst) {
      const p = P(inst), v = variant(inst), w = wxData(inst);
      if (!w || w.error) { inst.c.innerHTML = `<div class="wx-wait"><span>${w ? esc(w.error) : "Prévisions…"}</span></div>`; return; }
      const list = p.mode === "hours"
        ? (w.hours || []).slice(0, p.count).map((x) => ({ l: x.time.slice(11, 13) + " h", ic: wxIcon(x.code, true), t: x.t + "°", t2: "", n: num(x.t) }))
        : (w.days || []).slice(0, p.count).map((x, i) => ({ l: i === 0 ? "Auj." : DAYS[new Date(x.date + "T12:00").getDay()].slice(0, 3) + ".", ic: wxIcon(x.code, true), t: x.max + "°", t2: x.min + "°", rain: x.rain, n: num(x.max), n2: num(x.min) }));
      if (v === "graph" && list.length > 1) {
        // the temperature as a curve over the icons: highs (and lows for days), one column per day or hour
        const all = list.flatMap((x) => (x.n2 != null ? [x.n, x.n2] : [x.n])), lo = Math.min(...all), hi = Math.max(...all), span = Math.max(1, hi - lo);
        const W = list.length * 100, y = (t) => 12 + (1 - (t - lo) / span) * 66;
        const pts = (k) => list.map((x, i) => `${i * 100 + 50},${y(x[k]).toFixed(1)}`).join(" ");
        const lows = list[0].n2 != null ? `<polyline points="${pts("n2")}" class="lo"/>` : "";
        inst.c.innerHTML = `<div class="fc-graph" style="width:${list.length * 3.6}em"><svg viewBox="0 0 ${W} 90" preserveAspectRatio="none"><polyline points="${pts("n")}" class="hi"/>${lows}</svg><div class="cols">${list.map((x) => `<div class="fd"><div class="pl"><b class="gt" style="top:${((y(x.n) / 90) * 100).toFixed(1)}%">${x.t}</b>${x.n2 != null ? `<i style="top:${((y(x.n2) / 90) * 100).toFixed(1)}%">${x.t2}</i>` : ""}</div><div class="bot">${x.ic}<small>${x.l}</small></div></div>`).join("")}</div></div>`;
        return;
      }
      inst.c.innerHTML = `<div class="fc fc-${v}">${list.map((x) => `<div class="fd"><small>${x.l}</small>${x.ic}<b class="gt">${x.t}</b>${x.t2 ? `<i>${x.t2}</i>` : ""}</div>`).join("")}</div>`;
    },
  });

  def("sun", {
    name: "Soleil", cat: "sky", icon: "sun", desc: "Lever, coucher et course du soleil", feeds: cityFeed, every: 60000,
    variants: [{ v: "arc", label: "Arc" }, { v: "text", label: "Texte" }, { v: "dial", label: "Cadran 24 h" }],
    defaults: { variant: "arc", city: "Paris" },
    style: { weight: 500, size: 0.9 },
    props: [{ k: "variant", t: "variants" }, { k: "city", l: "Ville", t: "text" }],
    mount(inst) { this.data(inst); },
    tick(inst) { this.data(inst); },
    data(inst) {
      const w = wxData(inst), v = variant(inst);
      if (!w || w.error || !w.sunrise) { inst.c.innerHTML = `<div class="wx-wait"><span>Soleil…</span></div>`; return; }
      const rise = new Date(w.sunrise), set = new Date(w.sunset), now = new Date();
      const f = clamp((now - rise) / (set - rise), 0, 1), up = now > rise && now < set;
      const hhmm = (d) => pad2(d.getHours()) + ":" + pad2(d.getMinutes());
      if (v === "text") { inst.c.innerHTML = `<span class="gt">${ico("sun")} ${hhmm(rise)} → ${hhmm(set)}</span>`; return; }
      if (v === "dial") {
        // the whole day on a dial: midnight at the bottom, noon at the top, daylight as a golden arc
        const ang = (d) => ((d.getHours() + d.getMinutes() / 60) / 24) * Math.PI * 2 + Math.PI / 2;
        const pt = (a, r) => `${(Math.cos(a) * r).toFixed(1)} ${(Math.sin(a) * r).toFixed(1)}`;
        const a1 = ang(rise), a2 = ang(set), an = ang(now), large = ((a2 - a1 + Math.PI * 2) % (Math.PI * 2)) > Math.PI ? 1 : 0;
        const dl = (set - rise) / 3600000;
        inst.c.innerHTML = `<div class="sun-dial"><svg viewBox="-100 -100 200 200"><circle r="80" class="trk"/><path d="M${pt(a1, 80)} A80 80 0 ${large} 1 ${pt(a2, 80)}" class="day"/>${[0, 6, 12, 18].map((h) => { const a = (h / 24) * Math.PI * 2 + Math.PI / 2; return `<text x="${(Math.cos(a) * 62).toFixed(1)}" y="${(Math.sin(a) * 62).toFixed(1)}">${h}</text>`; }).join("")}<line x1="0" y1="0" x2="${(Math.cos(an) * 80).toFixed(1)}" y2="${(Math.sin(an) * 80).toFixed(1)}" class="hand"/><circle cx="${(Math.cos(an) * 80).toFixed(1)}" cy="${(Math.sin(an) * 80).toFixed(1)}" r="9" class="${up ? "s" : "m"}"/></svg><div class="sun-t"><span>${ico("up")} ${hhmm(rise)}</span><span>${Math.floor(dl)} h ${pad2(Math.round((dl % 1) * 60))} de jour</span><span>${ico("down")} ${hhmm(set)}</span></div></div>`;
        return;
      }
      const a = Math.PI * (1 - f), x = Math.cos(a) * 80, y = -Math.sin(a) * 80;
      inst.c.innerHTML = `<div class="sunw"><svg viewBox="-100 -95 200 110"><path d="M-80 0 A80 80 0 0 1 80 0" class="trk"/><path d="M-80 0 A80 80 0 0 1 80 0" class="done" stroke-dasharray="${(Math.PI * 80 * f).toFixed(1)} 999"/><line x1="-96" x2="96" y1="0" y2="0" class="hz"/>${up ? `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="9" class="s"/>` : ""}</svg><div class="sun-t"><span>${ico("up")} ${hhmm(rise)}</span><span>${ico("down")} ${hhmm(set)}</span></div></div>`;
    },
  });

  // ---------- IMAGE / SHAPE ----------
  const CLIPS = {
    rect: "", round: "", circle: "circle(50%)", hexagon: "polygon(25% 3%,75% 3%,100% 50%,75% 97%,25% 97%,0 50%)", diamond: "polygon(50% 0,100% 50%,50% 100%,0 50%)",
    star: "polygon(50% 0,61% 35%,98% 35%,68% 57%,79% 91%,50% 70%,21% 91%,32% 57%,2% 35%,39% 35%)",
    heart: "path('M50 92C10 62 0 42 0 26 0 11 12 0 26 0c10 0 18 5 24 14C56 5 64 0 74 0c14 0 26 11 26 26 0 16-10 36-50 66z')",
    triangle: "polygon(50% 2%,98% 96%,2% 96%)", blob: "",
  };
  const shapeOpts = [["rect", "Rectangle"], ["round", "Arrondi"], ["circle", "Cercle"], ["blob", "Blob animé"], ["hexagon", "Hexagone"], ["diamond", "Losange"], ["triangle", "Triangle"], ["star", "Étoile"], ["heart", "Cœur"]];
  def("image", {
    name: "Image / GIF", cat: "deco", icon: "image", desc: "Ton image, GIF, sticker ou petite vidéo",
    variants: [{ v: "plain", label: "Simple" }, { v: "frame", label: "Cadre", s: { bg: "solid", bgColor: "#ffffff", bgAlpha: 1, pad: 0.4, radius: 0.4 } }, { v: "polaroid", label: "Polaroïd", s: { font: "Caveat" } }, { v: "sticker", label: "Sticker" }, { v: "halo", label: "Halo" }],
    defaults: { variant: "plain", url: "", w: 12, h: 0, fit: "cover", shape: "round", caption: "" },
    props: [
      { k: "variant", t: "variants" }, { k: "url", l: "Image", t: "image" },
      { k: "w", l: "Largeur", t: "range", min: 2, max: 80, step: 0.5, f: "em" }, { k: "h", l: "Hauteur (0 = proportions de l'image)", t: "range", min: 0, max: 80, step: 0.5, f: "em0" },
      { k: "fit", l: "Cadrage", t: "select", o: [["cover", "Remplir"], ["contain", "Entière"]], show: (p) => p.h > 0 },
      { k: "shape", l: "Forme", t: "select", o: shapeOpts }, { k: "caption", l: "Légende", t: "text", show: (p) => p.variant === "polaroid" },
    ],
    mount(inst) {
      const p = P(inst), v = variant(inst);
      const size = `width:${p.w}em;${p.h ? `height:${p.h}em;object-fit:${p.fit};` : ""}`;
      const clip = CLIPS[p.shape] ? `clip-path:${CLIPS[p.shape]};` : "";
      const rad = p.shape === "round" ? "border-radius:1em;" : p.shape === "blob" ? "" : "";
      const isVid = /\.(mp4|webm)(\?|$)/i.test(p.url || "");
      const media = !p.url ? `<div class="img-ph" style="width:${p.w}em;height:${p.h || p.w * 0.66}em">${ico("image")}<span>Choisis une image</span></div>`
        : isVid ? `<video src="${esc(p.url)}" autoplay muted loop playsinline style="${size}${clip}${rad}" class="${p.shape === "blob" ? "blob" : ""}"></video>`
          : `<img src="${esc(p.url)}" alt="" draggable="false" style="${size}${clip}${rad}" class="${p.shape === "blob" ? "blob" : ""}">`;
      // halo: a blurred copy of the picture glows behind it (a still copy, even for a video, so nothing decodes twice)
      const halo = v === "halo" && p.url && !isVid ? `<img src="${esc(p.url)}" alt="" class="halo" style="${size}${clip}${rad}">` : "";
      inst.c.innerHTML = v === "polaroid" ? `<div class="pola">${media}<div class="cap">${esc(p.caption)}</div></div>` : `<div class="imgw v-${v}">${halo}${media}</div>`;
    },
  });

  def("shape", {
    name: "Forme", cat: "deco", icon: "sparkles", desc: "Panneau en verre, cercle, blob, ligne… pour décorer",
    variants: [{ v: "panel", label: "Panneau verre", s: { bg: "glass", bgAlpha: 0.2 } }, { v: "liquid", label: "Liquid glass", s: { bg: "liquid", bgAlpha: 0.12 } }, { v: "gradient", label: "Dégradé", s: { bg: "gradient", bgAlpha: 0.85 } }, { v: "neon", label: "Néon", s: { bg: "neon", bgAlpha: 0.05 } }, { v: "outline", label: "Contour", s: { bg: "outline", border: 2, borderAlpha: 0.8 } }, { v: "aurora", label: "Aurore", s: { bg: "none" } }],
    defaults: { variant: "panel", shape: "round", w: 18, h: 10 },
    style: { bg: "glass", pad: 0 },
    props: [{ k: "variant", t: "variants" }, { k: "shape", l: "Forme", t: "select", o: shapeOpts }, { k: "w", l: "Largeur", t: "range", min: 0.2, max: 120, step: 0.2, f: "em" }, { k: "h", l: "Hauteur", t: "range", min: 0.1, max: 120, step: 0.1, f: "em" }, { t: "hint", html: "Les couleurs et la transparence se règlent dans l'onglet Fond. Mets la forme derrière d'autres widgets avec « Calques »." }],
    mount(inst) {
      const p = P(inst);
      inst.c.innerHTML = `<div class="shp" style="width:${p.w}em;height:${p.h}em"></div>`;
      inst.body.style.setProperty("--clip", CLIPS[p.shape] || "none");
      inst.body.classList.toggle("blobby", p.shape === "blob");
      inst.body.style.setProperty("--rad", p.shape === "rect" ? "0" : p.shape === "circle" || p.shape === "blob" ? "50%" : `${inst.s.radius}em`);
    },
  });

  // ---------- LAUNCHER ----------
  def("launcher", {
    name: "Raccourcis", cat: "tools", icon: "folder", desc: "Un dock pour lancer tes jeux, sites et dossiers", interactive: true,
    variants: [{ v: "dock", label: "Dock", s: { ...GLASS, radius: 1.4, pad: 0.5 } }, { v: "tiles", label: "Tuiles" }, { v: "list", label: "Liste", s: GLASS }, { v: "pills", label: "Pastilles" }, { v: "icons", label: "Icônes seules" }, { v: "bubbles", label: "Bulles" }],
    defaults: { variant: "dock", items: "Steam | steam://open/games | gamepad\nYouTube | https://youtube.com | film\nDocuments | %USERPROFILE%\\Documents | folder\nMusique | spotify: | music", labels: true },
    style: { weight: 600, size: 0.9 },
    props: [{ k: "variant", t: "variants" }, { k: "items", l: "Raccourcis (Nom | cible | icône)", t: "area", rows: 6, hint: "Cible : site web, dossier, programme (.exe) ou lien d'appli (steam://, spotify:, discord://). Icône : un nom (gamepad, film, folder, music, globe, code, terminal, mail, chat, image, star, heart, home, book, camera, settings, download) ou un emoji." }, { k: "labels", l: "Noms visibles", t: "toggle", show: (p) => p.variant !== "list" }],
    mount(inst) {
      const p = P(inst), v = variant(inst);
      const items = String(p.items || "").split("\n").map((l) => l.split("|").map((x) => x.trim())).filter((r) => r[0] && r[1]);
      inst.c.innerHTML = `<div class="lz lz-${v}">${items.map(([name, target, icn]) => `<button data-act="open" data-target="${esc(target)}" title="${esc(name)}"><span class="li">${icn && IC[icn] ? ico(icn) : `<em>${esc(icn || name.slice(0, 1))}</em>`}</span>${p.labels || v === "list" ? `<span class="ln">${esc(name)}</span>` : ""}</button>`).join("")}</div>`;
    },
  });

  def("hikari", {
    name: "Boutons Hikari", cat: "tools", icon: "sparkles", desc: "Fond suivant, aléatoire, favori, éditer…", interactive: true,
    variants: [{ v: "pill", label: "Pastille", s: { ...GLASS, radius: 3, pad: 0.45 } }, { v: "icons", label: "Icônes" }, { v: "vertical", label: "Vertical", s: { ...GLASS, radius: 3, pad: 0.45 } }, { v: "labels", label: "Avec noms", s: { ...GLASS, radius: 1, pad: 0.45 } }],
    defaults: { variant: "pill", buttons: ["next", "random", "fav", "edit"] },
    props: [{ k: "variant", t: "variants" }, { k: "buttons", l: "Boutons", t: "multi", o: [["next", "Fond suivant"], ["random", "Fond au hasard"], ["fav", "Favori"], ["edit", "Éditer les widgets"], ["open", "Ouvrir Hikari"]] }],
    mount(inst) {
      const L = { next: ["next", "Fond suivant"], random: ["shuffle", "Au hasard"], fav: ["heart", "Favori"], edit: ["edit", "Éditer les widgets"], open: ["open", "Ouvrir Hikari"] };
      inst.c.innerHTML = `<div class="hk hk-${variant(inst)}">${(P(inst).buttons || []).filter((b) => L[b]).map((b) => `<button data-act="hikari:${b}" title="${L[b][1]}">${ico(L[b][0])}${variant(inst) === "labels" ? `<span>${L[b][1]}</span>` : ""}</button>`).join("")}</div>`;
    },
  });

  // ---------- POMODORO / STOPWATCH ----------
  def("pomodoro", {
    name: "Pomodoro", cat: "tools", icon: "clock", desc: "Minuteur travail / pause, cliquable", every: 250, interactive: true,
    variants: [{ v: "ring", label: "Anneau" }, { v: "minimal", label: "Minimal", s: GLASS }, { v: "tomato", label: "Tomate" }, { v: "bar", label: "Barre", s: GLASS }],
    defaults: { variant: "ring", work: 25, brk: 5 },
    style: { weight: 600, accent: "#f87171" },
    props: [{ k: "variant", t: "variants" }, { k: "work", l: "Travail", t: "range", min: 5, max: 90, step: 5, f: "min" }, { k: "brk", l: "Pause", t: "range", min: 1, max: 30, step: 1, f: "min" }],
    mount(inst) { inst.st.mode = "work"; inst.st.left = P(inst).work * 60000; inst.st.run = false; inst.st.at = 0; this.draw(inst); },
    act(inst, a) {
      const st = inst.st, p = P(inst);
      if (a === "toggle") { if (st.run) { st.left -= Date.now() - st.at; st.run = false; } else { st.at = Date.now(); st.run = true; } }
      if (a === "reset") { st.run = false; st.mode = "work"; st.left = p.work * 60000; }
      if (a === "skip") { st.run = false; st.mode = st.mode === "work" ? "break" : "work"; st.left = (st.mode === "work" ? p.work : p.brk) * 60000; }
      this.draw(inst);
    },
    tick(inst) {
      const st = inst.st;
      if (st.run && st.left - (Date.now() - st.at) <= 0) { this.act(inst, "skip"); st.at = Date.now(); st.run = true; }
      this.draw(inst);
    },
    draw(inst) {
      const st = inst.st, p = P(inst), v = variant(inst);
      const left = Math.max(0, st.run ? st.left - (Date.now() - st.at) : st.left), total = (st.mode === "work" ? p.work : p.brk) * 60000;
      const txt = `${pad2(Math.floor(left / 60000))}:${pad2(Math.floor(left / 1000) % 60)}`, f = 1 - left / total;
      const btns = `<div class="pm-b"><button data-act="pomo:toggle">${ico(st.run ? "pause" : "play")}</button><button data-act="pomo:reset">${ico("reset")}</button><button data-act="pomo:skip">${ico("skip")}</button></div>`;
      const lbl = st.mode === "work" ? "Concentration" : "Pause";
      const k = v + txt + st.run + st.mode;
      if (k === st.k) return;
      st.k = k;
      if (v === "ring" || v === "tomato") inst.c.innerHTML = `<div class="rg sm pomo ${v} ${st.mode}"><svg viewBox="-100 -100 200 200">${v === "tomato" ? '<path d="M-14 -88 q14 -14 28 0 q-6 10 -14 8 z" class="leaf"/>' : ""}<circle r="80" class="bg" stroke-width="12"/><circle r="80" class="fg" stroke-width="12" transform="rotate(-90)" ${arc(80, f)}/></svg><div class="ctr"><b class="gt">${txt}</b><small>${lbl}</small></div></div>${btns}`;
      else if (v === "bar") inst.c.innerHTML = `<div class="pm-bar ${st.mode}"><div class="pg-h"><small>${lbl}</small><b class="gt">${txt}</b></div><div class="bar"><i style="width:${(f * 100).toFixed(2)}%"></i></div>${btns}</div>`;
      else inst.c.innerHTML = `<div class="pm-min"><small>${lbl}</small><b class="gt">${txt}</b>${btns}</div>`;
    },
  });

  def("stopwatch", {
    name: "Chronomètre", cat: "tools", icon: "clock", desc: "Chrono avec départ, pause et remise à zéro", every: 100, interactive: true,
    variants: [{ v: "big", label: "Grand" }, { v: "minimal", label: "Minimal", s: GLASS }, { v: "ring", label: "Anneau" }],
    defaults: { variant: "big" },
    style: { font: "JetBrains Mono", weight: 500 },
    props: [{ k: "variant", t: "variants" }],
    mount(inst) { inst.st.acc = 0; inst.st.run = false; this.tick(inst); },
    act(inst, a) { const st = inst.st; if (a === "toggle") { if (st.run) { st.acc += Date.now() - st.at; st.run = false; } else { st.at = Date.now(); st.run = true; } } if (a === "reset") { st.acc = 0; st.run = false; } inst.st.k = ""; this.tick(inst); },
    tick(inst) {
      const st = inst.st, ms = st.acc + (st.run ? Date.now() - st.at : 0);
      const txt = `${Math.floor(ms / 3600000) ? Math.floor(ms / 3600000) + ":" : ""}${pad2(Math.floor(ms / 60000) % 60)}:${pad2(Math.floor(ms / 1000) % 60)}<small>.${Math.floor((ms % 1000) / 100)}</small>`;
      const ring = variant(inst) === "ring";
      if (!inst.st.k) { inst.c.innerHTML = `<div class="sw v-${variant(inst)}">${ring ? `<svg viewBox="-100 -100 200 200"><circle r="86" class="bg"/><circle r="86" class="fg" transform="rotate(-90)" stroke-dasharray="0 600"/></svg>` : ""}<b class="gt"></b><div class="pm-b"><button data-act="sw:toggle">${ico(st.run ? "pause" : "play")}</button><button data-act="sw:reset">${ico("reset")}</button></div></div>`; inst.st.k = "1"; }
      inst.c.querySelector("b").innerHTML = txt;
      // the ring sweeps once a minute, like the seconds hand of a real stopwatch
      if (ring) inst.c.querySelector(".fg").setAttribute("stroke-dasharray", `${((2 * Math.PI * 86 * (ms % 60000)) / 60000).toFixed(1)} 600`);
    },
  });

  // ---------- NOTE / TODO ----------
  def("note", {
    name: "Post-it", cat: "tools", icon: "edit", desc: "Une note manuscrite sur ton bureau",
    variants: [{ v: "sticky", label: "Post-it", s: { bg: "paper", bgColor: "#fde68a", bgAlpha: 1, color: "#3f2d0a", tshadow: 0 } }, { v: "lined", label: "Cahier", s: { bg: "paper", bgColor: "#fffdf5", bgAlpha: 1, color: "#1e3a8a", tshadow: 0 } }, { v: "glass", label: "Verre", s: GLASS }, { v: "tape", label: "Scotchée", s: { bg: "paper", bgColor: "#fbcfe8", bgAlpha: 1, color: "#500724", tshadow: 0 } }, { v: "kraft", label: "Kraft", s: { bg: "paper", bgColor: "#c8a578", bgAlpha: 1, color: "#3b2610", tshadow: 0, font: "Permanent Marker", weight: 400, size: 1.05 } }, { v: "chalk", label: "Ardoise", s: { bg: "solid", bgColor: "#24342b", bgAlpha: 0.95, color: "#f1f5f0", tshadow: 0, font: "Shadows Into Light", weight: 400, size: 1.25, radius: 0.5 } }],
    defaults: { variant: "sticky", text: "Ne pas oublier :\n– finir le niveau 12\n– appeler Léa", width: 12 },
    style: { font: "Caveat", weight: 600, size: 1.3, align: "left", lineH: 1.25, radius: 0.3 },
    props: [{ k: "variant", t: "variants" }, { k: "text", l: "Texte", t: "area", rows: 5 }, { k: "width", l: "Largeur", t: "range", min: 6, max: 40, step: 0.5, f: "em" }],
    mount(inst) { const p = P(inst); inst.c.innerHTML = `<div class="note n-${variant(inst)}" style="width:${p.width}em">${variant(inst) === "tape" ? '<i class="tape"></i>' : ""}${esc(p.text).replace(/\n/g, "<br>")}</div>`; },
  });

  def("todo", {
    name: "Liste de tâches", cat: "tools", icon: "check", desc: "Coche tes tâches directement sur le bureau", interactive: true,
    variants: [{ v: "glass", label: "Verre", s: GLASS }, { v: "paper", label: "Papier", s: { bg: "paper", bgColor: "#fffdf5", bgAlpha: 1, color: "#1f2937", tshadow: 0, font: "Caveat", size: 1.25 } }, { v: "minimal", label: "Minimal" }, { v: "cards", label: "Cartes" }],
    defaults: { variant: "glass", title: "Aujourd'hui", items: "[x] Installer Hikari\n[ ] Faire un fond trop stylé\n[ ] Montrer à mes potes", width: 16 },
    style: { weight: 500, align: "left" },
    props: [{ k: "variant", t: "variants" }, { k: "title", l: "Titre", t: "text" }, { k: "items", l: "Tâches (une par ligne, [x] = faite)", t: "area", rows: 6 }, { k: "width", l: "Largeur", t: "range", min: 8, max: 40, step: 0.5, f: "em" }],
    mount(inst) {
      const p = P(inst);
      const items = String(p.items || "").split("\n").filter((l) => l.trim());
      inst.c.innerHTML = `<div class="todo ${variant(inst) === "cards" ? "cards" : ""}" style="width:${p.width}em">${p.title ? `<div class="tt gt">${esc(p.title)}</div>` : ""}${items.map((l, i) => { const done = /^\s*\[x\]/i.test(l); return `<button class="ti ${done ? "done" : ""}" data-act="todo:${i}"><i>${done ? ico("check") : ""}</i><span>${esc(l.replace(/^\s*\[[ x]\]\s*/i, ""))}</span></button>`; }).join("")}</div>`;
    },
    act(inst, a) {
      const p = P(inst), lines = String(p.items || "").split("\n").filter((l) => l.trim()), i = +a;
      if (!lines[i]) return;
      lines[i] = /^\s*\[x\]/i.test(lines[i]) ? lines[i].replace(/^\s*\[x\]/i, "[ ]") : /^\s*\[ \]/.test(lines[i]) ? lines[i].replace(/^\s*\[ \]/, "[x]") : "[x] " + lines[i];
      p.items = lines.join("\n");
      this.mount(inst);
      inst.eng.persist();
    },
  });

  // ---------- WORD CLOCK ----------
  // the time spelled out in French on a grid of letters: only the words of the moment light up
  const WC_ROWS = ["ILNESTODEUX", "QUATRETROIS", "NEUFUNESEPT", "HUITSIXCINQ", "MIDIXMINUIT", "ONZERHEURES", "MOINSOLEDIX", "ETRQUARTPMD", "VINGT-CINQU", "ETSDEMIEPAM"];
  const WC_HOURS = { 1: [2, 4, 6], 2: [0, 7, 10], 3: [1, 6, 10], 4: [1, 0, 5], 5: [3, 7, 10], 6: [3, 4, 6], 7: [2, 7, 10], 8: [3, 0, 3], 9: [2, 0, 3], 10: [4, 2, 4], 11: [5, 0, 3] };
  function wordClockLit(h, m) {
    const lit = [[0, 0, 1], [0, 3, 5]], m5 = Math.floor(m / 5) * 5;
    let hh = (m5 >= 35 ? h + 1 : h) % 24;
    if (hh === 0) lit.push([4, 5, 10]);
    else if (hh === 12) lit.push([4, 0, 3]);
    else { const k = hh % 12; lit.push(WC_HOURS[k], k === 1 ? [5, 5, 9] : [5, 5, 10]); }
    const W = { 5: [[8, 6, 9]], 10: [[6, 8, 10]], 15: [[7, 0, 1], [7, 3, 7]], 20: [[8, 0, 4]], 25: [[8, 0, 9]], 30: [[9, 0, 1], [9, 3, 7]] };
    if (m5 && m5 <= 30) lit.push(...W[m5]);
    else if (m5 > 30) { lit.push([6, 0, 4]); lit.push(...(m5 === 45 ? [[6, 6, 7], [7, 3, 7]] : W[60 - m5])); }
    return lit;
  }
  def("wordclock", {
    name: "Horloge à lettres", cat: "time", icon: "clock", desc: "L'heure écrite en toutes lettres dans une grille", every: 1000,
    variants: [{ v: "glow", label: "Lumineuse", s: { font: "Space Grotesk", weight: 600, glow: 0.6 } }, { v: "paper", label: "Papier", s: { font: "Space Grotesk", weight: 700, bg: "paper", bgColor: "#f5f0e6", bgAlpha: 1, color: "#1c1917", tshadow: 0, pad: 1, radius: 0.6 } }, { v: "neon", label: "Néon", s: { font: "Audiowide", weight: 400, color: "#f0abfc", glow: 1, glowColor: "#e879f9" } }],
    defaults: { variant: "glow", dots: true, tz: "" },
    style: { ...GLASS, size: 1, pad: 1.1, radius: 1 },
    props: [{ k: "variant", t: "variants" }, { k: "dots", l: "Points des minutes", t: "toggle" }, { k: "tz", l: "Fuseau horaire", t: "select", o: tzOptions }],
    mount(inst) {
      const p = P(inst);
      inst.c.innerHTML = `<div class="wcl">${p.dots ? '<i class="d0"></i><i class="d1"></i><i class="d2"></i><i class="d3"></i>' : ""}<div class="wg">${WC_ROWS.map((r) => [...r].map((ch) => `<span>${ch}</span>`).join("")).join("")}</div></div>`;
      inst.st.cells = inst.c.querySelectorAll(".wg span"); inst.st.dots = inst.c.querySelectorAll(".wcl > i"); inst.st.k = "";
      this.tick(inst);
    },
    tick(inst) {
      const t = tparts(P(inst).tz), key = t.h + ":" + t.m;
      if (key === inst.st.k) return;
      inst.st.k = key;
      const on = new Set();
      for (const [r, a, b] of wordClockLit(t.h, t.m)) for (let c = a; c <= b; c++) on.add(r * 11 + c);
      inst.st.cells.forEach((e, i) => e.classList.toggle("on", on.has(i)));
      inst.st.dots.forEach((e, i) => e.classList.toggle("on", i < t.m % 5));
    },
  });

  // ---------- BREATHE ----------
  const BREATH = { box: [["Inspire", 4], ["Retiens", 4], ["Expire", 4], ["Retiens", 4]], relax: [["Inspire", 4], ["Retiens", 7], ["Expire", 8]], calm: [["Inspire", 5], ["Expire", 5]] };
  def("breathe", {
    name: "Respiration", cat: "tools", icon: "heart", desc: "Un cercle qui guide ta respiration pour te poser", frame: () => true,
    variants: [{ v: "circle", label: "Cercle" }, { v: "flower", label: "Fleur" }, { v: "minimal", label: "Minimal" }],
    defaults: { variant: "circle", pattern: "calm", size: 9, count: true },
    style: { weight: 500, accent: "#7dd3fc", color2: "#c4b5fd" },
    props: [{ k: "variant", t: "variants" }, { k: "pattern", l: "Rythme", t: "select", o: [["calm", "Cohérence cardiaque (5-5)"], ["box", "Carré (4-4-4-4)"], ["relax", "Détente (4-7-8)"]] }, { k: "size", l: "Taille", t: "range", min: 4, max: 24, step: 0.5, f: "em" }, { k: "count", l: "Secondes restantes", t: "toggle" }],
    mount(inst) {
      const p = P(inst), v = variant(inst);
      const petals = v === "flower" ? Array.from({ length: 6 }, (_, i) => `<i style="--r:${i * 60}deg"></i>`).join("") : "";
      inst.c.innerHTML = `<div class="br br-${v}" style="--sz:${p.size}em"><div class="orb">${petals}</div><div class="lbl"><b class="gt"></b><small></small></div></div>`;
      inst.st.orb = inst.c.querySelector(".orb"); inst.st.b = inst.c.querySelector(".lbl b"); inst.st.sm = inst.c.querySelector(".lbl small"); inst.st.k = "";
    },
    onFrame(inst) {
      const p = P(inst), seq = BREATH[p.pattern] || BREATH.calm, total = seq.reduce((a, x) => a + x[1], 0);
      let t = (Date.now() / 1000) % total, i = 0;
      while (t >= seq[i][1]) { t -= seq[i][1]; i++; }
      const [name, len] = seq[i], f = t / len;
      // size of the lungs: grows on "Inspire", shrinks on "Expire", holds in between
      const ease = (x) => 0.5 - Math.cos(Math.PI * x) / 2;
      let prev = 0; for (let j = 0; j < i; j++) prev = seq[j][0] === "Inspire" ? 1 : seq[j][0] === "Expire" ? 0 : prev;
      if (i === 0 && seq[seq.length - 1][0] !== "Expire") prev = 0;
      const k = name === "Inspire" ? ease(f) : name === "Expire" ? 1 - ease(f) : prev;
      const tf = `scale(${(0.45 + k * 0.55).toFixed(4)})`;
      if (tf !== inst.st.tf) { inst.st.orb.style.transform = tf; inst.st.tf = tf; }
      const lab = name + "|" + (p.count ? Math.ceil(len - t) : "");
      if (lab !== inst.st.k) { inst.st.k = lab; inst.st.b.textContent = name; inst.st.sm.textContent = p.count ? Math.ceil(len - t) + "" : ""; }
    },
  });

  // ---------- WATER ----------
  const dayKey = () => { const d = new Date(); return d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate(); };
  def("water", {
    name: "Hydratation", cat: "tools", icon: "heart", desc: "Coche tes verres d'eau de la journée", interactive: true, every: 60000,
    variants: [{ v: "glasses", label: "Verres", s: GLASS }, { v: "bottle", label: "Bouteille" }, { v: "drops", label: "Gouttes" }],
    defaults: { variant: "glasses", goal: 8, drank: 0, day: "", title: "Hydratation" },
    style: { weight: 600, accent: "#38bdf8", size: 0.95 },
    props: [{ k: "variant", t: "variants" }, { k: "goal", l: "Objectif", t: "range", min: 3, max: 15, step: 1, f: "int" }, { k: "title", l: "Titre", t: "text" }, { t: "hint", html: "Clique sur un verre pour le remplir ; le compteur repart à zéro chaque jour." }],
    mount(inst) { inst.st.k = ""; this.tick(inst); },
    tick(inst) {
      const p = P(inst);
      if (p.day !== dayKey()) { p.day = dayKey(); p.drank = 0; inst.st.k = ""; }
      this.draw(inst);
    },
    act(inst, a) {
      const p = P(inst), n = a === "add" ? (p.drank || 0) + 1 : +a;
      if (!isFinite(n)) return;
      p.drank = clamp(n === p.drank ? n - 1 : n, 0, p.goal);
      p.day = dayKey(); inst.st.k = "";
      this.draw(inst); inst.eng.persist();
    },
    draw(inst) {
      const p = P(inst), v = variant(inst), n = clamp(p.drank || 0, 0, p.goal), goal = p.goal || 8, key = v + n + goal + p.title;
      if (key === inst.st.k) return;
      inst.st.k = key;
      const head = `<div class="wt-h"><span class="gt">${esc(p.title || "")}</span><b class="gt">${n}/${goal}${n >= goal ? " ✓" : ""}</b></div>`;
      if (v === "bottle") inst.c.innerHTML = `<div class="wt bottle ${n >= goal ? "full" : ""}">${head}<button class="btl" data-act="water:add" title="Un verre de plus"><i class="cap"></i><div class="body"><i class="lvl" style="height:${((n / goal) * 100).toFixed(1)}%"></i>${Array.from({ length: goal - 1 }, (_, i) => `<u style="bottom:${(((i + 1) / goal) * 100).toFixed(1)}%"></u>`).join("")}</div></button></div>`;
      else inst.c.innerHTML = `<div class="wt ${v} ${n >= goal ? "full" : ""}">${head}<div class="gl">${Array.from({ length: goal }, (_, i) => `<button data-act="water:${i + 1}" class="${i < n ? "on" : ""}" title="${i + 1} verre${i ? "s" : ""}">${v === "drops" ? '<svg viewBox="0 0 24 30"><path d="M12 2 C12 2 3 13 3 19 a9 9 0 0 0 18 0 C21 13 12 2 12 2Z"/></svg>' : '<svg viewBox="0 0 24 30"><path d="M4 3 h16 l-2 24 h-12 z" class="g"/><path d="M5.2 12 h13.6 l-1.3 14 h-11 z" class="w"/></svg>'}</button>`).join("")}</div></div>`;
    },
  });

  // ---------- BUDDY ----------
  // a little kaomoji that lives on the desktop and reacts to the music, the time and how hot the PC runs
  const BUDDY = {
    sleep: ["(－_－) zzZ", "Je dors… réveille-moi demain"],
    music: ["♪(๑ᴖ◡ᴖ๑)♪", "Trop bien ce son !"],
    hot: ["(;´Д`) 💦", "Il fait chaud là-dedans…"],
    busy: ["(ง •̀_•́)ง", "Le PC est à fond !"],
    morning: ["(っ˘ω˘ς)", "Bien dormi ?"],
    idle: ["(◕‿◕)", "Coucou !"],
    pat: ["(˶˃ ᵕ ˂˶) ♡", "Hehe, merci !"],
  };
  def("buddy", {
    name: "Compagnon", cat: "deco", icon: "sparkles", desc: "Un petit kaomoji qui réagit à ta musique et à ton PC", interactive: true, every: 1000, feeds: () => ["media", "sys"],
    variants: [{ v: "bubble", label: "Bulle", s: { font: "M PLUS Rounded 1c", weight: 700 } }, { v: "face", label: "Visage seul", s: { font: "M PLUS Rounded 1c", weight: 700, size: 1.6 } }, { v: "card", label: "Carte", s: { ...GLASS, font: "M PLUS Rounded 1c", weight: 700 } }],
    defaults: { variant: "bubble", name: "Hikari", talk: true },
    style: { accent: "#f9a8d4" },
    props: [{ k: "variant", t: "variants" }, { k: "name", l: "Son nom", t: "text" }, { k: "talk", l: "Bulle de texte", t: "toggle", show: (p) => p.variant !== "face" }, { t: "hint", html: "Clique dessus pour lui faire un câlin." }],
    mount(inst) { inst.st.k = ""; this.tick(inst); },
    data(inst) { this.tick(inst); },
    act(inst) { inst.st.patUntil = Date.now() + 2200; inst.st.k = ""; this.tick(inst); },
    mood(inst) {
      if ((inst.st.patUntil || 0) > Date.now()) return "pat";
      const h = new Date().getHours(), s = inst.eng.D.sys || {}, m = inst.eng.D.media || {};
      if (s.gpuTemp >= 82) return "hot";
      if (m.active && m.playing) return "music";
      if (s.cpu >= 85 || s.gpu >= 90) return "busy";
      if (h >= 1 && h < 6) return "sleep";
      if (h >= 6 && h < 10) return "morning";
      return "idle";
    },
    tick(inst) {
      const p = P(inst), v = variant(inst), md = this.mood(inst), key = v + md + p.name + p.talk;
      if (key === inst.st.k) return;
      inst.st.k = key;
      const [face, line] = BUDDY[md], talk = v !== "face" && p.talk;
      inst.c.innerHTML = `<button class="bd bd-${v} m-${md}" data-act="buddy:pat" title="Un câlin ?">${talk ? `<div class="say">${esc(line)}</div>` : ""}<div class="fc gt">${esc(face)}</div>${v !== "face" && p.name ? `<small>${esc(p.name)}</small>` : ""}${md === "pat" ? '<i class="ht">♡</i><i class="ht">♡</i><i class="ht">♡</i>' : ""}</button>`;
    },
  });

  // ---------- PARTICLES ----------
  const PART = {
    sakura: { n: 26, c: ["#fbcfe8", "#f9a8d4", "#fce7f3"] },
    snow: { n: 60, c: ["#ffffff", "#e0f2fe"] },
    stars: { n: 70, c: ["#ffffff", "#fef3c7", "#bae6fd"] },
    fireflies: { n: 22, c: ["#fde047", "#bef264"] },
  };
  def("particles", {
    name: "Particules", cat: "deco", icon: "sparkles", desc: "Pétales de sakura, neige, étoiles ou lucioles", frame: () => true, audio: (p) => !!p.music,
    variants: [{ v: "sakura", label: "Sakura" }, { v: "snow", label: "Neige" }, { v: "stars", label: "Étoiles" }, { v: "fireflies", label: "Lucioles" }],
    defaults: { variant: "sakura", w: 30, h: 18, density: 1, speed: 1, music: false },
    style: { pad: 0 },
    props: [
      { k: "variant", t: "variants" },
      { k: "w", l: "Largeur", t: "range", min: 4, max: 160, step: 1, f: "em" }, { k: "h", l: "Hauteur", t: "range", min: 4, max: 100, step: 1, f: "em" },
      { k: "density", l: "Quantité", t: "range", min: 0.2, max: 3, step: 0.1, f: "x" }, { k: "speed", l: "Vitesse", t: "range", min: 0.2, max: 3, step: 0.1, f: "x" },
      { k: "music", l: "Bouge avec la musique", t: "toggle" },
    ],
    mount(inst) {
      const p = P(inst);
      inst.c.innerHTML = `<canvas class="pt" style="width:${p.w}em;height:${p.h}em"></canvas>`;
      inst.st.cv = inst.c.firstChild; inst.st.g = inst.st.cv.getContext("2d"); inst.st.ps = []; inst.st.kind = "";
      inst.st.ro = new ResizeObserver((es) => { const r = es[es.length - 1].contentRect; inst.st.cw = r.width; inst.st.ch = r.height; });
      inst.st.ro.observe(inst.st.cv);
      inst.cleanup = () => inst.st.ro.disconnect();
    },
    spawn(kind, W, H, top) {
      const r = Math.random, K = PART[kind];
      return { x: r() * W, y: top ? -r() * H * 0.2 - 10 : r() * H, s: 0.5 + r(), a: r() * 6.28, va: (r() - 0.5) * 2, ph: r() * 6.28, c: K.c[Math.floor(r() * K.c.length)], vx: (r() - 0.5) * 0.4, vy: (r() - 0.5) * 0.4 };
    },
    onFrame(inst, dt) {
      const p = P(inst), kind = variant(inst), K = PART[kind] || PART.sakura, cv = inst.st.cv, g = inst.st.g, eng = inst.eng;
      const W = Math.round((inst.st.cw ?? cv.clientWidth) * eng.dpr), H = Math.round((inst.st.ch ?? cv.clientHeight) * eng.dpr);
      if (!W || !H) return;
      if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; inst.st.kind = ""; }
      const ps = inst.st.ps, n = Math.round(K.n * clamp(p.density || 1, 0.1, 4) * Math.sqrt((W * H) / (900 * 540 * eng.dpr * eng.dpr)));
      if (inst.st.kind !== kind) { ps.length = 0; inst.st.kind = kind; }
      while (ps.length < n) ps.push(this.spawn(kind, W, H, false));
      ps.length = Math.min(ps.length, n);
      const sp = (p.speed || 1) * Math.min(dt, 0.1) * 60, u = eng.dpr, beat = p.music ? eng.audio.sb : 0, t = performance.now() / 1000;
      g.clearRect(0, 0, W, H);
      for (let i = 0; i < ps.length; i++) {
        const q = ps[i];
        if (kind === "sakura") {
          q.y += (0.6 + q.s * 0.5) * sp * u; q.x += (Math.sin(t * 0.9 + q.ph) * 0.6 + 0.35 + beat * 2) * sp * u; q.a += q.va * 0.03 * sp;
          g.save(); g.translate(q.x, q.y); g.rotate(q.a); g.scale(1, 0.55 + Math.sin(t * 2 + q.ph) * 0.35);
          g.fillStyle = q.c; g.globalAlpha = 0.85; g.beginPath(); g.ellipse(0, 0, 6 * q.s * u, 4 * q.s * u, 0, 0, 6.29); g.fill(); g.restore();
        } else if (kind === "snow") {
          q.y += (0.5 + q.s * 0.7) * sp * u; q.x += (Math.sin(t * 0.7 + q.ph) * 0.35 + beat) * sp * u;
          g.globalAlpha = 0.5 + q.s * 0.3; g.fillStyle = q.c; g.beginPath(); g.arc(q.x, q.y, (1.2 + q.s * 1.6) * u, 0, 6.29); g.fill();
        } else if (kind === "stars") {
          const tw = 0.35 + 0.65 * Math.abs(Math.sin(t * (0.6 + q.s) + q.ph)), r = (0.6 + q.s * 1.1 + beat * 1.5) * u;
          g.globalAlpha = tw; g.fillStyle = q.c; g.beginPath(); g.arc(q.x, q.y, r, 0, 6.29); g.fill();
          if (q.s > 1.3) { g.globalAlpha = tw * 0.5; g.fillRect(q.x - r * 4, q.y - 0.5 * u, r * 8, u); g.fillRect(q.x - 0.5 * u, q.y - r * 4, u, r * 8); }
        } else {
          q.vx += (Math.random() - 0.5) * 0.05 * sp; q.vy += (Math.random() - 0.5) * 0.05 * sp; q.vx *= 0.98; q.vy *= 0.98;
          q.x += q.vx * sp * u; q.y += q.vy * sp * u;
          const gl = (0.25 + 0.75 * Math.max(0, Math.sin(t * 1.3 + q.ph))) * (1 + beat), r = 7 * u * (0.6 + q.s * 0.4);
          const rg = g.createRadialGradient(q.x, q.y, 0, q.x, q.y, r);
          rg.addColorStop(0, q.c); rg.addColorStop(1, "rgba(0,0,0,0)");
          g.globalAlpha = clamp(gl, 0, 1); g.fillStyle = rg; g.fillRect(q.x - r, q.y - r, r * 2, r * 2);
          if (q.x < -20) q.x = W + 10; if (q.x > W + 20) q.x = -10; if (q.y < -20) q.y = H + 10; if (q.y > H + 20) q.y = -10;
        }
        if (kind === "sakura" || kind === "snow") { if (q.y > H + 15 || q.x > W + 20) { ps[i] = this.spawn(kind, W, H, true); if (Math.random() < 0.3) ps[i].x = -10; } }
      }
      g.globalAlpha = 1;
    },
  });

  // ---------- CUTOUT ----------
  // Freehand outlines drawn over the wallpaper (a character, a building…): every widget BELOW the cutout in the
  // layers is hidden inside them, as if it passed behind the picture. The engine does the masking (see Engine.restack).
  def("cutout", {
    name: "Découpe", cat: "deco", icon: "image", desc: "Fait passer tes widgets derrière ton personnage", noAdd: true,
    defaults: { shapes: [], soft: 0.5 },
    style: { bg: "none", pad: 0, enter: "none" },
    props: [
      { k: "shapes", t: "cutdraw" },
      { k: "soft", l: "Bords adoucis", t: "range", min: 0, max: 3, step: 0.1, f: "x" },
      { t: "hint", html: "Les widgets placés <b>sous</b> la découpe dans « Calques » passent derrière les zones tracées. Monte un widget au-dessus de la découpe pour qu'il reste devant. La découpe suit les mouvements du fond (parallaxe, zoom)." },
    ],
    mount(inst) {
      const n = (P(inst).shapes || []).length;
      inst.c.innerHTML = `<div class="cut-chip">${ico("edit")}<span>Découpe · ${n ? n + " zone" + (n > 1 ? "s" : "") : "rien de tracé"}</span></div>`;
    },
  });
  /** Smooth closed path, in a 1000 × 1000 box, through normalized points [[x, y], …]. */
  function cutPath(pts) {
    if (!pts || pts.length < 3) return "";
    const q = pts.map(([x, y]) => [x * 1000, y * 1000]), n = q.length, f = (v) => v.toFixed(1);
    const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    let d = `M${f(mid(q[n - 1], q[0])[0])} ${f(mid(q[n - 1], q[0])[1])}`;
    for (let i = 0; i < n; i++) { const m = mid(q[i], q[(i + 1) % n]); d += `Q${f(q[i][0])} ${f(q[i][1])} ${f(m[0])} ${f(m[1])}`; }
    return d + "Z";
  }
  HW.cutPath = cutPath;

  // ---------- CUSTOM HTML ----------
  const HTML_TEMPLATE = `<div class="box">
  <div id="t" class="time">--:--</div>
  <div id="song">♪ …</div>
</div>`;
  const CSS_TEMPLATE = `.box { font: 600 28px Outfit, sans-serif; color: white; text-align: center; }
.time { font-size: 64px; letter-spacing: -2px; }
#song { opacity: .75; font-size: 18px; }`;
  const JS_TEMPLATE = `// hikari.on(nom, fonction) reçoit : "media", "lyrics", "sys", "audioOut", "weather", "audio", "tick"
hikari.on("tick", () => {
  const d = new Date();
  document.getElementById("t").textContent = d.toLocaleTimeString(window.HIKARI_LANG === "en" ? "en-GB" : "fr-FR", { hour: "2-digit", minute: "2-digit" });
});
hikari.on("media", (m) => {
  document.getElementById("song").textContent = m.active ? "♪ " + m.title + " — " + m.artist : "♪ …";
});`;
  def("html", {
    name: "Widget HTML", cat: "adv", icon: "code", desc: "Code ton propre widget en HTML, CSS et JavaScript",
    variants: [{ v: "code", label: "Code" }],
    defaults: { variant: "code", html: HTML_TEMPLATE, css: CSS_TEMPLATE, js: JS_TEMPLATE, w: 22, h: 10, feeds: ["media"], city: "Paris", clicks: false },
    style: { pad: 0 },
    props: [
      { k: "w", l: "Largeur", t: "range", min: 2, max: 120, step: 0.5, f: "em" }, { k: "h", l: "Hauteur", t: "range", min: 2, max: 120, step: 0.5, f: "em" },
      { k: "feeds", l: "Données reçues", t: "multi", o: [["media", "Musique"], ["lyrics", "Paroles"], ["sys", "PC"], ["audioOut", "Sortie audio"], ["audio", "Spectre audio"], ["weather", "Météo"]] },
      { k: "city", l: "Ville (météo)", t: "text", show: (p) => (p.feeds || []).includes("weather") },
      { k: "clicks", l: "Cliquable sur le bureau", t: "toggle" },
      { k: "html", l: "HTML", t: "code", rows: 6 }, { k: "css", l: "CSS", t: "code", rows: 6 }, { k: "js", l: "JavaScript", t: "code", rows: 10 },
      { t: "hint", html: "Ton code tourne dans un cadre isolé. <code>hikari.on(\"media\", m => …)</code> reçoit les données en direct." },
    ],
    feeds: (p) => (p.feeds || []).filter((f) => f !== "audio").map((f) => (f === "weather" ? "weather:" + String(p.city || "Paris").trim() : f)).concat((p.feeds || []).includes("lyrics") ? ["media"] : []),
    audio: (p) => (p.feeds || []).includes("audio"),
    every: 1000,
    mount(inst) {
      const p = P(inst);
      const boot = `<script>(function(){const L={};window.hikari={on:(n,f)=>(L[n]=L[n]||[]).push(f)};addEventListener("message",e=>{const m=e.data||{};if(m.hikariW==="data")(L[m.name]||[]).forEach(f=>{try{f(m.data)}catch(x){console.error(x)}});if(m.hikariW==="click"){const el=document.elementFromPoint(m.x,m.y);if(el)el.click();}});})();<\/script>`;
      const doc = `<!DOCTYPE html><html><head><meta charset="utf-8"><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Outfit:wght@100..900&display=swap"><style>html,body{margin:0;background:transparent;overflow:hidden}${p.css || ""}</style>${boot}</head><body>${p.html || ""}<script>${String(p.js || "").replace(/<\/script/gi, "<\\/script")}<\/script></body></html>`;
      inst.c.innerHTML = `<iframe class="hw" sandbox="allow-scripts" style="width:${p.w}em;height:${p.h}em" ${p.clicks ? 'data-act="html:click"' : ""}></iframe>`;
      const f = inst.c.firstChild;
      f.srcdoc = doc;
      f.addEventListener("load", () => { for (const n of this.feeds(p)) this.push(inst, n); this.tick(inst); });
    },
    push(inst, feed) {
      const f = inst.c.querySelector("iframe"); if (!f || !f.contentWindow) return;
      const D = inst.eng.D;
      const data = feed.startsWith("weather:") ? D.weather[feed.slice(8)] : D[feed];
      if (data !== undefined && data !== null) f.contentWindow.postMessage({ hikariW: "data", name: feed.startsWith("weather:") ? "weather" : feed, data }, "*");
    },
    data(inst, name) { this.push(inst, name); },
    tick(inst) { const f = inst.c.querySelector("iframe"); if (f && f.contentWindow) f.contentWindow.postMessage({ hikariW: "data", name: "tick", data: Date.now() }, "*"); },
    onAudio(inst) { const f = inst.c.querySelector("iframe"); if (f && f.contentWindow) f.contentWindow.postMessage({ hikariW: "data", name: "audio", data: { bands: inst.eng.audio.b, bass: inst.eng.audio.bass } }, "*"); },
  });

  // ======================================================================
  // presets shipped with Hikari
  // ======================================================================
  const w = (type, x, y, scale, p = {}, s = {}, extra = {}) => ({ id: uid(), type, x, y, scale, rot: 0, anchor: extra.anchor || "c", p: Object.assign({}, T[type].defaults, p), s, ...extra });
  // kits: widgets already grouped, so they move and pulse together
  const kit = (id, name, gm) => ({ g: id, gn: name, gm: Object.assign({ anim: "none", animSpeed: 1, beat: 0, parallax: 0, follow: true }, gm) });
  HW.BUILTIN_PRESETS = () => [
    { id: "k-spotify", name: "Kit · Lecteur Spotify", builtin: true, kit: true, widgets: [
      w("nowplaying", 0.5, 0.3, 1.25, { variant: "vinyl", controls: true }, { accentAuto: "cover" }, kit("k-spotify", "Lecteur Spotify", { beat: 0.35 })),
      w("lyrics", 0.5, 0.58, 1, { variant: "karaoke", lines: 3, width: 34 }, { weight: 700, size: 1.3, accentAuto: "cover" }, kit("k-spotify", "Lecteur Spotify", { beat: 0.35 })),
      w("controls", 0.5, 0.75, 1.1, { variant: "glass" }, { accentAuto: "cover" }, kit("k-spotify", "Lecteur Spotify", { beat: 0.35 }))] },
    { id: "k-zen", name: "Kit · Bureau zen", builtin: true, kit: true, widgets: [
      w("clock", 0.07, 0.2, 3.6, { variant: "minimal" }, { weight: 200, align: "left" }, { anchor: "l", ...kit("k-zen", "Bureau zen", { anim: "float", animSpeed: 0.5 }) }),
      w("date", 0.075, 0.3, 1.3, { variant: "line" }, { weight: 400, align: "left" }, { anchor: "l", ...kit("k-zen", "Bureau zen", { anim: "float", animSpeed: 0.5 }) }),
      w("weather", 0.075, 0.4, 1, { variant: "minimal" }, { align: "left" }, { anchor: "l", ...kit("k-zen", "Bureau zen", { anim: "float", animSpeed: 0.5 }) }),
      w("quote", 0.075, 0.52, 1, { variant: "elegant" }, { font: "Cormorant Garamond", italic: true, weight: 600, align: "left" }, { anchor: "l", ...kit("k-zen", "Bureau zen", { anim: "float", animSpeed: 0.5 }) })] },
    { id: "k-gamer", name: "Kit · Gamer", builtin: true, kit: true, widgets: [
      w("sysmon", 0.03, 0.06, 1.05, { variant: "hud" }, { font: "Share Tech Mono", weight: 400, bg: "hud", bgAlpha: 0.25, color: "#a5f3fc", accent: "#22d3ee", align: "left", size: 0.85 }, { anchor: "tl", ...kit("k-gamer", "Gamer", { parallax: 0.4 }) }),
      w("stat", 0.03, 0.36, 1.1, { variant: "spark", metric: "netDown" }, { ...GLASS, font: "Share Tech Mono" }, { anchor: "tl", ...kit("k-gamer", "Gamer", { parallax: 0.4 }) }),
      w("visualizer", 0.5, 0.995, 1, { variant: "mirror", w: 60, h: 5, count: 96 }, { opacity: 0.55, accent: "#22d3ee" }, { anchor: "b" })] },
    { id: "b-minimal", name: "Minimal", builtin: true, widgets: [w("clock", 0.08, 0.16, 4.2, { variant: "minimal" }, { weight: 200, align: "left" }, { anchor: "l" }), w("date", 0.085, 0.27, 1.4, { variant: "line" }, { weight: 400, color: "#e9e4ff", align: "left" }, { anchor: "l" })] },
    { id: "b-lofi", name: "Lo-fi chill", builtin: true, widgets: [w("nowplaying", 0.04, 0.9, 1.1, { variant: "card" }, { ...GLASS, accentAuto: "cover", align: "left" }, { anchor: "bl" }), w("lyrics", 0.5, 0.55, 1.2, { variant: "karaoke", lines: 5 }, { weight: 700, accentAuto: "cover", size: 1.4 }), w("visualizer", 0.5, 0.995, 1, { variant: "mirror", w: 60, h: 5, count: 96 }, { opacity: 0.55, accentAuto: "cover" }, { anchor: "b" }), w("weather", 0.96, 0.08, 1, { variant: "minimal" }, {}, { anchor: "tr" }), w("clock", 0.96, 0.16, 2.2, { variant: "minimal" }, { weight: 300 }, { anchor: "tr" })] },
    { id: "b-karaoke", name: "Karaoké", builtin: true, widgets: [w("lyrics", 0.5, 0.5, 1.4, { variant: "fill", width: 40 }, { font: "Syne", weight: 800, size: 1.6, accentAuto: "cover", glow: 0.35 }), w("nowplaying", 0.5, 0.06, 1, { variant: "pill" }, { bg: "solid", bgColor: "#000000", bgAlpha: 0.75, radius: 3, pad: 0.45, accentAuto: "cover" }, { anchor: "t" }), w("visualizer", 0.5, 0.82, 1, { variant: "ring", w: 14, h: 14, count: 64 }, { opacity: 0.8, accentAuto: "cover" })] },
    { id: "b-hud", name: "Gamer HUD", builtin: true, widgets: [w("sysmon", 0.03, 0.05, 1.05, { variant: "hud" }, { font: "Share Tech Mono", weight: 400, bg: "hud", bgAlpha: 0.25, color: "#a5f3fc", accent: "#22d3ee", align: "left", size: 0.85 }, { anchor: "tl" }), w("clock", 0.97, 0.05, 2.6, { variant: "terminal", seconds: true }, { font: "VT323", color: "#86efac", glow: 0.5, glowColor: "#22c55e", weight: 400 }, { anchor: "tr" }), w("stat", 0.97, 0.9, 1.2, { variant: "spark", metric: "netDown" }, { ...GLASS, font: "Share Tech Mono" }, { anchor: "br" }), w("stat", 0.03, 0.9, 1.2, { variant: "gauge", metric: "gpuTemp" }, { font: "Share Tech Mono", accent: "#22d3ee" }, { anchor: "bl" })] },
    { id: "b-japan", name: "Japon", builtin: true, widgets: [w("clock", 0.9, 0.5, 2.6, { variant: "kanji", vertical: true }, { font: "Shippori Mincho", weight: 700, glow: 0.25, glowColor: "#fda4af" }), w("word", 0.08, 0.8, 1.2, { variant: "card" }, { font: "Shippori Mincho", weight: 700, ...GLASS }, { anchor: "bl" }), w("moon", 0.1, 0.12, 1, { variant: "glow" }, { glow: 1, glowColor: "#fef3c7" }), w("quote", 0.5, 0.9, 1, { variant: "elegant" }, { font: "Cormorant Garamond", italic: true, weight: 600 }, { anchor: "b" })] },
    { id: "b-neon", name: "Néon", builtin: true, widgets: [w("clock", 0.5, 0.4, 5, { variant: "neon" }, { font: "Tilt Neon", glow: 0.9, color: "#f5d0fe", glowColor: "#e879f9", weight: 400, anim: "flicker" }), w("visualizer", 0.5, 0.62, 1, { variant: "mirror", w: 40, h: 6, count: 64, c1: "#e879f9", c2: "#22d3ee" }, { glow: 0.6, glowColor: "#e879f9" }), w("nowplaying", 0.5, 0.74, 1.2, { variant: "ticker", width: 30 }, { font: "Tilt Neon", weight: 400, color: "#a5f3fc", glow: 0.6, glowColor: "#22d3ee" })] },
    { id: "b-dock", name: "Dock & contrôles", builtin: true, widgets: [w("launcher", 0.5, 0.965, 1.1, { variant: "dock" }, { ...GLASS, radius: 1.4, pad: 0.5, weight: 600, size: 0.9 }, { anchor: "b" }), w("hikari", 0.985, 0.5, 1, { variant: "vertical" }, { ...GLASS, radius: 3, pad: 0.45 }, { anchor: "r" }), w("audioout", 0.02, 0.965, 1, { variant: "pill" }, { ...GLASS, radius: 3, pad: 0.55, size: 0.9 }, { anchor: "bl" })] },
    { id: "b-cozy", name: "Bureau cosy", builtin: true, widgets: [w("note", 0.08, 0.2, 1, { variant: "tape" }, { bg: "paper", bgColor: "#fbcfe8", bgAlpha: 1, color: "#500724", tshadow: 0, font: "Caveat", weight: 600, size: 1.3, align: "left", lineH: 1.25, radius: 0.3 }, { rot: -4 }), w("todo", 0.1, 0.62, 1, { variant: "glass" }, { ...GLASS, align: "left" }), w("pomodoro", 0.9, 0.24, 1.1, { variant: "tomato" }, { weight: 600, accent: "#f87171" }), w("weather", 0.9, 0.62, 1, { variant: "card" }, { ...GLASS, align: "left" }), w("calendar", 0.5, 0.12, 1, { variant: "grid" }, { ...GLASS, weight: 500, size: 0.8 }, { anchor: "t" })] },
  ];
  HW.newWidget = (type, x = 0.5, y = 0.5) => w(type, x, y, 1, {}, Object.assign({}, T[type].style || {}, (T[type].variants[0] || {}).s || {}));

  // ======================================================================
  // runtime
  // ======================================================================
  const ANCH = { tl: [0, 0], t: [0.5, 0], tr: [1, 0], l: [0, 0.5], c: [0.5, 0.5], r: [1, 0.5], bl: [0, 1], b: [0.5, 1], br: [1, 1] };
  HW.ANCHORS = ANCH;

  class Engine {
    constructor(layer, opt = {}) {
      this.layer = layer; this.opt = opt;
      this.list = []; this.inst = new Map();
      this.D = { media: null, lyrics: null, audioOut: null, sys: null, weather: {} };
      this.hist = {};
      this.audio = { b: new Array(48).fill(0), bass: 0, sb: 0 };
      this.mouse = { x: 0.5, y: 0.5 };
      this.paused = false; this.u = 1; this.dpr = window.devicePixelRatio || 1;
      new ResizeObserver((es) => { const r = es[es.length - 1].contentRect; this.lw = r.width; this.lh = r.height; }).observe(this.layer);
      this.timers = {};
      this.mediaAt = 0;
      // widgets that pass behind cutouts live in nested masked boxes, one per cutout (see updateCut)
      this.cuts = []; this.cutPool = [];
      this.cutOv = document.createElementNS("http://www.w3.org/2000/svg", "svg"); this.cutOv.setAttribute("class", "wcutov");
      this.cutOv.setAttribute("viewBox", "0 0 1000 1000"); this.cutOv.setAttribute("preserveAspectRatio", "none");
      // the same zones, under every widget: in the editor a click on a zone picks its cutout
      this.cutHit = this.cutOv.cloneNode(false); this.cutHit.setAttribute("class", "wcuthit");
      this.layer.append(this.cutHit, this.cutOv);
    }

    setUnit(u) { this.u = u; this.layer.style.setProperty("--u", String(u)); this.dpr = window.devicePixelRatio || 1; }

    setLayout(list, opts = {}) {
      this.list = Array.isArray(list) ? list : [];
      for (const [, i] of this.inst) this.unmount(i);
      this.inst.clear();
      this.list.forEach((w2, idx) => this.mount(w2, idx, opts.noEnter));
      this.regroup();
      this.schedule();
      this.opt.onChange && this.opt.onChange();
    }

    // ---------------- groups ----------------
    // Widgets sharing w.g (two or more) live in one container that carries the group's motion (w.gm, the same on every
    // member): followed wallpaper, depth, continuous animation and bass beat apply to the container, around the
    // group's centre, so the members move as one piece, exactly together.
    inGroup(w2) { if (!w2.g) return false; let n = 0; for (const x of this.list) if (x.g === w2.g && ++n > 1) return true; return false; }
    groupMotion(gid) { const m = this.list.find((x) => x.g === gid); return Object.assign({ anim: "none", animSpeed: 1, beat: 0, parallax: 0, follow: true }, (m && m.gm) || {}); }
    regroup() {
      this.groups ||= new Map();
      const live = new Set(this.list.filter((w2) => this.inGroup(w2)).map((w2) => w2.g));
      for (const [gid, g] of this.groups) if (!live.has(gid)) { for (const el of [...g.box.children]) this.layer.appendChild(el); g.root.remove(); this.groups.delete(gid); }
      for (const gid of live) {
        if (this.groups.has(gid)) continue;
        const root = document.createElement("div");
        root.className = "wgroup"; root.dataset.g = gid;
        root.innerHTML = `<div class="wgpar"><div class="wganim"><div class="wgbeat"></div></div></div>`;
        const par = root.firstChild, anim = par.firstChild;
        this.groups.set(gid, { id: gid, root, par, anim, box: anim.firstChild });
        this.layer.appendChild(root);
      }
      for (const [, i] of this.inst) {
        const g = i.w.g && this.groups.get(i.w.g);
        const parent = g ? g.box : this.homeOf(i.w);
        if (i.el.parentNode !== parent) parent.appendChild(i.el);
        // a widget that just joined or left a group: its own motion is switched off or back on
        const grouped = !!g;
        if (i.grouped !== grouped) { i.grouped = grouped; this.applyStyle(i); i.par.style.transform = ""; i.parTf = ""; }
      }
      for (const [, g] of this.groups) this.styleGroup(g);
      this.restack();
    }
    styleGroup(g) {
      const m = (g.m = this.groupMotion(g.id));
      g.anim.className = "wganim" + (m.anim && m.anim !== "none" ? " a-" + m.anim : "");
      g.anim.style.setProperty("--as", (1 / Math.max(0.1, num(m.animSpeed, 1))).toFixed(3));
      this.groupPivot(g);
    }
    /** Centre of the members' boxes, in layer pixels: the group scales, sways and spins around it. */
    groupPivot(g) {
      let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
      for (const [, i] of this.inst) {
        if (i.w.g !== g.id || i.w.hidden) continue;
        const el = i.el, w = el.offsetWidth, h = el.offsetHeight;
        const [ax, ay] = ANCH[i.w.anchor || "c"] || ANCH.c;
        const x = el.offsetLeft - ax * w, y = el.offsetTop - ay * h;
        l = Math.min(l, x); t = Math.min(t, y); r = Math.max(r, x + w); b = Math.max(b, y + h);
      }
      if (l === Infinity) return;
      const o = `${((l + r) / 2).toFixed(1)}px ${((t + b) / 2).toFixed(1)}px`;
      if (o !== g.origin) { g.origin = o; g.anim.style.transformOrigin = o; g.box.style.transformOrigin = o; }
      g.pivotAt = performance.now();
    }
    /** Where a widget's motion settings come from: its group's when it has one. */
    motionOf(i) { return i.grouped ? this.groupMotion(i.w.g) : i.s; }

    /** Re-draw one widget after its settings changed (no entrance animation). */
    refresh(id) {
      const idx = this.list.findIndex((x) => x.id === id);
      const old = this.inst.get(id);
      if (old) this.unmount(old);
      if (idx < 0) { this.inst.delete(id); this.schedule(); return; }
      const w2 = this.list[idx];
      this.mount(w2, idx, true, old && old.el);
      this.regroup();
      this.schedule();
      this.opt.onChange && this.opt.onChange();
    }

    restack() {
      this.updateCut();
      this.list.forEach((w2, i) => {
        const it = this.inst.get(w2.id); if (!it) return;
        it.el.style.zIndex = String(i + 1);
        if (!it.grouped) { const home = this.homeOf(w2); if (it.el.parentNode !== home) home.appendChild(it.el); }
      });
      // a group sits at the height of its highest member
      if (this.groups) for (const [gid, g] of this.groups) {
        const top = this.list.reduce((m, w2, i) => (w2.g === gid ? i + 1 : m), 0);
        g.root.style.zIndex = String(top);
        const home = this.homeAt(top - 1);
        if (g.root.parentNode !== home) home.appendChild(g.root);
      }
      // boxes of cutouts that are gone are empty by now
      for (const el of this.cutPool) if (!this.cuts.some((c) => c.el === el) && el.parentNode) el.remove();
    }

    // ---------------- cutouts ----------------
    // Each cutout is one plane of the wallpaper. A widget is hidden by every cutout above it in the layers:
    // the boxes nest (top cutout outermost), so their masks add up.
    homeAt(i) { const c = this.cuts.find((x) => x.idx > i); return c ? c.el : this.layer; }
    homeOf(w2) { return this.homeAt(this.list.indexOf(w2)); }
    updateCut() {
      const W = this.lw ?? this.layer.clientWidth, H = this.lh ?? this.layer.clientHeight, ar = W > 0 && H > 0 ? W / H : 16 / 9;
      const cuts = [];
      this.list.forEach((w2, i) => {
        if (w2.type !== "cutout" || w2.hidden) return;
        const ds = ((w2.p && w2.p.shapes) || []).map(cutPath).filter(Boolean);
        if (ds.length) cuts.push({ idx: i, id: w2.id, ds, soft: num(w2.p.soft, 0.5) });
      });
      const key = JSON.stringify(cuts) + Math.round(ar * 100);
      if (key === this.cutKey) return;
      this.cutKey = key;
      const paths = (cls) => cuts.map((c, k) => c.ds.map((d, z) => `<path d="${d}" class="${cls(k)}" data-cut="${c.id}" data-z="${z}"/>`).join("")).join("");
      this.cutOv.innerHTML = paths((k) => "c" + (k % 4));
      this.cutHit.innerHTML = paths(() => "");
      this.markCut(this.cutSel);
      cuts.forEach((c, k) => {
        const el = (c.el = this.cutPool[k] ||= Object.assign(document.createElement("div"), { className: "wback" }));
        el.style.zIndex = String(c.idx + 1);
        // an image opaque everywhere but inside the shapes; the blur is corrected for the screen's proportions
        const blur = c.soft > 0 ? `<filter id='b' x='-20%' y='-20%' width='140%' height='140%'><feGaussianBlur stdDeviation='${(c.soft * 2.2).toFixed(2)} ${(c.soft * 2.2 * ar).toFixed(2)}'/></filter>` : "";
        const holes = c.ds.map((d) => `<path d='${d}' fill='black'${blur ? " filter='url(%23b)'" : ""}/>`).join("");
        const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 1000 1000' preserveAspectRatio='none'><defs>${blur}<mask id='m' maskUnits='userSpaceOnUse' x='0' y='0' width='1000' height='1000'><rect width='1000' height='1000' fill='white'/>${holes}</mask></defs><rect width='1000' height='1000' fill='black' mask='url(%23m)'/></svg>`;
        el.style.maskImage = el.style.webkitMaskImage = `url("data:image/svg+xml,${svg.replace(/</g, "%3C").replace(/>/g, "%3E").replace(/ /g, "%20")}")`;
        el.style.maskRepeat = el.style.webkitMaskRepeat = "no-repeat";
      });
      // nest: the highest cutout's box sits in the layer, each lower one inside the box above it
      for (let k = cuts.length - 1; k >= 0; k--) {
        const parent = k === cuts.length - 1 ? this.layer : cuts[k + 1].el;
        if (cuts[k].el.parentNode !== parent) parent.insertBefore(cuts[k].el, parent.firstChild);
      }
      this.cuts = cuts;
      this.cutOn = cuts.length > 0; this.cutTf = "";
      this.moveCut();
    }
    /** Editor: highlights the zones of the selected cutout (and the one zone picked, if any). */
    markCut(sel) {
      this.cutSel = sel;
      for (const p of this.cutOv.children) {
        const on = !!sel && p.dataset.cut === sel.id;
        p.classList.toggle("sel", on);
        p.classList.toggle("zone", on && sel.z != null && +p.dataset.z === sel.z);
      }
    }
    /** The shapes stay glued to the wallpaper: same zoom and shift as the picture (parallax, ken burns…). */
    moveCut() {
      if (!this.cutOn) return;
      const bg = this.bg, W = this.lw ?? this.layer.clientWidth, H = this.lh ?? this.layer.clientHeight;
      const s = bg ? bg.s : 1, tx = bg ? bg.tx : 0, ty = bg ? bg.ty : 0;
      const k = `${(W * s).toFixed(1)}|${(H * s).toFixed(1)}|${(W / 2 - (W * s) / 2 + tx).toFixed(1)}|${(H / 2 - (H * s) / 2 + ty).toFixed(1)}`;
      if (k === this.cutTf) return;
      this.cutTf = k;
      const [sw, sh, px, py] = k.split("|");
      for (const c of this.cuts) {
        const b = c.el.style;
        b.maskSize = b.webkitMaskSize = `${sw}px ${sh}px`;
        b.maskPosition = b.webkitMaskPosition = `${px}px ${py}px`;
      }
      this.cutOv.style.transform = this.cutHit.style.transform = `translate(${px}px, ${py}px) scale(${s.toFixed(4)})`;
    }

    mount(w2, idx, noEnter, replace) {
      const d = T[w2.type];
      if (!d) return;
      w2.p = Object.assign({}, d.defaults, w2.p || {});
      w2.s = w2.s || {};
      const el = document.createElement("div");
      el.className = "w";
      el.id = "w-" + w2.id;
      el.dataset.id = w2.id;
      el.innerHTML = `<div class="wpar"><div class="wanim"><div class="wtilt"><div class="wbody"><div class="wc"><div class="wcx"></div></div></div></div></div></div><style></style>`;
      const inst = { w: w2, def: d, el, par: el.firstChild, anim: el.firstChild.firstChild, tilt: el.firstChild.firstChild.firstChild, eng: this, st: {} };
      inst.body = inst.tilt.firstChild; inst.wc = inst.body.firstChild; inst.c = inst.wc.firstChild; inst.root = el; inst.styleEl = el.lastChild;
      this.applyStyle(inst, idx);
      if (!noEnter && inst.s.enter !== "none" && !this.opt.noEnter) inst.body.classList.add("enter-" + inst.s.enter);
      if (replace && replace.parentNode === this.layer) this.layer.replaceChild(el, replace); else this.layer.appendChild(el);
      this.inst.set(w2.id, inst);
      try { d.mount && d.mount(inst); d.tick && d.tick(inst); }
      catch (e) { console.error(e); inst.c.innerHTML = `<div class="werr">Erreur : ${esc(e.message)}</div>`; }
      return inst;
    }

    unmount(inst) { try { inst.cleanup && inst.cleanup(); } catch { } inst.el.remove(); }

    applyStyle(inst, idx) {
      const w2 = inst.w, d = inst.def;
      const s = (inst.s = Object.assign({}, SD, d.style || {}, w2.s || {}));
      const el = inst.el, b = inst.body, c = inst.wc;
      const [ax, ay] = ANCH[w2.anchor || "c"] || ANCH.c;
      el.style.left = (num(w2.x, 0.5) * 100).toFixed(3) + "%";
      el.style.top = (num(w2.y, 0.5) * 100).toFixed(3) + "%";
      el.style.setProperty("--ax", ax); el.style.setProperty("--ay", ay);
      inst.par.style.transformOrigin = `${ax * 100}% ${ay * 100}%`;
      el.style.setProperty("--rot", num(w2.rot) + "deg");
      el.style.zIndex = String((idx ?? this.list.indexOf(w2)) + 1);
      el.classList.toggle("hidden", !!w2.hidden);
      el.classList.toggle("locked", !!w2.locked);
      el.classList.toggle("inter", !!d.interactive && s.interactive !== false);
      inst.grouped = this.inGroup(w2) && !!(this.groups && this.groups.has(w2.g));
      inst.anim.className = "wanim" + (!inst.grouped && s.anim && s.anim !== "none" ? " a-" + s.anim : "");
      inst.anim.style.setProperty("--as", (1 / Math.max(0.1, num(s.animSpeed, 1))).toFixed(3));
      const v = w2.p.variant || (d.variants[0] || {}).v || "";
      b.className = `wbody bg-${s.bg} t-${w2.type} v-${v}${s.color2 ? " tgrad" : ""}${s.upper ? " up" : ""}${s.italic ? " it" : ""}`;
      const st = b.style;
      st.fontSize = `calc(var(--u) * ${(16 * num(w2.scale, 1) * num(s.size, 1)).toFixed(3)}px)`;
      st.fontFamily = fontStack(s.font);
      HW.loadFont(s.font);
      st.fontWeight = String(s.weight);
      st.letterSpacing = (num(s.spacing) / 100).toFixed(3) + "em";
      st.lineHeight = String(s.lineH);
      st.textAlign = s.align;
      st.color = s.color;
      const set = (k, val) => st.setProperty(k, val);
      set("--c1", s.color); set("--c2", s.color2 || s.color); set("--ga", num(s.gradAngle, 90) + "deg");
      const acc = s.accentAuto === "cover" && this.D.media && this.D.media.accent ? this.D.media.accent : s.accent;
      set("--acc", acc); set("--acc2", s.color2 || acc);
      set("--bg1", hexA(s.bgColor, s.bgAlpha)); set("--bg2", hexA(s.bgColor2, s.bgAlpha));
      set("--blur", num(s.blur) + "px"); set("--rad", num(s.radius) + "em"); set("--pad", num(s.pad) + "em");
      set("--bw", num(s.border) + "px"); set("--bc", hexA(s.borderColor, s.borderAlpha)); set("--sh", String(num(s.shadow)));
      set("--op", String(num(s.opacity, 1)));
      set("--ts", s.color2 ? "0" : String(num(s.tshadow)));
      set("--sw", num(s.stroke) * 0.02 + "em"); set("--sc", s.strokeColor);
      const filt = [];
      if (num(s.glow) > 0) { const gc = s.glowColor || acc; filt.push(`drop-shadow(0 0 ${(num(s.glow) * 0.35).toFixed(3)}em ${gc})`, `drop-shadow(0 0 ${(num(s.glow) * 1.1).toFixed(3)}em ${hexA(gc, 0.55)})`); }
      if (num(s.hue)) filt.push(`hue-rotate(${num(s.hue)}deg)`);
      c.style.filter = filt.join(" ");
      c.style.mixBlendMode = s.blend || "normal";
      c.style.opacity = String(num(s.opacity, 1));
      const tilt = num(s.tiltX) || num(s.tiltY) ? `perspective(40em) rotateX(${num(s.tiltX)}deg) rotateY(${num(s.tiltY)}deg)` : "";
      inst.tiltBase = tilt;
      inst.tilt.style.transform = tilt;
      const css = String(s.css || "").trim();
      inst.styleEl.textContent = !css ? "" : css.includes("{") ? css.replace(/&/g, `#w-${w2.id} .wbody`) : `#w-${w2.id} .wbody { ${css} }`;
    }

    restyle(id) {
      const i = this.inst.get(id);
      if (i) { this.applyStyle(i); if (i.def.styleChanged) i.def.styleChanged(i); }
      if (i && i.grouped && this.groups.get(i.w.g)) this.styleGroup(this.groups.get(i.w.g));
    }
    /** The group's motion changed (w.gm on its members). */
    restyleGroup(gid) { const g = this.groups && this.groups.get(gid); if (g) this.styleGroup(g); }

    // ---------------- needs ----------------
    feeds() {
      const f = new Set();
      for (const [, i] of this.inst) {
        if (i.w.hidden) continue;
        const d = i.def;
        (d.feeds ? d.feeds(i.w.p) : []).forEach((x) => f.add(x));
        if (i.s.accentAuto === "cover") f.add("media");
      }
      return [...f];
    }
    needsAudio() { for (const [, i] of this.inst) if (!i.w.hidden && ((i.def.audio && i.def.audio(i.w.p)) || num(this.motionOf(i).beat) > 0)) return true; return false; }
    needsMouse() { for (const [, i] of this.inst) if (!i.w.hidden && num(this.motionOf(i).parallax) > 0) return true; return false; }
    wantsFrame() {
      if (this.paused) return false;
      for (const [, i] of this.inst) { const m = this.motionOf(i); if (!i.w.hidden && ((i.def.frame && i.def.frame(i.w.p)) || num(m.beat) > 0 || num(m.parallax) > 0)) return true; }
      return false;
    }

    // ---------------- timers ----------------
    schedule() {
      for (const k in this.timers) { clearInterval(this.timers[k]); clearTimeout(this.timers[k]); }
      this.timers = {};
      if (this.paused) return;
      const groups = {};
      for (const [, i] of this.inst) if (i.def.every && i.def.tick) (groups[i.def.every] ||= []).push(i);
      for (const ms of Object.keys(groups)) {
        const run = () => { for (const i of groups[ms]) if (!i.w.hidden && this.inst.get(i.w.id) === i) { try { i.def.tick(i); } catch (e) { console.error(e); } } };
        if (+ms === 1000) {
          // aligned on the second so clocks change exactly with the system time
          this.timers.align = setTimeout(() => { run(); this.timers[ms] = setInterval(run, 1000); }, 1000 - (Date.now() % 1000) + 5);
        } else this.timers[ms] = setInterval(run, +ms);
      }
    }
    pause(p) {
      const was = this.paused;
      this.paused = p;
      this.layer.classList.toggle("paused", p);
      this.schedule();
      // coming back: refresh every widget at once so nothing shows a stale value (clock, music…)
      if (was && !p) for (const [, i] of this.inst) if (!i.w.hidden && i.def.tick) { try { i.def.tick(i); } catch (e) { console.error(e); } }
    }

    // ---------------- per-frame work (called by the renderer loop) ----------------
    frame(dt) {
      this.audio.sb += (this.audio.bass - this.audio.sb) * Math.min(1, dt * 12);
      const bg = this.bg;
      if (this.cutOn) this.moveCut();
      if (this.groups) for (const [, g] of this.groups) {
        // the whole group: same wallpaper motion, same depth, same beat, so its members never drift apart
        const m = g.m || this.groupMotion(g.id);
        let tf = "";
        if (bg && m.follow !== false && (Math.abs(bg.s - 1) > 1e-4 || bg.tx || bg.ty)) tf = `translate3d(${bg.tx.toFixed(2)}px, ${bg.ty.toFixed(2)}px, 0) scale(${bg.s.toFixed(4)})`;
        if (num(m.parallax) > 0) {
          const k = num(m.parallax) * 60 * this.u;
          tf = `translate3d(${((this.mouse.x - 0.5) * -k).toFixed(2)}px, ${((this.mouse.y - 0.5) * -k * 0.7).toFixed(2)}px, 0) ` + tf;
        }
        if (tf !== g.parTf) { g.par.style.transform = tf; g.parTf = tf; }
        const beat = num(m.beat) > 0 ? `scale(${(1 + this.audio.sb * num(m.beat) * 0.25).toFixed(4)})` : "";
        if (beat !== g.beatTf) { g.box.style.transform = beat; g.beatTf = beat; }
        // members whose content changes size (lyrics, titles) move the centre a little: follow it now and then
        if (performance.now() - (g.pivotAt || 0) > 1000) this.groupPivot(g);
      }
      for (const [, i] of this.inst) {
        if (i.w.hidden) continue;
        const s = i.s;
        let tf = "";
        if (i.grouped) {
          if (i.parTf) { i.par.style.transform = ""; i.parTf = ""; }
          if (i.def.onFrame && (!i.def.frame || i.def.frame(i.w.p))) { try { i.def.onFrame(i, dt); } catch (e) { console.error(e); } }
          continue;
        }
        if (bg && s.follow !== false && (Math.abs(bg.s - 1) > 1e-4 || bg.tx || bg.ty)) {
          // same motion as the wallpaper under the widget anchor point
          const W = this.lw ?? this.layer.clientWidth, H = this.lh ?? this.layer.clientHeight;
          let ox = (num(i.w.x, 0.5) * W - W / 2) * (bg.s - 1) + bg.tx, oy = (num(i.w.y, 0.5) * H - H / 2) * (bg.s - 1) + bg.ty;
          const r = (-num(i.w.rot) * Math.PI) / 180;
          if (r) { const c = Math.cos(r), sn = Math.sin(r); [ox, oy] = [ox * c - oy * sn, ox * sn + oy * c]; }
          tf = `translate3d(${ox.toFixed(2)}px, ${oy.toFixed(2)}px, 0) scale(${bg.s.toFixed(4)})`;
        }
        if (num(s.parallax) > 0) {
          const k = num(s.parallax) * 60 * this.u;
          tf = `translate3d(${((this.mouse.x - 0.5) * -k).toFixed(2)}px, ${((this.mouse.y - 0.5) * -k * 0.7).toFixed(2)}px, 0) ` + tf;
        }
        if (tf !== i.parTf) { i.par.style.transform = tf; i.parTf = tf; }
        if (num(s.beat) > 0) i.tilt.style.transform = `${i.tiltBase || ""} scale(${(1 + this.audio.sb * num(s.beat) * 0.25).toFixed(4)})`;
        if (i.def.onFrame && (!i.def.frame || i.def.frame(i.w.p))) { try { i.def.onFrame(i, dt); } catch (e) { console.error(e); } }
      }
    }

    // ---------------- data ----------------
    data(name, d) {
      if (name.startsWith("weather:")) this.D.weather[name.slice(8)] = d;
      else {
        if (name === "media") {
          // Keep the playback clock continuous: small corrections are absorbed over ~1 s instead of jumping.
          const old = this.D.media, before = old && old.active ? this.mediaPos() : null;
          // The position was read when the host published it (d.at). A value can arrive much later: the host
          // re-sends its last reading when a surface comes back from a pause, and only publishes again when the
          // player drifts. Count the time elapsed since the reading, not since its arrival.
          d.at = d.at || Date.now();
          this.mediaAt = performance.now() - clamp(Date.now() - d.at, 0, 864e5);
          this.D[name] = d;
          this.mcorr = 0;
          const same = old && old.active && d.active && old.title === d.title && old.artist === d.artist && old.playing && d.playing;
          const diff = before == null ? 0 : before - this.mediaPos();
          this.mcorr = same && Math.abs(diff) < 1.5 ? diff : 0;
          this.mcorrAt = performance.now();
        } else this.D[name] = d;
      }
      if (name === "sys") for (const k of Object.keys(MET)) { const v = MET[k].get(d); if (v != null && isFinite(v)) { const h2 = (this.hist[k] ||= []); h2.push(v); if (h2.length > 60) h2.shift(); } }
      for (const [, i] of this.inst) {
        const feeds = i.def.feeds ? i.def.feeds(i.w.p) : [];
        if (name === "media" && i.s.accentAuto === "cover") i.body.style.setProperty("--acc", (d && d.accent) || i.s.accent);
        if (!feeds.includes(name)) continue;
        try { (i.def.data || i.def.tick || (() => { })).call(i.def, i, name); } catch (e) { console.error(e); }
      }
      this.opt.onChange && this.opt.onChange();
    }

    setAudio(m) {
      this.audio.b = m.b; this.audio.bass = m.bass;
      for (const [, i] of this.inst) if (i.def.onAudio && !i.w.hidden) i.def.onAudio(i);
    }

    mediaPos() {
      const m = this.D.media;
      if (!m || !m.active) return 0;
      const now = performance.now();
      const extra = m.playing ? (now - this.mediaAt) / 1000 : 0;
      const k = this.mcorr ? Math.max(0, 1 - (now - this.mcorrAt) / 1200) : 0;
      return num(m.position) + extra + (this.mcorr || 0) * k;
    }

    currentLyric() {
      const L = this.D.lyrics, m = this.D.media;
      if (!L || L.status !== "ok" || !m || !m.active) return "";
      const t = this.mediaPos();
      let cur = "";
      for (const l of L.lines) { if (l.t <= t) cur = l.x; else break; }
      return cur;
    }

    // ---------------- interaction ----------------
    /** Runs the action of a clicked element (works for real clicks and clicks forwarded from the desktop). */
    act(target, ev = {}) {
      const el = target && target.closest && target.closest("[data-act]");
      if (!el) return false;
      const wEl = el.closest(".w"); if (!wEl) return false;
      const inst = this.inst.get(wEl.dataset.id); if (!inst) return false;
      if (inst.s.interactive === false) return false;
      const [kind, arg] = el.dataset.act.split(":");
      el.classList.remove("pressed"); void el.offsetWidth; el.classList.add("pressed");
      const send = (action) => this.opt.action && this.opt.action(action);
      if (kind === "media") send({ kind: "media", arg });
      else if (kind === "vol" && arg === "set") {
        const r = el.getBoundingClientRect(), vert = el.dataset.axis === "y";
        const f = vert ? 1 - (ev.y - r.top) / r.height : (ev.x - r.left) / r.width;
        send({ kind: "volume", arg: "set", value: clamp(f, 0, 1) });
      } else if (kind === "vol") send({ kind: "volume", arg });
      else if (kind === "open") send({ kind: "open", arg: el.dataset.target });
      else if (kind === "hikari") send({ kind: "hikari", arg });
      else if (kind === "html") { const f = el; const r = f.getBoundingClientRect(); f.contentWindow && f.contentWindow.postMessage({ hikariW: "click", x: (ev.x - r.left) / (r.width / f.clientWidth), y: (ev.y - r.top) / (r.height / f.clientHeight) }, "*"); }
      else if (inst.def.act) inst.def.act(inst, kind === "pomo" || kind === "sw" ? arg : arg ?? kind);
      return true;
    }

    wheel(target, delta) {
      const wEl = target && target.closest && target.closest(".w"); if (!wEl) return;
      const inst = this.inst.get(wEl.dataset.id); if (!inst || inst.s.interactive === false) return;
      if (inst.root.dataset.wheel === "vol") this.opt.action && this.opt.action({ kind: "volume", arg: delta > 0 ? "up" : "down" });
    }

    persist() { this.opt.persist && this.opt.persist(); }

    /** Clickable areas, in CSS pixels relative to the layer. */
    hitRects() {
      const base = this.layer.getBoundingClientRect(), out = [];
      for (const [, i] of this.inst) {
        if (i.w.hidden || !i.def.interactive || i.s.interactive === false) continue;
        const els = i.root.dataset.wheel ? [i.body] : i.el.querySelectorAll("[data-act]");
        for (const e of els) { const r = e.getBoundingClientRect(); if (r.width && r.height) out.push([r.left - base.left, r.top - base.top, r.width, r.height]); }
      }
      return out;
    }
  }
  HW.Engine = Engine;
  HW.wxIcon = wxIcon;
})();
