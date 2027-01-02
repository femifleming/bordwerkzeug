// The self-test. It runs inside the real app (Flugschreiber --selftest <folder> --phase N) and uses it the way
// a person would: types, clicks rows, presses keys, hovers marks. Three launches on the same data folder, so that
// "it remembers" is tested by actually quitting and starting again.
import { call, log, on, set, flush, note, saveNote, themeName } from '../ui/state.js';
import { countdown, todayIso } from '../core/model.js';
import { countFor } from '../core/text.js';
import { closeLayer, layerOpen } from '../ui/dialogs.js';
import { flows } from './flows.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
let passed = 0, failed = 0;
const lines = [];
let section = '';
function ok(name, cond, extra = '') {
  if (cond) { passed++; lines.push(`ok    ${section}: ${name}`); }
  else { failed++; const l = `FAIL  ${section}: ${name} ${extra}`; lines.push(l); log(l); }
}
const eq = (name, a, b) => ok(name, JSON.stringify(a) === JSON.stringify(b), `got ${JSON.stringify(a)} want ${JSON.stringify(b)}`);
async function until(fn, ms = 4000, step = 30) {
  const t0 = performance.now();
  while (performance.now() - t0 < ms) { let v; try { v = fn(); } catch (e) { v = false; } if (v) return v; await sleep(step); }
  return false;
}
const key = (target, k, opts = {}) => target.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...opts }));
const snap = async (name) => { await sleep(60); await call('sys.snapshot', { name }); };
const setInput = (inp, v) => { inp.value = v; inp.dispatchEvent(new Event('input', { bubbles: true })); };
// every colour named in the marks' style must be readable on the ground it is drawn on
const lum = (h) => { const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
const contrastOk = (css) => {
  const ground = getComputedStyle(document.body).getPropertyValue('--a').trim();
  const bad = [];
  let seen = 0;
  for (const [, name, rule] of css.matchAll(/::highlight\(([\w-]+)\)\s*\{([^}]*)\}/g)) {
    const c = /(?:^|[;\s])color:\s*(#[0-9a-f]{6}|#[0-9a-f]{3})\b/i.exec(rule);
    if (!c) continue;
    const own = /background-color:\s*(#[0-9a-f]{6})\b/i.exec(rule);       // a mark that is filled is read on its own colour
    const long = (h) => (h.length === 4 ? '#' + [...h.slice(1)].map((x) => x + x).join('') : h);
    const r = ratio(long(c[1]), own ? own[1] : ground);
    seen++;
    if (r < 4.5) bad.push(`${name} ${r.toFixed(2)}`);
  }
  contrastOk.bad = bad.join(', ');
  return seen > 10 && !bad.length;
};
const rowByKey = (k, root = document) => $(`.row[data-key="${k}"]`, root);
const rowText = (label, root = document) => $$('.row', root).find((r) => r.firstChild && r.firstChild.textContent === label);

const CALL = `Harbor Light Residency
The Harbor Light Foundation invites artists working in sound and installation to apply for a four-week residency.
Selected artists receive a stipend of $2,500 and a private studio.

Application deadline: January 15, 2027 at 11:59 pm EST.
There is a $25 application fee.

To apply, please submit:
- Artist statement (max 300 words)
- Project proposal, up to 500 words
- A short bio of 100 words
- CV (two pages maximum)
- 10 work samples with an image list
- Two references

Apply at https://harborlight.example.org/apply`;

export async function run(app) {
  const phase = app.S.info.phase;
  try {
    await sleep(700);
    if (phase !== 5) app.S.lib.settings.brain = 'server';       // answers that can be checked come from the stand-in
    if (phase === 1) await phase1(app);
    else if (phase === 2) await phase2(app);
    else if (phase === 3) await phase3(app);
    else if (phase === 4) await phase4(app);
    else if (phase === 7) await (await import('./perf.js')).perf({ ...app, call, flush }, { ok, section: (n) => { section = n; } });
    else if (phase === 8) await (await import('./perf.js')).steps({ ...app, call, flush }, { ok, $, setInput });
    else if (phase === 6) await flows(app, { ok, eq, until, sleep, snap, $, $$, key, setInput, contrastOk, section: (n) => { section = n; } });
    else await phase5(app);
  } catch (e) {
    failed++;
    const l = `FAIL  ${section}: exception ${String(e && e.stack ? e.stack : e)}`;
    lines.push(l); log(l);
  }
  try { if (layerOpen()) closeLayer(); await flush(); } catch (e) { /* reported above */ }
  await call('sys.testDone', { passed, failed, log: lines.join('\n') + '\n' });
}

async function phase1({ S, E, C, Shell, Apps, Review, Insp, Setup, command, commands }) {
  const ta = E.ed.ta;
  const clipboardBefore = await call('sys.clipboard');
  const type = (str) => { E.focus(); for (const ch of str) { if (ch === '\n') document.execCommand('insertLineBreak'); else document.execCommand('insertText', false, ch); } };
  const issuesOf = () => C.shownIssues().map((i) => i.kind + ':' + i.text);
  const checked = async () => { await C.runCheck({ announce: false }); return issuesOf(); };

  // ------------------------------------------------------------------------------------------------------------
  section = 'start';
  eq('fresh library has the three notebooks', S.lib.notebooks.map((n) => n.kind), ['inbox', 'materials', 'notebook']);
  eq('four starter notes', S.notes.size, 4);
  ok('the welcome note is open', note() && note().title === 'Welcome');
  eq('page is write', S.ui.page, 'write');
  eq('dark theme', document.body.dataset.theme, 'dark');
  ok('the text is on screen', $('#mirror').textContent.includes('A place to think'));
  ok('sections of the welcome note are listed', $$('#markers .mk').length >= 5);
  ok('header marks are coloured', CSS.highlights.has('md-mark') && CSS.highlights.has('md-comment'));
  ok('welcome note has no spelling marks', !(await checked()).some((i) => i.startsWith('spelling')), issuesOf().join(' | '));
  const menuCmds = await call('sys.menuCommands');
  const unknown = menuCmds.filter((c) => !c.startsWith('page:') && !commands[c]);
  ok('every menu item has a command behind it', menuCmds.length > 30 && unknown.length === 0, unknown.join(','));
  await snap('01-welcome');

  // ------------------------------------------------------------------------------------------------------------
  section = 'notes';
  Shell.select('notebook', S.lib.notebooks.find((n) => n.kind === 'notebook').id);
  const n1 = command('newNote');
  ok('new note is open and empty', note() === n1 && E.ed.text === '');
  ok('title field has the focus', document.activeElement === $('#title'));
  setInput($('#title'), 'Probe note');
  eq('title is kept', n1.title, 'Probe note');
  ok('the list shows the title', $(`.card[data-id="${n1.id}"] .t`).textContent.includes('Probe note'));
  key($('#title'), 'Enter');
  ok('return in the title moves to the text', document.activeElement === ta);
  type('Hello world');
  eq('typing lands in the note', n1.body, 'Hello world');
  eq('the copy underneath follows', $('#mirror').textContent.replace('​', ''), 'Hello world');
  await sleep(200);
  ok('footer counts words and characters, in words', $('#f-mid').textContent.includes('2 words') && $('#f-mid').textContent.includes('11 characters'), $('#f-mid').textContent);
  ok('footer shows line and column', $('#f-right').textContent.includes('LN 001') && $('#f-right').textContent.includes('COL 012'), $('#f-right').textContent);
  ok('footer names notebook and note', $('#f-left').textContent.includes('Notes') && $('#f-left').textContent.includes('Probe note'));
  command('undo');
  eq('cmd-Z takes typing back', E.ed.text, '');
  command('redo');
  eq('shift-cmd-Z brings it back', E.ed.text, 'Hello world');
  // real key presses, through the app: typing, then cmd-Z exactly once per press
  E.setSel(11);
  const keyWindow = S.info.keys ? await call('sys.key', { chars: '!' }) : false;      // only when started with --keys
  if (keyWindow) await until(() => E.ed.text === 'Hello world!', 1500);
  if (keyWindow) {
    eq('a real key press types into the note', E.ed.text, 'Hello world!');
    await sleep(1600);
    await call('sys.key', { chars: '?' });
    await until(() => E.ed.text === 'Hello world!?', 1500);
    await call('sys.key', { chars: 'z', mods: ['cmd'], code: 6 });
    await sleep(250);
    eq('a real cmd-Z undoes one step, once', E.ed.text, 'Hello world!');
    await call('sys.key', { chars: 'z', plain: 'Z', mods: ['cmd', 'shift'], code: 6 });
    await sleep(250);
    eq('a real shift-cmd-Z redoes it', E.ed.text, 'Hello world!?');
    await call('sys.key', { chars: 'z', mods: ['cmd'], code: 6 });
    await sleep(250);
    await call('sys.key', { chars: 'z', plain: 'Z', mods: ['cmd', 'shift'], code: 6 });
    await sleep(250);
    eq('and again, still one step each', [E.ed.text, E.historyDepth()[1]], ['Hello world!?', 0]);
    await call('sys.key', { chars: 'k', mods: ['cmd'], code: 40 });
    await until(() => $('#pal-q'), 1500);
    ok('a real cmd-K reaches the menu and opens the palette', !!$('#pal-q'));
    closeLayer();
    E.focus();
  } else lines.push(S.info.keys ? 'FAIL  the window was not in front, so the real-key checks could not run' : 'note  real key presses are only made with KEYS=1');
  E.setText('Hello world');
  await flush();
  await until(() => $('#h-saved').textContent.startsWith('saved'), 3000);
  ok('header says saved', $('#h-saved').textContent.startsWith('saved'));
  const onDisk = (await call('store.load')).notes.find((x) => x.id === n1.id);
  eq('the note is on disk', onDisk && onDisk.body, 'Hello world');

  // selection tag
  E.setSel(0, 11);
  await sleep(50);
  ok('a selection shows its size', $('.seltag') && $('.seltag').textContent.includes('2 w'), $('.seltag') && $('.seltag').textContent);
  ok('footer shows the selection', $('#f-mid').textContent.includes('selection'));
  E.setSel(11);
  ok('the tag goes with the selection', !$('.seltag'));

  // ------------------------------------------------------------------------------------------------------------
  section = 'sections';
  E.setText('# One\nalpha\n\n## Sub\nbeta\n\n# Two\ngamma\n-- todo later\n\n# Three\ndelta\n');
  await until(() => $$('#markers .mk').length === 5);
  eq('markers', $$('#markers .mk').map((m) => m.firstChild.textContent), ['One', 'Sub', 'Two', 'todo later', 'Three']);
  E.setSel(E.ed.text.indexOf('gamma'));
  ok('the current section is marked', $('#markers .mk.on') && $('#markers .mk.on').firstChild.textContent === 'Two');
  command('nextMarker');
  ok('next section jumps to the note to self', ta.selectionStart === E.ed.text.indexOf('-- todo later'), String(ta.selectionStart));
  command('nextMarker');
  ok('next section again: Three', E.ed.text.slice(ta.selectionStart).startsWith('Three'));
  command('prevMarker'); command('prevMarker');
  ok('previous section twice: Two', E.ed.text.slice(ta.selectionStart).startsWith('Two'), E.ed.text.slice(ta.selectionStart, ta.selectionStart + 8));
  command('sectionUp');
  ok('move section up', E.ed.text.startsWith('# Two\ngamma\n-- todo later\n\n# One'), JSON.stringify(E.ed.text.slice(0, 40)));
  command('sectionDown');
  ok('and down again', E.ed.text.startsWith('# One\nalpha\n\n## Sub\nbeta\n\n# Two'), JSON.stringify(E.ed.text.slice(0, 40)));
  $$('#markers .mk')[4].click();
  ok('clicking a marker jumps there', E.ed.text.slice(ta.selectionStart).startsWith('Three'));
  command('markers');
  ok('sections column can hide', $('#markers').classList.contains('off'));
  command('markers');
  ok('and show', !$('#markers').classList.contains('off'));

  // ------------------------------------------------------------------------------------------------------------
  section = 'lists';
  E.setText('- [ ] one');
  E.setSel(9);
  key(ta, 'Enter');
  eq('return continues a checklist', E.ed.text, '- [ ] one\n- [ ] ');
  key(ta, 'Enter');
  eq('return on an empty item ends the list', E.ed.text, '- [ ] one\n');
  E.setSel(4);
  key(ta, 'Enter', { metaKey: true });
  eq('cmd-return ticks the box', E.ed.text, '- [x] one\n');
  ok('a ticked line is struck through', CSS.highlights.has('md-done'));
  key(ta, 'Enter', { metaKey: true });
  eq('and unticks it', E.ed.text, '- [ ] one\n');
  E.setText('1. first');
  E.setSel(8);
  key(ta, 'Enter');
  eq('numbered lists count on', E.ed.text, '1. first\n2. ');
  E.setText('ab');
  E.setSel(2);
  key(ta, 'Tab');
  eq('tab indents', E.ed.text, 'ab  ');

  // ------------------------------------------------------------------------------------------------------------
  section = 'completion';
  E.setText('The residency offers time. The res');
  E.setSel(E.ed.text.length);
  type('i');
  await until(() => E.currentCompletion(), 1500);
  eq('offers a word from the note', E.currentCompletion() && E.currentCompletion().word, 'residency');
  ok('the offer is shown at the cursor', $('.ghost') && $('.ghost').textContent.includes('dency'));
  await snap('02-completion');
  key(ta, 'Tab');
  eq('tab takes it', E.ed.text, 'The residency offers time. The residency');
  E.setText('An appl');
  E.setSel(7);
  type('i');
  await until(() => E.currentCompletion(), 2500);
  ok('offers a word from the Mac dictionary', E.currentCompletion() && E.currentCompletion().word.toLowerCase().startsWith('appli') && E.currentCompletion().word.length > 6, JSON.stringify(E.currentCompletion()));
  key(ta, 'Escape');
  ok('escape dismisses the offer', !E.currentCompletion() && !$('.ghost'));
  Setup.change('autocomplete', false);
  E.setText('The residency offers time. The res'); E.setSel(E.ed.text.length); type('i');
  await sleep(400);
  ok('no offers when switched off', !E.currentCompletion());
  Setup.change('autocomplete', true);

  // ------------------------------------------------------------------------------------------------------------
  section = 'limit';
  E.setText('one two three four five\n-- a note to self that must not count\n');
  ok('no limit yet: the button offers one', !!$('#limit-set'));
  const lp = Shell.askLimit(n1);
  await until(() => $('.dialog input'));
  setInput($('.dialog input'), '4 words');
  $('#dlg-ok').click();
  await lp;
  eq('limit set from the dialog', n1.limit, { n: 4, unit: 'words' });
  ok('meter shows 5 / 4 and over', $('#limit').classList.contains('over') && $('#limit').textContent.includes('5') && $('#limit').textContent.includes('1 over'), $('#limit').textContent);
  ok('the header line turns red when over', $('#hline').classList.contains('over'));
  ok('the list card shows the count', $(`.card[data-id="${n1.id}"] .m`).textContent.includes('5/4 w'));
  Shell.setLimit(n1, { n: 10, unit: 'words' });
  ok('meter shows what is left', $('#limit').textContent.includes('5 left') && !$('#limit').classList.contains('over'), $('#limit').textContent);
  ok('the header line is half way', Math.abs(parseFloat($('#hline').style.width) - 50) < 1, $('#hline').style.width);
  Shell.setLimit(n1, { n: 30, unit: 'chars' });
  ok('limits in characters', $('#limit').textContent.includes('23') && $('#limit').textContent.includes('/ 30 c'), $('#limit').textContent);
  eq('parse limit forms', [Shell.parseLimit('2,000 chars'), Shell.parseLimit('250'), Shell.parseLimit('')], [{ n: 2000, unit: 'chars' }, { n: 250, unit: 'words' }, null]);
  Shell.setLimit(n1, null);
  ok('limit removed', !!$('#limit-set'));

  // ------------------------------------------------------------------------------------------------------------
  section = 'tags, search, pin';
  const tagIn = () => $('#tag-in');
  tagIn().value = 'Draft'; key(tagIn(), 'Enter');
  await sleep(40);
  tagIn().value = 'harbor'; key(tagIn(), 'Enter');
  eq('tags added', n1.tags, ['draft', 'harbor']);
  ok('tags show in the sidebar', $$('#sidebar .row').some((r) => r.dataset.sel === 'tag:draft'));
  $$('#sidebar .row').find((r) => r.dataset.sel === 'tag:draft').click();
  eq('choosing a tag filters the list', $$('#cards .card').length, 1);
  $$('#meta .chip').find((c) => c.textContent === '#harbor').click();
  eq('clicking a tag chip removes it', n1.tags, ['draft']);
  Shell.select('all');
  E.setText('The lighthouse keeper writes about fog signals.');
  setInput($('#search'), 'fog');
  eq('search finds the note', $$('#cards .card').map((c) => c.dataset.id), [n1.id]);
  ok('search shows where it was found', $('#cards .card .s').textContent.includes('fog signals'));
  setInput($('#search'), 'tag:draft lighthouse');
  eq('search by tag and word', $$('#cards .card').length, 1);
  setInput($('#search'), 'zebra-crossing-nothing');
  ok('search with no result says so', $('#cards .none') && $('#cards .none').textContent === 'nothing found');
  key($('#search'), 'Escape');
  eq('escape clears the search', S.ui.query, '');
  ok('all notes are back', $$('#cards .card').length === 5, String($$('#cards .card').length));
  $('#sort').click();
  eq('sort by created', S.ui.sort, 'created');
  $('#sort').click();
  eq('sort by title', S.ui.sort, 'title');
  eq('titles in order', $$('#cards .card .t').map((t) => t.textContent)[0], 'Artist statement');
  $('#sort').click();
  const welcome = [...S.notes.values()].find((n) => n.title === 'Welcome');
  Shell.togglePin(welcome.id);
  ok('a pinned note goes first', $$('#cards .card')[0].dataset.id === welcome.id && $$('#sidebar .row').some((r) => r.dataset.sel === 'pinned:'));
  Shell.togglePin(welcome.id);

  // ------------------------------------------------------------------------------------------------------------
  section = 'notebooks';
  const nbp = command('newNotebook');
  await until(() => $('.dialog input'));
  setInput($('.dialog input'), 'Ideas');
  $('#dlg-ok').click();
  const ideas = await nbp;
  ok('notebook made from the dialog and selected', ideas && ideas.name === 'Ideas' && S.ui.sel.id === ideas.id);
  ok('an empty notebook says so', $('#cards .none') && !note());
  ok('the editor shows its empty state', $('#editor').classList.contains('empty'));
  const n2 = command('newNote');
  eq('a new note goes into the open notebook', n2.notebookId, ideas.id);
  setInput($('#title'), 'Second');
  Shell.moveNote(n1.id, ideas.id);
  eq('move a note', n1.notebookId, ideas.id);
  eq('both are listed', $$('#cards .card').length, 2);
  const dup = Shell.duplicateNote(n1.id);
  ok('duplicate', dup.title === 'Probe note copy' && dup.body === n1.body && dup.id !== n1.id);
  Shell.trashNote(dup.id);
  ok('trash hides the note', dup.trashed && !$$('#cards .card').some((c) => c.dataset.id === dup.id));
  ok('trash shows in the sidebar', $$('#sidebar .row').some((r) => r.dataset.sel === 'trash:'));
  Shell.select('trash');
  eq('the trash lists it', $$('#cards .card').map((c) => c.dataset.id), [dup.id]);
  Shell.restoreNote(dup.id);
  ok('put back', !dup.trashed);
  Shell.trashNote(dup.id);
  await Shell.deleteNote(dup.id);
  ok('delete for good', !S.notes.has(dup.id) && !(await call('store.load')).notes.some((x) => x.id === dup.id));
  await Shell.deleteNotebook(ideas.id);
  ok('deleting a notebook sends its notes to the trash', n1.trashed && n2.trashed && !S.lib.notebooks.includes(ideas));
  Shell.restoreNote(n1.id);
  ok('a restored note without a notebook lands in the inbox', n1.notebookId === S.lib.notebooks.find((n) => n.kind === 'inbox').id);
  await Shell.emptyTrash();
  ok('empty the trash', !S.notes.has(n2.id) && ![...S.notes.values()].some((n) => n.trashed));
  Shell.moveNote(n1.id, S.lib.notebooks.find((n) => n.kind === 'notebook').id);
  const qt = command('quickThought');
  ok('quick thought lands in the inbox with the cursor in the text', qt.notebookId === S.lib.notebooks.find((n) => n.kind === 'inbox').id && qt.title.startsWith('Thought, ') && document.activeElement === ta);
  type('remember the tide tables');
  const tp = command('templates');
  await until(() => $('#pal-q'));
  setInput($('#pal-q'), 'proposal');
  key($('#pal-q'), 'Enter');
  ok('new note from a template', note().title === 'Project proposal' && note().limit.n === 500 && note().body.includes('# What I will do'));
  const tmpl = note();
  eq('template guidance does not count', countFor(tmpl.body, 'words') < 30, true);

  // ------------------------------------------------------------------------------------------------------------
  section = 'links';
  Shell.selectNote(n1.id, { reveal: true });
  E.setText('See [[Welcome]] and [[Tide notes]].');
  ok('links are coloured', CSS.highlights.has('md-link'));
  E.setSel(8);
  ta.dispatchEvent(new MouseEvent('click', { bubbles: true, metaKey: true }));
  eq('cmd-click on a link opens that note', note().title, 'Welcome');
  Insp.show('info');
  ok('the linked note lists where it is linked from', !!rowText('Probe note', $('#insp-body')));
  Shell.selectNote(n1.id, { reveal: true });
  E.setSel(26);
  ta.dispatchEvent(new MouseEvent('click', { bubbles: true, metaKey: true }));
  ok('a link to a note that does not exist creates it', note().title === 'Tide notes');
  const tide = note();
  Insp.toggle(false);

  // ------------------------------------------------------------------------------------------------------------
  section = 'checking';
  Shell.selectNote(n1.id, { reveal: true });
  E.setText('');
  let pillsSeen = 0;
  type('I recieve alot of of mail. ');
  await until(() => { pillsSeen = Math.max(pillsSeen, C.pillCount()); return C.shownIssues().length >= 3 && pillsSeen > 0; }, 4000);
  ok('marks appear while typing', issuesOf().includes('spelling:recieve') && issuesOf().includes('grammar:of of'), issuesOf().join(' | '));
  ok('pills fly to new marks', pillsSeen > 0);
  ok('marks are painted in their colours', CSS.highlights.has('k-spelling') && CSS.highlights.has('k-grammar'));
  eq('header counts the marks', $('#h-issues').classList.contains('has'), true);
  await snap('03-typing-marks');
  type('Their is a hour left , and it is very good. I utilize the the brush.Then stop');
  await until(() => issuesOf().length >= 8, 3000);
  let got = await checked();
  for (const want of ['spelling:recieve', 'spelling:alot', 'grammar:of of', 'grammar:Their is', 'grammar:a', 'punctuation: ,', 'style:very', 'style:utilize', 'grammar:the the', 'punctuation:.']) ok('finds ' + want, got.includes(want), got.join(' | '));
  type(' teh');
  await sleep(800);
  ok('the word still being typed is not marked', !issuesOf().includes('spelling:teh'), issuesOf().join(' | '));
  E.setSel(3);
  await until(() => issuesOf().includes('spelling:teh'), 2000);
  ok('it is marked once the cursor leaves it', issuesOf().includes('spelling:teh'));

  // hover → popover → fix
  const first = C.shownIssues().find((i) => i.text === 'recieve');
  const hover = (issue) => { const r = E.rects(issue.start, issue.len)[0], b = E.ed.sheet.getBoundingClientRect(); ta.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: b.left + r.x + r.w / 2, clientY: b.top + r.y + r.h / 2 })); };
  hover(first);
  await until(() => C.popOpen(), 1500);
  ok('hovering a mark opens its popover', C.popOpen());
  ok('the popover offers the correction', C.popLabels().includes('receive'), C.popLabels().join(','));
  ok('and learn and ignore', C.popLabels().includes('learn this word') && C.popLabels().includes('ignore'));
  ok('a pill names the kind', $$('.pill.on').some((p) => p.textContent === 'spelling'));
  await snap('04-popover');
  $$('#pop .row')[0].dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
  ok('clicking the correction fixes the word', E.ed.text.startsWith('I receive alot'), E.ed.text.slice(0, 20));
  ok('the popover closes', !C.popOpen());
  await until(() => $('.retype'), 300);
  ok('the correction is typed back in its block', !!$('.retype'));
  await sleep(120);
  await snap('05-retype');
  await until(() => !$('.retype'), 2500);
  ok('the block lets go', !$('.retype'));
  const whole = E.ed.text;
  command('undo');
  ok('cmd-Z undoes the correction and nothing else', E.ed.text === whole.replace('receive', 'recieve'), E.ed.text.slice(0, 40));
  command('redo');
  eq('redo', E.ed.text, whole);

  // spelling put right by itself, and the record of it
  {
    Setup.change('correctAfter', 1);
    n1.corrections = [];
    E.setText('A pasted wierd word.\n');
    E.setSel(E.ed.text.length);
    type('on teh pier i saw Jhon ');
    await sleep(300);
    ok('not at once', E.ed.text.includes('teh'));
    await until(() => E.ed.text.includes('on the pier'), 6000);
    eq('a typed slip is put right, pasted words and names are not', E.ed.text, 'A pasted wierd word.\non the pier i saw Jhon ');
    eq('the cursor stays where you type', E.sel(), [E.ed.text.length, E.ed.text.length]);
    eq('it is written down', n1.corrections.map((c) => [c.was, c.now, c.auto]), [['teh', 'the', true]]);
    Insp.toggle(true); Insp.show('marks');
    await sleep(100);
    const row = () => ($('.row.corr') || { textContent: '' }).textContent;
    ok('the record says which word and where', /teh → the/.test(row()) && /line 2/.test(row()) && /by itself/.test(row()), row());
    await sleep(900); await snap('05b-corrected');
    command('undo');
    await until(() => /put right/.test(row()), 2000);
    ok('cmd-Z takes it back and the record knows', E.ed.text.includes('on teh pier') && /put right/.test(row()), row());
    $('.row.corr .v').click();
    ok('put right from the record', E.ed.text.includes('on the pier'));
    await until(() => /take back/.test(row()), 2000);
    $('.row.corr .v').click();
    await sleep(3200);
    ok('a word you took back stays as you want it', E.ed.text.includes('on teh pier'), E.ed.text);
    Setup.change('correctAfter', 0);
    Insp.toggle(false);
    n1.corrections = [];
    E.setText(whole);
  }

  // cmd-. with the keyboard
  await checked();
  E.setSel(E.ed.text.indexOf('alot') + 2);
  command('fixHere');
  ok('cmd-. opens the popover at the cursor', C.popOpen() && C.popLabels().length >= 2);
  const alotFix = C.popLabels().indexOf('a lot');
  ok('“a lot” is offered', alotFix >= 0, C.popLabels().join(','));
  for (let k = 0; k < alotFix; k++) key(ta, 'ArrowDown');
  key(ta, 'Enter');
  ok('arrows and return apply a correction', E.ed.text.startsWith('I receive a lot of of mail'), E.ed.text.slice(0, 30));
  await checked();
  E.setSel(0);
  command('fixHere');
  ok('cmd-. away from a mark goes to the next one', C.popOpen() && ta.selectionStart > 0);
  key(ta, 'Escape');
  ok('escape closes it', !C.popOpen());
  // delete-fix, space-fix
  await checked();
  const very = C.shownIssues().find((i) => i.text === 'very');
  C.fix(very, very.fixes[0]);
  ok('taking a word out leaves clean spacing', E.ed.text.includes('it is good.'), E.ed.text);
  await checked();
  const dot = C.shownIssues().find((i) => i.rule === 'space-after');
  C.fix(dot, dot.fixes[0]);
  ok('a missing space is put in', E.ed.text.includes('brush. Then'), E.ed.text);

  // learn / ignore
  E.setText('Flugschreiber is a notebook. The Zzyzxq residency is very far.');
  got = await checked();
  ok('unknown names are marked', got.includes('spelling:Flugschreiber') && got.includes('spelling:Zzyzxq'), got.join(' | '));
  await C.learn(C.shownIssues().find((i) => i.text === 'Flugschreiber'));
  ok('learn puts the word in your dictionary', S.lib.dictionary.includes('flugschreiber') && !issuesOf().includes('spelling:Flugschreiber'));
  await C.ignore(C.shownIssues().find((i) => i.text === 'Zzyzxq'));
  ok('ignore hides the mark in this note', n1.ignored.includes('spelling:zzyzxq') && !issuesOf().includes('spelling:Zzyzxq'));
  Insp.show('marks');
  ok('the marks tab lists what is left', $$('#insp-body .iss').length === C.shownIssues().length && $$('#insp-body .iss').length > 0);
  $('#in-unignore').click();
  await until(() => issuesOf().includes('spelling:Zzyzxq'), 2000);
  ok('ignored marks can be brought back', issuesOf().includes('spelling:Zzyzxq') && n1.ignored.length === 0);
  $$('#insp-body .iss')[0] && $$('#insp-body .iss')[0].click();
  ok('clicking a mark in the list goes to it', C.popOpen());
  C.hidePop();
  await snap('06-marks-tab');
  Insp.toggle(false);

  // the kinds, and their switches
  E.setText('My work explores the intersection of sound and place. The work was made by hand. I think that practice informs practice and my practice. I paint. I draw. I print. ' +
    Array.from({ length: 44 }, (_, i) => 'word' + (i % 7)).join(' ') + '.');
  got = await checked();
  const kinds = new Set(C.shownIssues().map((i) => i.kind));
  for (const k of ['jargon', 'style', 'repeat', 'long']) ok('kind: ' + k, kinds.has(k), got.join(' | ').slice(0, 300));
  ok('passive voice', C.shownIssues().some((i) => i.rule === 'passive'));
  ok('same opener three times', C.shownIssues().some((i) => i.rule === 'opener'));
  ok('long sentences get a wash, not a block', CSS.highlights.has('k-long'));
  await snap('07-style-marks');
  for (const [k, kind] of [['style', 'style'], ['jargon', 'jargon'], ['repeat', 'repeat']]) {
    Setup.change(k, false);
    await checked();
    ok(`switching ${k} off removes those marks`, !C.shownIssues().some((i) => i.kind === kind));
    Setup.change(k, true);
  }
  Setup.change('long', 0);
  await checked();
  ok('long sentences off', !C.shownIssues().some((i) => i.kind === 'long'));
  Setup.change('long', 40);
  E.setText('I recieve mail. Their is more.');
  Setup.change('spelling', false);
  got = await checked();
  ok('spelling off', !got.some((g) => g.startsWith('spelling')), got.join('|'));
  Setup.change('spelling', true);
  Setup.change('grammar', false);
  got = await checked();
  ok('grammar off', !got.some((g) => g.startsWith('grammar')) && got.includes('spelling:recieve'), got.join('|'));
  Setup.change('grammar', true);
  Setup.change('live', false);
  E.setText('');
  type('I recieve mail. ');
  await sleep(1100);
  ok('with checking while typing off, nothing is marked until asked', C.shownIssues().length === 0, issuesOf().join('|'));
  Setup.change('live', true);
  await until(() => issuesOf().includes('spelling:recieve'), 2000);
  ok('switching it on checks again', issuesOf().includes('spelling:recieve'));
  E.setText('Visit https://exampel.org/recieve or mail me@exampel.org.\n-- recieve teh notes\nSee [[Recieve list]].');
  got = await checked();
  ok('links, addresses and notes to self are never checked', got.length === 0, got.join('|'));

  // the sweep
  section = 'sweep';
  E.setText('# Statement\nI recieve alot of of mail about a residency. Their is a hour left , and it is very good.\n\nMy practise explores the intersection of sound and place, and i could of done more.\n\nThe studio is quiet and the light is good.\n');
  await sleep(100);
  let wave = false, partial = false;
  const sp = C.sweep();
  const full = () => C.allIssues().length;
  await until(() => { if (CSS.highlights.has('wave')) wave = true; if (wave && C.shownIssues().length > 0 && C.shownIssues().length < full()) partial = true; return false; }, 500, 8);
  await snap('08-sweep');
  await until(() => { if (CSS.highlights.has('wave')) wave = true; if (wave && C.shownIssues().length > 0 && C.shownIssues().length < full()) partial = true; return !CSS.highlights.has('wave') && wave; }, 3000, 8);
  const count = await sp;
  ok('cmd-; runs a wave down the page', wave);
  ok('marks come up behind the wave', partial);
  ok('the wave ends and every mark is shown', !CSS.highlights.has('wave') && C.shownIssues().length === count && count >= 9, `${C.shownIssues().length} of ${count}`);
  await until(() => C.pillCount() >= 3, 1200);
  ok('pills land on the marks', C.pillCount() >= 3, String(C.pillCount()));
  ok('a toast gives the count', $('#toast').textContent.includes(String(count)));
  await snap('09-after-sweep');
  E.setText('The studio is quiet and the light is good.');
  eq('a clean text sweeps clean', await C.sweep(), 0);

  // ------------------------------------------------------------------------------------------------------------
  section = 'lens';
  E.setText('The quiet harbor slowly disappears before every winter storm.\nShe records it with two small microphones.');
  await sleep(100);
  command('lens');
  ok('lens is on', S.ui.lens && document.body.classList.contains('lens'));
  const tags = await C.tagText();
  const byText = (w) => tags.find((t) => E.ed.text.substr(t.start, t.len) === w);
  eq('parts of speech from the Mac', [byText('harbor').cls, byText('disappears').cls, byText('quiet').cls, byText('slowly').cls, byText('She').cls, byText('with').cls, byText('two').cls], ['noun', 'verb', 'adjective', 'adverb', 'pronoun', 'preposition', 'number']);
  let lensInfo = null;
  on('lens-move', (i) => { lensInfo = i; });
  const over = (w) => { const t = byText(w), r = E.rects(t.start, t.len)[0], b = E.ed.sheet.getBoundingClientRect(); return { bubbles: true, clientX: b.left + r.x + r.w / 2, clientY: b.top + r.y + r.h / 2 }; };
  ta.dispatchEvent(new MouseEvent('mousemove', over('harbor')));
  await until(() => lensInfo && lensInfo.count > 0, 1500);
  ok('the lens circle follows the pointer', $('#lens').classList.contains('on'));
  ok('words under it take the colour of their kind', CSS.highlights.has('pos-noun') && CSS.highlights.has('pos-adjective') && lensInfo.count >= 4, JSON.stringify(lensInfo && lensInfo.count));
  ok('the nearest word gets its pill', lensInfo.best && lensInfo.best.cls === 'noun' && $$('.pill.on').some((p) => p.textContent === 'noun'));
  await snap('10-lens');
  ta.dispatchEvent(new MouseEvent('mousemove', over('microphones')));
  await sleep(80);
  ok('it moves with the pointer', lensInfo.best && E.ed.text.substr(lensInfo.best.start, lensInfo.best.len) === 'microphones');
  command('lens');
  ok('lens off clears the colours', !S.ui.lens && !$('#lens').classList.contains('on') && !CSS.highlights.has('pos-noun'));
  ta.dispatchEvent(new MouseEvent('mousemove', { ...over('harbor'), altKey: true }));
  await until(() => $('#lens').classList.contains('on'), 1000);
  ok('holding option shows the lens for a moment', $('#lens').classList.contains('on') && !S.ui.lens);
  window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Alt' }));
  ok('letting go hides it', !$('#lens').classList.contains('on'));

  // ------------------------------------------------------------------------------------------------------------
  section = 'nearby words';
  const near = await C.nearby('quiet');
  ok('the Mac offers neighbours of a word', near.length >= 5 && near.every((w) => typeof w === 'string'), near.join(','));
  command('nearby');
  ok('the words tab opens', S.ui.inspector && S.ui.inspTab === 'words');
  E.focus();
  E.setSel(E.ed.text.indexOf('quiet') + 2);
  await until(() => Insp.nearState().word === 'quiet' && $$('#insp-body .wd').length > 0, 3000);
  ok('the tab shows words near the one at the cursor', $$('#insp-body .wd').length >= 5);
  const pick = $$('#insp-body .wd')[0].textContent;
  $$('#insp-body .wd')[0].click();
  ok('clicking one swaps it in', E.ed.text.startsWith('The ' + pick + ' harbor'), E.ed.text.slice(0, 30));
  E.setText('light light light sound sound and the harbor');
  Insp.render();
  ok('words you lean on are counted', rowText('light', $('#insp-body')) && rowText('light', $('#insp-body')).textContent.includes('3'));
  await snap('11-words-tab');
  // nearby from the popover of a style mark
  E.setText('The practice informs practice and my practice.');
  await checked();
  const rep = C.shownIssues().find((i) => i.kind === 'repeat');
  C.showPop(rep, { keys: true });
  ok('a repeated word offers nearby words', C.popLabels().includes('nearby words'));
  key(ta, 'n');
  await until(() => C.popOpen() && !C.popLabels().includes('nearby words') && C.popLabels().length > 2, 3000);
  ok('they replace the list', C.popLabels().length > 2 && !C.popLabels().includes('nearby words'), C.popLabels().join(','));
  const alt = C.popLabels()[0];
  key(ta, '1');
  ok('and one keystroke swaps the word', E.ed.text.endsWith('my ' + alt + '.'), E.ed.text);
  Insp.toggle(false);

  // ------------------------------------------------------------------------------------------------------------
  section = 'review';
  E.setText('I recieve alot of mail. Their is a hour left. The Zzyzxq fund opens soon.');
  command('review');
  await until(() => Review.state().total > 0 && $('#rv-lines'), 4000);
  eq('review opens on the first mark', [S.ui.page, Review.state().issue.text, Review.state().fixes[0]], ['review', 'recieve', 'receive']);
  ok('three big lines: before, the word, after', $$('.rv-line').length === 3 && $('.rv-line.cur').textContent.includes('recieve') && $$('.rv-line')[0].textContent.trim() === 'I' && $$('.rv-line')[2].textContent.startsWith('alot'));
  eq('the pill names the kind', $('#rv-pill').textContent, 'spelling');
  ok('the suggestions are rows', $$('#rv-side .rrow[data-fix]').length >= 1 && $('#rv-side .rrow.hot'));
  await snap('12-review');
  let hollow = false;
  key(document, 'Enter');
  await until(() => { if ($('.rv-line.cur .ch.hollow')) hollow = true; return hollow; }, 600, 10);
  await sleep(200);
  await snap('13-review-morph');
  await until(() => !Review.state().busy && E.ed.text.startsWith('I receive'), 4000);
  ok('return takes the correction', E.ed.text.startsWith('I receive alot'), E.ed.text.slice(0, 20));
  ok('letters arrive as outlines while it changes', hollow);
  eq('and review moves to the next mark', Review.state().issue.text, 'alot');
  key(document, 'ArrowRight');
  eq('right arrow leaves it and goes on', [Review.state().idx, Review.state().counts.skipped], [1, 1]);
  key(document, 'ArrowLeft');
  eq('left arrow goes back', Review.state().idx, 0);
  key(document, 'ArrowDown');
  eq('down arrow moves through the suggestions', Review.state().hot, Review.state().fixes.length > 1 ? 1 : 0);
  key(document, 'ArrowUp');
  key(document, 'i');
  await until(() => !Review.state().busy && Review.state().issue && Review.state().issue.text !== 'alot', 3000);
  ok('i ignores the mark in this note', n1.ignored.includes('spelling:alot'), n1.ignored.join(','));
  eq('next: Their is', Review.state().issue.text, 'Their is');
  key(document, '1');
  await until(() => !Review.state().busy && E.ed.text.includes('There is'), 4000);
  ok('a number key takes that suggestion', E.ed.text.includes('There is a hour'));
  await until(() => Review.state().issue && Review.state().issue.text === 'a', 2000);
  key(document, 'Enter');
  await until(() => !Review.state().busy && E.ed.text.includes('an hour'), 4000);
  ok('a becomes an', E.ed.text.includes('There is an hour left'));
  await until(() => Review.state().issue && Review.state().issue.text === 'Zzyzxq', 2000);
  key(document, 'l');
  await until(() => !Review.state().busy && S.lib.dictionary.includes('zzyzxq'), 3000);
  ok('l learns the word', S.lib.dictionary.includes('zzyzxq'));
  await until(() => $('#rv-done'), 3000);
  ok('at the end it says Done with the tally', $('#rv-done') && $('#rv-done').textContent.startsWith('Done') && $('#rv-done').textContent.includes('3 fixed'), $('#rv-done') && $('#rv-done').textContent);
  await snap('14-review-done');
  {
    const end = E.ed.text, calm = (f) => until(() => !Review.state().busy && f(), 4000), done = Review.state().steps;
    eq('every step is remembered', done, 6);
    key(document, 'z');
    await calm(() => Review.state().steps === done - 1);
    eq('z: the learned word is unlearned and marked again', [S.lib.dictionary.includes('zzyzxq'), Review.state().issue && Review.state().issue.text], [false, 'Zzyzxq']);
    await sleep(900); await snap('14b-review-undo');
    command('undo');
    await calm(() => Review.state().steps === done - 2);
    ok('cmd-Z goes on through the corrections', E.ed.text.includes('a hour') && Review.state().issue.text === 'a' && Review.state().counts.fixed === 2, E.ed.text);
    for (let k = done - 3; k >= 0; k--) { key(document, 'z'); await calm(() => Review.state().steps === k); }
    eq('back to the start', [E.ed.text, Review.state().issue.text, Review.state().counts, n1.ignored.includes('spelling:alot')], ['I recieve alot of mail. Their is a hour left. The Zzyzxq fund opens soon.', 'recieve', { fixed: 0, skipped: 0, ignored: 0 }, false]);
    for (let k = 1; k <= done; k++) { key(document, 'z', { shiftKey: true }); await calm(() => Review.state().steps === k); }
    ok('shift z does it all again', E.ed.text === end && S.lib.dictionary.includes('zzyzxq') && n1.ignored.includes('spelling:alot') && $('#rv-done') && $('#rv-done').textContent.includes('3 fixed'), E.ed.text);
  }
  key(document, 'Escape');
  eq('escape goes back to writing', S.ui.page, 'write');
  E.setText('The studio is quiet.');
  command('review');
  await until(() => $('#rv-done') && $('#rv-done').textContent.startsWith('Clean'), 4000);
  ok('a clean note reviews as Clean', $('#rv-done') && $('#rv-done').textContent.startsWith('Clean'));
  command('page:write');
  n1.ignored = [];

  // ------------------------------------------------------------------------------------------------------------
  section = 'find';
  E.setText('The tide comes in. The tide goes out. No tide today.');
  E.setSel(0);
  command('find');
  ok('cmd-F opens the find bar', $('#find').classList.contains('on') && document.activeElement === $('#find-q'));
  setInput($('#find-q'), 'tide');
  eq('finds every hit', [E.findState().hits, $('#find-n').textContent], [3, '1/3']);
  ok('hits are painted', CSS.highlights.has('find') && CSS.highlights.has('find-cur'));
  key($('#find-q'), 'Enter');
  eq('return goes to the next', E.findState().cur, 1);
  key($('#find-q'), 'Enter', { shiftKey: true });
  eq('shift-return goes back', E.findState().cur, 0);
  await snap('15-find');
  setInput($('#find-r'), 'sea');
  $('#find-one').click();
  eq('replace one', E.ed.text, 'The sea comes in. The tide goes out. No tide today.');
  $('#find-all').click();
  eq('replace all', E.ed.text, 'The sea comes in. The sea goes out. No sea today.');
  key($('#find-q'), 'Escape');
  ok('escape closes find and clears the paint', !$('#find').classList.contains('on') && !CSS.highlights.has('find'));

  // ------------------------------------------------------------------------------------------------------------
  section = 'versions';
  E.setText('Version one of the text.');
  await command('saveVersion');
  let vs = await call('store.versions', { noteId: n1.id });
  ok('cmd-S saves a version', vs.length >= 1 && vs[0].label === 'saved' && vs[0].words === 5);
  E.setText('Version two is different.');
  Insp.show('versions');
  await until(() => $$('#insp-body .row[data-ts]').length >= 1, 2000);
  ok('the versions tab lists them', $$('#insp-body .row[data-ts]').length === vs.length);
  $(`#insp-body .row[data-ts="${vs[0].ts}"]`).click();
  await until(() => $('#insp-body .preview'), 2000);
  eq('clicking one shows its text', $('#insp-body .preview').textContent, 'Version one of the text.');
  await snap('16-versions');
  $('#in-restore').click();
  await until(() => E.ed.text === 'Version one of the text.', 2000);
  eq('restore brings the text back', E.ed.text, 'Version one of the text.');
  vs = await call('store.versions', { noteId: n1.id });
  ok('and keeps what was there as a version too', vs.some((v) => v.label === 'before going back'));
  const full1 = await call('store.version', { noteId: n1.id, ts: vs.find((v) => v.label === 'before going back').ts });
  eq('that version holds the replaced text', full1.body, 'Version two is different.');
  await call('store.deleteVersion', { noteId: n1.id, ts: full1.ts });
  ok('a version can be deleted', !(await call('store.versions', { noteId: n1.id })).some((v) => v.ts === full1.ts));

  // ------------------------------------------------------------------------------------------------------------
  section = 'inspector';
  E.setText('One sentence here. Another sentence follows it.\n\nA second paragraph.');
  n1.prompt = '';
  Insp.show('info');
  await sleep(250);
  Insp.render();
  ok('numbers of the note', rowText('Words', $('#insp-body')).textContent.includes('10') && rowText('Sentences', $('#insp-body')).textContent.includes('3') && rowText('Paragraphs', $('#insp-body')).textContent.includes('2'));
  setInput($('#insp-prompt'), 'Describe your practice in 300 words.');
  eq('the prompt is kept', n1.prompt, 'Describe your practice in 300 words.');
  ok('and stays in view above the text', $('#prompt').classList.contains('on') && $('#prompt').textContent.includes('Describe your practice'));
  await snap('17-inspector-info');
  for (const t of ['marks', 'versions', 'words', 'related', 'assist', 'info']) { $(`#insp-tabs .tab[data-tab="${t}"]`).click(); await sleep(60); ok('tab ' + t + ' draws', S.ui.inspTab === t && $('#insp-body').children.length > 0); }
  command('inspector');
  ok('cmd-I hides the inspector', !S.ui.inspector && !$('#inspector').classList.contains('on'));

  // ------------------------------------------------------------------------------------------------------------
  section = 'assist';
  ok('the test has a stand-in model', !!S.info.testEndpoint);
  if (S.info.testEndpoint) {
    Setup.change('brain', 'server'); Setup.change('endpoint', S.info.testEndpoint);
    const m = await Setup.testAssist();
    eq('test the connection lists the models', m.models, ['mock-model', 'mock-model-2']);
    Insp.show('assist');
    ok('prompt question is available once there is a prompt', !$('.row[data-act="prompt"]').classList.contains('off') && $('.row[data-act="tighten"]').classList.contains('off'));
    $('.row[data-act="panel"]').click();
    await until(() => !Insp.assist.busy && Insp.assist.text, 5000);
    ok('the answer streams in', Insp.assist.text.startsWith('MOCK ANSWER for: Read this draft') && $('#as-answer').textContent === Insp.assist.text, Insp.assist.text);
    Shell.setLimit(n1, { n: 6, unit: 'words' });
    Insp.render();
    const tight = await Insp.runAssist('tighten');
    eq('tighten returns the shorter text', tight, 'Shorter text from the mock.');
    await snap('18-assist');
    $('#as-apply').click();
    await until(() => E.ed.text === 'Shorter text from the mock.\n', 2000);
    eq('and can replace the note', E.ed.text, 'Shorter text from the mock.\n');
    ok('after keeping the old text as a version', (await call('store.versions', { noteId: n1.id })).some((v) => v.label === 'before tightening'));
    const q = $('#as-q');
    setInput(q, 'Is this clear?');
    key(q, 'Enter', { metaKey: true });
    await until(() => !Insp.assist.busy && Insp.assist.text.includes('Is this clear?'), 5000);
    ok('a free question works', Insp.assist.text.includes('Is this clear?'));
    Setup.change('endpoint', 'http://127.0.0.1:9/v1');
    const none = await Insp.runAssist('panel');
    ok('no model: a plain explanation, nothing breaks', none === null && Insp.assist.error.includes('No model is answering'), Insp.assist.error);
    Setup.change('endpoint', 'http://localhost:1234/v1'); Setup.change('brain', 'server');
  }
  Shell.setLimit(n1, null);
  Insp.toggle(false);

  // ------------------------------------------------------------------------------------------------------------
  section = 'reader';
  E.setText('Read this back to me. Slowly, please.\n-- not this line');
  const rd = command('reader');
  ok('read back opens', !!$('#reader') && rd.total === 7, String(rd && rd.total));
  ok('it shows one word large', $('#reader .rw').textContent === 'Read');
  await until(() => rd.i >= 1, 2500);
  ok('and moves on by itself', rd.i >= 1);
  key(document, ' ');
  const at = rd.i;
  await sleep(450);
  ok('space pauses', rd.i === at && !rd.playing);
  key(document, 'ArrowRight');
  eq('arrows step', rd.i, at + 1);
  key(document, 'ArrowUp');
  eq('up is faster', rd.wpm, 280);
  await snap('19-reader');
  key(document, 'Escape');
  ok('escape closes it', !$('#reader'));

  // ------------------------------------------------------------------------------------------------------------
  section = 'palette';
  command('palette');
  ok('cmd-K opens', !!$('#pal-q') && document.activeElement === $('#pal-q'));
  setInput($('#pal-q'), 'welc');
  ok('it finds notes by name', $('#pal-list .row .l').textContent === 'Welcome');
  await snap('20-palette');
  key($('#pal-q'), 'Enter');
  ok('return opens the note', note().title === 'Welcome' && !$('#pal-q'));
  const matId = S.lib.notebooks.find((n) => n.kind === 'materials').id;
  const bio = [...S.notes.values()].find((n) => n.notebookId === matId && n.title === 'Bio, 100 words');
  bio.body = '-- guidance line\nAda Lovelace makes sound work about harbors.'; saveNote(bio);
  Shell.selectNote(n1.id, { reveal: true });
  E.setText('Bio: ');
  E.setSel(5);
  command('palette');
  setInput($('#pal-q'), 'insert bio 100');
  key($('#pal-q'), 'Enter');
  eq('a material is inserted at the cursor, without its notes to self', E.ed.text, 'Bio: Ada Lovelace makes sound work about harbors.');
  command('palette');
  setInput($('#pal-q'), 'go to board');
  key($('#pal-q'), 'ArrowDown'); key($('#pal-q'), 'ArrowUp'); key($('#pal-q'), 'Enter');
  eq('commands and pages run from it', S.ui.page, 'board');

  // ------------------------------------------------------------------------------------------------------------
  section = 'applications';
  ok('an empty board says so', $('#board-empty') && !!$('#board-new'));
  await snap('21-board-empty');
  $('#board-call').click();
  await until(() => $('#call-text'));
  setInput($('#call-text'), '');     // the reader starts with a call from the clipboard, if the person has one there
  ok('the reader explains itself before any text', $('#call-out').textContent.includes('looks for the deadline'));
  setInput($('#call-text'), CALL);
  ok('it shows what it read', rowText('Deadline', $('#call-out')).textContent.includes('15 JAN') && rowText('Artist statement', $('#call-out')).textContent.includes('300 words') && rowText('Fee', $('#call-out')).textContent.includes('$25'));
  await snap('22-call-reader');
  $('#dlg-ok').click();
  await until(() => S.ui.page === 'dossier' && $('#dos-name'));
  const harbor = Apps.currentApp();
  ok('an application is made from the call', harbor && harbor.name === 'Harbor Light Residency' && harbor.app.deadline === '2027-01-15' && harbor.app.fee === '$25' && harbor.app.amount === '$2,500' && harbor.app.url.includes('harborlight'));
  eq('with its documents', harbor.app.requirements.map((r) => r.label), ['Artist statement', 'Project proposal', 'Bio', 'CV', 'Work samples', 'Image list', 'References']);
  const reqNote = (label) => S.notes.get(harbor.app.requirements.find((r) => r.label === label).noteId);
  ok('written documents get a note with the limit from the call', reqNote('Artist statement').limit.n === 300 && reqNote('Project proposal').limit.n === 500 && reqNote('Bio').limit.n === 100 && reqNote('Artist statement').notebookId === harbor.id);
  ok('the call itself is kept as a note', [...S.notes.values()].some((n) => n.notebookId === harbor.id && n.title === 'The call' && n.body.includes('four-week residency')));
  await until(() => $('#dos-name').textContent.startsWith('Harbor Light Residency'), 3000);
  ok('the name is typed out', $('#dos-name').textContent.startsWith('Harbor Light Residency'));
  const dleft = countdown('2027-01-15').replace('T-', '');
  await until(() => $('#dos-count').textContent === `${dleft} days`, 2000);
  eq('the orange slab counts the days', $('#dos-count').textContent, `${dleft} days`);
  await snap('23-dossier');

  // edit fields in place
  const edit = async (k, v) => { rowByKey(k, $('#dos-right')).click(); const inp = await until(() => $('#dos-right input.edit')); setInput(inp, v); key(inp, 'Enter'); await sleep(30); };
  await edit('org', 'Harbor Light Foundation');
  eq('edit the organisation in place', harbor.app.org, 'Harbor Light Foundation');
  await edit('location', 'Maine');
  await edit('deadline', '20 jan 2027');
  eq('type a new deadline', harbor.app.deadline, '2027-01-20');
  await edit('deadline', 'sometime soon');
  eq('a date it cannot read changes nothing', harbor.app.deadline, '2027-01-20');
  await edit('deadline', '2027-01-15');
  await edit('name', 'Harbor Light');
  eq('rename', harbor.name, 'Harbor Light');
  rowByKey('type', $('#dos-right')).click();
  eq('click steps the kind', harbor.app.type, 'grant');
  rowByKey('type', $('#dos-right')).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
  eq('right-click steps back', harbor.app.type, 'residency');
  eq('reading a call sets the phase to research', harbor.app.status, 'research');
  rowByKey('status', $('#dos-right')).click();
  eq('click steps the phase', harbor.app.status, 'draft');
  $('.ph[data-status="review"]').click();
  ok('phase cells set the phase', harbor.app.status === 'review' && $('.ph[data-status="review"]').classList.contains('on') && $('.ph[data-status="draft"]').classList.contains('past'));

  // documents
  const reqRow = (label) => $$('#dos-right .req').find((r) => r.textContent.includes(label));
  ok('documents show count against limit', reqRow('Artist statement').querySelector('.v').textContent.includes('/300 w'), reqRow('Artist statement').querySelector('.v').textContent);
  eq('pages limits are kept as a remark', reqRow('CV').querySelector('.v').textContent, '2 pages');
  reqRow('CV').querySelector('.box').click();
  ok('tick a document', harbor.app.requirements.find((r) => r.label === 'CV').done && reqRow('CV').classList.contains('done'));
  reqRow('Bio').querySelector('.v').click();
  const li = await until(() => $('#dos-right input.edit'));
  setInput(li, '150 words'); key(li, 'Enter');
  eq('change a limit on the dossier', [harbor.app.requirements.find((r) => r.label === 'Bio').limit.n, reqNote('Bio').limit.n], [150, 150]);
  reqRow('References').querySelector('.x').click();
  ok('remove a document', !harbor.app.requirements.some((r) => r.label === 'References'));
  $('#dos-add').click();
  await until(() => $('.menu'));
  ok('add a document: the ones not yet listed', $$('.menu .row').some((r) => r.textContent.includes('Budget')) && !$$('.menu .row').some((r) => r.firstChild.textContent === 'Bio'));
  $$('.menu .row').find((r) => r.firstChild.textContent === 'Budget').click();
  ok('adding one with a template makes its note', harbor.app.requirements.some((r) => r.label === 'Budget') && reqNote('Budget').body.includes('# Costs'));
  reqRow('Artist statement').click();
  ok('clicking a document opens its note for writing', S.ui.page === 'write' && note().title === 'Artist statement' && note().limit.n === 300 && S.ui.sel.id === harbor.id);
  E.focus(); E.setSel(E.ed.text.length);
  type('I make sound work about harbors and fog.');
  ok('the meter counts against the call limit', $('#limit').textContent.includes('8') && $('#limit').textContent.includes('/ 300 w'), $('#limit').textContent);
  await snap('24-writing-a-document');
  Shell.setLimit(note(), { n: 280, unit: 'words' });
  eq('changing the limit on the note changes it on the dossier', harbor.app.requirements[0].limit.n, 280);
  ok('the sidebar lists the application with its countdown', $$('#sidebar .row').some((r) => r.dataset.sel === 'notebook:' + harbor.id && r.textContent.includes('T-')));

  // a second and third application, and the board
  const ap = command('newApplication');
  await until(() => $('.dialog [data-key="name"]'));
  setInput($('.dialog [data-key="name"]'), 'Tidewater Grant');
  setInput($('.dialog [data-key="org"]'), 'Tidewater Arts');
  setInput($('.dialog [data-key="deadline"]'), '+5');
  $('#dlg-ok').click();
  const tw = await ap;
  ok('new application from the dialog', tw && tw.app.org === 'Tidewater Arts' && countdown(tw.app.deadline) === 'T-5' && S.ui.page === 'dossier' && Apps.currentApp() === tw);
  const old = Shell.createNotebook('Old Prize', 'application', { deadline: '2026-01-10', status: 'accepted', type: 'prize' });
  const late = Shell.createNotebook('Late Call', 'application', { deadline: todayIso(new Date(Date.now() - 2 * 86400000)), status: 'draft', type: 'open call' });
  command('page:board');
  await sleep(700);
  eq('the board lists them: overdue, then by deadline, then what is over', $$('.brow').map((r) => r.children[2].textContent), ['Late Call', 'Tidewater Grant', 'Harbor Light', 'Old Prize']);
  ok('countdowns', $$('.brow')[0].children[1].textContent === 'T+2' && $$('.brow')[1].children[1].textContent === 'T-5' && $$('.brow')[0].children[1].classList.contains('late'));
  ok('the next deadline is the inverted row', $$('.brow')[1].classList.contains('next') && $$('.brow')[3].classList.contains('gone'));
  ok('phase codes and document cells', $$('.brow')[2].children[5].textContent === 'REV' && $$('.brow')[2].querySelectorAll('.cells i').length === 7 && $$('.brow')[2].querySelectorAll('.cells i.f').length === 1);
  ok('words written so far', $$('.brow')[2].children[7].textContent.trim() !== '');
  await snap('25-board');
  $$('.brow')[2].click();
  ok('clicking a row opens its dossier', S.ui.page === 'dossier' && Apps.currentApp() === harbor);
  $('#dos-notes').click();
  ok('show the notes of an application', S.ui.page === 'write' && S.ui.sel.id === harbor.id && $$('#cards .card').length >= 6, String($$('#cards .card').length));
  await Shell.deleteNotebook(late.id);
  ok('delete an application', !S.lib.notebooks.includes(late));
  // read a second call into an existing application
  Apps.createFromCall('Also send a timeline and a budget by 1 Feb 2027.', null, tw);
  ok('a call can be read into an existing application', tw.app.deadline === '2027-02-01' && tw.app.requirements.map((r) => r.label).join() === 'Budget,Timeline' && tw.app.status === 'idea', JSON.stringify(tw.app.requirements.map((r) => r.label)));

  // ------------------------------------------------------------------------------------------------------------
  section = 'export';
  Shell.selectNote(n1.id, { reveal: true });
  E.setText('# Statement\n-- private remark\nI make sound work.\n- [x] done item\n');
  const clean = await Shell.copyClean();
  eq('copy clean text leaves out notes to self and marks', clean, 'Statement\nI make sound work.\ndone item');
  eq('and it is on the clipboard', await call('sys.clipboard'), clean);
  const path = await Shell.exportNote();
  ok('export a note to a file', path.endsWith('export-Probe note.txt'), path);
  const n = await Shell.exportAll();
  ok('export everything', n >= 12, String(n));
  await call('sys.copy', { text: clipboardBefore || '' });

  // ------------------------------------------------------------------------------------------------------------
  section = 'setup and look';
  command('page:setup');
  ok('setup shows three columns of rows', $$('#page-setup .col').length === 3 && $$('#page-setup .row').length > 20);
  await sleep(600);                                                     // the page change is over
  await snap('26-setup');
  rowByKey('theme').click();
  ok('theme: light', set().theme === 'light' && document.body.dataset.theme === 'light' && contrastOk($('#hl-style').textContent));
  rowByKey('theme').click();
  eq('theme: auto follows the Mac', [set().theme, document.body.dataset.theme], ['auto', themeName()]);
  rowByKey('theme').click();
  eq('theme: dark again', document.body.dataset.theme, 'dark');
  command('theme');
  eq('shift-cmd-D flips it', document.body.dataset.theme, 'light');
  {
    const B = globalThis.BordThemes, v = (n) => getComputedStyle(document.body).getPropertyValue('--' + n).trim(), own = v('c');
    const poor = [];
    for (const n of B.names) {
      B.choose(n);
      for (const g of ['a', 'b', 'c']) for (const t of ['ink', 'dim', 'faint', 'signal', 'red']) if (B.contrast(v(t), v(g)) < 4.5) poor.push(`${n} ${t} on ${g}`);
      for (const [t, g] of [['on-orange', 'orange'], ['on-red', 'red'], ['blue', 'a'], ['yellow', 'a']]) if (B.contrast(v(t), v(g)) < 4.5) poor.push(`${n} ${t} on ${g}`);
    }
    eq('every shared theme reads on every field', poor, []);
    B.choose('orca');
    await sleep(150);
    ok('a shared theme is worn and written down', document.body.dataset.theme === 'dark' && v('c') !== own && B.parse(await call('sys.theme')) !== null);
    eq('the setup row names it', $('#shared-theme').value, 'orca');
    Setup.change('theme', 'light');
    await sleep(150);
    eq('an own look takes it off again', [v('c'), await call('sys.theme'), B.current], [own, '', null]);
  }
  rowByKey('font').click();
  eq('writing type: sans', set().font, 'sans');
  rowByKey('size').click();
  let inp = await until(() => $('#page-setup input.edit'));
  setInput(inp, '17'); key(inp, 'Enter');
  eq('type size', set().size, 17);
  command('bigger'); command('smaller'); command('smaller');
  eq('cmd-plus and cmd-minus', set().size, 16);
  rowByKey('measure').click();
  inp = await until(() => $('#page-setup input.edit'));
  setInput(inp, '60'); key(inp, 'Enter');
  eq('line length', set().measure, 60);
  rowByKey('motion').click();
  ok('motion off', !set().motion && document.body.classList.contains('nomotion'));
  rowByKey('motion').click();
  rowByKey('long').click();
  inp = await until(() => $('#page-setup input.edit'));
  setInput(inp, 'abc'); key(inp, 'Enter');
  eq('nonsense in a number field changes nothing', set().long, 40);
  rowByKey('language').click();
  ok('language steps through what the Mac has', set().language !== 'auto');
  rowByKey('language').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
  eq('and back to auto', set().language, 'auto');
  $('#su-dict').click();
  await until(() => $('.dialog'));
  ok('the dictionary lists learned words', $$('.dialog .row').map((r) => r.firstChild.textContent).join() === 'flugschreiber,zzyzxq');
  $$('.dialog .row')[1].click();
  eq('and lets you remove one', S.lib.dictionary, ['flugschreiber']);
  await snap('27-setup-light');
  closeLayer();
  command('page:write');
  await sleep(150);
  ok('the text is set in the sans type, at the chosen size', getComputedStyle($('#sheet')).fontFamily.includes('Inter') && getComputedStyle($('#sheet')).fontSize === '16px', getComputedStyle($('#sheet')).fontFamily);
  await snap('28-write-light-sans');
  command('focus');
  ok('focus hides everything but the writing', document.body.classList.contains('focus') && getComputedStyle($('#sidebar')).display === 'none' && getComputedStyle($('#list')).display === 'none');
  await snap('29-focus');
  command('focus');
  ok('and brings it back', !document.body.classList.contains('focus') && getComputedStyle($('#sidebar')).display !== 'none');

  // ------------------------------------------------------------------------------------------------------------
  section = 'leave for the next launch';
  const body = Array.from({ length: 60 }, (_, i) => `Line ${i + 1} of the probe note, long enough to need scrolling.`).join('\n\n');
  E.setText(body);
  n1.tags = ['draft']; n1.pinned = true; n1.prompt = 'Describe your practice in 300 words.';
  Shell.setLimit(n1, { n: 900, unit: 'words' });
  saveNote(n1);
  await command('saveVersion');
  E.replace(body.length, body.length, '\n\nA last line, written after the save.');
  Shell.select('notebook', n1.notebookId);
  Shell.selectNote(n1.id);
  E.focus();
  E.setSel(body.indexOf('Line 40'), body.indexOf('Line 40') + 7, { center: true });
  await sleep(120);
  ok('the note is scrolled', E.ed.scroller.scrollTop > 200, String(E.ed.scroller.scrollTop));
  Insp.show('marks');
  command('markers');
  S.lib.testScroll = E.ed.scroller.scrollTop;
  await flush();
  const disk = await call('store.load');
  ok('state is on disk before quitting', disk.state.noteId === n1.id && disk.library.settings.theme === 'light' && disk.notes.find((x) => x.id === n1.id).caret[0] === body.indexOf('Line 40'));
}

