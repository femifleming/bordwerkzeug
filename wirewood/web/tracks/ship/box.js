// Three pretend computers for the packaging lessons, and the friend who downloads what you made.
// No DOM, nothing is signed, sent or installed for real.
//
//   runBox(code, step)       a pretend Terminal with a folder tree: cp, mkdir, echo >, chmod, plus
//     macOS    codesign, spctl, xattr, ditto, unzip, xcrun notarytool / stapler, lipo, cmake (a JUCE build)
//     Linux    dpkg-deb, appimagetool
//   then a friend gets step.box.ship from a browser and opens it: -> r.friend { verdict, dialog, ... }
//   runInno(code, step)      an Inno Setup script, compiled and installed on a pretend PC -> r.pc
//
// Code signing is modelled the way it works: a signature seals a list of every file in the bundle,
// nested code has to be signed first, a notarisation ticket belongs to one exact signature.
import { words } from './git.js';
import { sha256 } from './sha.js';
import { parsePlist } from './devices.js';

class Fail extends Error {}
const fail = m => { throw new Fail(m); };
const HOME = '/Users/you/glimmer/';
const BUNDLE = /\.(app|vst3|component|clap|framework|saver|lv2|AppDir)$/;
export const DEV_ID = 'Developer ID Application: You (TEAM123456)';

// ------------------------------------------------------------------ a folder tree

