// Odd places to ship to, simulated (nothing here talks to a real device):
//   a Kindle's KUAL menu (menu.json), a macOS screen saver bundle (Info.plist), and an old Android
//   tablet driven over adb. No DOM.

// ------------------------------------------------------------------ JSON that says where it went wrong

/** JSON.parse, but errors come back with a line and a kind explanation */
export function parseJson(text) {
  const s = String(text); let i = 0, comma = 0;
  const lineAt = p => s.slice(0, p).split('\n').length;
  const fail = (m, p = i) => { throw Object.assign(new Error(m), { line: lineAt(p) }); };
  const ws = () => { while (i < s.length && /\s/.test(s[i])) i++; };
  function value() {
    ws();
    const c = s[i];
    if (c === '{') return obj();
    if (c === '[') return arr();
    if (c === '"') return str();
    if (c === "'") fail('JSON only takes "double quotes" (\' single quotes aren\'t allowed)');
    const m = /^-?\d+(\.\d+)?([eE][+-]?\d+)?|^true|^false|^null/.exec(s.slice(i));
    if (!m) fail(i >= s.length ? 'the file ends too soon: is a } or ] missing at the end?' : `I can't read "${s.slice(i, i + 12).split('\n')[0]}": text needs "double quotes"`);
    i += m[0].length;
    return JSON.parse(m[0]);
  }
  function str() {
    const start = i; i++;
    while (i < s.length && s[i] !== '"') { if (s[i] === '\n') fail('a "string" runs past the end of its line: is its closing " missing?', start); if (s[i] === '\\') i++; i++; }
    if (i >= s.length) fail('a "string" is never closed', start);
    i++;
    return JSON.parse(s.slice(start, i));
  }
  function obj() {
    const o = {}; i++; ws();
    if (s[i] === '}') { i++; return o; }
    for (;;) {
      ws();
      if (s[i] === '}') fail('a comma before } : JSON doesn\'t allow a trailing comma (delete the last ,)', comma);
      if (s[i] !== '"') fail(s[i] === "'" ? 'keys take "double quotes" in JSON' : `a key here should be in "double quotes", like "name"`);
      const k = str(); ws();
      if (s[i] !== ':') fail(`after "${k}" comes a colon :`);
      i++; o[k] = value(); ws();
      if (s[i] === ',') { comma = i; i++; continue; }
      if (s[i] === '}') { i++; return o; }
      fail(i >= s.length ? 'the file ends before this { is closed with }' : 'a comma , is missing between two entries (or a } to close this one)');
    }
  }
  function arr() {
    const a = []; i++; ws();
    if (s[i] === ']') { i++; return a; }
    for (;;) {
      ws();
      if (s[i] === ']') fail('a comma before ] : JSON doesn\'t allow a trailing comma (delete the last ,)', comma);
      a.push(value()); ws();
      if (s[i] === ',') { comma = i; i++; continue; }
      if (s[i] === ']') { i++; return a; }
      fail(i >= s.length ? 'the file ends before this [ is closed with ]' : 'a comma , is missing between two list items (or a ] to close the list)');
    }
  }
  const v = value(); ws();
  if (i < s.length) fail('there\'s more after the end of the JSON');
  return v;
}

// ------------------------------------------------------------------ KUAL: a launcher menu on a jailbroken Kindle

export const WAKECLOCK = { folder: 'extensions/wakeclock', files: ['config.xml', 'menu.json', 'bin/install.sh', 'bin/resume.sh', 'bin/uninstall.sh', 'bin/clock.sh', 'res/ascii.txt'] };

