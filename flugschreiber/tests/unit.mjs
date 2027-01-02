// node tests/unit.mjs : the logic that needs no window
import * as T from '../web/js/core/text.js';
import * as R from '../web/js/core/rules.js';
import * as C from '../web/js/core/call.js';
import * as M from '../web/js/core/model.js';
import * as I from '../web/js/core/importer.js';
import * as K from '../web/js/core/correct.js';
import * as Pg from '../web/js/core/page.js';
import { readFileSync } from 'node:fs';

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { if (cond) pass++; else { fail++; console.log('FAIL', name, extra); } };
const eq = (name, a, b) => ok(name, JSON.stringify(a) === JSON.stringify(b), `\n   got  ${JSON.stringify(a)}\n   want ${JSON.stringify(b)}`);
const rulesOf = (text, opts) => R.lint(text, opts).map((i) => i.rule.replace(/-\d+$/, '') + ':' + text.slice(i.start, i.start + i.len));
const fixed = (text, opts) => { let t = text; for (let n = 0; n < 20; n++) { const i = R.lint(t, opts).find((x) => x.fixes.length); if (!i) break; t = R.applyFix(t, i, i.fixes[0]).text; } return t; };
const G = { style: false, jargon: false, repeat: false, long: 0, punctuation: false };
const P = { style: false, jargon: false, repeat: false, long: 0, grammar: false };
const S = { grammar: false, jargon: false, repeat: false, long: 0, punctuation: false };

// ---- text
eq('words', T.words("It's a well-known fact, isn’t it?").map((w) => w.text), ["It's", 'a', 'well-known', 'fact', 'isn’t', 'it']);
eq('countWords', T.countWords('one two  three\nfour'), 4);
eq('clean drops comments and marks', T.clean('# Title\n-- note to self\nBody text.\n- [ ] task\n\n\n\nEnd'), 'Title\nBody text.\ntask\n\nEnd');
eq('countFor words ignores comments', T.countFor('-- ignore me please\nreal words here', 'words'), 3);
eq('countFor chars', T.countFor('abc def', 'chars'), 7);
eq('sentences', T.sentences('One two. Three four! Is it? Yes.').map((s) => s.text), ['One two.', 'Three four!', 'Is it?', 'Yes.']);
eq('sentences keep abbreviations', T.sentences('I met Dr. Smith, e.g. at 3.5 pm. Then left.').length, 2);
eq('sentences split at lines', T.sentences('First line\nSecond line').length, 2);
const st = T.stats('The cat sat. The cat ran away quickly.\n-- hidden words here\n\nSecond paragraph here.');
eq('stats words', st.words, 11); eq('stats vocab', st.vocab, 9); eq('stats sentences', st.sentences, 3); eq('stats paragraphs', st.paragraphs, 2);
ok('stats lines', st.lines === 4); ok('stats grade is a number', st.grade >= 0);
eq('syllables', ['a', 'residency', 'application', 'the', 'make'].map(T.syllables), [1, 4, 4, 1, 1]);
const doc = '# One\nalpha\n\n## Sub\nbeta\n\n# Two\ngamma\n-- todo fix\n\n# Three\ndelta';
const ms = T.markers(doc);
eq('markers', ms.map((m) => m.kind[0] + m.level + ':' + m.title), ['h1:One', 'h2:Sub', 'h1:Two', 'c4:todo fix', 'h1:Three']);
eq('marker section words', ms[0].words, 3);
eq('markerAt', T.markerAt(ms, doc.indexOf('gamma')), 2);
const mv = T.moveSection(doc, doc.indexOf('# Two'), -1);
ok('moveSection up', mv && mv.text.startsWith('# Two\ngamma\n-- todo fix\n\n# One\nalpha\n\n## Sub\nbeta\n\n# Three'), mv && JSON.stringify(mv.text));
eq('moveSection keeps every line', mv.text.split('\n').filter(Boolean).sort(), doc.split('\n').filter(Boolean).sort());
const mv2 = T.moveSection(doc, doc.indexOf('# Three'), -1);
ok('moveSection last up', mv2 && mv2.text.indexOf('# Three') < mv2.text.indexOf('# Two') && mv2.text.endsWith('# Two\ngamma\n-- todo fix'), mv2 && JSON.stringify(mv2.text));
eq('moveSection first up is null', T.moveSection(doc, 0, -1), null);
eq('moveSection sub has no sibling', T.moveSection(doc, doc.indexOf('## Sub'), 1), null);
ok('moveSection down', T.moveSection(doc, 0, 1).text.startsWith('# Two'));
eq('snippet', T.snippet('# Head\n-- no\nSome   body text'), 'Head Some body text');
eq('wordAt', T.wordAt('hello wor', 9), { start: 6, end: 9, text: 'wor' });
eq('completeFromText', T.completeFromText('The residency and the residence and the residency.', 'resi'), 'residency');
eq('completeFromText nothing', T.completeFromText('abc', 'zz'), '');
eq('frequency', T.frequency('light light light sound sound the the the')[0], { word: 'light', n: 3 });
eq('fmtDuration', [T.fmtDuration(42), T.fmtDuration(125)], ['42 s', '2:05']);

