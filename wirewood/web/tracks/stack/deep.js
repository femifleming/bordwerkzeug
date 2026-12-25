// Running real gforth for the deep chapter, and reading what came back. No DOM: node tests use it.
//
// A step can ask for two extra things on top of the learner's program:
//
//   probe: 'forth code'    more Forth, run after the program on an empty stack. What it prints is
//                          what the check reads, so a check measures what the learner's words DO
//                          (with numbers they haven't seen), not how the text looks.
//   watch: 'forth code'    Forth that leaves ( addr n ): the bench draws those n cells of memory.
//          or { code, bytes: true, title }  for n bytes instead of n cells.
//
// Both are stuck on after the learner's own lines, so gforth's line numbers still fit. If the
// program is fine but the extra part stops (a word the probe needs isn't there yet), the program's
// own output is still shown, and the probe says what was missing.
import { wrap, split, parseGforthError } from './gforth.js';

export const MEM = '%%ww-mem', PROBE = '%%ww-probe', LEFT = '%%ww-stack';

const watchOf = step => !step || !step.watch ? null : typeof step.watch === 'string' ? { code: step.watch } : step.watch;

/** the learner's program, plus the parts the bench adds */
export function assemble(code, step = {}, { watch = true, probe = true } = {}) {
  let src = String(code).replace(/\s*$/, '') + '\n' + `decimal cr ." ${LEFT}" cr .s cr\n`;      // what the program left on the stack
  const w = watchOf(step);
  if (watch && w) {
    // the watched address is worked out first: defining the dump word moves `here`
    src += `decimal cr ." ${MEM}" cr\n${w.code}\n`
      + (w.bytes ? ': %ww-dump ( addr n -- )  0 ?do  dup i + c@ .  loop drop ;\n' : ': %ww-dump ( addr n -- )  0 ?do  dup i cells + @ .  loop drop ;\n')
      + `%ww-dump cr\n`;
  }
  if (probe && step.probe) src += `decimal clearstack cr ." ${PROBE}" cr\n${step.probe}\n`;
  return wrap(src);
}

/** gforth's output, cut into: what the program printed, the memory cells, what the probe printed, pebble's events */
export function splitDeep(stdout = '') {
  const { text: all, events } = split(stdout);
  let text = all, probe = null, mem = null, left = '';
  const p = text.indexOf(PROBE);
  if (p >= 0) { probe = text.slice(p + PROBE.length).trim(); text = text.slice(0, p); }
  const m = text.indexOf(MEM);
  if (m >= 0) { mem = (text.slice(m + MEM.length).match(/-?\d+/g) || []).map(Number); text = text.slice(0, m); }
  const l = text.indexOf(LEFT);
  if (l >= 0) { left = text.slice(l + LEFT.length).replace(/^\s*<\d+>\s*/, '').trim(); text = text.slice(0, l); }
  return { text: text.replace(/\n+$/, ''), probe, mem, left, events };
}

const tidy = s => String(s || '').replace(/^redefined \S+\s*/gm, '').replace(/[ \t]+$/gm, '').replace(/\s+$/, '');

/** runs the program (and the step's probe and watch) -> what the bench shows and the checks read */
export async function runDeep(api, code, step = {}) {
  const w = watchOf(step);
  const go = async opts => {
    const r = await api('forth.run', { code: assemble(code, step, opts), seconds: 10 });
    return Object.assign({}, r, splitDeep(r.stdout || ''), { good: !!r.ok && !r.timedOut });
  };
  const why = (r, text) => {
    if (r.timedOut) return { error: 'gforth was still going after 10 seconds, so I stopped it: a loop that never ends?' };
    const e = parseGforthError(r.stderr || r.errors || '', text);
    if (!e) return { error: r.error || r.errors || 'gforth stopped with an error' };
    // the first chapter's wording points at pebble; here a missing word is more often one not written yet
    if (!/pebble/.test(text)) e.error = e.error.replace(/ Check the spelling, and that require pebble\.fs comes before pebble's words\./, ' Check the spelling; a word has to be made before the line that uses it.');
    if (/^expected (orig|dest|control flow stack item)/.test(e.raw || '')) e.error = `${e.line ? 'on line ' + e.line : 'somewhere'}, a then, else, until or loop found nothing to pair with (gforth says "${e.raw}"): was the if or begin before it really compiled?`;
    return e;
  };
  let main = await go({}), probe = null, mem = null;       // the usual road: everything in one go
  if (!main.good && (w || step.probe)) {
    main = await go({ watch: false, probe: false });
    if (main.good) {
      // the program itself is fine: find out which extra part stopped
      if (step.probe) {
        const p = await go({ watch: false });
        if (p.good) main = Object.assign({}, main, { probe: p.probe });
        else { const e = why(p, ''); probe = { ok: false, text: p.probe || '', error: e.raw || e.error }; }
      }
      if (w) { const m = await go({ probe: false }); if (m.good) mem = m.mem; }
    }
  }
  // gforth's test words (T{ ... }T) complain on the error channel while the program carries on: show that too
  const said = main.good ? tidy(main.stderr) : '';
  const text = tidy(main.text) + (said ? (tidy(main.text) ? '\n' : '') + said : '');
  const out = {
    ok: main.good, code, stdout: main.stdout || '', stderr: main.stderr || '', text, output: text,
    events: main.events || [], wav: main.wav || null, left: main.left || '', timedOut: !!main.timedOut,
    probe: probe || (step.probe ? { ok: main.good && main.probe != null, text: main.probe || '' } : null),
    mem: w ? { values: mem || main.mem || null, bytes: !!w.bytes, title: w.title || w.code } : null,
  };
  if (out.probe) { out.probe.code = step.probe; out.probe.words = out.probe.text.split(/\s+/).filter(Boolean); }
  if (!main.good) {
    const e = why(main, code);
    out.error = e.error; out.line = e.line; out.raw = e.raw || '';
  }
  return out;
}

/** what the probe printed, as words joined by one space (so checks can compare without minding the spacing) */
export const probed = r => (r && r.probe && r.probe.ok ? r.probe.words.join(' ') : null);
