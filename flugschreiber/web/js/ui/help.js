// Help: what the app does and the keys for it, on one sheet with a line to search it. docs/manual.html says the same at length.
// Keys are written as on a Mac; desktop/src/wording.rs changes them for Windows and Linux.
import { el, clear } from './fx.js';
import { call } from './state.js';
import { panel } from './dialogs.js';

const MANUAL = 'https://github.com/femifleming/bordwerkzeug/blob/main/flugschreiber/docs/Flugschreiber%20Manual.pdf';

// chapter, then [what, key or place, a sentence more]
export const HELP = [
  ['Pages', [
    ['Go to a page', 'cmd-1 to cmd-8', 'write, planner, board, dossier, review, setup, organise, ask'],
    ['Go to anything', 'cmd-K', 'a few letters of a note, an application, a template or a command'],
    ['Only the writing', 'cmd-backslash', 'focus: the columns go away. The same key or esc brings them back'],
    ['Inspector', 'cmd-I', 'beside the note: its facts, its marks, versions, related notes, the assistant'],
  ]],
  ['Writing', [
    ['New note, quick thought', 'cmd-N, shift-cmd-N', ''],
    ['Section', '# at the start of a line', 'shown in the sections column. Move sections with ctrl-cmd-up and ctrl-cmd-down'],
    ['A line to yourself', '-- at the start of a line', 'never counted, copied or exported'],
    ['Box to tick', '- [ ] and cmd-return', ''],
    ['Find in the note, in all notes', 'cmd-F, shift-cmd-F', 'the search over all notes also takes tag:name'],
    ['Undo, redo', 'cmd-Z, shift-cmd-Z', 'one step at a time, corrections included'],
    ['Keep a version', 'cmd-S', 'any version can be put back from the inspector'],
    ['Copy clean text', 'shift-cmd-C', 'what goes into a form: no heading signs, no lines to yourself'],
    ['Patch', 'shift-cmd-P', 'exact text for code and Orca: no wrapping, no checking'],
    ['Read back', 'shift-cmd-R', 'the text word by word'],
  ]],
  ['Checking', [
    ['See what a mark means', 'rest the mouse on it', 'the corrections, learn this word, ignore'],
    ['Check the note, fix at the cursor', 'cmd-;, cmd-.', ''],
    ['Correct spelling after', 'setup', 'a misspelt word you just typed is put right after the seconds you set; 0 is never. Only spelling, only words in small letters with one clear answer. It never touches a sentence'],
    ['What was corrected', 'inspector, marks', 'each word before and after, with its line. Click the right side of a row to take that one back, or the row to go there'],
    ['Nearby words, parts of speech', 'shift-cmd-Y, cmd-L', ''],
  ]],
  ['Review', [
    ['Open it', 'shift-cmd-;', 'the marks of the note one by one'],
    ['Choose and take a correction', 'up, down, return', 'or its number, 1 to 6'],
    ['Leave it, go to the one before', 'right, left', ''],
    ['Undo, redo', 'z, shift z', 'every step: corrected, left, ignored or learned'],
    ['Nearby words, learn, ignore', 'n, l, i', ''],
    ['Back to writing', 'esc', 'e goes to the word in the note'],
  ]],
  ['Planner', [
    ['Timeline, month, agenda, sky', '1, 2, 3, 4', ''],
    ['New event', 'n', 'or type it into the line at the top, / goes there: show at X, 14 mar 8pm'],
    ['Closer, further', '+, -', 'the timeline goes from years down to half a day, with the hours marked'],
    ['Move an entry', 'drag it', 'u takes back the last change'],
    ['Today', '0', 'the arrow keys go through the days'],
    ['Everything on a day', 'space', 'in the month. The day also shows as many entries as fit, with their times'],
  ]],
  ['Applications', [
    ['Read an open call', 'shift-cmd-L', 'paste its link. Nothing is written before you have seen what was found'],
    ['New application', 'cmd-alt-N', ''],
    ['Templates', 'shift-cmd-T', 'statement, bio, budget and the other parts that keep being asked for'],
    ['A limit on a note', 'inspector', '300 w or 1500 c; the meter turns red when you are over'],
  ]],
  ['Looks', [
    ['Dark or light, next colours', 'shift-cmd-D, cmd-alt-C', 'mono is greys only, the marks differ by their line'],
    ['Bigger, smaller text', 'cmd-plus, cmd-minus', ''],
    ['Writing type', 'setup', 'mono, sans or serif'],
  ]],
  ['Your data', [
    ['Where it is', 'setup, your data', 'plain files on this computer'],
    ['Back up and restore', 'File menu', 'a copy is made each day the app opens. No restore deletes a note'],
  ]],
];

export const help = () => panel('Help', (body, close, d) => {
  const q = el('input', { id: 'help-q', type: 'text', placeholder: 'search the help', 'aria-label': 'search the help', spellcheck: 'false' });
  const list = el('div', { id: 'help-list' });
  const draw = () => {
    const words = q.value.toLowerCase().split(/\s+/).filter(Boolean);
    clear(list);
    for (const [head, rows] of HELP) {
      const hit = rows.filter((r) => words.every((w) => [head, ...r].join(' ').toLowerCase().includes(w)));
      if (hit.length) list.append(el('div.head', { text: head }), ...hit.map(([what, key, more]) => el('div.row.help', {}, el('span.l', { text: what }), el('span.v', { text: key }), more ? el('span.more', { text: more }) : null)));
    }
    if (!list.childElementCount) list.append(el('div.hint', { text: 'nothing in the help has these words' }));
  };
  q.addEventListener('input', draw);
  body.before(el('div.field', {}, q));
  body.append(list);
  d.append(el('div.btns', {}, el('button.btn', { id: 'help-manual', text: 'manual (pdf, on the web)', onclick: () => call('sys.open', { url: MANUAL }).catch(() => {}) }), el('button.btn', { text: 'close', onclick: () => close(null) })));
  draw();
  setTimeout(() => q.focus(), 0);
}, { wide: true });
