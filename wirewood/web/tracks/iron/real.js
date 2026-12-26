// The lab's other tools: the ones a firmware writer runs in a terminal. No DOM: node tests import this file.
//
//   splitFiles(text)            one editor, many files: a line  /* ==== file: voice.c ==== */  starts each one
//   runSan(ww, code, step)      step.san: 'address,undefined' or 'thread': the program built with clang's sanitizers
//   runBuild(ww, code, step)    step.build: every .c file compiled, then linked, then run
//   runVariants(ww, code, step) step.variants: the same C built several ways (-DBLOCK=95, -DNDEBUG)
//   runImage(ww, code, step)    step.image: the editor holds a linker script; the chip's linker makes a real image
//
// c.run always builds one file with one set of flags, so these go through py.run: a small Python program
// (standard library only) writes nothing outside its own temporary folder, runs the tools and prints JSON.
import { parseClang, friendlyC } from './clang.js';

const DRIVER = String.raw`import json, os, shutil, subprocess, sys
spec = json.load(open('spec.json'))
if sys.platform == 'win32':      # the sanitizers' library sits beside clang, and a missing one must not open a window and wait
    import ctypes
    ctypes.windll.kernel32.SetErrorMode(0x8003)
    if shutil.which('clang'):
        os.environ['PATH'] += os.pathsep + subprocess.run(['clang', '-print-runtime-dir'], capture_output=True, text=True).stdout.strip()
else:
    os.environ['PATH'] = os.environ.get('PATH', '') + ':/usr/bin:/bin:/usr/local/bin:/opt/homebrew/bin'
os.environ.update(spec.get('env') or {})
here = os.getcwd()
def have(t):
    p = shutil.which(t)
    if p and sys.platform == 'darwin' and p.startswith('/usr/bin/'):      # a stub until Apple's command line tools are there
        return subprocess.run(['/usr/bin/xcode-select', '-p'], capture_output=True).returncode == 0
    return bool(p)
missing = [t for t in spec['need'] if not have(t)]
done = {}
if not missing:
    for c in spec['cmds']:
        if sys.platform == 'win32':      # no libm there, and no ./ in front of a program
            c['argv'] = [os.path.join(here, a[2:]) if a.startswith('./') else a for a in c['argv'] if a != '-lm']
        if any(done.get(n, {}).get('status') != 0 for n in c.get('after', [])):
            continue
        try:
            r = subprocess.run(c['argv'], capture_output=True, timeout=c.get('seconds', 10), stdin=subprocess.DEVNULL)
            out, err, status, late = r.stdout, r.stderr, r.returncode, False
        except subprocess.TimeoutExpired as e:
            out, err, status, late = e.stdout or b'', e.stderr or b'', 1, True
        clean = lambda b: b.decode('utf8', 'replace').replace(here + '/', '').replace(os.path.realpath(here) + '/', '')[:60000]
        done[c['id']] = {'cmd': ' '.join(c['argv']), 'status': status, 'out': clean(out), 'err': clean(err), 'late': late}
print(json.dumps({'missing': missing, 'done': done}))
`;

const MARK = /^\s*\/\*\s*=+\s*file:\s*([\w./-]+)\s*=+\s*\*\/\s*$/;

/** -> { files: { name: text }, at: { name: first editor line of its text }, order } */
export function splitFiles(text, first = 'main.c') {
  const files = {}, at = {}, order = [];
  let name = null;
  const add = (n, line) => { name = n; files[n] = []; at[n] = line; order.push(n); };
  String(text || '').split('\n').forEach((l, i) => {
    const m = l.match(MARK);
    if (m) { add(m[1].replace(/^[./]+/, ''), i + 2); return; }
    if (name === null) { if (!l.trim()) return; add(first, i + 1); }
    files[name].push(l);
  });
  for (const n of order) files[n] = files[n].join('\n').replace(/\s*$/, '\n');
  return { files, at, order };
}

async function drive(ww, files, need, cmds, seconds = 30) {
  const r = await ww.api('py.run', { files: { ...files, 'main.py': DRIVER, 'spec.json': JSON.stringify({ need, cmds, env: { ASAN_OPTIONS: 'detect_leaks=0', TSAN_OPTIONS: 'halt_on_error=0' } }) }, main: 'main.py', seconds });
  if (!r) return { error: 'the computer didn\'t answer' };
  if (r.missing) return { missing: ['python'] };
  let j = null;
  try { j = JSON.parse(String(r.stdout).trim().split('\n').pop()); } catch (e) { return { error: 'the tools didn\'t answer: ' + String(r.stderr || r.errors || '').split('\n').filter(Boolean).slice(-1) }; }
  if (j.missing.length) return { missing: j.missing };
  return { done: j.done };
}
const gone = m => ({ ok: false, missing: m, stage: 'missing', output: `This step uses ${m.join(' and ')}, which isn't on this computer. Read it, and go on.` });

