// The deep chapter's three small benches, beside the drill:
//   proof   run the code with the real tool (clang, LuaJIT, uxnasm) and set what it printed next to what it should print
//   golf    an editing job in the editor, with every key you press counted
//   argv    a command line cut up the way the shell cuts it: the list each program really gets
import { parseScript } from './shell.js';

const vis = s => String(s == null ? '' : s).replace(/\n/g, '⏎\n');

// ------------------------------------------------------------------ proof: what the tool says about your typing

/** run `code` with the tool for `lang` ('c' | 'lua' | 'tal'): { ok, stdout, error, line, said } */
export async function runTool(api, lang, code) {
  if (lang === 'c') {
    const r = await api('c.run', { code, lang: 'c', mode: 'main' });
    if (r.stage === 'compile' || (!r.ok && r.errors)) {
      const text = String(r.errors || r.error || '');
      const m = text.match(/main\.c:(\d+):\d+: (?:fatal )?error: (.*)/);
      return { ok: false, stdout: '', said: tidy(text), error: m ? `line ${m[1]}: ${m[2]}` : (text.split('\n')[0] || 'clang stopped'), line: m ? +m[1] : undefined };
    }
    if (r.error && r.stdout == null) return { ok: false, stdout: '', said: r.error, error: r.error };
    return { ok: r.ok !== false, stdout: r.stdout || '', said: tidy(r.warnings || '') || 'clang had nothing to say', error: r.ok === false ? 'the program stopped with an error' : undefined };
  }
  if (lang === 'lua') {
    const r = await api('lua.run', { code, seconds: 5 });
    if (r.ok) return { ok: true, stdout: r.stdout || '', said: 'LuaJIT had nothing to say' };
    const text = String(r.stderr || r.errors || r.error || '');
    const m = text.match(/main\.lua:(\d+): (.*)/);
    return { ok: false, stdout: r.stdout || '', said: tidy(text), error: m ? `line ${m[1]}: ${m[2]}` : (text.split('\n')[0] || 'LuaJIT stopped'), line: m ? +m[1] : undefined };
  }
  if (lang === 'tal') {
    const r = await api('uxn.run', { code });
    if (r.ok) return { ok: true, stdout: r.text || '', said: tidy(r.assembler || '') };
    const text = String(r.errors || r.error || '');
    const m = text.match(/main\.tal:(\d+)/);
    const first = (text.split('\n').find(l => !/^--/.test(l) && l.trim()) || 'uxnasm stopped').replace(/,? ?main\.tal:\d+\.?/, '').trim();
    return { ok: false, stdout: '', said: tidy(text), error: m ? `line ${m[1]}: ${first}` : first, line: m ? +m[1] : undefined };
  }
  return { ok: false, stdout: '', said: '', error: 'no tool for ' + lang };
}
// the tool's own words, without the folders it and the file happen to live in
const tidy = s => String(s).replace(/(^|\s)\/[^\s:]*\/([\w.+-]+)(?=[:\s]|$)/gm, '$1$2').replace(/\u0000/g, '').trim();

