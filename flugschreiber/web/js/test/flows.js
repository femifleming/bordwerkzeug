// Sixth launch: the whole way from a link to a remembered deadline, and from a backup to a mended notebook, in the
// real app on throw-away data. The pages come from tests/call-server.mjs; every person and place in them is invented.
import { call, flush, set, saveLib, saveNote, notesIn, SCHEMES } from '../ui/state.js';
import { newNote } from '../core/model.js';
import { closeLayer, layerOpen } from '../ui/dialogs.js';

export async function flows({ S, Shell, Apps, Setup, Planner, Intake, Backup, Shows, Ask, Insp, command }, t) {
  const { ok, eq, until, sleep, snap, $, $$, key, setInput, contrastOk, section } = t;
  const Y = new Date().getFullYear() + 1;
  const at = 'http://127.0.0.1:18766';
  const apps = () => S.lib.notebooks.filter((n) => n.kind === 'application');
  const add = (nb, title, body) => { const n = newNote(nb, { title, body }); S.notes.set(n.id, n); saveNote(n, { now: true }); return n; };

  // a restore ends with a report that waits for a click
  const carry = async (got, how) => {
    const p = Backup.carryOut(got, how);
    const seen = await until(() => $('.bk-report'), 15000);
    if (seen) $('.bk-report #dlg-ok').click();
    return seen ? p : null;
  };

  section('an event from the old calendar');
  const old = { id: 'evt-old', title: 'Tide Hall concert', date: `${Y}-02-20`, note: 'bring the long cable', color: 'blue', extra: 'kept' };
  S.lib.calendar = { events: [{ ...old }] };
  saveLib(); await flush();
  command('page:planner'); await sleep(250);
  Planner.showView('agenda'); await sleep(150);
  ok('shows in the planner', !!(await until(() => $('[data-event="evt-old"]'))));
  eq('and keeps every key it had', Object.fromEntries(Object.keys(old).map((k) => [k, S.lib.calendar.events[0][k]])), old);

  section('from a link to the planner');
  const n0 = apps().length;
  const quick = $('#pl-quick');
  setInput(quick, at + '/moving'); key(quick, 'Enter');
  ok('the page is read and laid out', !!(await until(() => $('.in-review'), 15000)));
  eq('nothing is written before the look', apps().length, n0);
  await snap('60-review');
  $('#dlg-ok').click();
  await until(() => S.ui.page === 'dossier' && apps().length === n0 + 1);
  const nb = apps().find((x) => /Quiet Pier/.test(x.name)), a = nb && nb.app;
  ok('an application is made', !!nb, apps().map((x) => x.name).join());
  eq('deadline, time, answer and stay', [a.deadline, a.deadlineTime, a.notify, a.starts, a.ends], [`${Y}-03-03`, '17:00', `${Y}-04-10`, `${Y}-06-01`, `${Y}-06-28`]);
  ok('award and contact', /1,?800/.test(a.amount || '') && a.contact === 'hello@quietpier.example', `${a.amount} ${a.contact}`);
  const labels = a.requirements.map((r) => r.label).join(' | ');
  ok('the documents, with their limits', /statement/i.test(labels) && /proposal/i.test(labels) && /CV/.test(labels) && a.requirements.some((r) => r.limit && r.limit.n === 250) && a.requirements.some((r) => r.limit && r.limit.n === 600), labels);
  eq('the text of the call is kept', notesIn(nb.id).filter((n) => /^The call/.test(n.title)).length, 1);
  await snap('61-dossier');
  command('page:planner'); Planner.showView('agenda'); await sleep(200);
  ok('the deadline is in the planner', $$(`[data-app="${nb.id}"]`).some((x) => x.dataset.kind === 'deadline'));
  ok('so are the steps before it', $$(`[data-app="${nb.id}"]`).some((x) => x.dataset.kind === 'step'));
  await call('remind.state');
  await sleep(1900); await snap('62-planner');

  section('reading it again');
  await call('net.read', { url: at + '/move' });
  const again = Intake.readLink(at + '/moving', nb);
  await until(() => $('.in-review'), 15000);
  ok('the new deadline is shown beside the old', !!$('.in-dl .in-was'));
  eq('nothing changes on its own', a.deadline, `${Y}-03-03`);
  $('.in-dl .in-tick').click(); await sleep(60); $('#dlg-ok').click(); await again; await sleep(100);
  eq('what was ticked is taken over', [a.deadline, apps().length], [`${Y}-03-17`, n0 + 1]);

  section('a page that is not there');
  const gone = Intake.readLink(at + '/gone');
  ok('it says why, and asks for the text', !!(await until(() => $('.in-fail'), 25000)) && /404|no page/.test($('#in-why').textContent), $('#in-why') ? $('#in-why').textContent : '');
  closeLayer(); await gone;
  eq('no empty application is left', apps().length, n0 + 1);

  section('backup and restore');
  const book = S.lib.notebooks.find((n) => n.kind === 'notebook');
  const one = add(book.id, 'Fog signals', 'Three short, one long.'), two = add(book.id, 'Tide tables', 'High water at six.');
  await flush();
  const b = await Backup.backupNow();
  ok('a backup is made', b && b.ok, JSON.stringify(b));
  one.body = 'Written after the backup.'; await saveNote(one, { now: true });
  S.notes.delete(two.id); await call('store.deleteNote', { id: two.id });
  const later = add(book.id, 'Newer', 'Made after the backup.');
  await flush();
  const got = await Backup.readIn({ name: b.name });
  const added = await carry(got, { ids: [book.id], mode: 'add' });
  ok('add: it went through', added && !added.error, JSON.stringify(added || null).slice(0, 200));
  ok('add: the missing note is back', S.notes.has(two.id) && S.notes.get(two.id).body === 'High water at six.');
  eq('add: the changed note stays as it is', S.notes.get(one.id).body, 'Written after the backup.');
  ok('add: the older text stands beside it', notesIn(book.id).some((n) => n.id !== one.id && n.body === 'Three short, one long.'));
  const count = S.notes.size;
  await carry(got, { ids: [book.id], mode: 'add' });
  eq('add twice: no doubles', S.notes.size, count);
  await carry(got, { ids: [book.id], mode: 'replace' });
  eq('replace: the older text is back', S.notes.get(one.id).body, 'Three short, one long.');
  const vs = await call('store.versions', { noteId: one.id });
  let kept = false; for (const v of vs) if ((await call('store.version', { noteId: one.id, ts: v.ts })).body === 'Written after the backup.') kept = true;
  ok('replace: the newer text is a saved version', kept);
  ok('replace: notes made since are untouched', S.notes.get(later.id)?.body === 'Made after the backup.');
  await flush();
  const disk = await call('store.load');
  eq('the disk agrees', [disk.notes.length, disk.library.notebooks.length], [S.notes.size, S.lib.notebooks.length]);

  section('shows from a page');
  const evs = S.lib.calendar.events, own = JSON.stringify(evs), e0 = evs.length;
  let sh = Shows.bring(at + '/shows'); await until(() => /to add/.test($('.dialog')?.textContent || ''), 15000);
  ok('it says what comes and what is left out', /2 shows to add/.test($('.dialog').textContent) && /Old night/.test($('.dialog').textContent), $('.dialog').textContent);
  $('#dlg-ok').click(); sh = await sh;
  eq('two are added', [sh.add, S.lib.calendar.events.length], [2, e0 + 2]);
  eq('what was there is untouched', JSON.stringify(S.lib.calendar.events.slice(0, e0)), own);
  const wk = S.lib.calendar.events.find((e) => e.title === 'Knots workshop');
  eq('its fields', [wk.kind, wk.place, wk.city, wk.remind, /knots\.html$/.test(wk.url)], ['workshop', 'Lamp Room', 'Port Example, RI', [], true]);
  eq('the remark is its note', S.lib.calendar.events.find((e) => /Ada Example live/.test(e.title)).note, 'first show');
  await Shows.bring(at + '/shows'); eq('again: no doubles', S.lib.calendar.events.length, e0 + 2);
  command('page:planner'); Planner.showView('agenda'); await sleep(100); $('#pl-earlier').click(); await sleep(100);
  ok('the agenda goes back to the oldest one', $('#pl-agenda').textContent.includes('Knots workshop'));
  $('#pl-earlier').click();
  await flush(); eq('saved', (await call('store.load')).library.calendar.events.length, e0 + 2);

  section('the sky');
  command('page:planner'); await sleep(200);
  Planner.showView('sky'); await sleep(300);
  ok('a figure, eight planets, a year and a loop', /^\d+$/.test($('#sk-days').textContent) && $$('.sk-tile').length === 8 && $$('#sk-year path.sk-bk').length === 8 && !!$('#sk-loop svg'));
  $('.sk-tile[data-planet="saturn"]').click(); await sleep(50);
  ok('another planet', $('#sk-loop').dataset.planet === 'saturn' && $('.sk-tile.on').dataset.planet === 'saturn');
  await snap('62-sky');
  Planner.showView('timeline'); await sleep(100);
  ok('retrogrades in the timeline', $$('.pl-lane[data-lane="sky"] .sk-run').length > 4);
  $('.sk-run').click(); await sleep(50); eq('a bar opens the page', S.ui.planView, 'sky');
  const before = JSON.stringify([S.lib.calendar, S.lib.notebooks]);
  Setup.change('sky', false); Planner.showView('timeline'); await sleep(50);
  ok('switched off, nothing of it is left', !$('.sk-run') && !$('#pl-sky'));
  Setup.change('sky', true); await sleep(50);
  ok('it writes nothing into your data', JSON.stringify([S.lib.calendar, S.lib.notebooks]) === before);

  section('colours');
  const boxes = {}, tints = {}, layout = () => ['#sidebar', '#list', 'header', 'footer'].map((q) => { const r = $(q)?.getBoundingClientRect(); return r ? [r.width, r.height].map(Math.round) : 0; });
  eq('the first colours are the default', S.lib.settings.scheme, 'flight');
  command('page:write');
  for (const s of SCHEMES) for (const th of ['dark', 'light']) {
    Setup.change('scheme', s.id); Setup.change('theme', th); await sleep(60);
    boxes[JSON.stringify(layout())] = 1;
    ok(`${s.id} ${th}: marks can be read`, document.body.dataset.scheme === s.id && document.body.dataset.theme === th && contrastOk($('#hl-style').textContent), contrastOk.bad);
    for (const [what, v] of [['link', /md-link\) \{ color: ([^;]+)/.exec($('#hl-style').textContent)[1]], ['selection', getComputedStyle(document.body).getPropertyValue('--sel').trim()]]) (tints[`${what} ${th}`] ||= new Set()).add(v);
    await snap(`63-${s.id}-${th}`);
  }
  for (const [k, v] of Object.entries(tints)) eq(`${k}: every scheme has its own highlight`, v.size, SCHEMES.length);
  eq('only the colours differ', Object.keys(boxes).length, 1);
  command('colours'); await sleep(50);
  ok('the menu goes to the next colours', set().scheme === SCHEMES[0].id && typeof set().scheme === 'string', String(set().scheme));
  Setup.change('theme', 'dark');
  if (layerOpen()) closeLayer();

  section('the planner from close by');
  {
    const iso = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10), kept = S.lib.calendar.events, zoom = S.ui.planZoom;
    const made = [['10:00', '12:30', 'sound check'], ['14:00', '', 'lunch with the crew'], ['15:30', '17:00', 'rehearsal'], ['18:00', '', 'doors'], ['20:00', '21:30', 'concert'], ['22:00', '', 'load out']]
      .map(([time, endTime, title], k) => ({ id: 'evt-close-' + k, title, date: iso, time, endTime, kind: 'show', place: 'Tide Hall' }));
    S.lib.calendar.events = [...kept, ...made];
    command('page:planner'); Planner.showView('month'); await sleep(150);
    const cell = $(`.pl-cell[data-day="${iso}"]`);
    ok('a full day shows its entries with their times', made.every((e) => cell.textContent.includes(`${e.time} ${e.title}`)), cell.textContent);
    ok('and none is cut off at the bottom', [...cell.querySelectorAll('.pl-chip')].every((c) => c.getBoundingClientRect().bottom <= cell.getBoundingClientRect().bottom + 1));
    await sleep(3000);   // the page has come in and the message is gone: this picture is in the manual
    await snap('66-month-full');
    S.ui.planZoom = 2; Planner.showView('timeline');
    const t0 = performance.now();
    for (let k = 0; k < 2; k++) key(document, '+');
    const took = performance.now() - t0;
    await sleep(150);
    eq('+ goes down to half a day', S.ui.planZoom, 0);
    ok('drawn fast enough', took < 1500, Math.round(took) + ' ms');
    const box = (n) => $(`.pl-item[data-event="evt-close-${n}"]`).getBoundingClientRect();
    eq('entries stand at their hour and are as long as they take', [Math.round((box(4).left - box(0).left) / 5), Math.round(box(0).width / 5)], [Math.round(204 * 10 / 24 / 5), Math.round(204 * 2.5 / 24 / 5)]);
    ok('hours and days are in the head', !!$('#pl-hours text') && /^[a-z]{3} \d+$/i.test($('.pl-day').textContent), $('.pl-day').textContent);
    await snap('67-timeline-close');
    S.lib.calendar.events = kept; S.ui.planZoom = zoom; Planner.showView('timeline');
  }

  section('help');
  command('help'); await sleep(100);
  const all = $$('.row.help').length;
  ok('the sheet lists the keys', all > 30 && document.activeElement === $('#help-q'), String(all));
  await snap('68-help');
  setInput($('#help-q'), 'undo review');
  ok('the line at the top searches it', $$('.row.help').length >= 1 && $$('.row.help').length < 6 && /shift z/.test($('#help-list').textContent), $('#help-list').textContent);
  key($('#help-q'), 'Escape'); await sleep(50);
  ok('esc closes it', !layerOpen());

  section('ask');
  const box = S.lib.notebooks.find((n) => n.kind === 'notebook') || Shell.createNotebook('Loose'), mats = S.lib.notebooks.find((n) => n.kind === 'materials') || Shell.createNotebook('Texts', 'materials');
  const hyd = add(box.id, 'recording kit', `first line\n\nthe old hydrophone is in the blue case under the pier\n\ncheck the ferry rehearsal on 14 March ${Y} at 7pm`);
  const hid = add(box.id, 'bank', 'hydrophone insurance pin 4821'); hid.sorted = { section: 'private', closed: true };
  add(mats.id, 'Artist statement', 'I record harbours with a hydrophone and play them back in empty rooms. My work is about listening for a long time.');
  Setup.change('endpoint', S.info.testEndpoint);
  command('page:ask'); await sleep(300);
  ok('the page opens with the line ready', S.ui.page === 'ask' && document.activeElement === $('#ask-q') && /\d/.test($('#ask-num').textContent), $('#ask-num').textContent);
  ok('what is coming stands there', $$('#ask-mid .day').length > 0);
  const day = $$('#ask-right .fd').find((d) => /ferry rehearsal/.test(d.textContent));
  ok('a day found in a note', !!day && /14 Mar/i.test(day.textContent) && /19:00/.test(day.textContent), day && day.textContent);
  await snap('64-ask');
  const e1 = S.lib.calendar.events.length;
  day.querySelector('.fd-add').click(); await sleep(60);
  const ev = S.lib.calendar.events[S.lib.calendar.events.length - 1];
  eq('one click puts it in the planner', [S.lib.calendar.events.length, ev.date, ev.time], [e1 + 1, `${Y}-03-14`, '19:00']);
  ok('and it is not offered again', !$$('#ask-right .fd').some((d) => /ferry rehearsal/.test(d.textContent)));
  setInput($('#ask-q'), 'where is the hydrophone?'); key($('#ask-q'), 'Enter');
  ok('an answer with its source', !!(await until(() => $('#ask-answer .cite'), 8000)) && /under the pier/.test($('#ask-answer').textContent), $('#ask-mid').textContent.slice(0, 300));
  ok('the private one was kept from the model', /private/.test($('#ask-note')?.textContent || '') && !(Ask.last().used || []).some((f) => f.id === hid.id), $('#ask-note')?.textContent);
  await snap('65-ask-answer');
  const src = $$('#ask-mid .src').find((b) => b.dataset.note === hyd.id);
  ok('the word is lit', !!src && src.querySelector('mark')?.textContent === 'hydrophone');
  src.click(); await sleep(150);
  ok('a click goes to that note', S.ui.page === 'write' && S.ui.noteId === hyd.id, S.ui.page + ' ' + S.ui.noteId);
  command('page:ask'); await sleep(50);
  await Ask.go('what is due this month?');
  ok('the planner answers without a model', !!$('#ask-facts') && !$('#ask-answer'));
  await Ask.go(`studio visit 3 April ${Y} at 15:00`); await sleep(50);
  ok('a sentence with a day is offered to the planner', !!$('#ask-add') && /3 Apr/i.test($('#ask-day').textContent), $('#ask-mid').textContent.slice(0, 200));
  $('#ask-add')?.click(); await sleep(50);
  ok('and goes in', S.lib.calendar.events.some((e) => e.date === `${Y}-04-03` && e.time === '15:00' && /studio visit/i.test(e.title)));
  Setup.change('endpoint', 'http://127.0.0.1:9/v1');
  await Ask.go('where did the hydrophone go?');
  ok('no model: what was found is still there', $$('#ask-mid .src').length > 0 && /No sentence/.test($('#ask-note')?.textContent || ''), $('#ask-note')?.textContent);
  Setup.change('endpoint', S.info.testEndpoint);
  const st = add(apps()[0].id, 'Artist statement', ''); st.prompt = 'Tell us about your work with sound';
  command('page:write'); Shell.selectNote(st.id, { reveal: true }); await sleep(100);
  await Insp.runAssist('draft'); Insp.show('assist'); await sleep(50);
  ok('a draft names what it made up', /Atlantis/.test($('#as-check')?.textContent || '') && Insp.assist.from.length > 0, Insp.assist.error || $('#as-check')?.textContent);
  $('#as-draft')?.click(); await sleep(200);
  ok('and goes into the note when asked', /I record harbours/.test(S.notes.get(st.id).body));
  Shell.selectNote(hyd.id, { reveal: true }); Insp.show('related'); await sleep(50);
  ok('related notes', $$('#insp-body .rel, #insp-body .hint').length > 0);
  Insp.toggle(false); await flush();
  eq('all of it is on the disk', (await call('store.load')).library.calendar.events.length, S.lib.calendar.events.length);
}