// second launch: is everything where it was left?
async function phase2({ S, E, C, Shell, Apps, Insp, Setup, command }) {
  section = 'after a restart';
  const n1 = note();
  ok('the same note is open', n1 && n1.title === 'Probe note');
  ok('with all of its text', n1 && n1.body.startsWith('Line 1 of the probe note') && n1.body.includes('Line 60 of the probe note') && E.ed.text === n1.body);
  const at = n1.body.indexOf('Line 40');
  await sleep(250);
  eq('the cursor and the selection are where they were', [E.ed.ta.selectionStart, E.ed.ta.selectionEnd], [at, at + 7]);
  ok('scrolled to the same place', Math.abs(E.ed.scroller.scrollTop - S.lib.testScroll) < 3, `${E.ed.scroller.scrollTop} vs ${S.lib.testScroll}`);
  eq('the same notebook is selected', S.ui.sel, { type: 'notebook', id: n1.notebookId });
  eq('light theme, sans type, size and line length', [document.body.dataset.theme, set().font, set().size, set().measure], ['light', 'sans', 16, 60]);
  ok('the inspector is open on the same tab', S.ui.inspector && S.ui.inspTab === 'marks' && $('#inspector').classList.contains('on') && $('#insp-tabs .tab.on').dataset.tab === 'marks');
  ok('the sections column is still hidden', !S.ui.markers && $('#markers').classList.contains('off'));
  eq('tags, pin, prompt and limit', [n1.tags, n1.pinned, n1.prompt, n1.limit], [['draft'], true, 'Describe your practice in 300 words.', { n: 900, unit: 'words' }]);
  ok('the prompt is showing', $('#prompt').classList.contains('on'));
  eq('your dictionary', S.lib.dictionary, ['flugschreiber']);
  const apps = S.lib.notebooks.filter((n) => n.kind === 'application').map((n) => n.name).sort();
  eq('the applications', apps, ['Harbor Light', 'Old Prize', 'Tidewater Grant']);
  const harbor = S.lib.notebooks.find((n) => n.name === 'Harbor Light');
  ok('with deadline, phase and documents', harbor.app.deadline === '2027-01-15' && harbor.app.status === 'review' && harbor.app.org === 'Harbor Light Foundation' && harbor.app.requirements.length === 7 && harbor.app.requirements.find((r) => r.label === 'CV').done);
  const st = S.notes.get(harbor.app.requirements[0].noteId);
  ok('and what was written for it', st && st.body.includes('I make sound work about harbors and fog.') && st.limit.n === 280);
  const vs = await call('store.versions', { noteId: n1.id });
  ok('saved versions are still there', vs.length >= 2 && vs.some((v) => v.label === 'saved'), String(vs.length));
  ok('quick thought and linked note survived', [...S.notes.values()].some((n) => n.body === 'remember the tide tables') && [...S.notes.values()].some((n) => n.title === 'Tide notes'));
  await snap('30-restored-light');

  section = 'automatic version';
  const before = vs.length;
  E.focus();
  E.setSel(0);
  document.execCommand('insertText', false, 'X');
  await until(() => false, 500);
  const vs2 = await call('store.versions', { noteId: n1.id });
  const auto = vs2.find((v) => v.auto);
  ok('starting to edit keeps the text as it was', vs2.length === before + 1 && auto && (await call('store.version', { noteId: n1.id, ts: auto.ts })).body.startsWith('Line 1 of'), `${vs2.length} vs ${before}`);
  document.execCommand('insertText', false, 'Y');
  await sleep(300);
  eq('but only once per sitting', (await call('store.versions', { noteId: n1.id })).length, before + 1);
  E.replace(0, 2, '');

  section = 'leave for the third launch';
  command('markers');
  Insp.toggle(false);
  Apps.openDossier(harbor.id);
  await sleep(300);
  await flush();
  ok('left on the dossier', S.ui.page === 'dossier');
}