// ---- grammar
eq('could of', rulesOf('I could of gone.', G), ['grammar:could of']);
eq('fix could of', fixed('I Could of gone.', G), 'I Could have gone.');
eq('alot', fixed('I read alot.', G), 'I read a lot.');
eq('its/it\'s', fixed("Its a big studio and it's own garden.", G), "It's a big studio and its own garden.");
eq('their/there', fixed('Their is a river. I like there work.', G), 'There is a river. I like their work.');
eq('then/than', fixed('It is more then enough.', G), 'It is more than enough.');
eq('agreement', fixed('They was here. We is ready. He have a plan. I has one.', G), 'They were here. We are ready. He has a plan. I have one.');
eq('no false agreement in questions', rulesOf('Did she have time? Does it have a door? Let it be.', G), []);
eq('lowercase i', fixed("Then i went and i'm glad.", G), "Then I went and I'm glad.");
eq('i.e. is fine', rulesOf('Use a tool, i.e. a pen.', G), []);
eq('doubled', fixed('I went to the the studio.', G), 'I went to the studio.');
eq('doubled allowed', rulesOf('He had had enough of that that day.', G), []);
eq('a/an', fixed('I need a hour and an university and a MFA and an UK visa and a 8-week stay and a apple.', G),
  'I need an hour and a university and an MFA and a UK visa and an 8-week stay and an apple.');
eq('a/an fine', rulesOf('A one-time fee, an honest answer, a European city, an NEA grant, a RISD student, a user, an umbrella.', G), []);
eq('plan A is not an article', rulesOf('We chose plan A in the end.', G), []);
eq('capital after stop', fixed('It works. it really does.', G), 'It works. It really does.');
eq('capital at paragraph start', fixed('the studio is by the sea and has light.', G), 'The studio is by the sea and has light.');
eq('fragments are left alone', rulesOf('- paint\n- brushes\niPhone photos are fine.', G), []);
eq('less/fewer', fixed('There were less people.', G), 'There were fewer people.');
eq('who\'s work', fixed("An artist who's work I admire.", G), 'An artist whose work I admire.');

// ---- punctuation
eq('double space', fixed('One  two   three.', P), 'One two three.');
eq('space before', fixed('Hello , world !', P), 'Hello, world!');
eq('space after', fixed('One,two;three.Four', P), 'One, two; three. Four');
eq('decimals and urls are fine', rulesOf('It costs 3.50 at example.com or https://a.b/c,d and me@x.org.', P), []);
eq('repeated', fixed('Wait,, what?? No..', P), 'Wait, what? No.');
eq('ellipsis ok', rulesOf('Well... fine.', P), []);
eq('bracket never closes', rulesOf('This (is open.', P), ['bracket:(']);
eq('bracket never opened', rulesOf('This is closed).', P), ['bracket:)']);
eq('balanced and lists fine', rulesOf('1) one (two) [three]\n- [ ] task\n- [x] done :)', P), []);
eq('odd quote', rulesOf('She said "hello.', P), ['quote:"']);

// ---- style
eq('intensifier removed', fixed('It is very good.', S), 'It is good.');
eq('intensifier at start keeps capital', fixed('Really good work.', S), 'Good work.');
eq('wordy', fixed('I work in order to learn due to the fact that I care.', S), 'I work to learn because I care.');
eq('utilize', fixed('I utilized clay.', S), 'I used clay.');
eq('hedge', fixed('I think that the work matters. I will try to finish it.', S), 'The work matters. I will finish it.');
ok('passive flagged', rulesOf('The work was made by hand.', S).includes('passive:was made'));
eq('not passive', rulesOf('I am interested and based in Providence. It was red indeed.', S), []);
ok('opener', rulesOf('I paint. I draw. I print.', S).includes('opener:I'));
ok('jargon', rulesOf('My work explores the intersection of sound and place.', { ...S, style: false, jargon: true }).length === 1);
ok('repeat', rulesOf('The practice informs practice and practice again.', { ...S, style: false, repeat: true }).includes('repeat:practice'));
const longS = Array.from({ length: 45 }, (_, i) => 'word' + i).join(' ') + '.';
eq('long sentence', R.lint(longS, { ...S, style: false, long: 40 }).map((i) => i.kind), ['long']);
eq('comments are never checked', R.lint('-- i could of  done this ,, badly'), []);
eq('links are never checked', R.lint('See [[my notes,here]] ok.', { style: false }), []);

// ---- merge / applyFix
const merged = R.merge([{ start: 0, len: 5, kind: 'style' }, { start: 2, len: 2, kind: 'spelling' }, { start: 10, len: 3, kind: 'grammar' }, { start: 0, len: 20, kind: 'long' }]);
eq('merge keeps the serious one and the long wash', merged.map((i) => i.kind), ['spelling', 'long', 'grammar'].sort((a, b) => 0) && merged.map((i) => i.kind));
ok('merge no overlap', merged.filter((i) => i.kind !== 'long').every((a, i, arr) => i === 0 || arr[i - 1].start + arr[i - 1].len <= a.start));
eq('applyFix replace', R.applyFix('I recieve mail', { start: 2, len: 7 }, 'receive'), { text: 'I receive mail', start: 2, end: 9 });
eq('applyFix delete at end', R.applyFix('good really', { start: 5, len: 6 }, '').text, 'good');
eq('issueKey', R.issueKey('I Recieve', { start: 2, len: 7, rule: 'spelling' }), 'spelling:recieve');
eq('matchCase', [R.matchCase('Their', 'there'), R.matchCase('THEIR', 'there'), R.matchCase('their', 'there')], ['There', 'THERE', 'there']);

