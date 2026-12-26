// The expert chapter: order and locks, exact time, MIDI out, undo, tests against a reference.
// Engine pieces come from parts-deep.js. A step's `kit` is loaded above the learner's code.
import { passes } from './lab.js';
import { simulate } from './engine.js';
import * as D from './parts-deep.js';

const join = (...p) => p.map(x => x.replace(/\n*$/, '\n')).join('\n');
const keysBut = (...no) => D.ALL_R.filter(k => !no.includes(k));
const engine = keys => join(D.grid(true), D.LOCKS, D.FRAME, D.MOVE, D.LISTEN, D.RUNOP, D.RANDOM, D.table(keys));
const ALL = engine(D.ALL_R);
const MIDI = join(D.ENGINE_MIDI, D.HEX);
const SOUND = join(MIDI, D.NOTEOF, D.BYTES, D.WIRE, D.TICK);
const EDIT = join(D.EDIT_GRID, D.SEL, D.BOUNDS, D.COPY);
const FUZZ = D.FUZZ.replace('PQRSTU', 'PQSTU').replace('pqrstu', 'pqstu');
const REF = (patch, n) => simulate(patch, n, { w: 16, h: 8 }).grids;

export const DEEP_NAMES = ['runOp', 'OPS', 'nextDue', 'framesDue', 'pump', 'booked', 'clockPulses', 'noteOn', 'noteOff', 'push', 'tick', 'silence',
  'held', 'wire', 'hex', 'put', 'commit', 'undo', 'redo', 'done', 'undone', 'pending', 'drag', 'erase', 'paste', 'sel', 'seed', 'rnd',
  'record', 'firstDiff', 'randomPatch', 'hunt', 'shrink', 'PATCH', 'GOLDEN'];

// ------------------------------------------------------------------ checks
const t = (name, ok, why) => ({ name, ok: !!ok, why: ok ? '' : why });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const is = (name, got, want) => t(name, same(got, want), `It gave ${JSON.stringify(got)}, and it should be ${JSON.stringify(want)}.`);
/** a probe: the named things must exist, then the tests run; a throw becomes a failed test */
const probe = (names, f) => (fns, lab) => {
  const miss = names.find(n => fns[n] === undefined);
  if (miss) return [t('your code has ' + miss, false, `I can't find <code>${miss}</code>.`)];
  try { return f(fns, lab); } catch (e) { return [t('your code runs', false, 'It broke: ' + String(e.message).replace(/</g, '&lt;'))]; }
};
/** their engine against the reference, frame by frame; stops at the first patch that differs */
const vsRef = list => probe(['load', 'frame', 'toText'], (fns, lab) => {
  const out = [];
  for (const [patch, n, label] of list) {
    const ref = REF(patch, n), mine = [];
    fns.load(patch);
    for (let f = 0; f < n; f++) { lab.quietly(() => fns.frame(f)); mine.push(fns.toText()); }
    const k = mine.findIndex((g, i) => g !== ref[i + 1]);
    const i = k < 0 ? -1 : [...ref[k + 1]].findIndex((c, j) => mine[k][j] !== c);
    const x = i % 17, y = Math.floor(i / 17);
    lab.film([{ label: 'your engine', frames: mine, bad: k >= 0 }, { label: 'reference', frames: ref.slice(1) }], k < 0 ? {} : { mark: { frame: k, x, y } });
    out.push(t(label, k < 0, k < 0 ? '' : `On frame ${k}, cell (${x},${y}) should be '${ref[k + 1][i]}' and yours is '${mine[k][i]}'.`));
    if (k >= 0) break;
  }
  return out;
});
const step = (say, task, kit, code, solution, names, f, hints, more = {}) =>
  ({ say, task, kit, code, solution, probe: typeof f === 'function' && names ? probe(names, f) : f, check: passes, hints, ...more });
// the right answer comes first here, and moves to a place of its own on the page
const quiz = (q, [right, ...others], why) => {
  const answer = q.length % (others.length + 1), all = [...others];
  all.splice(answer, 0, right);
  return { quiz: { q, answer, why, options: all.map(o => o.t || o), wrong: Object.fromEntries(all.flatMap((o, i) => (o.wrong ? [[i, o.wrong]] : []))) } };
};
const lesson = o => ({ minutes: 20, bench: 'lab', ...o });

