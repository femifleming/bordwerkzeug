// Homebrew casks: read one (the small part of Ruby that casks use), hold it up against a release
// on GitHub, and say what `brew install --cask` would do. Plus version numbers. No DOM, no network.
//
//   parseCask(text)              -> { ok, token, stanzas: { version, sha256, url, ... }, artifacts, error, line }
//   checkCask(cask, release)     -> { ok, problems: [[line, msg]], url, asset, install: 'brew output' }
//   semver helpers: parseVersion, compareVersions, bumpVersion
import { sha256 } from './sha.js';

// ------------------------------------------------------------------ version numbers

/** '1.2.3' or 'v1.2.3-beta.1' -> { major, minor, patch, pre } or null */
export function parseVersion(s) {
  const m = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/.exec(String(s).trim());
  return m ? { major: +m[1], minor: +m[2], patch: +m[3], pre: m[4] || '' } : null;
}
export function compareVersions(a, b) {
  const x = parseVersion(a), y = parseVersion(b);
  if (!x || !y) return String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0;
  for (const k of ['major', 'minor', 'patch']) if (x[k] !== y[k]) return x[k] < y[k] ? -1 : 1;
  if (x.pre === y.pre) return 0;
  if (!x.pre) return 1; if (!y.pre) return -1;          // 1.0.0-beta comes before 1.0.0
  return x.pre < y.pre ? -1 : 1;
}
export function bumpVersion(v, kind) {
  const p = parseVersion(v);
  if (!p) return null;
  if (kind === 'major') return `${p.major + 1}.0.0`;
  if (kind === 'minor') return `${p.major}.${p.minor + 1}.0`;
  return `${p.major}.${p.minor}.${p.patch + 1}`;
}

// ------------------------------------------------------------------ reading a cask

const STRING_STANZAS = ['version', 'sha256', 'url', 'name', 'desc', 'homepage'];
export const ARTIFACTS = {
  app: ['App', '/Applications'],
  vst3_plugin: ['Vst3 Plugin', '~/Library/Audio/Plug-Ins/VST3'],
  audio_unit_plugin: ['Audio Unit Plugin', '~/Library/Audio/Plug-Ins/Components'],
  vst_plugin: ['Vst Plugin', '~/Library/Audio/Plug-Ins/VST'],
  screen_saver: ['Screen Saver', '~/Library/Screen Savers'],
  font: ['Font', '~/Library/Fonts'],
  binary: ['Binary', '/opt/homebrew/bin'],
  artifact: ['Artifact', '~'],
};
const OTHER = ['depends_on', 'zap', 'uninstall', 'caveats', 'conflicts_with', 'auto_updates', 'livecheck', 'preflight', 'postflight', 'preflight_steps', 'postflight_steps', 'container', 'deprecate', 'disable', 'arch'];

/** a line without its # comment (a # inside "quotes", like #{version}, stays) */
function uncomment(t) {
  let q = null;
  for (let i = 0; i < t.length; i++) { const c = t[i]; if (q) { if (c === q) q = null; continue; } if (c === '"' || c === "'") q = c; else if (c === '#' && (i === 0 || /\s/.test(t[i - 1]))) return t.slice(0, i); }
  return t;
}
/** how many brackets are open at the end of a line (outside strings) */
function depth(t) {
  let d = 0, q = null;
  for (const c of t) { if (q) { if (c === q) q = null; continue; } if (c === '"' || c === "'") q = c; else if ('([{'.includes(c)) d++; else if (')]}'.includes(c)) d--; }
  return d;
}

function rubyString(s, line) {
  s = s.trim();
  if (s[0] === '[') {                                  // a list of strings: the first one, the rest kept in .all
    const all = [...s.matchAll(/"([^"]*)"|'([^']*)'/g)].map(m => m[1] ?? m[2]);
    if (!all.length) return null;
    return { v: all[0], all, rest: s.slice(s.lastIndexOf(']') + 1).trim() };
  }
  if (s[0] === '"') {
    const e = s.indexOf('"', 1);
    if (e < 0) throw Object.assign(new Error('this "string" is never closed'), { line });
    return { v: s.slice(1, e), rest: s.slice(e + 1).trim() };
  }
  if (s[0] === "'") {
    const e = s.indexOf("'", 1);
    if (e < 0) throw Object.assign(new Error('this \'string\' is never closed'), { line });
    return { v: s.slice(1, e), rest: s.slice(e + 1).trim() };
  }
  return null;
}

