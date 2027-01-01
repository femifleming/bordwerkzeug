// A note in words becomes a place among the songs: a small dictionary of moods, what the songs' own names and tags say,
// and what was liked after the same word before. No page and no network in here.
const L = (keys, vibes, bpm, tags) => ({ keys: keys.split(' '), vibes, bpm, tags });
export const LEXICON = [
  L('calm quiet still peace sleep slow soft gentle breathe', ['still'], 80, 'ambient|drone|downtempo'), L('sad lonely melancholy blue loss grief miss cry', ['still', 'deep'], 85, 'ambient|folk|classical'),
  L('happy joy glad smile fun sunny summer', ['bright', 'warm'], 118, 'pop|disco|funk'), L('warm cosy home love tender soul evening', ['warm'], 100, 'soul|jazz|dub'),
  L('deep water ocean under inside think', ['deep'], 115, 'deep|dub|minimal'), L('dark night black shadow cold winter fear', ['dark'], 120, 'dark|industrial|techno'),
  L('drive run road train move work focus morning', ['driving'], 125, 'house|techno|krautrock'), L('hard angry rage loud fight storm noise', ['hard'], 140, 'noise|hardcore|metal|industrial'),
  L('dance party club friends weekend', ['driving', 'warm'], 124, 'house|disco|garage'), L('rain fog grey clouds window', ['deep', 'still'], 90, 'ambient|dub'),
  L('bright light spring air sky clear', ['bright'], 110, 'idm|pop'), L('dream float space stars strange', ['still', 'deep'], 90, 'ambient|experimental|psychedelic'),
];
const STOP = new Set('the and for with that this you are was but not from have like something some music song songs play feel feeling very just into about want'.split(' '));
export const wordsOf = (note) => [...new Set(String(note).toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || [])].filter((w) => !STOP.has(w));
const near = (w) => LEXICON.find((e) => e.keys.includes(w)) || LEXICON.find((e) => e.keys.some((k) => w.length > 3 && (w.startsWith(k) || k.startsWith(w))));

let store = {};
/** where what was learned is kept: {word: {vibe: {}, tag: {}, bpm, n, yes: [ids]}} */
export const use = (s) => (store = s);
export function learn(note, song, y) {
  for (const w of wordsOf(note)) {
    const k = (store[w] ||= { vibe: {}, tag: {}, bpm: 0, n: 0, yes: [] }), d = y ? 1 : -0.6;
    if (song.vibe) k.vibe[song.vibe] = (k.vibe[song.vibe] || 0) + d;
    for (const t of song.tags || []) k.tag[t] = (k.tag[t] || 0) + d;
    if (y && song.bpm) k.bpm += (song.bpm - k.bpm) / ++k.n;
    k.yes = k.yes.filter((i) => i !== song.id); if (y) k.yes = [...k.yes, song.id].slice(-20);
  }
}
/** every song against the note; `net(song)` is the network's own 0..1 when there is something to compare with */
export function match(note, songs, net, n = 30, rand = Math.random) {
  const words = wordsOf(note), found = words.map((w) => [w, near(w), store[w]]);
  return songs.map((s) => {
    let z = 0; const why = [], text = `${s.t} ${s.a} ${s.al} ${s.g} ${(s.tags || []).join(' ')}`.toLowerCase();
    for (const [w, e, k] of found) {
      if (text.includes(w)) { z += 2.5; why.push(`says ${w}`); }
      if (e) {
        if (e.vibes.includes(s.vibe)) { z += 1.5; why.push(`${w}: ${s.vibe}`); }
        if (s.bpm) z += Math.max(0, 1 - Math.abs(s.bpm - e.bpm) / 25);
        if (new RegExp(e.tags).test(text)) z += 1;
      }
      if (k) {
        const t = (k.vibe[s.vibe] || 0) * 0.5 + (s.tags || []).reduce((a, x) => a + (k.tag[x] || 0), 0) * 0.3 + (k.yes.includes(s.id) ? 1.5 : 0);
        z += Math.max(-3, Math.min(3, t)); if (t > 0.4) why.push(`you liked this for ${w}`);
      }
    }
    if (net) { const p = net(s); z += p * 2; if (p > 0.7) why.push('the network agrees'); }
    return { song: s, z: z + rand() * 0.4, why: [...new Set(why)].slice(0, 3).join(', ') || 'a guess' };
  }).sort((a, b) => b.z - a.z).slice(0, n);
}
/** what the notes have taught, for looking outside the library: the tags liked most after words */
export function leanings(n = 6) {
  const sum = {};
  for (const k of Object.values(store)) for (const [t, v] of Object.entries(k.tag)) sum[t] = (sum[t] || 0) + v;
  return Object.entries(sum).filter((x) => x[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, n).map((x) => x[0]);
}
