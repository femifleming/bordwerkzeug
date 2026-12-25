// A pretend GitHub Actions run that goes further than yaml.js's simulate(): steps really pass or fail,
// take minutes, leave files behind, and remember a cache between runs. No DOM, nothing runs for real.
//
//   runPipeline(text, scenario) -> { ok, error, line, lines, doc, runs: { key: Run }, output }
//   Run = { triggered, why, jobs: [{ id, name, os, ran, ok, minutes, reason, steps: [{ name, ran, ok, minutes, log }] }],
//           green, minutes (wall clock), artifacts, release: { tag, assets, publishedBy }, validated: { macOS: [..] },
//           cache: [{ os, key, hit }], pages }
//
// A scenario says what the repository is and what happens to it:
//   { app, events: { key: { label, name, ref, files (changed paths), fork, changes (file versions for hashFiles) } },
//     sequence (events run one after another and share the cache), submodules: ['lattice'], secrets: ['NAME'],
//     formats: { macOS: [...] }, broken: { Windows: 'pluginval' }, au: ['aufx', 'Glmr', 'Manu'] }
import { checkWorkflow, combos, evalExpr, expand, RUNNERS } from './yaml.js';
import { sha256 } from './sha.js';

const asList = v => (v == null ? [] : Array.isArray(v) ? v : [v]);
const globRe = pat => new RegExp('^' + String(pat).replace(/[.+^$()|[\]\\{}]/g, '\\$&').replace(/\*\*\/?/g, '\u0000').replace(/\*/g, '[^/]*').replace(/\u0000/g, '.*').replace(/\?/g, '[^/]') + '$');
export const matches = (pat, s) => globRe(pat).test(s);
const ifExpr = s => (typeof s === 'string' ? s.replace(/^\s*\$\{\{([\s\S]*)\}\}\s*$/, '$1') : String(s));

export const FORMATS = {
  macOS: ['VST3', 'AU', 'CLAP', 'Standalone'],
  Windows: ['VST3', 'CLAP', 'Standalone'],
  Linux: ['VST3', 'LV2', 'CLAP', 'Standalone'],
};
const PACKAGE = { macOS: 'macOS.zip', Windows: 'Windows.zip', Linux: 'Linux.tar.gz' };
/** what a JUCE build leaves in build/<App>_artefacts/Release on one system */
export function artefacts(app, os, formats = FORMATS[os]) {
  const d = `build/${app}_artefacts/Release/`, out = [];
  for (const f of formats) {
    if (f === 'VST3') out.push(`${d}VST3/${app}.vst3`);
    if (f === 'AU' && os === 'macOS') out.push(`${d}AU/${app}.component`);
    if (f === 'CLAP') out.push(`${d}CLAP/${app}.clap`);
    if (f === 'LV2') out.push(`${d}LV2/${app}.lv2`);
    if (f === 'Standalone') out.push(`${d}Standalone/${app}${os === 'macOS' ? '.app' : os === 'Windows' ? '.exe' : ''}`);
  }
  return out;
}