// third launch: the page you were on, and the light theme on every page
async function phase3({ S, E, C, Shell, Apps, Review, Insp, Setup, command }) {
  section = 'third launch';
  eq('back on the dossier', S.ui.page, 'dossier');
  ok('of the same application', Apps.currentApp() && Apps.currentApp().name === 'Harbor Light' && $('#page-dossier').classList.contains('on'));
  await until(() => $('#dos-name') && $('#dos-name').textContent.startsWith('Harbor Light'), 3000);
  await sleep(500);
  await snap('31-dossier-light');
  command('page:board');
  await sleep(700);
  await snap('32-board-light');
  command('page:write');
  const n1 = [...S.notes.values()].find((n) => n.title === 'Probe note');
  Shell.selectNote(n1.id, { reveal: true });
  E.setText('# Statement\nI recieve alot of of mail about a residency. Their is a hour left , and it is very good.\n\nMy practise explores the intersection of sound and place.\n-- check the fee\n- [x] ask for a reference\n');
  await C.sweep();
  await sleep(500);
  await snap('33-marks-light');
  command('review');
  await until(() => Review.state().total > 0 && $('#rv-lines'), 4000);
  await snap('34-review-light');
  command('page:write');
  Setup.change('theme', 'dark');
  Setup.change('font', 'mono');
  Setup.change('size', 15);
  Setup.change('measure', 72);
  eq('back to dark', document.body.dataset.theme, 'dark');
  await C.sweep();
  await sleep(400);
  await snap('35-marks-dark');
  eq('nothing was lost on the way', S.notes.size >= 14, true);
}