/** compile messages -> { line, lines, error } in the editor's own line numbers */
function problem(errors, names, lineOf) {
  const all = parseClang(errors, names).filter(e => e.kind !== 'warning');
  const first = all[0];
  if (!first) return { error: 'It didn\'t compile: ' + String(errors).split('\n').filter(Boolean).slice(0, 2).join(' / ') };
  const l = lineOf(first.file, first.line);
  return { line: l || undefined, error: (l ? `line ${l}: ` : first.file + ': ') + friendlyC(first.msg), lines: all.slice(0, 6).map(e => [lineOf(e.file, e.line), friendlyC(e.msg)]).filter(([x]) => x) };
}

// ------------------------------------------------------------------ sanitizers

const plain = {
  'heap-buffer-overflow': 'a read or write past the end of memory from malloc', 'stack-buffer-overflow': 'a read or write past the end of a local array',
  'global-buffer-overflow': 'a read or write past the end of a global array', 'heap-use-after-free': 'memory used after it was given back with free',
  'stack-use-after-scope': 'a local used after its { } ended', 'stack-use-after-return': 'a local used after its function returned', SEGV: 'an address that isn\'t yours at all',
};

/** what clang's sanitizers wrote on stderr -> [{ tool, line, fn, msg, what }], each place once */
export function parseSan(text) {
  const out = [], lines = String(text || '').split('\n');
  const push = r => { if (!out.some(o => o.line === r.line && o.what === r.what && o.tool === r.tool)) out.push(r); };
  lines.forEach((l, i) => {
    let m;
    if ((m = l.match(/(main\.c|rig):(\d+):\d+: runtime error: (.*)$/))) { push({ tool: 'UBSan', line: m[1] === 'rig' ? 0 : +m[2], what: m[3].split(',')[0].replace(/-?\d+/g, 'n'), msg: m[3] }); return; }
    if (!(m = l.match(/(?:ERROR|WARNING): (Address|Thread)Sanitizer: ([\w-]+(?: race)?)/))) return;
    const frames = [];
    let where = null, access = null;
    for (let k = i + 1; k < lines.length && !/^SUMMARY/.test(lines[k]); k++) {
      const f = lines[k].match(/#\d+ (?:0x[0-9a-f]+ in )?(\S+) (?:.*\/)?(main\.c|rig):(\d+)/);
      if (f) frames.push({ fn: f[1], line: f[2] === 'rig' ? 0 : +f[3] });
      const g = lines[k].match(/Location is global '(\w+)'/);
      if (g) where = g[1];
      const a = lines[k].match(/^\s*(READ|WRITE) of size (\d+)/);
      if (a && !access) access = `a ${a[1].toLowerCase()} of ${a[2]} bytes`;
    }
    const mine = frames.find(f => f.line) || frames[0] || { fn: '?', line: 0 };
    if (m[1] === 'Thread') { const other = frames.find(f => f.line && f.fn !== mine.fn); push({ tool: 'TSan', line: mine.line, fn: mine.fn, what: 'race ' + (where || mine.line), msg: `data race${where ? ' on ' + where : ''}: ${mine.fn}${other ? ' and ' + other.fn : ''} touch it at the same time` }); }
    else push({ tool: 'ASan', line: mine.line, fn: mine.fn, what: m[2], msg: `${m[2]} in ${mine.fn}: ${plain[m[2]] || 'a wrong memory access'}${access ? ' (' + access + ')' : ''}` });
  });
  return out;
}

export async function runSan(ww, code, step, kit) {
  const src = code + '\n#line 1 "rig"\n' + kit + (step.harness || '');
  const argv = ['clang', '-std=c11', '-g', '-O1', '-w', '-fsanitize=' + step.san, 'main.c', '-o', 'prog', '-lm', ...(step.san === 'thread' ? ['-pthread'] : [])];
  const d = await drive(ww, { 'main.c': src }, ['clang'], [{ id: 'cc', argv, seconds: 20 }, { id: 'run', argv: ['./prog'], after: ['cc'], seconds: 10 }]);
  if (d.missing) return gone(d.missing);
  if (d.error) return { ok: false, stage: 'tool', error: d.error };
  const cc = d.done.cc, run = d.done.run;
  const said = cc.err + cc.out;      // Windows' linker complains on stdout
  if (cc.status !== 0 && /clang_rt|cannot find.*(asan|ubsan|tsan)/i.test(said)) return gone(['clang\'s sanitizers']);
  if (cc.status !== 0) {
    const p = problem(cc.err, ['main.c', 'rig'], (f, l) => (f === 'rig' ? 0 : l));
    return { ok: false, stage: 'compile', ...p, output: said.split('\n').slice(0, 12).join('\n') };
  }
  if ((run.status >>> 0) === 0xC0000135) return gone(['clang\'s sanitizers']);      // Windows: a library was not found
  const san = parseSan(run.err), first = san.find(s => s.line);
  return { ok: !run.late, stage: 'run', stdout: run.out, stderr: run.err, san, sanRan: true, cmd: argv.join(' '), line: first ? first.line : undefined, lines: san.filter(s => s.line).map(s => [s.line, s.msg]), error: run.late ? 'It ran for 10 seconds without finishing: is there a loop that never ends?' : undefined };
}

// ------------------------------------------------------------------ many files

/** what the linker complained about -> { undefined: [names], duplicate: [names] } (Apple's ld, GNU ld and lld) */
export function parseLink(text) {
  const t = String(text || ''), und = new Set(), dup = new Set();
  let m;
  const bare = s => s.replace(/^_/, '');
  const mac = t.match(/Undefined symbols[^\n]*\n([\s\S]*)/);
  if (mac) for (const x of mac[1].matchAll(/^\s+"([^"]+)", referenced from/gm)) und.add(bare(x[1]));
  for (const re of [/undefined reference to [`']([\w.]+)'/g, /undefined symbol: ([\w.]+)/g]) while ((m = re.exec(t))) und.add(m[1]);
  for (const x of t.matchAll(/duplicate symbol '([^']+)'/g)) dup.add(bare(x[1]));
  for (const re of [/multiple definition of [`']([\w.]+)'/g, /duplicate symbol: ([\w.]+)/g]) while ((m = re.exec(t))) dup.add(m[1]);
  return { undefined: [...und], duplicate: [...dup] };
}

export async function runBuild(ww, code, step) {
  const mine = splitFiles(code), files = { ...mine.files, ...(step.build.files || {}) };
  const cs = Object.keys(files).filter(f => /\.c$/.test(f)), objs = cs.map(f => f.replace(/\.c$/, '.o'));
  const cmds = cs.map(f => ({ id: f, argv: ['clang', '-std=c11', '-Wall', '-g', '-c', f, '-o', f.replace(/\.c$/, '.o')], seconds: 20 }));
  cmds.push({ id: 'link', argv: ['clang', ...objs, '-o', 'prog', '-lm'], after: cs, seconds: 20 }, { id: 'run', argv: ['./prog'], after: ['link'], seconds: 10 });
  const d = await drive(ww, files, ['clang'], cmds);
  if (d.missing) return gone(d.missing);
  if (d.error) return { ok: false, stage: 'tool', error: d.error };
  const made = cmds.map(c => { const r = d.done[c.id]; return { id: c.id, cmd: c.argv.join(' '), state: !r ? 'not reached' : r.status === 0 ? 'ok' : 'failed', text: r ? r.err.trim() : '' }; });
  const out = { made, files: Object.keys(files), stage: 'run', ok: true };
  const bad = cs.find(f => d.done[f].status !== 0);
  if (bad) {
    const err = cs.map(f => d.done[f].err).join('');
    const at = (f, l) => (mine.at[f] ? mine.at[f] + l - 1 : 0);
    return { ...out, ok: false, stage: 'compile', ...problem(err, Object.keys(files), at), output: err.split('\n').slice(0, 14).join('\n') };
  }
  const link = d.done.link;
  if (link.status !== 0) {
    const l = parseLink(link.err);
    const say = [l.undefined.length ? `undefined: ${l.undefined.join(', ')} (some file uses it, and no file makes it)` : '', l.duplicate.length ? `made twice: ${l.duplicate.join(', ')} (two object files each hold their own)` : ''].filter(Boolean).join('; ');
    return { ...out, ok: false, stage: 'link', link: l, error: 'The linker stopped. ' + (say || link.err.split('\n')[0]), output: link.err.trim().split('\n').slice(0, 14).join('\n') };
  }
  const run = d.done.run;
  return { ...out, ok: !run.late, stdout: run.out, stderr: run.err, error: run.late ? 'It ran for 10 seconds without finishing.' : undefined };
}

// ------------------------------------------------------------------ the same C, built several ways

export async function runVariants(ww, code, step, kit) {
  const cmds = [], src = code + '\n#line 1 "rig"\n' + kit + (step.harness || '');
  step.variants.forEach((v, i) => cmds.push({ id: 'c' + i, argv: ['clang', '-std=c11', '-O1', '-w', ...v.flags, 'main.c', '-o', 'prog' + i, '-lm'], seconds: 20 }, { id: 'r' + i, argv: ['./prog' + i], after: ['c' + i], seconds: 10 }));
  const d = await drive(ww, { 'main.c': src }, ['clang'], cmds);
  if (d.missing) return gone(d.missing);
  if (d.error) return { ok: false, stage: 'tool', error: d.error };
  const variants = step.variants.map((v, i) => { const c = d.done['c' + i], r = d.done['r' + i];
    return { name: v.name, flags: v.flags.join(' '), built: c.status === 0, errors: c.err, first: (parseClang(c.err, ['main.c', 'rig']).find(e => e.kind !== 'warning') || {}), ran: !!r, status: r ? r.status : null, out: r ? r.out : '', err: r ? r.err : '' }; });
  // the plain build has to compile: its mistakes are the learner's own
  const plainOne = variants[0];
  if (!plainOne.built) return { ok: false, stage: 'compile', variants, ...problem(plainOne.errors, ['main.c', 'rig'], (f, l) => (f === 'rig' ? 0 : l)), output: plainOne.errors.split('\n').slice(0, 12).join('\n') };
  return { ok: true, stage: 'run', stdout: plainOne.out, stderr: plainOne.err, variants };
}

// ------------------------------------------------------------------ a real image for the chip

/** arm-none-eabi-objdump -h -> [{ name, size, vma, lma, load }] ; nm -n -> [{ addr, kind, name }] */
export function parseHeaders(text) {
  const out = [], lines = String(text || '').split('\n');
  lines.forEach((l, i) => {
    const m = l.match(/^\s*\d+\s+(\S+)\s+([0-9a-f]{8})\s+([0-9a-f]{8})\s+([0-9a-f]{8})\s+[0-9a-f]{8}/);
    if (m) out.push({ name: m[1], size: parseInt(m[2], 16), vma: parseInt(m[3], 16), lma: parseInt(m[4], 16), load: /\bLOAD\b/.test(lines[i + 1] || '') && /CONTENTS/.test(lines[i + 1] || '') });
  });
  return out;
}
export const parseNm = text => String(text || '').split('\n').map(l => l.match(/^([0-9a-f]+)\s+(\w)\s+(\S+)$/)).filter(Boolean).map(m => ({ addr: parseInt(m[1], 16), kind: m[2], name: m[3] }));

export async function runImage(ww, code, step) {
  const A = 'arm-none-eabi-';
  const gcc = [A + 'gcc', '-mcpu=cortex-m4', '-mthumb', '-Os', '-ffreestanding', '-nostdlib', '-Wl,--build-id=none', '-T', 'chip.ld', '-Wl,-Map=firmware.map', ...Object.keys(step.image.files).filter(f => /\.c$/.test(f)), '-o', 'firmware.elf'];
  const d = await drive(ww, { ...step.image.files, 'chip.ld': code }, [A + 'gcc'], [{ id: 'cc', argv: gcc, seconds: 20 },
    { id: 'heads', argv: [A + 'objdump', '-h', 'firmware.elf'], after: ['cc'] }, { id: 'nm', argv: [A + 'nm', '-n', 'firmware.elf'], after: ['cc'] }]);
  if (d.missing) return gone([A + 'gcc']);
  if (d.error) return { ok: false, stage: 'tool', error: d.error };
  const cc = d.done.cc;
  if (cc.status !== 0) {
    const m = cc.err.match(/chip\.ld:(\d+): (.*)/), over = cc.err.match(/region `?(\w+)' overflowed by (\d+) bytes/);
    return { ok: false, stage: 'link', line: m ? +m[1] : undefined, output: cc.err.split('\n').filter(l => !/collect2/.test(l)).slice(0, 8).join('\n'), error: over ? `The linker stopped: ${over[1]} is ${(+over[2]).toLocaleString('en')} bytes too small for what has to go in it.` : m ? `line ${m[1]}: the linker can't read this: ${m[2]}` : 'The linker stopped: the console says why.' };
  }
  const image = { sections: parseHeaders(d.done.heads.out).filter(s => s.size && !/^\.(comment|ARM|debug)/.test(s.name)), symbols: parseNm(d.done.nm.out) };
  return { ok: true, stage: 'run', image, output: image.sections.map(s => `${s.name.padEnd(9)} ${String(s.size).padStart(7)} bytes at 0x${s.vma.toString(16).padStart(8, '0')}${s.load && s.lma !== s.vma ? `, kept in flash at 0x${s.lma.toString(16).padStart(8, '0')}` : ''}`).join('\n') };
}
