// going deep, the last lesson: aeroplanes
import { S, fill, call, tries, equals, near, isList, same, show } from './deep-kit.js';
import * as c from './codes.js';

const pair = p => [c.cprOf(c.bitsOf(c.positionMsg('F00D09', 30000, p[0], p[1], 0))), c.cprOf(c.bitsOf(c.positionMsg('F00D09', 30000, p[0], p[1], 1)))];
const HIDDEN = [
  { icao: 'F00D11', name: 'KITE40', feet: 24975, lat: -33.9012, lon: 151.1804 },
  { icao: 'F00D12', name: 'MARTIN', feet: 800, lat: 40.6405, lon: -73.7811 },
  { icao: 'F00D13', name: 'LARK9', feet: 41000, lat: 64.13, lon: -21.9402 },
];

export const adsb = {
  id: 'adsb', title: 'capstone: what flies overhead', minutes: 40, bench: 'radio',
  blurb: 'From pulses a millionth of a second long to names, heights and places of aeroplanes.',
  steps: [
    {
      say: S`<p>About twice a second an airliner shouts on 1090 MHz who it is, how high and where. The system is called <b>ADS-B</b>, its messages <b>Mode S</b>. Anyone may listen. The planes in this lesson are invented, and so is the radio wave. The format is the real one.</p>
<p>It is the plainest signal in this module: carrier on, carrier off. You get the strength, two samples per microsecond. Each message opens with a <b>preamble</b> of 16 samples, with pulses at 0, 2, 7 and 9:</p>
<pre>█ █    █ █      then 112 bits</pre>`,
      task: 'Write <code>starts(m)</code>, a list of every place where a preamble begins. Take it as one when the weakest of the four pulses is more than twice the strongest of the other twelve samples.',
      ...fill(S`
function starts(m) {
  let out = []
  for (let at = 0; at + 240 <= m.length; at++) {
    let pulse = Infinity, gap = 0
    for (let k = 0; k < 16; k++) {
      ⟪let v = m[at + k]
      if ([0, 2, 7, 9].includes(k)) pulse = Math.min(pulse, v)
      else gap = Math.max(gap, v)¦// your turn⟫
    }
    if (⟪pulse > 2 * gap¦false⟫) out.push(at)
  }
  return out
}

let m = rf.sky()
scope(m.slice(90, 190))
print(starts(m).join(' '))`),
      check: tries('starts', () => [['The sky on your bench', c.sky()], ['Another sky', c.sky(HIDDEN, { seed: 7 })], ['Nothing but noise', c.ppm([], 3000, 0.1, 5)]].map(([what, m]) => { const want = c.ppmFind(m); return [what, [m], o => (!isList(o) ? 'I expected a list of places' : same(o, want) || `there are ${want.length} messages${want.length ? `, the first at ${want[0]}` : ''}, and yours found ${o.length}${o.length ? `, the first at ${o[0]}` : ''}`)]; })),
      hints: ['For the four places keep the smallest value, for the others the largest.', '<code>[0, 2, 7, 9].includes(k)</code> tells you which kind <code>k</code> is.'],
    },
    {
      say: S`<p>After the preamble each bit has two samples. Strong then weak is a 1, weak then strong is a 0. This is <b>pulse position</b> coding. Every bit holds one pulse, so you compare two neighbours and never need to know how strong the plane is.</p>
<p>The last 24 of the 112 bits are a CRC, made as in your lesson with a 25-bit divisor, <code>rf.MODES_POLY</code>. A whole message divides with nothing left over.</p>`,
      task: 'Write <code>bitsAt(m, at)</code>, the 112 bits of the message whose preamble starts at <code>at</code>, and <code>whole(bits)</code>, true if the CRC comes out. <code>rf.crc(bits, poly)</code> does the division.',
      ...fill(S`
function bitsAt(m, at) {
  let out = []
  ⟪for (let k = 0; k < 112; k++) {
    let a = at + 16 + 2 * k
    out.push(m[a] > m[a + 1] ? 1 : 0)
  }¦// your turn⟫
  return out
}
function whole(bits) {
  ⟪return rf.crc(bits, rf.MODES_POLY).every(b => b === 0)¦return true⟫
}

let m = rf.sky()
for (let at of rf.ppmFind(m)) {
  let b = bitsAt(m, at)
  print(rf.hexOf(b), whole(b) ? '' : 'damaged')
}`),
      check: r => {
        const m = c.sky(HIDDEN, { seed: 7 });
        for (const at of c.ppmFind(m)) {
          const want = c.ppmBits(m, at), a = call(r, 'bitsAt', m, at);
          if (a.why) return a.why;
          const q = same(a.v, want);
          if (!q) return isList(a.v) && a.v.length === 112 ? `Bit ${want.findIndex((v, k) => v !== a.v[k])} of the message at ${at} is wrong. The first bit's samples are at + 16 and at + 17.` : `I expected 112 bits, and got ${isList(a.v) ? a.v.length : show(a.v)}.`;
          const w = call(r, 'whole', want);
          if (w.why) return w.why;
          if (!!w.v !== c.modesOk(want)) return c.modesOk(want) ? 'A whole message was called damaged.' : 'A damaged message was let through.';
        }
        return true;
      },
      hints: ['Bit <code>k</code> begins at <code>at + 16 + 2 * k</code>.', '<code>whole</code> is the <code>good</code> of the CRC lesson, with another divisor.'],
    },
    {
      say: S`<p>Now the contents. Bits are counted from 0:</p>
<pre> 0 to  4   17: a plane reporting by itself
 8 to 31   its address, 24 bits
32 to 36   type: 1 to 4 a name, 9 to 18 a position
40 to 87   a name: eight letters of six bits, or
40 to 51   a height</pre>
<p>A letter is a place in <code>rf.AIS</code>. The height has 12 bits. The eighth, bit 47, is a flag: 1 means steps of 25 feet. Take the flag <i>out</i>, read the other 11 as one number <code>n</code>, and the height is <code>25 · n − 1000</code> feet.</p>`,
      task: 'Write both. <code>rf.num(bits, from, length)</code> reads bits as a number.',
      ...fill(S`
function name(bits) {
  let out = ''
  ⟪for (let k = 0; k < 8; k++) {
    out += rf.AIS[rf.num(bits, 40 + 6 * k, 6)]
  }¦// your turn⟫
  return out.trim()
}
function feet(bits) {
  ⟪let eleven = [...bits.slice(40, 47), ...bits.slice(48, 52)]
  return rf.num(eleven) * 25 - 1000¦return rf.num(bits, 40, 12) * 25 - 1000⟫
}

print(name(rf.bitsOf(rf.identMsg('F00D01', 'WREN1'))))
let where = rf.positionMsg('F00D01', 12400, 51.3, 3.2, 0)
print(feet(rf.bitsOf(where)), 'feet')`),
      check: r => {
        for (const n of ['WREN1', 'HERON22', 'A1B2C3D4']) { const g = tries('name', [[`The plane ${n}`, [c.bitsOf(c.identMsg('F00D01', n))], equals(n)]])(r); if (g !== true) return g; }
        return tries('feet', [12400, 800, 41000, -200].map(f => [`A plane at ${f} feet`, [c.bitsOf(c.positionMsg('F00D01', f, 10, 10, 0))], equals(f)]))(r);
      },
      hints: ['Letter <code>k</code> is <code>rf.AIS[rf.num(bits, 40 + 6 * k, 6)]</code>.', 'The eleven bits: <code>[...bits.slice(40, 47), ...bits.slice(48, 52)]</code>.'],
    },
    {
      say: S`<p>A position has only 17 bits each for latitude and longitude. For the whole globe that would be 300 metres a step. So the plane says only where it is <i>inside a zone</i>, as a fraction, to about 5 metres. It doesn't say which zone.</p>
<p>The trick is to send two kinds of message in turn. <b>Even</b> ones cut the globe into 60 zones of 6°, <b>odd</b> ones into 59 slightly larger ones. The two fractions drift apart from zone to zone, and their difference tells you the zone <code>j</code>:</p>
<pre>j   = floor(59·even - 60·odd + 0.5)
lat = 6 · (j mod 60 + even)</pre>
<p>Longitude works the same way. Zones narrow towards the poles, so their number <code>n</code> depends on the latitude: <code>rf.cprNL(lat)</code>.</p>
<pre>k   = floor((n-1)·even - n·odd + 0.5)
lon = 360/n · (k mod n + even)</pre>`,
      task: 'Finish <code>where(even, odd)</code>. Fractions are the 17-bit numbers divided by 131072. Latitudes of 270 and more mean south, longitudes of 180 and more mean west: take 360 off. <code>rf.mod(a, b)</code> is a remainder that is never negative.',
      ...fill(S`
function where(even, odd) {
  let ea = even.lat / 131072, oa = odd.lat / 131072
  let eo = even.lon / 131072, oo = odd.lon / 131072
  ⟪let j = Math.floor(59 * ea - 60 * oa + 0.5)
  let lat = 6 * (rf.mod(j, 60) + ea)
  if (lat >= 270) lat -= 360
  let n = rf.cprNL(lat)
  let k = Math.floor((n - 1) * eo - n * oo + 0.5)
  let lon = 360 / n * (rf.mod(k, n) + eo)
  if (lon >= 180) lon -= 360¦let lat = 6 * ea, lon = 6 * eo        // your turn⟫
  return { lat, lon }
}

let half = odd => rf.cprOf(rf.bitsOf(
  rf.positionMsg('F00D01', 12400, 51.3012, 3.2101, odd)))
let p = where(half(0), half(1))
print(p.lat.toFixed(4), p.lon.toFixed(4))`),
      check: tries('where', () => [[51.3012, 3.2101], [-33.9012, 151.1804], [40.6405, -73.7811], [-22.81, -43.2501], [1.3502, 103.99]].map(p => [`A plane at ${p.join(', ')}`, pair(p), g => (!g || typeof g.lat !== 'number' ? 'I expected { lat, lon }' : !near(g.lat, p[0], 0.001) ? `your latitude is ${show(g.lat)}` : near(g.lon, p[1], 0.001) || `the latitude is right, and your longitude is ${show(g.lon)}`)])),
      hints: ['<code>let j = Math.floor(59 * ea - 60 * oa + 0.5)</code>, then <code>6 * (rf.mod(j, 60) + ea)</code>.', 'Turn the latitude south <i>before</i> you ask <code>rf.cprNL</code> for the number of zones.', '<code>360 / n * (rf.mod(k, n) + eo)</code>, with <code>n = rf.cprNL(lat)</code>.'],
    },
    {
      say: S`<p>All together. Three planes are up. Each sends its name, an odd and an even position, mixed with the others'. Two messages were hit on the way. Believe one of them and you see a plane that isn't there, or one that jumps.</p>
<p>Your parts are in <code>rf</code> as <code>ppmFind(m)</code>, <code>ppmBits(m, at)</code>, <code>modesOk(bits)</code>, <code>callsign(bits)</code>, <code>altitude(bits)</code>, <code>cprOf(bits)</code> (gives <code>{ odd, lat, lon }</code>) and <code>cprDecode(even, odd)</code>.</p>`,
      task: 'Finish <code>planes(m)</code>: a list with one <code>{ icao, name, feet, lat, lon }</code> per plane. I will try it on a sky you haven\'t seen.',
      ...fill(S`
function planes(m) {
  let seen = {}
  for (let at of rf.ppmFind(m)) {
    let bits = rf.ppmBits(m, at)
    ⟪if (!rf.modesOk(bits)) continue
    ¦⟫let icao = rf.hexOf(bits.slice(8, 32))
    let type = rf.num(bits, 32, 5)
    let p = seen[icao] = seen[icao] || { icao }
    ⟪if (type <= 4) p.name = rf.callsign(bits).trim()
    if (type >= 9 && type <= 18) {
      p.feet = rf.altitude(bits)
      let half = rf.cprOf(bits)
      if (half.odd) p.odd = half
      else p.even = half
    }
    if (p.even && p.odd) {
      Object.assign(p, rf.cprDecode(p.even, p.odd))
    }¦// your turn⟫
  }
  return Object.values(seen)
}

for (let p of planes(rf.sky())) {
  print(p.icao, p.name, p.feet, 'ft at', p.lat, p.lon)
}`),
      check: tries('planes', () => [['The sky on your bench', c.PLANES, 61], ['A sky you haven\'t seen', HIDDEN, 7]].map(([what, list, seed]) => [what, [c.sky(list, { seed })], got => {
        if (!isList(got)) return 'I expected a list of planes';
        for (const p of list) {
          const g = got.find(x => x && x.icao === p.icao);
          if (!g) return `the plane ${p.icao} is missing`;
          if (g.name !== p.name) return `${p.icao} calls itself ${p.name}, and yours says ${show(g.name)}`;
          if (g.feet !== p.feet) return `${p.name} flies at ${p.feet} feet, and yours says ${show(g.feet)}. Was that message whole?`;
          if (!near(g.lat, p.lat, 0.001) || !near(g.lon, p.lon, 0.001)) return `${p.name} is at ${p.lat}, ${p.lon}, and yours is at ${show(g.lat)}, ${show(g.lon)}`;
        }
        return got.length === list.length || `there are ${list.length} planes, and yours lists ${got.length}. One came from a damaged message`;
      }])),
      hints: ['First of all, <code>if (!rf.modesOk(bits)) continue</code>.', 'Types 1 to 4 set <code>p.name</code>. Types 9 to 18 set <code>p.feet</code> and one of <code>p.even</code> and <code>p.odd</code>.', 'Once both halves are there: <code>Object.assign(p, rf.cprDecode(p.even, p.odd))</code>.'],
    },
    {
      quiz: {
        q: 'Your receiver at home works. Now and then a plane jumps 600 km sideways for one update and back, though every message passed its CRC. What is the likely cause?',
        options: ['the CRC missed an error', 'an old odd half was paired with a new even one, after the plane had crossed into another zone', 'the plane\'s GPS is broken', 'two planes share an address'],
        answer: 1,
        why: 'Yes. The two halves only work together when the plane has hardly moved between them. Real decoders pair halves no more than ten seconds apart, and refuse a pair whose two latitudes give different zone counts.',
        wrong: { 0: 'With 24 bits a damaged message slips through about once in 17 million. You would wait a long time.', 2: 'Possible, but look closer to home first: a jump by a whole zone and back is what a wrong zone number looks like.', 3: 'Then it would jump all the time, between two steady tracks.' },
      },
    },
  ],
  outro: `Filter, lock, slice, check, repair, decode. With a cheap USB receiver and an antenna 7 cm long the same code reads the real sky. Listening to these broadcasts is allowed in most countries; look up the rules where you live.`,
};