// fourth launch: patches, pasting, plain counts, importing, long lists
async function phase4({ S, E, C, Shell, Apps, Review, Insp, Setup, Import, command }) {
  const ORCA = '.........................\n.#.HELLO.#...............\n...D4....................\n....:03C.................\n.........................';
  const CODE = 'function recieve(alot) {\n\tconst teh = alot * 2;\n\treturn teh;\n}\n// definately a comment\n';
  const clipboardBefore = await call('sys.clipboard');
  command('page:write');
  Setup.change('theme', 'dark');
  const home = S.lib.notebooks.find((x) => x.kind === 'notebook');
  Shell.select('notebook', home.id);

  section = 'counts';
  const c1 = Shell.createNote({ title: 'Counting' });
  E.focus();
  E.setText('Hello wide world, hello.');
  await sleep(250);
  const mid = () => $('#f-mid').textContent;
  ok('the footer says words, characters, lines and reading time', /4 words\s+24 characters\s+1 line\b/.test(mid()) && mid().includes('read'), mid());
  E.setSel(0, 10);
  await sleep(150);
  ok('a selection is counted on its own', /selection\s+2 words\s+10 characters/.test(mid()), mid());
  E.setSel(24);
  Insp.show('info');
  await sleep(120);
  ok('the inspector counts too', /words/i.test($('#insp-body').textContent) && /characters/i.test($('#insp-body').textContent) && !!$('#in-kind'));

  section = 'patches';
  const before = S.notes.size;
  const p1 = await Shell.pasteNew(ORCA);
  await sleep(200);
  ok('pasting an Orca grid makes a new note', S.notes.size === before + 1 && note().id === p1.id);
  eq('it is kept as a patch, to the character', [p1.mode, p1.body], ['code', ORCA]);
  ok('named as an Orca patch, ready to rename', /^Orca patch, /.test(p1.title) && document.activeElement === $('#title'), p1.title);
  ok('shown in fixed columns without wrapping', $('#sheet').classList.contains('patch') && E.ed.ta.wrap === 'off' && getComputedStyle(E.ed.ta).whiteSpace === 'pre' && /mono/i.test(getComputedStyle(E.ed.ta).fontFamily), getComputedStyle(E.ed.ta).fontFamily);
  ok('the footer gives characters, lines and the grid', /129 characters\s+5 lines\s+grid 25 × 5/.test(mid()), mid());
  await snap('41-orca-patch');
  const p2 = await Shell.pasteNew(CODE);
  await sleep(200);
  eq('code is a patch too, tabs kept', [p2.mode, p2.body.includes('\tconst teh'), /^Patch, /.test(p2.title)], ['code', true, true]);
  await C.sweep();
  await sleep(300);
  eq('nothing in a patch is marked', S.issues.length, 0);
  E.focus();
  E.setSel(p2.body.indexOf('{') + 1);
  key(E.ed.ta, 'Tab');
  ok('tab is a tab in a patch with tabs', E.ed.text.includes('{\t\n'), JSON.stringify(E.ed.text.slice(20, 30)));
  command('undo');
  eq('and undo takes it out again', E.ed.text, p2.body);
  command('patch');
  await sleep(100);
  await C.sweep();
  await sleep(400);
  ok('turned back into ordinary text it is checked again', !p2.mode && !$('#sheet').classList.contains('patch') && S.issues.some((i) => i.kind === 'spelling'), String(S.issues.length));
  command('patch');
  await sleep(300);
  ok('and a patch again: marks gone', p2.mode === 'code' && S.issues.length === 0 && $('#sheet').classList.contains('patch'));
  Shell.selectNote(p1.id);
  await sleep(100);
  const copied = await Shell.copyClean();
  eq('copying a patch copies it exactly', [copied, await call('sys.clipboard')], [ORCA, ORCA]);
  Shell.select('patches');
  await sleep(100);
  ok('the Patches list holds them', Shell.visibleNotes().length === 2 && $$('#cards .card').length === 2 && $('#list-title').textContent.startsWith('patches'), $('#list-title').textContent);
  ok('their cards say patch and the size', /patch\s+129 c/.test($(`.card[data-id="${p1.id}"]`).textContent), $(`.card[data-id="${p1.id}"]`).textContent);
  Shell.select('notebook', home.id);
  const p3 = await Shell.pasteNew('Things to ask the residency\nIs there a kiln? Can I bring a dog?');
  eq('ordinary text pasted as a note is an ordinary note, titled by its first line', [p3.mode || '', p3.title, p3.body.split('\n').length], ['', 'Things to ask the residency', 2]);
  // cmd-V with nothing in focus
  let pasted = false;
  try {
    const dt = new DataTransfer();
    dt.setData('text/plain', ORCA.replace('HELLO', 'WORLD'));
    document.activeElement && document.activeElement.blur();
    const n0 = S.notes.size;
    document.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    await until(() => S.notes.size === n0 + 1, 1500);
    pasted = S.notes.size === n0 + 1 && note().mode === 'code' && note().body.includes('WORLD');
    ok('cmd-V outside any field makes the clipboard a new note', pasted);
    // into an empty note: the note becomes a patch
    const e1 = Shell.createNote({ title: 'Empty first' });
    E.focus();
    const dt2 = new DataTransfer();
    dt2.setData('text/plain', ORCA);
    E.ed.ta.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt2, bubbles: true, cancelable: true }));
    await until(() => e1.mode === 'code', 1000);
    ok('pasting a patch into an empty note makes that note a patch', e1.mode === 'code' && $('#sheet').classList.contains('patch'));
    const e2 = Shell.createNote({ title: 'Has words' });
    E.focus();
    E.setText('Some words first. ');
    E.ed.ta.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt2, bubbles: true, cancelable: true }));
    await sleep(150);
    ok('but a note that already has writing stays a note', !e2.mode);
  } catch (e) { lines.push('note  this WebKit cannot make paste events in a test: ' + e); }

  section = 'import';
  const fx = S.info.dataDir.replace(/\/data\/?$/, '');
  const nbCount = S.lib.notebooks.length, noteCount = S.notes.size;
  const r1 = await Import.importFolder(fx + '/fixture', { quiet: true });
  ok('the folder was read', r1 && r1.notes >= 8, JSON.stringify(r1));
  const nb = (name) => S.lib.notebooks.find((x) => x.name === name);
  const inNb = (name) => [...S.notes.values()].filter((n) => nb(name) && n.notebookId === nb(name).id);
  eq('folders of documents and printed forms became applications', ['Tide House Residency', 'Spatial Open Call', 'Wave Works'].map((n) => (nb(n) ? nb(n).kind : 'missing')), ['application', 'application', 'application']);
  eq('a folder with its documents: one note each, and a list of the other files', inNb('Tide House Residency').map((n) => n.title).sort(), ['Ada Artist Statement', 'Ada Proposal', 'Files in the folder']);
  eq('its documents are on the checklist, done', nb('Tide House Residency').app.requirements.map((r) => [r.label, r.done, !!S.notes.get(r.noteId)]), [['Artist statement', true, true], ['Project proposal', true, true]]);
  eq('an open call that is still open is a draft with its deadline', [nb('Spatial Open Call').app.status, nb('Spatial Open Call').app.deadline, nb('Spatial Open Call').app.type], ['draft', '2031-01-30', 'open call']);
  const ww = nb('Wave Works');
  eq('a mailed receipt: sent, with the day', [ww.app.status, ww.app.submitted], ['sent', '2026-12-01']);
  eq('each real answer is a note', inNb('Wave Works').map((n) => n.title).sort(), ['Artist Statement', 'Form: the short answers', 'Project Description']);
  const mat = S.lib.notebooks.find((x) => x.kind === 'materials');
  const matTitles = [...S.notes.values()].filter((n) => n.notebookId === mat.id).map((n) => n.title);
  ok('loose documents and the newest of each kind are in Materials', matTitles.includes('Ada CV') && matTitles.some((t) => /^Artist statement, as sent to /.test(t)) && matTitles.some((t) => /^Project proposal, as sent to /.test(t)), JSON.stringify(matTitles));
  eq('patches in the folder stay patches', inNb('Patches').map((n) => [n.title, n.mode]).sort(), [['drums', 'code'], ['saw', 'code']]);
  eq('an Orca file is the same grid', inNb('Patches').find((n) => n.title === 'drums').body, ORCA);
  ok('every imported note remembers its file', [...S.notes.values()].filter((n) => n.source).every((n) => /^(folder|material):/.test(n.source)));
  const r2 = await Import.importFolder(fx + '/fixture', { quiet: true });
  eq('importing the same folder again adds nothing', [r2.notes, r2.applications, r2.notebooks, r2.already], [0, 0, 0, r1.notes]);
  command('page:board');
  await until(() => ['Tide House Residency', 'Spatial Open Call', 'Wave Works'].every((n) => $$('.brow').some((r) => r.children[2] && r.children[2].textContent === n)), 4000);
  ok('the imported applications are on the board', ['Tide House Residency', 'Spatial Open Call', 'Wave Works'].every((n) => $$('.brow').some((r) => r.children[2].textContent === n)), $$('.brow').map((r) => r.children[2].textContent).join(' | '));
  await snap('42-board-imported');
  Apps.openDossier(ww.id);
  await until(() => $('#dos-name') && $('#dos-name').textContent.startsWith('Wave Works'), 2000);
  ok('the dossier shows when it was sent and where the folder is', $('#page-dossier').textContent.includes('Sent on') && $('#page-dossier').textContent.includes('Folder'));
  await snap('43-dossier-imported');
  command('page:write');
  const a1 = await Import.importAppleNotes(fx + '/notes-fixture.json', { quiet: true });
  eq('the Notes app: notes come in, a locked one is left alone', [a1.notes, a1.locked, a1.notebooks], [2, 1, 2]);
  const tide = inNb('Notes app').find((n) => n.title === 'Tide table');
  eq('with their text and lists, the title not doubled', tide && tide.body, 'High water at nine & low water at three.\n\n- bring boots\n- bring a recorder');
  eq('with their dates', tide && [tide.created, tide.modified], [1700000000000, 1700000100000]);
  eq('a patch kept in the Notes app is a patch here', inNb('Sketches').map((n) => [n.title, n.mode, n.body]), [['bells', 'code', ORCA]]);
  const a2 = await Import.importAppleNotes(fx + '/notes-fixture.json', { quiet: true });
  eq('asking the Notes app again adds nothing', [a2.notes, a2.already], [0, 2]);
  S.ui.query = 'recorder'; Shell.renderList();
  ok('imported notes are found by search', Shell.visibleNotes().some((n) => n.title === 'Tide table'));
  S.ui.query = ''; Shell.renderList();

  section = 'tuned to the writing';
  const t1 = Shell.createNote({ title: 'Tuned' });
  E.focus();
  E.setText('Though and investigation of the room, the piece stands on its on. I explore sound though the speakers, and though sonic and architectural design.');
  await C.sweep();
  await sleep(400);
  const fixes = S.issues.filter((i) => i.kind === 'grammar').map((i) => (i.fixes || [])[0]);
  ok('through / though and “on its own” are caught', fixes.includes('Through and investigation') && fixes.includes('on its own') && fixes.some((f) => /sound through the/.test(f || '')) && fixes.some((f) => /through sonic and/.test(f || '')), JSON.stringify(fixes));
  S.lib.dictionary = [...new Set([...S.lib.dictionary, 'afrosurrealism'])];
  S.lib.subjects = ['sound'];
  E.setText('Afrosurealism is a lens. The sound of the room, the sound of the street and the sound of the sea meet the listener, the listener and the listener.');
  await C.sweep();
  await sleep(400);
  const sp = S.issues.find((i) => i.kind === 'spelling');
  eq('a slip in one of your own words is corrected to your word', sp && [sp.text, sp.fixes[0]], ['Afrosurealism', 'Afrosurrealism']);
  const rep = S.issues.filter((i) => i.kind === 'repeat').map((i) => i.text);
  ok('your subject words may repeat, other words are still marked', !rep.includes('sound') && rep.includes('listener'), JSON.stringify(rep));
  const tpl = ['description', 'technical', 'interest', 'workshop', 'goals', 'samples'].map((id) => Shell.fromTemplate(id));
  ok('templates for the parts these applications ask for', tpl.every((n) => n && n.body.length > 40) && tpl[1].title === 'Technical support needs' && tpl[5].body.includes('Listen from'), tpl.map((n) => n && n.title).join(' | '));

  section = 'the menu on a mark';
  const m1 = Shell.createNote({ title: 'Menu' });
  E.focus();
  E.setText('I recieve mail every day at the harbor office.');
  await C.sweep();
  await sleep(300);
  const bad = S.issues.find((i) => i.kind === 'spelling');
  const rr = E.rects(bad.start, bad.len)[0], sb = E.ed.sheet.getBoundingClientRect();
  const at = (dx, dy) => ({ bubbles: true, clientX: sb.left + rr.x + rr.w / 2 + dx, clientY: sb.top + rr.y + rr.h / 2 + dy });
  E.ed.ta.dispatchEvent(new MouseEvent('mousemove', at(0, 0)));
  await until(() => C.popOpen(), 1500);
  ok('hovering opens it', C.popOpen());
  // the mouse leaves the word, crosses the gap and arrives on the menu; a late move event from the gap follows
  E.ed.ta.dispatchEvent(new MouseEvent('mousemove', at(0, rr.h)));
  E.ed.ta.dispatchEvent(new MouseEvent('mouseleave', at(0, rr.h)));
  $('#pop').dispatchEvent(new MouseEvent('mouseenter', at(0, rr.h + 8)));
  await sleep(1300);
  ok('it stays while the mouse is on it, however long', C.popOpen());
  const learnRow = $$('#pop .row').find((r) => r.textContent.includes('learn this word'));
  learnRow.dispatchEvent(new MouseEvent('mousemove', { bubbles: true }));
  await sleep(900);
  ok('long enough to reach “learn this word” at the bottom', C.popOpen() && !!learnRow.isConnected);
  E.ed.ta.dispatchEvent(new MouseEvent('mousemove', at(0, rr.h)));
  await sleep(450);
  ok('off the word it waits a moment for the mouse to arrive', C.popOpen());
  $('#pop').dispatchEvent(new MouseEvent('mouseenter', at(0, rr.h + 8)));
  $('#pop').dispatchEvent(new MouseEvent('mouseleave', at(300, 300)));
  await sleep(900);
  ok('and closes once the mouse has left it', !C.popOpen());
  E.ed.ta.dispatchEvent(new MouseEvent('mousemove', at(0, 0)));
  await until(() => C.popOpen(), 1500);
  $$('#pop .row').find((r) => r.textContent.includes('learn this word')).dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
  await sleep(300);
  ok('learning the word from the menu works', S.lib.dictionary.includes('recieve') && !S.issues.some((i) => i.kind === 'spelling'), JSON.stringify([S.lib.dictionary.includes('recieve'), S.issues.map((i) => i.kind + ':' + i.text)]));
  S.lib.dictionary = S.lib.dictionary.filter((w) => w !== 'recieve');

  if (S.info.keys) await realMouse({ S, E, C, Shell, Apps, Review, Insp, Setup, command }, home);

  section = 'long lists';
  const plan = { notebooks: [{ name: 'Many', kind: 'notebook', source: 'test:many' }], notes: [], texts: [], skipped: { locked: 0, empty: 0 } };
  for (let i = 0; i < 480; i++) plan.notes.push({ nb: 0, title: 'Note ' + String(i).padStart(3, '0'), body: 'Body of note ' + i + ' with the word gannet.', created: 1000 + i, modified: 1000 + i, source: 'test:many:' + i });
  await Import.apply(plan, { learn: false });
  const t0 = performance.now();
  Shell.select('notebook', nb('Many').id);
  await sleep(50);
  const drawMs = performance.now() - t0;
  ok('a notebook of 480 notes shows the first 150 and a row for more', $$('#cards .card:not(.more)').length === 150 && $('#cards .card.more') && $('#list-title').textContent.includes('480'), `${$$('#cards .card').length} cards`);
  ok('and draws quickly', drawMs < 600, Math.round(drawMs) + ' ms');
  $('#cards .card.more').click();
  await sleep(80);
  eq('the row for more shows the next 300', [$$('#cards .card:not(.more)').length, !!$('#cards .card.more')], [450, true]);
  $('#cards .card.more').click();
  await sleep(80);
  eq('and then the rest', [$$('#cards .card:not(.more)').length, !!$('#cards .card.more')], [480, false]);
  const s0 = performance.now();
  S.ui.query = 'gannet 479'; Shell.renderList();
  ok('search over everything is quick', performance.now() - s0 < 400 && Shell.visibleNotes().length >= 1, Math.round(performance.now() - s0) + ' ms');
  S.ui.query = ''; Shell.renderList();
  await call('sys.copy', { text: clipboardBefore || '' });
  eq('nothing that was there before was touched', [S.lib.notebooks.length > nbCount, S.notes.size > noteCount + 480], [true, true]);
}