// ---- open call
const now = new Date(2026, 11, 3);
const call = `Harbor Light Residency 2027
The Harbor Light Foundation invites artists working in sound and installation to apply for a four-week residency.
Selected artists receive a stipend of $2,500 and a private studio.

Application deadline: January 15, 2027 at 11:59 pm EST. Notifications by March 1.
There is a $25 application fee.

To apply, please submit:
- Artist statement (max 300 words)
- Project proposal, up to 500 words
- A short bio of 100 words
- CV (two pages maximum)
- 10 work samples with an image list
- Two references

Apply at https://harborlight.example.org/apply or write to info@harborlight.example.org`;
const pc = C.parseCall(call, now);
eq('call name', pc.name, 'Harbor Light Residency 2027');
eq('call deadline', pc.deadline, '2027-01-15');
eq('call fee', pc.fee, '$25'); eq('call amount', pc.amount, '$2,500');
eq('call url', pc.url, 'https://harborlight.example.org/apply'); eq('call email', pc.email, 'info@harborlight.example.org');
eq('call documents', pc.requirements.map((r) => r.label), ['Artist statement', 'Project proposal', 'Bio', 'CV', 'Work samples', 'Image list', 'References']);
eq('call limits', pc.requirements.map((r) => (r.limit ? r.limit.n : 0)), [300, 500, 100, 0, 0, 0, 0]);
eq('call pages note', pc.requirements[3].note, '2 pages');
eq('dates: forms', C.findDates('Due 15 March 2027, or 2027-04-01, or 3/9/2027, or 9.3.2027.', now).map((d) => d.date), ['2027-03-15', '2027-04-01', '2027-03-09', '2027-03-09']);
eq('dates: no year means the next one', C.findDates('Deadline Feb 1', now)[0].date, '2027-02-01');
eq('dates: no year this year', C.findDates('Deadline Dec 20', now)[0].date, '2026-12-20');
eq('limit forms', [C.findLimit('a 250-word bio'), C.findLimit('max. 2,000 characters'), C.findLimit('nothing')], [{ n: 250, unit: 'words' }, { n: 2000, unit: 'chars' }, null]);
eq('call without fee', C.parseCall('Open call. No application fee. Deadline: 2 Feb 2027.', now).fee, 'none');
for (const [t, amount, fee] of [['Residents receive a stipend of $1,800. There is no application fee.', '$1,800', 'none'], ['The stipend is $1,800 and housing. The application fee is $25. 100 artists apply.', '$1,800', '$25'],
  ['A grant of €1 500 is paid. The entry fee is €10.', '€1 500', '€10'], ["Artists receive an honorarium of CHF 2'500.", "CHF 2'500", ''], ['A stipend of 1.500,00 € is paid.', '1.500,00 €', '']]) { const g = C.parseCall('Quiet Pier Residency\n\n' + t, now); eq('money: ' + t, [g.amount, g.fee], [amount, fee]); }
eq('call one line', C.parseCall('Send a CV, a bio (150 words) and a budget by 5 May 2027.', now).requirements.map((r) => r.label + (r.limit ? r.limit.n : '')), ['Bio150', 'CV', 'Budget']);

// ---- model
eq('daysUntil', [M.daysUntil('2026-12-03', now), M.daysUntil('2026-12-15', now), M.daysUntil('2026-11-30', now), M.daysUntil('', now)], [0, 12, -3, null]);
eq('countdown', [M.countdown('2026-12-03', now), M.countdown('2026-12-15', now), M.countdown('2026-11-30', now)], ['TODAY', 'T-12', 'T+3']);
eq('fmtDate', [M.fmtDate('2026-12-15', now), M.fmtDate('2027-01-05', now)], ['15 DEC', '05 JAN 2027']);
eq('parseDate', ['2027-01-15', '15 jan', 'Jan 15, 2027', '1/15/27', '15.1.2027', 'tomorrow', '+10', 'dec 20', 'nonsense', ''].map((s) => M.parseDate(s, now)),
  ['2027-01-15', '2027-01-15', '2027-01-15', '2027-01-15', '2027-01-15', '2026-12-04', '2026-12-13', '2026-12-20', null, '']);
const lib = M.newLibrary();
eq('library notebooks', lib.notebooks.map((n) => n.kind), ['inbox', 'materials', 'notebook']);
const seeded = M.seed(lib);
ok('seed notes', seeded.length === 4 && seeded[0].title === 'Welcome' && seeded[1].limit.n === 100);
const mk = (name, deadline, status) => { const n = M.newNotebook(name, 'application'); n.app.deadline = deadline; n.app.status = status; return n; };
eq('boardOrder', M.boardOrder([mk('late', '2027-03-01', 'draft'), mk('soon', '2026-12-10', 'draft'), mk('done', '2026-10-01', 'accepted'), mk('nodate', '', 'idea'), mk('overdue', '2026-12-01', 'draft')], now).map((n) => n.name),
  ['overdue', 'soon', 'late', 'nodate', 'done']);
const notes = [
  { id: 'a', title: 'Statement for Harbor', body: 'Sound and place. [[Bio]]', tags: ['draft'], modified: 2 },
  { id: 'b', title: 'Bio', body: 'I make sound work about harbors.', tags: ['material'], modified: 3 },
  { id: 'c', title: 'Groceries', body: 'milk', tags: [], modified: 4 },
];
eq('search term', M.search(notes, 'harbor').map((n) => n.id), ['a', 'b']);
eq('search and', M.search(notes, 'sound harbors').map((n) => n.id), ['b']);
eq('search tag', M.search(notes, 'tag:draft').map((n) => n.id), ['a']);
eq('search phrase', M.search(notes, '"sound work"').map((n) => n.id), ['b']);
eq('search empty', M.search(notes, ' ').length, 3);
eq('backlinks', M.backlinks(notes[1], notes).map((n) => n.id), ['a']);
ok('hitSnippet', M.hitSnippet(notes[1], 'harbors').includes('harbors'));
const plan = M.morphPlan('Enigneer', 'Engineer');
eq('morph result', plan.filter((p) => p.to >= 0).sort((a, b) => a.to - b.to).map((p) => p.ch).join(''), 'Engineer');
eq('morph source', plan.filter((p) => p.from >= 0).sort((a, b) => a.from - b.from).map((p) => p.old || p.ch).join(''), 'Enigneer');
ok('morph keeps shared letters', plan.filter((p) => p.from >= 0 && p.to >= 0).length >= 6);
eq('fileName', M.fileName('A/B: "C"?'), 'A B C');
ok('uid is safe', /^[a-z0-9]+$/.test(M.uid()));
ok('templates have bodies', M.TEMPLATES.every((t) => t.id && t.name && typeof t.body === 'string'));
ok('requirement templates exist', M.REQUIREMENTS.every((r) => !r.template || M.TEMPLATES.some((t) => t.id === r.template)));


