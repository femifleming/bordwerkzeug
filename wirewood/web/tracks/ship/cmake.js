// A small CMake (enough of the language to describe a plug-in and its tests), read three times:
// as a Mac, as Windows and as Linux. Then a pretend CI run: configure, build, ctest, with logs
// shaped like GitHub's. No DOM, no compiler: the "programs" are descriptions in a scenario.
//
//   configure(text, os)        -> { ok, error, line, messages, targets, tests, vars }
//   ciRun(text, scenario)      -> { runs: { macOS, Windows, Linux }, green }  each run has .log, .green, .tests
//   SCENARIOS                  the projects the lessons build

export const OSES = ['macOS', 'Windows', 'Linux'];
const SYSTEM = {
  macOS: { APPLE: '1', UNIX: '1', CMAKE_SYSTEM_NAME: 'Darwin', CMAKE_CXX_COMPILER_ID: 'AppleClang', compiler: 'AppleClang 16.0.0.16000026', dir: '/Users/runner/work/glimmer/glimmer', exe: '', stack: 8 << 20 },
  Windows: { WIN32: '1', MSVC: '1', CMAKE_SYSTEM_NAME: 'Windows', CMAKE_CXX_COMPILER_ID: 'MSVC', compiler: 'MSVC 19.42.34435.0', dir: 'D:\\a\\glimmer\\glimmer', exe: '.exe', stack: 1 << 20 },
  Linux: { UNIX: '1', LINUX: '1', CMAKE_SYSTEM_NAME: 'Linux', CMAKE_CXX_COMPILER_ID: 'GNU', compiler: 'GNU 13.3.0', dir: '/home/runner/work/glimmer/glimmer', exe: '', stack: 8 << 20 },
};
export const DEFAULT_STACK = { macOS: SYSTEM.macOS.stack, Windows: SYSTEM.Windows.stack, Linux: SYSTEM.Linux.stack };

export class CMakeError extends Error { constructor(line, message) { super(message); this.line = line; } }

// ------------------------------------------------------------------ reading: commands and their words