export function checkKual(text, ext = WAKECLOCK) {
  let menu;
  try { menu = parseJson(text); } catch (e) { return { ok: false, error: e.message, line: e.line, problems: [] }; }
  const P = [], src = String(text).split('\n');
  const lineOf = needle => { const k = src.findIndex(l => l.includes(needle)); return k < 0 ? 1 : k + 1; };
  if (!menu || typeof menu !== 'object' || !Array.isArray(menu.items)) return { ok: false, error: 'KUAL reads { "items": [ ... ] } — a map with an "items" list', line: 1, problems: [] };
  let leaves = 0;
  const walk = (items, depth, path) => items.forEach((it, k) => {
    const where = `${path}item ${k + 1}`;
    if (!it || typeof it !== 'object') { P.push([1, `${where} should be a { } with a "name"`]); return; }
    if (typeof it.name !== 'string' || !it.name.trim()) P.push([lineOf('"items"'), `${where} has no "name": what should the menu say?`]);
    if ('priority' in it && typeof it.priority !== 'number') P.push([lineOf(`"priority": ${JSON.stringify(it.priority)}`), `"priority" is a number (lower comes first), not ${JSON.stringify(it.priority)}`]);
    if (Array.isArray(it.items)) { if (depth > 3) P.push([lineOf(it.name), 'menus deeper than four levels are hard to use on a Kindle']); walk(it.items, depth + 1, `${it.name || where} → `); return; }
    if ('items' in it) { P.push([lineOf(it.name || '"items"'), `"items" under ${it.name || where} should be a [ list ]`]); return; }
    leaves++;
    if (typeof it.action !== 'string') { P.push([lineOf(it.name || where), `${it.name || where} does nothing: give it an "action" (a script in the extension, like "bin/install.sh")`]); return; }
    const a = it.action.replace(/^\.\//, '');
    if (!ext.files.includes(a)) P.push([lineOf(it.action), `"${it.action}" isn't in ${ext.folder}/ (it has ${ext.files.filter(f => f.endsWith('.sh')).join(', ')})`]);
    if ('exitmenu' in it && typeof it.exitmenu !== 'boolean') P.push([lineOf('exitmenu'), '"exitmenu" is true or false (no quotes)']);
  });
  walk(menu.items, 0, '');
  if (!leaves && !P.length) P.push([1, 'the menu has no entries that do anything yet']);
  P.sort((a, b) => a[0] - b[0]);
  return { ok: !P.length, menu, problems: P, leaves };
}
/** the menu as KUAL draws it: sorted by priority, then name */
export function kualRows(menu) {
  const rows = [];
  const walk = (items, d) => items.slice().sort((a, b) => (a.priority ?? 0) - (b.priority ?? 0) || String(a.name).localeCompare(String(b.name)))
    .forEach(it => { rows.push({ depth: d, name: String(it.name ?? '?'), action: it.action, sub: Array.isArray(it.items) }); if (Array.isArray(it.items)) walk(it.items, d + 1); });
  if (menu && Array.isArray(menu.items)) walk(menu.items, 0);
  return rows;
}

// ------------------------------------------------------------------ Info.plist: the label on a macOS bundle

export function parsePlist(text) {
  const s = String(text);
  const toks = []; const re = /<(\/?)([A-Za-z!?][\w!?-]*)([^>]*?)(\/?)>|([^<]+)/g; let m;
  while ((m = re.exec(s))) {
    const line = s.slice(0, m.index).split('\n').length;
    if (m[5] != null) { if (m[5].trim()) toks.push({ text: m[5], line }); continue; }
    const name = m[2];
    if (name.startsWith('?') || name.startsWith('!')) continue;
    toks.push({ tag: name, close: !!m[1], empty: !!m[4] || /\/$/.test(m[3]), line });
  }
  let p = 0;
  const fail = (m2, line) => { throw Object.assign(new Error(m2), { line }); };
  const expectClose = (name, line) => { const t = toks[p++]; if (!t || !t.close || t.tag !== name) fail(`<${name}> is opened here but closed with ${t ? (t.close ? `</${t.tag}>` : `<${t.tag || 'text'}>`) : 'nothing'}`, t ? t.line : line); };
  function value() {
    const t = toks[p++];
    if (!t) fail('the file ends too soon', s.split('\n').length);
    if (t.text != null) fail(`text "${t.text.trim().slice(0, 20)}" outside a tag`, t.line);
    if (t.close) fail(`</${t.tag}> closes something that was never opened`, t.line);
    if (t.tag === 'true' || t.tag === 'false') { if (!t.empty) expectClose(t.tag, t.line); return t.tag === 'true'; }
    if (t.tag === 'string' || t.tag === 'integer' || t.tag === 'real' || t.tag === 'date' || t.tag === 'data') {
      if (t.empty) return t.tag === 'string' ? '' : 0;
      let v = '';
      if (toks[p] && toks[p].text != null) v = toks[p++].text;
      expectClose(t.tag, t.line);
      v = v.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
      return t.tag === 'integer' || t.tag === 'real' ? +v : v;
    }
    if (t.tag === 'array') { const a = []; if (t.empty) return a; while (toks[p] && !(toks[p].close && toks[p].tag === 'array')) a.push(value()); expectClose('array', t.line); return a; }
    if (t.tag === 'dict') {
      const o = {}, lines = {};
      if (t.empty) return o;
      while (toks[p] && !(toks[p].close && toks[p].tag === 'dict')) {
        const k = toks[p++];
        if (k.tag !== 'key' || k.close) fail(`inside <dict>, each value comes after a <key>name</key> (found ${k.tag ? '<' + k.tag + '>' : 'text'})`, k.line);
        const kt = toks[p++];
        if (!kt || kt.text == null) fail('<key></key> is empty', k.line);
        expectClose('key', k.line);
        lines[kt.text.trim()] = k.line;
        o[kt.text.trim()] = value();
      }
      expectClose('dict', t.line);
      Object.defineProperty(o, '__lines', { value: lines });
      return o;
    }
    if (t.tag === 'plist') { const v = value(); expectClose('plist', t.line); return v; }
    fail(`<${t.tag}> isn't a plist tag (dict key string integer true false array)`, t.line);
  }
  try {
    const v = value();
    if (p < toks.length) fail('there\'s more after </plist>', toks[p].line);
    return { ok: true, value: v };
  } catch (e) { if (e.line == null) throw e; return { ok: false, error: e.message, line: e.line }; }
}

export const DRIFT = { bundle: 'Drift.saver', binary: 'Drift', view: 'DriftView', files: ['Contents/Info.plist', 'Contents/MacOS/Drift', 'Contents/Resources/thumbnail.png', 'Contents/_CodeSignature/CodeResources'] };

export function checkSaver(text, b = DRIFT) {
  const r = parsePlist(text);
  if (!r.ok) return { ok: false, error: r.error, line: r.line, problems: [] };
  const d = r.value, P = [];
  if (!d || typeof d !== 'object' || Array.isArray(d)) return { ok: false, error: 'an Info.plist is one <dict> inside <plist>', line: 1, problems: [] };
  const L = k => (d.__lines && d.__lines[k]) || 1;
  const want = (k, test, msg) => { if (!(k in d)) P.push([1, `${k} is missing: ${msg}`]); else if (!test(d[k])) P.push([L(k), `${k}: ${msg}`]); };
  want('CFBundleExecutable', v => v === b.binary, `the program's file name in Contents/MacOS, here "${b.binary}"`);
  want('CFBundleIdentifier', v => /^[a-z0-9-]+(\.[A-Za-z0-9-]+){2,}$/.test(v), 'a reverse domain name, unique to this bundle, like "com.you.drift"');
  want('CFBundlePackageType', v => v === 'BNDL', 'a screen saver is a loadable bundle: "BNDL" (an app would be APPL)');
  want('NSPrincipalClass', v => v === b.view, `the class System Settings creates: the ScreenSaverView subclass in the code, here "${b.view}"`);
  want('CFBundleShortVersionString', v => /^\d+\.\d+\.\d+$/.test(String(v)), 'the version people see, like "1.0.0"');
  want('CFBundleVersion', v => String(v).length > 0, 'the build number, like "1" (goes up every build)');
  want('CFBundleName', v => typeof v === 'string' && v.length > 0, 'the name to show, like "Drift"');
  P.sort((a, c) => a[0] - c[0]);
  return { ok: !P.length, plist: d, problems: P };
}

// ------------------------------------------------------------------ adb: an old Fire tablet on a USB cable

export const APKS = {
  'UNIQLO-SCREENSAVER-android.apk': { package: 'com.femi.uniqlo', label: 'UNIQLO SCREENSAVER', minSdk: 19, sig: 'your-key', activity: '.MainActivity', version: '1.0', mb: 4.1 },
  'uniqlo-modern.apk': { package: 'com.femi.uniqlo', label: 'UNIQLO SCREENSAVER', minSdk: 24, sig: 'your-key', activity: '.MainActivity', version: '1.0', mb: 9.8 },
};
export const LOCAL = { 'media/': 'uniqlock/ calendar/ wakeup/ (about 750 MB)' };

export function tablet() {
  return {
    serial: 'G0K0H40435140JKE', model: 'KFSOWI', api: 19, os: 'Fire OS 4.5.5.3 (Android 4.4.3)',
    packages: { 'com.amazon.kindle': { sig: 'amazon' }, 'com.amazon.firelauncher': { sig: 'amazon' },
      'com.femi.uniqlo': { sig: 'old-debug-key', version: '0.9', activity: '.MainActivity', label: 'UNIQLO (old test build)' } },
    files: { '/sdcard/': true, '/sdcard/Download/': true },
    settings: { global: { stay_on_while_plugged_in: '0', wifi_sleep_policy: '0' }, system: { screen_off_timeout: '120000' }, secure: {} },
    foreground: 'com.amazon.firelauncher', awake: false, log: [],
  };
}

const SETTING_NS = ['global', 'system', 'secure'];
const KNOWN_SETTINGS = { global: ['stay_on_while_plugged_in', 'wifi_sleep_policy', 'auto_time', 'auto_time_zone'], system: ['screen_off_timeout', 'screen_brightness'], secure: ['immersive_mode_confirmations'] };

export function runAdb(t, text) {
  const out = [];
  const src = String(text).split('\n');
  for (let n = 0; n < src.length; n++) {
    const line = src[n].trim();
    if (!line || line.startsWith('#')) continue;
    const a = line.split(/\s+/);
    out.push('$ ' + line);
    const fail = m => ({ ok: false, output: out.join('\n'), error: m, line: n + 1 });
    if (a[0] !== 'adb') return fail(a[0] === 'fastboot' ? 'this lesson never flashes anything: adb only installs and sets things, and everything it does can be undone' : `zsh: command not found: ${a[0]} (here every line starts with adb)`);
    const [, cmd, ...rest] = a;
    if (cmd === 'devices') { out.push('List of devices attached', `${t.serial}\tdevice`); continue; }
    if (cmd === 'install') {
      const f = rest.filter(x => !x.startsWith('-'))[0], replace = rest.includes('-r');
      const apk = APKS[f];
      if (!apk) return fail(`adb: failed to stat ${f}: No such file or directory\n(on this computer: ${Object.keys(APKS).join(', ')})`);
      out.push(`Performing Push Install`, `${f}: 1 file pushed. ${apk.mb} MB/s`, `\tpkg: /data/local/tmp/${f}`);
      if (apk.minSdk > t.api) return fail(`Failure [INSTALL_FAILED_OLDER_SDK]\n(this APK wants Android API ${apk.minSdk} or newer; the tablet has API ${t.api}, Android 4.4)`);
      const have = t.packages[apk.package];
      if (have && !replace) return fail('Failure [INSTALL_FAILED_ALREADY_EXISTS]\n(it\'s installed already: -r replaces it)');
      if (have && have.sig !== apk.sig) return fail(`Failure [INSTALL_FAILED_UPDATE_INCOMPATIBLE]\n(the copy on the tablet was signed with a different key (${have.sig}); Android only lets the same key update an app. Uninstall the old one first: adb uninstall ${apk.package})`);
      t.packages[apk.package] = { sig: apk.sig, version: apk.version, activity: apk.activity, label: apk.label };
      out.push('Success');
      continue;
    }
    if (cmd === 'uninstall') {
      const p = rest[0];
      if (!t.packages[p]) return fail('Failure [DELETE_FAILED_INTERNAL_ERROR]\n(nothing called ' + p + ' is installed)');
      if (t.packages[p].sig === 'amazon') return fail('Failure [DELETE_FAILED_INTERNAL_ERROR]\n(that\'s part of Fire OS: leave it be)');
      delete t.packages[p]; if (t.foreground === p) t.foreground = 'com.amazon.firelauncher';
      out.push('Success'); continue;
    }
    if (cmd === 'push') {
      const [from, to] = rest;
      if (!LOCAL[from] && !APKS[from]) return fail(`adb: error: cannot stat '${from}': No such file or directory`);
      if (!to || !to.startsWith('/sdcard')) return fail(`adb: error: failed to copy '${from}' to '${to || ''}': Permission denied\n(without root, adb can write to /sdcard/ and below)`);
      const dest = to.replace(/\/?$/, '/') + from.replace(/\/$/, '') + (from.endsWith('/') ? '/' : '');
      t.files[dest] = true;
      out.push(`${from}: 412 files pushed. 31.2 MB/s (786432000 bytes in 24.0s)`);
      continue;
    }
    if (cmd === 'reboot') return fail('not in this lesson: a reboot would take the tablet away for a minute');
    if (cmd !== 'shell') return fail(`adb: unknown command ${cmd}\n(this lesson uses: devices, install, uninstall, push, shell)`);
    const [sc, ...sa] = rest;
    if (!sc) return fail('an interactive shell on the tablet: not in a script. Put the command after adb shell');
    if (sc === 'getprop') { const k = sa[0]; out.push({ 'ro.build.version.sdk': String(t.api), 'ro.product.model': t.model, 'ro.build.version.release': '4.4.3' }[k] ?? ''); continue; }
    if (sc === 'settings') {
      const [op, ns, key, val] = sa;
      if (!SETTING_NS.includes(ns)) return fail(`Invalid namespace '${ns}' (it's global, system or secure)`);
      if (op === 'get') { out.push(t.settings[ns][key] ?? 'null'); continue; }
      if (op !== 'put' || !key || val == null) return fail('usage: settings put global|system|secure NAME VALUE');
      if (!KNOWN_SETTINGS[ns].includes(key)) out.push(`(the tablet stores ${ns}/${key}, but nothing on Fire OS reads it)`);
      t.settings[ns][key] = val; continue;
    }
    if (sc === 'pm' && sa[0] === 'list' && sa[1] === 'packages') { out.push(...Object.keys(t.packages).sort().map(p => 'package:' + p)); continue; }
    if (sc === 'am' && sa[0] === 'start') {
      const comp = sa[sa.indexOf('-n') + 1] || '';
      const [pkg, act] = comp.split('/');
      if (!t.packages[pkg]) return fail(`Error: Activity class {${comp}} does not exist.\n(is ${pkg} installed? adb shell pm list packages)`);
      if (act !== t.packages[pkg].activity && act !== pkg + t.packages[pkg].activity) return fail(`Error: Activity class {${comp}} does not exist.\n(the app's activity is ${t.packages[pkg].activity})`);
      out.push(`Starting: Intent { cmp=${comp} }`);
      t.foreground = pkg; t.awake = true; continue;
    }
    if (sc === 'input' && sa[0] === 'keyevent') { if (/WAKEUP|POWER|26|224/.test(sa[1] || '')) t.awake = true; if (/HOME|^3$/.test(sa[1] || '')) t.foreground = 'com.amazon.firelauncher'; continue; }
    if (sc === 'mkdir') { const d = sa.filter(x => !x.startsWith('-'))[0]; if (!d || !d.startsWith('/sdcard')) return fail(`mkdir failed for ${d}, Permission denied`); t.files[d.replace(/\/?$/, '/')] = true; continue; }
    if (sc === 'ls') { const d = (sa[0] || '/sdcard/').replace(/\/?$/, '/'); out.push(Object.keys(t.files).filter(f => f.startsWith(d) && f !== d).map(f => f.slice(d.length).split('/')[0]).filter((x, k, l) => x && l.indexOf(x) === k).join('\n')); continue; }
    return fail(`/system/bin/sh: ${sc}: not found (this lesson's tablet knows settings, pm, am, input, getprop, mkdir, ls)`);
  }
  return { ok: true, output: out.join('\n') };
}
