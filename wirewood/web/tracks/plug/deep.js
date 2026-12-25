// plug, the deep chapter: running C++ against the stand-in CLAP header, the tiny host and the lab
// (the headers in sim/), and reading what they report. No DOM here: node tests import this file.
//
// The host and the lab print two kinds of lines. Ordinary ones go to the console. Lines that
// start with ~ are measurements for the bench and the checks (see sim/report.h):
//   ~num name value      ~text name words      ~call name      ~curve name unit x:y x:y ...
import { compileProblem, friendlyC, tidyClang, parseWav, measure } from '../iron/clang.js';

export const SIM = ['tracks/plug/sim'];

/** what a program printed -> { text, val, txt, calls, curves } */
export function parseReport(stdout) {
  const val = {}, txt = {}, calls = [], curves = [], text = [];
  for (const line of String(stdout || '').split('\n')) {
    if (line[0] !== '~') { text.push(line); continue; }
    const sp = line.indexOf(' '), kind = line.slice(1, sp < 0 ? undefined : sp), rest = sp < 0 ? '' : line.slice(sp + 1);
    if (kind === 'num') { const [k, v] = rest.split(' '); val[k] = Number(v); }
    else if (kind === 'text') { const i = rest.indexOf(' '); txt[i < 0 ? rest : rest.slice(0, i)] = i < 0 ? '' : rest.slice(i + 1); }
    else if (kind === 'call') calls.push(rest.trim());
    else if (kind === 'curve') {
      // the name may hold spaces: it ends at the unit word (hz or n) that comes before the first x:y pair
      const m = rest.match(/^(.*?) (hz|n)((?: -?[\d.e+-]+:-?[\d.e+-]+)*)\s*$/);
      if (m) curves.push({ name: m[1], unit: m[2], pts: m[3].trim().split(' ').filter(Boolean).map(p => p.split(':').map(Number)) });
    }
  }
  return { text: text.join('\n').replace(/\n+$/, ''), val, txt, calls, curves };
}

/** the row of calls, with repeats folded: ['init', 'process', 'process'] -> [['init', 1], ['process', 2]] */
export function foldCalls(calls) {
  const out = [];
  for (const c of calls || []) { if (out.length && out[out.length - 1][0] === c) out[out.length - 1][1]++; else out.push([c, 1]); }
  return out;
}

/** which of the lesson headers a program includes (for the bench's "read it" buttons) */
export function headersOf(code) {
  const out = [];
  for (const h of ['clap/clap.h', 'host.h', 'shell.h', 'lab.h']) if (new RegExp(`#\\s*include\\s*[<"]${h.replace(/[./]/g, '\\$&')}[>"]`).test(code || '')) out.push(h);
  if (out.includes('host.h') || out.includes('lab.h')) out.push('report.h');
  return out;
}

/** a compile error that sits in one of our headers: point at the learner's own line that led there */
function headerProblem(errors) {
  const text = String(errors || '');
  const err = text.match(/(?:^|[\s/])([\w/]+\.h):\d+:\d+: (?:fatal )?error: (.*)$/m);
  if (!err) return null;
  const from = text.match(/main\.cpp:(\d+):\d+: note: in instantiation of/) || text.match(/main\.cpp:(\d+):\d+: note:/);
  const line = from ? +from[1] : undefined;
  const what = /no member named '(\w+)'/.test(err[2]) ? `${err[1].split('/').pop()} wants to call ${err[2].match(/no member named '(\w+)'/)[1]} on your struct, and it isn't there (check the name and what it takes)`
    : `inside ${err[1].split('/').pop()}: ${friendlyC(err[2])}`;
  return { line, error: (line ? `line ${line}: ` : '') + what, lines: line ? [[line, what]] : [] };
}

/** run a C++ program with the sim headers on the include path; a bench result the checks can read */
export async function runHost(ww, code) {
  const r = await ww.api('c.run', { code, lang: 'cpp', mode: 'main', includes: SIM });
  if (!r || r.ok === undefined) return { ok: false, error: 'the Mac didn\'t answer', val: {}, txt: {}, calls: [], curves: [] };
  if (r.stage === 'compile' || (r.ok === false && r.errors)) {
    let p = compileProblem(r.errors);
    if (!p.line) p = headerProblem(r.errors) || p;
    return { ok: false, stage: 'compile', ...p, errors: r.errors, output: tidyClang(r.errors).split('\n').slice(0, 14).join('\n'), val: {}, txt: {}, calls: [], curves: [] };
  }
  const rep = parseReport(r.stdout);
  const res = { ok: !!r.ok, stage: 'run', stdout: r.stdout || '', stderr: r.stderr || '', ...rep };
  res.output = rep.text.slice(0, 6000) + (r.stderr ? (rep.text ? '\n' : '') + String(r.stderr).slice(0, 1000) : '');
  if (r.timedOut) res.error = 'It ran for 10 seconds without finishing: is there a loop that never ends?';
  else if (!r.ok) res.error = r.status > 128 || r.status < 0 ? 'The program crashed. Here that is usually a NULL pointer being followed or called, or memory used after delete.' : 'main gave back ' + r.status + ' (0 means all went well)';
  if (r.wav) {
    const w = parseWav(r.wav);
    if (w) { res.samples = w.samples; res.sr = w.sampleRate; res.sound = measure(w.samples, w.sampleRate); }
  }
  return res;
}

/** fill a template's @@name@@ lines (each on a line of its own) with pieces of code */
export function build(template, parts) {
  return template.replace(/^[ \t]*@@(\w+)@@[ \t]*\n/gm, (_, k) => {
    if (!(k in parts)) throw new Error('no part called ' + k);
    return parts[k] === '' ? '' : parts[k].replace(/\n*$/, '\n');
  });
}

// ------------------------------------------------------------------ what the checks say first

/** null when the program compiled and ran to the end, else a sentence */
export const ran = r => (r.stage === 'compile' ? 'It didn\'t compile yet: the console and the red line say why.' : r.ok ? null : (r.error || 'It didn\'t run to the end.'));
export const has = (r, ...keys) => keys.every(k => typeof r.val[k] === 'number' && !Number.isNaN(r.val[k]));
/** null when every number named is there, else a sentence (the program ran but the host or lab never got that far) */
export const got = (r, ...keys) => ran(r) || (has(r, ...keys) ? null : 'It ran, but the measurement never happened: keep the last line (the main that starts the host or the lab) as it was.');