export function tree(files = {}) {
  const S = { fs: {}, dirs: new Set(), quar: new Set(), mac: { identities: [], profiles: [], tickets: new Set(), notary: {}, n: 0 }, exits: [] };
  for (const [p, v] of Object.entries(files)) S.fs[p] = typeof v === 'string' ? { text: v } : { text: '', ...v };
  return S;
}
const norm = p => String(p).replace(/^\.\//, '').replace(/\/+$/, '');
const under = (S, d) => Object.keys(S.fs).filter(p => p.startsWith(d + '/'));
const isDir = (S, p) => S.dirs.has(p) || Object.keys(S.fs).some(f => f.startsWith(p + '/'));
const exists = (S, p) => S.fs[p] != null || isDir(S, p);
const copyNode = n => JSON.parse(JSON.stringify(n));
function copyTree(S, from, to, T = S) {
  if (S.fs[from]) { T.fs[to] = copyNode(S.fs[from]); return 1; }
  let n = 0;
  for (const p of under(S, from)) { T.fs[to + p.slice(from.length)] = copyNode(S.fs[p]); n++; }
  for (const d of S.dirs) if (d === from || d.startsWith(from + '/')) T.dirs.add(to + d.slice(from.length));
  T.dirs.add(to);
  return n;
}
function removeTree(S, p) { delete S.fs[p]; for (const f of under(S, p)) delete S.fs[f]; for (const d of [...S.dirs]) if (d === p || d.startsWith(p + '/')) S.dirs.delete(d); }
/** the tree as lines for drawing: [{ path, name, depth, dir, node }] */
export function listing(S, root = '', maxDepth = 9) {
  const seen = new Set(), rows = [];
  const all = [...Object.keys(S.fs), ...S.dirs].filter(p => !root || p === root || p.startsWith(root + '/')).sort();
  for (const p of all) {
    const parts = p.split('/');
    for (let i = 1; i <= parts.length; i++) {
      const q = parts.slice(0, i).join('/');
      if (seen.has(q) || i > maxDepth) continue;
      seen.add(q);
      rows.push({ path: q, name: parts[i - 1], depth: i - 1, dir: !S.fs[q], node: S.fs[q] || null });
    }
  }
  return rows;
}

// ------------------------------------------------------------------ macOS: signatures

const SIGFILE = '/Contents/_CodeSignature/CodeResources', TICKET = '/Contents/CodeResources';
const isMacho = n => !!(n && n.macho);
function mainExe(S, b) { return under(S, b + '/Contents/MacOS').find(p => isMacho(S.fs[p])) || null; }
/** code inside a bundle that needs its own signature: libraries and helper programs outside Contents/MacOS */
function nested(S, b) { const main = mainExe(S, b); return under(S, b).filter(p => isMacho(S.fs[p]) && p !== main); }
const sigOf = (S, p) => (S.fs[p] && S.fs[p].macho ? S.fs[p].sig || null : (S.fs[p + SIGFILE] || {}).sig || null);
function sealOf(S, b) {
  const seal = {};
  for (const p of under(S, b)) {
    const rel = p.slice(b.length + 1);
    if (rel.startsWith('Contents/_CodeSignature/') || rel === 'Contents/CodeResources') continue;
    const n = S.fs[p];
    seal[rel] = sha256(n.text + '|' + (n.macho ? n.macho.archs.join(',') : '') + '|' + (n.sig && p !== mainExe(S, b) ? n.sig.id : '')).slice(0, 16);
  }
  return seal;
}
/** is this signature still true? -> { ok, state: 'unsigned' | 'broken' | 'ok', lines } */
export function verify(S, p, deep = true) {
  const sig = sigOf(S, p);
  if (!sig) return { ok: false, state: 'unsigned', lines: [`${p}: code object is not signed at all`] };
  if (isMacho(S.fs[p])) return { ok: true, state: 'ok', lines: [`${p}: valid on disk`], sig };
  const now = sealOf(S, p), was = sig.seal;
  for (const k of Object.keys({ ...now, ...was })) if (now[k] !== was[k])
    return { ok: false, state: 'broken', sig, lines: [`${p}: a sealed resource is missing or invalid`, `file ${was[k] == null ? 'added' : now[k] == null ? 'missing' : 'modified'}: ${HOME}${p}/${k}`] };
  if (deep) for (const n of nested(S, p)) if (!sigOf(S, n)) return { ok: false, state: 'broken', sig, lines: [`${p}: code object is not signed at all`, `In subcomponent: ${HOME}${n}`] };
  return { ok: true, state: 'ok', sig, lines: [`${p}: valid on disk`, `${p}: satisfies its Designated Requirement`] };
}
function makeSig(o, extra) {
  const core = { identity: o.identity, adhoc: o.identity === '-', team: o.identity === '-' ? null : (/\((\w+)\)$/.exec(o.identity) || [])[1] || null, runtime: !!o.runtime, timestamp: !!o.timestamp && o.identity !== '-', ents: o.ents || {} };
  return { ...core, ...extra, id: sha256(JSON.stringify([core, extra])).slice(0, 40) };
}
function signOne(S, p, o) {
  if (!exists(S, p)) fail(`${p}: No such file or directory`);
  if (isMacho(S.fs[p])) { if (S.fs[p].sig && !o.force) fail(`${p}: is already signed`); const had = !!S.fs[p].sig; S.fs[p].sig = makeSig(o, { archs: S.fs[p].macho.archs }); return had ? `${p}: replacing existing signature` : ''; }
  if (!BUNDLE.test(p) || !mainExe(S, p)) fail(`${p}: bundle format unrecognized, invalid, or unsuitable`);
  const out = [];
  for (const n of nested(S, p)) {
    if (o.deep) { const r = signOne(S, n, { ...o, ents: {}, force: true }); if (r) out.push(r); }
    else if (!sigOf(S, n)) fail(`${p}: code object is not signed at all\nIn subcomponent: ${HOME}${n}`);
  }
  const had = !!sigOf(S, p);
  if (had && !o.force) fail(`${p}: is already signed`);
  const main = mainExe(S, p);
  S.fs[main].sig = makeSig(o, { archs: S.fs[main].macho.archs });
  delete S.fs[p + SIGFILE]; delete S.fs[p + TICKET];
  S.fs[p + SIGFILE] = { text: '(the seal: a list of every file here and its hash)', sig: makeSig(o, { seal: sealOf(S, p) }) };
  if (had) out.push(`${p}: replacing existing signature`);
  return out.join('\n');
}
function describe(S, p, verbose) {
  const sig = sigOf(S, p);
  if (!sig) return `${p}: code object is not signed at all`;
  const exe = isMacho(S.fs[p]) ? p : mainExe(S, p), archs = S.fs[exe].macho.archs;
  const fl = [sig.adhoc ? 'adhoc' : null, sig.runtime ? 'runtime' : null].filter(Boolean), num = (sig.adhoc ? 2 : 0) + (sig.runtime ? 0x10000 : 0);
  const info = (S.fs[p + '/Contents/Info.plist'] || {}).text || '', id = (/<key>CFBundleIdentifier<\/key>\s*<string>([^<]*)/.exec(info) || [])[1] || exe.split('/').pop();
  const out = [`Executable=${HOME}${exe}`, `Identifier=${id}`, `Format=${isMacho(S.fs[p]) ? '' : 'app bundle with '}Mach-O ${archs.length > 1 ? `universal (${archs.join(' ')})` : `thin (${archs[0]})`}`,
    `CodeDirectory v=${sig.runtime ? 20500 : 20400} size=${700 + id.length} flags=0x${num.toString(16)}(${fl.join(',') || 'none'}) hashes=13+7 location=embedded`];
  if (sig.adhoc) out.push('Signature=adhoc');
  else if (verbose) out.push(`Authority=${sig.identity}`, 'Authority=Developer ID Certification Authority', 'Authority=Apple Root CA', sig.timestamp ? 'Timestamp=4 Dec 2026 at 10:12:44' : 'Signed Time=4 Dec 2026 at 10:12:44');
  out.push(`TeamIdentifier=${sig.team || 'not set'}`);
  if (sig.runtime) out.push('Runtime Version=15.0.0');
  if (!isMacho(S.fs[p])) out.push(`Sealed Resources version=2 rules=13 files=${Object.keys(sig.seal).length}`);
  return out.join('\n');
}
/** how Gatekeeper sees a bundle -> 'broken' | 'unsigned' | 'adhoc' | 'devid' | 'notarized' */
export function standing(S, p) {
  const v = verify(S, p);
  if (v.state === 'unsigned') return 'unsigned';
  if (!v.ok) return 'broken';
  if (v.sig.adhoc) return 'adhoc';
  return S.mac.tickets.has(v.sig.id) ? 'notarized' : 'devid';
}
export const stapled = (S, p) => { const t = S.fs[p + TICKET], sig = sigOf(S, p); return !!(t && sig && t.text.includes(sig.id)); };

/** what Apple's notary service says about everything inside a zip */
function notarize(S, zipPath) {
  const z = S.fs[zipPath], Z = { fs: z.zip.fs, dirs: new Set(z.zip.dirs), mac: S.mac };
  const issues = [], tops = [...new Set(Object.keys(Z.fs).map(p => { const parts = p.split('/'); const i = parts.findIndex(x => BUNDLE.test(x)); return i >= 0 ? parts.slice(0, i + 1).join('/') : null; }).filter(Boolean))];
  const say = (path, message) => issues.push({ severity: 'error', code: null, path: `${zipPath}/${path}`, message, docUrl: null, architecture: 'arm64' });
  if (!tops.length) say('', 'The archive contains no code to notarize.');
  for (const b of tops) {
    const v = verify(Z, b, false);
    for (const code of [mainExe(Z, b), ...nested(Z, b)]) {
      const sig = Z.fs[code].sig, exe = code === mainExe(Z, b) || !/\.(dylib|so)$/.test(code);
      if (!sig || sig.adhoc) { say(code, 'The binary is not signed with a valid Developer ID certificate.'); if (sig && sig.adhoc) say(code, 'The signature does not include a secure timestamp.'); if (exe && !(sig && sig.runtime)) say(code, 'The executable does not have the hardened runtime enabled.'); continue; }
      if (!sig.timestamp) say(code, 'The signature does not include a secure timestamp.');
      if (exe && !sig.runtime) say(code, 'The executable does not have the hardened runtime enabled.');
      if (sig.ents['com.apple.security.get-task-allow']) say(code, 'The executable requests the com.apple.security.get-task-allow entitlement.');
    }
    if (v.state === 'broken' && !issues.length) say(mainExe(Z, b), 'The signature of the binary is invalid.');
  }
  return { issues, tops, sigs: tops.map(b => sigOf(Z, b)).filter(Boolean) };
}

/** double-click an app: what Gatekeeper and the system do -> { verdict, dialog, mic } */
export function gate(S, app, o = {}) {
  const name = app.split('/').pop().replace(/\.app$/, ''), st = standing(S, app), arch = o.arch || 'arm64', quarantined = S.quar.has(app);
  const R = { app, name, standing: st, stapled: stapled(S, app), quarantined, arch };
  const exe = mainExe(S, app);
  if (!exe) return { ...R, verdict: 'nothing', dialog: `${app} has no program in Contents/MacOS` };
  if (!S.fs[exe].macho.archs.includes(arch)) return { ...R, verdict: 'wrongarch', dialog: `You can’t open the application “${name}” because it’s not supported on this type of Mac.` };
  if (quarantined) {
    if (st === 'broken' || st === 'unsigned' || st === 'adhoc') return { ...R, verdict: 'damaged', dialog: `“${name}” is damaged and can’t be opened. You should move it to the Trash.` };
    if (st === 'devid' || (st === 'notarized' && !R.stapled && o.offline)) return { ...R, verdict: 'unverified', dialog: `“${name}” Not Opened\nApple could not verify “${name}” is free of malware that may harm your Mac or compromise your privacy.` };
  } else if (st === 'unsigned') return { ...R, verdict: 'killed', dialog: `zsh: killed     ${app}/Contents/MacOS/${name}\n(an Apple silicon Mac refuses to run code with no signature at all)` };
  const sig = sigOf(S, app), ents = (S.fs[exe].sig || sig).ents || {};
  R.mic = !(sig.runtime && !ents['com.apple.security.device.audio-input']);
  R.verdict = 'opens';
  R.dialog = quarantined ? `“${name}” is an app downloaded from the Internet. Are you sure you want to open it?\nApple checked it for malicious software and none was detected.` : `${name} opens.`;
  return R;
}
/** a friend's Mac: the zip arrives through a browser (so what comes out of it is quarantined), they double-click the app */
export function friendMac(S, ship, o = {}) {
  const z = S.fs[ship];
  if (!z || !z.zip) return { verdict: 'nothing', dialog: `${ship} isn't there to download (make it with ditto -c -k --keepParent Glimmer.app ${ship})` };
  const F = { fs: JSON.parse(JSON.stringify(z.zip.fs)), dirs: new Set(z.zip.dirs), mac: S.mac, quar: new Set() };
  const app = [...new Set(Object.keys(F.fs).map(p => (/^(.*?\.app)\//.exec(p) || [])[1]).filter(Boolean))][0];
  if (!app) return { verdict: 'nothing', dialog: `there is no .app inside ${ship}` };
  if (!o.cask) F.quar.add(app);
  return { ...gate(F, app, o), F };
}

// ------------------------------------------------------------------ Linux: a .deb and an AppImage

export function checkControl(text) {
  const f = {}, lines = {}; const problems = [], warnings = [];
  String(text || '').split('\n').forEach((l, i) => { const m = /^([A-Za-z-]+):\s*(.*)$/.exec(l); if (m) { f[m[1]] = m[2].trim(); lines[m[1]] = i + 1; } });
  const pkg = f.Package || '?';
  for (const k of ['Package', 'Version', 'Architecture']) if (!f[k]) problems.push(`dpkg-deb: error: parsing file 'pkg/DEBIAN/control' near line ${String(text || '').split('\n').length}${f.Package ? ` package '${pkg}'` : ''}:\n missing '${k}' field`);
  if (f.Package && !/^[a-z0-9][a-z0-9+.-]+$/.test(f.Package)) problems.push(`dpkg-deb: error: parsing file 'pkg/DEBIAN/control' near line ${lines.Package}:\n invalid package name in 'Package' field: must start with an alphanumeric character, and be lowercase letters, digits and + - .`);
  if (f.Version && !/^\d/.test(f.Version)) problems.push(`dpkg-deb: error: parsing file 'pkg/DEBIAN/control' near line ${lines.Version} package '${pkg}':\n 'Version' field value '${f.Version}': version number does not start with digit`);
  for (const k of ['Maintainer', 'Description']) if (!f[k]) warnings.push(`dpkg-deb: warning: parsing file 'pkg/DEBIAN/control' near line ${String(text || '').split('\n').length} package '${pkg}':\n missing '${k}' field`);
  return { fields: f, problems, warnings };
}
const LINUX_SCAN = {
  VST3: [/^\/usr\/(local\/)?lib\/vst3\/[^/]+\.vst3\/Contents\/x86_64-linux\/[^/]+\.so$/, 'VST3 hosts look in ~/.vst3, /usr/lib/vst3 and /usr/local/lib/vst3 for Name.vst3/Contents/x86_64-linux/Name.so'],
  LV2: [/^\/usr\/(local\/)?lib\/lv2\/[^/]+\.lv2\/manifest\.ttl$/, 'LV2 hosts look in ~/.lv2, /usr/lib/lv2 and /usr/local/lib/lv2 for Name.lv2/manifest.ttl'],
  CLAP: [/^\/usr\/(local\/)?lib\/clap\/[^/]+\.clap$/, 'CLAP hosts look in ~/.clap and /usr/lib/clap for Name.clap'],
  app: [/^\/usr\/(local\/)?bin\/[^/]+$/, 'a program on the PATH lives in /usr/bin'],
};
/** a friend's Ubuntu: sudo apt install ./the.deb, then a DAW scans for plug-ins */
export function friendLinux(S, ship) {
  const d = S.fs[ship];
  if (!d || !d.deb) return { verdict: 'nothing', dialog: `${ship} isn't there (dpkg-deb --build --root-owner-group pkg ${ship})` };
  const arch = d.deb.control.Architecture;
  if (arch !== 'amd64' && arch !== 'all') return { verdict: 'refused', installed: [], found: {}, dialog: `dpkg: error processing archive ${ship} (--install):\n package architecture (${arch}) does not match system (amd64)` };
  const installed = Object.keys(d.deb.files).map(p => '/' + p).sort(), found = {};
  for (const [k, [re]] of Object.entries(LINUX_SCAN)) found[k] = installed.some(p => re.test(p) && (k !== 'app' || d.deb.files[p.slice(1)].x));
  return { verdict: 'installed', installed, found, control: d.deb.control, dialog: `Setting up ${d.deb.control.Package} (${d.deb.control.Version}) ...` };
}
export const LINUX_HINT = Object.fromEntries(Object.entries(LINUX_SCAN).map(([k, v]) => [k, v[1]]));

// ------------------------------------------------------------------ the pretend Terminal

const MAC_BUILD = (archs, app = 'Glimmer') => ({
  [`build/${app}_artefacts/Release/Standalone/${app}.app/Contents/MacOS/${app}`]: { macho: { archs } },
  [`build/${app}_artefacts/Release/Standalone/${app}.app/Contents/Info.plist`]: { text: `<plist><dict><key>CFBundleIdentifier</key><string>com.you.${app.toLowerCase()}</string></dict></plist>` },
  [`build/${app}_artefacts/Release/Standalone/${app}.app/Contents/Resources/${app}.icns`]: { text: 'icon' },
  [`build/${app}_artefacts/Release/VST3/${app}.vst3/Contents/MacOS/${app}`]: { macho: { archs } },
  [`build/${app}_artefacts/Release/AU/${app}.component/Contents/MacOS/${app}`]: { macho: { archs } },
});

function command(S, a, raw) {
  const [cmd, ...args] = a;
  const pos = args.filter(x => !x.startsWith('-')), has = (...f) => f.some(x => args.includes(x));
  const need = p => { if (!exists(S, p)) fail(`${cmd}: ${p}: No such file or directory`); return p; };
  const redir = args.findIndex(x => x === '>' || x === '>>');
  switch (cmd) {
    case 'echo': case 'printf': {
      const text = (redir < 0 ? args : args.slice(0, redir)).join(' ').replace(/\\n/g, '\n') + (cmd === 'echo' ? '\n' : '');
      if (redir < 0) return text.replace(/\n$/, '');
      const f = norm(args[redir + 1] || ''); if (!f) fail('zsh: parse error near `\\n\'');
      if (isDir(S, f)) fail(`zsh: is a directory: ${f}`);
      const old = S.fs[f];
      S.fs[f] = { ...(old && args[redir] === '>>' ? old : {}), text: args[redir] === '>>' && old ? old.text + text : text };
      delete S.fs[f].sig; delete S.fs[f].macho;
      return '';
    }
    case 'cat': return pos.map(f => { f = norm(f); if (isDir(S, f)) fail(`cat: ${f}: Is a directory`); if (!S.fs[f]) fail(`cat: ${f}: No such file or directory`); return S.fs[f].macho ? '(a compiled program: not text)' : S.fs[f].zip ? '(a zip archive)' : S.fs[f].text.replace(/\n$/, ''); }).join('\n');
    case 'ls': case 'find': {
      const d = pos[0] ? norm(pos[0]) : '';
      if (d && !exists(S, d)) fail(`${cmd}: ${d}: No such file or directory`);
      if (cmd === 'find' && /-exec\s+xattr\s+-d\s+com\.apple\.quarantine/.test(raw)) { for (const q of [...S.quar]) if (q === d || q.startsWith(d + '/')) S.quar.delete(q); return ''; }
      if (cmd === 'find' || has('-R')) return listing(S, d).map(r => r.path + (r.dir ? '/' : '')).join('\n');
      const names = new Set(); for (const p of [...Object.keys(S.fs), ...S.dirs]) { if (d && !p.startsWith(d + '/')) continue; const rest = d ? p.slice(d.length + 1) : p; names.add(rest.split('/')[0] + (rest.includes('/') || S.dirs.has(p) ? '/' : '')); }
      return [...names].sort().join('\n');
    }
    case 'mkdir': for (const p of pos) { const d = norm(p); if (!has('-p') && !isDir(S, d.split('/').slice(0, -1).join('/')) && d.includes('/')) fail(`mkdir: ${d.split('/').slice(0, -1).join('/')}: No such file or directory\n(-p makes the folders on the way too)`); const parts = d.split('/'); for (let i = 1; i <= parts.length; i++) S.dirs.add(parts.slice(0, i).join('/')); } return '';
    case 'cp': case 'mv': case 'ditto': {
      if (cmd === 'ditto' && has('-c')) return zipUp(S, norm(pos[0] || ''), norm(pos[1] || ''), has('--keepParent'));
      if (pos.length < 2) fail(`usage: ${cmd} ${cmd === 'cp' ? '[-R] ' : ''}source target`);
      const dst = norm(pos[pos.length - 1]);
      for (const s0 of pos.slice(0, -1)) {
        const src = need(norm(s0));
        if (cmd === 'cp' && isDir(S, src) && !has('-R', '-r', '-a', '-Rp', '-rp')) fail(`cp: ${src} is a directory (not copied).\n(-R copies a folder and everything in it)`);
        const into = isDir(S, dst) && cmd !== 'ditto' ? dst + '/' + src.split('/').pop() : dst;
        if (!isDir(S, into.split('/').slice(0, -1).join('/')) && into.includes('/') && cmd !== 'ditto') fail(`${cmd}: ${into.split('/').slice(0, -1).join('/')}: No such file or directory`);
        copyTree(S, src, into);
        if (cmd === 'mv') removeTree(S, src);
      }
      return '';
    }
    case 'rm': for (const p of pos) { const f = need(norm(p)); if (isDir(S, f) && !args.some(x => /^-\w*r/i.test(x))) fail(`rm: ${f}: is a directory`); removeTree(S, f); } return '';
    case 'chmod': { if (!/^\+?[0-7x+a]+$/.test(args[0] || '')) fail('usage: chmod +x file'); for (const p of pos.slice(/^[0-7]+$/.test(args[0]) ? 1 : 0)) { const f = need(norm(p)); if (S.fs[f]) S.fs[f].x = /x|7|5/.test(args[0]); } return ''; }
    case 'touch': for (const p of pos) if (!exists(S, norm(p))) S.fs[norm(p)] = { text: '' }; return '';
    case 'zip': return zipUp(S, norm(pos[1] || ''), norm(pos[0] || ''), true);
    case 'unzip': {
      const z = S.fs[need(norm(pos[0] || ''))]; if (!z || !z.zip) fail(`unzip: cannot find zipfile directory in ${pos[0]}`);
      const d = args.includes('-d') ? norm(args[args.indexOf('-d') + 1]) + '/' : '';
      for (const [p, n] of Object.entries(z.zip.fs)) S.fs[d + p] = copyNode(n);
      return `Archive:  ${pos[0]}\n` + [...new Set(Object.keys(z.zip.fs).map(p => p.split('/')[0]))].map(x => `   creating: ${d}${x}/`).join('\n');
    }
    case 'codesign': return codesign(S, args);
    case 'spctl': {
      const p = need(norm(pos.filter(x => !['exec', 'install', 'open', 'execute'].includes(x)).pop() || '')), st = standing(S, p), sig = sigOf(S, p);
      if (st === 'broken') return verify(S, p).lines[0];
      if (st === 'notarized') return `${p}: accepted\nsource=Notarized Developer ID\norigin=${sig.identity}`;
      if (st === 'devid') return `${p}: rejected\nsource=Unnotarized Developer ID\norigin=${sig.identity}`;
      return `${p}: rejected${st === 'unsigned' ? '\nsource=no usable signature' : '\n(ad-hoc: sealed, but signed by nobody Gatekeeper knows)'}`;
    }
    case 'xattr': {
      const fl = args.filter(x => x.startsWith('-')).join(''), p = need(norm(pos[pos.length - 1] || ''));
      if (/c/.test(fl)) { S.quar.delete(p); return ''; }
      if (/d/.test(fl)) {
        if (pos[0] !== 'com.apple.quarantine') fail('usage: xattr -d com.apple.quarantine file');
        if (!S.quar.has(p)) fail(`xattr: ${p}: No such xattr: com.apple.quarantine`);
        S.quar.delete(p); return '';
      }
      return S.quar.has(p) ? (/l/.test(fl) ? 'com.apple.quarantine: 0083;6751a1b2;Safari;' : 'com.apple.quarantine') : '';
    }
    case 'xcrun': return xcrun(S, args);
    case 'lipo': {
      const f = need(norm(pos[pos.length - 1] || '')), n = S.fs[f];
      if (!n || !n.macho) fail(`fatal error: lipo: can't figure out the architecture type of: ${f}\n(lipo wants the program itself: Glimmer.app/Contents/MacOS/Glimmer, not the bundle folder)`);
      if (has('-archs')) return n.macho.archs.join(' ');
      return n.macho.archs.length > 1 ? `Architectures in the fat file: ${f} are: ${n.macho.archs.join(' ')} ` : `Non-fat file: ${f} is architecture: ${n.macho.archs[0]}`;
    }
    case 'file': return pos.map(p => { const f = need(norm(p)), n = S.fs[f]; return `${f}: ${!n ? 'directory' : n.macho ? (n.macho.archs.length > 1 ? `Mach-O universal binary with ${n.macho.archs.length} architectures: ${n.macho.archs.map(x => `[${x}]`).join(' ')}` : `Mach-O 64-bit executable ${n.macho.archs[0]}`) : n.elf ? 'ELF 64-bit LSB pie executable, x86-64' : n.zip ? 'Zip archive data' : 'ASCII text'}`; }).join('\n');
    case 'cmake': {
      if (/;/.test(raw.replace(/"[^"]*"|'[^']*'/g, ''))) fail(`zsh: command not found: ${raw.split(';').pop().trim().split(/\s/)[0]}\n(a bare ; ends a command in the shell: put the list in quotes, "arm64;x86_64")`);
      if (args.includes('--build')) {
        if (!S.configured) fail('Error: could not load cache\n(configure first: cmake -B build)');
        for (const [p, n] of Object.entries(MAC_BUILD(S.configured.archs))) S.fs[p] = copyNode({ text: '', ...n });
        // the linker on an Apple silicon Mac signs what it makes, ad hoc
        for (const p of Object.keys(S.fs)) if (p.startsWith('build/') && S.fs[p].macho) S.fs[p].sig = makeSig({ identity: '-' }, { archs: S.fs[p].macho.archs, linker: true });
        return `** BUILD SUCCEEDED **  (${S.configured.archs.join(' + ')})`;
      }
      const m = /-DCMAKE_OSX_ARCHITECTURES=(\S+)/.exec(args.join(' '));
      const archs = m ? m[1].split(';').filter(Boolean) : ['arm64'];
      for (const x of archs) if (!['arm64', 'x86_64'].includes(x)) fail(`CMake Error: unknown architecture "${x}" (a Mac is arm64, Apple silicon, or x86_64, Intel)`);
      S.configured = { archs: archs.includes('x86_64') && archs.includes('arm64') ? ['x86_64', 'arm64'] : archs };
      return `-- The CXX compiler identification is AppleClang 16.0.0\n-- Building for: ${S.configured.archs.join(', ')}\n-- Configuring done\n-- Build files have been written to: ${HOME}build`;
    }
    case 'dpkg-deb': {
      if (!has('--build', '-b')) fail('usage: dpkg-deb --build --root-owner-group <folder> [<out.deb>]');
      const dir = need(norm(pos[0] || '')), ctl = S.fs[dir + '/DEBIAN/control'];
      if (!ctl) fail(`dpkg-deb: error: failed to open package info file '${dir}/DEBIAN/control' for reading: No such file or directory`);
      const c = checkControl(ctl.text);
      if (c.problems.length) fail(c.problems[0].replace(/pkg\/DEBIAN/g, dir + '/DEBIAN'));
      const out = norm(pos[1] || `${dir}.deb`), files = {};
      for (const p of under(S, dir)) if (!p.startsWith(dir + '/DEBIAN/')) files[p.slice(dir.length + 1)] = copyNode(S.fs[p]);
      S.fs[out] = { text: '!<arch>\ndebian-binary', deb: { control: c.fields, files, warnings: c.warnings, rootOwned: has('--root-owner-group') } };
      return [...c.warnings.map(x => x.replace(/pkg\/DEBIAN/g, dir + '/DEBIAN')), `dpkg-deb: building package '${c.fields.Package}' in '${out}'.`].join('\n');
    }
    case 'appimagetool': {
      const dir = need(norm(pos[0] || '')), top = under(S, dir).filter(p => !p.slice(dir.length + 1).includes('/'));
      const run = S.fs[dir + '/AppRun'], desk = top.filter(p => p.endsWith('.desktop'));
      if (!run) fail(`AppRun not found in ${dir}: it's the first thing an AppImage starts`);
      if (!run.x) fail(`${dir}/AppRun is not executable (chmod +x ${dir}/AppRun)`);
      if (desk.length !== 1) fail(desk.length ? `more than one .desktop file at the top of ${dir}` : `Desktop file not found at the top of ${dir}: the desktop needs one to show a name and an icon`);
      const d = Object.fromEntries(S.fs[desk[0]].text.split('\n').map(l => /^(\w+)=(.*)$/.exec(l)).filter(Boolean).map(m => [m[1], m[2]]));
      for (const k of ['Name', 'Exec', 'Icon', 'Type', 'Categories']) if (!d[k]) fail(`${desk[0]}: no ${k}= line (a desktop file needs Name, Exec, Icon, Type=Application and Categories)`);
      if (!top.some(p => new RegExp(`/${d.Icon.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\.(png|svg)$`).test(p))) fail(`Icon=${d.Icon}, but there is no ${d.Icon}.png or ${d.Icon}.svg at the top of ${dir}`);
      const exe = S.fs[`${dir}/usr/bin/${d.Exec.split(' ')[0]}`];
      if (!exe) fail(`Exec=${d.Exec}, but there is no ${dir}/usr/bin/${d.Exec.split(' ')[0]}`);
      const out = norm(pos[1] || `${d.Name}-x86_64.AppImage`);
      S.fs[out] = { text: 'ELF + squashfs', elf: true, x: true, appimage: { name: d.Name, exec: d.Exec, files: under(S, dir).map(p => p.slice(dir.length + 1)) } };
      return `appimagetool, continuous build\nUsing architecture x86_64\n${HOME}${dir} should be packaged as ${out}\nSuccess\n\nPlease consider submitting your AppImage to AppImageHub, the crowd-sourced central directory of available AppImages.`;
    }
    case 'open': {
      const p = need(norm(pos[0] || ''));
      if (!/\.app$/.test(p)) fail(`open: ${p} isn't an app`);
      const g = gate(S, p, S.friend || {});
      S.opened = g;
      return (g.verdict === 'opens' ? '✓ ' : '✗ a dialog: ') + g.dialog;
    }
    case 'pwd': return HOME.slice(0, -1);
    case 'security': return has('find-identity') ? (S.mac.identities.map((x, i) => `  ${i + 1}) ${sha256(x).slice(0, 40).toUpperCase()} "${x}"`).join('\n') || '') + `\n     ${S.mac.identities.length} valid identities found` : '';
    default: fail(`zsh: command not found: ${cmd}` + (cmd === 'cd' ? '\n(this pretend Terminal has one folder: write paths from here)' : ''));
  }
}
function zipUp(S, src, out, keepParent) {
  if (!src || !out) fail('usage: ditto -c -k --keepParent Glimmer.app Glimmer.zip');
  if (!exists(S, src)) fail(`ditto: ${src}: No such file or directory`);
  const Z = { fs: {}, dirs: new Set() };
  copyTree(S, src, keepParent ? src.split('/').pop() : '.', Z);
  if (!keepParent) { for (const p of Object.keys(Z.fs)) { Z.fs[p.replace(/^\.\//, '')] = Z.fs[p]; delete Z.fs[p]; } }
  S.fs[out] = { text: 'PK', zip: { fs: Z.fs, dirs: [...Z.dirs] } };
  return '';
}
function codesign(S, args) {
  const val = (...n) => { const i = args.findIndex(x => n.includes(x)); return i >= 0 ? args[i + 1] : null; };
  const eq = n => { const x = args.find(y => y.startsWith(n + '=')); return x ? x.split('=')[1] : null; };
  const takes = new Set(['-s', '--sign', '--entitlements', '-o', '--options', '-i', '--identifier', '-r', '--requirements']);
  const paths = []; for (let i = 0; i < args.length; i++) { if (takes.has(args[i])) { if (!(args[i] === '--entitlements' && args[i + 1] === '-' && false)) i++; continue; } if (args[i].startsWith('-') && args[i] !== '-') continue; if (args[i] !== '-') paths.push(norm(args[i])); }
  const flagsStr = args.filter(x => /^-[a-zA-Z]+$/.test(x)).join('');
  if (!paths.length) fail('usage: codesign -s <identity> <path> | -dv <path> | --verify <path>');
  if (args.includes('--verify') || (/v/.test(flagsStr) && !/d/.test(flagsStr) && val('-s', '--sign') == null && !args.includes('-d'))) {
    const out = []; for (const p of paths) { if (!exists(S, p)) fail(`${p}: No such file or directory`); const v = verify(S, p, args.includes('--deep') || true); out.push(...v.lines); S.exits.push(['codesign --verify ' + p, v.ok ? 0 : 1]); } return out.join('\n');
  }
  if (args.includes('-d') || /d/.test(flagsStr) || args.includes('--display')) {
    return paths.map(p => {
      if (!exists(S, p)) fail(`${p}: No such file or directory`);
      if (args.includes('--entitlements')) { const sig = sigOf(S, p); if (!sig) return `${p}: code object is not signed at all`; const e = (S.fs[isMacho(S.fs[p]) ? p : mainExe(S, p)].sig || sig).ents || {}; return `Executable=${HOME}${isMacho(S.fs[p]) ? p : mainExe(S, p)}` + (Object.keys(e).length ? '\n[Dict]' + Object.entries(e).map(([k, v]) => `\n\t[Key] ${k}\n\t[Value]\n\t\t[Bool] ${v}`).join('') : ''); }
      return describe(S, p, /vv/.test(flagsStr) || eq('--verbose') >= 2);
    }).join('\n');
  }
  const identity = val('-s', '--sign');
  if (identity == null) fail('usage: codesign -s <identity> <path>   (-s - signs ad hoc)');
  let who = identity;
  if (identity !== '-') { who = S.mac.identities.find(x => x === identity || x.includes(identity)); if (!who) fail(`error: The specified item could not be found in the keychain.\n(no certificate called "${identity}" on this Mac${S.mac.identities.length ? `; it has "${S.mac.identities[0]}"` : ': a Developer ID certificate comes with a paid Apple developer account'})`); }
  let ents = {};
  const ef = val('--entitlements');
  if (ef != null) {
    const n = S.fs[norm(ef)]; if (!n) fail(`${ef}: cannot read entitlement data`);
    const p = parsePlist(n.text); if (!p.ok || typeof p.value !== 'object') fail(`${ef}: cannot read entitlement data\n(line ${p.line || 1}: ${p.error || 'it should be a <plist> with one <dict>'})`);
    ents = Object.fromEntries(Object.entries(p.value));
  }
  const opts = (val('-o', '--options') || eq('--options') || '').split(',');
  const o = { identity: who, runtime: opts.includes('runtime'), timestamp: args.includes('--timestamp'), ents, force: args.includes('--force') || args.includes('-f') || /f/.test(flagsStr), deep: args.includes('--deep') };
  return paths.map(p => signOne(S, p, o)).filter(Boolean).join('\n');
}
function xcrun(S, args) {
  const [tool, sub, ...rest] = args, pos = rest.filter(x => !x.startsWith('-'));
  const val = n => { const i = rest.indexOf(n); return i >= 0 ? rest[i + 1] : null; };
  if (tool === 'notarytool') {
    const prof = val('--keychain-profile') || val('-p');
    if (!prof && !(val('--apple-id') && val('--team-id'))) fail('Error: No Keychain password item found. Say who you are: --keychain-profile "name" (stored once with xcrun notarytool store-credentials).');
    if (prof && !S.mac.profiles.includes(prof)) fail(`Error: No Keychain password item found for profile: ${prof}\n(this Mac has ${S.mac.profiles.map(x => `"${x}"`).join(', ') || 'none: a profile needs a paid Apple developer account'})`);
    if (sub === 'submit') {
      const f = norm(pos.filter(x => x !== prof)[0] || '');
      if (!exists(S, f)) fail(`Error: ${f}: No such file or directory`);
      if (!S.fs[f] || !S.fs[f].zip) fail(`Error: ${f} must be a zip archive, a flat installer package, or a UDIF disk image.\n(zip the app first: ditto -c -k --keepParent Glimmer.app Glimmer.zip)`);
      const id = `2efe2717-52ef-43a5-96dc-${String(++S.mac.n).padStart(12, '0')}`, r = notarize(S, f), ok = !r.issues.length;
      S.mac.notary[id] = { logFormatVersion: 1, jobId: id, status: ok ? 'Accepted' : 'Invalid', statusSummary: ok ? 'Ready for distribution' : 'Archive contains critical validation errors', archiveFilename: f, issues: ok ? null : r.issues.map(({ severity, path, message }) => ({ severity, path, message })) };
      S.mac.last = id;
      if (ok) for (const s of r.sigs) S.mac.tickets.add(s.id);
      return `Conducting pre-submission checks for ${f} and initiating connection to the Apple notary service...\nSubmission ID received\n  id: ${id}\nSuccessfully uploaded file\n  id: ${id}\n  path: ${HOME}${f}\n${rest.includes('--wait') ? `Waiting for processing to complete.\nCurrent status: ${ok ? 'Accepted' : 'Invalid'}........\nProcessing complete\n  id: ${id}\n  status: ${ok ? 'Accepted' : 'Invalid'}` : '(without --wait the answer comes later: xcrun notarytool info <id>)'}`;
    }
    if (sub === 'log' || sub === 'info') {
      const id = pos.filter(x => x !== prof)[0], j = S.mac.notary[id] || (id && Object.entries(S.mac.notary).find(([k]) => k.startsWith(id)) || [])[1];
      if (!j) fail(`Error: no submission with id ${id || '(nothing)'}${S.mac.last ? ` (the last one was ${S.mac.last})` : ''}`);
      return sub === 'info' ? `Successfully received submission info\n  id: ${j.jobId}\n  status: ${j.status}` : JSON.stringify(j, null, 2);
    }
    fail('this pretend notarytool knows: submit <zip> --keychain-profile <name> --wait, log <id>, info <id>');
  }
  if (tool === 'stapler') {
    const p = norm(pos[0] || '');
    if (!exists(S, p)) fail(`Processing: ${HOME}${p}\nThe staple and validate action failed! Error 66.`);
    if (S.fs[p] && S.fs[p].zip) fail(`Processing: ${HOME}${p}\nThe staple and validate action failed! Error 73.\n(a zip has nowhere to keep a ticket: staple the .app, then zip it again)`);
    const sig = sigOf(S, p);
    if (sub === 'validate') return `Processing: ${HOME}${p}\n` + (stapled(S, p) ? 'The validate action worked!' : `${p.split('/').pop()} does not have a ticket stapled to it.`);
    if (sub !== 'staple') fail('usage: xcrun stapler staple Glimmer.app');
    if (!sig || !S.mac.tickets.has(sig.id) || !verify(S, p).ok) fail(`Processing: ${HOME}${p}\nCould not find base64 encoded ticket in response for this exact signature\nThe staple and validate action failed! Error 65.\n(Apple has no ticket for this exact signature: notarise first, and don't sign again afterwards)`);
    S.fs[p + TICKET] = { text: 'ticket ' + sig.id };
    return `Processing: ${HOME}${p}\nProcessing: ${HOME}${p}\nThe staple and validate action worked!`;
  }
  fail(`xcrun: error: unable to find utility "${tool}"`);
}

/** run a script in a pretend Terminal over a folder tree -> { ok, output, error, line, S } */
export function runShell(S, text) {
  const out = [], src = String(text).split('\n');
  for (let i = 0; i < src.length; i++) {
    const line = src[i].trim();
    if (!line || line.startsWith('#')) continue;
    let a;
    try { a = words(line); } catch (e) { return { ok: false, output: out.join('\n'), error: e.message, line: i + 1, S }; }
    if (!a.length) continue;
    out.push('$ ' + line);
    try { const r = command(S, a, line); if (r) out.push(r); }
    catch (e) { if (!(e instanceof Fail)) throw e; return { ok: false, output: out.join('\n'), error: e.message, line: i + 1, S }; }
  }
  return { ok: true, output: out.join('\n'), S };
}

// ------------------------------------------------------------------ the starting folders the lessons use

const APP = (o = {}) => ({
  'Glimmer.app/Contents/MacOS/Glimmer': { macho: { archs: o.archs || ['arm64'] } },
  'Glimmer.app/Contents/Info.plist': { text: '<plist><dict>\n<key>CFBundleIdentifier</key><string>com.you.glimmer</string>\n<key>CFBundleShortVersionString</key><string>1.2.0</string>\n<key>NSMicrophoneUsageDescription</key><string>Glimmer listens to your input.</string>\n</dict></plist>' },
  'Glimmer.app/Contents/Resources/Glimmer.icns': { text: 'icon' },
  ...(o.lib ? { 'Glimmer.app/Contents/Frameworks/libshimmer.dylib': { macho: { archs: o.archs || ['arm64'] } } } : {}),
});
const LINUX_BUILD = {
  'build/Glimmer_artefacts/Release/VST3/Glimmer.vst3/Contents/x86_64-linux/Glimmer.so': { text: '', elf: true },
  'build/Glimmer_artefacts/Release/LV2/Glimmer.lv2/Glimmer.so': { text: '', elf: true },
  'build/Glimmer_artefacts/Release/LV2/Glimmer.lv2/manifest.ttl': { text: '@prefix lv2: <http://lv2plug.in/ns/lv2core#> .' },
  'build/Glimmer_artefacts/Release/CLAP/Glimmer.clap': { text: '', elf: true },
  'build/Glimmer_artefacts/Release/Standalone/Glimmer': { text: '', elf: true, x: true },
  'packaging/glimmer.png': { text: 'png' },
};
/** a step's starting machine: step.box = { kind: 'mac' | 'linux', lib, adhoc, devid, ship, ... } */
export function startBox(box = {}) {
  let S;
  if (box.kind === 'linux') S = tree(LINUX_BUILD);
  else if (box.kind === 'macbuild') S = tree({ 'CMakeLists.txt': 'project(Glimmer VERSION 1.2.0)\n' });
  else S = tree(APP(box));
  if (box.kind !== 'linux' && box.devid !== false) { S.mac.identities = [DEV_ID]; S.mac.profiles = ['notary']; }
  if (box.devid === false) { S.mac.identities = []; S.mac.profiles = []; }
  for (const [p, v] of Object.entries(box.files || {})) S.fs[p] = typeof v === 'string' ? { text: v } : { text: '', ...v };
  if (box.friend) S.friend = box.friend;
  if (box.pre) { const r = runShell(S, box.pre); if (!r.ok) throw new Error('setup failed at line ' + r.line + ': ' + r.error); }
  for (const q of box.quarantine || []) S.quar.add(q);          // it came through a browser
  S.opened = null; S.exits = [];
  return S;
}
export function runBox(code, step = {}) {
  const box = step.box || {}, S = startBox(box), r = runShell(S, code);
  const res = { ...r, code, kind: box.kind || 'mac' };
  if (box.ship) {
    res.friend = box.kind === 'linux' ? friendLinux(S, box.ship) : friendMac(S, box.ship, box.friend || {});
    res.output += `\n\n— a friend downloads ${box.ship} —\n${res.friend.dialog}` + (res.friend.found ? '\n' + Object.entries(res.friend.found).map(([k, v]) => `${v ? '✓' : '✗'} ${k === 'app' ? 'the program on the PATH' : k + ' found by a host'}`).join('\n') : '');
  }
  return res;
}

// ------------------------------------------------------------------ Windows: an Inno Setup script, compiled and installed

export const WIN_BUILD = [
  'build\\Glimmer_artefacts\\Release\\VST3\\Glimmer.vst3\\Contents\\x86_64-win\\Glimmer.vst3',
  'build\\Glimmer_artefacts\\Release\\VST3\\Glimmer.vst3\\Contents\\Resources\\moduleinfo.json',
  'build\\Glimmer_artefacts\\Release\\CLAP\\Glimmer.clap',
  'build\\Glimmer_artefacts\\Release\\Standalone\\Glimmer.exe',
  'LICENSE.txt',
];
const PF = 'C:\\Program Files', PF86 = 'C:\\Program Files (x86)';
/** read an .iss file -> { setup, files, icons, problems: [[line, msg]] } */
export function parseInno(text) {
  const setup = {}, files = [], icons = [], problems = [], defs = {}, lines = {};
  let sec = null;
  const SECTIONS = ['Setup', 'Files', 'Icons', 'Run', 'Tasks', 'Languages', 'Dirs', 'Registry', 'UninstallDelete', 'Components', 'Types', 'Code', 'Messages', 'InstallDelete', 'UninstallRun', 'INI', 'CustomMessages'];
  String(text).split('\n').forEach((raw, i) => {
    const n = i + 1; let l = raw.trim();
    if (!l || l.startsWith(';') || l.startsWith('//')) return;
    const d = /^#define\s+(\w+)\s+"?([^"]*)"?$/.exec(l);
    if (d) { defs[d[1]] = d[2]; return; }
    if (l.startsWith('#')) return;
    l = l.replace(/\{#(\w+)\}/g, (_, k) => { if (defs[k] == null) problems.push([n, `Undeclared identifier: "${k}" (there is no #define ${k} above)`]); return defs[k] ?? ''; });
    const s = /^\[(\w+)\]$/.exec(l);
    if (s) { sec = s[1]; if (!SECTIONS.includes(sec)) problems.push([n, `Unrecognized section tag "[${sec}]"`]); return; }
    if (!sec) { problems.push([n, 'a line before any [Section]: an Inno script starts with [Setup]']); return; }
    if (sec === 'Setup') {
      const m = /^(\w+)\s*=\s*(.*)$/.exec(l);
      if (!m) { problems.push([n, 'in [Setup], each line is Name=Value']); return; }
      setup[m[1]] = m[2].trim().replace(/^"|"$/g, ''); lines[m[1]] = n; return;
    }
    if (sec === 'Code') return;
    const o = { line: n };
    for (const part of l.match(/(?:[^;"]|"[^"]*")+/g) || []) {
      const m = /^\s*(\w+)\s*:\s*(.*)$/.exec(part);
      if (!m) { problems.push([n, `in [${sec}], a line is Name: value; Name: value ("${part.trim().slice(0, 24)}" isn't)`]); return; }
      o[m[1]] = m[2].trim().replace(/^"|"$/g, '');
    }
    if (sec === 'Files') { if (!o.Source || !o.DestDir) problems.push([n, 'a [Files] line needs Source: and DestDir:']); else files.push(o); }
    if (sec === 'Icons') { if (!o.Name || !o.Filename) problems.push([n, 'an [Icons] line needs Name: and Filename:']); else icons.push(o); }
  });
  return { setup, files, icons, problems, lines };
}
/** compile and install on a 64-bit PC, then let a 64-bit DAW scan -> { ok, problems, installed, found, mode64, setupExe } */
export function installInno(text, payload = WIN_BUILD) {
  const p = parseInno(text), P = p.problems.slice(), s = p.setup;
  for (const k of ['AppName', 'AppVersion', 'DefaultDirName']) if (!s[k]) P.push([p.lines.AppName || 1, `Required [Setup] section directive "${k}" not specified`]);
  const mode64 = /x64|arm64/i.test(s.ArchitecturesInstallIn64BitMode || '');
  const K = {
    autopf: mode64 ? PF : PF86, commonpf: mode64 ? PF : PF86, pf: mode64 ? PF : PF86, commonpf64: PF, pf64: PF, commonpf32: PF86, pf32: PF86,
    commoncf: (mode64 ? PF : PF86) + '\\Common Files', cf: (mode64 ? PF : PF86) + '\\Common Files', commoncf64: PF + '\\Common Files', cf64: PF + '\\Common Files', commoncf32: PF86 + '\\Common Files', cf32: PF86 + '\\Common Files',
    localappdata: 'C:\\Users\\friend\\AppData\\Local', userappdata: 'C:\\Users\\friend\\AppData\\Roaming', commonappdata: 'C:\\ProgramData', userdocs: 'C:\\Users\\friend\\Documents',
    autodesktop: 'C:\\Users\\Public\\Desktop', commondesktop: 'C:\\Users\\Public\\Desktop', userdesktop: 'C:\\Users\\friend\\Desktop', tmp: 'C:\\Users\\friend\\AppData\\Local\\Temp', win: 'C:\\Windows', sys: 'C:\\Windows\\System32',
  };
  const exp = (v, line) => String(v).replace(/\{(\w+)\}/g, (_, k) => { if (K[k] == null) { P.push([line, `Unknown constant "${k}"` + (k === 'vst3' || k === 'cf64vst' ? '' : ` (the ones this lesson uses: {app} {autopf} {commoncf64} {group} {autodesktop})`)]); return ''; } return K[k]; });
  K.app = exp(s.DefaultDirName || '', p.lines.DefaultDirName || 1);
  K.group = 'C:\\ProgramData\\Microsoft\\Windows\\Start Menu\\Programs\\' + exp(s.DefaultGroupName || s.AppName || '', p.lines.DefaultGroupName || 1);
  K.autoprograms = K.commonprograms = 'C:\\ProgramData\\Microsoft\\Windows\\Start Menu\\Programs';
  const installed = [], lower = payload.map(x => x.toLowerCase());
  for (const f of p.files) {
    const src = f.Source.replace(/\//g, '\\'), dest = exp(f.DestDir, f.line).replace(/\\$/, ''), fl = (f.Flags || '').split(/\s+/);
    if (/[*?]/.test(src)) {
      const base = src.slice(0, src.lastIndexOf('\\') + 1).toLowerCase();
      const hit = payload.filter((x, i) => lower[i].startsWith(base) && (fl.includes('recursesubdirs') || !x.slice(base.length).includes('\\')));
      if (!hit.length) P.push([f.line, `No files found matching "${src}"` + (payload.some((x, i) => lower[i].startsWith(base)) ? '\n(everything in there is inside sub-folders: add Flags: recursesubdirs)' : '')]);
      for (const x of hit) installed.push(dest + '\\' + x.slice(base.length));
    } else {
      const i = lower.indexOf(src.toLowerCase());
      if (i < 0) P.push([f.line, `Source file "${src}" does not exist` + (lower.some(x => x.startsWith(src.toLowerCase() + '\\')) ? `\n(${src.split('\\').pop()} is a folder: a VST3 on Windows is a folder too. Write ${src.split('\\').pop()}\\* and Flags: recursesubdirs)` : '')]);
      else installed.push(dest + '\\' + (f.DestName || payload[i].split('\\').pop()));
    }
  }
  const startMenu = [];
  for (const ic of p.icons) {
    const target = exp(ic.Filename, ic.line), name = exp(ic.Name, ic.line);
    if (!installed.some(x => x.toLowerCase() === target.toLowerCase())) P.push([ic.line, `the shortcut "${name.split('\\').pop()}" points at ${target}, which this installer doesn't install`]);
    else startMenu.push({ name: name + '.lnk', target });
  }
  P.sort((a, b) => a[0] - b[0]);
  if (K.app) installed.push(K.app + '\\unins000.exe');
  const found = {
    VST3: installed.some(x => /^C:\\Program Files\\Common Files\\VST3\\([^\\]+\.vst3)\\Contents\\x86_64-win\\[^\\]+\.vst3$/i.test(x)),
    CLAP: installed.some(x => /^C:\\Program Files\\Common Files\\CLAP\\(.+\\)?[^\\]+\.clap$/i.test(x)),
    app: startMenu.some(x => /\.exe$/i.test(x.target)),
  };
  const exe = `Output\\${s.OutputBaseFilename || 'mysetup'}.exe`;
  return { ok: !P.length, problems: P, installed: P.length ? [] : installed.sort(), startMenu, found: P.length ? {} : found, mode64, setupExe: exe, setup: s, signed: false };
}
export function runInno(code) {
  const r = installInno(code);
  if (!r.ok) { const [l, m] = r.problems[0]; return { ...r, ok: false, error: `Error on line ${l}: ${m}` + (r.problems.length > 1 ? `\n(and ${r.problems.length - 1} more: see the marked lines)` : ''), line: l, lines: r.problems, pc: r, code }; }
  const out = ['Inno Setup 6 Command-Line Compiler', `Compiler engine version: Inno Setup 6.3.3`, '', `Successful compile (1.4 sec). Resulting Setup program filename is:`, `D:\\a\\glimmer\\glimmer\\${r.setupExe}`, '',
    `— a friend runs ${r.setupExe.split('\\').pop()} on a 64-bit PC (${r.mode64 ? '64-bit' : '32-bit'} install mode) —`, ...r.installed.map(x => '  ' + x),
    '', `${r.found.VST3 ? '✓' : '✗'} VST3 found by a 64-bit host    ${r.found.CLAP ? '✓' : '✗'} CLAP found    ${r.found.app ? '✓' : '✗'} Start menu shortcut`];
  return { ok: true, output: out.join('\n'), pc: r, code };
}
