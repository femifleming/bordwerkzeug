'use strict';
/* Tongval — Dutch course engine.
   Runs inside the native Mac shell (window.TV_NATIVE: AVSpeech + SFSpeechRecognizer + file storage)
   or in any browser (Web Speech API + localStorage). */

const COURSE = (window.COURSE || []).slice().sort((a, b) => a.n - b.n);
const L0 = window.LESSON0 || { parts: [] };
const STORIES = (window.STORIES || []).slice().sort((a, b) => a.after - b.after);
const SOUNDS = window.SOUNDS || [];
const BLOKKEN = [null,
  { name: 'Klank', level: 'A0', en: 'sound' }, { name: 'Ritme', level: 'A1', en: 'rhythm' },
  { name: 'Groove', level: 'A1–A2', en: 'groove' }, { name: 'Modulatie', level: 'A2', en: 'modulation' },
  { name: 'Feedback', level: 'A2–B1', en: 'feedback' }, { name: 'Resonantie', level: 'B1', en: 'resonance' },
  { name: 'Live', level: 'B1', en: 'live: Amsterdam after dark' }];
const NATIVE = !!(window.TV_NATIVE && (window.TV_POST || (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.tv)));
// to the native shell: the Mac app's WebKit message handler, or TV_POST from the Windows / Linux shell (desktop/)
const tvPost = m => window.TV_POST ? window.TV_POST(m) : window.webkit.messageHandlers.tv.postMessage(m);
// floating window (no title bar): an empty part of the top bar moves the window, a double click there toggles full screen
if (NATIVE) document.addEventListener('mousedown', e => {
  if (e.button !== 0 || !e.target.closest('#header') || e.target.closest('a,button,input,select,textarea,canvas,[data-go]')) return;
  e.preventDefault();
  tvPost({ cmd: e.detail >= 2 ? 'zoom' : 'drag' });
});
// which desktop the native shell runs on: texts that point at system settings differ ('mac' unless the shell says otherwise)
const OS = window.TV_OS || 'mac';
const SYS = { mac: 'Apple', windows: 'Windows', linux: 'espeak-ng' }[OS] || 'Apple';

/* ---------------- utils ---------------- */
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const md = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\*(.+?)\*/g, '<i>$1</i>');
const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
const pick = a => a[Math.random() * a.length | 0];
const sample = (a, n) => shuffle(a).slice(0, n);
const uniq = a => [...new Set(a)];
const sleep = ms => new Promise(r => setTimeout(r, ms));
const today = () => { const d = new Date(); return Math.floor((d.getTime() - d.getTimezoneOffset() * 60000) / 86400000); };
const ICON = {
  play: '<svg viewBox="0 0 10 12"><path d="M0 0L10 6L0 12Z" fill="currentColor"/></svg>',
  mic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="2" width="6" height="12" fill="currentColor"/><path d="M5 9v9h14V9M12 18v4M7 22h10"/></svg>',
};
const playBtn = (t, o = {}) => `<button class="play" data-say="${esc(t)}"${o.voice ? ` data-voice="${o.voice}"` : ''} title="Luister">${ICON.play}</button>`;
const slowBtn = t => `<button class="play slow" data-say="${esc(t)}" data-slow title="Langzaam">½×</button>`;