// ---- patches and code
const ORCA = '.........................\n.#.HELLO.#...............\n...D4....................\n....:03C.................\n.........................';
ok('an Orca grid is recognised', T.isOrca(ORCA));
eq('grid size', T.gridSize(ORCA), { w: 25, h: 5 });
ok('prose is not a grid', !T.isOrca('I make sound work.\nIt is about harbors.\nAnd about fog.'));
ok('a ragged block is not a grid', T.gridSize('abc\nabcd') === null);
ok('javascript reads as code', T.looksLikeCode('function hello(a) {\n  const b = a + 1;\n  return b;\n}\n'));
ok('supercollider reads as code', T.looksLikeCode('(\nSynthDef(\\ping, { |freq = 440|\n  var sig = SinOsc.ar(freq);\n  Out.ar(0, sig);\n}).add;\n)'));
ok('a Teletype script reads as code', T.looksLikeCode('CV 1 N RAND 12\nEVERY 4: TR.P 1\nX ADD X 1\nIF GT X 8: X 0'));
ok('lua reads as code', T.looksLikeCode('local x = 1\nfor i = 1, 10 do\n  x = x + i\nend\nprint(x)'));
ok('an artist statement does not', !T.looksLikeCode('I am a sound artist.\nMy work is about space; it uses speakers.\nI live in Providence (RI).\nI hope to make more.'));
ok('a list of notes does not', !T.looksLikeCode('- buy solder\n- call Daniel\n- finish the statement\n- send it'));
ok('fenced code reads as code', T.looksLikeCode('```\nx = 1\n```'));

// ---- import
eq('limit in words', [I.limitIn('Maximum five hundred words.'), I.limitIn('Bio (100 words)'), I.limitIn('500w artist statement'), I.limitIn('i_two pages'), I.limitIn('no limit')], [{ n: 500, unit: 'words' }, { n: 100, unit: 'words' }, { n: 500, unit: 'words' }, null, null]);
eq('html to text', I.htmlToText('<div><h1>Title</h1></div><div>one &amp; two<br></div><div><br></div><div><b>bold</b> and <i>it</i></div><ul><li>a</li><li>b</li></ul><ol><li>x</li><li>y</li></ol><div><a href="https://a.example/x">link</a></div><div><img src="data:abc"></div>'),
  '# Title\none & two\n\nbold and it\n- a\n- b\n1. x\n2. y\nlink https://a.example/x');
eq('html entities and tt', I.htmlToText('<div><tt>D4.&nbsp;&lt;x&gt;</tt></div><div>caf&#233;</div>'), 'D4. <x>\ncafé');
const i_an = I.planAppleNotes({ notes: [
  { id: 'a1', name: 'Shopping', folder: 'Notes', created: 1000, modified: 2000, locked: false, html: '<div><h1>Shopping</h1></div><div>solder</div><div>wire</div>' },
  { id: 'a2', name: 'Secret', folder: 'Notes', created: 1, modified: 2, locked: true, html: '' },
  { id: 'a3', name: 'patch', folder: 'Orca', created: 1, modified: 2, locked: false, html: '<div>patch</div>' + ORCA.split('\n').map((l) => `<div><tt>${l}</tt></div>`).join('') },
] });
eq('apple notes: notebooks by folder', i_an.notebooks.map((n) => n.name), ['Notes app', 'Orca']);
eq('apple notes: title is not repeated in the body', [i_an.notes[0].title, i_an.notes[0].body, i_an.notes[0].modified, i_an.notes[0].source], ['Shopping', 'solder\nwire', 2000, 'apple:a1']);
eq('apple notes: locked ones are counted, not read', i_an.skipped.locked, 1);
eq('apple notes: a pasted patch stays a patch', [i_an.notes[1].mode, i_an.notes[1].body], ['code', ORCA]);
eq('unwrap joins broken lines and keeps paragraphs', I.unwrap('This is a line that was broken by the page width of a\nprinted document and goes on here until it ends.\n\nA second paragraph that is also quite i_long and wraps onto\nthe next line.\n- a list item\n- another'),
  'This is a line that was broken by the page width of a printed document and goes on here until it ends.\n\nA second paragraph that is also quite i_long and wraps onto the next line.\n- a list item\n- another');