// ------------------------------------------------------------------ 1: order and locks
const order = lesson({
  id: 'deep-order', title: 'who runs, and when', blurb: 'reading order, snapshots and locks, down to the cell',
  chapter: 'expert engine', chapterNote: 'the parts that separate a toy from an engine you trust',
  steps: [
    { say: `<p>A frame changes the grid while it reads it. That makes the order of the visit part of the language:
        left to right, then top to bottom. Take this patch, two adders, and follow frame 0 by hand.</p>
        <pre>1A2.....
..A4....
........</pre><p>The first <code>A</code> writes <code>3</code> under itself. That cell is the left inlet of the second one.</p>`,
    ...quiz('What has the second A written under itself at the end of frame 0?',
      ['7, because the 3 was already there when the loop reached it', { t: '4, and 7 one frame later', wrong: 'That is how an engine with two grids behaves. Here there is one, and the second A reads what is in it now.' },
        { t: 'nothing: the 3 is locked, so it cannot be read', wrong: 'A lock stops a cell from running as an operator. Anyone may still read it.' }],
      'One grid, changed in place: a column of operators settles within one frame.') },
    step(`<p>Writing each operator as its own function repeats the same moves: read the inlets, lock them, lock the output, write.
        An engine that must get this right for every glyph keeps one copy of those moves and a <b>table</b> that says where each
        operator reads and writes. A locking mistake then has one place to live.</p>`,
      `Add <code>B</code> (difference, never negative) and <code>M</code> (product) to the table, and finish the loop in <code>runOp</code>: read each inlet as a number, then lock its cell.`,
      join(D.grid(true), D.LOCKS, D.FRAME), D.A1_START, D.A1_SOLVE, null,
      vsRef([['3A4.8B3.3M4', 2, 'add, subtract, multiply'], ['AM2.......\n..........', 2, 'an operator used as an inlet stays still'], ['.3M3\n1A5.', 2, 'an output does not run']]),
      ['<code>v[name] = valueOf(get(x + dx, y + dy))</code>, then <code>lock(x + dx, y + dy)</code>.', 'B: <code>keyOf(Math.abs(v.b - v.a))</code>.']),
    step(`<p>Some operators have ports that move. <code>T</code> reads one cell of a track, chosen by its key, and copies it below.
        The other cells of the track are not being read this frame. They still belong to <code>T</code>. This version forgets that.</p>`,
      `The track holds letters. Make sure none of them ever runs.`,
      engine(keysBut('R', 'T')), D.A7_START, D.A7_SOLVE, null,
      vsRef([['..4TCD2A\n........\n........', 3, 'a track full of letters'], ['.4C4......\nD4.4TEaCD.\n..........', 12, 'a clock turning the key']]),
      ['Which cells does <code>lock</code> get now? Only <code>pick</code>.', '<code>for (let k = 1; k <= len; k++) lock(x + k, y)</code>']),
    step(`<p>Here is the whole <code>runOp</code>. It passes every test with numbers. With bangs it has a fault that shows only
        on the second frame: a <code>*</code> left from the frame before is in the list of things to visit, and the loop
        erases bangs when it reaches them.</p>`,
      `<code>D1</code> should keep a bang under itself on every frame. Find why it blinks and repair <code>runOp</code>.`,
      join(D.grid(true), D.LOCKS, D.FRAME, D.MOVE, D.LISTEN, D.RANDOM, D.table(D.ALL_R)), D.PZ_BUG_START, D.PZ_BUG_SOLVE, null,
      vsRef([['.D1.', 4, 'D1 bangs on every frame'], ['1F1.\n....', 4, 'F keeps its bang while the test holds'], ['D2..\n.a1.', 6, 'and a bang still wakes a neighbour']]),
      ['Follow the output cell of a bang operator through <code>runOp</code>. Is it ever locked?', 'Lock the output before the <code>if (row.bang)</code>, not after it.']),
    quiz('A friend proposes two grids: every operator reads last frame\'s grid and writes the next one. What changes?',
      ['order stops mattering for reading, and a chain of six operators now takes six frames to settle',
        { t: 'nothing you could hear, it is only tidier', wrong: 'The adder column you traced would answer a frame later at every link. Patches timed to the old rule would break.' },
        { t: 'locks are no longer needed for anything', wrong: 'A letter used as a value would still run as an operator unless something says it is spoken for.' }],
      'Two grids suit cellular automata, where every cell updates at once. Orca chose one grid, and compatibility means copying that choice.'),
  ],
});