/** does the workflow start on this event? GitHub's rules for branches:, tags: and paths: -> [yes, why] */
export function triggersOn(doc, ev) {
  const on = doc.on;
  if (typeof on === 'string' || Array.isArray(on)) return asList(on).includes(ev.name) ? [true, `on: ${ev.name}`] : [false, `${ev.name} isn't in on:`];
  if (!on || typeof on !== 'object' || !(ev.name in on)) return [false, `${ev.name} isn't in on:`];
  const f = on[ev.name];
  if (!f || typeof f !== 'object') return [true, `on: ${ev.name}`];
  const isTag = ev.ref.startsWith('refs/tags/'), name = ev.name === 'pull_request' ? (ev.base || 'main') : ev.ref.replace(/^refs\/(heads|tags)\//, '');
  const br = f.branches == null ? null : asList(f.branches), tg = f.tags == null ? null : asList(f.tags);
  if (isTag) {
    if (tg) return tg.some(p => matches(p, name)) ? [true, `tag ${name} matches tags: ${tg.join(', ')}`] : [false, `tag ${name} doesn't match tags: ${tg.join(', ')}`];
    if (br) return [false, 'only branches: are listed, so a tag doesn\'t start it'];
    return [true, `on: ${ev.name}`];                    // paths: is never looked at for a tag
  }
  if (br && !br.some(p => matches(p, name))) return [false, `branch ${name} isn't in branches: ${br.join(', ')}`];
  if (!br && tg && ev.name === 'push') return [false, 'only tags: are listed, so a branch push doesn\'t start it'];
  const changed = ev.files || [];
  if (f.paths != null) {
    const pats = asList(f.paths), hit = changed.find(c => pats.some(p => matches(p, c)));
    return hit ? [true, `${hit} matches paths:`] : [false, `no changed file matches paths: ${pats.join(', ')}  (changed: ${changed.join(', ') || 'nothing'})`];
  }
  if (f['paths-ignore'] != null) {
    const pats = asList(f['paths-ignore']), hit = changed.find(c => !pats.some(p => matches(p, c)));
    return hit ? [true, `${hit} isn't in paths-ignore:`] : [false, `every changed file is in paths-ignore: (${changed.join(', ')})`];
  }
  return [true, br ? `branch ${name} matches branches: ${br.join(', ')}` : `on: ${ev.name}`];
}

function order(jobs) {
  const out = [], done = new Set();
  const visit = (id, depth = 0) => { if (done.has(id) || depth > 50) return; for (const x of asList(jobs[id].needs)) if (jobs[x]) visit(x, depth + 1); done.add(id); out.push(id); };
  Object.keys(jobs).forEach(id => visit(id));
  return out;
}

const DEFAULT_EVENTS = {
  push: { name: 'push', ref: 'refs/heads/main', label: 'push to main' },
  tag: { name: 'push', ref: 'refs/tags/v1.2.0', label: 'push tag v1.2.0' },
  pr: { name: 'pull_request', ref: 'refs/pull/7/merge', label: 'pull request #7', base: 'main' },
};

/** one run of the workflow for one event; store is the cache GitHub keeps between runs */
export function simulateRun(doc, ev, sc = {}, store = {}) {
  const [go, why] = triggersOn(doc, ev);
  const res = { event: ev, triggered: go, why, jobs: [], artifacts: [], release: null, checksums: null, validated: {}, cache: [], pages: null, minutes: 0, billed: 0, green: go };
  if (!go) return res;
  const app = sc.app || 'Glimmer', repoName = sc.repo || 'you/glimmer';
  const refName = ev.ref.replace(/^refs\/(heads|tags)\//, '');
  const head = ev.fork ? `stranger/${repoName.split('/')[1]}` : repoName;
  const github = { ref: ev.ref, ref_name: refName, ref_type: ev.ref.startsWith('refs/tags/') ? 'tag' : 'branch', event_name: ev.name, repository: repoName,
    sha: ev.sha || sha256(ev.label || ev.ref).slice(0, 40), actor: ev.fork ? 'stranger' : 'you', workspace: '/home/runner/work/' + app.toLowerCase(), token: '***',
    event: ev.name === 'pull_request' ? { pull_request: { head: { repo: { full_name: head, fork: !!ev.fork } }, base: { ref: ev.base || 'main' } } } : {} };
  const secretNames = ev.fork ? [] : (sc.secrets || []);
  const secrets = Object.fromEntries(secretNames.map(n => [n, '***']));
  secrets.GITHUB_TOKEN = '***';
  const files = { ...(sc.files || {}), ...(ev.changes || {}) };
  const hashFiles = (...pats) => { const hit = Object.keys(files).filter(p => pats.some(x => matches(x, p))).sort(); return hit.length ? sha256(hit.map(p => p + '=' + files[p]).join('|')).slice(0, 16) : ''; };
  const results = {}, finish = {}, saves = [];

  for (const id of order(doc.jobs)) {
    const job = doc.jobs[id], needs = asList(job.needs);
    const allOk = needs.every(n => results[n] === 'success');
    const needCtx = Object.fromEntries(needs.map(n => [n, { result: results[n] || 'skipped' }]));
    const start = Math.max(0, ...needs.map(n => finish[n] || 0));
    let legs = 0, ranLegs = 0, failed = 0, end = start;
    for (const m of combos(job.strategy && job.strategy.matrix)) {
      legs++;
      const label = expand(Array.isArray(job['runs-on']) ? job['runs-on'][0] : job['runs-on'], { matrix: m, github });
      const os = RUNNERS[label] || 'Linux';
      const ctx = { github, matrix: m, runner: { os, arch: os === 'macOS' ? 'ARM64' : 'X64', temp: '/tmp' }, needs: needCtx, env: { ...(doc.env || {}), ...(job.env || {}) }, secrets, steps: {}, __ok: allOk, __hashFiles: hashFiles };
      const name = job.name != null ? expand(String(job.name), ctx) : id + (Object.keys(m).length ? ` (${Object.values(m).filter(v => typeof v !== 'object').join(', ')})` : '');
      let ran = allOk, reason = allOk ? '' : `skipped: it needs ${needs.filter(n => results[n] !== 'success').join(', ')}, and ${needs.filter(n => results[n] !== 'success').length > 1 ? 'they' : 'it'} didn't succeed`;
      if (job.if != null) {
        const src = ifExpr(job.if), status = /\b(always|failure|cancelled|success)\s*\(/i.test(src);
        ran = (status || allOk) && !!evalExpr(src, ctx);
        if (!ran && (status || allOk)) reason = `skipped: if: ${src.trim()} is false here`;
      }
      const J = { id, name, os, label, matrix: m, ran, reason, ok: true, minutes: 0, steps: [] };
      res.jobs.push(J);
      if (!ran) continue;
      ranLegs++;
      const perms = { ...(doc.permissions || {}), ...(job.permissions || {}) };
      // the runner: a fresh machine with nothing on it
      const R = { os, ws: new Set(), built: false, configured: false, installedAU: false, cache: null, subs: false, perms, env: null };
      for (const s of job.steps || []) {
        const sctx = { ...ctx, env: { ...ctx.env, ...(s.env || {}) } };
        const want = s.if == null ? J.ok : (/\b(always|failure)\s*\(/i.test(ifExpr(s.if)) || J.ok) && !!evalExpr(ifExpr(s.if), { ...sctx, __ok: J.ok });
        const title = s.name != null ? expand(String(s.name), sctx) : s.uses ? 'Run ' + s.uses : 'Run ' + String(s.run).split('\n')[0];
        const S = { name: title, ran: want, ok: true, minutes: 0, log: [], uses: s.uses || null, run: '' };
        J.steps.push(S);
        if (!want) { S.why = !J.ok && s.if == null ? 'an earlier step failed' : `if: ${ifExpr(s.if).trim()} is false`; continue; }
        const w = s.with ? Object.fromEntries(Object.entries(s.with).map(([k, v]) => [k, expand(v, sctx)])) : {};
        const env = Object.fromEntries(Object.entries({ ...(doc.env || {}), ...(job.env || {}), ...(s.env || {}) }).map(([k, v]) => [k, expand(v, sctx)]));
        S.run = s.run != null ? expand(String(s.run), sctx) : '';
        S.with = w;
        const emptySecret = [...String(s.run || '').matchAll(/secrets\.(\w+)/g), ...JSON.stringify(s.env || {}).matchAll(/secrets\.(\w+)/g), ...JSON.stringify(s.with || {}).matchAll(/secrets\.(\w+)/g)].map(x => x[1]).find(n => !secrets[n]);
        try { doStep(S, s, w, env, emptySecret); }
        catch (e) { if (!(e instanceof StepFail)) throw e; S.ok = false; S.log.push(...e.message.split('\n'), '##[error]Process completed with exit code 1.'); if (!s['continue-on-error']) J.ok = false; }
        J.minutes += S.minutes;
      }
      // a cache step saves at the very end of the job, and only if the job worked and the key wasn't already there
      if (J.ok && R.cache && !R.cache.exact) saves.push({ key: R.cache.key, os, paths: R.cache.paths });
      J.minutes = Math.round(J.minutes * 10) / 10;
      res.billed += J.minutes;
      end = Math.max(end, start + J.minutes);
      if (!J.ok) failed++;

      function doStep(S, s, w, env, emptySecret) {
        const say = (...l) => S.log.push(...l);
        const bad = m => { throw new StepFail(m); };
        if (s.uses) {
          const act = s.uses.split('@')[0];
          if (act === 'actions/checkout') {
            for (const f of Object.keys(files)) R.ws.add(f);
            R.subs = w.submodules === true || w.submodules === 'true' || w.submodules === 'recursive';
            say(`Syncing repository: ${repoName}`, R.subs ? `Fetching submodules${(sc.submodules || []).map(x => `\n  Submodule path '${x}': checked out`).join('')}` : (sc.submodules || []).length ? `(submodules: not asked for, so ${sc.submodules.join(', ')} stay${sc.submodules.length > 1 ? '' : 's'} an empty folder)` : '');
            S.minutes = R.subs && (sc.submodules || []).length ? 0.6 : 0.3;
          } else if (act === 'actions/cache') {
            if (!w.key) bad('Error: Input required and not supplied: key');
            if (!w.path) bad('Error: Input required and not supplied: path');
            const paths = String(w.path).split('\n').map(x => x.trim()).filter(Boolean);
            const prefixes = String(w['restore-keys'] || '').split('\n').map(x => x.trim()).filter(Boolean);
            let hit = store[w.key] ? { key: w.key, exact: true } : null;
            if (!hit) for (const p of prefixes) { const k = Object.keys(store).filter(x => x.startsWith(p)).pop(); if (k) { hit = { key: k, exact: false }; break; } }
            const entry = hit && store[hit.key];
            const usable = entry && entry.os === os;
            R.cache = { key: w.key, paths, exact: !!(hit && hit.exact), restored: !!hit, usable: !!usable, build: paths.some(p => /(^|\/)build(\/|$)|ccache|sccache/.test(p)) };
            res.cache.push({ os, job: name, key: w.key, hit: hit ? (hit.exact ? 'exact' : 'restored from ' + hit.key) : 'miss', usable: !!usable });
            say(hit ? `Cache restored from key: ${hit.key}` : `Cache not found for input keys: ${[w.key, ...prefixes].join(', ')}`);
            if (hit && !usable) say(`(that cache was saved by the ${entry.os} job: its build folder is no use on ${os}, so everything is built again. Put \${{ runner.os }} in the key.)`);
            S.minutes = hit ? 0.4 : 0.1;
          } else if (act === 'actions/upload-artifact') {
            const pats = String(w.path || '').split('\n').map(x => x.trim()).filter(Boolean);
            const got = [...R.ws].filter(f => pats.some(p => f === p || f.startsWith(p.replace(/\/?$/, '/')) || matches(p, f)));
            const an = w.name || 'artifact';
            if (!got.length) { say(`Warning: No files were found with the provided path: ${pats.join(', ')}. No artifacts will be uploaded.`); S.warn = true; }
            else if (res.artifacts.some(a => a.name === an)) bad(`Error: Failed to CreateArtifact: Received non-retryable error: Failed request: (409) Conflict: an artifact with this name already exists on the workflow run\n(another job already uploaded "${an}": give each one its own name)`);
            else { res.artifacts.push({ name: an, files: got.map(f => f.split('/').pop()), job: name, os }); say(`Artifact ${an} has been successfully uploaded! (${got.length} file${got.length > 1 ? 's' : ''})`); }
            S.minutes = 0.2;
          } else if (act === 'actions/download-artifact') {
            const dir = (w.path || '.').replace(/\/$/, '');
            const pick = res.artifacts.filter(a => (!w.name || a.name === w.name) && (!w.pattern || matches(w.pattern, a.name)));
            if (w.name && !pick.length) bad(`Error: Unable to download artifact(s): Artifact not found for name: ${w.name}`);
            const flat = !!w.name || w['merge-multiple'] === true || w['merge-multiple'] === 'true';
            for (const a of pick) for (const f of a.files) R.ws.add(`${dir}/${flat ? '' : a.name + '/'}${f}`);
            say(`Found ${pick.length} artifact(s)`, ...pick.map(a => `Downloading '${a.name}' to ${dir}${flat ? '' : '/' + a.name}`));
            S.minutes = 0.2;
          } else if (act === 'softprops/action-gh-release') {
            if (perms.contents !== 'write') bad('⚠️ GitHub release failed with status: 403\nError: Resource not accessible by integration\n(the job\'s token may only read: give it permissions: contents: write)');
            const pats = String(w.files || '').split('\n').map(x => x.trim()).filter(Boolean);
            const got = [...R.ws].filter(f => pats.some(p => matches(p, f)));
            for (const p of pats) if (![...R.ws].some(f => matches(p, f))) say(`🤔 Pattern '${p}' does not match any files.`);
            res.release = res.release || { tag: refName, assets: [], by: [] };
            for (const f of got) { const n = f.split('/').pop(); if (!res.release.assets.includes(n)) res.release.assets.push(n); }
            res.release.by.push(name);
            say(`👩‍🏭 Creating new GitHub release for tag ${refName}...`, ...got.map(f => `⬆️ Uploading ${f.split('/').pop()}...`), `🎉 Release ready at https://github.com/${repoName}/releases/tag/${refName}`);
            S.minutes = 0.3;
          } else if (act === 'actions/upload-pages-artifact') {
            const dir = (w.path || '_site').replace(/^\.\//, '').replace(/\/$/, '');
            const got = [...R.ws].filter(f => f.startsWith(dir + '/'));
            if (!got.length) bad(`Error: No files were found with the provided path: ${dir}. No artifacts will be uploaded.`);
            res.pagesArtifact = { dir, files: got.map(f => f.slice(dir.length + 1)) };
            S.minutes = 0.2;
          } else if (act === 'actions/deploy-pages') {
            if (perms.pages !== 'write' || perms['id-token'] !== 'write') bad(`Error: Ensure GITHUB_TOKEN has permission "id-token: write".\n(deploying a site needs two permissions on the job: pages: write and id-token: write)`);
            if (!res.pagesArtifact) bad('Error: No uploaded artifact was found! Please check previous uploads (actions/upload-pages-artifact has to run first).');
            if (!res.pagesArtifact.files.includes('index.html')) bad(`Error: the site has no index.html at its top (it has ${res.pagesArtifact.files.slice(0, 4).join(', ')})`);
            res.pages = { url: `https://${repoName.split('/')[0]}.github.io/${repoName.split('/')[1]}/`, files: res.pagesArtifact.files };
            say(`Reported success!`, `page_url: ${res.pages.url}`);
            S.minutes = 0.4;
          } else { say(`(${s.uses}: nothing to pretend here)`); S.minutes = 0.1; }
          return;
        }
        // run: one command a line
        for (const line of S.run.split('\n').map(x => x.trim()).filter(x => x && !x.startsWith('#'))) {
          say('$ ' + line);
          if (emptySecret && /codesign|notarytool|signtool|security import|base64/.test(line))
            bad(`error: The specified item could not be found in the keychain.\n(secrets.${emptySecret} is empty here${ev.fork ? ': a pull request from a fork never gets your secrets' : ': there is no secret with that name in the repository\'s settings'})`);
          if (/^(sudo )?(apt-get|apt|brew|choco|pip|npm) /.test(line)) { S.minutes += 0.5; continue; }
          if (/^cmake\b.*(-B|-S|--preset)/.test(line) && !/--build/.test(line)) {
            if (!R.ws.size) bad('CMake Error: The source directory does not appear to contain CMakeLists.txt.\n(the runner is empty: actions/checkout has to come first)');
            const sub = (sc.submodules || []).find(() => !R.subs);
            if (sub) bad(`CMake Error at CMakeLists.txt:4 (add_subdirectory):\n  add_subdirectory given source "${sub}" which is not an existing directory.\n\n-- Configuring incomplete, errors occurred!`);
            R.configured = true; R.universal = /CMAKE_OSX_ARCHITECTURES=["']?arm64;x86_64|CMAKE_OSX_ARCHITECTURES=["']?x86_64;arm64/.test(line);
            const warm = R.cache && R.cache.usable && R.cache.build;
            say('-- Configuring done', '-- Generating done'); S.minutes += warm ? 0.5 : 3; continue;
          }
          if (/^cmake --build\b/.test(line)) {
            if (!R.configured) bad('Error: could not load cache\n(there is no build folder yet: cmake -B build comes first)');
            const warm = R.cache && R.cache.usable && R.cache.build;
            for (const f of artefacts(app, os, (sc.formats || FORMATS)[os])) R.ws.add(f);
            R.built = true;
            say(warm ? `[3/212] only what changed is compiled again (the cache brought the rest)` : `[212/212] Linking CXX shared module`); S.minutes += warm ? 2 : 14; continue;
          }
          if (/^ctest\b/.test(line)) { if (!R.built) bad('No tests were found!!!\n(nothing is built yet)'); say('100% tests passed, 0 tests failed out of 2'); S.minutes += 1; continue; }
          if (/\bpluginval(\.exe|\.app\S*)?\b/.test(line)) {
            const target = (/--validate\s+"?([^"\s]+)"?/.exec(line) || [])[1] || (/"?([^"\s]+\.(?:vst3|component))"?\s*$/.exec(line) || [])[1];
            if (!target) bad('pluginval: say what to test: --validate path/to/Plugin.vst3');
            const file = [...R.ws].find(f => f.split('/').pop() === target.split(/[\\/]/).pop());
            if (!file) bad(`pluginval: ${target} doesn't exist on this runner (it has ${[...R.ws].filter(f => /artefacts/.test(f)).map(f => f.split('/').pop()).join(', ') || 'no built plug-ins yet'})`);
            if (os === 'Linux' && !/xvfb-run/.test(line) && !/--skip-gui-tests/.test(line)) bad('pluginval: cannot open the plug-in\'s window: this Linux runner has no screen.\n(start it under a pretend screen: xvfb-run -a pluginval ..., or pass --skip-gui-tests)');
            const level = +((/--strictness-level\s+(\d+)/.exec(line) || [])[1] || 5), fmt = file.endsWith('.component') ? 'AU' : 'VST3';
            say(`Started validating: ${file.split('/').pop()}`, `Strictness level: ${level}`, 'Starting tests in: pluginval / Scan for plugins located in...', 'Starting tests in: pluginval / Open plugin (cold)...', 'Starting tests in: pluginval / Editor...', 'Starting tests in: pluginval / Audio processing...', 'Starting tests in: pluginval / Plugin state restoration...', 'Starting tests in: pluginval / Automation...');
            const b = sc.broken && sc.broken[os];
            if (b && b.tool === 'pluginval' && level >= (b.level || 1)) bad(`!!! Test 1 failed: ${b.says}\nFAILED!!  1 test failed, out of 1 total test.\n*** FAILED WITH EXIT CODE: 1`);
            say('ALL TESTS PASSED', 'Finished validating: ' + file.split('/').pop());
            (res.validated[os] = res.validated[os] || []).push(`${fmt} pluginval${level < 5 ? ' (level ' + level + ')' : ''}`);
            S.minutes += 2; continue;
          }
          if (/^auval(tool)?\b/.test(line)) {
            if (os !== 'macOS') bad(`${os === 'Windows' ? "'auval' is not recognized as an internal or external command" : 'auval: command not found'}\n(auval is Apple's tool: Audio Units only exist on a Mac. Give this step if: runner.os == 'macOS')`);
            const codes = (/-v\s+(\S+)\s+(\S+)\s+(\S+)/.exec(line) || []).slice(1), want = sc.au || ['aufx', 'Glmr', 'Manu'];
            say('--------------------------------------------------', `VALIDATING AUDIO UNIT: '${codes[0] || '?'}' - '${codes[1] || '?'}' - '${codes[2] || '?'}'`, '--------------------------------------------------');
            if (codes.length < 3 || codes.join(' ') !== want.join(' ') || !R.installedAU)
              bad(`ERROR: Cannot get Component's Name strings\nERROR: Error from retrieving Component Version: -50\n\n* * FAIL\n--------------------------------------------------\nTESTING OPEN TIMES:\nFATAL ERROR: didn't find the component\n(${!R.installedAU ? 'auval asks macOS for the plug-in by its codes, and macOS only knows components inside ~/Library/Audio/Plug-Ins/Components: copy it there first' : `this plug-in's codes are ${want.join(' ')}: type, subtype (PLUGIN_CODE), manufacturer (PLUGIN_MANUFACTURER_CODE)`})`);
            say('TESTING OPEN TIMES:', 'COLD:', 'Time to open AudioUnit:         38.2 ms', '* * PASS', 'VERIFYING PARAMETER INFORMATION:', '* * PASS', 'FORMAT TESTS:', '* * PASS', 'RENDER TESTS:', '* * PASS', '--------------------------------------------------', 'AU VALIDATION SUCCEEDED.', '--------------------------------------------------');
            (res.validated[os] = res.validated[os] || []).push('AU auval');
            S.minutes += 0.5; continue;
          }
          if (/\bclap-validator(\.exe)?\b/.test(line)) {
            const target = (/validate\s+"?([^"\s]+\.clap)"?/.exec(line) || [])[1];
            if (!target) bad('clap-validator: say what to test: clap-validator validate path/to/Plugin.clap');
            const file = [...R.ws].find(f => f.split('/').pop() === target.split(/[\\/]/).pop());
            if (!file) bad(`clap-validator: ${target}: No such file (on this runner: ${[...R.ws].filter(f => /artefacts/.test(f)).map(f => f.split('/').pop()).join(', ') || 'nothing built yet'})`);
            const b = sc.broken && sc.broken[os];
            if (b && b.tool === 'clap-validator') bad(` - ${b.test || 'state-reproducibility-basic'}: FAILED\n   ${b.says}\n\n42 tests run, 41 passed, 1 failed, 0 skipped, 0 warnings`);
            say(`Plugin tests:`, ` - ${file.split('/').pop()}`, '   - param-conversions: PASSED', '   - process-audio-out-of-place-basic: PASSED', '   - state-reproducibility-basic: PASSED', '   - state-invalid: PASSED', '42 tests run, 42 passed, 0 failed, 0 skipped, 0 warnings');
            (res.validated[os] = res.validated[os] || []).push('CLAP clap-validator');
            S.minutes += 0.5; continue;
          }
          if (/^(mkdir|cp|ditto|rsync)\b/.test(line)) {
            if (/\.component/.test(line) && /Library\/Audio\/Plug-Ins\/Components/.test(line)) { if (!R.built) bad('cp: the .component isn\'t built yet'); R.installedAU = true; }
            if (/^cp\b/.test(line) || /^rsync\b/.test(line)) { const a = line.split(/\s+/).filter(x => !x.startsWith('-')); const src = a[1] && a[1].replace(/\/$/, ''), dst = a[2] && a[2].replace(/\/$/, ''); if (src && dst) for (const f of [...R.ws]) if (f === src || f.startsWith(src + '/')) R.ws.add(dst + '/' + (f === src ? src.split('/').pop() : src.split('/').pop() + f.slice(src.length))); }
            S.minutes += 0.05; continue;
          }
          if (/^codesign\b|notarytool|stapler|signtool/.test(line)) { if (!R.built) bad('nothing is built yet to sign'); R.signed = true; S.minutes += /notarytool/.test(line) ? 3 : 0.2; say(/notarytool/.test(line) ? '  status: Accepted' : ''); continue; }
          if (/package\.sh|^zip\b|^tar\b|^7z\b|iscc|dpkg-deb|appimagetool/.test(line)) {
            if (!R.built && !/docs|site|manual/.test(line)) bad('package: nothing is built yet (build/ is empty)');
            const named = (/\b(dist\/[\w.${}-]+)/.exec(line) || [])[1];
            R.ws.add(named || `dist/${m.package || `${app}-${PACKAGE[os]}`}`);
            S.minutes += 0.3; continue;
          }
          if (/\b(sha256sum|shasum)\b/.test(line)) {
            const cd = (/^cd\s+(\S+)\s*&&/.exec(line) || [])[1], out = (/>\s*(\S+)/.exec(line) || [])[1] || 'SHA256SUMS.txt';
            const dir = (cd || '.').replace(/\/$/, '');
            const here = [...R.ws].filter(f => (dir === '.' ? !f.includes('/') : f.startsWith(dir + '/') && !f.slice(dir.length + 1).includes('/')) && f.split('/').pop() !== out);
            if (!here.length) bad(`sha256sum: '*': No such file or directory\n(there are no files in ${dir === '.' ? 'this folder' : dir + '/'} yet: download the artifacts first)`);
            res.checksums = here.map(f => f.split('/').pop());
            R.ws.add((dir === '.' ? '' : dir + '/') + out);
            S.minutes += 0.05; continue;
          }
          if (/^exit [1-9]/.test(line)) bad('');
          if (/^cd\s+\S+\s*&&\s*(.+)$/.test(line) || /^(echo|ls|cat|git|gh|chmod|export|set|pwd|true)\b/.test(line)) {
            const mk = /^(?:echo|cat)\b.*>\s*(\S+)/.exec(line); if (mk) R.ws.add(mk[1]);
            S.minutes += 0.02; continue;
          }
          S.minutes += 0.05;
        }
        S.minutes = Math.round(S.minutes * 100) / 100;
      }
    }
    results[id] = !ranLegs ? 'skipped' : failed ? 'failure' : 'success';
    finish[id] = end;
    res.minutes = Math.max(res.minutes, end);
  }
  for (const s of saves) if (!store[s.key]) store[s.key] = { os: s.os, paths: s.paths };
  res.minutes = Math.round(res.minutes * 10) / 10; res.billed = Math.round(res.billed * 10) / 10;
  res.green = res.jobs.filter(j => j.ran).every(j => j.ok);
  res.results = results;
  return res;
}
class StepFail extends Error {}

export function runPipeline(code, sc = {}) {
  const c = checkWorkflow(code);
  if (!c.ok) { const [l, m] = c.errors[0]; return { ok: false, error: m + (c.errors.length > 1 ? `  (and ${c.errors.length - 1} more: see the red lines)` : ''), line: l, lines: c.errors, errors: c.errors, code }; }
  const events = sc.events || DEFAULT_EVENTS, runs = {}, shared = {};
  for (const [k, ev] of Object.entries(events)) runs[k] = simulateRun(c.doc, ev, sc, sc.sequence ? shared : {});
  const line = (k, r) => {
    const l = events[k].label;
    if (!r.triggered) return `○ ${l}: doesn't start (${r.why})`;
    const ran = r.jobs.filter(j => j.ran), badJ = ran.filter(j => !j.ok);
    return `${r.green ? '✓' : '✗'} ${l}: ${ran.length} job${ran.length === 1 ? '' : 's'}, ${r.minutes} min` + (badJ.length ? `, failed: ${badJ.map(j => j.name).join(', ')}` : '') + (r.release ? `, release ${r.release.tag} with ${r.release.assets.length} file${r.release.assets.length === 1 ? '' : 's'}` : '') + (r.pages ? ', site deployed' : '');
  };
  return { ok: true, doc: c.doc, runs, events, code, output: Object.entries(runs).map(([k, r]) => line(k, r)).join('\n') };
}