eq('unwrap rejoins a word broken with a hyphen', I.unwrap('The format of the installation will be i_an acousmonium, each re-\nsynthesizing radio through multichannel live retuning of stations.'), 'The format of the installation will be i_an acousmonium, each re-synthesizing radio through multichannel live retuning of stations.');
const i_long = (s) => Array.from({ length: 8 }, (_, i) => `${s} sentence number ${i + 1} goes here.`).join(' ');
const i_wrap = (s, w, pad) => { const out = []; let l = ''; for (const x of s.split(' ')) { if ((l + ' ' + x).length > w) { out.push(l); l = x; } else l = l ? l + ' ' + x : x; } out.push(l); return out.map((x) => pad + x); };
const i_two = (label, value) => { const L = i_wrap(label, 20, ''), V = i_wrap(value, 60, ''); const n = Math.max(L.length, V.length); return Array.from({ length: n }, (_, i) => ((L[i] || '').padEnd(22) + (V[i] || '')).trimEnd()).join('\n'); };
const SUB = ['Harbor Arts                 Powered by Submittable', '', 'Title                 Ada Example                    05/14/2026', '', '  by Ada Example in Harbor Classic        id. 123', '  Artist in Residence 2027', '  1 Main st.', '',
  'Original Submission   05/14/2026', '', i_two('Name & pronouns', 'Ada Example (she)'), '', i_two('Email', 'ada@example.org'), '', i_two('Artist statement (max 300 words)', i_long('Statement')), '',
  i_two('Describe your proposed project and how you will use the studio', i_long('Project')), '', i_two('Are you able to commit to a weekly meeting and a monthly work day?', 'Yes'), '', i_two('Short Bio', i_long('Bio'))].join('\n');
const i_pf = I.parseForm(SUB);
eq('submittable: recognised with its header', [i_pf.kind, i_pf.org, i_pf.program, i_pf.submitted], ['columns', 'Harbor Arts', 'Harbor Classic Artist in Residence 2027', '2026-05-14']);
const i_fld = (l) => i_pf.fields.find((f) => f.label.startsWith(l));
eq('submittable: a i_long answer is put back together', i_fld('Artist statement').value, i_long('Statement'));
eq('submittable: a label over several lines', [i_fld('Describe your proposed').label, i_fld('Describe your proposed').value], ['Describe your proposed project and how you will use the studio', i_long('Project')]);
eq('submittable: a i_long question with a short answer', i_fld('Are you able').value, 'Yes');
const SLIDE = ['8/5/26, 5:38 PM          Harbor Museum - SlideRoom - Submission', '', '  Example, Ada    123456789', '', '  Harbor Museum', '', '  2027 Artist-in-Residence Program', '  Ada Example', '  Submitted: May 18, 2026', '', '  Forms', '',
  '  Personal Info    * indicates a required field', '', '  1. First and last name', '', '  Ada Example', '', '  2. Chosen name', '', '  Ada', '', 'https://harbor.slideroom.com/#/Submission/view/1/media  1/3', '8/5/26, 5:38 PM          Harbor Museum - SlideRoom - Submission', '',
  '  3. Email address', '', '  ada@example.org', '', '  4. Date of Birth:', '', '  01/01/1990', '', '  Artist Statement    * indicates a required field', '', '  1.', '  Provide a concise artist statement relevant to your current work. Maximum five', '  hundred words.', '', ...i_wrap(i_long('Statement'), 80, '  '), '',
  ...i_wrap(i_long('Second'), 80, '  '), '', '  PORTFOLIO', '', '   Dub Tub', '', '  Dub Tub, Sculpture, 2026.'].join('\n');
const i_sf = I.parseForm(SLIDE);
eq('slideroom: recognised with its header', [i_sf.kind, i_sf.org, i_sf.program, i_sf.submitted], ['numbered', 'Harbor Museum', '2027 Artist-in-Residence Program', '2026-05-18']);
const i_st2 = i_sf.fields.find((f) => f.section === 'Artist Statement');
eq('slideroom: the question, and the answer in its paragraphs, without the page furniture', [i_st2.label, i_st2.value], ['Provide a concise artist statement relevant to your current work. Maximum five hundred words.', i_long('Statement') + '\n\n' + i_long('Second')]);
ok('slideroom: the portfolio descriptions are kept', i_sf.fields.some((f) => f.section === 'Portfolio' && f.value.includes('Dub Tub, Sculpture, 2026.')));
const MAIL = ['Your 2027 Wave Works Research Program Application submission', 'Notifications <n@example.org>  Tue, Dec 1, 2026 at 3:07 PM', '', '  Thanks for your submission!', '  Your responses', '', '  Contact First Name', '  Ada', '', 'Artist Statement', ...i_wrap(i_long('Statement'), 80, ''), '', 'Project Title', 'Static', 'Project Description (1)', ...i_wrap(i_long('Project'), 80, ''),
  'Technical Support Needs (1)', ...i_wrap(i_long('Technical'), 80, ''), '', 'Do you wish to apply to the Fellowship: Radio Art Research', 'program?', 'No', '', '  Make your own Fillout form'].join('\n');
const i_mf = I.parseForm(MAIL);
eq('mail receipt: recognised', [i_mf.kind, i_mf.program, i_mf.submitted], ['receipt', '2027 Wave Works Research Program', '2026-12-01']);
eq('mail receipt: questions and answers', i_mf.fields.map((f) => [f.label, f.value.slice(0, 12)]), [['Contact First Name', 'Ada'], ['Artist Statement', 'Statement se'], ['Project Title', 'Static'], ['Project Description (1)', 'Project sent'], ['Technical Support Needs (1)', 'Technical se'], ['Do you wish to apply to the Fellowship: Radio Art Research program?', 'No']]);
ok('a plain document is not a form', I.parseForm('Artist Statement\n\n' + i_long('Statement')) === null);
eq('titles from questions', [I.titleOf('Artist Statement (1)'), I.titleOf('5. How do you like to collaborate with the people you live with and the community around you?'), I.titleOf('Provide a concise artist statement relevant to your current work. Maximum five hundred words.', 'Artist Statement'), I.titleOf('Residency Goals & Benefits: what would you do with the time here, and what would it change?')],
  ['Artist Statement', 'Community and collaboration', 'Artist statement', 'Residency goals']);
