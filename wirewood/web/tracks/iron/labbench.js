// The lab bench (iron's second chapter): what a firmware writer keeps on the desk.
//
//   tests      a step's hidden test prints "@test ok|FAIL what it tried": one row each
//   registers  "@reg NAME 0x0000000C 32": the word drawn bit by bit
//   plots      "@plot group/series 0 1 2 ...": lines on a small screen (float against fixed point, a pin against time)
//   readings   "@val name 12 unit": a table
//   sound      a program with float sound(long n) is drawn and played, as on the C bench
//   the chip   steps with chip: true compile the same C for the SP-1's Cortex-M4F: sections, each function's
//              bytes and stack, each loop's cycles against the 1333 a sample has, and the real assembly
//   make       steps with make: { files } run the editor's Makefile through a small make
//
// All the logic is in lab.js (no DOM, node-tested); this file only draws.
import { runLab, SP1, hotLoop } from './lab.js';
import { overview } from './cbench.js';

const INK = ['#e9e5dc', '#f2a71d', '#7fb2e5', '#8fd18a'];
const n = x => Number(x).toLocaleString('en');

function drawPlot(canvas, series) {
  const g = canvas.getContext('2d'), W = canvas.width, H = canvas.height;
  g.fillStyle = '#0d0d0c'; g.fillRect(0, 0, W, H);
  let lo = Infinity, hi = -Infinity, len = 0;
  for (const [, d] of series) { for (const v of d) { if (v < lo) lo = v; if (v > hi) hi = v; } len = Math.max(len, d.length); }
  if (!len) return;
  if (hi === lo) { hi += 1; lo -= 1; }
  const pad = (hi - lo) * 0.08; lo -= pad; hi += pad;
  if (lo < 0 && hi > 0) { const y0 = H - (0 - lo) / (hi - lo) * H; g.strokeStyle = 'rgba(233,229,220,0.13)'; g.beginPath(); g.moveTo(0, y0); g.lineTo(W, y0); g.stroke(); }
  series.forEach(([, d], k) => {
    g.strokeStyle = INK[k % INK.length]; g.lineWidth = 2; g.beginPath();
    d.forEach((v, i) => { const x = d.length > 1 ? i / (d.length - 1) * (W - 4) + 2 : W / 2, y = H - (v - lo) / (hi - lo) * H; i ? g.lineTo(x, y) : g.moveTo(x, y); });
    g.stroke();
  });
}