export function parseCask(text) {
  const src = String(text).split('\n');
  const st = {}, lines = {}, artifacts = [], names = [];
  let token = null, open = 0, inCask = false, heredoc = null, closed = false;
  try {
    for (let i = 0; i < src.length; i++) {
      const n = i + 1;
      let t = uncomment(src[i]).trim();
      if (heredoc) { if (t === heredoc) heredoc = null; continue; }
      // a value that goes on over several lines: [ "a",\n "b" ] or args: ...,
      while ((depth(t) > 0 || /,$/.test(t)) && i + 1 < src.length) t += ' ' + uncomment(src[++i]).trim();
      if (!t || t.startsWith('#')) continue;
      if (closed) throw Object.assign(new Error('something after the cask\'s last end'), { line: n });
      if (!inCask) {
        const m = /^cask\s+(["'])([^"']*)\1\s+do$/.exec(t);
        if (!m) throw Object.assign(new Error('a cask starts with: cask "name" do'), { line: n });
        token = m[2]; inCask = true; open = 1; lines.cask = n; continue;
      }
      if (t === 'end') { open--; if (!open) closed = true; continue; }
      const opens = /\bdo(\s*\|[^|]*\|)?$/.test(t) || /^(if|unless|case)\s/.test(t);
      if (open > 1) { if (opens) open++; continue; }       // inside livecheck do ... end and friends
      if (/^(if|unless|case)\s/.test(t)) { open++; continue; }       // plain Ruby: a part that only some computers read
      const hd = /<<~?(\w+)\s*$/.exec(t);
      if (hd) { heredoc = hd[1]; lines.caveats = n; st.caveats = true; continue; }
      const m = /^([a-z_0-9]+)\b\s*(.*)$/.exec(t);
      if (!m) throw Object.assign(new Error(`I can't read this line: a cask line is a word, then its value ("${t.slice(0, 30)}")`), { line: n });
      const [, word, rest] = m;
      if (/\bdo(\s*\|[^|]*\|)?$/.test(rest)) { open++; lines[word] = n; st[word] = true; continue; }
      if (/^=[^=]/.test(rest)) continue;                     // plain Ruby: name = value (a variable some casks use)
      if (STRING_STANZAS.includes(word)) {
        if (word === 'sha256' && /^:no_check$/.test(rest)) { st.sha256 = ':no_check'; lines.sha256 = n; continue; }
        let s = rubyString(rest, n);
        const perArch = /^arm:\s*"([^"]*)"/.exec(rest);           // sha256 arm: "...", intel: "..." (one download per chip)
        if (!s && perArch) s = { v: perArch[1], rest: '' };
        if (!s) throw Object.assign(new Error(`${word} wants a "string" in quotes`), { line: n });
        if (word === 'name') names.push(...(s.all || [s.v]));
        else { if (st[word] !== undefined) throw Object.assign(new Error(`${word} is here twice`), { line: n }); st[word] = s.v; }
        lines[word] = lines[word] || n;
        continue;
      }
      if (ARTIFACTS[word]) {
        const s = rubyString(rest, n);
        if (!s) throw Object.assign(new Error(`${word} wants the path inside the download, in quotes: ${word} "Folder/Thing"`), { line: n });
        const target = /target:\s*["']([^"']+)["']/.exec(s.rest);
        for (const p of s.all || [s.v]) artifacts.push({ kind: word, path: p, target: target ? target[1] : null, line: n });
        continue;
      }
      if (OTHER.includes(word)) { st[word] = rest || true; lines[word] = n; continue; }
      throw Object.assign(new Error(`Homebrew doesn't know a cask stanza "${word}"` + (word === 'vst3' ? ' (it\'s vst3_plugin)' : word === 'au' || word === 'component' ? ' (it\'s audio_unit_plugin)' : word === 'screensaver' ? ' (it\'s screen_saver)' : word === 'sha' ? ' (it\'s sha256)' : word === 'description' ? ' (it\'s desc)' : '')), { line: n });
    }
    if (!inCask) throw Object.assign(new Error('this is empty: a cask starts with cask "name" do'), { line: 1 });
    if (open > 0) throw Object.assign(new Error(`the cask is missing ${open} end${open > 1 ? 's' : ''} at the bottom`), { line: src.length });
  } catch (e) {
    if (e.line == null) throw e;
    return { ok: false, error: e.message, line: e.line };
  }
  st.name = names;
  return { ok: true, token, stanzas: st, lines, artifacts };
}

