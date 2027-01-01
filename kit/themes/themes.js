// The suite's shared colour themes, for the web-based apps. See kit/themes/THEMES.md. Edit kit/themes/themes.js only:
// the apps hold copies of it, which kit/themes/sync.mjs refreshes. kit/themes/Themes.h is the same thing in C++.
/* The bundled themes are from github.com/hundredrabbits/Themes:
MIT License

Copyright (c) Devine Lu Linvega

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE. */
globalThis.BordThemes = (() => {
  'use strict';
  const SLOTS = ['background', 'f_high', 'f_med', 'f_low', 'f_inv', 'b_high', 'b_med', 'b_low', 'b_inv'];
  const BUNDLED = {
    // <bundled>
    'apollo': '29272b ffffff e47464 66606b 000000 000000 201e21 322e33 e47464',
    'battlestation': '222222 ffffff affec7 888888 000000 555555 333333 111111 affec7',
    'berry': '9eb7ff 3e8281 ffffff c5f0ec ffffff 1c0a16 499897 6adedc 6adedc',
    'bigtime': '4682b4 000000 2f4f4f ffa500 9932cc f8f8ff 696969 778899 6b8e23',
    'boysenberry': '171717 efefef 999999 873260 919191 373737 272727 000000 873260',
    'coal': 'edeaea 393b3f 808790 a3a3a4 000000 333333 777777 dddddd ffffff',
    'cobalt': '18364a ffffff ffc600 0088ff 000000 1b1a1c 204863 15232d ffffff',
    'commodore': 'a5a7fc ffffff 444ae3 ffd7cd 444ae3 c2c4ff babcff b0b2ff ffffff',
    'forestlawn': 'cd853f 000000 8b0000 8b4513 00ced1 90ee90 32cd32 9acd32 000000',
    'frameio': '333848 cccccc 5b52fe 4c576f ffffff edeef2 262b37 394153 5b52fe',
    'gameboy': '9bbc0f 0f380f 0f380f 306230 9bbc0f 8bac0f 8bac0f 9bbc0f 0f380f',
    'garden': '28211c ffefc9 9f9fa2 a3832c 666666 aa0000 214c05 48413a 4cb1cf',
    'gotham': '0a0f14 ffffff 98d1ce edb54b c33027 093748 081f2d 10151b 8faf9f',
    'haxe': '141419 fab20b f47216 f1471d 141419 141419 141419 141419 ffffff',
    'isotope': '000000 ffffff 33ff00 ff0099 000000 505050 000000 000000 ffffff',
    'kawaii': 'd09090 000000 fffafa 6ea2a1 ff1493 7fffd4 6adedc b08686 7fffd4',
    'laundry': '1b1a1e ffffff ff2851 3e3d42 000000 bdbcc1 63606b 151417 ff2851',
    'lotus': '161616 f0c098 999999 444444 222222 ffffff 333333 222222 f0c098',
    'mahou': 'e0b1cb 231942 48416d 917296 e0b1cb 5e548e ffffff be95c4 9f86c0',
    'marble': 'fbfbf2 3a3738 847577 bdb8b8 a6a2a2 676164 a6a2a2 cfd2cd 676164',
    'murata': '111111 ffffff e8dacb 5a6970 000000 bbbbbb 8498a2 333333 b9615a',
    'muzieca': '090909 818181 707070 595959 272727 272727 181818 111111 818181',
    'nightowl': '011627 7fdbca 82aaff c792ea 637777 5f7e97 456075 2f4759 7fdbca',
    'ninetynine': '000000 efefef cdcdcd 676767 0a0a0a eeeeee ffd220 464646 ff3300',
    'noir': '222222 ffffff cccccc 999999 ffffff 888888 666666 444444 000000',
    'nord': '2e3440 eceff4 9dc4c3 b4b8c0 5e81ac 5e81ac 434c5e 3b4252 abcdcc',
    'obsidian': '22282a f1f2f3 93c763 ec7600 963a46 678cb1 4f6164 42464c ffcd22',
    'op-1': '0e0d11 efefef 26936f a5435a 0e0d11 191a26 14151f 101119 9f9fb3',
    'orca': '000000 ffffff 777777 444444 000000 dddddd 72dec2 222222 ffb545',
    'pawbin': '2b2933 f2f2f2 00bdd6 aa9fdf 1a1820 1a1820 24212c 34303b f2f2f2',
    'pico8': '000000 ffffff fff1e8 ff78a9 ffffff c2c3c7 83769c 695f56 00aefe',
    'polivoks': '111111 efefef ff4444 333333 000000 666666 444444 222222 ff4444',
    'rainonwires': '010101 c692bb 149106 8a6682 8d2e71 8d2e71 6e2455 010101 159106',
    'roguelight': '352b31 f5f5d4 70838c 4a6b83 352b31 96cf85 5a6970 4a3b44 f5f5d4',
    'sk': '000709 cbcbd3 897668 523d2c 3f4f5b aba49e 59574b 372823 8c5a3d',
    'snow': 'eeefee 222222 999999 bbbcbb 545454 545454 ced0ce f5f5f5 ed2c3e',
    'solarised.dark': '073642 93a1a1 6c71c4 586e75 002b36 fdf6e3 eee8d5 002b36 cb4b16',
    'solarised.light': 'eee8d5 586e75 6c71c4 93a1a1 fdf6e3 002b36 073642 fdf6e3 cb4b16',
    'sonicpi': 'ffffff 000000 ed1e92 aaaaaa ffffff 444444 555555 ced0ce ed1e92',
    'soyuz': '111111 ffffff aaaaaa 555555 000000 fc533e 666666 333333 fc533e',
    'tape': 'dad7cd 696861 ffffff b3b2ac 43423e 43423e c2c1bb e5e3dc eb3f48',
    'teenage': 'a1a1a1 222222 e00b30 888888 ffffff 555555 fbba2d b3b3b3 0e7242',
    'teletext': '000000 ffffff ffff00 00ff00 000000 ff00ff ff0000 0000ff ffffff',
    'vacuui': '22282a f1f2f3 a6e22e 66d9ef f92672 678cb1 4f6164 42464c e6db74',
    'zenburn': '464646 dcdccc dca3a3 7f9f7f 000d18 262626 333333 3f3f3f 8faf9f',
    // </bundled>
  };
  const LIMIT = 65536;                                   // a theme is about 1 kB

  /* ---------- the file: nine colours out of an svg (or the json form); anything else in it is ignored */
  const hex = v => {
    const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(v || ''); if (!m) return null;
    const h = m[1].toLowerCase(); return '#' + (h.length === 3 ? h.replace(/./g, '$&$&') : h);
  };
  /** nine colours {background, f_high, …} or null when the text is not a whole theme */
  function parse(text) {
    if (typeof text !== 'string' || text.length > LIMIT) return null;
    const found = {};
    if (text.trimStart()[0] === '{') {
      try { const j = JSON.parse(text); for (const k of SLOTS) found[k] = j[k]; } catch (e) { return null; }
    } else {
      for (let i = text.indexOf('<'); i >= 0; i = text.indexOf('<', i)) {
        const comment = text.startsWith('<!--', i), end = text.indexOf(comment ? '-->' : '>', i + 1);
        if (end < 0) break;
        if (!comment) {
          const tag = text.slice(i, end), attr = n => (new RegExp('\\s' + n + '\\s*=\\s*(["\'])([^"\']{0,40})\\1').exec(tag) || [])[2];
          const id = attr('id'); if (SLOTS.includes(id) && !(id in found)) found[id] = attr('fill');
        }
        i = end;
      }
    }
    const out = {};
    for (const k of SLOTS) { out[k] = hex(typeof found[k] === 'string' ? found[k] : ''); if (!out[k]) return null; }
    return out;
  }
  /** the same nine colours as a clean theme file, which every program of the Themes family can read */
  const svg = s => `<svg width="96px" height="64px" xmlns="http://www.w3.org/2000/svg" baseProfile="full" version="1.1">
  <rect width="96" height="64" id="background" fill="${s.background}"></rect>
${SLOTS.slice(1).map((k, i) => `  <circle cx="${24 + i % 4 * 16}" cy="${i < 4 ? 24 : 40}" r="8" id="${k}" fill="${s[k]}"></circle>`).join('\n')}
</svg>
`;
  const bundled = name => Object.hasOwn(BUNDLED, name) ? Object.fromEntries(BUNDLED[name].split(' ').map((h, i) => [SLOTS[i], '#' + h])) : null;
  const nameOf = s => Object.keys(BUNDLED).find(n => SLOTS.every((k, i) => '#' + BUNDLED[n].split(' ')[i] === s[k])) || null;

  /* ---------- contrast */
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const lum = h => { const [r, g, b] = rgb(h).map(v => (v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const mix = (a, b, t) => { const x = rgb(a), y = rgb(b); return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
  const far = (a, b) => { const x = rgb(a), y = rgb(b); return x.reduce((n, v, i) => n + (v - y[i]) ** 2, 0); };
  const clear = (c, fields, need) => fields.every(f => contrast(c, f) >= need);
  /** `want`, or the nearest of `from` that reads on every field; black or white when none does */
  function readable(want, fields, need, from) {
    if (clear(want, fields, need)) return want;
    const near = from.filter(c => clear(c, fields, need)).sort((a, b) => far(want, a) - far(want, b))[0];
    return near || (clear('#000000', fields, need) || contrast('#000000', fields[0]) >= contrast('#ffffff', fields[0]) ? '#000000' : '#ffffff');
  }

  /** the suite's colour roles out of the nine slots (the table is in THEMES.md). night: always a dark ground */
  function roles(s, night = false) {
    const all = SLOTS.map(k => s[k]), c = s.background;
    const ink = readable(s.f_high, [c], 4.5, all), soft = readable(s.f_med, [c], 4.5, all);
    if (night && lum(c) > lum(ink)) return roles({ ...s, background: ink, f_high: c, f_med: s.b_low, b_low: s.f_med, f_inv: s.b_inv, b_inv: s.f_inv });
    const a = [1, 0.5, 0.25, 0.125, 0].map(t => mix(c, s.b_low, t)).find(f => clear(ink, [f], 4.5) && clear(soft, [f], 4.5));
    const b = mix(c, a, 0.5), fields = [a, b, c], own = [...all, ink];
    const accent = [s.b_inv, s.b_med, s.b_high, s.f_low, s.f_med].find(x => clear(x, fields, 3)) || ink;
    const pick = list => list.find(x => clear(x, fields, 4.5)) || ink;
    return {
      dark: lum(c) < lum(ink), a, b, c, ink, soft, dim: readable(s.f_low, fields, 3, own), accent,
      onAccent: readable(s.f_inv, [accent], 4.5, all), signal: readable(accent, fields, 4.5, own),
      bad: pick(['#e5484d', '#ff8a80', '#b8232a', '#7a0c0c']), good: pick(['#62b77a', '#a6e3b0', '#1c6f3c', '#0b3d1c']),
    };
  }
  /** type on any ground, from the theme's own slots */
  const on = (s, ground) => readable(s.f_inv, [ground], 4.5, SLOTS.map(k => s[k]));
  /** a ground a little towards `colour`, only as far as the types on it still read */
  const tint = (ground, colour, types, t = 0.2) => [t, t / 2, t / 4].map(k => mix(ground, colour, k)).find(g => types.every(x => contrast(x, g) >= 4.5)) || ground;
  const alpha = (h, a) => `rgba(${rgb(h).join(', ')}, ${a})`;

  /* ---------- the chosen theme, in step with the shared file */
  const T = {
    SLOTS, names: Object.keys(BUNDLED), parse, svg, bundled, nameOf, contrast, roles, on, tint, alpha, mix,
    current: null,                                       // nine colours, or null: the app's own look
    /** text: the shared file as the shell read it. save(svg | ''): hand it to the shell. change(): repaint. bad(): not a theme */
    start({ text, save, change, bad }) {
      const set = (s, keep) => { if (JSON.stringify(s) === JSON.stringify(T.current)) return; T.current = s; if (keep) save(s ? svg(s) : ''); change(); };
      T.got = t => set(parse(t), false);                 // the shell calls this when the window gets focus
      T.choose = name => set(bundled(name), true);       // a bundled name; anything else is the app's own look
      T.read = async file => { const s = file.size <= LIMIT ? parse(await file.text()) : null; if (s) set(s, true); else bad && bad(); };
      T.current = parse(text);
      addEventListener('dragover', e => { if (!e.defaultPrevented && [...e.dataTransfer.types].includes('Files')) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
      addEventListener('drop', e => {
        const f = e.dataTransfer && e.dataTransfer.files[0]; if (e.defaultPrevented || !f) return;
        e.preventDefault(); if (/\.(svg|json)$/i.test(f.name)) T.read(f);
      });
    },
    /** the options of a settings row's select: the app's own look first */
    options: own => ['', ...T.names, ...(T.name() === 'your own' ? ['your own'] : [])].map(n => `<option value="${n}"${n === T.name() ? ' selected' : ''}>${n || own}</option>`).join(''),
    /** the name to show in a settings row: a bundled one, 'your own', or '' for the app's own look */
    name: () => T.current ? nameOf(T.current) || 'your own' : '',
  };
  return T;
})();
