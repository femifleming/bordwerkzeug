// Phase 7: how fast typing is in a long note. Types into a 20,000-word note with misspellings, then pastes a long
// piece, and measures input to the next painted frame, the longest stall of the page, and the longest stall of the
// shell (a message that the Mac side has to answer on its main thread). Numbers go to the log; a few limits fail it.
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const frame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));

export async function perf({ S, E, C, Shell, command, call, flush }, { ok, section }) {
  const fr = await call('sys.frame').catch(() => null);
  if (fr) ok('no title bar: the page fills the window, no buttons', fr.web === fr.window && fr.buttons, JSON.stringify(fr));

  const T0 = performance.now(), step = (m) => call('sys.log', { msg: `perf ${(performance.now() - T0).toFixed(0)} ms: ${m}` }).catch(() => {});
  section('perf');
  const words = 'the residency offers time and space for artists who work with sound recieve teh studio and a modest fee each month'.split(' ');
  let body = '';
  for (let p = 0; p < 400; p++) {
    let para = '';
    for (let w = 0; w < 50; w++) para += words[(p * 7 + w * 3) % words.length] + (w % 12 === 11 ? '. ' : ' ');
    body += para.trim() + '\n\n';
  }
  // run on a copy of real data, the longest note is used as it is
  const long = [...S.notes.values()].filter((n) => !n.trashed && n.mode !== 'code').sort((a, b) => b.body.length - a.body.length)[0];
  if (long && long.body.length > 20000) { Shell.selectNote(long.id); body = long.body; step(`real note of ${body.length} letters`); }
  else { command('newNote'); await sleep(300); E.setText(body); step('made-up note'); }
  await sleep(300);
  await C.runCheck({ announce: false });
  step('checked');
  await sleep(2000);

  // the page: a timer every 10 ms, the gap over 10 ms is a stall. The shell: a round trip every 50 ms.
  let pageMax = 0, shellMax = 0, last = performance.now(), live = true;
  const beat = setInterval(() => { const t = performance.now(); pageMax = Math.max(pageMax, t - last - 10); last = t; }, 10);
  (async () => { while (live) { const t = performance.now(); await call('sys.ping').catch(() => {}); shellMax = Math.max(shellMax, performance.now() - t); await sleep(50); } })();
  const reset = () => { pageMax = 0; shellMax = 0; last = performance.now(); };

  E.focus();
  E.setSel(Math.floor(body.length / 2));
  const lat = [];
  reset();
  for (const ch of 'and a new sentence with a mistake in it teh end ') {
    const t = performance.now();
    document.execCommand('insertText', false, ch);
    const sync = performance.now() - t;
    await frame();
    lat.push(performance.now() - t);
    if (lat.length <= 2) step(`key ${lat[lat.length - 1].toFixed(0)} ms (script ${sync.toFixed(0)} ms), ranges painted ${[...CSS.highlights.values()].reduce((a, h) => a + h.size, 0)}`);
    await sleep(60);
  }
  step('typed');
  const typePage = pageMax, typeShell = shellMax;
  reset();
  await sleep(3500);                       // the pause after typing: the live check runs now
  const pausePage = pageMax, pauseShell = shellMax;

  reset();
  let t1 = performance.now();
  const r = await call('ling.check', { text: E.ed.text, language: 'auto', grammar: true });
  const checkMs = performance.now() - t1, checkShell = shellMax, checkPage = pageMax;
  step(`system check ${checkMs.toFixed(0)} ms, shell held ${checkShell.toFixed(0)} ms, ${r.issues.length} marks, ${r.issues.filter((i) => i.fixes.length).length} with fixes`);

  const piece = body.slice(0, 60000);
  const before = E.ed.text.length;
  reset();
  const t0 = performance.now();
  document.execCommand('insertText', false, piece);
  await frame();
  step(`pasted: wanted ${before + piece.length} textarea ${E.ed.ta.value.length} text ${E.ed.text.length} copy ${document.getElementById('mirror').textContent.length - 1}`);
  const pasteMs = performance.now() - t0;
  await sleep(3500);
  step(`later: textarea ${E.ed.ta.value.length} text ${E.ed.text.length} copy ${document.getElementById('mirror').textContent.length - 1}`);
  const pastePage = pageMax, pasteShell = shellMax;
  ok('the whole paste landed', E.ed.text.length === before + piece.length, `${E.ed.text.length - before} of ${piece.length}`);
  const id = E.ed.ta && S.ui.noteId, want = E.ed.text;
  await flush();
  const disk = ((await call('store.load')).notes || []).find((n) => n.id === id);
  ok('and it is on disk, whole', !!disk && disk.body === want, disk ? `${disk.body.length} of ${want.length}` : 'no note');
  live = false; clearInterval(beat);

  // the copy underneath is in pieces: after random edits across them it must still be the text, letter for letter
  const mirror = document.getElementById('mirror');
  let same = mirror.textContent === E.ed.text + '\u200b';
  const pieces = mirror.childNodes.length;
  let seed = 7;
  const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  for (let k = 0; k < 300 && same; k++) {
    const t = E.ed.text, a = rnd(t.length + 1), del = rnd(k % 10 === 0 ? 9000 : 12), ins = ['', 'x', 'ab c', '\n', 'word '.repeat(rnd(900))][rnd(5)];
    E.ed.ta.setRangeText(ins, a, Math.min(t.length, a + del));
    E.ed.ta.dispatchEvent(new InputEvent('input', { inputType: 'insertReplacementText' }));
    const x = rnd(E.ed.text.length), l = Math.min(rnd(300), E.ed.text.length - x);
    if (mirror.textContent !== E.ed.text + '\u200b') step(`edit ${k} at ${a} del ${del} ins ${ins.length}: copy ${mirror.textContent.length - 1} text ${E.ed.text.length}`);
    same = mirror.textContent === E.ed.text + '\u200b' && E.range(x, l).toString() === E.ed.text.substr(x, l);
  }
  ok('the copy underneath stays the text through 300 edits', same, `pieces ${pieces}`);
  ok('the copy is in pieces', pieces > 20, `${pieces}`);

  lat.sort((a, b) => a - b);
  const med = lat[lat.length >> 1], p95 = lat[Math.floor(lat.length * 0.95)];
  const line = `typing median ${med.toFixed(1)} ms p95 ${p95.toFixed(1)} ms; stalls typing page ${typePage.toFixed(0)} shell ${typeShell.toFixed(0)}; after pause page ${pausePage.toFixed(0)} shell ${pauseShell.toFixed(0)}; system check ${checkMs.toFixed(0)} ms shell ${checkShell.toFixed(0)} page ${checkPage.toFixed(0)}; paste ${pasteMs.toFixed(0)} ms, then page ${pastePage.toFixed(0)} shell ${pasteShell.toFixed(0)}; issues ${C.allIssues().length}`;
  ok('PERF ' + line, true);
  console.log('PERF', line);
  ok('typing stays under a frame or two (p95 < 50 ms)', p95 < 50, `p95 ${p95.toFixed(1)}`);
  ok('the pause check never holds the shell for long (< 150 ms)', pauseShell < 150 && checkShell < 150, `${pauseShell.toFixed(0)} / ${checkShell.toFixed(0)} ms`);
}