/** the url with #{version} filled in */
export const caskUrl = c => (c.stanzas.url || '').replace(/#\{version\}/g, c.stanzas.version || '').replace(/#\{version\.([a-z_]+)\}/g, () => c.stanzas.version || '');

/**
 * hold the cask up against a release. release: { repo, tag, version, assets: [{ name, bytes, contents, sha }] }
 * problems come back as [line, message]; install is what Homebrew would print
 */
export function checkCask(c, release) {
  if (!c.ok) return { ok: false, problems: [[c.line, c.error]] };
  const P = [], L = c.lines, s = c.stanzas;
  const need = (k, why) => { if (s[k] === undefined || (Array.isArray(s[k]) && !s[k].length)) P.push([L.cask, `the cask needs ${k} ${why}`]); };
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(c.token)) P.push([L.cask, `the cask's name (token) is lowercase words with dashes, like "${c.token.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}"`]);
  need('version', '"1.0.0" (the release it installs)');
  need('sha256', '"..." (the download\'s fingerprint)');
  need('url', '"https://github.com/..." (where the download is)');
  need('name', '"Its Name" (how people write it)');
  need('desc', '"what it is, in one line"');
  need('homepage', '"https://github.com/..."');
  if (!c.artifacts.length) P.push([L.cask, 'the cask installs nothing yet: add app "...", vst3_plugin "...", audio_unit_plugin "..." or screen_saver "..."']);
  if (s.desc) {
    if (/^(a|an|the)\s/i.test(s.desc)) P.push([L.desc, 'brew audit: Description shouldn\'t start with an article ("a", "an", "the")']);
    if (s.desc.length > 80) P.push([L.desc, `brew audit: Description is too long (${s.desc.length} characters, the most is 80)`]);
    if (s.name && s.name[0] && s.desc.toLowerCase().startsWith(s.name[0].toLowerCase())) P.push([L.desc, 'brew audit: Description shouldn\'t start with the cask name']);
    if (/\.$/.test(s.desc)) P.push([L.desc, 'brew audit: Description shouldn\'t end with a full stop']);
  }
  if (s.version && s.url && !/#\{version\}/.test(s.url) && s.url.includes(s.version)) P.push([L.url, 'write the version in the url as #{version}, so the next release only changes the version line (and the sha256)']);
  const url = caskUrl(c);
  let asset = null;
  const out = [];
  if (s.url) {
    const base = `https://github.com/${release.repo}/releases/download/`;
    const m = url.startsWith(base) ? url.slice(base.length).split('/') : null;
    if (!m) P.push([L.url, `the url should start ${base} (that's where GitHub keeps release downloads)`]);
    else if (m[0] !== release.tag) P.push([L.url, `curl: (22) The requested URL returned error: 404\n(the url asks for release ${m[0] || '(nothing)'}; the release on the card is ${release.tag}: is version right?)`]);
    else if (!(asset = release.assets.find(a => a.name === m[1]))) P.push([L.url, `curl: (22) The requested URL returned error: 404\n(release ${release.tag} has ${release.assets.map(a => a.name).join(', ')}; the url asks for ${m[1] || '(nothing)'})`]);
  }
  if (asset && s.sha256 && s.sha256 !== ':no_check') {
    if (!/^[0-9a-f]{64}$/.test(s.sha256)) P.push([L.sha256, `a sha256 is 64 hex digits (0-9, a-f); this one has ${s.sha256.length} characters${/[A-F]/.test(s.sha256) ? ' (and capitals: Homebrew wants lowercase)' : ''}`]);
    else if (s.sha256 !== asset.sha) P.push([L.sha256, `Error: SHA256 mismatch\nExpected: ${s.sha256}\n  Actual: ${asset.sha}\n    File: ${asset.name}\n(the download isn't the file this cask was written for: a new release means a new sha256)`]);
  }
  if (asset) for (const a of c.artifacts) {
    const p = a.path.replace(/\/$/, '');
    if (!asset.contents.some(x => x.replace(/\/$/, '') === p)) {
      const ext = (p.match(/\.\w+$/) || [''])[0], near = asset.contents.find(x => ext && x.replace(/\/$/, '').endsWith(ext));
      P.push([a.line, `Error: It seems the ${ARTIFACTS[a.kind][0]} source '${p}' is not there.` + (near ? `\n(inside ${asset.name} it's at '${near.replace(/\/$/, '')}')` : `\n(inside ${asset.name}: ${asset.contents.join(', ')})`)]);
    } else {
      const wantExt = { app: '.app', vst3_plugin: '.vst3', audio_unit_plugin: '.component', screen_saver: '.saver' }[a.kind];
      if (wantExt && !p.endsWith(wantExt)) P.push([a.line, `${a.kind} is for ${wantExt} bundles; '${p}' isn't one`]);
    }
  }
  P.sort((a, b) => a[0] - b[0]);
  if (!P.length) {
    out.push(`==> Downloading ${url}`, `==> Downloading from https://objects.githubusercontent.com/github-production-release-asset/...`, '######################################################################## 100.0%',
      `==> Installing Cask ${c.token}`);
    if (s.preflight_steps || s.preflight) out.push('==> Running preflight steps');
    for (const a of c.artifacts) {
      const file = (a.target || a.path).split('/').pop(), [label, dir] = ARTIFACTS[a.kind];
      out.push(`==> Moving ${label} '${file}' to '${dir}/${file}'`);
    }
    out.push(`🍺  ${c.token} was successfully installed!`);
  }
  return { ok: !P.length, problems: P, url, asset, install: out.join('\n') };
}

/** a starting cask for an asset (what you'd write by hand, before the sha256) */
export function skeleton(token, release, assetName, artifacts) {
  return `cask "${token}" do\n  version "${release.version}"\n  sha256 ""\n\n  url "https://github.com/${release.repo}/releases/download/v#{version}/${assetName}"\n  name ""\n  desc ""\n  homepage "https://github.com/${release.repo}"\n\n${artifacts.map(([k, p]) => `  ${k} "${p}"`).join('\n')}\nend\n`;
}
