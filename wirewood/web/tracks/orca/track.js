// orca: build your own livecoding grid. You write an Orca-like app in JavaScript, piece by piece:
// the grid as data, glyphs as numbers, operators as functions, the frame loop, the page it draws,
// the keyboard, sound, a clock, files. Then the same core in C, the way firmware is written.
// The bench runs YOUR functions and compares them with a reference engine (engine.js), frame by frame.
import { labBench, cBench, passes } from './lab.js';
import { Orca, simulate, transpose } from './engine.js';
import * as P from './parts.js';
import { DEEP, DEEP_NAMES } from './lessons-deep.js';

const NAMES = ['W', 'H', 'cells', 'index', 'inside', 'get', 'set', 'load', 'toText', 'KEYS', 'valueOf', 'keyOf', 'isUpper', 'sleeping',
  'output', 'add', 'clock', 'delay', 'locks', 'lock', 'bangedNear', 'ops', 'frame', 'draw', 'cur', 'key', 'NOTES', 'noteNumber', 'midi',
  'msPerFrame', 'f', 'timer', 'start', 'stop', 'savePatch', ...DEEP_NAMES];

// ------------------------------------------------------------------ test helpers
const show = v => (typeof v === 'string' ? `'${v}'` : v === undefined ? 'nothing' : JSON.stringify(v));
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
function need(fns, ...names) {
  const miss = names.find(n => fns[n] === undefined);
  return miss ? [{ name: 'your code has <code>' + names.join('</code>, <code>') + '</code>', ok: false, why: `I can't find <code>${miss}</code>. Is it spelled exactly like that?` }] : null;
}
function eq(name, f) {
  let got, want;
  try { [got, want] = f(); } catch (e) { return { name: `<code>${esc(name)}</code>`, ok: false, why: `It broke: ${esc(e.message)}` }; }
  const ok = JSON.stringify(got) === JSON.stringify(want);
  return ok ? { name: `<code>${esc(name)}</code> is ${esc(show(want))}`, ok }
    : { name: `<code>${esc(name)}</code>`, ok, why: `It gave ${esc(show(got))}, but it should be ${esc(show(want))}.` };
}
const REF = (patch, frames) => simulate(patch, frames, { w: 16, h: 8 });
function firstDiff(a, b) {
  const ra = a.split('\n'), rb = b.split('\n');
  for (let y = 0; y < Math.max(ra.length, rb.length); y++) for (let x = 0; x < 16; x++) {
    const g = (ra[y] || '')[x], w = (rb[y] || '')[x];
    if (g !== w) return { x, y, got: g === undefined ? 'nothing' : g, want: w === undefined ? 'nothing' : w };
  }
  return null;
}
/** run their engine on a patch for some frames and compare every frame with the reference */
function frames(fns, lab, patch, n, label) {
  const ref = REF(patch, n);
  fns.load(patch);
  const mine = [fns.toText()];
  for (let f = 0; f < n; f++) { lab.quietly(() => fns.frame(f)); mine.push(fns.toText()); }
  for (let k = 1; k <= n; k++) {
    if (mine[k] === ref.grids[k]) continue;
    const d = firstDiff(mine[k], ref.grids[k]) || { x: 0, y: 0, got: '?', want: '?' };
    lab.film([{ label: 'your engine', frames: mine.slice(1), bad: true }, { label: 'reference', frames: ref.grids.slice(1) }], { mark: { frame: k - 1, x: d.x, y: d.y } });
    return { name: label, ok: false, why: `On frame ${k - 1}, cell (${d.x},${d.y}) should be '${esc(d.want)}' but your engine made '${esc(d.got)}'.` };
  }
  lab.film([{ label: 'your engine', frames: mine.slice(1) }, { label: 'reference', frames: ref.grids.slice(1) }]);
  return { name: label, ok: true };
}
/** several frame tests; the film shows the first that fails (or the last) */
function allFrames(fns, lab, list) {
  const out = [];
  for (const [p, n, label] of list) { const t = frames(fns, lab, p, n, label); out.push(t); if (!t.ok) break; }
  return out;
}

