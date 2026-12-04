// The SP-1 bench: an editor holds a Sleepcousonique dream; this bench reads it back to you (which
// places, which wires) and has the buttons that talk to a real SP-1 over USB (SCQ HELLO, SCQ TRY).
// Nothing here ever runs in a check or the self-test: the buttons only fire when you press them.

/** a dream's text -> what's in it: { places: [[name, place, nature]], wires: [text], problems: [[line, msg]] } */
export function readDream(text) {
  const places = [], wires = [], problems = [];
  String(text || '').split('\n').forEach((raw, i) => {
    const line = raw.replace(/;.*$/, '').trim();
    if (!line) return;
    let m;
    if ((m = line.match(/^the\s+(\w+)\s+(?:is|are)\s+(\w+)(?:\s+(-?[\d.]+))?/i))) places.push([m[1], m[2], m[3] ? +m[3] : null]);
    else if (/(-[\d.]*>|=>|>\||~[\d.]*>|\?>)/.test(line)) wires.push(line);
    else if (/^\d{4}-\d\d-\d\d$|^-+$|^drift\b|^tuning\b/.test(line)) { /* dates, rules, settings */ }
    else problems.push([i + 1, 'not a place ("the x is ...") or a wire ("a -> b")']);
  });
  return { places, wires, problems };
}

export function dreamBench(el, ww, ctx) {
  const { h, api } = ww;
  const sum = h('div', { class: 'iron-dream' });
  const log = h('pre', { class: 'iron-log' }, 'nothing sent yet');
  const say = t => { log.textContent = t; };
  const hello = h('button', { class: 'btn ghost small', onclick: async () => {
    say('asking every SP-1 on USB who it is…');
    const r = await api('sp1.hello');
    if (!r.ok) return say(r.error || 'the Mac could not look');
    if (!(r.sp1 || []).length) return say('no SP-1 found. Plugged in with a data cable, switched on, and the Sleepcousonique editor closed?');
    say(r.sp1.map(x => `${x.port}: ${x.answer || 'answers, but not as Sleepcousonique'}`).join('\n'));
  } }, 'who\'s there? (SCQ HELLO)');
  const send = h('button', { class: 'btn small', onclick: async () => {
    const text = ctx.code || '';
    const d = readDream(text);
    if (!d.places.length) return say('the dream has no places yet');
    say('sending ' + text.length + ' bytes: SCQ TRY ' + new TextEncoder().encode(text).length + '…');
    const r = await api('sp1.try', { text });
    say((r.ok ? '✓ playing on your SP-1 (not saved: switch scene or power off and it\'s gone)\n' : '✗ ' + (r.error || r.answer || 'it said no') + '\n') + (r.answer ? r.answer + '\n' : '') + (r.log || ''));
  } }, '▶ send to my SP-1 (SCQ TRY)');
  el.replaceChildren(h('div', { class: 'panel-title' }, 'your dream'), sum,
    h('div', { class: 'panel-title', style: { marginTop: '14px' } }, 'your SP-1'),
    h('p', { class: 'iron-note' }, 'Needs Sleepcousonique 1.4 or later on the SP-1, plugged in by USB, and the Sleepcousonique editor app closed (only one program can hold the port).'),
    h('div', { class: 'knob-row' }, send, hello), log);
  function show(text) {
    const d = readDream(text);
    sum.replaceChildren(
      h('div', { class: 'iron-places' }, d.places.length ? d.places.map(([n, p, k]) => h('span', { class: 'iron-place' }, h('b', {}, n), ' ' + p + (k !== null ? ' ' + k : ''))) : h('span', { class: 'note-empty' }, 'no places yet')),
      h('div', { class: 'iron-wires' }, d.wires.map(w => h('div', {}, w))));
    return d;
  }
  return {
    step() { setTimeout(() => show(ctx.code || ''), 0); },
    async run(code) {
      const d = show(code);
      return { ok: !d.problems.length, ...d, line: d.problems[0] && d.problems[0][0], error: d.problems[0] && d.problems[0][1],
        output: `${d.places.length} places, ${d.wires.length} wires. Press "send to my SP-1" to hear it.` };
    },
    stop() {}, destroy() {},
  };
}