export function labBench(el, ww, ctx) {
  const { h, audio, scope } = ww;
  const body = h('div', { class: 'iron-lab' });
  el.replaceChildren(h('div', { class: 'panel-title' }, 'the lab'), body);
  let step = null, handle = null, last = null;

  const chipCard = () => h('div', { class: 'iron-chipcard' }, h('b', {}, 'SP-1'), ' · ' + SP1.chip + ' · ' +
    `${n(SP1.flash / 1024)} KB for the firmware · ${n(SP1.ram / 1024)} KB of RAM · ${SP1.cyclesPerSample} cycles a sample`);

  function meter(label, mine, total) {
    const pct = Math.min(100, mine / total * 100);
    return h('div', { class: 'iron-meter' + (mine > total ? ' over' : '') },
      h('div', { class: 'iron-meter-label' }, h('b', {}, label), ` ${n(mine)} of ${n(total)} bytes · ${pct < 0.1 && mine ? 'under 0.1' : pct.toFixed(1)} %`),
      h('div', { class: 'iron-meter-bar' }, h('i', { style: { width: Math.max(mine ? 0.4 : 0, pct) + '%' } })));
  }

  function filesTable(before, after, edited) {
    const names = [...new Set([...Object.keys(before || {}), ...Object.keys(after || {})])];
    return h('div', { class: 'iron-files' }, names.map(f => {
      const was = (before || {})[f], now = after ? after[f] : was, mine = (edited || []).includes(f);
      const what = now !== was ? 'made just now' : mine ? 'you just edited this' : /\.[ch]$/.test(f) ? 'source, untouched' : 'built earlier';
      return h('div', { class: 'iron-file' + (now !== was ? ' new' : mine ? ' edited' : '') }, h('span', {}, f), h('i', {}, what));
    }));
  }

  function idle(s) {
    const kids = [];
    if (s && s.make) {
      kids.push(h('div', { class: 'panel-title' }, 'the folder, before make runs'), filesTable(s.make.files, null, s.make.edited),
        h('div', { class: 'note-empty' }, 'press ▶ run: make reads the Makefile in the editor and decides what to rebuild'));
    } else {
      kids.push(chipCard());
      kids.push(h('div', { class: 'note-empty' }, s && s.chip ? 'press ▶ run: your C is compiled for this chip, and its sizes, loops and assembly land here'
        : s && s.harness ? 'press ▶ run: a test runs after your code, and what it measured lands here'
          : 'press ▶ run: what the program reports lands here'));
    }
    body.replaceChildren(...kids);
  }

  function chipPanel(c) {
    const s = c.sections, kids = [];
    kids.push(h('div', { class: 'panel-title' }, 'on the SP-1\'s chip'), chipCard(),
      h('div', { class: 'iron-meters' }, meter('flash', s.flash, SP1.flash), meter('RAM', s.ram, SP1.ram)));
    const row = (name, where, bytes) => h('div', { class: 'iron-sec' + (bytes ? '' : ' none') }, h('span', {}, name), h('i', {}, where), h('b', {}, n(bytes) + ' B'));
    kids.push(h('div', { class: 'iron-secs' },
      row('.text', 'code · flash', s.text), row('.rodata', 'constants · flash', s.rodata),
      row('.data', 'variables with a starting value · flash and RAM', s.data), row('.bss', 'variables that start at zero · RAM', s.bss)));
    const hot = new Set(), marks = new Map();
    const fnRows = c.fns.map(f => {
      const bits = [f.size + ' B of code'];
      if (f.frame) bits.push(`${n(f.frame)} B of stack`);
      const l = hotLoop(f);
      if (l) {
        l.addrs.forEach(a => hot.add(f.name + ':' + a));
        const more = [...new Set(l.unknown)];
        bits.push(`its loop: ${l.count} instructions, ${more.length ? 'at least ' : 'about '}${l.cycles} cycles a pass` + (more.length ? ' + ' + more.join(' + ') : '') +
          ` (${(l.cycles / SP1.cyclesPerSample * 100).toFixed(1)} % of ${SP1.cyclesPerSample})`);
        if (!l.loads && l.count <= 3) bits.push('it reads nothing: it can never end');
      } else if (!f.cut && f.count) bits.push(`${f.count} instructions`);
      if (f.cut) bits.push('(past the end of the listing)');
      marks.set(f.name, f);
      return h('div', { class: 'iron-fn' + (f.frame > SP1.audioStack ? ' over' : '') }, h('span', {}, f.name), h('i', {}, bits.join(' · ')));
    });
    kids.push(h('div', { class: 'panel-title', style: { marginTop: '12px' } }, 'each function'), h('div', { class: 'iron-fns' }, fnRows));
    // the listing: instructions inside a function's costliest loop are lit; calls and divides are orange
    const lines = [];
    for (const f of c.fns) {
      if (!f.insns.length) continue;
      lines.push(h('div', { class: 'iron-asm-fn' }, f.name + ':'));
      for (const x of f.insns) {
        const slow = x.callee || /^(vdiv|vsqrt|sdiv|udiv)/.test(x.op);
        lines.push(h('div', { class: 'iron-asm-l' + (hot.has(f.name + ':' + x.addr) ? ' loop' : '') + (slow ? ' slow' : '') },
          h('i', {}, x.addr.toString(16).padStart(3, ' ')), h('b', {}, x.full), ' ' + x.args.replace(/\s*<[^>]*>/, m => (x.callee ? ' ' + x.callee : m))));
      }
    }
    kids.push(h('div', { class: 'panel-title', style: { marginTop: '12px' } }, 'the assembly gcc made (lit: the loop · orange: a call or a divide)'), h('div', { class: 'iron-asm' }, lines));
    return kids;
  }

  function draw(r, s) {
    const kids = [];
    if (r.make) {
      kids.push(h('div', { class: 'panel-title' }, 'what make did'));
      kids.push(r.ran.length ? h('div', { class: 'iron-tests' }, r.ran.map((x, i) => h('div', { class: 'iron-made' }, h('b', {}, (i + 1) + '. ' + x.target), h('i', {}, 'because ' + x.why), ...x.cmds.map(c => h('code', {}, c)))))
        : h('div', { class: 'readout' }, r.error || r.log.join('\n')));
      kids.push(h('div', { class: 'panel-title', style: { marginTop: '12px' } }, 'the folder now'), filesTable(r.before, r.files, r.edited));
      body.replaceChildren(...kids);
      return;
    }
    if (r.stage === 'compile') {
      body.replaceChildren(chipCard(), h('div', { class: 'note-empty' }, 'the compiler stopped: the console and the red line say why'));
      return;
    }
    if ((r.tests || []).length) {
      kids.push(h('div', { class: 'panel-title' }, 'the test'), h('div', { class: 'iron-tests' },
        r.tests.map(t => h('div', { class: 'iron-test ' + (t.ok ? 'ok' : 'bad') }, h('b', {}, t.ok ? '✓' : '✗'), h('span', {}, t.name)))));
    }
    const regs = Object.entries(r.regs || {});
    if (regs.length) {
      kids.push(h('div', { class: 'panel-title', style: { marginTop: '12px' } }, 'registers, bit by bit (the highest bit on the left)'));
      for (const [name, { value, width }] of regs) {
        const cells = [];
        for (let b = width - 1; b >= 0; b--) cells.push(h('i', { class: ((value >>> b) & 1 ? 'on' : '') + (b % 4 === 0 && b ? ' gap' : ''), title: 'bit ' + b }, (value >>> b) & 1 ? '1' : '0'));
        kids.push(h('div', { class: 'iron-reg' }, h('div', { class: 'iron-reg-name' }, h('b', {}, name), ' 0x' + value.toString(16).toUpperCase().padStart(width / 4, '0')),
          h('div', { class: 'iron-bits w' + width }, cells)));
      }
    }
    const groups = {};
    for (const [name, d] of Object.entries(r.plots || {})) { const [g0, s0] = name.includes('/') ? name.split('/') : [name, name]; (groups[g0] = groups[g0] || []).push([s0, d]); }
    for (const [g0, series] of Object.entries(groups)) {
      const cv = h('canvas', { class: 'scope', width: 800, height: 180 });
      kids.push(h('div', { class: 'panel-title', style: { marginTop: '12px' } }, g0.replace(/_/g, ' ')), cv,
        h('div', { class: 'iron-legend' }, series.map(([s0], k) => h('span', {}, h('i', { style: { background: INK[k % INK.length] } }), s0.replace(/_/g, ' ')))));
      drawPlot(cv, series);
    }
    const vals = Object.entries(r.notes || {});
    if (vals.length) {
      kids.push(h('div', { class: 'panel-title', style: { marginTop: '12px' } }, 'readings'), h('div', { class: 'iron-vals' },
        vals.map(([k, v]) => h('div', { class: 'iron-val' }, h('span', {}, k.replace(/_/g, ' ')), h('b', {}, v.text), h('i', {}, v.unit)))));
    }
    if (r.samples) {
      last = r;
      const zoom = h('canvas', { class: 'scope', width: 800, height: 170 }), whole = h('canvas', { class: 'scope', width: 800, height: 90, style: { height: '50px', marginTop: '6px' } });
      const m = r.sound, extra = s && s.readout ? s.readout(r) : [];
      kids.push(h('div', { class: 'panel-title', style: { marginTop: '12px' } }, 'what came out'), zoom, whole,
        h('div', { class: 'knob-row' }, h('button', { class: 'btn ghost small', onclick: () => { handle && handle.stop(); handle = audio.play(last.samples, last.sr); } }, '▶ play again')),
        h('div', { class: 'readout' }, `${m.seconds.toFixed(2)} s · loudest ${m.peak.toFixed(2)}` + (m.hz > 20 ? ` · pitch ≈ ${Math.round(m.hz)} Hz` : '')),
        ...(extra || []).map(([k, v]) => h('div', { class: 'iron-val' }, h('span', {}, k), h('b', {}, v), h('i', {}, ''))));
      scope(zoom, r.samples.subarray(0, Math.min(r.samples.length, 900)), { color: INK[0] });
      overview(whole, r.samples, INK[0]);
    }
    if (r.chip) kids.push(...(kids.length ? [h('div', { style: { height: '14px' } })] : []), ...chipPanel(r.chip));
    if (!kids.length) kids.push(chipCard(), h('div', { class: 'note-empty' }, r.ok === false ? 'it stopped with a problem: the console says what' : 'it ran: what it printed is in the console'));
    body.replaceChildren(...kids);
  }

  return {
    step(s) { step = s; idle(s); },
    async run(code, s) {
      s = s || step || {};
      const r = await runLab(ww, code, s);
      draw(r, s);
      if (r.samples && !audio.muted) { handle && handle.stop(); handle = audio.play(r.samples, r.sr); }
      return r;
    },
    stop() { handle && handle.stop(); audio.stopAll(); },
    destroy() { handle && handle.stop(); },
  };
}