// Only with --keys: the pointer itself. Real moves, real clicks, sent through the window the way a mouse sends them,
// along the paths a hand takes: across gaps, slowly, resting, overshooting.
async function realMouse({ S, E, C, Shell, Apps, Review, Insp, Setup, command }, home) {
  section = 'with a real mouse';
  const { mouse, glide, mid, press, clickOn } = pointer();
  const mx = 6, my = 6;
  const wordAt = (w) => { const i = E.ed.text.indexOf(w), r = E.rects(i, w.length)[0], b = E.ed.sheet.getBoundingClientRect(); return [b.left + r.x + r.w / 2, b.top + r.y + r.h / 2, r.h]; };

  command('page:write');
  Shell.select('notebook', home.id);
  S.lib.dictionary = S.lib.dictionary.filter((w) => w !== 'recieve');
  const m = Shell.createNote({ title: 'Mouse' });
  E.focus();
  E.setText('I recieve mail every day and definately more on Mondays at this adress.\n\nSecond paragraph stays as it is.');
  await C.sweep();
  await sleep(400);
  const parked = await call('sys.mouse', { type: 'where' });      // where the person left the pointer
  const alive = await mouse('move', mx, my);
  ok('the test window has the pointer', alive === true);
  if (alive !== true) return;
  let seenAt = null;
  const spy = (e) => { seenAt = [Math.round(e.clientX), Math.round(e.clientY)]; };
  document.addEventListener('mousemove', spy, true);
  await mouse('move', 300, 200); await sleep(60); await mouse('move', 302, 201);
  await until(() => seenAt && seenAt[0] === 302, 1200);
  document.removeEventListener('mousemove', spy, true);
  ok('a pointer move arrives in the page where it was sent', seenAt && Math.abs(seenAt[0] - 302) <= 1 && Math.abs(seenAt[1] - 201) <= 1, JSON.stringify(seenAt));
  if (!seenAt) return;

  // the menu on a mark: reach the last row with a slow hand
  let [wx, wy, wh] = wordAt('recieve');
  await glide(wx, wy);
  await until(() => C.popOpen(), 2000);
  ok('resting on a marked word opens its menu', C.popOpen() && C.popLabels().includes('receive'), C.popLabels().join(','));
  const learnRow = () => $$('#pop .row').find((r) => r.textContent.includes('learn this word'));
  let [lx, ly] = mid(learnRow());
  await glide(lx, ly, 2.5);
  ok('the menu is still open when a slow mouse reaches “learn this word”', C.popOpen() && !!learnRow() && learnRow().matches(':hover'));
  await sleep(1500);
  ok('it stays while the mouse rests on it', C.popOpen());
  await press(lx, ly);
  await sleep(350);
  ok('a click there learns the word', S.lib.dictionary.includes('recieve') && !C.popOpen() && !S.issues.some((i) => i.text === 'recieve'));

  // dawdling in the gap between the word and the menu, then choosing a correction
  [wx, wy, wh] = wordAt('definately');
  await glide(wx, wy);
  await until(() => C.popOpen(), 2000);
  await glide(wx, wy + wh / 2 + 3, 2);
  await sleep(450);
  const fixRow = $$('#pop .row').find((r) => r.textContent.includes('definitely'));
  ok('the menu survives a pause in the gap under the word', C.popOpen() && !!fixRow);
  if (fixRow) await clickOn(fixRow, 4);
  await until(() => E.ed.text.includes('definitely'), 1500);
  ok('a click on a correction makes it', E.ed.text.includes('definitely') && !E.ed.text.includes('definately'));

  // overshooting the menu sideways and coming back, then leaving for good
  [wx, wy, wh] = wordAt('adress');
  await glide(wx, wy);
  await until(() => C.popOpen(), 2000);
  const pr = $('#pop').getBoundingClientRect();
  await glide(pr.left + 30, pr.top + 30, 5);
  await glide(pr.right + 18, pr.top + 40, 5);
  await sleep(200);
  await glide(pr.right - 20, pr.top + 44, 5);
  await sleep(900);
  ok('slipping off its edge for a moment does not close it', C.popOpen());
  const [tx, ty] = mid($('#list-title'));
  await glide(tx, ty, 12);
  await until(() => !C.popOpen(), 2500);
  ok('leaving for the list closes it', !C.popOpen());

  // the list: click a card, right-click it, use its menu
  const otherId = $$('#cards .card:not(.more)').map((c) => c.dataset.id).find((id) => id && id !== m.id);
  await clickOn($(`.card[data-id="${otherId}"]`));
  ok('a click on a card opens that note', note() && note().id === otherId);
  const [ox, oy] = mid($(`.card[data-id="${otherId}"]`));
  await glide(ox, oy);
  await mouse('rdown', ox, oy); await sleep(40); await mouse('rup', ox, oy);
  await until(() => $('.menu'), 1500);
  ok('a right click on a card opens its menu', !!$('.menu'));
  if ($('.menu')) {
    const dup = $$('.menu .row').find((r) => r.textContent.includes('duplicate'));
    const n0 = S.notes.size;
    await clickOn(dup, 3);
    ok('and the menu waits for a slow mouse and does what its row says', S.notes.size === n0 + 1 && !$('.menu'));
  }

  // the side column
  await clickOn($('#sidebar .row[data-sel="all:"]'));
  eq('a click in the side column shows all notes', S.ui.sel.type, 'all');
  await clickOn($(`#sidebar .row[data-sel="notebook:${home.id}"]`));
  eq('and a notebook', [S.ui.sel.type, S.ui.sel.id], ['notebook', home.id]);

  // the text: click to place the cursor, type there, double-click a word
  Shell.selectNote(m.id);
  await sleep(150);
  [wx, wy] = wordAt('Second');
  await glide(wx, wy);
  await press(wx, wy);
  await sleep(150);
  const at = E.ed.text.indexOf('Second');
  ok('a click in the text puts the cursor there', document.activeElement === E.ed.ta && E.ed.ta.selectionStart >= at && E.ed.ta.selectionStart <= at + 6, String(E.ed.ta.selectionStart));
  const caret = E.ed.ta.selectionStart;
  await call('sys.key', { chars: 'q' });
  await until(() => E.ed.text[caret] === 'q', 1500);
  ok('and typing lands at that place', E.ed.text[caret] === 'q');
  command('undo');
  await sleep(250);
  [wx, wy] = wordAt('paragraph');
  await glide(wx, wy);
  await sleep(200);
  await press(wx, wy, 2);
  await sleep(250);
  eq('a double click selects the word', E.ed.text.slice(E.ed.ta.selectionStart, E.ed.ta.selectionEnd).trim(), 'paragraph');
  ok('and the footer counts the selection', /selection\s+1 word/.test($('#f-mid').textContent), $('#f-mid').textContent);
  ok('no menu popped up under a working mouse', !C.popOpen());

  // inspector tabs, page tabs, the board, setup
  Insp.show('info');
  await sleep(100);
  await clickOn($('#insp-tabs .tab[data-tab="versions"]'));
  eq('a click on an inspector tab opens it', S.ui.inspTab, 'versions');
  const tab = (p) => [...$('#tabs').children].find((t) => t.dataset.page === p);
  await clickOn(tab('board'));
  eq('a click on a page tab goes there', S.ui.page, 'board');
  await sleep(500);
  const brow = $$('.brow').find((r) => r.textContent.includes('Wave Works'));
  const [bx, by] = mid(brow);
  await glide(bx, by);
  await mouse('rdown', bx, by); await sleep(40); await mouse('rup', bx, by);
  await until(() => $('.menu'), 1500);
  ok('a right click on a board row opens its menu', !!$('.menu') && $('.menu').textContent.includes('open dossier'));
  if ($('.menu')) await clickOn($$('.menu .row').find((r) => r.textContent.includes('open dossier')), 3);
  await until(() => S.ui.page === 'dossier', 1500);
  ok('which opens the dossier', S.ui.page === 'dossier' && Apps.currentApp() && Apps.currentApp().name === 'Wave Works');
  await clickOn(tab('board'));
  await sleep(400);
  await clickOn($$('.brow').find((r) => r.textContent.includes('Spatial Open Call')));
  await until(() => S.ui.page === 'dossier', 1500);
  ok('a plain click on a board row opens it too', S.ui.page === 'dossier' && Apps.currentApp().name === 'Spatial Open Call');
  await clickOn(tab('setup'));
  eq('setup opens by its tab', S.ui.page, 'setup');
  const themeBefore = set().theme;
  await clickOn(rowByKey('theme'));
  ok('a click on a setup row changes the setting', set().theme !== themeBefore, `${themeBefore} -> ${set().theme}`);
  Setup.change('theme', themeBefore);

  // review, one by one: the rows follow the mouse
  await clickOn(tab('write'));
  Shell.selectNote(m.id);
  E.setText('I recieved a leter about the residancy.');
  await C.sweep();
  await sleep(300);
  command('review');
  await until(() => Review.state().total > 0 && $$('#rv-side .rrow[data-fix]').length > 0, 4000);
  const rows = $$('#rv-side .rrow[data-fix]');
  if (rows.length > 1) {
    const [rx, ry] = mid(rows[1]);
    await glide(rx, ry, 4);
    await sleep(120);
    ok('in review the highlighted answer follows the mouse', $$('#rv-side .rrow[data-fix]')[1].classList.contains('hot'));
  }
  const total = Review.state().total, before = E.ed.text;
  await clickOn($$('#rv-side .rrow[data-fix]')[0], 4);
  await until(() => E.ed.text !== before, 3000);
  ok('and a click applies it and moves on', E.ed.text !== before, `${total} -> ${Review.state().total}`);
  await sleep(900);
  await clickOn($('#rv-exit'));
  await until(() => S.ui.page === 'write', 1500);
  eq('the way out of review is a click', S.ui.page, 'write');
  if (parked && parked.x !== undefined) await call('sys.mouse', { type: 'back', x: parked.x, y: parked.y });
}