const NUMW = 'nul een twee drie vier vijf zes zeven acht negen tien elf twaalf dertien veertien vijftien zestien zeventien achttien negentien twintig'.split(' ');
const TENS = { 2: 'twintig', 3: 'dertig', 4: 'veertig', 5: 'vijftig', 6: 'zestig', 7: 'zeventig', 8: 'tachtig', 9: 'negentig' };
function numNl(n) {
  if (n <= 20) return NUMW[n];
  if (n < 100) { const t = Math.floor(n / 10), u = n % 10; if (!u) return TENS[t]; const uw = NUMW[u]; return uw + (/e$/.test(uw) ? 'en' : 'en') + TENS[t]; }
  if (n === 100) return 'honderd';
  return String(n);
}
const fold = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '');
function norm(s) {
  return fold(String(s).toLowerCase())
    .replace(/[’‘`´]/g, "'")
    .replace(/\b\d{1,3}\b/g, m => numNl(+m))
    .replace(/[^a-z0-9' ]+/g, ' ')
    .replace(/(^|\s)'/g, '$1').replace(/'(\s|$)/g, '$1')
    .replace(/\s+/g, ' ').trim();
}
const toks = s => norm(s).split(' ').filter(Boolean);
function lev(a, b) {
  if (Math.abs(a.length - b.length) > 2) return 9;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
const close = (a, b) => a === b || (a.length > 4 && lev(a, b) <= 1);
function lcsMatch(t, h) { // which target tokens were matched, in order
  const n = t.length, m = h.length, dp = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--)
    dp[i][j] = close(t[i], h[j]) ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const res = new Array(n).fill(false); let i = 0, j = 0;
  while (i < n && j < m) {
    if (close(t[i], h[j]) && dp[i][j] === dp[i + 1][j + 1] + 1) { res[i] = true; i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) i++; else j++;
  }
  return res;
}
// display words of a sentence with char offsets (for karaoke highlight)
function wordSpans(text) {
  const out = []; const re = /\S+/g; let m;
  while ((m = re.exec(text))) out.push({ w: m[0], start: m.index, end: m.index + m[0].length });
  return out;
}
const spansHtml = (text, cls = 'w') => wordSpans(text).map((s, i) => `<span class="${cls}" data-wi="${i}">${esc(s.w)}</span>`).join(' ');
function wordIndexAt(text, ch) { const sp = wordSpans(text); for (let i = 0; i < sp.length; i++) if (ch < sp[i].end) return i; return sp.length - 1; }

/* ---------------- state ---------------- */
const DEF = {
  v: 2, xp: 0, days: {}, l0: {}, streak: 0, lastDay: null, units: {}, cards: {}, stories: {}, sounds: {}, micOffUntil: 0, started: null,   // v2: see migrateVoices()
  settings: { ui: 'auto', rate: 0.95, goal: 60, voiceA: '', voiceB: '', mic: true, unlockAll: false, autoplay: true, theme: 'auto', sfx: true },
};
let S = (() => {
  let d = null;
  try { d = NATIVE ? window.TV_STATE : JSON.parse(localStorage.getItem('tongval') || 'null'); } catch (e) { }
  const s = JSON.parse(JSON.stringify(DEF));
  if (d && typeof d === 'object') { Object.assign(s, d); s.settings = Object.assign({}, DEF.settings, d.settings || {}); }
  if (!s.started) s.started = today();
  return s;
})();
let saveT;
function saveNow() {
  clearTimeout(saveT); saveT = null;
  const j = JSON.stringify(S);
  if (NATIVE) tvPost({ cmd: 'save', data: j });
  else try { localStorage.setItem('tongval', j); } catch (e) { }
  return j;
}
function save() { clearTimeout(saveT); saveT = setTimeout(saveNow, 250); }
// a save that is still waiting must not be lost when the window closes (the Mac app also asks for TVN.flush() on quit)
window.addEventListener('pagehide', () => { if (saveT) saveNow(); });
// The suite's shared theme (themes.js, kit/themes/THEMES.md) lies over the app's own look while one is chosen: its roles
// become the variables of style.css, and light / dark follows its background.
const SCOPE = { ground: 'rgba(13,13,13,0.45)', listen: '#e5484d', speak: '#f2a71d', idle: '#716c66' }, SCOPE_OWN = { ...SCOPE };   // the look's red, orange and dim
let themed = [];
function applyTheme() {
  const el = document.documentElement, B = BordThemes, s = B.current, t = S.settings.theme;
  for (const k of themed) el.style.removeProperty(k); themed = [];
  Object.assign(SCOPE, SCOPE_OWN);
  if (!s) { if (t === 'auto') el.removeAttribute('data-theme'); else el.dataset.theme = t; return; }
  const r = B.roles(s), v = {
    a: r.a, b: r.b, c: r.c, ink: r.ink, soft: r.soft, dim: r.dim, dimink: r.soft, rule: B.alpha(r.ink, r.dark ? 0.13 : 0.16), sel: B.alpha(r.accent, 0.35),
    orange: r.accent, 'on-orange': r.onAccent, head: r.c, 'head-ink': r.ink, 'head-dim': r.soft, 'head-hover': B.tint(r.c, r.ink, [r.ink]),
    bad: r.bad, ok: r.good, badbg: B.tint(r.b, r.bad, [r.ink, r.soft, r.bad]), okbg: B.tint(r.b, r.good, [r.ink, r.soft, r.good]), 'm-line': r.c,
  };
  for (const [k, c] of [['red', r.accent], ['yellow', s.b_med], ['blue', s.f_low], ['white', r.ink], ['black', s.b_low]]) { v['m-' + k] = c; v['on-' + k] = B.on(s, c); }
  for (const k in v) { el.style.setProperty('--' + k, v[k]); themed.push('--' + k); }
  el.dataset.theme = r.dark ? 'dark' : 'light';
  Object.assign(SCOPE, { ground: B.alpha(r.c, 0.45), listen: r.bad, speak: r.accent, idle: r.dim });
}
BordThemes.start({
  text: window.TV_THEME || '', save: t => { if (NATIVE) tvPost({ cmd: 'theme', data: t }); },
  change: () => { applyTheme(); const c = $('#colours'); if (c) { c.innerHTML = BordThemes.options(L('van de app zelf', "the app's own")); $('#theme').disabled = !!BordThemes.current; } },
  bad: () => toast(L('Dat is geen themabestand.', 'That is not a theme file.')),
});

function addXP(n) {
  if (!n) return;
  const t = today(), before = S.days[t] || 0;
  if (S.lastDay !== t) { S.streak = S.lastDay === t - 1 ? S.streak + 1 : 1; S.lastDay = t; }
  S.xp += n; S.days[t] = before + n;
  if (before < S.settings.goal && S.days[t] >= S.settings.goal) { toast(L('Dagdoel gehaald! Goed gedaan.', 'Daily goal reached! (Dagdoel gehaald!)')); sfx('goal'); }
  save(); header();
}
const l0Done = () => L0.parts.every(p => (S.l0 || {})[p.id]);
const blok1Done = () => COURSE.filter(u => u.blok === 1).every(unitDone);
const uiEN = () => S.settings.ui === 'en' || (S.settings.ui !== 'nl' && !blok1Done());
const L = (nl, en) => uiEN() ? en : nl;
const streakNow = () => (S.lastDay != null && S.lastDay >= today() - 1) ? S.streak : 0;

/* ---------------- index of all learnable items ---------------- */
const ck = (type, it) => type === 'w' ? 'w:' + it.nl + '|' + it.en : 's:' + it.nl;
const INDEX = {}; // key -> {type, item, unit}
const PROPER = new Set();
for (const u of COURSE) {
  // COURSE is sorted, so a word that returns in a later lesson stays filed under the lesson that taught it first
  for (const w of u.words || []) INDEX[ck('w', w)] = INDEX[ck('w', w)] || { type: 'w', item: w, unit: u };
  const mid = t => t.split(/\s+/).forEach((x, i, a) => { const c = x.replace(/[.,!?;:]/g, ''); if (i && !/[.!?:…]$/.test(a[i - 1]) && /^[A-Z]/.test(c)) PROPER.add(c); });
  for (const s of u.sentences || []) { INDEX[ck('s', s)] = INDEX[ck('s', s)] || { type: 's', item: s, unit: u }; mid(s.nl); (s.alt || []).forEach(mid); }
  // names and places keep their capital on a tile even when the sentence starts with them
  for (const l of u.dialog || []) mid(l.nl);
  for (const w of u.words || []) w.nl.split(/\s+/).forEach(t => { if (/^[A-Z]/.test(t)) PROPER.add(t.replace(/[.,!?;:]/g, '')); });
}

/* ---------------- Spreekbuis: words heard in your own music ---------------- */
const PLAYS = (window.TV_PLAYS && window.TV_PLAYS.plays) || {};
const heardCount = w => (PLAYS[ck('w', w)] || {}).n || 0;
const heardBadge = w => { const n = heardCount(w); return n ? `<small class="heard" title="${L('gehoord in je muziek (Spreekbuis)', 'heard in your music (Spreekbuis)')}">♪ ${n}</small>` : ''; };
function syncSpreekbuis() {
  // listening XP: 1 XP per 5 new plays since last launch, at most 30 a day
  if (!window.TV_PLAYS) return;
  S.heard = S.heard || {}; S.listen = S.listen || { day: 0, xp: 0, carry: 0 };
  let fresh = 0;
  for (const [k, v] of Object.entries(PLAYS)) { const n = (v && v.n) || 0; fresh += Math.max(0, n - (S.heard[k] || 0)); S.heard[k] = n; }
  if (S.listen.day !== today()) { S.listen.day = today(); S.listen.xp = 0; }
  const units = (S.listen.carry || 0) + fresh;
  let xp = Math.min(Math.floor(units / 5), 30 - S.listen.xp);
  S.listen.carry = units % 5;
  if (xp > 0) { S.listen.xp += xp; addXP(xp); setTimeout(() => toast(L(`Gehoord in je muziek: +${xp} XP`, `Heard in your music: +${xp} XP`)), 800); }
  save();
}

/* ---------------- spaced repetition ---------------- */
function addCards(u, type) {
  const list = type === 'w' ? u.words : u.sentences;
  for (const it of list) { const k = ck(type, it); if (!S.cards[k]) S.cards[k] = { due: today() + 1, ivl: 0, ease: 2.5, reps: 0, lapses: 0 }; }
  save();
}
function grade(key, ok) {
  const c = S.cards[key]; if (!c) return;
  const t = today();
  if (ok) { c.reps++; c.ivl = c.ivl < 1 ? 1 : c.ivl < 3 ? 3 : Math.round(c.ivl * c.ease); c.ease = Math.min(3, c.ease + 0.05); }
  else { c.lapses++; c.reps = 0; c.ivl = 0; c.ease = Math.max(1.3, c.ease - 0.2); }
  c.due = t + Math.max(1, c.ivl); c.seen = t;
  save();
}
const dueKeys = () => Object.keys(S.cards).filter(k => INDEX[k] && S.cards[k].due <= today()).sort((a, b) => S.cards[a].due - S.cards[b].due);
const strength = k => { const c = S.cards[k]; return c ? Math.min(1, (c.ivl || 0.3) / 30) : 0; };

/* ---------------- progress ---------------- */
const up = id => S.units[id] || (S.units[id] = {});
const unitDone = u => { const p = S.units[u.id] || {}; return !!(p.words && p.zinnen && p.gesprek); };
const unitParts = u => { const p = S.units[u.id] || {}; return ['words', 'grammar', 'zinnen', 'gesprek'].filter(k => p[k]).length; };
function unlocked(u) {
  if (S.settings.unlockAll || u.n === 1) return true;
  const prev = COURSE.find(x => x.n === u.n - 1);
  return !prev || unitDone(prev);
}
const currentUnit = () => COURSE.find(u => !unitDone(u) && unlocked(u)) || COURSE[COURSE.length - 1];
const unitsDone = () => COURSE.filter(unitDone).length;
const learnedWords = () => COURSE.filter(u => (S.units[u.id] || {}).words).flatMap(u => u.words.map(w => ({ w, u })));

/* ---------------- sound effects (tiny synth) ---------------- */
let AC;
function sfx(kind) {
  if (!S.settings.sfx) return;
  try {
    AC = AC || new (window.AudioContext || window.webkitAudioContext)();
    const t0 = AC.currentTime;
    const notes = kind === 'ok' ? [[659.3, 0], [987.8, .07]] : kind === 'bad' ? [[196, 0], [185, .09]] : kind === 'goal' ? [[523.3, 0], [659.3, .08], [784, .16], [1046.5, .24]] : [[880, 0]];
    for (const [f, d] of notes) {
      const o = AC.createOscillator(), g = AC.createGain(), lp = AC.createBiquadFilter();
      o.type = kind === 'bad' ? 'square' : 'triangle'; o.frequency.value = f;
      lp.type = 'lowpass'; lp.frequency.value = kind === 'bad' ? 900 : 4000;
      g.gain.setValueAtTime(0, t0 + d); g.gain.linearRampToValueAtTime(kind === 'bad' ? .06 : .12, t0 + d + .005);
      g.gain.exponentialRampToValueAtTime(.0001, t0 + d + .22);
      o.connect(lp); lp.connect(g); g.connect(AC.destination); o.start(t0 + d); o.stop(t0 + d + .25);
    }
  } catch (e) { }
}

/* ---------------- scope (sidebar oscilloscope) ---------------- */
const Scope = (() => {
  const cv = $('#scope'), cx = cv.getContext('2d'), lab = $('#scopeLabel');
  let mode = 'idle', level = 0, target = 0, ph = 0, wordKick = 0;
  function draw() {
    level += (target - level) * 0.2; wordKick *= 0.9; ph += 0.12;
    const W = cv.width, H = cv.height;
    cx.fillStyle = SCOPE.ground; cx.fillRect(0, 0, W, H);
    cx.strokeStyle = SCOPE[mode];
    cx.lineWidth = 3; cx.beginPath();
    const amp = mode === 'idle' ? 1.5 : (mode === 'speak' ? 8 + wordKick * 18 : 2 + level * 220);
    for (let x = 0; x <= W; x += 3) {
      const u = x / W;
      const env = Math.sin(Math.PI * u);
      const y = H / 2 + env * Math.min(H / 2.3, amp) * (Math.sin(u * 22 + ph) * 0.6 + Math.sin(u * 57 - ph * 1.7) * 0.3 + Math.sin(u * 9 + ph * 0.5) * 0.3);
      x ? cx.lineTo(x, y) : cx.moveTo(x, y);
    }
    cx.stroke();
    requestAnimationFrame(draw);
  }
  requestAnimationFrame(draw);
  return {
    set(m) { mode = m; lab.textContent = m === 'speak' ? L('spreekt', 'speaking') : m === 'listen' ? L('luistert', 'listening') : L('stil', 'quiet'); if (m !== 'listen') target = 0; },
    level(v) { target = Math.min(1, v); },
    kick() { wordKick = 1; },
  };
})();

/* ---------------- speech: speak + listen ---------------- */
const Speech = (() => {
  let seq = 0; const cbs = {}; let voices = []; let webVoices = [];
  const post = m => tvPost(m);
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  function loadWeb() {
    if (!('speechSynthesis' in window)) return;
    webVoices = speechSynthesis.getVoices().filter(v => /^nl/i.test(v.lang));
    voices = webVoices.map(v => ({ id: v.voiceURI, name: v.name, lang: v.lang, q: /premium|enhanced|natural|google/i.test(v.name) ? 2 : 1 }))
      .sort((a, b) => (b.q * 10 + (b.lang === 'nl-NL' ? 5 : 0)) - (a.q * 10 + (a.lang === 'nl-NL' ? 5 : 0)));
    onVoices();
  }
  let onVoices = () => { };
  if (NATIVE) setTimeout(() => post({ cmd: 'voices' }), 50);
  else if ('speechSynthesis' in window) { loadWeb(); speechSynthesis.onvoiceschanged = loadWeb; }

  function finish(id) { const o = cbs[id]; if (!o) return; delete cbs[id]; if (!Object.keys(cbs).some(k => cbs[k].kind === 'speak')) Scope.set('idle'); o.onEnd && o.onEnd(); o.res && o.res(); }
  function stop() {
    for (const id of Object.keys(cbs)) if (cbs[id].kind === 'speak') finish(+id);
    if (NATIVE) post({ cmd: 'stop' }); else if ('speechSynthesis' in window) speechSynthesis.cancel();
  }
  function speak(text, o = {}) {
    stop();
    text = String(text).replace(/\s*\/\s*/g, ', ');   // 'dit / dat': a pause, not "slash" (tools/extract-strings.js renders the same text)
    const id = ++seq, rate = S.settings.rate * (o.slow ? 0.62 : 1);
    const voiceId = o.voice === 'B' ? S.settings.voiceB : S.settings.voiceA;
    const p = new Promise(res => { cbs[id] = Object.assign({ kind: 'speak', text }, o, { res }); });
    Scope.set('speak');
    if (NATIVE) post({ cmd: 'speak', id, text, rate, voice: voiceId, alt: o.voice === 'B' });
    else if ('speechSynthesis' in window) {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'nl-NL'; u.rate = rate;
      let v = webVoices.find(v => v.voiceURI === voiceId);
      if (!v) { const sorted = voices.map(x => webVoices.find(w => w.voiceURI === x.id)); v = o.voice === 'B' && sorted.length > 1 ? sorted[1] : sorted[0]; if (o.voice === 'B' && sorted.length < 2) u.pitch = 1.25; }
      if (v) u.voice = v;
      u.onboundary = e => { if (e.name === 'word' || e.name === undefined) TVN.word(id, e.charIndex, e.charLength || 0); };
      u.onend = u.onerror = () => finish(id);
      speechSynthesis.speak(u);
    } else setTimeout(() => finish(id), 300);
    return p;
  }
  const canListen = () => S.settings.mic && (NATIVE || !!SR) && Date.now() > (S.micOffUntil || 0);
  let webRec = null;
  function listen(o = {}) {
    stop();
    const id = ++seq;
    const p = new Promise(res => { cbs[id] = Object.assign({ kind: 'listen' }, o, { res, text: '' }); });
    Scope.set('listen');
    if (NATIVE) post({ cmd: 'listen', id });
    else if (SR) {
      const r = webRec = new SR(); r.lang = 'nl-NL'; r.interimResults = true; r.continuous = false; r.maxAlternatives = 1;
      let last = '';
      r.onresult = e => { last = [...e.results].map(x => x[0].transcript).join(' '); TVN.heard(id, last, false); };
      r.onerror = e => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed') TVN.listenErr(id, 'web-denied'); else if (e.error === 'audio-capture') TVN.listenErr(id, 'no-mic'); else if (e.error === 'network') TVN.listenErr(id, 'unavailable'); };
      r.onend = () => TVN.heard(id, last, true);
      r.onaudiostart = () => TVN.listening(id);
      try { r.start(); } catch (e) { TVN.listenErr(id, 'mic-start'); }
    } else TVN.listenErr(id, 'web-none');
    return p;
  }
  function stopListen() { if (NATIVE) post({ cmd: 'stopListen' }); else if (webRec) try { webRec.stop(); } catch (e) { } }
  // callbacks from native / web
  window.TVN = {
    word(id, loc, len) { const o = cbs[id]; if (o && o.onWord) o.onWord(loc, len); Scope.kick(); },
    end(id) { finish(id); },
    listening(id) { const o = cbs[id]; o && o.onStart && o.onStart(); },
    heard(id, text, fin) {
      const o = cbs[id]; if (!o) return;
      o.text = text; o.onPartial && o.onPartial(text);
      if (fin) { delete cbs[id]; Scope.set('idle'); o.res(text); }
    },
    listenErr(id, code) { const o = cbs[id]; if (!o) return; delete cbs[id]; Scope.set('idle'); o.onError && o.onError(listenMsg(code), code); o.res(null); },
    level(v) { Scope.level(v * 1.0); },
    voices(list) { voices = list; onVoices(); },
    flush() { return saveNow(); },                                   // native: on quit
    exported(ok, path) { toast(ok ? L(`Voortgang bewaard: ${path}`, `Progress saved: ${path}`) : L('Bewaren is niet gelukt.', 'Could not save the file.')); },
    src(id, src, rms) { window.TVT && TVT.src && TVT.src(id, src, rms); },   // test mode: which voice spoke
  };
  return { speak, stop, listen, stopListen, canListen, voices: () => voices, onVoices: f => { onVoices = f; } };
})();
const say = (t, o) => Speech.speak(t, o);
// why listening failed (codes from the Mac app or the browser), in the language the app is showing
function listenMsg(code) {
  const M = {
    'speech-denied': ['Spraakherkenning staat uit. Sta Tongval toe in Systeeminstellingen → Privacy en beveiliging → Spraakherkenning (en Microfoon).', 'Speech recognition is off. Allow Tongval in System Settings → Privacy & Security → Speech Recognition (and Microphone).'],
    'mic-denied': ['Geen toegang tot de microfoon. Sta Tongval toe in Systeeminstellingen → Privacy en beveiliging → Microfoon.', 'No microphone access. Allow Tongval in System Settings → Privacy & Security → Microphone.'],
    'no-mic': ['Geen microfoon gevonden. Sluit er een aan, of typ je antwoord.', 'No microphone found. Connect one, or type your answer instead.'],
    'unavailable': ['Nederlandse spraakherkenning is nu niet beschikbaar (controleer je internetverbinding).', 'Dutch speech recognition is not available right now (check your internet connection).'],
    'mic-start': ['De microfoon kon niet starten.', 'The microphone could not start.'],
    'web-denied': ['Microfoon niet toegestaan in deze browser.', 'The microphone is not allowed in this browser.'],
    'web-none': ['Spraakherkenning is niet beschikbaar in deze browser.', 'Speech recognition is not available in this browser.'],
    'model-download': ['Het Nederlandse spraakmodel (39 MB) wordt nu gedownload. Probeer het over een minuut opnieuw, of typ je antwoord.', 'Downloading the Dutch speech model (39 MB). Try again in a minute, or type your answer.'],
    'model-failed': ['Het Nederlandse spraakmodel kon niet worden gedownload (controleer je internetverbinding).', 'The Dutch speech model could not be downloaded (check your internet connection).'],
    'no-engine': ['Spraakherkenning ontbreekt in deze build (libvosk niet gevonden). Typ je antwoord.', 'Speech recognition is missing from this build (libvosk not found). Type your answer instead.'],
  }[code];
  if (OS === 'windows' && code === 'mic-start') return L('De microfoon kon niet starten. Sta apps toe je microfoon te gebruiken: Instellingen → Privacy en beveiliging → Microfoon.', 'The microphone could not start. Let apps use your microphone: Settings → Privacy & security → Microphone.');
  return M ? L(M[0], M[1]) : String(code || '');
}

/* ---------------- voice quality: Apple premium > enhanced > Piper neural > compact ---------------- */
const VOICE_STEPS = () => OS === 'windows' ? L('Instellingen → Tijd en taal → Spraak → <b>Stemmen toevoegen</b> → Nederlands. Tongval ziet de nieuwe stem zodra je terugkomt in de app.',
  'Settings → Time & language → Speech → <b>Add voices</b> → Dutch (Nederlands). Tongval picks the new voice up as soon as you come back to the app.')
  : OS === 'linux' ? L('Installeer espeak-ng (<code>sudo apt install espeak-ng</code>) als reserve, en render de neurale stemmen met tools/render-voice.sh (Piper draait ook op Linux; zie de README).',
  'Install espeak-ng (<code>sudo apt install espeak-ng</code>) as the fallback, and render the neural voices with tools/render-voice.sh (Piper runs on Linux too; see the README).')
  : L('Systeeminstellingen → Toegankelijkheid → Gesproken materiaal → Systeemstem → <b>Beheer stemmen…</b> → Nederlands → download <b>Xander (verbeterd)</b>, <b>Claire (premium)</b> en/of <b>Ellen (verbeterd)</b>. Tongval ziet de nieuwe stem zodra je terugkomt in de app.',
  'System Settings → Accessibility → Spoken Content → System Voice → <b>Manage Voices…</b> → Dutch → download <b>Xander (Enhanced)</b>, <b>Claire (Premium)</b> and/or <b>Ellen (Enhanced)</b>. Tongval picks the new voice up as soon as you come back to the app.');
const SYNTH_NL = () => ({ windows: 'Windows-spraaksynthese (Windows.Media.SpeechSynthesis)', linux: 'espeak-ng-spraaksynthese' }[OS] || 'Apple-spraaksynthese (AVSpeechSynthesizer)');
const SYNTH_EN = () => ({ windows: 'Windows speech synthesis (Windows.Media.SpeechSynthesis)', linux: 'espeak-ng speech synthesis' }[OS] || 'Apple speech synthesis (AVSpeechSynthesizer)');
const appleGood = () => Speech.voices().some(v => v.kind === 'apple' && v.q >= 2);
const piperOn = () => Speech.voices().some(v => v.kind === 'cache');
const bestCache = () => Speech.voices().find(v => v.kind === 'cache');   // native sends cache voices best-first
const bestApple = () => Speech.voices().find(v => v.kind === 'apple');
const voiceLabel = v => `${esc(v.name)} · ${esc(v.lang)}${v.kind === 'cache' ? ` · ${esc(v.engineTitle)}` + L(' (neuraal)', ' (neural)') : v.q >= 3 ? ' · premium' : v.q >= 2 ? L(' · verbeterd', ' · enhanced') : L(' · compact (oud)', ' · compact (old)')}`;
// one-time notice (home) when only the old compact Apple voices are installed
function voiceNotice() {
  if (!NATIVE || appleGood() || S.voiceNoticeSeen || !Speech.voices().length) return '';   // one-time, until a good Apple voice is installed
  return `<div class="card mt" id="vnotice"><b>${L('Je hoort nu de oude, compacte Nederlandse stem.', 'You are hearing the old, compact Dutch voice.')}</b>
    <div class="muted mt2">${piperOn() ? L(`De cursus zelf wordt gesproken door de neurale stem ${esc(bestCache().engineTitle)}; de Apple-stem hoor je alleen bij tekst die niet vooraf is ingesproken. Een betere Apple-stem downloaden helpt daarvoor:`, `The course itself is spoken by the neural ${esc(bestCache().engineTitle)} voice; you only hear the Apple voice for text that was not pre-rendered. Downloading a better Apple voice helps there:`) : L('Een veel natuurlijkere stem is gratis te downloaden (eenmalig, ±100–300 MB):', 'A much more natural voice is a free download (once, about 100–300 MB):')}</div>
    <div class="mt2">${VOICE_STEPS()}</div>
    <div class="row mt2"><button class="btn small" id="vnopen">${OS === 'mac' ? L('Open Systeeminstellingen', 'Open System Settings') : OS === 'windows' ? L('Open Instellingen', 'Open Settings') : L('Open de uitleg', 'Open the instructions')}</button><button class="btn small" id="vnok">${L('Begrepen', 'Got it')}</button></div></div>`;
}
function bindVoiceNotice() {
  const o = $('#vnopen'); if (o) o.onclick = () => tvPost({ cmd: 'openVoices' });
  const k = $('#vnok'); if (k) k.onclick = () => { S.voiceNoticeSeen = today(); save(); $('#vnotice').remove(); };
}

/* global click: any [data-say] speaks */
document.addEventListener('click', e => {
  const b = e.target.closest('[data-say]');
  if (b) { e.stopPropagation(); say(b.dataset.say, { slow: b.hasAttribute('data-slow'), voice: b.dataset.voice }); }
}, true);

/* ---------------- shell: nav, header, toast ---------------- */
const main = $('#main');
let route = { v: 'home' };
let endSession = null;   // set while a practice round is on screen: unhooks its keyboard handler
function go(v, arg) {
  if (endSession) endSession();   // leaving a round through the sidebar must not leave its Enter/space keys alive
  Speech.stop(); Speech.stopListen(); route = { v, arg };
  document.querySelectorAll('.gloss').forEach(g => g.remove());   // a story word's translation bubble must not travel to the next page
  $$('nav a').forEach(a => a.classList.toggle('on', a.dataset.go === v || ((v === 'unit' || v === 'lesson0') && a.dataset.go === 'course') || (v === 'story' && a.dataset.go === 'stories') || (v === 'sound' && a.dataset.go === 'lab')));
  main.scrollTop = 0;
  (VIEWS[v] || VIEWS.home)(arg);
  header();
}
$$('nav a').forEach(a => a.onclick = () => go(a.dataset.go));
function header() {
  $('#stStreak').textContent = streakNow();
  $('#stXp').textContent = S.xp;
  const t = S.days[today()] || 0, g = S.settings.goal;
  $('#goalFill').style.width = Math.min(100, t / g * 100) + '%';
  $('#goalText').textContent = `${L('vandaag', 'today')} ${t} / ${g} XP`;
  $$('[data-nl]').forEach(el => { el.innerHTML = uiEN() && el.dataset.en ? `${esc(el.dataset.en)}${el.dataset.sub !== undefined ? ` <small class="nlsub">${esc(el.dataset.nl)}</small>` : ''}` : esc(el.dataset.nl); });
  const d = dueKeys().length; $('#duePill').textContent = d ? d : '';
  if (NATIVE && header.en !== uiEN()) { header.en = uiEN(); tvPost({ cmd: 'lang', en: header.en }); }
  document.documentElement.lang = uiEN() ? 'en' : 'nl';
}
let toastT;
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 2600); }

/* ---------------- views ---------------- */
const VIEWS = {};

VIEWS.home = () => {
  const h = new Date().getHours();
  const greet = h < 6 ? 'Goedenacht' : h < 12 ? 'Goedemorgen' : h < 18 ? 'Goedemiddag' : 'Goedenavond';
  const u = currentUnit(), due = dueKeys().length, lw = learnedWords();
  const t = today();
  const days = [...Array(7)].map((_, i) => t - 6 + i);
  const maxD = Math.max(S.settings.goal, ...days.map(d => S.days[d] || 0));
  const dn = uiEN() ? ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'] : ['zo', 'ma', 'di', 'wo', 'do', 'vr', 'za'];
  const wotdPool = lw.length ? lw : (u ? u.words.map(w => ({ w, u })) : []);
  const wotd = wotdPool.length ? wotdPool[(t * 7919) % wotdPool.length] : null;
  const story = STORIES.find(s => s.after <= unitsDone() && !S.stories[s.id]);
  const zero = !l0Done() && !unitParts(COURSE[0]);
  main.innerHTML = `<div class="page">
    <div class="kicker">${new Date().toLocaleDateString(L('nl-NL', 'en-GB'), { weekday: 'long', day: 'numeric', month: 'long' })}</div>
    <div class="row"><div class="h1">${greet}!</div>${playBtn(greet + '!')}</div>
    <div class="sub">${L(`${unitsDone()} van ${COURSE.length} lessen af · ${Object.keys(S.cards).length} woorden en zinnen in je geheugen`, `${unitsDone()} of ${COURSE.length} lessons done · ${Object.keys(S.cards).length} words and sentences in your memory`)}</div>
    <div class="hero">
      ${zero ? `<div class="card next">
        <div class="kicker">${L('Begin hier', 'Start here')} · ${L('nog nooit Nederlands geleerd?', 'never studied Dutch?')}</div>
        <div class="row" style="align-items:flex-end;gap:16px"><span class="num">0</span><div><h2 style="font-size:28px">${esc(L0.title)}</h2><div style="opacity:.8">${esc(L0.en)} · A0</div></div></div>
        <div style="opacity:.9">${esc(L0.intro)}</div>
        <button class="btn" id="goUnit">${Object.keys(S.l0 || {}).length ? L('Ga verder', 'Continue') : L('Begin', 'Start')} →</button>
      </div>` : `<div class="card next">
        <div class="kicker">${L('Volgende les', 'Next lesson')} · Blok ${u.blok} ${BLOKKEN[u.blok].name}</div>
        <div class="row" style="align-items:flex-end;gap:16px"><span class="num">${u.n}</span><div><h2 style="font-size:28px">${esc(u.title)}</h2><div style="opacity:.8">${esc(u.en)} · ${u.level}</div></div></div>
        <div style="opacity:.9">${esc(u.intro || '')}</div>
        <button class="btn" id="goUnit">${unitParts(u) ? L('Ga verder', 'Continue') : L('Begin', 'Start')} →</button>
      </div>`}
      <div class="card">
        <h3>${L('Herhalen', 'Review')}</h3>
        <div class="sub">${due ? L(`${due} kaart${due === 1 ? '' : 'en'} klaar om te herhalen.`, `${due} card${due === 1 ? '' : 's'} ready to review.`) : L('Niets te herhalen. Je geheugen is bij.', 'Nothing due. Your memory is up to date.')}</div>
        <button class="btn ${due ? 'orange' : ''} mt2" id="goRev">${due ? L('Herhaal nu', 'Review now') : L('Extra oefenen', 'Extra practice')}</button>
        <div class="week">${days.map(d => `<div><i class="${d === t ? 'today' : ''}" style="height:${Math.round((S.days[d] || 0) / maxD * 100)}%"></i><small>${dn[new Date(d * 86400000).getUTCDay()]}</small></div>`).join('')}</div>
      </div>
    </div>
    <div class="grid2 mt">
      ${wotd ? `<div class="card wotd"><div class="kicker">${L('Woord van de dag', 'Word of the day')}</div><div class="row"><span class="big">${esc(wotd.w.nl)}</span>${playBtn(wotd.w.nl)}${slowBtn(wotd.w.nl)}</div><div class="muted">${esc(wotd.w.en)} · ${L('les', 'lesson')} ${wotd.u.n}</div></div>` : ''}
      ${story ? `<div class="card"><div class="kicker">${L('Nieuw verhaal', 'New story')} · ${story.level}</div><h3>${esc(story.title)}</h3><div class="muted">${esc(story.en)}</div><button class="btn mt2" id="goStory">${L('Lees', 'Read')}</button></div>`
      : `<div class="card"><div class="kicker">${L('Klanklab', 'Sound lab')}</div><h3>${L('Train je oor', 'Train your ear')}</h3><div class="muted">${L('De Nederlandse g, ui, eu en ij — luister en zeg ze na.', 'The Dutch g, ui, eu and ij — listen and repeat.')}</div><button class="btn mt2" onclick="go('lab')">${L('Open het lab', 'Open the lab')}</button></div>`}
    </div>
    ${voiceNotice()}
    ${!NATIVE && !('speechSynthesis' in window) ? `<div class="card mt">${L('Deze browser kan geen spraak afspelen. Open Tongval.app voor stem en microfoon.', 'This browser cannot play speech. Open Tongval.app for voice and microphone.')}</div>` : ''}
  </div>`;
  bindVoiceNotice();
  $('#goUnit').onclick = () => zero ? go('lesson0') : go('unit', u.id);
  $('#goRev').onclick = () => go('review');
  if (story) $('#goStory').onclick = () => go('story', story.id);
};

const MONDRIAN = [[3, 2, 1, 2, 3, 1], [2, 3, 3, 1, 2, 1], [1, 2, 4, 2, 1, 2], [3, 1, 2, 3, 1, 2], [2, 2, 1, 3, 2, 2], [4, 1, 2, 1, 2, 2], [2, 3, 1, 2, 2, 2]];
const PALETTE = ['red', 'white', 'yellow', 'blue', 'white', 'black', 'yellow', 'white', 'red', 'blue', 'white', 'yellow'];
VIEWS.course = () => {
  const cur = currentUnit();
  let html = `<div class="page"><div class="kicker">${L('Cursus', 'Course')}</div><div class="h1">${L('Je compositie', 'Your composition')}</div>
    <div class="sub">${L(`Elke les die je afmaakt krijgt kleur. Na ${COURSE.length} lessen is het schilderij af — en spreek je Nederlands op B1-niveau, ook in de kroeg.`, `Every lesson you finish gets a colour. After ${COURSE.length} lessons the painting is complete — and you speak Dutch at B1 level, at the bar too.`)}</div>`;
  html += `<div class="blok-label"><b>${L('Les', 'Lesson')} 0 · ${esc(L0.title)}</b><span>A0 · ${L0.parts.filter(p => (S.l0 || {})[p.id]).length}/${L0.parts.length}</span></div>
    <div class="mondriaan" style="grid-auto-rows:84px"><button class="cell ${l0Done() ? 'c-yellow' : 'cur'}" style="grid-column:span 12;flex-direction:row;align-items:center;gap:18px" id="zeroCell"><span class="n">0</span><span><span class="t" style="display:block">${esc(L0.title)}</span><span class="e">${esc(L0.en)} — ${L('begin hier als je nul Nederlands kent', 'start here if you know zero Dutch')}</span></span><span class="bars" style="position:static;margin-left:auto">${L0.parts.map(p => `<i class="${(S.l0 || {})[p.id] ? 'f' : ''}"></i>`).join('')}</span></button></div>`;
  for (let b = 1; b < BLOKKEN.length; b++) {
    const us = COURSE.filter(u => u.blok === b); if (!us.length) continue;
    html += `<div class="blok-label"><b>Blok ${b} · ${BLOKKEN[b].name}</b><span>${BLOKKEN[b].level} · ${us.filter(unitDone).length}/${us.length}</span></div><div class="mondriaan">`;
    us.forEach((u, i) => {
      const span = MONDRIAN[b - 1][i % 6], done = unitDone(u), lock = !unlocked(u), parts = unitParts(u);
      const col = done ? 'c-' + PALETTE[(u.n * 7) % PALETTE.length] : '';
      html += `<button class="cell ${col} ${span === 1 ? 'narrow' : ''} ${lock ? 'locked hatch' : ''} ${u === cur && !done ? 'cur' : ''}" style="grid-column:span ${span}" data-u="${u.id}">
        <span class="n">${u.n}</span><span class="bars">${[0, 1, 2, 3].map(k => `<i class="${k < parts ? 'f' : ''}"></i>`).join('')}</span>
        <span class="t">${esc(u.title)}</span><span class="e">${esc(u.en)}</span></button>`;
    });
    html += '</div>';
  }
  main.innerHTML = html + '</div>';
  $('#zeroCell').onclick = e => { e.stopPropagation(); go('lesson0'); };
  $$('.cell[data-u]').forEach(c => c.onclick = () => { const u = COURSE.find(x => x.id === c.dataset.u); if (unlocked(u)) go('unit', u.id); else toast(L('Maak eerst de vorige les af (of zet alles open in Instellingen).', 'Finish the previous lesson first (or unlock everything in Settings).')); });
};

VIEWS.unit = id => {
  const u = COURSE.find(x => x.id === id) || currentUnit(), p = S.units[u.id] || {};
  const step = (k, n, title, sub) => `<button class="step ${p[k] ? 'done' : ''}" data-k="${k}"><span class="k">${n}</span><b>${title}</b><span class="muted">${sub}</span><span class="chk">${p[k] ? L('✓ klaar', '✓ done') : L('open', 'to do')}</span></button>`;
  main.innerHTML = `<div class="page">
    <div class="kicker"><a href="#" id="back">← ${L('cursus', 'course')}</a> · Blok ${u.blok} ${BLOKKEN[u.blok].name} · ${u.level}</div>
    <div class="unit-head"><div class="n">${u.n}</div><div><div class="row"><div class="h1">${esc(u.title)}</div>${playBtn(u.title)}</div><div class="sub">${esc(u.en)} — ${esc(u.intro || '')}</div></div></div>
    <div class="steps">
      ${step('words', 'A', L('Woorden', 'Words'), L(`${u.words.length} nieuwe woorden`, `${u.words.length} new words`))}
      ${step('grammar', 'B', L('Grammatica', 'Grammar'), esc(u.grammar?.title || ''))}
      ${step('zinnen', 'C', L('Zinnen', 'Sentences'), L(`${u.sentences.length} zinnen bouwen, horen, zeggen`, `build, hear and say ${u.sentences.length} sentences`))}
      ${step('gesprek', 'D', L('Gesprek', 'Conversation'), L('luisteren en meespelen', 'listen, then play along'))}
    </div>
    ${u.n === 1 && !l0Done() ? `<div class="card mt"><b>${L('Nieuw met Nederlands?', 'New to Dutch?')}</b> ${L('Doe eerst Les 0: hoe je Nederlandse spelling uitspreekt.', 'Do Lesson 0 first: how Dutch spelling is pronounced. It makes everything here easier.')} <button class="btn small" onclick="go('lesson0')">${L('Naar les 0', 'Go to lesson 0')} →</button></div>` : ''}
    ${u.culture ? `<div class="card mt"><div class="kicker">${L('Wist je dat?', 'Did you know?')}</div>${md(u.culture)}</div>` : ''}
    <div class="mt"><div class="kicker">${L('Woorden in deze les', 'Words in this lesson')}</div><div class="wordlist">${u.words.map(w => `<div class="wl">${playBtn(w.nl)}<span class="nl">${esc(w.nl)}</span><span class="en">${esc(w.en)}</span>${heardBadge(w)}${S.cards[ck('w', w)] ? `<span class="str"><i style="width:${strength(ck('w', w)) * 100}%"></i></span>` : ''}</div>`).join('')}</div></div>
  </div>`;
  $('#back').onclick = e => { e.preventDefault(); go('course'); };
  $$('.step').forEach(b => b.onclick = () => {
    const k = b.dataset.k;
    if (k === 'words') lessonWords(u); else if (k === 'grammar') VIEWS.grammar(u); else if (k === 'zinnen') lessonZinnen(u); else VIEWS.gesprek(u);
  });
};

// what a grammar-table cell says: the Dutch only — {English notes} are shown but never spoken (same rule in tools/extract-strings.js)
const cellSay = c => { const t = String(c).replace(/\{[^}]*\}/g, ' ').replace(/[()]/g, '').replace(/\s*\/\s*/g, ', ').replace(/\s+/g, ' ').trim(); return /[\p{L}\p{N}]/u.test(t) ? t : ''; };
VIEWS.grammar = u => {
  const g = u.grammar || { title: '', body: [] };
  main.innerHTML = `<div class="page gram">
    <div class="kicker"><a href="#" id="back">← ${L('les', 'lesson')} ${u.n}</a> · ${L('Grammatica', 'Grammar')}</div><div class="h1">${esc(g.title)}</div>
    <div class="card mt">${(g.body || []).map(p => `<p>${md(p)}</p>`).join('')}
    ${g.table ? `<table class="gtable">${g.table.map(r => `<tr>${r.map(c => { const t = cellSay(c); return `<td${t ? ` class="say" data-say="${esc(t)}"` : ''}>${md(c).replace(/\{([^}]*)\}/g, '<span class="gen">$1</span>')}</td>`; }).join('')}</tr>`).join('')}</table><div class="muted mt2" style="font-size:13px">${L('Klik op een Nederlandse cel om hem te horen.', 'Click a Dutch cell to hear it.')}</div>` : ''}
    </div>
    <div class="mt"><div class="kicker">${L('Voorbeelden', 'Examples')}</div>${u.sentences.slice(0, 5).map(s => `<div class="wl">${playBtn(s.nl)}<span class="nl">${esc(s.nl)}</span><span class="en">${esc(s.en)}</span></div>`).join('')}</div>
    <div class="row mt"><button class="btn primary" id="gotit">${L('Begrepen ✓', 'Got it ✓')}</button></div></div>`;
  $('#back').onclick = e => { e.preventDefault(); go('unit', u.id); };
  $('#gotit').onclick = () => { if (!up(u.id).grammar) { up(u.id).grammar = true; addXP(10); } save(); checkUnitDone(u); go('unit', u.id); };
};

function checkUnitDone(u) {
  const p = up(u.id);
  if (!p.done && unitDone(u)) { p.done = today(); addXP(30); sfx('goal'); toast(L(`Les ${u.n} af! Een nieuw vlak in je schilderij.`, `Lesson ${u.n} done! A new block in your painting.`)); save();
    if (u.blok === 1 && blok1Done() && S.settings.ui === 'auto') setTimeout(() => { alert('Blok 1 af! Vanaf nu spreekt de app Nederlands tegen je.\n\nBlock 1 complete! From now on the app’s buttons and menus are in Dutch. You can switch back in Instellingen (Settings).'); header(); }, 600); }
}

VIEWS.gesprek = u => {
  main.innerHTML = `<div class="page">
    <div class="kicker"><a href="#" id="back">← ${L('les', 'lesson')} ${u.n}</a> · ${L('Gesprek', 'Conversation')}</div><div class="h1">Gesprek</div>
    <div class="sub">${L('Luister eerst naar het hele gesprek. Speel daarna zelf mee als B.', 'First listen to the whole conversation. Then play along as B.')}</div>
    <div class="row mt"><button class="btn primary" id="playAll">▶ ${L('Speel af', 'Play')}</button><button class="btn" id="slowAll">½× ${L('langzaam', 'slow')}</button><button class="btn" id="tgl">${L('Vertaling aan/uit', 'Translation on/off')}</button><span class="spacer"></span><button class="btn orange" id="role">${L('Speel mee', 'Play along')} →</button></div>
    <div class="dlg" id="dlg">${u.dialog.map((l, i) => `<div class="line ${l.s}" data-i="${i}"><span class="who ${l.s}">${l.s}</span><div class="bubble"><div class="nl">${spansHtml(l.nl)}</div><div class="en">${esc(l.en)}</div></div>${playBtn(l.nl, { voice: l.s })}</div>`).join('')}</div></div>`;
  $('#back').onclick = e => { e.preventDefault(); go('unit', u.id); };
  $('#tgl').onclick = () => $('#dlg').classList.toggle('hide-en');
  let token = 0;
  const playAll = async slow => {
    const my = ++token;
    for (let i = 0; i < u.dialog.length; i++) {
      if (my !== token || route.v !== 'gesprek') return;
      const l = u.dialog[i], el = $(`.line[data-i="${i}"]`);
      $$('.line').forEach(x => x.classList.remove('now')); el.classList.add('now'); el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      await say(l.nl, { voice: l.s, slow, onWord: ch => { $$('.w', el).forEach(w => w.classList.remove('hl')); const w = $(`.w[data-wi="${wordIndexAt(l.nl, ch)}"]`, el); w && w.classList.add('hl'); } });
      $$('.w', el).forEach(w => w.classList.remove('hl'));
      await new Promise(r => setTimeout(r, 250));
    }
    $$('.line').forEach(x => x.classList.remove('now'));
  };
  route = { v: 'gesprek', arg: u };
  $('#playAll').onclick = () => playAll(false);
  $('#slowAll').onclick = () => playAll(true);
  $('#role').onclick = () => { token++; roleplay(u); };
};

/* ---------------- session runner ---------------- */
function runSession(title, steps, opts = {}) {
  Speech.stop();
  const total = steps.length; let queue = [...steps], done = 0, correct = 0, xp = 0, mode = 'check', cur = null;
  const first = new Map();
  main.innerHTML = `<div class="session"><div class="s-top"><button class="x" title="Stop">✕</button><div class="s-bar"><i></i></div><span class="s-count"></span></div>
    <div class="s-body"><div class="s-inner"></div></div><div class="s-foot"><div class="fb"></div><button class="btn primary" id="go">${L('Controleer', 'Check')}</button></div></div>`;
  const body = $('.s-inner'), foot = $('.s-foot'), fb = $('.fb'), btn = $('#go');
  $('.s-bar').style.setProperty('--n', total);   // looks only: the bar is cut into one cell per step
  $('.x').onclick = () => { if (!done || confirm(L('Stoppen? Je voortgang in deze ronde gaat verloren.', 'Stop? Your progress in this round will be lost.'))) { cleanup(); opts.onQuit ? opts.onQuit() : go('home'); } };
  const key = e => {
    if (e.key === ' ' && document.activeElement && document.activeElement.tagName === 'BUTTON') { document.activeElement.blur(); }
    if (e.key === 'Enter' && !btn.disabled) { e.preventDefault(); btn.click(); }
    else if (cur && cur.onKey && !(document.activeElement && document.activeElement.tagName === 'INPUT')) cur.onKey(e);
  };
  document.addEventListener('keydown', key);
  const cleanup = () => { document.removeEventListener('keydown', key); Speech.stop(); Speech.stopListen(); if (endSession === cleanup) endSession = null; };
  if (endSession) endSession();
  endSession = cleanup;
  function progress() { $('.s-bar i').style.width = (done / total * 100) + '%'; $('.s-count').textContent = `${done}/${total}`; }
  function next() {
    progress();
    if (!queue.length) return finish();
    cur = queue.shift();
    start();
  }
  function start() {   // draw the current step (also used to redraw it, e.g. when speaking turns into typing)
    Speech.stopListen();
    foot.className = 's-foot'; fb.innerHTML = ''; btn.textContent = L('Controleer', 'Check'); btn.disabled = true; mode = 'check';
    body.innerHTML = ''; $('.s-body').scrollTop = 0;
    const ctx = {
      body, get step() { return cur; },
      ready(b) { if (mode === 'check') btn.disabled = !b; },
      info(label = L('Verder', 'Continue')) { st._info = true; mode = 'next'; btn.textContent = label; btn.disabled = false; btn.focus(); },
      resolve: r => show(r),
      skip(msg) { done++; fb.innerHTML = msg || ''; next(); },
      redo() { start(); },
      dropKind(kind) { const before = queue.length; queue = queue.filter(s => s.ex !== kind); done += before - queue.length; },
    };
    const st = cur; st.onKey = null; st._info = false; window.__cur = st;
    const chk = EX[st.ex](st, ctx);
    if (st !== cur) return; // the exercise skipped itself
    st.check = chk;
    if (chk === undefined && mode === 'check') { btn.style.visibility = 'hidden'; } else btn.style.visibility = '';
  }
  function show(r) {
    btn.style.visibility = '';
    if (r.ok === null) { done++; mode = 'next'; btn.textContent = L('Verder', 'Continue'); btn.disabled = false; return; } // informational
    const isFirst = !first.has(cur);
    if (isFirst) { first.set(cur, r.ok); if (cur.key && opts.grade) grade(cur.key, r.ok); }
    if (r.ok) { done++; if (isFirst) { correct++; xp += 10; } else xp += 3; sfx('ok'); }
    else { sfx('bad'); if (!r.noRetry) queue.splice(Math.min(queue.length, 3 + (Math.random() * 3 | 0)), 0, cur); else done++; }
    foot.className = 's-foot ' + (r.ok ? 'ok' : 'bad');
    fb.innerHTML = `<b class="${r.ok ? 'okt' : 'badt'}">${r.ok ? pick(['Goed zo!', 'Prima!', 'Lekker bezig!', 'Precies!', 'Top!', 'Mooi!']) + L('', ' <small class="muted">(well done)</small>') : pick(['Bijna…', 'Helaas.', 'Nog niet helemaal.']) + L('', ' <small class="muted">(not quite)</small>')}</b> ${r.html || ''}`;
    if (r.say && S.settings.autoplay) say(r.say);
    mode = 'next'; btn.textContent = L('Verder', 'Continue'); btn.disabled = false; btn.focus();
  }
  btn.onclick = () => {
    if (mode === 'check') { const r = cur.check && cur.check(); if (r) show(r); }
    else { Speech.stop(); if (cur && cur._info) done++; next(); }
  };
  function finish() {
    cleanup();
    const graded = [...first.values()].length;
    const acc = graded ? Math.round(correct / graded * 100) : 100;
    const bonus = opts.bonus || 0;
    addXP(xp + bonus);
    opts.onDone && opts.onDone({ acc });
    $('.s-top').style.visibility = 'hidden';
    body.innerHTML = `<div class="finish"><div class="kicker">${esc(title)}</div><div class="big">${acc >= 90 ? 'Fantastisch!' : acc >= 70 ? 'Goed gedaan!' : 'Klaar!'}</div>
      <div class="tiles3"><div><b>${xp + bonus}</b>XP</div><div><b>${acc}%</b>${L('in één keer goed', 'right first time')}</div><div><b>${streakNow()}</b>${L('dagen op rij', 'day streak')}</div></div></div>`;
    foot.className = 's-foot'; fb.innerHTML = ''; btn.textContent = L('Verder', 'Continue'); btn.disabled = false; btn.style.visibility = ''; mode = 'end';
    btn.onclick = () => opts.after ? opts.after() : go('home');
    btn.focus();
    sfx('goal');
  }
  next();
}

/* option-button helper */
function bindOpts(ctx, sel, onPick) {
  const btns = $$(sel, ctx.body);
  btns.forEach((b, i) => b.onclick = () => { btns.forEach(x => x.classList.remove('sel')); b.classList.add('sel'); onPick(i, b); ctx.ready(true); });
  ctx.step.onKey = e => { const n = +e.key; if (n >= 1 && n <= btns.length) btns[n - 1].click(); };
}
const replayKey = (ctx, text) => { const prev = ctx.step.onKey; ctx.step.onKey = e => { if (e.key === ' ' && e.target.tagName !== 'INPUT') { e.preventDefault(); say(text); } else prev && prev(e); }; };
function distract(c, pool, field, n = 3) {
  const vals = uniq(pool.filter(x => x[field] !== c[field] && norm(x[field]) !== norm(c[field])).map(x => x[field]));
  let out = sample(vals, n);
  if (out.length < n) { const extra = uniq(Object.values(INDEX).filter(x => x.type === (c.nl.includes(' ') && /[.?!]$/.test(c.nl) ? 's' : 'w')).map(x => x.item[field])).filter(v => v !== c[field] && !out.includes(v)); out = out.concat(sample(extra, n - out.length)); }
  return out;
}

/* ---------------- exercises ---------------- */
const EX = {
  intro(st, ctx) {
    const w = st.c;
    ctx.body.innerHTML = `<div class="kicker">${L('Nieuw woord', 'New word')}</div><div class="row"><span class="big">${esc(w.nl)}</span>${playBtn(w.nl)}${slowBtn(w.nl)}</div>
      <div class="prompt muted" style="font-weight:400">${esc(w.en)}</div>${w.note ? `<div class="note">${md(w.note)}</div>` : ''}
      ${st.ex2 ? `<div class="card" style="margin-top:8px"><div class="row">${playBtn(st.ex2.nl)}<div><div class="nl">${esc(st.ex2.nl)}</div><div class="muted">${esc(st.ex2.en)}</div></div></div></div>` : ''}`;
    say(w.nl); replayKey(ctx, w.nl);
    ctx.info();
    return () => ({ ok: null });
  },
  listenPick(st, ctx) {
    const c = st.c, opts = shuffle([c.en, ...distract(c, st.pool, 'en')]);
    ctx.body.innerHTML = `<div class="kicker">${L('Wat hoor je?', 'What do you hear?')}</div><div class="row hear"><button class="bigplay" data-say="${esc(c.nl)}">${ICON.play}</button>${slowBtn(c.nl)}</div>
      <div class="opts">${opts.map((o, i) => `<button class="opt"><kbd>${i + 1}</kbd>${esc(o)}</button>`).join('')}</div>`;
    say(c.nl); let sel = -1; bindOpts(ctx, '.opt', i => sel = i); replayKey(ctx, c.nl);
    return () => { $$('.opt', ctx.body).forEach((b, i) => b.classList.add(opts[i] === c.en ? 'good' : i === sel ? 'wrong' : 'x')); return { ok: opts[sel] === c.en, html: `<span class="nl">${esc(c.nl)}</span> = ${esc(c.en)}` }; };
  },
  readPick(st, ctx) {
    const c = st.c, opts = shuffle([c.nl, ...distract(c, st.pool, 'nl')]);
    ctx.body.innerHTML = `<div class="kicker">${L('Hoe zeg je…', 'How do you say…')}</div><div class="prompt">${esc(c.en)}</div>
      <div class="opts">${opts.map((o, i) => `<button class="opt"><kbd>${i + 1}</kbd>${esc(o)}</button>`).join('')}</div>`;
    let sel = -1; bindOpts(ctx, '.opt', i => { sel = i; say(opts[i]); });
    return () => { $$('.opt', ctx.body).forEach((b, i) => b.classList.add(opts[i] === c.nl ? 'good' : i === sel ? 'wrong' : 'x')); return { ok: opts[sel] === c.nl, html: `<span class="nl">${esc(c.nl)}</span>`, say: opts[sel] === c.nl ? null : c.nl }; };
  },
  match(st, ctx) {
    const items = st.items, LL = shuffle(items), R = shuffle(items);
    ctx.body.innerHTML = `<div class="kicker">${L('Maak paren', 'Match the pairs')}</div><div class="match"><div class="col">${LL.map((w, i) => `<button class="opt" data-l="${i}">${esc(w.nl)}</button>`).join('')}</div>
      <div class="col">${R.map((w, i) => `<button class="opt" data-r="${i}">${esc(w.en)}</button>`).join('')}</div></div>`;
    let l = null, r = null, left = items.length, miss = 0;
    const tryPair = () => {
      if (l == null || r == null) return;
      const bl = $(`[data-l="${l}"]`, ctx.body), br = $(`[data-r="${r}"]`, ctx.body);
      if (LL[l] === R[r]) { sfx('tick'); bl.classList.add('good'); br.classList.add('good'); setTimeout(() => { bl.classList.add('gone'); br.classList.add('gone'); }, 250); left--; }
      else { miss++; sfx('bad'); bl.classList.add('wrong'); br.classList.add('wrong'); setTimeout(() => { bl.classList.remove('wrong', 'sel'); br.classList.remove('wrong', 'sel'); }, 400); }
      bl.classList.remove('sel'); br.classList.remove('sel'); l = r = null;
      if (!left) setTimeout(() => ctx.resolve({ ok: true, html: miss ? L(`${miss} fout${miss > 1 ? 'en' : ''} onderweg.`, `${miss} mistake${miss > 1 ? 's' : ''} along the way.`) : L('Alles in één keer.', 'All right first time.') }), 300);
    };
    $$('[data-l]', ctx.body).forEach(b => b.onclick = () => { $$('[data-l]', ctx.body).forEach(x => x.classList.remove('sel')); b.classList.add('sel'); l = +b.dataset.l; say(LL[l].nl); tryPair(); });
    $$('[data-r]', ctx.body).forEach(b => b.onclick = () => { $$('[data-r]', ctx.body).forEach(x => x.classList.remove('sel')); b.classList.add('sel'); r = +b.dataset.r; tryPair(); });
  },
  typeNl(st, ctx) {
    const c = st.c;
    ctx.body.innerHTML = `<div class="kicker">${L('Schrijf in het Nederlands', 'Write it in Dutch')}</div><div class="prompt">${esc(c.en)}</div>
      <input class="tin" autocomplete="off" autocorrect="off" spellcheck="false" placeholder="${/^(de|het) /.test(c.nl) ? 'de / het …' : '…'}">${accentBar()}`;
    const inp = $('.tin', ctx.body); inp.focus(); bindAccents(ctx.body, inp);
    inp.oninput = () => ctx.ready(inp.value.trim().length > 0);
    return () => {
      const a = norm(inp.value), t = norm(c.nl), art = /^(de|het) /;
      inp.disabled = true;
      if (a === t) return { ok: true, html: `<span class="nl">${esc(c.nl)}</span>`, say: c.nl };
      if (art.test(t) && a === t.replace(art, '')) return { ok: true, html: `${L('Let op het lidwoord', 'Mind the article (de/het)')}: <span class="nl">${esc(c.nl)}</span>`, say: c.nl };
      if (art.test(t) && art.test(a) && a.replace(art, '') === t.replace(art, '')) return { ok: false, html: `${L('Ander lidwoord', 'Wrong article')}: <span class="nl">${esc(c.nl)}</span>`, say: c.nl };
      if (t.length > 5 && lev(a, t) <= 1) return { ok: true, html: `${L('Kleine typfout', 'Small typo')} — <span class="nl">${esc(c.nl)}</span>`, say: c.nl };
      return { ok: false, html: `${L('Juist', 'Correct answer')}: <span class="nl">${esc(c.nl)}</span>`, say: c.nl };
    };
  },
  dictate(st, ctx) {
    const c = st.c;
    ctx.body.innerHTML = `<div class="kicker">${L('Schrijf wat je hoort', 'Write what you hear')}</div><div class="row hear"><button class="bigplay" data-say="${esc(c.nl)}">${ICON.play}</button>${slowBtn(c.nl)}</div>
      <input class="tin" autocomplete="off" autocorrect="off" spellcheck="false" placeholder="${L('typ in het Nederlands…', 'type in Dutch…')}">${accentBar()}<div class="diff"></div>`;
    say(c.nl); const inp = $('.tin', ctx.body); inp.focus(); bindAccents(ctx.body, inp);
    inp.oninput = () => ctx.ready(inp.value.trim().length > 0);
    inp.onkeydown = e => { if (e.key === ' ' && e.ctrlKey) { e.preventDefault(); say(c.nl); } };
    return () => {
      inp.disabled = true;
      const targets = [c.nl, ...(c.alt || [])];
      const tt = toks(c.nl), m = lcsMatch(tt, toks(inp.value));
      const ok = targets.some(t => toks(t).join(' ') === toks(inp.value).join(' ')) || (tt.length > 3 && m.filter(Boolean).length === tt.length && toks(inp.value).length === tt.length);
      const disp = wordSpans(c.nl);
      $('.diff', ctx.body).innerHTML = disp.map((s, i) => `<span class="w ${m[i] ? 'hit' : 'miss'}">${esc(s.w)}</span>`).join(' ');
      return { ok, html: ok ? `<span class="nl">${esc(c.nl)}</span> — ${esc(c.en)}` : `<span class="nl">${esc(c.nl)}</span> — ${esc(c.en)}` };
    };
  },
  tiles(st, ctx) {
    const c = st.c;
    const clean = t => t.replace(/[.,!?;:]+$/g, '').replace(/^[“"(]+|[”")]+$/g, '');
    const tokOf = s => s.split(/\s+/).map(clean).filter(Boolean).map((t, i) => i === 0 && !PROPER.has(t) && t !== 'Ik' ? t.charAt(0).toLowerCase() + t.slice(1) : (i === 0 && t === 'Ik' ? 'ik' : t));
    const target = tokOf(c.nl);
    const alts = [c.nl, ...(c.alt || [])].map(s => tokOf(s).join(' ').toLowerCase());
    const others = uniq(st.pool.filter(s => s.nl !== c.nl).flatMap(s => tokOf(s.nl))).filter(t => !target.map(x => x.toLowerCase()).includes(t.toLowerCase()));
    const bank = shuffle([...target, ...sample(others, Math.min(3, Math.max(1, Math.round(target.length / 3))))]);
    const slots = Math.max(8, Math.ceil(target.length / 4) * 4);
    let placed = [];
    ctx.body.innerHTML = `<div class="kicker">${L('Bouw de zin — elke stap een woord', 'Build the sentence — one word per step')}</div><div class="prompt">${esc(c.en)}</div>
      <div class="seq" style="grid-template-columns:repeat(${Math.min(slots, 8)},1fr)">${[...Array(slots)].map((_, i) => `<div class="slot ${i % 4 === 0 ? 'beat' : ''}" data-s="${i}"></div>`).join('')}</div>
      <div class="bank">${bank.map((t, i) => `<button class="tile" data-b="${i}">${esc(t)}</button>`).join('')}</div>`;
    const render = () => {
      $$('.slot', ctx.body).forEach((s, i) => { s.innerHTML = placed[i] != null ? `<button class="tile" data-p="${i}">${esc(bank[placed[i]])}</button>` : ''; });
      $$('.bank .tile', ctx.body).forEach(b => b.classList.toggle('used', placed.includes(+b.dataset.b)));
      $$('[data-p]', ctx.body).forEach(b => b.onclick = () => { placed.splice(+b.dataset.p, 1); render(); });
      ctx.ready(placed.length > 0);
    };
    $$('.bank .tile', ctx.body).forEach(b => b.onclick = () => { if (placed.includes(+b.dataset.b) || placed.length >= slots) return; placed.push(+b.dataset.b); say(bank[+b.dataset.b]); render(); });
    ctx.step.onKey = e => { if (e.key === 'Backspace') { placed.pop(); render(); } };
    render();
    return () => {
      const ans = placed.map(i => bank[i]).join(' ').toLowerCase();
      const ok = alts.includes(ans);
      $$('[data-p]', ctx.body).forEach(b => b.disabled = true); $$('.bank .tile', ctx.body).forEach(b => b.disabled = true);
      if (ok) { // play the pattern: light each step as the word is spoken
        const words = ans === alts[0] ? c.nl : (c.alt || [])[alts.indexOf(ans) - 1] || c.nl;
        setTimeout(() => say(words, { onWord: ch => { const wi = wordIndexAt(words, ch); $$('.slot', ctx.body).forEach((s, i) => s.classList.toggle('lit', i === wi)); } }).then(() => $$('.slot', ctx.body).forEach(s => s.classList.remove('lit'))), 120);
      }
      return { ok, html: `<span class="nl">${esc(c.nl)}</span>`, say: ok ? null : c.nl };
    };
  },
  speakIt(st, ctx) {
    const c = st.c;
    if (!Speech.canListen()) { ctx.skip(); return; }
    let tries = 0;
    ctx.body.innerHTML = `<div class="kicker">${L('Zeg het hardop', 'Say it out loud')}</div><div class="sent">${spansHtml(c.nl)}</div><div class="muted">${esc(c.en)}</div>
      <div class="row">${playBtn(c.nl)}${slowBtn(c.nl)}<span class="muted" style="font-size:13px">${L('luister eerst, zeg het dan na', 'listen first, then repeat it')}</span></div>
      <div class="row say"><button class="mic">${ICON.mic}</button><div class="heard">${L('druk op de microfoon (of spatie)', 'press the microphone (or space)')}</div></div>
      <div class="skips"><button class="skiplink">${L('Ik kan nu niet praten — sla spreken een uur over', 'I can’t talk right now — skip speaking for an hour')}</button></div>`;
    const mic = $('.mic', ctx.body), heard = $('.heard', ctx.body);
    say(c.nl);
    const go_ = async () => {
      if (mic.classList.contains('live')) { Speech.stopListen(); return; }
      mic.classList.add('live'); heard.textContent = L('ik luister…', 'listening…');
      const text = await Speech.listen({ onPartial: t => heard.textContent = t || '…', onError: msg => heard.textContent = msg + ' ' + L('Je kunt spreken overslaan (hieronder).', 'You can skip speaking (below).') });
      mic.classList.remove('live');
      if (text == null || !mic.isConnected) return;   // error, or this step is already gone (skipped while listening)
      if (!text.trim()) { heard.textContent = L('Ik hoorde niets. Probeer het nog eens.', 'I didn’t hear anything. Try again.'); return; }
      tries++;
      const tt = toks(c.nl);
      const best = [c.nl, ...(c.alt || [])].map(t => { const m = lcsMatch(toks(t), toks(text)); return { t, m, sc: m.filter(Boolean).length / m.length }; }).sort((a, b) => b.sc - a.sc)[0];
      const m = best.t === c.nl ? best.m : lcsMatch(tt, toks(text));
      $$('.sent .w', ctx.body).forEach((w, i) => { w.classList.toggle('hit', !!m[i]); w.classList.toggle('miss', !m[i]); });
      heard.textContent = '“' + text + '”';
      const pct = Math.round(best.sc * 100);
      if (best.sc >= 0.7) ctx.resolve({ ok: true, html: L(`${pct}% verstaan — je zei “${esc(text)}”`, `${pct}% understood — you said “${esc(text)}”`) });
      else if (tries >= 3) ctx.resolve({ ok: false, noRetry: true, html: L(`${pct}% verstaan. Luister nog eens goed naar de rode woorden.`, `${pct}% understood. Listen closely to the red words again.`), say: c.nl });
      else heard.textContent = L(`${pct}% verstaan: “${text}” — probeer het nog eens (de rode woorden).`, `${pct}% understood: “${text}” — try again (watch the red words).`);
    };
    mic.onclick = go_;
    ctx.step.onKey = e => { if (e.key === ' ') { e.preventDefault(); go_(); } };
    $('.skiplink', ctx.body).onclick = () => { S.micOffUntil = Date.now() + 3600e3; save(); ctx.dropKind('speakIt'); ctx.skip(); };
  },
};
function accentBar() { return `<div class="accents">${['é', 'ë', 'è', 'ï', 'ö', 'ü', 'ij'].map(a => `<button tabindex="-1" data-acc="${a}">${a}</button>`).join('')}</div>`; }
function bindAccents(root, inp) { $$('[data-acc]', root).forEach(b => b.onclick = () => { const p = inp.selectionStart; inp.value = inp.value.slice(0, p) + b.dataset.acc + inp.value.slice(inp.selectionEnd); inp.focus(); inp.selectionStart = inp.selectionEnd = p + b.dataset.acc.length; inp.oninput(); }); }

/* ---------------- lessons ---------------- */
function lessonWords(u) {
  const ws = u.words, steps = [];
  const exampleFor = w => { const core = norm(w.nl.replace(/^(de|het) /, '')).split(' ')[0]; return u.sentences.find(s => toks(s.nl).includes(core)); };
  for (let i = 0; i < ws.length; i += 5) {
    const chunk = ws.slice(i, i + 5);
    chunk.forEach(w => steps.push({ ex: 'intro', c: w, ex2: exampleFor(w) }));
    if (chunk.length >= 3) steps.push({ ex: 'match', items: chunk });
    shuffle(chunk).forEach((w, j) => steps.push({ ex: i === 0 ? pick(['listenPick', 'readPick']) : pick(['listenPick', 'readPick', 'typeNl']), c: w, pool: ws }));
  }
  // finale: type a few from memory, hear a few
  sample(ws, 4).forEach(w => steps.push({ ex: 'typeNl', c: w, pool: ws }));
  runSession(`Les ${u.n} · Woorden`, steps, {
    bonus: 15,
    onDone: () => { up(u.id).words = true; addCards(u, 'w'); checkUnitDone(u); },
    after: () => go('unit', u.id), onQuit: () => go('unit', u.id),
  });
}
function lessonZinnen(u) {
  const ss = u.sentences, steps = [], mic = Speech.canListen();
  shuffle(ss).forEach((s, i) => {
    const pool = ss;
    const kinds = ['tiles'];
    if (i % 3 === 0) kinds.push('dictate');
    if (i % 3 === 1) kinds.push('listenPick');
    if (mic && i % 2 === 0) kinds.push('speakIt');
    kinds.forEach(k => steps.push({ ex: k, c: s, pool }));
  });
  // interleave so one sentence isn't drilled three times in a row
  const mixed = []; const groups = [[], [], []]; steps.forEach((s, i) => groups[s.ex === 'tiles' ? 0 : s.ex === 'speakIt' ? 2 : 1].push(s));
  while (groups.some(g => g.length)) groups.forEach(g => g.length && mixed.push(g.shift()));
  runSession(`Les ${u.n} · Zinnen`, mixed, {
    bonus: 20,
    onDone: () => { up(u.id).zinnen = true; addCards(u, 's'); checkUnitDone(u); },
    after: () => go('unit', u.id), onQuit: () => go('unit', u.id),
  });
}
function roleplay(u) {
  const steps = u.dialog.map((l, i) => ({ ex: 'roleLine', c: l, i, dialog: u.dialog }));
  runSession(`Les ${u.n} · Gesprek`, steps, {
    bonus: 20,
    onDone: () => { up(u.id).gesprek = true; checkUnitDone(u); },
    after: () => go('unit', u.id), onQuit: () => go('unit', u.id),
  });
}
EX.roleLine = (st, ctx) => {
  const l = st.c, prev = st.dialog.slice(Math.max(0, st.i - 2), st.i);
  const hist = prev.map(p => `<div class="line ${p.s}"><span class="who ${p.s}">${p.s}</span><div class="bubble"><div class="nl">${esc(p.nl)}</div></div></div>`).join('');
  if (l.s === 'A') {
    ctx.body.innerHTML = `<div class="kicker">${L('Luister', 'Listen')}</div><div class="dlg">${hist}<div class="line A now"><span class="who A">A</span><div class="bubble"><div class="nl">${spansHtml(l.nl)}</div><div class="en">${esc(l.en)}</div></div>${playBtn(l.nl, { voice: 'A' })}</div></div>`;
    say(l.nl, { voice: 'A' }); ctx.info(); return () => ({ ok: null });
  }
  // your line (B): spoken when the microphone is on, typed otherwise
  const mic = Speech.canListen() && !st.typed;
  ctx.body.innerHTML = `<div class="kicker">${L('Jouw beurt — zeg het in het Nederlands', 'Your turn — say it in Dutch')}</div><div class="dlg">${hist}</div>
    <div class="prompt">${esc(l.en)}</div>
    <div class="row"><button class="btn small" id="hint">Hint</button><span class="nl" id="hintTxt" style="visibility:hidden">${esc(l.nl)}</span></div>
    ${mic ? `<div class="row say"><button class="mic">${ICON.mic}</button><div class="heard">${L('druk op de microfoon (of spatie)', 'press the microphone (or space)')}</div></div>
      <div class="skips"><button class="skiplink" id="typeNow">${L('Typ deze zin', 'Type this line instead')}</button> · <button class="skiplink" id="typeHour">${L('Ik kan nu niet praten — typ een uur lang', 'I can’t talk right now — type for an hour')}</button></div>`
      : `<input class="tin" autocomplete="off" autocorrect="off" spellcheck="false" placeholder="${L('typ je antwoord…', 'type your answer…')}">${accentBar()}`}`;
  let hinted = false;
  $('#hint', ctx.body).onclick = () => { hinted = true; $('#hintTxt', ctx.body).style.visibility = 'visible'; say(l.nl, { voice: 'B' }); };
  const judge = text => {
    const m = lcsMatch(toks(l.nl), toks(text)), sc = m.filter(Boolean).length / m.length;
    return { ok: sc >= 0.7, sc };
  };
  if (mic) {
    const micB = $('.mic', ctx.body), heard = $('.heard', ctx.body); let tries = 0;
    const go_ = async () => {
      if (micB.classList.contains('live')) { Speech.stopListen(); return; }
      micB.classList.add('live'); heard.textContent = L('ik luister…', 'listening…');
      const text = await Speech.listen({ onPartial: t => heard.textContent = t || '…', onError: m => heard.textContent = m + ' ' + L('Je kunt de zin ook typen (hieronder).', 'You can type the line instead (below).') });
      micB.classList.remove('live'); if (!micB.isConnected) return;   // switched to typing while listening
      if (text == null || !text.trim()) { if (text != null) heard.textContent = L('Ik hoorde niets. Probeer het nog eens, of typ de zin.', 'I didn’t hear anything. Try again, or type the line.'); return; }
      tries++; const j = judge(text);
      if (j.ok || tries >= 3) ctx.resolve({ ok: j.ok, noRetry: true, html: `${Math.round(j.sc * 100)}% — <span class="nl">${esc(l.nl)}</span>${hinted ? L(' (met hint)', ' (with hint)') : ''}`, say: j.ok ? null : l.nl });
      else heard.textContent = `“${text}” — ${Math.round(j.sc * 100)}%. ${L('Nog een keer?', 'Once more?')}`;
    };
    micB.onclick = go_; ctx.step.onKey = e => { if (e.key === ' ') { e.preventDefault(); go_(); } };
    $('#typeNow', ctx.body).onclick = () => { st.typed = true; ctx.redo(); };
    $('#typeHour', ctx.body).onclick = () => { S.micOffUntil = Date.now() + 3600e3; save(); ctx.redo(); };
    return;
  }
  const inp = $('.tin', ctx.body); inp.focus(); bindAccents(ctx.body, inp); inp.oninput = () => ctx.ready(!!inp.value.trim());
  return () => { const j = judge(inp.value); return { ok: j.ok, noRetry: true, html: `<span class="nl">${esc(l.nl)}</span>`, say: l.nl }; };
};

/* ---------------- lesson 0: sounds & spelling ---------------- */
VIEWS.lesson0 = () => {
  const p0 = S.l0 || (S.l0 = {});
  main.innerHTML = `<div class="page">
    <div class="kicker"><a href="#" id="back">← ${L('cursus', 'course')}</a> · A0</div>
    <div class="unit-head"><div class="n">0</div><div><div class="row"><div class="h1">${esc(L0.title)}</div>${playBtn(L0.title)}</div><div class="sub">${esc(L0.en)} — ${esc(L0.intro)}</div></div></div>
    <div class="steps" style="grid-template-columns:repeat(3,1fr)">${L0.parts.map((p, i) => `<button class="step ${p0[p.id] ? 'done' : ''}" data-p="${p.id}"><span class="k">${'ABC'[i]}</span><b>${esc(p.title)}</b><span class="muted">${esc(p.en)} · ${p.cards.length} ${L('klanken', 'sounds')}</span><span class="chk">${p0[p.id] ? L('✓ klaar', '✓ done') : L('open', 'to do')}</span></button>`).join('')}</div>
    <div class="card mt"><div class="kicker">${L('Hoe het werkt', 'How it works')}</div>${L('Elke klank wordt langzaam voorgelezen met drie voorbeeldwoorden. Daarna een oortest en een paar woorden om te spellen. Wil je dieper? Het Klanklab heeft alle klanken met uitleg en meer paren.', 'Each sound is read slowly with three example words. Then an ear test and a few words to spell. Want more depth? The Sound lab has every sound with extra minimal pairs.')} <button class="btn small" onclick="go('lab')">${L('Klanklab', 'Sound lab')}</button></div>
  </div>`;
  $('#back').onclick = e => { e.preventDefault(); go('course'); };
  $$('.step[data-p]').forEach(b => b.onclick = () => lesson0Part(L0.parts.find(p => p.id === b.dataset.p)));
};
function lesson0Part(part) {
  const steps = part.cards.map((card, i) => ({ ex: 'soundCard', card, k: i + 1, of: part.cards.length }));
  steps.push({ ex: 'ruleCard', rule: part.rule });
  for (let i = 0; i < 8; i++) { const pair = part.pairs[i % part.pairs.length]; steps.push({ ex: 'earTest', pair, which: Math.random() < .5 ? 0 : 1 }); }
  const ws = part.cards.flatMap(c => c.words.map(([nl, en]) => ({ nl, en })));
  sample(ws, 4).forEach(c => steps.push({ ex: 'dictate', c }));
  const ear = steps.filter(s => s.ex !== 'soundCard' && s.ex !== 'ruleCard');
  runSession(`${L('Les', 'Lesson')} 0 · ${part.title}`, [...steps.filter(s => s.ex === 'soundCard' || s.ex === 'ruleCard'), ...shuffle(ear)], {
    bonus: 15,
    onDone: () => { (S.l0 || (S.l0 = {}))[part.id] = today(); save(); if (l0Done()) toast(L('Les 0 af! Op naar les 1.', 'Lesson 0 done! On to lesson 1.')); },
    after: () => go('lesson0'), onQuit: () => go('lesson0'),
  });
}
function hiSpell(word, spell) {
  const alts = spell.split('/').map(a => a.trim()).filter(a => /^-?[a-z]+$/.test(a)).sort((a, b) => b.length - a.length);
  for (const a of alts) {
    if (a.startsWith('-')) { const e = a.slice(1); if (word.endsWith(e)) return esc(word.slice(0, -e.length)) + `<u>${esc(e)}</u>`; continue; }
    const i = word.indexOf(a); if (i >= 0) return esc(word.slice(0, i)) + `<u>${esc(a)}</u>` + esc(word.slice(i + a.length));
  }
  return esc(word);
}
EX.soundCard = (st, ctx) => {
  const c = st.card;
  ctx.body.innerHTML = `<div class="kicker">${L('Klank', 'Sound')} ${st.k}/${st.of}</div>
    <div class="row" style="align-items:baseline;gap:18px"><span class="big" style="font-size:72px">${esc(c.label || c.spell)}</span><span class="ipa">/${esc(c.ipa)}/</span></div>
    <div style="font-size:19px">${md(c.how)}</div>
    <div class="spellwords">${c.words.map(([nl, en]) => `<div class="wl">${playBtn(nl)}${slowBtn(nl)}<span class="nl" style="font-size:24px">${c.ipa === 'ə' && c.spell === 'e' ? esc(nl) : hiSpell(nl, c.spell)}</span><span class="en">${esc(en)}</span></div>`).join('')}</div>`;
  (async () => { await sleep(200); for (const [nl] of c.words) { if (ctx.step !== st) return; await say(nl, { slow: true }); await sleep(350); } })();
  ctx.info();
  return () => ({ ok: null });
};
EX.ruleCard = (st, ctx) => {
  const r = st.rule;
  ctx.body.innerHTML = `<div class="kicker">${L('Regel', 'Rule')}</div><div class="prompt">${esc(r.title)}</div>
    <div class="gram">${r.body.map(p => `<p>${md(p)}</p>`).join('')}</div>
    <div class="pairs">${(r.examples || []).map(p => `<div class="pair"><button data-say="${esc(p[0])}">${esc(p[0])}</button><button data-say="${esc(p[1])}">${esc(p[1])}</button></div>`).join('')}</div>`;
  ctx.info();
  return () => ({ ok: null });
};

/* ---------------- review ---------------- */
VIEWS.review = () => {
  const due = dueKeys();
  const keys = due.length ? due.slice(0, 30) : Object.keys(S.cards).filter(k => INDEX[k]).sort((a, b) => strength(a) - strength(b)).slice(0, 15);
  if (!keys.length) {
    main.innerHTML = `<div class="page"><div class="kicker">${L('Herhalen', 'Review')}</div><div class="h1">${L('Nog niets te herhalen', 'Nothing to review yet')}</div><div class="sub">${L('Maak je eerste les af; daarna komen woorden en zinnen hier terug, precies op het moment dat je ze bijna vergeet.', 'Finish your first lesson; after that, words and sentences come back here right when you’re about to forget them.')}</div><button class="btn primary mt" onclick="go('unit', currentUnit().id)">${L('Naar les', 'Go to lesson')} ${currentUnit().n}</button></div>`;
    return;
  }
  const mic = Speech.canListen();
  const steps = shuffle(keys).map(k => {
    const { type, item, unit } = INDEX[k];
    const pool = type === 'w' ? unit.words : unit.sentences;
    const c = S.cards[k], fresh = (c.reps || 0) < 2;
    const ex = type === 'w' ? pick(fresh ? ['listenPick', 'readPick', 'typeNl'] : ['typeNl', 'typeNl', 'listenPick', 'dictate'])
      : pick(mic ? ['tiles', 'dictate', 'speakIt', 'tiles'] : ['tiles', 'dictate', 'listenPick']);
    return { ex, c: item, pool, key: k };
  });
  runSession(due.length ? L('Herhaling', 'Review') : L('Extra oefening', 'Extra practice'), steps, { grade: !!due.length, bonus: due.length ? 10 : 0 });
};

/* ---------------- pronunciation lab ---------------- */
VIEWS.lab = () => {
  main.innerHTML = `<div class="page"><div class="kicker">${L('Klanklab', 'Sound lab')}</div><div class="h1">Klanken</div>
    <div class="sub">${L('De klanken die Engelstaligen het lastigst vinden. Luister, vergelijk de minimale paren, doe de oortest en zeg ze na.', 'The sounds English speakers find hardest. Listen, compare the minimal pairs, take the ear test and say them yourself.')}</div>
    <div class="soundgrid"><div class="bhead"><span>${L('klank', 'sound')}</span><span>ipa</span><span>${L('wat het is', 'what it is')}</span><span>${L('oortest', 'ear test')}</span></div>${SOUNDS.map(s => `<button class="sg ${S.sounds[s.id] ? 'done' : ''}" data-id="${s.id}"><b>${esc(s.sound)}</b><span>/${esc(s.ipa)}/</span><small>${esc(s.name)}</small></button>`).join('')}</div></div>`;
  $$('.sg').forEach(b => b.onclick = () => go('sound', b.dataset.id));
};
VIEWS.sound = id => {
  const s = SOUNDS.find(x => x.id === id);
  main.innerHTML = `<div class="page"><div class="kicker"><a href="#" id="back">← ${L('klanklab', 'sound lab')}</a></div>
    <div class="row" style="align-items:baseline;gap:18px"><span class="h1" style="font-size:72px">${esc(s.sound)}</span><span class="ipa">/${esc(s.ipa)}/</span></div>
    <div class="sub">${esc(s.name)}</div>
    <div class="grid2 mt"><div class="card"><div class="kicker">${L('Zo maak je hem', 'How to make it')}</div>${md(s.desc)}</div><div class="card"><div class="kicker">Tip</div>${md(s.tip)}</div></div>
    <div class="mt"><div class="kicker">${L('Woorden', 'Words')}</div><div class="wordlist">${s.words.map(w => `<div class="wl">${playBtn(w.nl)}${slowBtn(w.nl)}<span class="nl">${esc(w.nl)}</span><span class="en">${esc(w.en)}</span></div>`).join('')}</div></div>
    <div class="mt"><div class="kicker">${L('Minimale paren — klik om te vergelijken', 'Minimal pairs — click to compare')}</div><div class="pairs">${(s.pairs || []).map(p => `<div class="pair"><button data-say="${esc(p[0])}">${esc(p[0])}</button><button data-say="${esc(p[1])}">${esc(p[1])}</button></div>`).join('')}</div></div>
    <div class="row mt"><button class="btn primary" id="ear">${L('Oortest', 'Ear test')} (10×)</button>${Speech.canListen() ? `<button class="btn" id="spk">${L('Zeg ze na', 'Say them')}</button>` : ''}</div></div>`;
  $('#back').onclick = e => { e.preventDefault(); go('lab'); };
  $('#ear').onclick = () => {
    const steps = [...Array(10)].map(() => { const p = pick(s.pairs); const which = Math.random() < .5 ? 0 : 1; return { ex: 'earTest', pair: p, which }; });
    runSession(`Oortest · ${s.sound}`, steps, { bonus: 10, onDone: r => { if (r.acc >= 80) { S.sounds[s.id] = today(); save(); } }, after: () => go('sound', id), onQuit: () => go('sound', id) });
  };
  const spk = $('#spk'); if (spk) spk.onclick = () => runSession(`Zeg na · ${s.sound}`, sample(s.words, 5).map(w => ({ ex: 'speakIt', c: w })), { bonus: 10, after: () => go('sound', id), onQuit: () => go('sound', id) });
};
EX.earTest = (st, ctx) => {
  const w = st.pair[st.which];
  ctx.body.innerHTML = `<div class="kicker">${L('Welk woord hoor je?', 'Which word do you hear?')}</div><div class="row hear"><button class="bigplay" data-say="${esc(w)}">${ICON.play}</button>${slowBtn(w)}</div>
    <div class="opts">${st.pair.map((o, i) => `<button class="opt"><kbd>${i + 1}</kbd>${esc(o)}</button>`).join('')}</div>`;
  setTimeout(() => say(w), 150); let sel = -1; bindOpts(ctx, '.opt', i => sel = i); replayKey(ctx, w);
  return () => ({ ok: sel === st.which, html: `${L('Het was', 'It was')} <span class="nl">${esc(w)}</span>. <button class="btn small" data-say="${esc(st.pair[0])}">${esc(st.pair[0])}</button> <button class="btn small" data-say="${esc(st.pair[1])}">${esc(st.pair[1])}</button>` });
};

/* ---------------- stories ---------------- */
VIEWS.stories = () => {
  const d = unitsDone();
  main.innerHTML = `<div class="page"><div class="kicker">${L('Verhalen', 'Stories')}</div><div class="h1">Leesradio</div>
    <div class="sub">${L('Korte verhalen die meegroeien met je niveau. Klik op een woord voor de vertaling, of laat het voorlezen.', 'Short stories that grow with your level. Click a word for its translation, or have it read aloud.')}</div>
    <div class="storylist">${STORIES.map(s => { const ok = S.settings.unlockAll || s.after <= d; return `<button class="story-card ${ok ? '' : 'locked'} ${S.stories[s.id] ? 'read' : ''}" data-id="${s.id}" ${ok ? '' : 'disabled'}><span class="lv">${s.level} · ${ok ? (S.stories[s.id] ? L('gelezen', 'read') : L('nieuw', 'new')) : L(`na les ${s.after}`, `after lesson ${s.after}`)}</span><b>${esc(s.title)}</b><span class="muted">${esc(s.en)}</span></button>`; }).join('')}</div></div>`;
  $$('.story-card:not(.locked)').forEach(b => b.onclick = () => go('story', b.dataset.id));
};
VIEWS.story = id => {
  const s = STORIES.find(x => x.id === id);
  const gloss = s.gloss || {};
  const lineHtml = l => wordSpans(l.nl).map((sp, i) => { const k = norm(sp.w); return `<span class="w gw" data-wi="${i}" data-g="${esc(gloss[k] || gloss[sp.w.toLowerCase().replace(/[.,!?;:]/g, '')] || '')}" data-t="${esc(sp.w.replace(/[.,!?;:]/g, ''))}">${esc(sp.w)}</span>`; }).join(' ');
  main.innerHTML = `<div class="page"><div class="kicker"><a href="#" id="back">← ${L('verhalen', 'stories')}</a> · ${s.level}</div><div class="h1">${esc(s.title)}</div><div class="sub">${esc(s.en)}</div>
    <div class="row mt"><button class="btn primary" id="pa">▶ ${L('Lees voor', 'Read aloud')}</button><button class="btn" id="ps">½×</button><button class="btn" id="st">■ Stop</button><button class="btn" id="tg">${L('Vertaling aan/uit', 'Translation on/off')}</button></div>
    <div class="reader hide-en" id="rd">${s.lines.map((l, i) => `<div class="rline" data-i="${i}">${playBtn(l.nl)}<div><span class="rtext">${lineHtml(l)}</span><span class="ren">${esc(l.en)}</span></div></div>`).join('')}</div>
    <div class="row mt"><button class="btn orange" id="fin">${S.stories[s.id] ? L('Nog eens gelezen ✓', 'Read again ✓') : L('Uitgelezen ✓', 'Finished ✓')}</button></div></div>`;
  route = { v: 'story', arg: id };
  $('#back').onclick = e => { e.preventDefault(); go('stories'); };
  $('#tg').onclick = () => $('#rd').classList.toggle('hide-en');
  let tip;
  $$('.gw').forEach(w => {
    w.onclick = e => {
      e.stopPropagation(); tip && tip.remove();
      say(w.dataset.t);
      if (!w.dataset.g) return;
      tip = document.createElement('div'); tip.className = 'gloss'; tip.textContent = w.dataset.g; document.body.appendChild(tip);
      const r = w.getBoundingClientRect(); tip.style.left = r.left + 'px'; tip.style.top = (r.bottom + 6) + 'px';
      setTimeout(() => tip && tip.remove(), 2200);
    };
  });
  let token = 0;
  const playAll = async slow => {
    const my = ++token;
    for (let i = 0; i < s.lines.length; i++) {
      if (my !== token || route.v !== 'story') return;
      const el = $(`.rline[data-i="${i}"]`), l = s.lines[i];
      $$('.rline').forEach(x => x.classList.remove('now')); el.classList.add('now'); el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      await say(l.nl, { slow, onWord: ch => { $$('.w', el).forEach(x => x.classList.remove('hl')); const w = $(`.w[data-wi="${wordIndexAt(l.nl, ch)}"]`, el); w && w.classList.add('hl'); } });
      $$('.w', el).forEach(x => x.classList.remove('hl'));
      await new Promise(r => setTimeout(r, 350));
    }
    $$('.rline').forEach(x => x.classList.remove('now'));
  };
  $('#pa').onclick = () => playAll(false); $('#ps').onclick = () => playAll(true);
  $('#st').onclick = () => { token++; Speech.stop(); };
  $('#fin').onclick = () => { if (!S.stories[s.id]) { S.stories[s.id] = today(); addXP(30); toast(L('Verhaal gelezen! +30 XP', 'Story read! +30 XP')); } save(); go('stories'); };
};

/* ---------------- dictionary ---------------- */
VIEWS.words = () => {
  const all = COURSE.filter(u => unlocked(u) || (S.units[u.id] || {}).words).flatMap(u => u.words.map(w => ({ w, u })));
  main.innerHTML = `<div class="page"><div class="kicker">${L('Woordenboek', 'Dictionary')}</div><div class="h1">${all.length} ${L('woorden', 'words')}</div>
    <div class="sub">${L('Alle woorden uit je geopende lessen. De groene balk is hoe goed ze in je geheugen zitten.', 'All words from your unlocked lessons. The green bar shows how well each one is stuck in your memory.')}</div>
    <input class="search" placeholder="${L('zoek in het Nederlands of Engels…', 'search in Dutch or English…')}"><div class="wordlist mt" id="wl"></div></div>`;
  const render = q => {
    q = norm(q || '');
    $('#wl').innerHTML = all.filter(({ w }) => !q || norm(w.nl).includes(q) || norm(w.en).includes(q)).slice(0, 400)
      .map(({ w, u }) => `<div class="wl">${playBtn(w.nl)}<span class="nl">${esc(w.nl)}</span><span class="en">${esc(w.en)} <small class="muted">· ${u.n}</small></span>${heardBadge(w)}<span class="str"><i style="width:${strength(ck('w', w)) * 100}%"></i></span></div>`).join('');
  };
  const inp = $('.search'); inp.oninput = () => render(inp.value); render(''); inp.focus();
};

/* ---------------- settings ---------------- */
VIEWS.settings = () => {
  const vs = Speech.voices();
  const opt = (cur) => `<option value="">${L('automatisch (beste stem)', 'automatic (best voice)')}</option>` + vs.map(v => `<option value="${esc(v.id)}" ${v.id === cur ? 'selected' : ''}>${voiceLabel(v)}</option>`).join('');
  const hasGood = appleGood();
  const lab = (nl, en) => `<label>${L(nl, en)}</label>`;
  const uiOpts = [['auto', L('automatisch — Engels tot Blok 1 af is, daarna Nederlands', 'automatic — English until Block 1 is done, then Dutch')], ['en', 'English'], ['nl', 'Nederlands']];
  main.innerHTML = `<div class="page"><div class="kicker">Instellingen</div><div class="h1">${L('Instellingen', 'Settings')}</div>
    ${!hasGood ? `<div class="card mt"><b>${L('Tip: download een betere Nederlandse stem.', 'Tip: download a better Dutch voice.')}</b><div class="muted mt2">${VOICE_STEPS()}</div>${piperOn() ? `<div class="muted mt2">${L(`De cursus zelf klinkt al neuraal (zie Stem-engine hieronder); de ${SYS}-stem is alleen de reserve voor tekst die niet vooraf is ingesproken.`, `The course itself already sounds neural (see Voice engine below); the ${SYS} voice is only the fallback for text that was not pre-rendered.`)}</div>` : ''}${NATIVE ? `<button class="btn small mt2" id="openv">${OS === 'mac' ? L('Open instellingen', 'Open System Settings') : OS === 'windows' ? L('Open Instellingen', 'Open Settings') : L('Open de uitleg', 'Open the instructions')}</button>` : ''}</div>` : ''}
    <div class="card mt" id="engine"><div class="kicker">${L('Stem-engine', 'Voice engine')}</div>${(() => { const c = bestCache(), a = bestApple();
      const cur = S.settings.voiceA ? vs.find(v => v.id === S.settings.voiceA) : (c || a);
      const name = v => !v ? L('geen Nederlandse stem', 'no Dutch voice') : v.kind === 'cache' ? `<b>${esc(v.engineTitle)}</b> · ${esc(v.name)} · ${v.count} ${L('clips', 'clips')} · 24 kHz` : `<b>${SYS} ${esc(v.name)}</b> (${v.q >= 3 ? 'premium' : v.q >= 2 ? L('verbeterd', 'enhanced') : 'compact'})`;
      return `<div>${L('Nu', 'Now')}: ${name(cur)}</div><div class="muted mt2">${cur && cur.kind === 'cache' ? L(`Vooraf ingesproken lokaal neuraal model (tools/render-voice.sh). Reserve voor tekst buiten de cache: ${SYS} ${esc(a ? a.name : '—')}.`, `Pre-rendered local neural model (tools/render-voice.sh). Fallback for text outside the cache: ${SYS} ${esc(a ? a.name : '—')}.`) : piperOn() ? L(`${SYNTH_NL()}, omdat je deze stem zelf hebt gekozen. Zet Stem A op automatisch voor de neurale stem.`, `${SYNTH_EN()}, because you picked this voice yourself. Set Voice A to automatic for the neural voice.`) : L(`${SYNTH_NL()}. Draai tools/render-voice.sh voor een neurale stem.`, `${SYNTH_EN()}. Run tools/render-voice.sh for a neural voice.`)}</div>`; })()}
      ${(() => { // one-time note after the 1.1 change of what the pickers mean (see migrateVoices)
        const was = S.voiceWas; if (!was) return '';
        const names = ['voiceA', 'voiceB'].map(k => vs.find(v => v.id === was[k])).filter(Boolean).map(v => esc(v.name)).join(' + '); if (!names) return '';
        return `<div class="mt2 hair" id="vwas">${L(`Je had eerder ${names} gekozen. Sinds de neurale stem er is, sprak die toch de hele cursus; daarom staat de keuze nu op automatisch en hoor je wat je al hoorde. Een stem die je hieronder kiest, wordt vanaf nu echt overal gebruikt.`, `You had picked ${names} earlier. Since the neural voice arrived it spoke the whole course anyway, so the choice is now set to automatic and you hear what you have been hearing. From now on, a voice you pick below really is used everywhere.`)}
          <div class="row mt2"><button class="btn small" id="vwasUse">${L(`Gebruik toch ${names}`, `Use ${names} after all`)}</button><button class="btn small" id="vwasOk">${L('Begrepen', 'Got it')}</button></div></div>`; })()}</div>
    <div class="set">
      ${lab('Taal van de app', 'App language')}<div><select id="ui">${uiOpts.map(([v, t]) => `<option value="${v}" ${v === S.settings.ui ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
      ${lab('Stem A (hoofdstem)', 'Voice A (main voice)')}<div class="row"><select id="vA">${opt(S.settings.voiceA)}</select><button class="btn small" data-say="Hallo! Zullen we Nederlands oefenen?">test</button></div>
      ${lab('Stem B (gesprekspartner)', 'Voice B (conversation partner)')}<div class="row"><select id="vB">${opt(S.settings.voiceB)}</select><button class="btn small" data-say="Hoi! Ik ben de tweede stem." data-voice="B">test</button></div>
      ${lab('Spreektempo', 'Speech speed')}<div class="row"><input type="range" id="rate" min="0.6" max="1.3" step="0.05" value="${S.settings.rate}"><span id="rateV" class="muted">${S.settings.rate}×</span></div>
      ${lab('Dagdoel (XP)', 'Daily goal (XP)')}<div><select id="goal">${[30, 60, 100, 150, 250].map(g => `<option ${g === S.settings.goal ? 'selected' : ''}>${g}</option>`).join('')}</select></div>
      ${lab('Spreekoefeningen', 'Speaking exercises')}<div><div class="row"><input type="checkbox" id="mic" ${S.settings.mic ? 'checked' : ''}><span class="muted">${NATIVE || window.SpeechRecognition || window.webkitSpeechRecognition ? L('microfoon + Nederlandse spraakherkenning', 'microphone + Dutch speech recognition') : L('niet beschikbaar in deze browser', 'not available in this browser')}</span>${NATIVE || window.SpeechRecognition || window.webkitSpeechRecognition ? `<button class="btn small" id="micTest">test</button>` : ''}</div><div class="muted mt2" id="micOut" style="font-size:13px"></div></div>
      ${lab('Antwoord automatisch voorlezen', 'Read answers aloud automatically')}<div><input type="checkbox" id="auto" ${S.settings.autoplay ? 'checked' : ''}></div>
      ${lab('Geluidjes', 'Sound effects')}<div><input type="checkbox" id="sfx" ${S.settings.sfx ? 'checked' : ''}></div>
      ${lab('Thema', 'Theme')}<div><select id="theme" ${BordThemes.current ? 'disabled' : ''}>${['auto', 'light', 'dark'].map(t => `<option ${t === S.settings.theme ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
      ${lab('Kleuren (voor alle Bordwerkzeug-apps)', 'Colours (for all Bordwerkzeug apps)')}<div class="row"><select id="colours">${BordThemes.options(L('van de app zelf', "the app's own"))}</select><label class="btn small">${L('Open bestand', 'Open a file')}<input type="file" id="themeFile" accept=".svg" hidden></label></div>
      ${lab('Alle lessen open', 'Unlock all lessons')}<div class="row"><input type="checkbox" id="ul" ${S.settings.unlockAll ? 'checked' : ''}><span class="muted">${L('voor als je al wat Nederlands kent', 'for if you already know some Dutch')}</span></div>
      ${lab('Voortgang', 'Progress')}<div class="row"><button class="btn small" id="exp">${L('Exporteer', 'Export')}</button><label class="btn small">${L('Importeer', 'Import')}<input type="file" id="imp" accept=".json" hidden></label><button class="btn small" id="rst">${L('Alles wissen', 'Erase everything')}</button></div>
    </div>
    <div class="muted mt" style="font-size:13px">${NATIVE ? L(`Je voortgang staat in ${esc(window.TV_HOME || '~/Library/Application Support/Tongval/')} (met een dagelijkse back-up).`, `Your progress is saved in ${esc(window.TV_HOME || '~/Library/Application Support/Tongval/')} (with a daily backup).`) : L('Je voortgang staat in deze browser (localStorage). Gebruik Tongval.app voor een vaste plek.', 'Your progress is stored in this browser (localStorage). Use Tongval.app for a permanent home.')} · ${L('gestart op', 'started on')} ${new Date(S.started * 86400000).toLocaleDateString(L('nl-NL', 'en-GB'), { timeZone: 'UTC' })}</div></div>`;   // day numbers are local days stored as UTC midnights
  $('#ui').onchange = e => { S.settings.ui = e.target.value; save(); header(); VIEWS.settings(); };
  const set = (k, v) => { S.settings[k] = v; save(); header(); };
  $('#vA').onchange = e => set('voiceA', e.target.value);
  $('#vB').onchange = e => set('voiceB', e.target.value);
  $('#rate').oninput = e => { set('rate', +e.target.value); $('#rateV').textContent = e.target.value + '×'; };
  $('#rate').onchange = () => say('Dit is mijn tempo.');
  $('#goal').onchange = e => set('goal', +e.target.value);
  $('#mic').onchange = e => { set('mic', e.target.checked); S.micOffUntil = 0; };
  // microphone test: say anything in Dutch and read back what was understood (this is also where macOS asks for permission)
  const mt = $('#micTest'); if (mt) mt.onclick = async () => {
    const out = $('#micOut'); if (mt.dataset.live) { Speech.stopListen(); return; }
    mt.dataset.live = '1'; mt.textContent = 'stop'; out.textContent = L('Zeg iets, bijvoorbeeld: “Goedemorgen, hoe gaat het?”', 'Say something, for example: “Goedemorgen, hoe gaat het?”');
    let err = false;
    const text = await Speech.listen({ onPartial: t => { if (out.isConnected) out.textContent = t || '…'; }, onError: m => { err = true; if (out.isConnected) out.textContent = m; } });
    if (!mt.isConnected) return;
    delete mt.dataset.live; mt.textContent = 'test';
    if (!err) out.textContent = text && text.trim() ? L(`Verstaan: “${text}” — de microfoon en de spraakherkenning werken.`, `Understood: “${text}” — microphone and speech recognition work.`) : (OS === 'windows' ? L('Ik hoorde niets. Controleer de microfoon (Instellingen → Systeem → Geluid → Invoer).', 'I didn’t hear anything. Check the microphone (Settings → System → Sound → Input).') : OS === 'linux' ? L('Ik hoorde niets. Controleer de microfoon (geluidsinstellingen → Invoer).', 'I didn’t hear anything. Check the microphone (sound settings → Input).') : L('Ik hoorde niets. Controleer de microfoon (Systeeminstellingen → Geluid → Invoer).', 'I didn’t hear anything. Check the microphone (System Settings → Sound → Input).'));
  };
  $('#auto').onchange = e => set('autoplay', e.target.checked);
  $('#sfx').onchange = e => set('sfx', e.target.checked);
  $('#theme').onchange = e => { set('theme', e.target.value); applyTheme(); };
  $('#colours').onchange = e => { if (e.target.value !== 'your own') BordThemes.choose(e.target.value); };
  $('#themeFile').onchange = e => { const f = e.target.files[0]; if (f) BordThemes.read(f); e.target.value = ''; };
  $('#ul').onchange = e => set('unlockAll', e.target.checked);
  const ov = $('#openv'); if (ov) ov.onclick = () => tvPost({ cmd: 'openVoices' });
  if ($('#vwasOk')) {
    $('#vwasOk').onclick = () => { delete S.voiceWas; save(); VIEWS.settings(); };
    $('#vwasUse').onclick = () => { for (const k of ['voiceA', 'voiceB']) if (S.voiceWas[k] && vs.some(v => v.id === S.voiceWas[k])) S.settings[k] = S.voiceWas[k]; delete S.voiceWas; save(); VIEWS.settings(); };
  }
  $('#exp').onclick = () => {
    const d = new Date(), name = `tongval-${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}.json`;   // local date
    if (NATIVE) { tvPost({ cmd: 'export', data: JSON.stringify(S, null, 1), name }); return; }   // a WKWebView cannot download a blob link
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(S, null, 1)], { type: 'application/json' })); a.download = name; a.click(); };
  $('#imp').onchange = e => { const f = e.target.files[0]; if (!f) return; f.text().then(t => { try { const d = JSON.parse(t); if (!d.cards) throw 0; S = Object.assign(JSON.parse(JSON.stringify(DEF)), d); S.settings = Object.assign({}, DEF.settings, d.settings); migrateVoices(); save(); toast(L('Voortgang geïmporteerd.', 'Progress imported.')); go('home'); } catch (x) { toast(L('Dat bestand ken ik niet.', 'I don’t recognise that file.')); } }); };
  $('#rst').onclick = () => { if (confirm(L('Alle voortgang wissen? Dit kan niet ongedaan worden.', 'Erase all progress? This cannot be undone.'))) { const keep = S.settings; S = JSON.parse(JSON.stringify(DEF)); S.settings = keep; S.started = today(); save(); go('home'); } };
};
// State v2 (app 1.1): an Apple voice picked in Instellingen now really speaks everything. Until then the neural cache
// spoke the course whatever was picked, so a pick made under the old rule keeps what you have been hearing — the
// pickers go back to automatic — and Instellingen says so once (S.voiceWas), with a button to use the picked voices after all.
function migrateVoices() {
  if ((S.v || 1) >= 2) return;
  if (!NATIVE) { S.v = 2; return; }
  if (!Speech.voices().length) return;   // not known yet: runs again when the voice list arrives
  if (piperOn()) {
    const was = {};
    for (const k of ['voiceA', 'voiceB']) if (S.settings[k] && !S.settings[k].startsWith('cache:')) { was[k] = S.settings[k]; S.settings[k] = ''; }
    if (Object.keys(was).length) S.voiceWas = was;
  }
  S.v = 2; save();
}
let lastVoices = '';
Speech.onVoices(() => { migrateVoices(); const k = JSON.stringify(Speech.voices()); if (k === lastVoices) return; lastVoices = k; if (route.v === 'settings' || route.v === 'home') VIEWS[route.v](); });

/* ---------------- boot ---------------- */
window.go = go; window.currentUnit = currentUnit;
applyTheme();
Scope.set('idle');
syncSpreekbuis();
go('home');