/** text -> [{ name, args: [{ v, q (quoted), paren }], line }] */
export function commands(text) {
  const out = []; let i = 0, line = 1;
  const s = String(text);
  const ws = () => { for (;;) { const c = s[i]; if (c === '\n') { line++; i++; } else if (c === ' ' || c === '\t' || c === '\r') i++; else if (c === '#') { if (s.startsWith('#[[', i)) { const e = s.indexOf(']]', i); const end = e < 0 ? s.length : e + 2; line += (s.slice(i, end).match(/\n/g) || []).length; i = end; } else { while (i < s.length && s[i] !== '\n') i++; } } else return; } };
  for (;;) {
    ws();
    if (i >= s.length) break;
    const m = /^[A-Za-z_][\w]*/.exec(s.slice(i));
    if (!m) throw new CMakeError(line, `I expected a command name here, like set( or add_executable(, not "${s.slice(i).split('\n')[0].slice(0, 20)}"`);
    const name = m[0], at = line;
    i += name.length;
    while (s[i] === ' ' || s[i] === '\t') i++;
    if (s[i] !== '(') throw new CMakeError(line, `${name} needs ( ) after it: ${name}(...)`);
    i++;
    const args = []; let depth = 0;
    for (;;) {
      ws();
      if (i >= s.length) throw new CMakeError(at, `${name}( is never closed with )`);
      const c = s[i];
      if (c === ')') { if (!depth) { i++; break; } depth--; args.push({ v: ')', paren: true }); i++; continue; }
      if (c === '(') { depth++; args.push({ v: '(', paren: true }); i++; continue; }
      if (c === '"') {
        let v = ''; i++;
        while (i < s.length && s[i] !== '"') { if (s[i] === '\\' && i + 1 < s.length) { v += s[i + 1] === 'n' ? '\n' : s[i + 1]; i += 2; continue; } if (s[i] === '\n') line++; v += s[i++]; }
        if (i >= s.length) throw new CMakeError(at, 'a " quote is opened but never closed');
        i++; args.push({ v, q: true }); continue;
      }
      let v = '';
      while (i < s.length && !/[\s()"#]/.test(s[i])) v += s[i++];
      args.push({ v });
    }
    out.push({ name: name.toLowerCase(), raw: name, args, line: at });
  }
  return out;
}

const FALSY = /^(0|OFF|NO|FALSE|N|IGNORE|NOTFOUND|.*-NOTFOUND)$/i, TRUTHY = /^(1|ON|YES|TRUE|Y|[1-9]\d*)$/i;

// ------------------------------------------------------------------ running it, as one system

export function configure(text, os) {
  const sys = SYSTEM[os];
  const vars = { CMAKE_SYSTEM_NAME: sys.CMAKE_SYSTEM_NAME, CMAKE_CXX_COMPILER_ID: sys.CMAKE_CXX_COMPILER_ID, CMAKE_BUILD_TYPE: 'Release', CMAKE_SOURCE_DIR: sys.dir, CMAKE_BINARY_DIR: sys.dir + (os === 'Windows' ? '\\build' : '/build') };
  for (const k of ['APPLE', 'WIN32', 'UNIX', 'LINUX', 'MSVC']) if (sys[k]) vars[k] = sys[k];
  const res = { ok: true, os, messages: [], targets: {}, tests: [], vars, juce: false, testing: false, project: null };
  let cmds;
  try { cmds = commands(text); } catch (e) { return { ...res, ok: false, error: e.message, line: e.line }; }
  const exp = s => s.replace(/\$\{(\w+)\}/g, (_, k) => vars[k] ?? '');
  // expand arguments: unquoted ones split on ; into several (that's how CMake lists work)
  const words = args => args.flatMap(a => a.paren ? [a.v] : a.q ? [exp(a.v)] : exp(a.v).split(';').filter(x => x !== ''));
  const fail = (c, m) => { throw new CMakeError(c.line, m); };
  const target = (c, name, what) => { const t = res.targets[name]; if (!t) fail(c, `Cannot specify ${what} for target "${name}" which is not built by this project.`); return t; };

  function cond(c, toks) {
    // toks are { v, q, paren }: unquoted words that name a variable are read as that variable
    let p = 0;
    const val = t => (t.q ? t.v : vars[t.v] !== undefined ? vars[t.v] : t.v);
    const truth = t => {
      if (t.q) return TRUTHY.test(t.v);
      if (TRUTHY.test(t.v)) return true;
      if (FALSY.test(t.v) || t.v === '') return false;
      const v = vars[t.v];
      return v !== undefined && !FALSY.test(v) && v !== '';
    };
    const peek = () => toks[p];
    function primary() {
      const t = toks[p++];
      if (!t) fail(c, 'if() ends too soon: if(APPLE), if(WIN32), if(UNIX AND NOT APPLE)...');
      if (t.paren && t.v === '(') { const v = or(); if (!toks[p] || toks[p].v !== ')') fail(c, 'a ( inside if() is never closed'); p++; return v; }
      if (!t.q && t.v === 'NOT') return !primary();
      if (!t.q && t.v === 'DEFINED') { const n = toks[p++]; return !!n && vars[n.v] !== undefined; }
      if (!t.q && t.v === 'TARGET') { const n = toks[p++]; return !!n && !!res.targets[exp(n.v)]; }
      if (!t.q && t.v === 'EXISTS') { p++; return false; }
      const op = peek();
      if (op && !op.q && /^(STREQUAL|EQUAL|LESS|GREATER|MATCHES|VERSION_LESS|VERSION_GREATER|VERSION_EQUAL|VERSION_GREATER_EQUAL|VERSION_LESS_EQUAL)$/.test(op.v)) {
        p++; const b = toks[p++];
        if (!b) fail(c, `${op.v} needs something on its right`);
        const A = exp(val(t)), B = exp(val(b));
        if (op.v === 'STREQUAL') return A === B;
        if (op.v === 'EQUAL') return +A === +B;
        if (op.v === 'LESS') return +A < +B;
        if (op.v === 'GREATER') return +A > +B;
        if (op.v === 'MATCHES') return new RegExp(B).test(A);
        const cv = cmpVersion(A, B);
        return { VERSION_LESS: cv < 0, VERSION_GREATER: cv > 0, VERSION_EQUAL: cv === 0, VERSION_GREATER_EQUAL: cv >= 0, VERSION_LESS_EQUAL: cv <= 0 }[op.v];
      }
      return truth({ ...t, v: t.q ? exp(t.v) : t.v });
    }
    function and() { let a = primary(); while (peek() && !peek().q && peek().v === 'AND') { p++; const b = primary(); a = a && b; } return a; }
    function or() { let a = and(); while (peek() && !peek().q && peek().v === 'OR') { p++; const b = and(); a = a || b; } return a; }
    if (!toks.length) fail(c, 'if() is empty: say what to test, like if(APPLE)');
    const v = or();
    if (p < toks.length) fail(c, `I don't understand "${toks.slice(p).map(t => t.v).join(' ')}" in if(): join tests with AND / OR, put NOT in front`);
    return v;
  }

  // find the end of a block (if ... endif, foreach ... endforeach) and its else branches
  function blockEnd(from, open, close) {
    let d = 0;
    for (let k = from; k < cmds.length; k++) {
      if (cmds[k].name === open) d++;
      else if (cmds[k].name === close) { d--; if (!d) return k; }
    }
    throw new CMakeError(cmds[from].line, `${cmds[from].raw}() has no ${close}()`);
  }

  function run(from, to) {
    for (let k = from; k < to; k++) {
      const c = cmds[k], a = words(c.args);
      switch (c.name) {
        case 'cmake_minimum_required': break;
        case 'project': res.project = a[0]; vars.PROJECT_NAME = vars.CMAKE_PROJECT_NAME = a[0]; if (a.includes('VERSION')) vars.PROJECT_VERSION = a[a.indexOf('VERSION') + 1]; break;
        case 'set': {
          if (!a.length) fail(c, 'set() needs a name: set(NAME value)');
          const ci = a.indexOf('CACHE'), vals = a.slice(1, ci < 0 ? undefined : ci);
          if (ci >= 0 && vars[a[0]] !== undefined) break;
          if (!vals.length) delete vars[a[0]]; else vars[a[0]] = vals.join(';');
          break;
        }
        case 'option': if (vars[a[0]] === undefined) vars[a[0]] = a[2] || 'OFF'; break;
        case 'list': {
          if (a[0] !== 'APPEND') fail(c, 'this little CMake knows list(APPEND NAME values...)');
          const cur = vars[a[1]] ? vars[a[1]].split(';') : [];
          vars[a[1]] = cur.concat(a.slice(2)).join(';');
          break;
        }
        case 'message': {
          const kinds = ['STATUS', 'WARNING', 'FATAL_ERROR', 'SEND_ERROR', 'NOTICE', 'AUTHOR_WARNING', 'DEPRECATION'];
          const kind = kinds.includes(a[0]) ? a[0] : 'NOTICE', text = (kinds.includes(a[0]) ? a.slice(1) : a).join('');
          res.messages.push([kind, text, c.line]);
          if (kind === 'FATAL_ERROR') fail(c, text);
          break;
        }
        case 'if': {
          const end = blockEnd(k, 'if', 'endif');
          // the branches: if, elseif..., else
          const branches = [[k, c]]; let d = 0;
          for (let j = k + 1; j < end; j++) {
            const n = cmds[j].name;
            if (n === 'if') d++; else if (n === 'endif') d--;
            else if (!d && (n === 'elseif' || n === 'else')) branches.push([j, cmds[j]]);
          }
          branches.push([end, null]);
          for (let b = 0; b < branches.length - 1; b++) {
            const [at, bc] = branches[b];
            if (bc.name === 'else' || cond(bc, bc.args.map(x => (x.paren ? x : { ...x, v: x.q ? x.v : x.v.replace(/\$\{(\w+)\}/g, (_, n) => vars[n] ?? '') })))) { run(at + 1, branches[b + 1][0]); break; }
          }
          k = end;
          break;
        }
        case 'foreach': {
          const end = blockEnd(k, 'foreach', 'endforeach');
          const [v, ...rest] = a;
          const items = rest[0] === 'IN' ? (rest[1] === 'LISTS' ? rest.slice(2).flatMap(n => (vars[n] || '').split(';').filter(Boolean)) : rest.slice(2)) : rest;
          for (const it of items) { vars[v] = it; run(k + 1, end); }
          k = end;
          break;
        }
        case 'elseif': case 'else': case 'endif': fail(c, `${c.raw}() without an if() before it`); break;
        case 'endforeach': fail(c, 'endforeach() without a foreach() before it'); break;
        case 'enable_testing': res.testing = true; break;
        case 'include': case 'find_package': case 'add_subdirectory': case 'set_property': case 'include_directories': case 'add_compile_options': case 'add_compile_definitions':
          if ((c.name === 'add_subdirectory' || c.name === 'find_package') && /juce/i.test(a[0] || '')) res.juce = true;
          if (c.name === 'include' && /FetchContent/.test(a[0] || '')) break;
          break;
        case 'fetchcontent_declare': case 'fetchcontent_makeavailable': if (/juce/i.test(a.join(' '))) res.juce = true; break;
        case 'add_executable': case 'add_library': {
          const [name, ...srcs] = a;
          if (!name) fail(c, `${c.raw}() needs a name first`);
          if (res.targets[name]) fail(c, `${c.raw} cannot create target "${name}" because another target with the same name already exists.`);
          res.targets[name] = { name, kind: c.name === 'add_executable' ? 'exe' : 'lib', sources: srcs.filter(x => !/^(STATIC|SHARED|INTERFACE|OBJECT|WIN32|MACOSX_BUNDLE)$/.test(x)), linkOptions: [], defs: [], libs: [], formats: [], line: c.line };
          break;
        }
        case 'juce_add_plugin': case 'juce_add_gui_app': case 'juce_add_console_app': {
          if (!res.juce) fail(c, `Unknown CMake command "${c.raw}".\n(it's JUCE's own command: it exists after add_subdirectory(JUCE) or find_package(JUCE))`);
          const [name, ...kv] = a;
          const KEYS = /^(VERSION|COMPANY_NAME|BUNDLE_ID|PLUGIN_MANUFACTURER_CODE|PLUGIN_CODE|FORMATS|PRODUCT_NAME|IS_SYNTH|NEEDS_MIDI_INPUT|DESCRIPTION|ICON_BIG|LV2URI|COPY_PLUGIN_AFTER_BUILD|NEEDS_CURL|IS_MIDI_EFFECT|MICROPHONE_PERMISSION_ENABLED)$/;
          const opts = {}; let key = null;
          for (const w of kv) { if (KEYS.test(w)) { key = w; opts[key] = []; } else if (key) opts[key].push(w); else fail(c, `${w}: ${c.raw} wants KEY value pairs after the name (FORMATS VST3 AU, PRODUCT_NAME "x")`); }
          const formats = c.name === 'juce_add_plugin' ? (opts.FORMATS || []) : ['Standalone'];
          for (const f of formats) if (!/^(VST3|AU|AUv3|AAX|Standalone|LV2|VST|Unity)$/.test(f)) fail(c, `JUCE doesn't know a plug-in format "${f}" (VST3 AU LV2 Standalone ...)`);
          res.targets[name] = { name, kind: 'plugin', sources: [], linkOptions: [], defs: [], libs: [], formats, product: (opts.PRODUCT_NAME || [name])[0], line: c.line };
          break;
        }
        case 'target_sources': target(c, a[0], 'sources').sources.push(...a.slice(1).filter(x => !/^(PRIVATE|PUBLIC|INTERFACE)$/.test(x))); break;
        case 'target_link_options': target(c, a[0], 'link options').linkOptions.push(...a.slice(1).filter(x => !/^(PRIVATE|PUBLIC|INTERFACE)$/.test(x))); break;
        case 'target_compile_definitions': target(c, a[0], 'compile definitions').defs.push(...a.slice(1).filter(x => !/^(PRIVATE|PUBLIC|INTERFACE)$/.test(x))); break;
        case 'target_compile_options': case 'target_include_directories': case 'target_compile_features': target(c, a[0], c.name.replace('target_', '').replace(/_/g, ' ')); break;
        case 'target_link_libraries': target(c, a[0], 'link libraries').libs.push(...a.slice(1).filter(x => !/^(PRIVATE|PUBLIC|INTERFACE)$/.test(x))); break;
        case 'set_target_properties': target(c, a[0], 'properties'); break;
        case 'add_test': {
          let name, cmd;
          if (a[0] === 'NAME') { name = a[1]; cmd = a[a.indexOf('COMMAND') + 1]; if (!a.includes('COMMAND')) fail(c, 'add_test(NAME x COMMAND program)'); }
          else { name = a[0]; cmd = a[1]; }
          if (!name || !cmd) fail(c, 'add_test(NAME x COMMAND program)');
          res.tests.push({ name, cmd, line: c.line });
          break;
        }
        case 'function': case 'macro': fail(c, `this little CMake doesn't do ${c.raw}() (real CMake does)`); break;
        default: fail(c, `Unknown CMake command "${c.raw}".`);
      }
    }
  }
  try { run(0, cmds.length); }
  catch (e) { if (!(e instanceof CMakeError)) throw e; return { ...res, ok: false, error: e.message, line: e.line }; }
  if (res.tests.length && !res.testing) res.messages.push(['WARNING', 'add_test() without enable_testing(): ctest will find no tests', 0]);
  return res;
}

export function cmpVersion(a, b) {
  const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d < 0 ? -1 : 1; }
  return 0;
}

/** what one plug-in target becomes on one system */
export function outputsOf(t, os) {
  if (t.kind === 'exe') return [t.name + SYSTEM[os].exe];
  if (t.kind === 'lib') return [(os === 'Windows' ? '' : 'lib') + t.name + (os === 'Windows' ? '.lib' : '.a')];
  const p = t.product || t.name, out = [];
  for (const f of t.formats) {
    if (f === 'VST3') out.push(p + '.vst3');
    if (f === 'AU' && os === 'macOS') out.push(p + '.component');
    if (f === 'LV2') out.push(p + '.lv2');
    if (f === 'Standalone') out.push(os === 'macOS' ? p + '.app' : os === 'Windows' ? p + '.exe' : p);
  }
  return out;
}
/** the formats JUCE actually makes here (AU only exists on a Mac) */
export const formatsOn = (t, os) => (t.formats || []).filter(f => f !== 'AU' || os === 'macOS');

// ------------------------------------------------------------------ stacks: how much room a program gets for its local variables

/** the stack a program gets on this system, from its link options -> { bytes, problems: [linker errors], warnings } */
export function stackOf(t, os) {
  let bytes = SYSTEM[os].stack;
  const problems = [], warnings = [];
  for (const o of t.linkOptions) {
    const win = /^\/STACK:(0x[0-9a-f]+|\d+)/i.exec(o);
    const mac = /^-Wl,-stack_size,(0x[0-9a-f]+|\d+)$/i.exec(o);
    if (win) {
      if (os === 'Windows') bytes = Number(win[1]);
      else problems.push(os === 'macOS' ? `clang++: error: no such file or directory: '${o}'` : `c++: error: ${o}: No such file or directory`);
    } else if (mac) {
      if (os === 'macOS') bytes = Number(mac[1]);
      else if (os === 'Windows') warnings.push(`LINK : warning LNK4044: unrecognized option '/${o.slice(1)}'; ignored`);
      else problems.push(`/usr/bin/ld: unrecognized option '-stack_size'`);
    } else if (/^-Wl,/.test(o) && os === 'Windows') warnings.push(`LINK : warning LNK4044: unrecognized option '/${o.slice(1)}'; ignored`);
  }
  return { bytes, problems, warnings };
}
export const mb = b => (b / 1048576).toFixed(b % 1048576 ? 1 : 0) + ' MB';

// ------------------------------------------------------------------ the projects

export const SCENARIOS = {
  // a plug-in: what the build makes on each system
  plugin: { files: ['src/Glimmer.cpp', 'src/Editor.cpp'], programs: {} },
  // Neurosonde's real 2026-11-29 story: the radio test keeps 1.5 MB on the stack
  radio: {
    files: ['src/Radio.cpp', 'src/Core.cpp', 'tests/RadioTest.cpp', 'tests/CoreCheck.cpp'],
    programs: {
      CoreCheck: { stack: 200 << 10, seconds: 0.04, says: 'core: 41 checks, all fine' },
      RadioTest: { stack: 1.5 * 1048576, seconds: 0.31, says: 'radio: fake receiver, 3 s of audio, 12 retunes: fine' },
    },
  },
};

function pad(name, n = 32) { return name + ' ' + '.'.repeat(Math.max(3, n - name.length)); }

/** configure, build and test on all three systems */
export function ciRun(text, scenarioName = 'plugin') {
  const sc = SCENARIOS[scenarioName];
  const runs = {};
  for (const os of OSES) {
    const sys = SYSTEM[os], log = [], R = { os, log: '', green: false, stage: 'configure', tests: [], outputs: [], stacks: {} };
    const build = os === 'Windows' ? 'D:\\a\\glimmer\\glimmer\\build' : sys.dir + '/build';
    log.push(`##[group]Run cmake -B build ${os === 'Windows' ? '-A x64' : '-G Ninja -DCMAKE_BUILD_TYPE=Release'}`);
    log.push(`-- The CXX compiler identification is ${sys.compiler}`);
    const c = configure(text, os);
    for (const [k, m, l] of c.messages || []) log.push(k === 'STATUS' || k === 'NOTICE' ? `-- ${m}` : `CMake ${k === 'FATAL_ERROR' ? 'Error' : 'Warning'} at CMakeLists.txt:${l}:\n  ${m}`);
    if (!c.ok) {
      log.push(`CMake Error at CMakeLists.txt:${c.line} :`, '  ' + c.error.split('\n').join('\n  '), '', '-- Configuring incomplete, errors occurred!', '##[error]Process completed with exit code 1.');
      R.error = c.error; R.line = c.line; R.log = log.join('\n'); runs[os] = R; continue;
    }
    log.push('-- Configuring done (1.8s)', '-- Generating done (0.0s)', `-- Build files have been written to: ${build}`, '##[endgroup]');
    R.config = c;
    // build
    R.stage = 'build';
    log.push('##[group]Run cmake --build build --config Release');
    const targets = Object.values(c.targets);
    let step = 0, failed = null;
    const total = targets.reduce((n, t) => n + t.sources.length + 1, 0);
    for (const t of targets) {
      for (const s of t.sources) {
        step++;
        if (!sc.files.includes(s)) { failed = `CMake Error at CMakeLists.txt:${t.line} (${t.kind === 'plugin' ? 'target_sources' : 'add_executable'}):\n  Cannot find source file:\n\n    ${s}\n\n  (this project has: ${sc.files.join(', ')})`; break; }
        log.push(os === 'Windows' ? `  ${s.split('/').pop()}` : `[${step}/${total}] Building CXX object CMakeFiles/${t.name}.dir/${s}.o`);
      }
      if (failed) break;
      step++;
      const st = stackOf(t, os);
      R.stacks[t.name] = st.bytes;
      log.push(...st.warnings.map(w => '  ' + w));
      if (st.problems.length) {
        log.push(os === 'Windows' ? '' : `[${step}/${total}] Linking CXX executable ${t.name}`, `FAILED: ${t.name}`, ...st.problems, os === 'Linux' ? 'collect2: error: ld returned 1 exit status' : 'clang++: error: linker command failed with exit code 1 (use -v to see invocation)', 'ninja: build stopped: subcommand failed.');
        failed = 'link'; break;
      }
      const outs = outputsOf(t, os); R.outputs.push(...outs);
      log.push(os === 'Windows' ? `  ${t.name}.vcxproj -> ${build}\\Release\\${outs[0] || t.name}` : `[${step}/${total}] Linking CXX ${t.kind === 'exe' ? 'executable' : t.kind === 'lib' ? 'static library' : 'shared module'} ${outs.join(', ')}`);
    }
    if (failed) {
      if (failed !== 'link') log.push(failed);
      log.push('##[error]Process completed with exit code 1.');
      R.error = failed === 'link' ? 'the link step failed' : 'a source file is missing'; R.log = log.join('\n'); runs[os] = R; continue;
    }
    log.push('##[endgroup]');
    // test
    R.stage = 'test';
    if (c.tests.length) {
      log.push('##[group]Run ctest -C Release --output-on-failure', `Test project ${build}`);
      const res = [];
      c.tests.forEach((t, k) => {
        const prog = sc.programs[t.cmd], tgt = c.targets[t.cmd];
        const n = `${k + 1}/${c.tests.length}`;
        log.push(`      Start ${k + 1}: ${t.name}`);
        if (!tgt || !prog) { res.push({ name: t.name, pass: false, code: 'Not Run' }); log.push(`Could not find executable ${t.cmd}`, `${n} Test #${k + 1}: ${pad(t.name)}***Not Run   0.00 sec`); return; }
        const have = R.stacks[t.cmd] ?? sys.stack;
        if (prog.stack > have) {
          const code = os === 'Windows' ? 'Exit code 0xc00000fd' : 'SegFault';
          res.push({ name: t.name, pass: false, code, need: prog.stack, have });
          log.push(`${n} Test #${k + 1}: ${pad(t.name)}${os === 'Windows' ? code + '\n***Exception: ' : '***Exception: SegFault'}  ${prog.seconds.toFixed(2)} sec`);
        } else {
          res.push({ name: t.name, pass: true, need: prog.stack, have });
          log.push(prog.says, `${n} Test #${k + 1}: ${pad(t.name)}   Passed    ${prog.seconds.toFixed(2)} sec`);
        }
      });
      const bad = res.filter(r => !r.pass);
      log.push('', `${Math.round(100 * (res.length - bad.length) / res.length)}% tests passed, ${bad.length} tests failed out of ${res.length}`, '', 'Total Test time (real) =   0.41 sec');
      if (bad.length) log.push('', 'The following tests FAILED:', ...bad.map(b => `\t  ${c.tests.findIndex(t => t.name === b.name) + 1} - ${b.name} (${b.code})`), 'Errors while running CTest', '##[error]Process completed with exit code 8.');
      else log.push('##[endgroup]');
      R.tests = res;
      R.green = !bad.length;
    } else R.green = true;
    if (R.green) R.stage = 'done';
    R.log = log.join('\n');
    runs[os] = R;
  }
  return { runs, green: OSES.every(o => runs[o].green) };
}