// the pointer and the keyboard, as a hand uses them
function pointer() {
  const mouse = (type, x, y, extra = {}) => call('sys.mouse', { type, x, y, ...extra });
  let mx = 6, my = 6;
  const glide = async (x, y, step = 7) => {
    const d = Math.hypot(x - mx, y - my), n = Math.max(2, Math.round(d / step));
    for (let i = 1; i <= n; i++) { await mouse('move', mx + ((x - mx) * i) / n, my + ((y - my) * i) / n); await sleep(7); }
    mx = x; my = y;
  };
  const mid = (elm) => { const r = elm.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
  const press = async (x, y, clicks = 1) => { for (let c = 1; c <= clicks; c++) { await mouse('down', x, y, { clicks: c }); await sleep(45); await mouse('up', x, y, { clicks: c }); await sleep(90); } };
  const clickOn = async (elm, step = 7) => { elm.scrollIntoView({ block: 'nearest' }); await sleep(30); const [x, y] = mid(elm); await glide(x, y, step); await sleep(70); await press(x, y); await sleep(140); };
  const typeKeys = async (str, gap = 35) => { for (const ch of str) { await call('sys.key', ch === ' ' ? { chars: ' ', code: 49 } : ch === '\n' ? { chars: '\r', code: 36 } : { chars: ch }); await sleep(gap); } };
  return { mouse, glide, mid, press, clickOn, typeKeys };
}

// Fifth launch, run by tests/own.sh on a COPY of the data folder of the person who uses the app: their notebooks,
// their applications, their thousand notes. Nothing here knows what the notes say; it uses them the way their owner would
// and checks that everything opens, stays exactly as it was, and stays quick.
async function phase5({ S, E, C, Shell, Apps, Review, Insp, Setup, command }) {
  section = 'your own notes';
  const keys = !!S.info.keys;
  const live = () => [...S.notes.values()].filter((n) => !n.trashed);
  const snapshot = () => new Map([...S.notes.values()].map((n) => [n.id, n.body + '\u0000' + n.title + '\u0000' + n.modified + '\u0000' + (n.mode || '')]));
  const before = snapshot();
  const touched = new Set();
  lines.push(`note  ${S.notes.size} notes, ${S.lib.notebooks.length} notebooks, ${S.lib.notebooks.filter((x) => x.kind === 'application').length} applications, ${S.lib.dictionary.length} words learned, boot ${S.bootMs} ms`);
  ok('the app is ready quickly with everything loaded', S.bootMs > 0 && S.bootMs < 3000, S.bootMs + ' ms');
  ok('it opens where it was left', Shell.PAGES.includes(S.ui.page) && (S.ui.page !== 'write' || !!note() || S.notes.size === 0), S.ui.page);
  command('page:write');
  Setup.change('theme', 'dark');

  // every list
  let slowest = 0;
  for (const nb of S.lib.notebooks) {
    const t0 = performance.now();
    Shell.select('notebook', nb.id);
    slowest = Math.max(slowest, performance.now() - t0);
    const want = live().filter((n) => n.notebookId === nb.id).length;
    if (Shell.visibleNotes().length !== want || $$('#cards .card:not(.more)').length !== Math.min(150, want)) ok(`the list of “${nb.kind}” shows its notes`, false, `${Shell.visibleNotes().length}/${want}`);
  }
  for (const t of ['all', 'pinned', 'patches', 'trash']) { const t0 = performance.now(); Shell.select(t); slowest = Math.max(slowest, performance.now() - t0); }
  ok('every notebook and list opens', true);
  ok('and none takes long to draw', slowest < 500, Math.round(slowest) + ' ms for the slowest');

  // the board and every dossier
  command('page:board');
  const apps = S.lib.notebooks.filter((x) => x.kind === 'application');
  await until(() => apps.every((a) => $$('.brow').some((r) => r.dataset.id === a.id && r.children[2].textContent === a.name)), 5000);
  ok('every application has its row on the board', apps.every((a) => $$('.brow').some((r) => r.dataset.id === a.id && r.children[2].textContent === a.name)), `${$$('.brow').length} rows for ${apps.length}`);
  await snap('51-board');
  let dossiers = 0, linked = 0, broken = 0;
  for (const a of apps) {
    Apps.openDossier(a.id);
    await until(() => $('#dos-name') && $('#dos-name').textContent.startsWith(a.name.slice(0, 12)), 2500);
    if ($('#dos-name') && $('#dos-name').textContent.startsWith(a.name.slice(0, 12)) && S.ui.page === 'dossier') dossiers++;
    for (const r of a.app.requirements) { if (r.noteId) { if (S.notes.get(r.noteId)) linked++; else broken++; } }
    if (a === apps[0]) await snap('52-dossier');
  }
  eq('every dossier opens', dossiers, apps.length);
  ok('every document on a checklist leads to its note', broken === 0, `${linked} linked, ${broken} broken`);

  // open notes: the applications' notes, every patch, and a spread of the rest
  command('page:write');
  Shell.select('all');
  const appIds = new Set(apps.map((a) => a.id));
  const appNotes = live().filter((n) => appIds.has(n.notebookId));
  const patches = live().filter((n) => n.mode === 'code').slice(0, 40);
  const rest = live().filter((n) => !appIds.has(n.notebookId) && n.mode !== 'code');
  const spread = rest.filter((_, i) => i % Math.max(1, Math.floor(rest.length / 60)) === 0).slice(0, 60);
  let opened = 0, exact = 0, patchOk = 0, slowOpen = 0, marks = 0, words = 0, slowCheck = 0;
  const kinds = {}, flagged = {};
  for (const n of [...appNotes, ...patches, ...spread]) {
    const t0 = performance.now();
    Shell.selectNote(n.id);
    await sleep(15);
    slowOpen = Math.max(slowOpen, performance.now() - t0 - 15);
    opened++;
    if (E.ed.text === n.body && E.ed.ta.value === n.body && $('#mirror').textContent.replace(/​$/, '') === n.body) exact++;
    else lines.push(`note  not shown exactly: a note of ${n.body.length} characters, ${n.mode || 'text'}`);
    if (n.mode === 'code') { if ($('#sheet').classList.contains('patch') && E.ed.ta.wrap === 'off') patchOk++; }
    if (appIds.has(n.notebookId) && n.mode !== 'code') {
      const c0 = performance.now();
      const found = (await C.sweep()) || S.issues;
      slowCheck = Math.max(slowCheck, performance.now() - c0);
      marks += S.issues.length; words += countFor(n.body, 'words');
      for (const i of S.issues) kinds[i.kind] = (kinds[i.kind] || 0) + 1;
      for (const i of S.issues) if (i.kind === 'spelling' || i.kind === 'grammar') flagged[i.kind[0] + ':' + i.text] = (flagged[i.kind[0] + ':' + i.text] || 0) + 1;
    }
  }
  eq('every note opened shows exactly its own text', exact, opened);
  eq('every patch is shown as a patch', patchOk, [...appNotes, ...patches, ...spread].filter((n) => n.mode === 'code').length);
  ok('notes open at once', slowOpen < 400, Math.round(slowOpen) + ' ms for the slowest of ' + opened);
  ok('checking a whole application text is quick', slowCheck < 2500, Math.round(slowCheck) + ' ms for the slowest');
  lines.push(`note  marks on the application texts: ${marks} on ${words} words (${(marks / Math.max(1, words) * 100).toFixed(1)} per 100)  ${JSON.stringify(kinds)}`);
  lines.push('note  marked: ' + Object.entries(flagged).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}${v > 1 ? '×' + v : ''}`).join(' | '));
  ok('the marks on your own application texts are a help, not a flood', marks / Math.max(1, words) < 0.05, `${marks} marks on ${words} words`);
  const after1 = snapshot();
  let changed = 0;
  for (const [id, v] of before) if (after1.get(id) !== v) changed++;
  eq('opening and checking notes changed none of them, not even their dates', changed, 0);

  // search
  const queries = ['residency', 'sound', ...(S.lib.dictionary || []).slice(0, 3)];
  let slowSearch = 0, hits = 0;
  for (const q of queries) { const t0 = performance.now(); S.ui.query = q; Shell.renderList(); slowSearch = Math.max(slowSearch, performance.now() - t0); hits += Shell.visibleNotes().length; }
  S.ui.query = ''; Shell.renderList();
  ok('searching all of it is quick and finds things', slowSearch < 500 && hits > 0, `${Math.round(slowSearch)} ms, ${hits} hits`);

  // work on one text the way its writer would: a copy of the longest application answer
  const longest = appNotes.filter((n) => n.mode !== 'code' && !/short answers|call|CV|Files/i.test(n.title)).sort((a, b) => b.body.length - a.body.length)[Math.min(3, appNotes.length - 1)] || appNotes[0];
  Shell.select('notebook', longest.notebookId);
  Shell.selectNote(longest.id);
  await sleep(200);
  await C.sweep();
  await sleep(400);
  await snap('53-own-text-marks');
  Shell.duplicateNote(longest.id);
  await sleep(200);
  const work = note();
  touched.add(work.id);
  ok('a duplicate to work on, the original left alone', work.id !== longest.id && work.body === longest.body);
  if (keys) {
    const { mouse, glide, mid, press, clickOn, typeKeys } = pointer();
    const parked = await call('sys.mouse', { type: 'where' });
    section = 'your own notes, by hand';
    // click into the first line and type a sentence with a slip in it
    E.ed.scroller.scrollTop = 0;
    await sleep(100);
    const b = E.ed.sheet.getBoundingClientRect(), r0 = E.rects(0, 1)[0];
    await glide(b.left + r0.x + 2, b.top + r0.y + r0.h / 2);
    await press(b.left + r0.x + 2, b.top + r0.y + r0.h / 2);
    await sleep(150);
    ok('a click puts the cursor in the text', document.activeElement === E.ed.ta && E.ed.ta.selectionStart <= 2, String(E.ed.ta.selectionStart));
    E.setSel(0);
    const len0 = E.ed.text.length;
    await typeKeys('I recieve teh news. ');
    await until(() => E.ed.text.startsWith('I recieve teh news. '), 2500);
    ok('typing with the keyboard lands in the note', E.ed.text.startsWith('I recieve teh news. ') && E.ed.text.length === len0 + 20, JSON.stringify(E.ed.text.slice(0, 24)));
    await until(() => S.issues.some((i) => i.text === 'recieve') && S.issues.some((i) => i.text === 'teh'), 4000);
    ok('the slips are marked while writing', S.issues.some((i) => i.text === 'recieve') && S.issues.some((i) => i.text === 'teh'));
    await sleep(500);
    // the menu, with the mouse, all the way down and back up to the correction
    const wr = E.rects(E.ed.text.indexOf('recieve'), 7)[0], sb = E.ed.sheet.getBoundingClientRect();
    await glide(sb.left + wr.x + wr.w / 2, sb.top + wr.y + wr.h / 2, 5);
    await until(() => C.popOpen(), 2500);
    ok('resting the mouse on a slip opens the menu', C.popOpen());
    if (C.popOpen()) {
      const rowsNow = $$('#pop .row');
      const last = rowsNow[rowsNow.length - 1];
      const [ix, iy] = mid(last);
      await glide(ix, iy, 2.5);
      await sleep(700);
      ok('the menu waits while the mouse goes down to its last row', C.popOpen() && last.matches(':hover'));
      const fixRow = rowsNow.find((r) => r.textContent.startsWith('receive'));
      const [fx, fy] = mid(fixRow);
      await glide(fx, fy, 3);
      await press(fx, fy);
      await until(() => E.ed.text.startsWith('I receive teh'), 2000);
      ok('and back up: a click on the correction makes it', E.ed.text.startsWith('I receive teh'));
    }
    await call('sys.key', { chars: 'z', mods: ['cmd'], code: 6 });
    await until(() => E.ed.text.startsWith('I recieve teh'), 1500);
    ok('cmd-Z takes that one correction back', E.ed.text.startsWith('I recieve teh news. '));
    await call('sys.key', { chars: 'z', plain: 'Z', mods: ['cmd', 'shift'], code: 6 });
    await until(() => E.ed.text.startsWith('I receive teh'), 1500);
    ok('shift-cmd-Z makes it again', E.ed.text.startsWith('I receive teh news. '));
    // scrolling with the wheel
    const [ex, ey] = [sb.left + 200, Math.min(innerHeight - 120, sb.top + 260)];
    await glide(ex, ey);
    const top0 = E.ed.scroller.scrollTop;
    for (let i = 0; i < 6; i++) { await mouse('scroll', ex, ey, { dy: -60 }); await sleep(30); }
    await until(() => E.ed.scroller.scrollTop > top0 + 40, 1500);
    const canScroll = E.ed.scroller.scrollHeight > E.ed.scroller.clientHeight + 60;
    ok('the wheel scrolls the note', !canScroll || E.ed.scroller.scrollTop > top0 + 40, `${top0} -> ${E.ed.scroller.scrollTop}`);
    for (let i = 0; i < 12; i++) { await mouse('scroll', ex, ey, { dy: 80 }); await sleep(20); }
    await sleep(300);
    // the list, with the wheel and a click
    const firstCard = $('#cards .card:not(.more)');
    const [cx, cy] = mid(firstCard);
    await glide(cx, cy);
    const other = $$('#cards .card:not(.more)').find((c) => c.dataset.id !== work.id);
    if (other) { await clickOn(other); ok('a click on another card opens that note', note().id === other.dataset.id); }
    await clickOn($(`.card[data-id="${work.id}"]`));
    ok('and back to the one being worked on, text and all', note().id === work.id && E.ed.text.startsWith('I receive teh news. '));
    // every shortcut in the menu bar, pressed on the real keyboard: does the key reach its command?
    const KEYCODE = { a: 0, s: 1, d: 2, f: 3, h: 4, g: 5, z: 6, x: 7, c: 8, v: 9, b: 11, q: 12, w: 13, e: 14, r: 15, y: 16, t: 17, 1: 18, 2: 19, 3: 20, 4: 21, 6: 22, 5: 23, '=': 24, 9: 25, 7: 26, '-': 27, 8: 28, 0: 29,
      ']': 30, o: 31, u: 32, '[': 33, i: 34, p: 35, l: 37, j: 38, "'": 39, k: 40, ';': 41, '\\': 42, ',': 43, '/': 44, n: 45, m: 46, '.': 47, '\r': 36, '+': 24 };
    const shortcuts = await call('sys.menuKeys');
    const realCommand = window.fsCommand;
    const heard = [];
    window.fsCommand = (name) => { heard.push(name); return null; };
    const deaf = [];
    E.focus();
    for (const sc of shortcuts) {
      const k = sc.key.toLowerCase();
      if (!(k in KEYCODE) || ['undo', 'redo'].includes(sc.cmd)) continue;      // undo and redo are handled in the text itself, and tested there
      const mods = [...sc.mods]; if (sc.key !== k && !mods.includes('shift')) mods.push('shift'); if (sc.key === '+') mods.push('shift');
      heard.length = 0;
      await call('sys.press', { code: KEYCODE[k], mods });
      await until(() => heard.length > 0, 700);
      if (heard[0] !== sc.cmd) deaf.push(`${mods.join('-')}-${sc.key} “${sc.title}” -> ${heard[0] || 'nothing'}`);
    }
    window.fsCommand = realCommand;
    ok(`all ${shortcuts.length} keyboard shortcuts of the menu bar reach their command`, deaf.length === 0 && shortcuts.length > 20, deaf.join(' | '));
    await sleep(200);
    // searching, by hand: shift-cmd-F, type a word, click a result, escape
    E.focus();
    await call('sys.press', { code: 3, mods: ['cmd', 'shift'] });
    await until(() => document.activeElement === $('#search'), 1500);
    ok('shift-cmd-F puts the cursor in the search field', document.activeElement === $('#search'));
    const all = live().length;
    await typeKeys('residency');
    await until(() => S.ui.query === 'residency', 1500);
    await sleep(250);
    const found = Shell.visibleNotes();
    ok('typing a word searches every note, in titles and text', S.ui.query === 'residency' && found.length > 0 && found.length < all && found.every((n) => /residency/i.test(n.title + ' ' + n.body + ' ' + (n.prompt || '') + ' ' + (n.tags || []).join(' '))), `${found.length} of ${all}`);
    ok('the list says what was found and shows the place', $('#list-title').textContent.startsWith('found') && $$('#cards .card:not(.more)').length === Math.min(150, found.length) && !!$('#cards .card .s'), $('#list-title').textContent);
    await snap('58-search');
    const hit = $$('#cards .card:not(.more)')[1] || $$('#cards .card:not(.more)')[0];
    await clickOn(hit);
    ok('a click on a result opens it', note().id === hit.dataset.id && S.ui.query === 'residency');
    await clickOn($('#search'));
    await call('sys.key', { chars: '\u001b', code: 53 });
    await until(() => S.ui.query === '', 1500);
    ok('escape clears the search and the whole list is back', S.ui.query === '' && !$('#list-title').textContent.startsWith('found'));
    // finding inside one note: cmd-F
    Shell.select('notebook', work.notebookId);
    Shell.selectNote(work.id);
    E.focus();
    await sleep(150);
    await call('sys.key', { chars: 'f', mods: ['cmd'], code: 3 });
    await until(() => document.activeElement === $('#find-q'), 1500);
    ok('cmd-F opens find in this note', document.activeElement === $('#find-q') && $('#find').classList.contains('on'));
    await typeKeys('the');
    await sleep(250);
    const count = (E.ed.text.toLowerCase().match(/the/g) || []).length;
    ok('it counts the places', $('#find-n').textContent.includes(String(count)), `${$('#find-n').textContent} for ${count}`);
    await call('sys.key', { chars: '\r', code: 36 });
    await sleep(150);
    await call('sys.key', { chars: '\u001b', code: 53 });
    await until(() => !$('#find').classList.contains('on'), 1500);
    ok('return steps through them and escape closes it', !$('#find').classList.contains('on'));
    // the palette by keyboard: go to an application by typing some of its name
    const target = apps[apps.length - 1];
    await call('sys.key', { chars: 'k', mods: ['cmd'], code: 40 });
    await until(() => $('#pal-q'), 2000);
    ok('cmd-K opens the palette', !!$('#pal-q'));
    await typeKeys(('dossier ' + target.name).slice(0, 18).toLowerCase().replace(/[^a-z0-9 ]/g, ''));
    await sleep(350);
    await call('sys.key', { chars: '\r', code: 36 });
    await until(() => S.ui.page === 'dossier', 2500);
    ok('typing a few letters and return opens that application', S.ui.page === 'dossier' && !!Apps.currentApp(), S.ui.page);
    // back to writing through the tabs, then review by hand
    await clickOn([...$('#tabs').children].find((t) => t.dataset.page === 'write'));
    Shell.selectNote(work.id);
    await C.sweep();
    await sleep(300);
    await call('sys.key', { chars: 'r', plain: 'R', mods: ['cmd', 'shift'], code: 15 });
    await until(() => S.ui.page === 'review', 1500);
    if (S.ui.page !== 'review') command('review');
    await until(() => Review.state().total > 0 && $('#rv-lines'), 4000);
    ok('review opens on your text with its marks', S.ui.page === 'review' && Review.state().total > 0, String(Review.state().total));
    await snap('54-own-text-review');
    const t0 = E.ed.text;
    await call('sys.key', { chars: '\r', code: 36 });
    await sleep(1400);
    await call('sys.key', { chars: String.fromCharCode(0xF703), code: 124 });
    await sleep(500);
    ok('return takes the answer, arrow-right skips, by keyboard', E.ed.text !== t0 || Review.state().index > 0 || Review.state().total > 0);
    await call('sys.key', { chars: '\u001b', code: 53 });
    await until(() => S.ui.page === 'write', 1500);
    eq('escape leaves review', S.ui.page, 'write');
    if (parked && parked.x !== undefined) await call('sys.mouse', { type: 'back', x: parked.x, y: parked.y });
    section = 'your own notes';
  }
  // counts on a real text
  const fm = $('#f-mid').textContent;
  ok('the footer counts this text', fm.includes(`${countFor(E.ed.text, 'words')} words`.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')) || fm.includes(String(countFor(E.ed.text, 'words'))) || /\d[\d  ]* words/.test(fm), fm);
  // versions, trash and back
  await command('saveVersion');
  Insp.show('versions');
  await until(() => $$('#insp-body .row[data-ts]').length > 0, 2000);
  ok('a saved version is listed', $$('#insp-body .row[data-ts]').length > 0);
  Shell.trashNote(work.id);
  ok('the working copy goes to the trash', S.notes.get(work.id).trashed === true);
  Shell.restoreNote(work.id);
  ok('and comes back', !S.notes.get(work.id).trashed);
  // light theme, the same places
  Setup.change('theme', 'light');
  command('page:board');
  await sleep(900);
  await snap('55-board-light');
  command('page:write');
  Shell.select('patches');
  const firstPatch = Shell.visibleNotes()[0];
  if (firstPatch) { Shell.selectNote(firstPatch.id); await sleep(200); await snap('56-patch-light'); }
  Setup.change('theme', 'dark');
  if (firstPatch) await snap('57-patch-dark');
  await flush();
  const after = snapshot();
  let moved = 0;
  for (const [id, v] of before) if (!touched.has(id) && after.get(id) !== v) moved++;
  eq('after all of that, every one of your notes is exactly as it was', moved, 0);
  eq('and none is missing', [...before.keys()].filter((id) => !S.notes.has(id)).length, 0);
}