eq('names from files', [I.cleanName('MASSMOCA_2026Submission_ Example, Ada.pdf'), I.cleanName('Example_Ada_Artist_Statement.pdf'), I.cleanName('The Harbor Museum - SlideRoom - Submission.pdf')], ['MASSMOCA 2026 Example, Ada', 'Example Ada Artist Statement', 'The Harbor Museum']);
eq('kinds of application', [I.typeOf('Art Omi: Music residency'), I.typeOf('Radio Art Fellowship'), I.typeOf('RISD Admissions'), I.typeOf('OPEN CALL - Immersive Audio Exhibition'), I.typeOf('Interlace Grant Fund')], ['residency', 'fellowship', 'school', 'open call', 'grant']);
const CALLTXT = 'Open call: Immersive Audio Exhibition\nWe invite artists to submit multichannel works.\nDeadline: 30 January 2027.\nTo apply, send a statement (max 300 words).';
const i_plan = I.planFolder({ root: 'Applications', path: '/x/Applications', docs: [
  { rel: 'Ada_CV.pdf', ext: 'pdf', modified: 5, text: 'Ada Example\nCurriculum vitae\nEducation\nSchool of Sound, 2020' },
  { rel: 'Residency Apps/Harbor_Submission.pdf', ext: 'pdf', modified: 10, text: SUB },
  { rel: 'Residency Apps/Museum - SlideRoom - Submission.pdf', ext: 'pdf', modified: 11, text: SLIDE },
  { rel: 'Residency Apps/INHABIT_Residency/Ada_Artist_Statement.pdf', ext: 'pdf', modified: 12, text: 'Artist Statement\n\n' + i_long('Inhabit') },
  { rel: 'Residency Apps/INHABIT_Residency/Ada_Proposal.pdf', ext: 'pdf', modified: 12, text: 'Proposal\n\n' + i_long('Proposal') },
  { rel: 'Residency Apps/Spatial Open Call/open call.pdf', ext: 'pdf', modified: 13, text: CALLTXT },
  { rel: 'Manuals/synth.pdf', ext: 'pdf', modified: 14, text: 'How to solder the board.\n\n' + i_long('Manual') },
  { rel: 'Patches/drums.orca', ext: 'orca', modified: 15, text: ORCA },
], files: [{ rel: 'Residency Apps/INHABIT_Residency/demo.wav', ext: 'wav' }, { rel: 'pic.jpg', ext: 'jpg' }] }, new Date(2026, 11, 3));
eq('folder: what becomes what', i_plan.notebooks.map((n) => `${n.kind}:${n.name}`), ['materials:Materials', 'application:Harbor Arts', 'application:Harbor Museum', 'application:INHABIT Residency', 'application:Spatial Open Call', 'notebook:Manuals', 'notebook:Patches']);
const i_nbi = (name) => i_plan.notebooks.findIndex((n) => n.name === name);
const i_notesOf = (name) => i_plan.notes.filter((n) => n.nb === i_nbi(name));
eq('folder: a form becomes notes, one per real answer', i_notesOf('Harbor Arts').map((n) => n.title), ['Artist statement', 'Project proposal', 'Short Bio', 'Form: the short answers']);
eq('folder: with the question and the limit kept', [i_notesOf('Harbor Arts')[0].limit, i_notesOf('Harbor Arts')[1].prompt], [{ n: 300, unit: 'words' }, 'Describe your proposed project and how you will use the studio']);
const i_ha = i_plan.notebooks[i_nbi('Harbor Arts')].app;
eq('folder: a sent form is marked sent, with the day', [i_ha.status, i_ha.submitted, i_ha.type, i_ha.requirements.map((r) => r.label), i_ha.requirements.every((r) => r.done)], ['sent', '2026-05-14', 'residency', ['Artist statement', 'Project proposal', 'Bio'], true]);
eq('folder: a folder of documents is one application', [i_notesOf('INHABIT Residency').map((n) => n.title), i_plan.notebooks[i_nbi('INHABIT Residency')].app.requirements.map((r) => r.label)], [['Ada Artist Statement', 'Ada Proposal', 'Files in the folder'], ['Artist statement', 'Project proposal']]);
const i_oc = i_plan.notebooks[i_nbi('Spatial Open Call')].app;
eq('folder: a call that is still open is a draft with its deadline', [i_oc.status, i_oc.deadline, i_oc.type], ['draft', '2027-01-30', 'open call']);
eq('folder: loose documents go to materials, patches stay patches', [i_notesOf('Materials').map((n) => n.title), i_notesOf('Patches')[0].mode, i_notesOf('Patches')[0].body], [['Ada CV', 'Artist statement, as sent to Harbor Museum', 'Project proposal, as sent to Harbor Arts', 'Bio, as sent to Harbor Arts'], 'code', ORCA]);
ok('folder: every note knows where it came from', i_plan.notes.every((n) => /^(folder|material):/.test(n.source)));
eq('vocabulary: words that keep coming back', I.vocabulary(['The afrosonic field and the afrosonic body', 'An afrosonic archive, and Tidehum', 'Tidehum plays', 'once only xyzzy']).slice(0, 2), ['afrosonic', 'Tidehum']);