// Phase 8: the everyday steps in a library of many notes. Each step is timed from the call to the next painted frame,
// and the page is watched for a second after it, because what was put off is felt there. Uses the notes of the data
// folder (a copy of real data), and makes up 1200 when there are few.
export async function steps({ S, E, Shell, Planner, command, call }, { ok, $, setInput }) {
  const words = 'the residency offers time and space for artists who work with sound near water and a modest fee each month'.split(' ');
  if (S.notes.size < 300) {
    const nb = S.lib.notebooks.find((n) => n.kind === 'notebook') || S.lib.notebooks[0];
    for (let k = 0; k < 1200; k++) {
      const body = Array.from({ length: k % 40 === 0 ? 6000 : 500 }, (_, w) => words[(k * 7 + w * 3) % words.length] + (w % 12 === 11 ? '.\n' : '')).join(' ');
      S.notes.set('made' + k, { ...[...S.notes.values()][0], id: 'made' + k, notebookId: nb.id, title: 'note ' + k, body, modified: Date.now() - k * 6e7, tags: [] });
    }
  }
  command('page:write'); Shell.select('all'); await sleep(1500);
  let last = performance.now(), stall = 0;
  const beat = setInterval(() => { const t = performance.now(); stall = Math.max(stall, t - last - 10); last = t; }, 10);
  const out = {};
  const time = async (name, fn, settle = 1000) => {
    stall = 0; last = performance.now();
    const t = performance.now(); fn(); const script = performance.now() - t;
    await frame(); const shown = performance.now() - t;
    stall = 0; last = performance.now(); await sleep(settle);
    (out[name] ||= []).push([script, shown, stall]);
  };
  const ids = Shell.visibleNotes().filter((n) => n.mode !== 'code').map((n) => n.id);
  for (let k = 1; k <= 12; k++) await time('switch note', () => Shell.selectNote(ids[k * 3]));
  for (const q of ['r', 're', 'res', 'resi', 'resid', '']) await time('search', () => setInput($('#search'), q), 400);
  for (const p of ['planner', 'board', 'dossier', 'review', 'setup', 'organise', 'ask', 'write']) for (let k = 0; k < 3; k++) { await time('page ' + p, () => command('page:' + p), 900); command('page:write'); await sleep(300); }
  command('page:planner'); await sleep(900);
  for (const v of ['month', 'agenda', 'sky', 'timeline']) await time('planner ' + v, () => Planner.showView(v));
  for (let k = 0; k < 6; k++) await time('planner zoom', () => $('#pl-zoomin').click(), 400);
  command('page:write');
  Shell.selectNote(ids[0]); await sleep(1500); E.focus(); E.setSel(E.ed.text.length);
  for (const ch of 'and a new sentence here ') await time('type', () => document.execCommand('insertText', false, ch), 120);
  await time('pause after typing', () => {}, 4000);
  await time('undo all', () => { while (E.undo()); }, 1500);
  clearInterval(beat);
  const top = (n, i) => Math.max(...out[n].map((x) => x[i])), mid = (n, i) => out[n].map((x) => x[i]).sort((a, b) => a - b)[out[n].length >> 1];
  for (const n of Object.keys(out)) ok(`STEP ${n}: script ${mid(n, 0).toFixed(0)} (most ${top(n, 0).toFixed(0)}), shown ${mid(n, 1).toFixed(0)} (most ${top(n, 1).toFixed(0)}), stall after ${mid(n, 2).toFixed(0)} (most ${top(n, 2).toFixed(0)}) ms`, true);
  // wide enough for an old or busy Mac; the worst this is here to catch took 1700 ms
  for (const n of Object.keys(out)) ok(`${n} is on the screen within a second`, mid(n, 1) < 1000, mid(n, 1).toFixed(0) + ' ms');
  return { mid, top };
}
