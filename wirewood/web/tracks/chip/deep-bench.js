// The deep chapter's two extra benches.
//   tools: runs the learner's JavaScript assembler and virtual machine, and sets them beside the real wren:
//          their bytes over wren's bytes, what their machine printed over what wren printed.
//   real:  sends the learner's C to the Mac, which compiles it for a real chip (ww.api('mcu.size')), and shows
//          the disassembly one function at a time, with every instruction said in plain words.
import { load, tryEncode, tryAssemble, tryVM, tryChain, verdict, LINES, COUNTDOWN } from './tools.js';
import { compile, TARGETS } from './realasm.js';

const hx = b => (Number.isInteger(b) && b >= 0 && b <= 255 ? b.toString(16).padStart(2, '0') : String(b));

/** what a step shows and is judged on: step.show is 'encode' | 'asm' | 'vm' | 'chain', step.programs the tests */
export function judgeTools(code, step = {}) {
  const L = load(code);
  const out = Object.assign({}, L, { source: code, rows: [], show: step.show || 'asm' });
  if (!L.ok) return out;
  const programs = step.programs || [['countdown', COUNTDOWN]];
  out.rows = out.show === 'encode' ? tryEncode(L.fns, step.lines || LINES)
    : out.show === 'vm' ? tryVM(L.fns, programs)
    : out.show === 'chain' ? tryChain(L.fns, programs)
    : tryAssemble(L.fns, programs);
  out.verdict = verdict(out.rows);
  const good = out.rows.filter(r => r.ok).length;
  out.output = [...L.prints, `${good} of ${out.rows.length} ${out.show === 'encode' ? 'lines' : 'programs'} come out the same as wren`].join('\n');
  return out;
}

export function toolsBench(el, ww) {
  const { h } = ww;
  const box = h('div', { class: 'chip-tools' }, h('div', { class: 'chip-tools-empty' }, 'press ▶ run: your code is tried on a few programs, next to the real wren'));
  el.replaceChildren(h('div', { class: 'chip-bench' }, h('div', { class: 'panel-title' }, 'your tool, beside the real wren'), box));

  const bytesRow = (label, bytes, other, cls) => h('div', { class: 'chip-tb ' + cls },
    h('span', { class: 'chip-tb-who' }, label),
    h('span', { class: 'chip-tb-bytes' }, (bytes || []).length ? bytes.map((b, i) => h('i', { class: other && other[i] !== b ? 'diff' : '' }, hx(b))) : '—'));
  const vmRow = (label, m, other, cls) => h('div', { class: 'chip-tb ' + cls },
    h('span', { class: 'chip-tb-who' }, label),
    h('span', { class: 'chip-tb-bytes' },
      h('em', {}, 'printed '), (m.prints.length ? m.prints : ['nothing']).map((p, i) => h('i', { class: other && other.prints[i] !== p ? 'diff' : '' }, String(p))),
      m.r && m.r.length ? [h('em', {}, '  A B C D '), m.r.map((v, i) => h('i', { class: other && other.r && other.r[i] !== v ? 'diff' : '' }, String(v)))] : null));

  function draw(out) {
    if (!out.rows.length) { box.replaceChildren(h('div', { class: 'chip-tools-empty' }, out.error ? 'your code stopped before anything could be tried' : 'nothing to try yet')); return; }
    box.replaceChildren(...out.rows.map(row => {
      const kids = [h('div', { class: 'chip-tt' }, h('span', { class: 'lamp' + (row.ok ? ' on' : '') }), ' ', row.name.includes('\n') ? 'a program' : row.name)];
      if (row.text && row.text.trim() !== row.name) kids.push(h('pre', { class: 'chip-tsrc' }, row.text.replace(/\n+$/, '')));
      if (row.error) kids.push(h('div', { class: 'chip-terr' }, row.error));
      if (Array.isArray(row.mine)) kids.push(bytesRow('yours', row.mine, row.real, 'mine'), bytesRow('wren', row.real, null, 'real'));
      else if (row.mine) {
        if (out.show === 'chain' && row.bytes) kids.push(bytesRow('bytes', row.bytes, null, 'real'));
        kids.push(vmRow('yours', row.mine, row.real, 'mine'), vmRow(row.real.r ? 'wren' : 'wanted', row.real, null, 'real'));
      } else if (row.real && Array.isArray(row.real)) kids.push(bytesRow('wren', row.real, null, 'real'));
      return h('div', { class: 'chip-tcard' + (row.ok ? ' ok' : '') }, kids);
    }));
  }
  return {
    async run(code, step = {}) { const out = judgeTools(code, step); draw(out); return out; },
    stop() {}, destroy() {},
  };
}

// ------------------------------------------------------------------ real chips

const WHO = {
  avr: [['r24', 'the first argument comes in here, and the answer goes out here (r25:r24 when it is 16 bits)'], ['r22', 'the second argument (r23:r22), then r20, r18'],
    ['r1', 'always holds 0'], ['r0', 'scratch'], ['r18-r27, r30, r31', 'a function may use these freely'], ['r2-r17, r28, r29', 'must be put back as they were (push, then pop)'],
    ['X Y Z', 'pointers: the pairs r27:r26, r29:r28, r31:r30']],
  m4: [['r0', 'the first argument comes in here, and the answer goes out here'], ['r1 r2 r3', 'the next three arguments; scratch after that'],
    ['r4-r11', 'must be put back as they were (push, then pop)'], ['sp', 'the stack pointer'], ['lr', 'the link register: the way back from a call'], ['pc', 'the program counter']],
};

export function realBench(el, ww) {
  const { h, api } = ww;
  const box = h('div', { class: 'chip-real' }, h('div', { class: 'chip-tools-empty' }, 'press ▶ run: the Mac compiles your C for a real chip and shows what the compiler made'));
  el.replaceChildren(h('div', { class: 'chip-bench' }, box));
  function draw(r) {
    if (!r.ok) { box.replaceChildren(h('div', { class: 'chip-terr' }, r.error || 'that did not compile')); return; }
    box.replaceChildren(...r.order.flatMap(t => {
      const T = TARGETS[t], fns = r.targets[t].fns;
      return [
        h('div', { class: 'chip-rhead' }, h('b', {}, T.chip), h('span', {}, ` ${T.cpu} · ${T.where} · ${T.cc}`)),
        ...fns.map(f => h('div', { class: 'chip-rfn' + (f.library ? ' lib' : '') },
          h('div', { class: 'chip-rname' }, f.name + (f.library ? '  (from the compiler\'s library)' : /^__vector_/.test(f.name) ? '  (your interrupt routine)' : ''), h('small', {}, f.lines.length + ' instructions')),
          f.lines.map(l => h('div', { class: 'chip-rl' },
            h('span', { class: 'chip-ra' }, l.addr),
            h('span', { class: 'chip-ro' }, h('b', {}, l.op), ' ' + l.args, l.note ? h('i', {}, '  ' + l.note) : null),
            h('span', { class: 'chip-rs' }, l.says))))),
        fns.length ? null : h('div', { class: 'chip-tools-empty' }, 'no function of yours came back'),
        h('details', { class: 'chip-ops' }, h('summary', {}, `who is who: ${T.chip}'s registers, as the C compiler uses them`),
          h('table', {}, WHO[t].map(([a, b]) => h('tr', {}, h('td', {}, a), h('td', {}, b))))),
      ];
    }));
  }
  return {
    async run(code, step = {}) {
      const r = await compile(api, code, step.targets || ['avr']);
      r.source = code;
      draw(r);
      return r;
    },
    stop() {}, destroy() {},
  };
}