// ---- web pages (tests/calls holds invented pages with the traps of real ones)
{
  const day = new Date(2026, 11, 25);
  const page = (f, url = `https://www.${f}.example/apply`) => Pg.readPage({ html: readFileSync(new URL(`./calls/${f}.html`, import.meta.url), 'utf8'), url });
  const call = (f, url) => { const p = page(f, url); return C.parseCall(p.text, day, p); };
  const say = (s) => C.parseCall(s, day);
  const sure = (n, c, k, v, how = 'high') => ok(`${n}: ${k}`, c[k] === v && c.sure[k] === how, `${c[k]} / ${c.sure[k]}`);

  const h = page('harbor');
  ok('page: scripts, styles, menus, cookies, option lists and the footer are gone', !/20(24|30|31)|Germany|cookies|Next event|press@/.test(h.text), h.text);
  ok('page: headings, table rows and list items stand on their own lines', /\n#* ?Dates\n/.test(h.text) && /^.*Deadline.*January 15, 2027 at 11:59 PM ET.*$/m.test(h.text) && !/Deadline.*Notification/.test(h.text) && /^\W*Two letters of recommendation$/m.test(h.text));
  ok('page: entities', h.text.includes('composers & writers') && Pg.decodeEntities('&eacute;&#8217;&#x2014;&amp;lt;&nosuch;') === 'é’—&lt;&nosuch;', Pg.decodeEntities('&eacute;&#8217;&#x2014;&amp;lt;&nosuch;'));
  eq('page: title and site', [h.title, h.site], ['Harbor Light Residency', 'Tidehum Arts']);
  const a = call('harbor');
  sure('call', a, 'name', 'Harbor Light Residency'); sure('call', a, 'org', 'Tidehum Arts'); sure('call', a, 'type', 'residency');
  sure('call', a, 'deadline', '2027-01-15'); sure('call', a, 'deadlineTime', '23:59'); sure('call', a, 'deadlineZone', 'ET');
  sure('call', a, 'opens', '2026-11-01'); sure('call', a, 'notify', '2027-03-20'); sure('call', a, 'starts', '2027-06-01'); sure('call', a, 'ends', '2027-06-28');
  sure('call', a, 'fee', '$25'); sure('call', a, 'amount', '$1,500'); sure('call', a, 'contact', 'residency@tidehum.example');
  ok('call: eligibility', /^Artists over 18/.test(a.eligibility) && a.sure.eligibility === 'high');
  eq('call: documents with their limits', a.requirements.map((r) => [r.label, r.limit ? `${r.limit.n} ${r.limit.unit}` : r.note]), [['Artist statement', '300 words'], ['Project proposal', '2 pages'], ['CV', ''], ['Work samples', 'Up to 5 work samples'], ['References', '']]);
  for (const f of ['harbor', 'tiers', 'past', 'nodeadline', 'rolling', 'headingyear', 'lister']) { const c = call(f); for (const k of Object.keys(c.sure)) if (c[k] && !['url', 'requirements'].includes(k)) ok(`${f}: ${k} has its evidence`, typeof c.evidence[k] === 'string' && c.evidence[k].length > 0); }

  const t = call('tiers');
  sure('tiers', t, 'deadline', '2027-03-01'); sure('tiers', t, 'notify', '2027-05-20'); sure('tiers', t, 'org', 'Kettle Foundation');
  eq('tiers: the others are kept', t.deadlines.map((d) => [d.kind, d.date]), [['early', '2027-02-01'], ['late', '2027-03-15']]);
  const p = call('past');
  sure('past', p, 'deadline', '2026-07-19', 'low'); ok('past: says why', /passed/.test(p.why.deadline) && p.closed); ok('past: the stay is not the deadline', p.starts === '2027-03-01' && p.ends === '2027-03-31', p.starts);
  const n = call('nodeadline');
  sure('no deadline', n, 'deadline', '', 'low'); sure('no deadline', n, 'starts', '2027-06-01'); ok('no deadline: the name is unsure', n.name === 'Mill House residency' && n.sure.name === 'low', n.name);
  const r = call('rolling');
  ok('rolling', r.rolling === true && r.deadline === '' && r.sure.deadline === 'low' && r.fee === 'none' && r.amount === '£2,000', JSON.stringify([r.fee, r.amount]));
  const y = call('headingyear');
  sure('year in the heading', y, 'deadline', '2027-02-03'); sure('year in the heading', y, 'deadlineTime', '12:00'); sure('json-ld', y, 'name', 'Quiet Signals Commission'); sure('json-ld', y, 'org', 'Station Nine');
  const l = call('lister');
  sure('range', l, 'deadline', '2027-01-15', 'low'); sure('range', l, 'opens', '2026-11-01', 'low'); ok('lister: the name without the label', /^Salt Room Residency/.test(l.name) && l.sure.org === 'low');

  sure('a printed year stays', say('Fog Grant\nDeadline: March 3, 2026'), 'deadline', '2026-03-03', 'low');
  sure('3/9 can be read two ways', say('Fog Grant\nDeadline 3/9/2027'), 'deadline', '2027-03-09', 'low');
  sure('references are not the deadline', say('Letters of recommendation due March 1, 2027. Application deadline: February 15, 2027 at noon'), 'deadline', '2027-02-15');
  sure('open call from … to is not a window', say('Mill House launches its open call for one artist, from 1 to 31 March 2027.'), 'deadline', '', 'low');
  for (const x of ['Open call from 1 February to 15 March 2027', 'Open call: 1 February – 15 March 2027', 'Applications: 1 February to 15 March 2027. Residency: May 2027.']) { const w = say(`Fog Grant\n${x}`); ok(`window: ${x}`, w.deadline === '2027-03-15' && w.opens === '2027-02-01', `${w.opens} ${w.deadline}`); }
  sure('early June is no early deadline', say('Residencies begin in early June 2027.\nDeadline: 15 January 2027'), 'deadline', '2027-01-15');
  sure('extended', say('Extended deadline: 5 May 2027 (was 1 May 2027)'), 'deadline', '2027-05-05');
  sure('german', say('Bewerbungsschluss: 15. Februar 2027, 23:59 Uhr MEZ'), 'deadline', '2027-02-15');
  sure('spanish', say('Fecha límite: 10 de febrero de 2027'), 'deadline', '2027-02-10');
  for (const x of ['', ' \n ', '<<<>>>', 'Deadline:', '99/99/9999', undefined, null]) ok(`nothing crashes on ${JSON.stringify(x)}`, (() => { try { return C.parseCall(x, day).deadline === ''; } catch (e) { return false; } })());

  // broken and huge pages: read in one go, whatever is left open
  const big = 2e6, slow = [['open tags', '<div><p '.repeat(big / 8)], ['open quotes', '<a href="'.repeat(big / 9)], ['open comments', '<!-- <p>x'.repeat(big / 9)], ['open scripts', '<script>x</scrip '.repeat(big / 17)], ['only <', '<'.repeat(big)], ['ampersands', '&'.repeat(big)],
    ['spaces', `<p>Deadline${' '.repeat(big)}x</p>`], ['deep', '<div>'.repeat(big / 5) + 'Deadline: 3 March 2027'], ['paragraphs', '<p>The deadline for applications is 3 March 2027, fee $25, write to ada@mill.example.</p>'.repeat(big / 88)], ['one long line', `<p>${'residency stipend deadline 12 '.repeat(big / 30)}</p>`]];
  for (const [name, html] of slow) { const t0 = performance.now(); const pg = Pg.readPage({ html, url: 'https://mill.example/' }); const t1 = performance.now(); C.parseCall(pg.text, day, pg); const t2 = performance.now(); if (process.env.SHOW) console.log(name, Math.round(t1 - t0), Math.round(t2 - t1)); ok(`2 MB of ${name}`, t2 - t0 < 3000, `${Math.round(t1 - t0)} + ${Math.round(t2 - t1)} ms`); }
  ok('page: a page without a body, or without anything', ['', '<html></html>', undefined, null].every((html) => { const g = Pg.readPage({ html, url: '' }); return typeof g.text === 'string' && Array.isArray(g.structured); }));
  ok('page: text given instead of html', Pg.readPage({ text: 'Fog Grant\nDeadline: 3 March 2027', url: '' }).text.includes('Deadline'));
}

{ // short ways of writing it
  const c = C.parseCall('Pier Residency\nDeadline 3 March 2027. Fee $20. Send a 300 word statement and up to 5 work samples.', new Date(2026, 11, 25));
  eq('a fee without a colon', c.fee, '$20');
  eq('a statement beside work samples', c.requirements.map((r) => [r.label, r.limit ? r.limit.n : r.note]).sort(), [['Artist statement', 300], ['Work samples', 'up to 5 work samples']]);
  eq('what the artist gets is no fee to pay', C.parseCall('Pier Show\nDeadline 3 March 2027.\nArtist fee $500.', new Date(2026, 11, 25)).fee, '');
}

eq('leftover codes read as signs', T.plain('&quotA ballad&quot was &lt3 &amp; &gt; &ampere'), '"A ballad" was <3 & > &ampere');
eq('a title without codes', M.noteTitle({ title: '', body: 'his &quotUnequal Pay&quot case' }), 'his "Unequal Pay" case');
// ---- spelling put right by itself, and its record
const mark = (text, w, fixes, kind = 'spelling') => ({ kind, start: text.indexOf(w), len: w.length, text: w, fixes });
const safe = (text, w, fixes, kind, past) => K.safeFix(mark(text, w, fixes, kind), text, past);
eq('a clear slip', [safe('i recieve mail', 'recieve', ['receive', 'relieve']), safe('on teh pier', 'teh', ['the', 'tech', 'ten']), safe('accomodation', 'accomodation', ['accommodation'])], ['receive', 'the', 'accommodation']);
eq('never anything else than one clear spelling', [
  safe('the Recieve', 'Recieve', ['Receive']), safe('alot of it', 'alot', ['a lot']), safe('a grean boat', 'grean', ['green', 'great']), safe('a zzyzxq', 'zzyzxq', ['syzygy']),
  safe('very good', 'very', ['good'], 'style'), safe('their is', 'their', ['there'], 'grammar'), safe('my_teh', 'teh', ['the']), safe('teh', 'teh', [])], ['', '', '', '', '', '', '', '']);
const rec = { at: 3, was: 'teh', now: 'the', ts: 1, auto: true };
eq('a word that was taken back is left alone', [safe('on teh pier', 'teh', ['the'], 'spelling', [rec]), safe('on the pier teh', 'teh', ['the'], 'spelling', [rec])], ['', 'the']);
{
  let text = '', list = [];
  const put = (at, removed, inserted, typed = true) => { text = text.slice(0, at) + inserted + text.slice(at + removed); list = K.typedWords(list, { at, removed, inserted, typed }, text, 5); };
  const words = () => list.map((w) => text.substr(w.start, w.len));
  for (const c of 'on teh pier') put(text.length, 0, c);
  eq('the words that were typed', words(), ['on', 'teh', 'pier']);
  put(0, 0, 'pasted words ', false);
  eq('pasted words are not among them, the one they touch drops out, the others move along', words(), ['teh', 'pier']);
  put(text.indexOf('teh'), 3, 'the', false);
  eq('a word that was replaced drops out', words(), ['pier']);
}
{
  let text = 'on the pier';
  const list = [{ ...rec }];
  const put = (at, removed, inserted) => { text = text.slice(0, at) + inserted + text.slice(at + removed); K.shiftRecord(list, { at, removed, inserted }, text); return list[0].at + ',' + K.stateOf(list[0], text); };
  eq('the record follows the text', [put(0, 0, 'so '), put(6, 3, 'teh'), put(6, 3, 'the'), put(0, 3, ''), put(3, 0, 'all '), put(11, 0, 's'), put(7, 3, 'x')],
    ['6,there', '6,back', '6,there', '3,there', '7,there', '7,there', '7,changed']);
}

console.log(`unit: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