export default {
  id: 'orca', name: 'orca', tagline: 'build your own livecoding grid', glyph: '*', color: '#72dec2', ink: '#000000', order: 4, hp: 8,
  lang: 'js',
  css: 'tracks/orca/style.css',
  about: `<p>You know Orca from the inside of the grid. Here you build one: an Orca-like livecoding app, written
    by you in <b>JavaScript</b>, one piece per lesson. The grid as data, glyphs as numbers, operators as
    functions, the frame loop with its locks and bangs, a page that draws it, a cursor, sound, a clock, files.</p>
    <p>No programming needed to start: every new word of JavaScript is explained when it first appears, and
    HTML and CSS (which you know) do the drawing. The bench runs <i>your</i> functions next to a reference engine
    and shows exactly where they differ. At the end the same core goes into <b>C</b>, the way your Orca Seaflake
    runs on the Teletype.</p>`,
  benches: {
    lab: (el, ww, ctx) => labBench(el, ww, ctx, { names: NAMES }),
    app: (el, ww, ctx) => labBench(el, ww, ctx, { names: NAMES, title: 'your Orca', screenAlways: true }),
    c: cBench,
  },

  lessons: [
    // ---------------------------------------------------------------- 1
    {
      id: 'grid', title: 'the grid is data', chapter: 'the engine', chapterNote: 'data, glyphs, operators, frames', minutes: 15, bench: 'lab',
      blurb: 'variables, functions and a list of cells: index = y × W + x',
      steps: [
        {
          say: `<p>An Orca grid looks like a picture, but to the computer it's a <b>list of characters</b>, one after
            another, row after row. A grid 16 wide and 8 tall is a list of 128 cells.</p>
            <p>Start with two <b>constants</b>: names for numbers that never change.</p>
            <pre>const W = 16
const H = 8</pre>
            <p>Then a <b>function</b>: a named recipe that takes some values (its <b>parameters</b>, in the brackets) and
            gives one back with <code>return</code>. Think of a CSS class you can call by name, that answers.</p>
            <p>To find column x of row y in the list: skip y whole rows (each W long), then go x along.
            So cell (3, 1) is slot 1 × 16 + 3 = 19. Counting starts at 0, in both directions.</p>`,
          task: `Make <code>index(x, y)</code> return the slot for column x, row y. <code>*</code> multiplies.`,
          code: P.GRID_SIZE + `\n// which slot in the list holds column x, row y\nfunction index(x, y) {\n  return 0\n}\n\nprint(index(3, 1))\n`,
          probe: fns => need(fns, 'index') || [
            eq('index(0, 0)', () => [fns.index(0, 0), 0]), eq('index(3, 0)', () => [fns.index(3, 0), 3]),
            eq('index(0, 1)', () => [fns.index(0, 1), 16]), eq('index(3, 1)', () => [fns.index(3, 1), 19]), eq('index(15, 7)', () => [fns.index(15, 7), 127])],
          check: passes,
          hints: ['Rows first: <code>y * W</code>, then add x.'],
          solution: P.GRID_SIZE + '\n' + P.INDEX + '\nprint(index(3, 1))\n',
        },
        {
          say: `<p>Now the cells themselves. An <b>array</b> is a list: <code>[]</code> is an empty one,
            <code>cells.push('.')</code> adds a dot to the end, <code>cells[19]</code> is slot 19.
            <code>let</code> is like const, for a name whose value will change.</p>
            <p>A <code>for</code> loop repeats: <code>for (let i = 0; i &lt; W * H; i++)</code> counts i from 0 up to 127
            (<code>i++</code> adds one each time round).</p>
            <p><code>if</code> decides: <code>if (!inside(x, y)) return '.'</code>. The <code>!</code> means "not", and
            <code>&amp;&amp;</code> means "and". Outside the grid, <code>get</code> answers with a dot, as if the grid
            went on forever, empty.</p>`,
          task: `Finish <code>get</code> and <code>set</code>: read and write <code>cells</code> at <code>index(x, y)</code>.`,
          code: P.GRID_SIZE + '\n' + P.INDEX + `\nlet cells = []\nfor (let i = 0; i < W * H; i++) cells.push('.')\n\nfunction inside(x, y) {\n  return x >= 0 && x < W && y >= 0 && y < H\n}\n\nfunction get(x, y) {\n  if (!inside(x, y)) return '.'\n  return '?'\n}\n\nfunction set(x, y, g) {\n  if (inside(x, y)) {\n    // put g into the right slot\n  }\n}\n\nset(2, 1, 'D')\nprint(get(2, 1))\n`,
          probe: fns => need(fns, 'get', 'set') || [
            eq('set(2, 1, \'D\') then get(2, 1)', () => { fns.set(2, 1, 'D'); return [fns.get(2, 1), 'D']; }),
            eq('get(5, 5) on an empty cell', () => [fns.get(5, 5), '.']),
            eq('get(-1, 0), off the left edge', () => [fns.get(-1, 0), '.']),
            eq('get(16, 0), off the right edge', () => [fns.get(16, 0), '.']),
            eq('set(20, 20, \'X\') leaves 128 cells', () => { fns.set(20, 20, 'X'); return [fns.cells.length, 128]; })],
          check: passes,
          hints: ['<code>return cells[index(x, y)]</code>', '<code>cells[index(x, y)] = g</code>'],
          solution: P.GRID_SIZE + '\n' + P.INDEX + '\n' + P.CELLS + `\nset(2, 1, 'D')\nprint(get(2, 1))\n`,
        },
        {
          say: `<p>A patch is text, one line per row: that's all an <code>.orca</code> file is. So the app needs
            <code>load(text)</code> (text into cells) and <code>toText()</code> (cells back into text).</p>
            <p>Strings have tools: <code>text.split('\\n')</code> cuts text into a list of lines (<code>\\n</code> is the
            new-line character). <code>line[x]</code> is one character, or <code>undefined</code> (nothing) past the end;
            <code>lines[y] || ''</code> means "that line, or an empty one if there isn't one".</p>
            <p>A loop inside a loop visits every cell, row by row: exactly the order Orca reads the grid in.</p>`,
          task: `<code>toText</code> is written. Finish <code>load</code>: for every cell, push its character, or a dot when the line is too short (or it's a space).`,
          code: P.GRID_SIZE + '\n' + P.INDEX + '\n' + P.CELLS + `\n// text -> grid: one line per row, missing cells are dots\nfunction load(text) {\n  const lines = text.split('\\n')\n  cells = []\n  for (let y = 0; y < H; y++) {\n    for (let x = 0; x < W; x++) {\n      // push this cell's character (or '.')\n    }\n  }\n}\n\n// grid -> text\nfunction toText() {\n  const rows = []\n  for (let y = 0; y < H; y++) {\n    rows.push(cells.slice(index(0, y), index(0, y) + W).join(''))\n  }\n  return rows.join('\\n')\n}\n\nload('D4\\n.:03C')\nprint(toText())\n`,
          probe: fns => need(fns, 'load', 'toText') || [
            eq('load(\'D4\\n.:03C\') then get(4, 1)', () => { fns.load('D4\n.:03C'); return [fns.get(4, 1), 'C']; }),
            eq('then get(7, 3)', () => [fns.get(7, 3), '.']),
            eq('toText() after load', () => [fns.toText(), new Orca(16, 8).load('D4\n.:03C', { w: 16, h: 8 }).toString()]),
            eq('a space loads as a dot', () => { fns.load('D 4'); return [fns.get(1, 0), '.']; })],
          check: passes,
          hints: ['<code>const g = (lines[y] || \'\')[x]</code>', 'then <code>cells.push(g === undefined || g === \' \' ? \'.\' : g)</code>. The <code>? :</code> picks: "if this, that, otherwise the other".'],
          solution: P.GRID + `\nload('D4\\n.:03C')\nprint(toText())\n`,
        },
        {
          quiz: { q: 'In a grid 16 wide, which slot holds column 3, row 2?', options: ['5', '35', '48', '19'], answer: 1,
            why: '2 × 16 + 3 = 35. Your Orca Seaflake does the same sum in C: <code>sf.grid[y * SF_W + x]</code>, with SF_W = 80.' },
        },
      ],
      outro: `The grid is a list, a cell is a slot, and a patch is text. That's the data under every Orca.`,
    },

    // ---------------------------------------------------------------- 2
    {
      id: 'glyphs', title: 'reading a glyph', minutes: 12, bench: 'lab',
      blurb: 'base 36, capitals and lowercase: what a character means',
      steps: [
        {
          say: `<p>Every cell is one character, and Orca reads characters as numbers: <code>0</code>-<code>9</code>, then
            <code>a</code> is 10 up to <code>z</code>, 35. Base 36. Capitals count the same.</p>
            <p>A string knows where things are in it: <code>KEYS.indexOf('c')</code> is 12, the position of c in KEYS.
            When it isn't there at all, indexOf gives -1. <code>g.toLowerCase()</code> turns D into d.</p>`,
          task: `Write <code>valueOf(g)</code>: the glyph's number, and 0 for anything that isn't in KEYS (like <code>.</code> or <code>*</code>).`,
          code: P.GRID + `\nconst KEYS = '0123456789abcdefghijklmnopqrstuvwxyz'\n\nfunction valueOf(g) {\n  return 0\n}\n\nprint(valueOf('C'))\n`,
          probe: fns => need(fns, 'valueOf') || ['0', '9', 'a', 'C', 'z', 'Z', '.', '*'].map(g =>
            eq(`valueOf('${g}')`, () => [fns.valueOf(g), new Orca().valueOf(g)])),
          check: passes,
          hints: ['<code>const v = KEYS.indexOf(g.toLowerCase())</code>, then <code>return v &lt; 0 ? 0 : v</code>.'],
          solution: P.GRID + `\nconst KEYS = '0123456789abcdefghijklmnopqrstuvwxyz'\n\nfunction valueOf(g) {\n  const v = KEYS.indexOf(g.toLowerCase())\n  return v < 0 ? 0 : v\n}\n\nprint(valueOf('C'))\n`,
        },
        {
          say: `<p>And back: a number to its glyph. <code>KEYS[12]</code> is <code>'c'</code>. Past 35 Orca wraps
            round, like a clock face: <code>%</code> is the remainder after dividing, so <code>40 % 36</code> is 4.</p>`,
          task: `Write <code>keyOf(n)</code>.`,
          code: P.GRID + `\nconst KEYS = '0123456789abcdefghijklmnopqrstuvwxyz'\n\nfunction valueOf(g) {\n  const v = KEYS.indexOf(g.toLowerCase())\n  return v < 0 ? 0 : v\n}\n\nfunction keyOf(n) {\n  return '0'\n}\n\nprint(keyOf(12), keyOf(40))\n`,
          probe: fns => need(fns, 'keyOf') || [7, 12, 35, 36, 40].map(n => eq(`keyOf(${n})`, () => [fns.keyOf(n), new Orca().keyOf(n)])),
          check: passes,
          solution: P.GRID + `\nconst KEYS = '0123456789abcdefghijklmnopqrstuvwxyz'\n\nfunction valueOf(g) {\n  const v = KEYS.indexOf(g.toLowerCase())\n  return v < 0 ? 0 : v\n}\n\nfunction keyOf(n) {\n  return KEYS[n % 36]\n}\n\nprint(keyOf(12), keyOf(40))\n`,
        },
        {
          say: `<p>Case matters in Orca: a capital runs every frame; a lowercase letter <b>sleeps</b> until a bang touches
            it. Two small questions, two small functions that answer <code>true</code> or <code>false</code>:</p>
            <ul><li><code>isUpper(g)</code>: is it a capital? A trick: a capital changes when you lowercase it
            (<code>!==</code> means "is not the same as"). Digits and symbols don't change.</li>
            <li><code>sleeping(g)</code>: is it a lowercase letter? Strings compare in alphabet order, so
            <code>g &gt;= 'a' &amp;&amp; g &lt;= 'z'</code> asks exactly that.</li></ul>`,
          task: `Write <code>isUpper</code> and <code>sleeping</code>.`,
          code: P.GRID + '\n' + P.GLYPHS.replace('  return g !== g.toLowerCase()', '  return false').replace("  return g >= 'a' && g <= 'z'", '  return false'),
          probe: fns => need(fns, 'isUpper', 'sleeping') || [
            ...[['D', true], ['d', false], ['4', false], [':', false], ['*', false]].map(([g, w]) => eq(`isUpper('${g}')`, () => [fns.isUpper(g), w])),
            ...[['d', true], ['D', false], ['4', false], ['*', false]].map(([g, w]) => eq(`sleeping('${g}')`, () => [fns.sleeping(g), w]))],
          check: passes,
          solution: P.GRID + '\n' + P.GLYPHS,
        },
        {
          quiz: { q: 'What does <code>valueOf(\'G\')</code> give, and so what does <code>keyOf(valueOf(\'G\') + 1)</code> give?', options: ['16, then h', '7, then 8', '16, then G'], answer: 0,
            why: 'G is 16 and 17 is h. (Orca keeps it a capital only when an operator asks: that\'s the next lesson.)' },
        },
      ],
      outro: `Characters are numbers, and case is a switch. Every operator reads its inlets with valueOf.`,
    },

    // ---------------------------------------------------------------- 3
    {
      id: 'operators', title: 'an operator is a function', minutes: 15, bench: 'lab',
      blurb: 'A, C and D: read the inlets, write the output',
      steps: [
        {
          say: `<p>An operator is a function that gets its own position (x, y). It reads its <b>inlets</b> (the cells
            around it) and writes its <b>output</b> (usually the cell below).</p>
            <p><code>A</code> adds the cell to its left and the cell to its right and writes the sum below. One Orca detail:
            the output is a capital if the right inlet is a capital (so <code>1AB</code> writes <code>C</code>, a note, not
            <code>c</code>). <code>output()</code> is written for you and takes care of that.</p>`,
          task: `Write <code>add(x, y)</code>: read the two inlets, then <code>output(x, y + 1, keyOf(a + b), get(x + 1, y))</code>.`,
          code: P.GRID + '\n' + P.GLYPHS + '\n' + P.OPS.split('\n// A:')[0] + `\n// A: add the left and right inlets, write the sum below\nfunction add(x, y) {\n\n}\n\nload('3A4')\nadd(1, 0)\nprint(toText())\n`,
          probe: fns => need(fns, 'add', 'load') || ['3A4', '8A5', '1AB', '2Ac', '.Az'].map(p => eq(`load('${p}'), add(1, 0), then get(1, 1)`, () => {
            fns.load(p); fns.add(1, 0); return [fns.get(1, 1), (REF(p, 1).final.split('\n')[1] || '')[1]];
          })),
          check: passes,
          hints: ['<code>const a = valueOf(get(x - 1, y))</code>, and b the same from <code>x + 1</code>.'],
          solution: P.GRID + '\n' + P.GLYPHS + '\n' + P.OPS.split('\n// C:')[0] + `\nload('3A4')\nadd(1, 0)\nprint(toText())\n`,
        },
        {
          say: `<p><code>C</code> is the clock: it writes <i>(frame ÷ rate) % mod</i> below. So it needs a third parameter,
            <code>f</code>, the frame number. The rate is on its left (at least 1), the mod on its right (8 when that cell is
            a dot).</p><p><code>Math.floor</code> drops the fraction (7 ÷ 2 is 3.5, floored 3). <code>Math.max(1, r)</code>
            is r, but never less than 1.</p>`,
          task: `Finish <code>clock(x, y, f)</code>.`,
          code: P.GRID + '\n' + P.GLYPHS + '\n' + P.OPS.split('\n// C:')[0] + `\n// C: count the frames: (frame / rate) % mod\nfunction clock(x, y, f) {\n  const rate = Math.max(1, valueOf(get(x - 1, y)))\n  const right = get(x + 1, y)\n  // the mod, then the output\n}\n\nload('2C4')\nclock(1, 0, 5)\nprint(toText())\n`,
          probe: fns => need(fns, 'clock') || [['2C4', 1], ['.C.', 1], ['3C5', 1]].flatMap(([p, x]) => [0, 3, 7, 13].map(f => eq(`load('${p}'), clock(${x}, 0, ${f}), then get(${x}, 1)`, () => {
            fns.load(p); fns.clock(x, 0, f);
            const o = new Orca(16, 8).load(p, { w: 16, h: 8 }); o.f = f; o.run();
            return [fns.get(x, 1), o.glyphAt(x, 1)];
          }))),
          check: passes,
          hints: ['<code>const mod = right === \'.\' ? 8 : valueOf(right)</code>', '<code>output(x, y + 1, keyOf(Math.floor(f / rate) % mod), right)</code>'],
          solution: P.GRID + '\n' + P.GLYPHS + '\n' + P.OPS.split('\n// D:')[0] + `\nload('2C4')\nclock(1, 0, 5)\nprint(toText())\n`,
        },
        {
          say: `<p><code>D</code>, the delay, reads the same two inlets, but instead of a number it writes a bang
            <code>*</code> on frames that divide by rate × mod, and a dot otherwise. (Orca also bangs on every frame when
            mod is 1.) <code>||</code> means "or".</p>`,
          task: `Write <code>delay(x, y, f)</code>.`,
          code: P.GRID + '\n' + P.GLYPHS + '\n' + P.OPS.split('\n// D:')[0] + `\n// D: a bang below when the frame divides by rate × mod\nfunction delay(x, y, f) {\n\n}\n\nload('D4')\ndelay(0, 0, 8)\nprint(toText())\n`,
          probe: fns => need(fns, 'delay') || [['D4', 0], ['2D3', 1], ['D1', 0], ['.D.', 1]].flatMap(([p, x]) => [0, 4, 6, 8, 9].map(f => eq(`load('${p}'), delay(${x}, 0, ${f}), then get(${x}, 1)`, () => {
            fns.load(p); fns.delay(x, 0, f);
            const o = new Orca(16, 8).load(p, { w: 16, h: 8 }); o.f = f; o.run();
            return [fns.get(x, 1), o.glyphAt(x, 1)];
          }))),
          check: passes,
          hints: ['The same rate and mod lines as clock.', '<code>set(x, y + 1, f % (rate * mod) === 0 || mod === 1 ? \'*\' : \'.\')</code>'],
          solution: P.GRID + '\n' + P.GLYPHS + '\n' + P.OPS + `\nload('D4')\ndelay(0, 0, 8)\nprint(toText())\n`,
        },
        {
          quiz: { q: 'Your Orca Seaflake writes its operators in C, all in one function, <code>run_op(char g, int x, int y, ...)</code>, with a <code>switch</code> on the glyph. Yours are separate functions. What do both get?', options: ['the operator\'s position, to find its inlets', 'the whole page', 'a copy of the grid'], answer: 0,
            why: 'An operator only needs to know where it is: everything else it reads from the grid around it.' },
        },
      ],
      outro: `Three operators, each a few lines: read the neighbours, do a sum, write below. Orca's other 23 work the same way.`,
    },

    // ---------------------------------------------------------------- 4
    {
      id: 'frame', title: 'the frame loop', minutes: 18, bench: 'lab',
      blurb: 'visit every cell in order, with locks and one-frame bangs',
      steps: [
        {
          say: `<p>A <b>frame</b> is one pass over the grid: visit every cell, top-left to bottom-right, and when the
            cell is an operator, call its function. An <b>object</b> maps names to things: <code>ops['C']</code> is the
            clock function itself (functions are values too, so you can keep them in a table and call them later).</p>
            <p>The bench now runs your <code>frame</code> on test patches and compares every frame with the reference
            engine, side by side.</p>`,
          task: `Finish <code>frame(f)</code>: for every cell, look up <code>ops[get(x, y)]</code>, and if there is one, call it with <code>(x, y, f)</code>.`,
          code: P.GRID + '\n' + P.GLYPHS + '\n' + P.OPS + `\nconst ops = { A: add, C: clock, D: delay }\n\n// one frame: visit every cell, top-left to bottom-right, and run the operators\nfunction frame(f) {\n\n}\n`,
          probe: (fns, lab) => need(fns, 'frame', 'load', 'toText') || allFrames(fns, lab, [['2C4', 8, 'a clock, 8 frames'], ['D3\n...\n.C4', 8, 'a delay and a clock']]),
          check: passes,
          hints: ['Two loops, like <code>load</code>: <code>for (let y = 0; y &lt; H; y++)</code> and inside it x.', 'Inside: <code>const op = ops[get(x, y)]</code> then <code>if (op) op(x, y, f)</code>.'],
          solution: P.GRID + '\n' + P.GLYPHS + '\n' + P.OPS + '\n' + P.LOOP_PLAIN,
        },
        {
          say: `<p>A problem: in <code>AC4</code>, A's right inlet holds a <code>C</code>. A should read it as the number 12,
            and the C should <i>not</i> start counting. Orca solves this with <b>locks</b>: as an operator runs, it locks
            its inlets and its output, and a locked cell doesn't run this frame.</p>
            <p>The operators below now call <code>lock(x, y)</code> on their cells. Your part: a <code>locks</code> list
            that starts empty every frame, the <code>lock</code> function, and skipping locked cells. One more Orca detail:
            the frame first makes a list of everything on the grid (<code>todo</code>), so letters written <i>during</i> the
            frame wait for the next one.</p>`,
          task: `Write <code>lock(x, y)</code>, empty <code>locks</code> at the start of each frame, and <code>continue</code> (skip to the next cell) when a cell is locked.`,
          code: P.GRID + '\n' + P.GLYPHS + '\n' + P.OPS_LOCKED + `\nlet locks = []\n\nfunction lock(x, y) {\n  // mark slot index(x, y) as locked (if it's inside the grid)\n}\n\nconst ops = { A: add, C: clock, D: delay }\n\nfunction frame(f) {\n  // empty the locks here\n  // first a list of what's on the grid: anything written during the frame waits for the next one\n  const todo = []\n  for (let y = 0; y < H; y++) {\n    for (let x = 0; x < W; x++) {\n      if (get(x, y) !== '.') todo.push({ x, y, g: get(x, y) })\n    }\n  }\n  for (const { x, y, g } of todo) {\n    // skip this cell if it's locked\n    const op = ops[g]\n    if (op) op(x, y, f)\n  }\n}\n`,
          probe: (fns, lab) => need(fns, 'frame', 'lock') || allFrames(fns, lab, [['2C4', 6, 'the clock still counts'], ['AC4', 4, 'A reads the C as 12, and the C stays still'], ['.4C4\n..D2', 8, 'a clock\'s output doesn\'t run']]),
          check: passes,
          hints: ['<code>if (inside(x, y)) locks[index(x, y)] = true</code>', 'At the top of frame: <code>locks = []</code>. In the loop: <code>if (locks[index(x, y)]) continue</code>.'],
          solution: P.GRID + '\n' + P.GLYPHS + '\n' + P.OPS_LOCKED + '\n' + P.LOOP_LOCKS,
        },
        {
          say: `<p>Two last rules and your loop is Orca's:</p>
            <ul><li>A <b>bang</b> <code>*</code> lasts one frame: when the loop reaches one, it erases it.</li>
            <li>A <b>lowercase</b> operator only runs when a bang is next to it (left, right, above or below).
            <code>ops[g.toUpperCase()]</code> finds its function; <code>sleeping(g)</code> says it's lowercase;
            <code>bangedNear(x, y)</code> (written for you) looks at the four neighbours.</li></ul>`,
          task: `Add both rules to the loop.`,
          code: P.GRID + '\n' + P.GLYPHS + '\n' + P.OPS_LOCKED + '\n' + P.LOOP.replace(`    if (g === '*') {               // a bang lasts one frame
      set(x, y, '.')
      continue
    }
    const op = ops[g.toUpperCase()]
    if (!op) continue
    if (sleeping(g) && !bangedNear(x, y)) continue
    op(x, y, f)`, `    // a bang: erase it and go on
    // look up the operator (capital or not); skip a sleeping one with no bang next to it
    const op = ops[g]
    if (op) op(x, y, f)`),
          probe: (fns, lab) => need(fns, 'frame') || allFrames(fns, lab, [['3a4', 3, 'a lowercase a sleeps'], ['*...\n....', 2, 'a bang lasts one frame'],
            ['D2..\n.a1.', 6, 'a bang wakes a lowercase a'], ['.D4C4\n.....\n.d2..', 9, 'everything together']]),
          check: passes,
          hints: ['<code>if (g === \'*\') { set(x, y, \'.\'); continue }</code>', '<code>const op = ops[g.toUpperCase()]</code>, then <code>if (!op) continue</code> and <code>if (sleeping(g) &amp;&amp; !bangedNear(x, y)) continue</code>.'],
          solution: P.ENGINE,
        },
        {
          quiz: { q: 'Why are inlets on the left and above called <b>haste</b> inlets?', options: ['they\'re read faster', 'the loop has already passed them this frame, so what they hold is settled', 'they can only hold numbers'], answer: 1,
            why: 'Reading order: anything left of you or above you has already run (or been locked) this frame. Cells to the right and below haven\'t, yet.' },
        },
      ],
      outro: `That loop is the heart of Orca: snapshot, visit in order, lock, bang. Your Orca Seaflake's <code>sf_frame()</code> is the same loop in C.`,
    },

    // ---------------------------------------------------------------- 5
    {
      id: 'draw', title: 'drawing the grid', chapter: 'the app', chapterNote: 'screen, keys, sound, time, c', minutes: 12, bench: 'lab',
      blurb: 'your HTML and CSS, made by a function: the grid on the page',
      steps: [
        {
          say: `<p>Here's where your HTML comes in. <code>draw(screen)</code> builds the grid as HTML, one
            <code>&lt;span&gt;</code> per cell, and puts it in <code>screen</code> (a div on the bench that's yours).</p>
            <p>A <b>template string</b> uses backticks and fills in values: <code>\`&lt;span class="\${cls}"&gt;\${g}&lt;/span&gt;\`</code>.
            <code>+=</code> adds onto the end of a string. <code>screen.innerHTML = html</code> hands the finished HTML to the page,
            exactly like writing it into an .html file.</p>
            <p>Give each cell the class <code>cell</code>, operators (capitals) also <code>op</code>, and bangs also <code>bang</code>.</p>`,
          task: `Finish <code>draw</code>: build the classes, then add one span per cell to <code>html</code>.`,
          code: P.ENGINE + `\nfunction draw(screen) {\n  let html = ''\n  for (let y = 0; y < H; y++) {\n    for (let x = 0; x < W; x++) {\n      const g = get(x, y)\n      let cls = 'cell'\n      // add ' op' for a capital and ' bang' for a *\n      // then add a span with that class and the glyph to html\n    }\n    html += '<br>'\n  }\n  screen.innerHTML = html\n}\n\nload('.D4C4\\n..*:.3C')\ndraw(screen)\n`,
          screen: true,
          probe: (fns) => {
            const miss = need(fns, 'draw', 'load'); if (miss) return miss;
            const host = document.createElement('div'); fns.load('.D4C4\n..*:.3C'); fns.draw(host);
            const spans = [...host.querySelectorAll('span')];
            const text = fns.toText().replace(/\n/g, '');
            const caps = (text.match(/[A-Z]/g) || []).length, ops = host.querySelectorAll('.op').length;
            return [
              { name: '128 spans, one per cell', ok: spans.length === 128, why: `I found ${spans.length} spans.` },
              { name: 'each span shows its glyph', ok: spans.map(s => s.textContent).join('') === text, why: 'The spans\' text should read the grid row by row.' },
              { name: 'capitals have the class <code>op</code>', ok: ops === caps && spans.every((s, i) => s.classList.contains('op') === /[A-Z]/.test(text[i])), why: `There are ${caps} capitals; ${ops} spans have the class op.` },
              { name: 'the bang has the class <code>bang</code>', ok: host.querySelectorAll('.bang').length === 1, why: 'One * on this grid, so one span with the class bang.' },
              { name: 'every cell has the class <code>cell</code>', ok: host.querySelectorAll('.cell').length === 128, why: 'Start every span\'s class with cell.' }];
          },
          check: passes,
          hints: ['<code>if (isUpper(g)) cls += \' op\'</code>', '<code>html += \`&lt;span class="\${cls}"&gt;\${g}&lt;/span&gt;\`</code>'],
          solution: P.ENGINE + '\n' + P.DRAW + `\nload('.D4C4\\n..*:.3C')\ndraw(screen)\n`,
        },
        {
          say: `<p>It's all there, and it looks like a ransom note. Time for CSS. <code>style(...)</code> puts a stylesheet
            on your screen: the same CSS you'd write in a .css file, for your classes.</p>
            <pre>.cell { display: inline-block; width: 1.3em; text-align: center; color: #4a4a4a; }
.op { background: #72dec2; color: black; }
.bang { background: white; color: black; }</pre>
            <p>Use Orca's cyan or invent your own look: it's your app.</p>`,
          task: `Style it. The check only asks that operators get a background colour and every cell the same width.`,
          code: P.ENGINE + '\n' + P.DRAW + `\nstyle(\`\n  .cell { }\n\`)\n\nload('.D4C4\\n..*:.3C')\ndraw(screen)\n`,
          screen: true,
          probe: (fns, lab) => {
            const s = lab.screen, op = s.querySelector('.op'), cells = [...s.querySelectorAll('.cell')];
            if (!op) return [{ name: 'the grid is drawn', ok: false, why: 'Keep the draw(screen) line at the end.' }];
            const bg = getComputedStyle(op).backgroundColor;
            const w = new Set(cells.slice(0, 16).map(c => Math.round(c.getBoundingClientRect().width)));
            return [{ name: 'operators have a background', ok: bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent', why: 'Give <code>.op</code> a <code>background</code>.' },
              { name: 'every cell is the same width', ok: w.size === 1 && !w.has(0), why: 'Give <code>.cell</code> <code>display: inline-block</code> and a <code>width</code>.' }];
          },
          check: passes,
          solution: P.ENGINE + '\n' + P.DRAW + '\n' + P.STYLE + `\nload('.D4C4\\n..*:.3C')\ndraw(screen)\n`,
        },
        {
          say: `<p>Now watch it live. When the code runs without errors, the bench loads a patch into your engine and calls
            your <code>frame</code> and your <code>draw</code> eight times a second. Nothing on that screen is the
            reference: it's all yours.</p>`,
          task: `Run it and watch. (Change a colour in the CSS and run again.)`,
          code: P.ENGINE + '\n' + P.DRAW + '\n' + P.STYLE + `\nload('.D4C4\\n..*:.3C')\ndraw(screen)\n`,
          screen: true, live: { patch: '.4C4....D3......\n................\n..2C8...........\n........C4......\n.1A2.....1A3....\n', bpm: 120 },
        },
      ],
      outro: `The engine is data and functions; the screen is HTML and CSS you generate. Every Orca front end, the terminal one, the desktop one, the Teletype's OLED, is a <code>draw</code> like yours.`,
    },

    // ---------------------------------------------------------------- 6
    {
      id: 'keys', title: 'a cursor and the keyboard', minutes: 12, bench: 'lab',
      blurb: 'events: arrow keys move, letters write',
      steps: [
        {
          say: `<p>An editor needs a cursor: an <b>object</b> with two numbers, <code>let cur = { x: 0, y: 0 }</code>.
            <code>cur.x</code> reads one of them, <code>cur.x = 3</code> changes it.</p>
            <p>When you press a key, the page sends an <b>event</b>: an object describing it. <code>e.key</code> is the key's
            name: <code>'ArrowLeft'</code>, <code>'D'</code>, <code>'Backspace'</code>. The bench sends every key you
            press on the screen to your <code>key(e)</code>, then calls your <code>draw</code>.</p>
            <p><code>else if</code> chains questions: the first one that's true wins.</p>`,
          task: `Make the arrow keys move the cursor, never past the edges (the left one is done).`,
          code: P.ENGINE + `\nlet cur = { x: 0, y: 0 }\n\nfunction key(e) {\n  if (e.key === 'ArrowLeft') cur.x = Math.max(0, cur.x - 1)\n  // ArrowRight, ArrowUp, ArrowDown\n}\n`,
          probe: fns => need(fns, 'key', 'cur') || [
            eq('three ArrowRights and an ArrowDown', () => { fns.cur.x = 0; fns.cur.y = 0; ['ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowDown'].forEach(k => fns.key({ key: k })); return [{ x: fns.cur.x, y: fns.cur.y }, { x: 3, y: 1 }]; }),
            eq('ArrowUp twice from row 1 stops at 0', () => { fns.key({ key: 'ArrowUp' }); fns.key({ key: 'ArrowUp' }); return [fns.cur.y, 0]; }),
            eq('20 ArrowRights stop at the right edge', () => { for (let i = 0; i < 20; i++) fns.key({ key: 'ArrowRight' }); return [fns.cur.x, 15]; }),
            eq('10 ArrowDowns stop at the bottom', () => { for (let i = 0; i < 10; i++) fns.key({ key: 'ArrowDown' }); return [fns.cur.y, 7]; })],
          check: passes,
          hints: ['<code>else if (e.key === \'ArrowRight\') cur.x = Math.min(W - 1, cur.x + 1)</code>; <code>Math.min</code> is max\'s twin.'],
          solution: P.ENGINE + '\n' + P.KEYPART.replace("  else if (e.key === 'Backspace') set(cur.x, cur.y, '.')\n  else if (e.key.length === 1) set(cur.x, cur.y, e.key)\n", ''),
        },
        {
          say: `<p>Typing: any key whose name is one character long (<code>e.key.length === 1</code>) is a glyph to write at
            the cursor. Backspace writes a dot. Like Orca, the cursor stays where it is when you type.</p>`,
          task: `Add Backspace and typing to <code>key</code>.`,
          keep: true,
          probe: fns => need(fns, 'key') || [
            eq('D typed at (2, 1)', () => { fns.load(''); fns.cur.x = 2; fns.cur.y = 1; fns.key({ key: 'D' }); return [fns.get(2, 1), 'D']; }),
            eq('then Backspace', () => { fns.key({ key: 'Backspace' }); return [fns.get(2, 1), '.']; }),
            eq('Shift does nothing to the grid', () => { fns.key({ key: 'Shift' }); return [fns.get(2, 1), '.']; })],
          check: passes,
          hints: ['<code>else if (e.key === \'Backspace\') set(cur.x, cur.y, \'.\')</code>', '<code>else if (e.key.length === 1) set(cur.x, cur.y, e.key)</code>'],
          solution: P.ENGINE + '\n' + P.KEYPART,
        },
        {
          say: `<p>Last, the screen has to show the cursor: in <code>draw</code>, the cell where x and y match the cursor gets
            the class <code>cur</code>, and the CSS gives it an outline. Then click the screen and type a patch into your own
            editor: arrows, <code>D8</code>, <code>2C4</code>...</p>`,
          task: `Add the <code>cur</code> class in draw, run, then click the screen and type.`,
          code: P.ENGINE + '\n' + P.KEYPART + '\n' + P.DRAW.replace("      if (g === '*') cls += ' bang'\n", "      if (g === '*') cls += ' bang'\n      // the cursor's cell: add ' cur'\n") + '\n' + P.STYLE_CUR + `\nload('')\ndraw(screen)\n`,
          screen: true,
          probe: fns => {
            const miss = need(fns, 'draw', 'cur'); if (miss) return miss;
            const host = document.createElement('div'); fns.cur.x = 5; fns.cur.y = 2; fns.draw(host);
            const spans = [...host.querySelectorAll('span')], c = host.querySelectorAll('.cur');
            fns.cur.x = 0; fns.cur.y = 0;
            return [{ name: 'one cell has the class <code>cur</code>', ok: c.length === 1, why: `${c.length} cells have it.` },
              { name: 'it\'s the cell at the cursor', ok: !!spans[5 + 2 * 16] && spans[5 + 2 * 16].classList.contains('cur'), why: 'With the cursor at (5, 2), span number 37 should be the one.' }];
          },
          check: passes,
          hints: ['<code>if (x === cur.x &amp;&amp; y === cur.y) cls += \' cur\'</code>'],
          solution: P.ENGINE + '\n' + P.KEYPART + '\n' + P.DRAW_CUR + '\n' + P.STYLE_CUR + `\nload('')\ndraw(screen)\n`,
        },
      ],
      outro: `Data, a loop, a drawing and a keyboard: you've built an editor. The Teletype port does the same with a USB keyboard and an OLED.`,
    },

    // ---------------------------------------------------------------- 7
    {
      id: 'sound', title: 'sound from :', minutes: 14, bench: 'lab',
      blurb: 'a note table, the : operator, and play()',
      steps: [
        {
          say: `<p>The <code>:</code> operator turns a bang into a MIDI note. First, a <b>note table</b>: an object from
            Orca's note letters to semitones above C (lowercase are the sharps).</p>
            <pre>const NOTES = { C: 0, c: 1, D: 2, d: 3, E: 4, F: 5, f: 6, G: 7, g: 8, A: 9, a: 10, B: 11 }</pre>
            <p>MIDI numbers notes in semitones; middle C is 60. In Orca, octave 3 with C is middle C, so the sum is
            12 × octave + semitone + 24.</p>`,
          task: `Write <code>noteNumber(letter, octave)</code>.`,
          code: P.ENGINE + `\nconst NOTES = { C: 0, c: 1, D: 2, d: 3, E: 4, F: 5, f: 6, G: 7, g: 8, A: 9, a: 10, B: 11 }\n\nfunction noteNumber(letter, octave) {\n  return 0\n}\n\nprint(noteNumber('C', 3))\n`,
          probe: fns => need(fns, 'noteNumber') || [['C', 3], ['c', 3], ['A', 3], ['E', 4], ['G', 1]].map(([l, o]) => eq(`noteNumber('${l}', ${o})`, () => [fns.noteNumber(l, o), transpose(l, o)])),
          check: passes,
          hints: ['<code>NOTES[letter]</code> is the semitone.'],
          solution: P.ENGINE + '\n' + P.NOTE + `\nprint(noteNumber('C', 3))\n`,
        },
        {
          say: `<p>Now the operator. <code>:</code> has five inlets to its right: channel, octave, note, velocity, length.
            It locks all five every frame (so a <code>C</code> note never runs as a clock), and only when a bang is next to
            it does it play: <code>play(channel, noteNumber, length)</code>. <code>play</code> is given to you; inside, it
            asks the Web Audio API for a tone (and on channel 9, a drum).</p>
            <p><code>note in NOTES</code> asks whether the table has that letter. <code>ops[':'] = midi</code> adds the
            new operator to the table.</p>`,
          task: `Finish <code>midi(x, y)</code>, run, and listen: the bench then plays a patch through your engine.`,
          code: P.ENGINE + '\n' + P.NOTE + `\n// : plays a note when banged: channel, octave, note, (velocity), length\nfunction midi(x, y) {\n  for (let i = 1; i <= 5; i++) lock(x + i, y)\n  if (!bangedNear(x, y)) return\n  const channel = get(x + 1, y), octave = get(x + 2, y), note = get(x + 3, y)\n  if (channel === '.' || octave === '.' || !(note in NOTES)) return\n  // the length (1 when it's a dot), then play(...)\n}\nops[':'] = midi\n`,
          live: { patch: '.D4C4...D3......\n..:.3C...:13G...\n................\n.D8.............\n..:02C..........\n', bpm: 120 },
          probe: (fns, lab) => {
            const miss = need(fns, 'midi', 'frame'); if (miss) return miss;
            return ['D4...\n.:03C', 'D2....\n.:13E.\n:04G..', '.D4C4.\n..:.3C', 'D3.....\n.:03C2.'].map(p => {
              const ref = REF(p, 12).notes.map(n => [n.frame, n.channel, n.midi, n.length]);
              fns.load(p); const mine = [];
              for (let f = 0; f < 12; f++) { const before = lab.played.length; lab.quietly(() => fns.frame(f)); lab.played.slice(before).forEach(n => mine.push([f, n.channel, n.note, n.frames])); }
              const ok = JSON.stringify(mine) === JSON.stringify(ref);
              const k = mine.findIndex((n, i) => JSON.stringify(n) !== JSON.stringify(ref[i]));
              const at = k >= 0 ? k : mine.length;
              return { name: `the notes of <code>${esc(p.replace(/\n/g, ' / '))}</code>`, ok,
                why: ok ? '' : ref[at] ? `Note ${at + 1} should be frame ${ref[at][0]}, channel ${ref[at][1]}, note ${ref[at][2]}, length ${ref[at][3]}; yours ${mine[at] ? `was frame ${mine[at][0]}, channel ${mine[at][1]}, note ${mine[at][2]}, length ${mine[at][3]}` : 'didn\'t play'}.` : `Yours played ${mine.length} notes; there should be ${ref.length}.` };
            });
          },
          check: passes,
          hints: ['<code>const length = get(x + 5, y) === \'.\' ? 1 : valueOf(get(x + 5, y))</code>', '<code>play(valueOf(channel), noteNumber(note, valueOf(octave)), length)</code>'],
          solution: P.ENGINE + '\n' + P.NOTE + '\n' + P.MIDI,
        },
        {
          say: `<p>Your engine plays music. Add operators as you like: the reference engine (<code>engine.js</code> in this
            module's folder) has all 26, each a small function like yours. Today's patch has a few to write.</p>`,
          quiz: { q: 'Two <code>:</code> on the same frame play the same note on the same channel. What does Orca do?', options: ['plays it twice, louder', 'plays it once', 'crashes'], answer: 1,
            why: 'Orca\'s MIDI stack drops duplicates within a frame. Small rules like that are why a reference to test against helps.' },
        },
      ],
      outro: `From a bang to a note number to a sound: your engine plays.`,
    },

    // ---------------------------------------------------------------- 8
    {
      id: 'time', title: 'a clock, and files', minutes: 15, bench: 'lab',
      blurb: 'BPM to milliseconds, setInterval, and saving patches',
      steps: [
        {
          say: `<p>Orca plays in sixteenth notes: four frames a beat. At <b>b</b> beats per minute a beat lasts 60000 ÷ b
            milliseconds, and a frame a quarter of that.</p>`,
          task: `Write <code>msPerFrame(bpm)</code>.`,
          code: P.ENGINE + '\n' + P.NOTE + '\n' + P.MIDI + `\nfunction msPerFrame(bpm) {\n  return 0\n}\n\nprint(msPerFrame(120))\n`,
          probe: fns => need(fns, 'msPerFrame') || [[120, 125], [60, 250], [150, 100]].map(([b, w]) => eq(`msPerFrame(${b})`, () => [fns.msPerFrame(b), w])),
          check: passes,
          solution: P.ENGINE + '\n' + P.NOTE + '\n' + P.MIDI + `\nfunction msPerFrame(bpm) {\n  return 60000 / bpm / 4\n}\n\nprint(msPerFrame(120))\n`,
        },
        {
          say: `<p><code>setInterval(fn, ms)</code> asks the browser to call a function again and again, every ms
            milliseconds; it hands back a number you give to <code>clearInterval</code> to stop it. The function here is
            an <b>arrow function</b>, <code>() =&gt; { ... }</code>: a function with no name, written right where it's needed.</p>
            <p>Each tick: run a frame, count it, draw.</p>`,
          task: `Finish <code>start(bpm)</code> and <code>stop()</code>.`,
          code: P.ENGINE + '\n' + P.NOTE + '\n' + P.MIDI + '\n' + P.KEYPART + '\n' + P.DRAW_CUR + '\n' + P.STYLE_CUR + `\nfunction msPerFrame(bpm) {\n  return 60000 / bpm / 4\n}\n\nlet f = 0\nlet timer = null\n\nfunction start(bpm) {\n  stop()\n  timer = setInterval(() => {\n    // a frame, f + 1, draw\n  }, msPerFrame(bpm))\n}\n\nfunction stop() {\n\n}\n\nload('.D4C4\\n..:.3C')\nstart(120)\n`,
          screen: true,
          probe: async (fns, lab) => {
            const miss = need(fns, 'start', 'stop', 'f'); if (miss) return miss;
            fns.stop(); fns.load('D2...\n.:03C');
            const f0 = fns.f; fns.start(600);
            await lab.wait(450);
            const f1 = fns.f; fns.stop();
            await lab.wait(150);
            const f2 = fns.f;
            fns.load('.D4C4\n..:.3C'); fns.start(120);
            return [{ name: 'start makes frames go by', ok: f1 - f0 >= 4, why: `In 0.45 s at 600 bpm about 18 frames should pass; f went from ${f0} to ${f1}.` },
              { name: 'stop stops them', ok: f2 === f1, why: `After stop, f kept going (${f1}, then ${f2}).` }];
          },
          check: passes,
          hints: ['Inside the arrow function: <code>frame(f)</code>, <code>f = f + 1</code>, <code>draw(screen)</code>.', '<code>clearInterval(timer)</code>'],
          solution: P.ENGINE + '\n' + P.NOTE + '\n' + P.MIDI + '\n' + P.KEYPART + '\n' + P.DRAW_CUR + '\n' + P.STYLE_CUR + '\n' + P.TIME + `\nload('.D4C4\\n..:.3C')\nstart(120)\n`,
        },
        {
          say: `<p>setInterval is a promise, not a guarantee: the browser runs your function when it gets round to it, a few
            milliseconds late, sometimes more. You can hear that as a wobbly beat. Two cures:</p>
            <ul><li><b>Schedule ahead</b>: ask the audio clock (<code>audioContext.currentTime</code>, exact to the sample)
            to play each note at a precise time a little in the future, and let the timer only top up the queue.</li>
            <li><b>A hardware timer</b>: on the Teletype, a timer <b>interrupt</b> taps the chip on the shoulder every
            millisecond, whatever else it's doing. Your Seaflake runs its frames from that (<code>sf_ms()</code>).</li></ul>`,
          quiz: { q: 'Why does firmware use a timer interrupt instead of a loop that waits?', options: ['a waiting loop can\'t do anything else, and its timing drifts', 'interrupts are louder', 'C has no loops'], answer: 0,
            why: 'The interrupt arrives on time no matter what the main loop is busy with: drawing the screen, reading the keyboard.' },
        },
        {
          say: `<p>Patches should outlive the page. You already have <code>toText()</code>, and that text <i>is</i> an
            .orca file. <code>save(name, text)</code> (given to you) writes it into
            <code>~/Documents/Wirewood/orca/</code>. (While the check runs, nothing is written.)</p>`,
          task: `Write <code>savePatch(name)</code>, which saves the grid as text, and run it.`,
          code: P.APP.replace(P.SAVE, '') + `\nfunction savePatch(name) {\n\n}\n\nload('.D4C4\\n..:.3C')\nsavePatch('first.orca')\n`,
          screen: true,
          probe: (fns, lab) => {
            const miss = need(fns, 'savePatch'); if (miss) return miss;
            fns.load('.4C4\nD4.4\n.:03'); const t = fns.toText();
            lab.quietly(() => fns.savePatch('test.orca'));
            const s = lab.saved[lab.saved.length - 1];
            const round = !!s && (fns.load(s.text), fns.toText() === t);
            return [{ name: 'it calls save', ok: !!s, why: 'Call <code>save(name, toText())</code>.' },
              { name: 'with the grid\'s text', ok: !!s && s.text === t, why: 'The text to save is <code>toText()</code>.' },
              { name: 'and loading it gives the same grid back', ok: round, why: 'load(toText()) should give back the same grid.' }];
          },
          check: passes,
          solution: P.APP + `\nload('.D4C4\\n..:.3C')\nsavePatch('first.orca')\n`,
        },
      ],
      outro: `A clock and files: it's an app now. The playground has the whole thing in one piece.`,
    },

    // ---------------------------------------------------------------- 9
    {
      id: 'native', title: 'going native: C', minutes: 20, bench: 'c', lang: 'c',
      blurb: 'the same core in C, like your Orca Seaflake firmware',
      steps: [
        {
          say: `<p>JavaScript needs a browser. The Teletype has no browser, no operating system, 96 KB of RAM: its
            program is written in <b>C</b> and compiled into the chip's own instructions. That's how your
            <b>Orca Seaflake</b> runs there: <code>src/seaflake/sf_core.c</code> is your engine, in C.</p>
            <p>Look how close it is to what you just wrote:</p>
            <pre>static char G(int x, int y) {            // your get()
    return inb(x, y) ? sf.grid[y * SF_W + x] : 0;
}
static int V(char g) { ... }               // your valueOf()
static void L(int x, int y) {              // your lock(): one BIT per cell
    int i = y * SF_W + x;
    sf.lock[i &gt;&gt; 3] |= 1 &lt;&lt; (i &amp; 7);
}
void sf_frame(uint32_t now) {              // your frame()
    memset(sf.lock, 0, sizeof(sf.lock));   // locks = []
    memcpy(sf.snap, sf.grid, SF_CELLS);    // the todo list: a snapshot
    for (int i = 0; i &lt; SF_CELLS; i++) { ... run_op(g, x, y, false); }
}</pre>
            <p>Why C for firmware: <b>fixed memory</b> (the grid is a block of exactly 80 × 40 bytes, decided before the
            program runs; nothing grows), <b>no garbage collector</b> (nothing pauses to tidy memory in the middle of a
            beat), and it compiles for the bare chip. The lock list is one bit per cell (400 bytes for 3200 cells) because
            RAM is that tight.</p>`,
        },
        {
          say: `<p>Your first C. Differences from JavaScript you'll see straight away: every name has a <b>type</b>
            (<code>int</code> a whole number, <code>char</code> one character); lines end with <code>;</code>;
            the program starts at <code>main</code>; <code>printf</code> prints, with <code>%s</code> standing for a
            string and <code>\\n</code> a new line. <code>#define</code> makes a constant before compiling.</p>
            <p>The grid is a fixed 2D array: <code>grid[y]</code> is row y, a string.</p>`,
          task: `Print each row of the grid on its own line. (Run compiles it with clang on this Mac, then runs it.)`,
          code: P.C_PRINT_START,
          probe: out => [{ name: 'it prints the three rows', ok: out === 'D4......\n.:03C...\n........\n', why: 'Three lines exactly: <code>for (int y = 0; y &lt; H; y++) printf("%s\\n", grid[y]);</code>' }],
          check: passes,
          hints: ['<code>for (int y = 0; y &lt; H; y++) {</code> ... <code>}</code>: like JavaScript, with <code>int</code> instead of <code>let</code>.'],
          solution: P.C_PRINT,
        },
        {
          say: `<p>Now an operator in C. <code>get</code>, <code>set</code>, <code>value_of</code> and <code>key_of</code>
            are written (compare them with yours); the loop in <code>main</code> runs 4 frames and prints the grid after
            each. Your turn: the clock. The output is checked against the reference engine, frame by frame.</p>
            <p>In C, dividing two ints drops the fraction by itself: <code>7 / 2</code> is 3.</p>`,
          task: `Fill in <code>clock_op</code>.`,
          code: P.C_CLOCK_START,
          probe: out => {
            const ref = simulate('2C4..C..\n........\n........', 4, { w: 8, h: 3 }).grids.slice(1);
            const want = ref.map(g => g + '\n').join('\n') + '\n';
            const blocks = out.split('\n\n'), wantBlocks = want.split('\n\n');
            const k = wantBlocks.findIndex((b, i) => b !== blocks[i]);
            return [{ name: '4 frames, the same as the reference engine', ok: out === want, why: k < 0 ? 'Check the blank line after each frame.' : `Frame ${k} should be:<pre>${wantBlocks[k]}</pre>yours printed:<pre>${esc(blocks[k] || '(nothing)')}</pre>` }];
          },
          check: passes,
          hints: ['<code>int rate = value_of(get(x - 1, y)); if (rate &lt; 1) rate = 1;</code>', '<code>int mod = right == \'.\' ? 8 : value_of(right);</code> then <code>set(x, y + 1, key_of((f / rate) % mod));</code>'],
          solution: P.C_CLOCK,
        },
        {
          say: `<p>How does C become an app? The engine is compiled into a <b>library</b>: a bundle of compiled functions
            with no screen of its own. Then a front end calls it:</p>
            <ul><li><b>Orca Seaflake TT</b> (your Mac app): SwiftUI draws the OLED and handles keys; underneath it calls
            <code>libseaflake-emu.a</code>, the firmware's own C code, built for the Mac.</li>
            <li>On the <b>Teletype</b>: the same C files, compiled for its AVR32 chip, with the module's screen and jacks
            as the front end.</li>
            <li><b>Pilot Sealflake</b>: a C++ (JUCE) synth that listens to Orca's <code>;</code> over UDP.</li></ul>
            <p>One engine, several front ends: exactly what you did with <code>frame</code> and <code>draw</code>.</p>`,
          quiz: { q: 'You fix a bug in an operator in sf_core.c. Which of these get the fix?', options: ['only the Teletype', 'only the Mac app', 'both: they compile the same C file'], answer: 2,
            why: 'That\'s the point of keeping the engine apart from its front ends: one source of truth.' },
        },
      ],
      outro: `You've written the core of a livecoding language twice, in JavaScript and in C. Next door, the teletype module builds an interpreter and walks through putting firmware onto a chip.`,
    },
    ...DEEP,
  ],

  playground: { bench: 'app', lang: 'js', file: 'my-orca.js',
    about: `<p>Your whole Orca in one file: grid, glyphs, operators, frame loop, drawing, cursor, sound, clock, files.
      Click the screen and type a patch; it runs at 120 bpm. Add operators to <code>ops</code> (Orca's other 23 are in
      <code>engine.js</code>), change the look, change the keys.</p>`,
    starter: P.APP + `\nload(\`.D4C4...D3......\n..:.3C...:13G...\n................\n.D8.............\n..:02C..........\`)\ndraw(screen)\nstart(120)\n` },

  puzzles: [
    { id: 'orca-mul', title: 'add M', bench: 'lab', lang: 'js',
      say: '<p>Give your engine Orca\'s <code>M</code>: it multiplies its left and right inlets and writes the product below (lowercase unless the right inlet is a capital).</p>',
      task: 'Write <code>multiply(x, y)</code> and add it to <code>ops</code> as M.',
      code: P.ENGINE + `\nfunction multiply(x, y) {\n\n}\nops.M = multiply\n`,
      probe: (fns, lab) => need(fns, 'frame') || allFrames(fns, lab, [['3M4', 2, '3M4'], ['6M7', 2, '6M7 wraps past 35'], ['AM2\n...', 2, 'an M that\'s an inlet stays still']]),
      check: passes,
      hints: ['Copy <code>add</code> and change the sum. Remember the locks.'],
      solution: P.ENGINE + `\nfunction multiply(x, y) {\n  const a = valueOf(get(x - 1, y))\n  const b = valueOf(get(x + 1, y))\n  lock(x - 1, y)\n  lock(x + 1, y)\n  output(x, y + 1, keyOf(a * b), get(x + 1, y))\n}\nops.M = multiply\n` },
    { id: 'orca-east', title: 'add E', bench: 'lab', lang: 'js',
      say: '<p>Give your engine <code>E</code>: each frame it moves one cell east. If the next cell is off the grid or not empty, it turns into a bang instead. After moving it locks its new cell (so it doesn\'t move twice in one frame).</p>',
      task: 'Write <code>east(x, y)</code> and add it as E.',
      code: P.ENGINE + `\nfunction east(x, y) {\n\n}\nops.E = east\n`,
      probe: (fns, lab) => need(fns, 'frame') || allFrames(fns, lab, [['E...', 6, 'E walks east'], ['E.3', 3, 'E bursts into a bang'], ['..............E.', 4, 'E at the edge'], ['D2.\n.e.', 6, 'a lowercase e, banged']]),
      check: passes,
      hints: ['<code>if (!inside(x + 1, y) || get(x + 1, y) !== \'.\') { set(x, y, \'*\'); return }</code>', 'Otherwise: <code>set(x + 1, y, get(x, y))</code>, <code>set(x, y, \'.\')</code>, <code>lock(x + 1, y)</code>.'],
      solution: P.ENGINE + `\nfunction east(x, y) {\n  if (!inside(x + 1, y) || get(x + 1, y) !== '.') {\n    set(x, y, '*')\n    return\n  }\n  set(x + 1, y, get(x, y))\n  set(x, y, '.')\n  lock(x + 1, y)\n}\nops.E = east\n` },
    { id: 'orca-track', title: 'add T', bench: 'lab', lang: 'js',
      say: '<p>Give your engine <code>T</code>, the track: its key is two cells left, its length one cell left; it locks that many cells to its right and writes the one at position <i>key % length</i> below itself.</p>',
      task: 'Write <code>track(x, y)</code> and add it as T.',
      code: P.ENGINE + `\nfunction track(x, y) {\n\n}\nops.T = track\n`,
      probe: (fns, lab) => need(fns, 'frame') || allFrames(fns, lab, [['..2TCEG', 2, 'key 0, length 2'], ['.4C4.....\nD4.4TCEGa\n.........', 16, 'a clock on the key']]),
      check: passes,
      hints: ['<code>const len = Math.max(1, valueOf(get(x - 1, y)))</code>, <code>const k = valueOf(get(x - 2, y))</code>', 'Lock x-2, x-1 and x+1 … x+len; write <code>get(x + 1 + k % len, y)</code> below (if it isn\'t a dot) and lock that cell.'],
      solution: P.ENGINE + `\nfunction track(x, y) {\n  const len = Math.max(1, valueOf(get(x - 1, y)))\n  const k = valueOf(get(x - 2, y))\n  lock(x - 2, y)\n  lock(x - 1, y)\n  for (let i = 1; i <= len; i++) lock(x + i, y)\n  const g = get(x + 1 + (k % len), y)\n  if (g !== '.') set(x, y + 1, g)\n  lock(x, y + 1)\n}\nops.T = track\n` },
    { id: 'orca-c-add', title: 'A in C', bench: 'c', lang: 'c',
      say: '<p>Write Orca\'s <code>A</code> in C. The grid holds <code>3A4</code> and <code>8A5</code>; after one frame the row below should read <code>.7...d..</code>.</p>',
      task: 'Fill in <code>add_op</code>.',
      code: P.C_ADD_START,
      probe: out => [{ name: 'one frame, like the reference engine', ok: out === simulate('3A4.8A5.\n........\n........', 1, { w: 8, h: 3 }).final + '\n\n', why: 'Row 2 should read <code>.7...d..</code>.' }],
      check: passes,
      hints: ['<code>set(x, y + 1, key_of(value_of(get(x - 1, y)) + value_of(get(x + 1, y))));</code>'],
      solution: P.C_ADD },
  ],

  tests: [
    { name: 'the reference engine plays a note when banged', run: async () => {
      const r = simulate('D4...\n.:03C', 9, { w: 8, h: 3 });
      return r.notes.length === 3 && r.notes[0].midi === 60 ? true : JSON.stringify(r.notes);
    } },
    { name: 'the lab runs code and finds its functions', run: async ww => {
      const el = document.createElement('div'); document.body.append(el);
      const b = labBench(el, ww, {}, { names: NAMES });
      const r = await b.run(P.ENGINE, { probe: (fns, lab) => [frames(fns, lab, '.4C4\nD4.4', 8, 'x')] });
      b.destroy(); el.remove();
      return r.ok && !r.fail ? true : r.fail || r.error;
    } },
    { name: 'the lab points at the line of an error', run: async ww => {
      const el = document.createElement('div'); const b = labBench(el, ww, {}, { names: NAMES });
      const r = await b.run('let a = 1\nnope()\n', {}); b.destroy();
      return !r.ok && r.line === 2 ? true : 'line ' + r.line + ': ' + r.error;
    } },
  ],

  links: [
    ['Orca source (Hundred Rabbits)', 'https://github.com/hundredrabbits/Orca'],
    ['Orca in C (orca-c)', 'https://github.com/hundredrabbits/Orca-c'],
    ['MDN: JavaScript first steps', 'https://developer.mozilla.org/en-US/docs/Learn/JavaScript/First_steps'],
    ['A Tale of Two Clocks (scheduling Web Audio)', 'https://web.dev/articles/audio-scheduling'],
  ],
};