// ------------------------------------------------------------------ 2: exact time
const DRIFT = `const period = 125        // ms per frame at 120 bpm

// the timer woke for the frame that was due at \`due\`. \`now\` is the real time, a bit late.
// answer: when is the next frame due?
function nextDue(due, now) {
  return now + period
}

// 100 frames, every wake 4 ms late
let due = 0
for (let k = 0; k < 100; k++) due = nextDue(due, due + 4)
print('frame 100 is due at ' + due + ' ms')
`;
const STALL = `const period = 125

// how many frames should run now, and when is the one after them due?
// every frame whose time has come is owed (due itself, due + 125, ...).
// more than 4 owed means the machine was asleep: run 1, and count afresh from now.
function framesDue(due, now) {
  return { run: 1, due: due + period }
}

print(JSON.stringify(framesDue(1000, 1260)))
`;
const PUMP = `const period = 125, ahead = 100
let next = 0, at = 0      // the next frame not yet booked: its number and its time
let booked = []           // a real app hands these to Web Audio or MIDI with their time

// called every 25 ms or so. book every frame that starts before now + ahead
function pump(now) {
  if (at <= now) {
    booked.push({ frame: next, at: now })
    next = next + 1
    at = at + period
  }
}

for (let now = 0; now < 1000; now += 25) pump(now)
print(booked.map(b => b.at).join(' '))
`;
const PULSE = `// MIDI clock: one byte, 0xf8, 24 times a quarter note. An Orca frame is a
// quarter of a beat, so a frame holds 6 pulses, evenly spread.
function clockPulses(frameAt, period) {
  return [{ at: frameAt, byte: 0xf8 }]
}

print(clockPulses(1000, 125).map(p => p.at.toFixed(1)).join(' '))
`;
const time = lesson({
  id: 'deep-clock', title: 'exact time', blurb: 'drift, stalls, booking ahead, and MIDI clock',
  steps: [
    step(`<p>Your app steps with <code>setInterval</code> or a timer like it. A timer never fires early, often fires a few
        milliseconds late, and in a hidden browser tab may be slowed a great deal. If each frame is timed from the moment the
        last one <i>happened</i>, every lateness is kept for ever. That slow slide is <b>drift</b>.</p>`,
      `Fix <code>nextDue</code> so that 100 late wakes leave the timeline exactly where it should be.`, '', DRIFT,
      DRIFT.replace('return now + period', 'return due + period'), ['nextDue'], fns => {
        let due = 1000;
        for (let k = 0; k < 200; k++) due = fns.nextDue(due, due + (k * 7) % 11);
        return [is('one step from a frame due at 1000, woken at 1009', fns.nextDue(1000, 1009), 1125), is('after 200 uneven wakes, starting at 1000', due, 26000)];
      }, ['Which of the two numbers is free of lateness?']),
    step(`<p>Counting from <code>due</code> has its own failure. Close the lid for a minute and the timeline is 480 frames
        behind, which a naive loop fires all at once: a burst of notes. A small debt should be paid, so the piece stays with
        the other machines. A large one should be forgotten.</p>`,
      `Write the rule in the comment. <code>run</code> is how many frames to step now.`, '', STALL,
      STALL.replace('  return { run: 1, due: due + period }\n', `  if (now < due) return { run: 0, due }
  const owed = Math.floor((now - due) / period) + 1
  if (owed > 4) return { run: 1, due: now + period }
  return { run: owed, due: due + owed * period }
`), ['framesDue'], f => [
        is('on time', f.framesDue(1000, 1002), { run: 1, due: 1125 }), is('woken too early', f.framesDue(1000, 990), { run: 0, due: 1000 }),
        is('three owed', f.framesDue(1000, 1260), { run: 3, due: 1375 }), is('four owed', f.framesDue(1000, 1380), { run: 4, due: 1500 }),
        is('asleep for a minute', f.framesDue(1000, 61000), { run: 1, due: 61125 })],
      ['Owed frames: <code>Math.floor((now - due) / period) + 1</code>, when <code>now >= due</code>.']),
    step(`<p>Even without drift, a note sent from a late timer is a late note. Sound and MIDI output let you hand over an
        event with the time it should happen, and they keep that time far better than your timer does. So the timer wakes
        often and <b>books ahead</b>: every frame that begins within the next 100 ms is sent now, stamped with its exact time.</p>`,
      `Make <code>pump</code> book each frame once, with its own time (not <code>now</code>), as soon as it falls inside the window. One call may book several.`, '', PUMP,
      PUMP.replace(/  if \(at <= now\) \{[\s\S]*?\n  \}\n/, `  while (at < now + ahead) {
    booked.push({ frame: next, at })
    next = next + 1
    at = at + period
  }
`), ['pump', 'booked'], f => {
        for (const now of [1000, 1037, 1100, 1190, 1205, 1600, 1613]) f.pump(now);
        const b = f.booked;
        return [t('frames are booked at 0, 125, 250 … exactly', b.length && b.every((x, k) => x.at === k * 125 && x.frame === k), 'Booked times: ' + b.map(x => x.at).slice(0, 8).join(' ') + ' …'),
          is('how many are booked after the last wake at 1613 (window ends at 1713)', b.length, 14)];
      }, ['<code>while (at < now + ahead)</code>, and push <code>at</code> itself.']),
    step(`<p>To keep a drum machine with you, send <b>MIDI clock</b>. It carries no tempo number. The other machine times the
        gaps between pulses, so uneven pulses are heard as a wobbling tempo. Start and stop are separate bytes,
        <code>0xfa</code> and <code>0xfc</code>.</p>`,
      `Return the six pulses of the frame that starts at <code>frameAt</code>, each <code>{ at, byte }</code>.`, '', PULSE,
      PULSE.replace('return [{ at: frameAt, byte: 0xf8 }]', 'const out = []\n  for (let i = 0; i < 6; i++) out.push({ at: frameAt + i * period / 6, byte: 0xf8 })\n  return out'),
      ['clockPulses'], f => {
        const p = f.clockPulses(2000, 150);
        return [is('pulses in one frame', p.length, 6), t('evenly spread, 25 ms apart for a 150 ms frame', p.every((x, i) => Math.abs(x.at - (2000 + 25 * i)) < 0.01), 'Times: ' + p.map(x => Math.round(x.at)).join(' ')),
          t('every byte is the clock byte', p.every(x => x.byte === 0xf8), 'Each pulse is the single byte 0xf8.')];
      }, ['Pulse <code>i</code> is at <code>frameAt + i * period / 6</code>.']),
    quiz('You raise the booking window from 100 ms to 2 seconds. What is the price?',
      ['what you type, a tempo change or stop now takes up to two seconds to be heard',
        { t: 'the notes get less accurate', wrong: 'Stamped events are just as exact when booked early.' },
        { t: 'none, more safety is always better', wrong: 'Whatever is booked was computed from the grid as it was then. Editing it afterwards does nothing to what has left.' }],
      'The window must cover the worst lateness of your timer, and no more than your hands will tolerate. Hardware has the same trade with a hardware timer and a much smaller window.'),
  ],
});

