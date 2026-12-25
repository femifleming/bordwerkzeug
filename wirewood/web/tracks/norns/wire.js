// Bytes on the wire, in pure JavaScript (no DOM: node tests import it).
//   OSC   oscEncode('/command/hz', 'f', [440]) -> bytes;  oscDecode(bytes) -> { path, types, args }
//   MIDI  midiText([0x90, 60, 100]) -> 'note on  ch 1  note 60  vel 100'
// The lessons' checks compare what the learner's Lua built with what these build.

export const hex = bytes => Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
export const unhex = s => (String(s).replace(/[^0-9a-f]/gi, '').match(/../g) || []).map(h => parseInt(h, 16));

/** a string, its zero, and more zeros up to the next multiple of four */
export function oscString(s) {
  const b = Array.from(String(s), c => c.charCodeAt(0) & 255);
  do b.push(0); while (b.length % 4);
  return b;
}
const be32 = n => { const v = new DataView(new ArrayBuffer(4)); v.setInt32(0, n); return [...new Uint8Array(v.buffer)]; };
const bef32 = x => { const v = new DataView(new ArrayBuffer(4)); v.setFloat32(0, x); return [...new Uint8Array(v.buffer)]; };

/** types: one letter per argument: i (int32), f (float32), s (string). Everything big-endian. */
export function oscEncode(path, types = '', args = []) {
  const out = [...oscString(path), ...oscString(',' + types)];
  [...types].forEach((t, i) => {
    if (t === 'i') out.push(...be32(Math.round(args[i])));
    else if (t === 'f') out.push(...bef32(args[i]));
    else if (t === 's') out.push(...oscString(args[i]));
  });
  return out;
}

export function oscDecode(bytes) {
  const b = Array.from(bytes);
  let at = 0;
  const str = () => {
    let e = at;
    while (e < b.length && b[e] !== 0) e++;
    const s = String.fromCharCode(...b.slice(at, e));
    at = (Math.floor(e / 4) + 1) * 4;
    return s;
  };
  if (b.length % 4 || b[0] !== 0x2f) return null;            // an address starts with / and everything is in fours
  const path = str(), tags = str();
  if (tags[0] !== ',') return null;
  const types = tags.slice(1), args = [];
  const view = new DataView(Uint8Array.from(b).buffer);
  for (const t of types) {
    if (t === 'i') { if (at + 4 > b.length) return null; args.push(view.getInt32(at)); at += 4; }
    else if (t === 'f') { if (at + 4 > b.length) return null; args.push(view.getFloat32(at)); at += 4; }
    else if (t === 's') args.push(str());
    else if (t === 'T') args.push(true);
    else if (t === 'F') args.push(false);
    else if (t === 'N') args.push(null);
    else return null;
  }
  return { path, types, args };
}

/** an OSC message as one readable line: /command/hz ,f 440 */
export function oscText(bytes) {
  const m = oscDecode(bytes);
  if (!m) return '(not a whole OSC message)';
  const show = (a, i) => m.types[i] === 'f' ? String(Math.round(a * 10000) / 10000) : m.types[i] === 's' ? JSON.stringify(a) : String(a);
  return `${m.path} ,${m.types}${m.args.length ? ' ' + m.args.map(show).join(' ') : ''}`;
}

const KINDS = { 0x80: 'note off', 0x90: 'note on', 0xa0: 'key pressure', 0xb0: 'cc', 0xc0: 'program', 0xd0: 'pressure', 0xe0: 'pitch bend' };
const REAL = { 0xf8: 'clock', 0xfa: 'start', 0xfb: 'continue', 0xfc: 'stop', 0xfe: 'active sensing', 0xf2: 'song position', 0xf3: 'song select', 0xf0: 'sysex' };

/** MIDI bytes as words */
export function midiText(bytes) {
  const [s, a, b] = bytes;
  if (s >= 0xf0) return REAL[s] || 'system';
  const kind = s & 0xf0, ch = (s & 0x0f) + 1;
  if (kind === 0x90) return `${b ? 'note on' : 'note off (a note on with velocity 0)'}  ch ${ch}  note ${a}  vel ${b}`;
  if (kind === 0x80) return `note off  ch ${ch}  note ${a}`;
  if (kind === 0xb0) return `cc  ch ${ch}  number ${a}  value ${b}`;
  if (kind === 0xe0) return `pitch bend  ch ${ch}  ${a + (b << 7)}`;
  if (KINDS[kind]) return `${KINDS[kind]}  ch ${ch}  ${[a, b].filter(x => x !== undefined).join(' ')}`;
  return 'data without a status byte';
}

/** the MIDI messages a snapshot holds, as { type, note, vel, ch, cc, val } (like norns' midi.to_msg) */
export function midiMsg(bytes) {
  const [s, a, b] = bytes, kind = s & 0xf0, ch = (s & 0x0f) + 1;
  if (s >= 0xf0) return { type: (REAL[s] || 'other').replace(' ', '_') };
  if (kind === 0x90) return { type: b > 0 ? 'note_on' : 'note_off', note: a, vel: b, ch };
  if (kind === 0x80) return { type: 'note_off', note: a, vel: b, ch };
  if (kind === 0xb0) return { type: 'cc', cc: a, val: b, ch };
  if (kind === 0xe0) return { type: 'pitchbend', val: a + (b << 7), ch };
  return { type: 'other', ch };
}