export function proofBench(el, ww) {
  const { h, api } = ww;
  let lang = 'c', want = null;
  const wantEl = h('pre', { class: 'keys-out' }), gotEl = h('pre', { class: 'keys-out' }), saidEl = h('pre', { class: 'keys-out said' });
  const verdict = h('div', { class: 'keys-hint' });
  const tool = () => ({ c: 'clang', lua: 'LuaJIT', tal: 'uxnasm' }[lang] || lang);
  const saidTitle = h('div', { class: 'panel-title' });
  el.replaceChildren(h('div', { class: 'keys-proof' },
    h('div', { class: 'panel-title' }, 'it should print'), wantEl,
    h('div', { class: 'panel-title' }, 'it printed'), gotEl, verdict,
    saidTitle, saidEl));
  function show(r) {
    wantEl.textContent = want == null ? '' : vis(want);
    gotEl.textContent = r ? (r.stdout ? vis(r.stdout) : r.ok ? '(nothing)' : '(it never ran)') : '(run it: ⌘↩)';
    gotEl.classList.toggle('bad', !!r && want != null && r.stdout !== want);
    saidTitle.textContent = `what ${tool()} said`;
    saidEl.textContent = r ? (r.said || 'nothing') : '';
    verdict.textContent = !r ? '' : !r.ok ? 'It stopped before it could print. Read the first complaint: it names a line.'
      : want != null && r.stdout !== want ? 'It ran, and nobody complained: this slip is yours to find.' : 'The same, to the last character.';
  }
  show(null);
  return {
    step(s) { lang = (s && s.lang) || 'c'; want = s && s.proof ? s.proof.want : null; show(null); },
    async run(code, s) {
      if (s && s.lang) lang = s.lang;
      if (s && s.proof) want = s.proof.want;
      const r = await runTool(api, lang, code);
      show(r);
      return { ok: r.ok, stdout: r.stdout, output: r.stdout.replace(/\s+$/, ''), error: r.error, line: r.line, said: r.said, code, missing: /isn't installed/.test(r.said) ? [{ c: 'clang', lua: 'LuaJIT', tal: 'uxn' }[lang]] : undefined };
    },
    stop() {}, destroy() {},
  };
}

// ------------------------------------------------------------------ golf: the same edit in fewer keys

/** the text of an editor, the way golf compares it: no spaces at line ends, no empty lines */
export const neat = text => String(text == null ? '' : text).split('\n').map(l => l.replace(/\s+$/, '')).filter(l => l).join('\n');

export function golfBench(el, ww) {
  const { h } = ww;
  let keys = 0, g = null, theStep = null;
  const count = h('div', { class: 'keys-big' }), par = h('div', { class: 'keys-hint' });
  const targetEl = h('pre', { class: 'keys-out' });
  const cheat = h('table', { class: 'keys-cheat' });
  const again = h('button', { class: 'btn ghost small', onclick: () => {
    const ta = document.querySelector('.lesson .ed-text');
    if (ta && theStep && theStep.code != null) { ta.value = theStep.code; ta.dispatchEvent(new Event('input')); ta.focus(); ta.setSelectionRange(0, 0); }
    keys = 0; draw();
  } }, 'start over');
  el.replaceChildren(h('div', { class: 'keys-proof' },
    h('div', { class: 'keys-top' }, h('div', {}, h('div', { class: 'panel-title' }, 'keys pressed'), count), again), par,
    h('div', { class: 'panel-title' }, 'make it read'), targetEl,
    h('div', { class: 'panel-title' }, 'keys for this one'), cheat));
  function draw() {
    count.textContent = String(keys);
    par.textContent = g ? `a practised hand: ${g.par} keys. This step passes at ${g.budget} or fewer (clicks and drags are free, and so is ⌘↩).` : '';
    targetEl.textContent = g ? g.target : '';
    cheat.replaceChildren(...((g && g.keys) || []).map(([k, what]) => h('tr', {}, h('td', {}, h('kbd', {}, k)), h('td', {}, what))));
  }
  // every key that lands in the lesson's editor counts (holding a modifier isn't a key; running is free)
  const onKey = e => {
    const t = e.target;
    if (!t || !t.classList || !t.classList.contains('ed-text')) return;
    if (['Shift', 'Meta', 'Alt', 'Control', 'CapsLock'].includes(e.key)) return;
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') return;
    keys++; draw();
  };
  document.addEventListener('keydown', onKey, true);
  draw();
  return {
    step(s) { theStep = s || null; g = (s && s.golf) || null; keys = 0; draw(); },
    async run(code) { return { ok: true, code, keys, output: `${keys} keys` }; },
    stop() {}, destroy() { document.removeEventListener('keydown', onKey, true); },
  };
}

// ------------------------------------------------------------------ argv: the list a program really gets

export function argvBench(el, ww) {
  const { h } = ww;
  const out = h('div', { class: 'keys-argv' });
  el.replaceChildren(h('div', { class: 'keys-proof' }, h('div', { class: 'panel-title' }, 'what each program gets'), out,
    h('div', { class: 'keys-hint' }, 'One box is one argument. Quotes and the spaces between words are gone by now: the shell used them up. A dashed box is one the shell rewrites first.')));
  const NOTE = { glob: 'a pattern: the shell swaps in the file names that match, before the program starts',
    var: 'a variable: the shell pastes its value in', home: '~ becomes your home folder', cmd: 'another command runs first, and what it prints is pasted in' };
  const JOIN = { '|': 'its output is the next one\'s input', '&&': 'then, only if that worked', '||': 'then, only if that failed', ';': 'then', '&': 'in the background, and' };
  function show(cmds) {
    out.replaceChildren(...(cmds.length ? cmds : []).map(c => h('div', { class: 'keys-cmd' },
      h('div', { class: 'keys-src' }, c.src.trim()),
      !c.ok ? h('div', { class: 'keys-notyet' }, c.error) : c.stages.flatMap((st, k) => [
        h('div', { class: 'keys-args' }, st.words.map((w, n) => h('span', { class: 'keys-arg' + (w.expands ? ' exp' : ''), title: w.expands ? NOTE[w.expands] : '' },
          h('small', {}, n), w.text === '' ? h('i', {}, 'empty') : w.text))),
        ...st.words.filter(w => w.expands).map(w => h('div', { class: 'keys-hint' }, `${w.text}: ${NOTE[w.expands]}`)),
        ...st.redirects.map(r => h('div', { class: 'keys-hint' }, r.op === '>&' ? `stream ${r.fd} goes wherever stream ${r.target} goes` :
          r.op === '<' ? `its input comes from the file ${r.target}` : `stream ${r.fd} (${r.fd === 2 ? 'errors' : 'output'}) ${r.op === '>>' ? 'is added to the end of' : 'is written over'} the file ${r.target}`)),
        c.joins[k] ? h('div', { class: 'keys-join' }, c.joins[k] + '  ' + (JOIN[c.joins[k]] || '')) : null]))));
    if (!cmds.length) out.textContent = 'type a command line, then run (⌘↩)';
  }
  show([]);
  return {
    async run(code) {
      const cmds = parseScript(code);
      show(cmds);
      const bad = cmds.find(c => !c.ok);
      return { ok: !bad, cmds, code, error: bad ? `line ${bad.line}: ${bad.error}` : undefined, line: bad ? bad.line : undefined,
        output: cmds.filter(c => c.ok).map(c => c.stages.map((s, k) => '[' + s.argv.join('] [') + ']' + (c.joins[k] ? '  ' + c.joins[k] + '  ' : '')).join('')).join('\n') };
    },
    stop() {}, destroy() {},
  };
}