// ------------------------------------------------------------------ 3: MIDI out
const midi = lesson({
  id: 'deep-midi', title: 'notes that end', blurb: 'the bytes, note lengths, retriggering, silence and voices',
  steps: [
    step(`<p>A MIDI note is two messages. <b>Note on</b> says which note and how hard; <b>note off</b> says it is over.
        Nothing else ends it. Each is three bytes, and the first carries both the kind of message and the channel.
        A note on with velocity 0 also counts as a note off.</p>`,
      `Make both functions return their three bytes.`, MIDI, D.B2_START, D.B2_SOLVE, ['noteOn', 'noteOff'], f => [
        is('noteOn(1, 60, 16)', f.noteOn(1, 60, 16), [0x91, 60, 127]), is('noteOn(15, 72, 8)', f.noteOn(15, 72, 8), [0x9f, 72, 63]), is('noteOff(3, 64)', f.noteOff(3, 64), [0x83, 64, 0])],
      ['The first byte is <code>0x90 + ch</code> or <code>0x80 + ch</code>.', 'Scale velocity: <code>Math.floor(vel / 16 * 127)</code>.']),
    step(`<p><code>:</code> gives a length in frames, so the engine has to remember what is sounding. <code>held</code> is that
        memory. Once a frame, <code>tick</code> starts new notes, counts the others down and ends the finished ones.</p>`,
      `Finish <code>tick</code>. A note of length 2 is switched off two ticks after the tick that switched it on.`,
      join(MIDI, D.NOTEOF, D.BYTES), D.B3_START, D.B3_SOLVE, ['push', 'tick', 'held', 'wire'], f => {
        for (let i = 0; i < 40; i++) f.tick();
        f.held.length = 0; f.wire.length = 0;
        f.push({ ch: 0, note: 60, vel: 16, len: 2 });
        const got = [0, 1, 2, 3].map(() => { const n = f.wire.length; f.tick(); return f.hex(f.wire.slice(n)); });
        return [is('four ticks of one note of length 2', got, ['90 3c 7f', '', '80 3c 00', '']), is('notes still held', f.held.length, 0)];
      }, ['<code>if (!n.on) { send(noteOn(…)); n.on = true }</code>', 'Then: <code>n.len &lt; 1</code> sends the note off; otherwise count down and keep it.']),
    step(`<p>Bang a long note again while it still sounds. MIDI has no way to say which of the two a later note off means,
        and synths differ in what they do. The safe rule is to end the old one first, then start again.</p>`,
      `Teach <code>push</code> to retrigger: same note and same channel.`, SOUND, D.B4_START, D.B4_SOLVE, ['push', 'tick', 'held', 'wire'], f => {
        for (let i = 0; i < 40; i++) f.tick();
        f.held.length = 0; f.wire.length = 0;
        const n = { ch: 0, note: 60, vel: 16, len: 8 };
        f.push(n); f.push({ ...n, ch: 1 }); f.tick(); f.wire.length = 0;
        f.push(n); f.tick();
        const a = f.hex(f.wire);
        f.wire.length = 0; f.push({ ...n, note: 62 }); f.push({ ...n, note: 62 });
        return [is('the same note again: off, then on', a, '80 3c 00 90 3c 7f'), is('a note pushed twice before it sounded sends nothing early', f.hex(f.wire), ''),
          is('notes held (60 on two channels, and 62)', f.held.length, 3)];
      }, ['<code>held.find(h => h.ch === n.ch &amp;&amp; h.note === n.note)</code>', 'Only an <code>on</code> note needs a note off. Remove the old one either way.']),
    step(`<p>Press stop while a note is held. This <code>silence</code> forgets the list, and the synth, which never heard a note
        off, drones until someone pulls a cable. You find this kind of bug at a gig. Run the same code on every way out,
        loading a patch and closing the app among them.</p>`,
      `Repair <code>silence</code>.`, SOUND + '\n' + D.PUSH_RETRIG, D.B5_START, D.B5_SOLVE, ['silence', 'push', 'tick', 'held', 'wire'], f => {
        f.held.length = 0;
        f.push({ ch: 0, note: 60, vel: 16, len: 9 }); f.push({ ch: 2, note: 67, vel: 16, len: 9 }); f.tick();
        f.push({ ch: 0, note: 72, vel: 16, len: 9 }); f.wire.length = 0;
        f.silence();
        return [is('note offs for the two that sound, none for the one that never started', f.hex(f.wire), '80 3c 00 82 43 00'), is('held afterwards', f.held.length, 0)];
      }, ['Walk <code>held</code> and send a note off for each note that is <code>on</code>, before emptying it.']),
    step(`<p>A module or a small synth has a fixed number of <b>voices</b>. When all are busy, something must give: this is
        voice <b>stealing</b>. Here the note closest to ending goes, so the loss is smallest. Other rules (oldest, quietest)
        are fair too; a bass note held on purpose is why some instruments protect the lowest.</p>`,
      `Before adding a fifth note, end the held one with the fewest frames left.`, SOUND + '\n' + D.SILENCE, D.B6_START, D.B6_SOLVE, ['push', 'tick', 'held', 'wire'], f => {
        f.held.length = 0;
        for (const [note, len] of [[40, 8], [41, 3], [42, 8], [43, 8]]) f.push({ ch: 0, note, vel: 16, len });
        f.tick(); f.wire.length = 0;
        f.push({ ch: 0, note: 44, vel: 16, len: 8 });
        return [is('the stolen note gets its note off', f.hex(f.wire), '80 29 00'), is('notes held, never more than 4', f.held.map(h => h.note), [40, 42, 43, 44])];
      }, ['Start with <code>let victim = held[0]</code> and look for a smaller <code>len</code>.']),
  ],
});

// ------------------------------------------------------------------ 4: undo
const FORK = D.HISTORY.replace("  undone = []           // a new edit forks history: what was undone is gone\n", '') + `
load('')
put(0, 0, 'A'); commit()
undo()
put(0, 0, 'B'); commit()
redo()
print(toText().split('\\n')[0])
`;
const clean = f => { f.done.length = 0; f.undone.length = 0; f.pending.length = 0; f.load(''); };
const row0 = f => f.toText().split('\n')[0].slice(0, 6);
const undo = lesson({
  id: 'deep-undo', title: 'an edit you can take back', blurb: 'patches, redo, one gesture as one step, undo while it plays',
  steps: [
    step(`<p>Undo needs a record of what you did. Every edit goes through <code>put</code>, which notes the cell, what it
        was and what it became. <code>commit</code> closes those notes into one <b>patch</b> (a diff, here, and not an Orca
        patch). Undoing applies the old values <i>backwards</i>, so a cell changed twice lands where it began.</p>`,
      `Finish <code>undo</code> and <code>redo</code>.`, EDIT, D.E4_START, D.E4_SOLVE, ['put', 'commit', 'undo', 'redo', 'done', 'undone', 'pending', 'load', 'toText'], f => {
        clean(f);
        f.put(0, 0, 'a'); f.put(0, 0, 'b'); f.put(1, 0, 'c'); f.commit();
        f.put(2, 0, 'd'); f.commit();
        f.undo(); const a = row0(f); f.undo(); const b = row0(f); f.redo(); const c = row0(f); f.redo(); const d = row0(f);
        return [is('one undo', a, 'bc....'), is('two undos, with a cell that changed twice', b, '......'), is('redo', c, 'bc....'), is('redo again', d, 'bcd...')];
      }, ['<code>cells[c.i] = c.was</code> for each change, last first, then <code>undone.push(patch)</code>.']),
    step(`<p>Type, undo, type something else, redo. This version brings back the thing you replaced, on top of what you
        just typed, from a past that no longer leads to the present.</p>`,
      `Make a new edit throw away what could have been redone.`, EDIT, FORK, FORK.replace('  pending = []\n}', '  pending = []\n  undone = []\n}'),
      ['put', 'commit', 'undo', 'redo', 'done', 'undone', 'pending', 'load', 'toText'], f => {
        clean(f);
        f.put(0, 0, 'A'); f.commit(); f.undo(); f.put(0, 0, 'B'); f.commit(); f.redo();
        const a = row0(f);
        clean(f);
        f.put(0, 0, 'A'); f.commit(); f.undo(); f.commit(); f.redo();
        return [is('redo after a new edit does nothing', a, 'B.....'), is('a commit with no changes keeps redo alive', row0(f), 'A.....')];
      }, ['Which list should <code>commit</code> empty, and only when it really made a patch?']),
    step(`<p>To you, dragging a block is one act. To this code it is an erase, which commits, and a paste, which commits
        again. One undo leaves the block gone. A <b>gesture</b> should be one patch, so the pieces must not commit and the
        gesture must.</p>`,
      `Make <code>drag</code> a single undo step. <code>erase</code> and <code>paste</code> must still be one step each.`,
      join(EDIT, D.HISTORY), D.E5_START, D.E5_SOLVE, ['drag', 'erase', 'paste', 'sel', 'undo', 'done', 'undone', 'pending', 'load', 'toText'], f => {
        const pick = () => { clean(f); f.load('.D4C4...'); Object.assign(f.sel, { x: 1, y: 0, w: 3, h: 0 }); };
        pick(); f.drag(0, 2); f.undo(); const a = row0(f) + '/' + f.toText().split('\n')[2].slice(0, 6);
        pick(); f.erase(); const e = f.done.length; f.undo();
        pick(); f.paste('zz'); const p = f.done.length;
        return [is('row 0 and row 2 after one undo of a drag', a, '.D4C4./......'), is('patches after one erase, and one paste', [e, p], [1, 1])];
      }, ['Write <code>eraseCells</code> and <code>pasteCells</code> that do not commit, and call <code>commit()</code> once at the end of each gesture.']),
    quiz('The patch is playing. You type a glyph, a few frames run and write outputs elsewhere, then you undo. What should happen?',
      ['only the cell you typed goes back; what the frames wrote stays',
        { t: 'the whole grid returns to how it looked when you typed', wrong: 'That rewinds the music too. It takes a snapshot, and it would undo counters and walkers you never touched.' },
        { t: 'undo should be refused while the clock runs', wrong: 'Editing while it plays is the point of livecoding, and mistakes happen then.' }],
      'The engine writes with <code>set</code> and your hands write with <code>put</code>, so history holds only your hands.'),
    quiz('A 64 by 32 grid, one byte a cell, 100 steps of undo, on a small chip. Snapshots or patches?',
      ['patches: typing costs a few bytes a step, where snapshots cost about 200 kB',
        { t: 'snapshots: they are simpler, and memory is not a concern', wrong: '2048 cells times 100 is 204,800 bytes, more memory than many small microcontrollers have in total.' },
        { t: 'patches: they are faster and smaller in every case', wrong: 'An edit that changes the whole grid makes a patch bigger than a snapshot, since it stores position and both values.' }],
      'Cap the history too, by steps or by bytes, and drop the oldest. An unbounded list is a slow leak.'),
  ],
});

// ------------------------------------------------------------------ 5: tests against a reference
const HUNT = `// reference(patch, n) gives the grids a trusted engine makes: the start, then n frames.
// try patches from..to-1 for 6 frames each. answer the first failure as
// { k, frame, x, y, got, want }, or null if all agree
function hunt(from, to) {
  return null
}

print(JSON.stringify(hunt(0, 300)))
`;
const HUNTS = HUNT.replace('  return null\n', `  for (let k = from; k < to; k++) {
    const patch = randomPatch(k)
    const d = firstDiff(record(patch, 6), reference(patch, 6))
    if (d) return { k, ...d }
  }
  return null
`);
const SHRINK = `// fails(patch) says whether the bug still shows. turn glyphs into dots, one at a
// time, keeping each change only if it still fails, until nothing more can go
function shrink(patch, fails) {
  return patch
}

print(shrink('.A7.\\nxyz.', p => p.includes('A') && p.includes('7')))
`;
const SHRINKS = SHRINK.replace('  return patch\n', `  let smaller = true
  while (smaller) {
    smaller = false
    for (let i = 0; i < patch.length; i++) {
      if (patch[i] === '.' || patch[i] === '\\n') continue
      const cut = patch.slice(0, i) + '.' + patch.slice(i + 1)
      if (fails(cut)) {
        patch = cut
        smaller = true
      }
    }
  }
  return patch
`);
const OLD = join(D.GRID_NO_GET, D.GET_DOT, D.LOCKS, D.FRAME, D.MOVE, D.LISTEN, D.RUNOP, D.RANDOM, D.table(D.ALL_R), D.RECORD, D.FIRSTDIFF, FUZZ);
const failing = (f, from, to) => {
  for (let k = from; k < to; k++) {
    const p = f.randomPatch(k), ref = REF(p, 6), i = f.record(p, 6).findIndex((g, j) => g !== ref[j]);
    if (i >= 0) return k;
  }
  return null;
};
const G4 = D.G4_START.replace('// two rows somebody "tidied" last week', '// somebody retyped these two rows last week, "tidier"');
const G4S = D.G4_SOLVE.replace('// two rows somebody "tidied" last week', '// somebody retyped these two rows last week, "tidier"');
const proof = lesson({
  id: 'deep-proof', title: 'proof against a reference', blurb: 'seeded chance, golden records, fuzzing and shrinking', minutes: 30,
  steps: [
    step(`<p>To test an engine you must be able to run it twice and get the same grids. <code>R</code> breaks that, so its
        chance comes from a <b>seeded</b> generator: the same seed gives the same numbers. This one is xorshift32, small
        enough for any chip and not fit for secrets.</p>`,
      `Finish <code>rnd</code> (shifts <code>13</code> left, <code>17</code> right, <code>5</code> left) and give <code>R</code> a number from <code>min</code> up to, not including, <code>max</code>.`,
      join(D.grid(true), D.LOCKS, D.FRAME, D.MOVE, D.LISTEN, D.RUNOP, D.table(D.ALL)), D.G1_START, D.G1_SOLVE, ['seed', 'rnd', 'load', 'frame', 'get'], (f, lab) => {
        f.seed(1);
        const three = [0, 1, 2].map(() => Math.round(f.rnd() * 4294967296));
        f.load('2R5'); f.seed(9);
        const seen = new Set();
        for (let k = 0; k < 60; k++) { lab.quietly(() => f.frame(k)); seen.add(f.get(1, 1)); }
        return [is('the first three numbers from seed 1', three, [270369, 67634689, 2647435461]), is('what 2R5 writes over 60 frames', [...seen].sort(), ['2', '3', '4'])];
      }, ['<code>state ^= state >>> 17</code>, then <code>state ^= state << 5</code>.', '<code>Math.floor(rnd() * (max - v.min) + v.min)</code>, where max 0 means 36.']),
    step(`<p>A <b>golden record</b> is a patch and every grid it produced on a day you trusted the engine. Later runs are
        compared with it. A bare "not equal" is useless on 128 cells over 50 frames, so the first job is to say <i>where</i>.</p>`,
      `Finish <code>firstDiff</code>: the first frame that differs, and in it the first cell in reading order.`,
      join(ALL, D.RECORD), D.G3_START, D.G3_SOLVE, ['firstDiff'], f => [
        is('equal records', f.firstDiff(['ab\ncd', 'ef\ngh'], ['ab\ncd', 'ef\ngh']), null),
        is('two wrong cells in frame 1, and more later', f.firstDiff(['ab\ncd', 'eX\nYh', 'zz\nzz'], ['ab\ncd', 'ef\ngh', 'ij\nkl']), { frame: 1, x: 1, y: 0, got: 'X', want: 'f' })],
      ['Inside the two loops: <code>if (got !== b[y][x]) return …</code>']),
    step(`<p>Two rows of the table have been rewritten by hand and they read well. The golden file disagrees. Trust the record,
        find the frame and cell it names, and work back to the operator that wrote there.</p>`,
      `Run it, read the report, and repair the row.`, join(ALL, D.RECORD, D.FIRSTDIFF, D.GOLD_KIT_TEXT), G4, G4S, null,
      vsRef([[D.GOLD_PATCH, D.GOLD_FRAMES, 'the golden patch'], ['.4Z9.....\n..d......', 6, 'lerp arriving from above'], ['3Z4......', 5, 'lerp with a step that would overshoot']]),
      ['Look at what <code>Z</code> does when its value is closer to the target than one step.', 'Within one step of the target, the answer is the target.']),
    step(`<p>Golden records only cover patches you thought of. <b>Differential testing</b> makes up patches by the thousand
        and runs each through your engine and a second, trusted one. <code>randomPatch(k)</code> is seeded, so failure
        number <code>k</code> can be replayed. <code>R</code> is left out of these patches: the two engines roll different dice.</p>`,
      `Write <code>hunt</code>. The engine above has one old shortcut in it.`, OLD, HUNT, HUNTS, ['hunt', 'randomPatch', 'record'], f => {
        const want = failing(f, 0, 300);
        const got = f.hunt(0, 300);
        return [t('it finds the first failing patch', got && got.k === want, `The first patch that fails is number ${want}; yours answered ${JSON.stringify(got)}.`),
          t('the report says where', got && ['frame', 'x', 'y', 'got', 'want'].every(n => n in got), 'Spread the difference into the answer: <code>{ k, ...d }</code>.'),
          is('a range with no failure', f.hunt(want, want), null)];
      }, ['For each k: make the patch, then compare <code>record(patch, 6)</code> with <code>reference(patch, 6)</code>.'], { api: { reference: REF } }),
    step(`<p>A failing random patch is a haystack of glyphs. <b>Shrinking</b> removes what the failure does not need, and what
        is left usually names the bug. It then joins your tests for good as a regression case.</p>`,
      `Write <code>shrink</code>.`, '', SHRINK, SHRINKS, ['shrink'], f => {
        const a = f.shrink('.A7.q\nxyz..', p => p.includes('A') && p.includes('7'));
        const b = f.shrink('ab\ncd', p => !p.includes('b') || p.includes('a'));
        return [is('only the two glyphs that matter remain', a, '.A7..\n.....'), is('a glyph that becomes removable after another went', b, '..\n..')];
      }, ['Loop over the characters; skip dots and newlines.', 'Repeat the whole pass while any pass removed something.']),
    step(`<p>Now the capstone. The hunt reports a difference near an edge. The shortcut is from the first chapter: off the
        grid, <code>get</code> answers with a dot, so an operator there reads an empty cell. Orca reads nothing at all.
        Both seem reasonable. Only one is compatible, and only a test like this one could tell you which you wrote.</p>`,
      `Write a <code>get</code> that matches, and let 200 random patches agree.`, join(D.GRID_NO_GET, D.LOCKS, D.FRAME, D.MOVE, D.LISTEN, D.RUNOP, D.RANDOM, D.table(D.ALL_R), D.RECORD, D.FIRSTDIFF, FUZZ),
      D.G6_START, D.G6_SOLVE, ['get', 'record', 'randomPatch'], f => {
        const k = failing(f, 0, 200);
        const edge = '...F\n....';
        const ref = REF(edge, 2);
        return [t('200 random patches agree with the reference', k === null, `Patch ${k} still differs.`),
          is('an F against the right edge', f.record(edge, 2)[2], ref[2])];
      }, ['What should <code>get</code> return when <code>inside</code> is false, if a dot is wrong?']),
  ],
  outro: `You have an engine with a stated order, a clock that holds, notes that end, history you can trust and a way to prove
    it behaves. Keep these tests in the repository and run them before any change reaches a port.`,
});

export const DEEP = [order, time, midi, undo, proof];
