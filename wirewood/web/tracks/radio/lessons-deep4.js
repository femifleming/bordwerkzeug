// going deep: finding errors, and repairing them
import { S, fill, call, tries, equals, near, isList, show } from './deep-kit.js';
import * as m from './modes.js';
import * as c from './codes.js';

const letters = t => Array.from(t, x => x.charCodeAt(0));

const REMAINDER = S`function remainder(bits, poly) {
  let r = [...bits], n = poly.length
  ⟪for (let k = 0; k + n <= r.length; k++) {
    if (r[k]) {
      for (let j = 0; j < n; j++) r[k + j] ^= poly[j]
    }
  }¦// your turn⟫
  return r.slice(r.length - (n - 1))
}
`;

export const crc = {
  id: 'crc', title: 'finding errors', minutes: 30, bench: 'radio',
  blurb: 'A parity bit, a checksum you can fool, and the long division that you can hardly fool by accident.',
  steps: [
    {
      say: S`<p>Every receiver so far printed whatever it heard, right or wrong. To know the difference, the sender has to add something the receiver can test.</p>
<p>The least is one bit. A <b>parity bit</b> is chosen so that the number of ones is even. Flip one bit on the way and it is odd. Flip two and it is even again, and nobody notices.</p>`,
      task: 'Write <code>parity(bits)</code>: 1 if the list holds an odd number of ones, else 0. Then see which damage shows.',
      ...fill(S`
function parity(bits) {
  ⟪return bits.reduce((a, b) => a ^ b, 0)¦return 0⟫
}

let word = [1, 0, 1, 1, 0, 0, 1]
let sent = [...word, parity(word)]
print('sent', sent.join(''), 'test', parity(sent))
for (let hits of [1, 2, 3]) {
  let got = rf.burst(sent, 2, hits)
  print(hits, 'flipped:', got.join(''), 'test', parity(got))
}`),
      check: tries('parity', () => [[1, 0, 1, 1, 0, 0, 1], [1, 1, 1], [0, 0, 0, 0], m.randomBits(41, 3), m.randomBits(41, 4)].map(b => [b.join(''), [b], equals(b.reduce((x, y) => x ^ y, 0))])),
      hints: ['Count the ones and take <code>% 2</code>.', 'Or fold the list with <code>^</code> (XOR), which flips its answer at every 1.'],
    },
    {
      say: S`<p>More bits should catch more. A <b>checksum</b> adds up the bytes of a message and sends the sum, cut to one byte. A single flipped bit always changes it. But a sum doesn't care about order, and two errors can cancel.</p>`,
      task: 'Fool it. Write <code>twin(bytes)</code>, giving back a <i>different</i> message of the same length with the same sum. It has to work for any message whose bytes aren\'t all the same.',
      ...fill(S`
function sum(bytes) {
  return bytes.reduce((a, b) => a + b, 0) % 256
}
function twin(bytes) {
  let out = [...bytes]
  ⟪let k = out.findIndex(b => b !== out[0])
  out[0] = bytes[k]
  out[k] = bytes[0]¦// your turn⟫
  return out
}

let bytes = Array.from('PAY 19 EUR', ch => ch.charCodeAt(0))
let other = twin(bytes)
print(String.fromCharCode(...bytes), sum(bytes))
print(String.fromCharCode(...other), sum(other))`),
      check: tries('twin', () => ['PAY 19 EUR', 'AAAB', 'hello'].map(t => [`"${t}"`, [letters(t)], o => {
        const a = letters(t), sum = x => x.reduce((p, q) => p + q, 0) % 256;
        if (!isList(o) || o.length !== a.length) return `I expected ${a.length} bytes`;
        if (o.some(v => !Number.isInteger(v) || v < 0 || v > 255)) return 'a byte must be a whole number from 0 to 255';
        if (o.every((v, k) => v === a[k])) return 'that is the same message';
        return sum(o) === sum(a) || `the sums are ${sum(a)} and ${sum(o)}`;
      }])),
      hints: ['Swapping two bytes keeps the sum. They must differ, or nothing changes.', 'Or add 1 to one byte and take 1 from another, if both stay within 0 to 255.'],
    },
    {
      say: S`<p>Division mixes better than addition: every digit you divide touches the rest of the sum. A <b>CRC</b> (cyclic redundancy check) is the remainder of a long division on bits, where "subtract" is XOR, so nothing is ever carried.</p>
<pre>1011000 divided by 1011
1011         the first bit is 1: XOR
0000000      nothing left: remainder 000</pre>
<p>The divisor is called the <b>polynomial</b>. With <code>n</code> bits in it, the remainder has <code>n - 1</code>.</p>`,
      task: 'Do the division. Walk <code>k</code> along <code>r</code> as long as the divisor still fits. Where <code>r[k]</code> is 1, XOR the whole divisor in at that place.',
      ...fill(REMAINDER + S`
print(remainder([1, 0, 1, 1, 0, 0, 0], [1, 0, 1, 1]).join(''))
print(remainder([1, 1, 0, 1, 0, 0, 0], [1, 0, 1, 1]).join(''))`),
      check: tries('remainder', () => [[[1, 1, 0, 1, 0, 0, 0], [1, 0, 1, 1]], [[1, 0, 1, 1, 0, 0, 0], [1, 0, 1, 1]], [m.randomBits(40, 8), c.CRC16], [m.randomBits(33, 9), [1, 0, 0, 1, 1]]].map(([b, p]) => [`${b.length} bits divided by ${p.join('')}`, [b, p], equals(c.crc(b, p))])),
      hints: ['<code>for (let k = 0; k + n &lt;= r.length; k++)</code>', 'Inside, if <code>r[k]</code> is 1: <code>for (let j = 0; j &lt; n; j++) r[k + j] ^= poly[j]</code>.'],
    },
    {
      say: S`<p>The sender puts 16 noughts after the message, divides, and sends the remainder in their place. That makes the whole thing divide exactly. The receiver divides everything and wants to see only noughts.</p>
<p>A 16-bit CRC catches every single flip and every <b>burst</b> (damage in one stretch) of up to 16 bits, wherever it falls. Longer bursts slip through about once in 65536.</p>`,
      task: 'Write <code>send(bits)</code>, giving back the message with its 16 check bits, and <code>good(bits)</code>, giving back <code>true</code> when all is well. <code>rf.crc(bits, rf.CRC16)</code> is your division.',
      ...fill(S`
function send(bits) {
  ⟪let room = new Array(16).fill(0)
  return [...bits, ...rf.crc([...bits, ...room], rf.CRC16)]¦return bits⟫
}
function good(bits) {
  ⟪return rf.crc(bits, rf.CRC16).every(b => b === 0)¦return true⟫
}

let sent = send(rf.bitsOf('C0FFEE'))
print(rf.hexOf(sent), good(sent))
let missed = 0, tried = 0
for (let len = 1; len <= 16; len++) {
  for (let at = 0; at + len <= sent.length; at++) {
    tried++
    if (good(rf.burst(sent, at, len))) missed++
  }
}
print(missed, 'of', tried, 'bursts missed')`),
      check: r => {
        for (const seed of [11, 12]) {
          const bits = m.randomBits(48, seed), s = call(r, 'send', bits);
          if (s.why) return s.why;
          const want = [...bits, ...c.crc([...bits, ...new Array(16).fill(0)], c.CRC16)];
          const q = equals(want)(s.v);
          if (q !== true) return `${isList(s.v) && s.v.length !== 64 ? `48 bits should become 64, and yours became ${s.v.length}.` : 'The 16 check bits are not the remainder of the message with 16 noughts after it.'}`;
          const clean = call(r, 'good', want);
          if (clean.why) return clean.why;
          if (clean.v !== true) return `An undamaged message should be good (<code>true</code>), and yours said ${show(clean.v)}.`;
          for (const [at, len] of [[0, 1], [63, 1], [5, 2], [20, 16], [47, 9]]) {
            const a = call(r, 'good', c.burst(want, at, len));
            if (a.why) return a.why;
            if (a.v) return `${len} flipped bits from place ${at} went unnoticed.`;
          }
        }
        return true;
      },
      hints: ['<code>rf.crc([...bits, ...room], rf.CRC16)</code>, where <code>room</code> is 16 noughts.', '<code>good</code>: the remainder of the whole, and <code>.every(b =&gt; b === 0)</code>.'],
    },
    {
      say: S`<p>In real code nobody keeps bits in lists. A 16-bit number, the <b>register</b>, holds the remainder so far, and the divisor without its top bit is <code>0x1021</code>.</p>
<p>Everyone tests their CRC on the text <code>123456789</code>. This kind must give <code>31C3</code> when the register starts at 0, and <code>29B1</code> when it starts at <code>FFFF</code>. The code below gives neither, for two reasons.</p>`,
      task: 'Find both bugs in <code>crc16(bytes, start)</code>. Follow the top bit, and think about how wide the register is.',
      ...fill(S`
function crc16(bytes, start) {
  let reg = start
  for (let byte of bytes) {
    reg ^= byte << 8
    for (let k = 0; k < 8; k++) {
      ⟪let top = reg & 0x8000
      reg = (reg << 1) & 0xffff
      if (top) reg ^= 0x1021¦reg = reg << 1
      if (reg & 0x8000) reg ^= 0x1021⟫
    }
  }
  return reg
}

let text = Array.from('123456789', ch => ch.charCodeAt(0))
print(crc16(text, 0).toString(16), 'should be 31c3')
print(crc16(text, 0xffff).toString(16), 'should be 29b1')`),
      check: tries('crc16', () => [['123456789', 0, 0x31C3], ['123456789', 0xFFFF, 0x29B1], ['WW', 0, c.num(c.crc([...c.bitsOf(letters('WW')), ...new Array(16).fill(0)], c.CRC16))]].map(([t, start, want]) => [`"${t}" starting at ${start.toString(16)}`, [letters(t), start], v => v === want || (typeof v === 'number' && (v > 0xffff || v < 0) ? `${v.toString(16)} is more than 16 bits wide` : `expected ${want.toString(16)}, and yours gave ${typeof v === 'number' ? v.toString(16) : show(v)}`)])),
      hints: ['The bit that decides is the one about to be shifted <i>out</i>. Look at it before shifting.', 'JavaScript numbers don\'t stop at 16 bits: <code>(reg &lt;&lt; 1) &amp; 0xffff</code>.'],
    },
    {
      quiz: {
        q: 'You build a radio switch for a garden gate. Messages carry a CRC. A colleague says: "then nobody can forge a message, it wouldn\'t check out". What do you answer?',
        options: ['right, the odds are one in 65536', 'right, if you keep the polynomial secret', 'wrong: anyone can work out the CRC of their own message. It is against accidents, and forgery needs a code with a secret key', 'wrong: use a 32-bit CRC'],
        answer: 2,
        why: 'Yes. A CRC has no secret in it. Against people you need a message authentication code (HMAC, for example), and a counter as well, so that an old recording can\'t be played back.',
        wrong: { 0: 'That is the chance for random damage. A forger doesn\'t guess, they calculate.', 1: 'From a few recorded messages the polynomial can be worked out. There are tools for it.', 3: 'A longer one is just as easy to calculate.' },
      },
    },
  ],
  outro: `A receiver that finds an error can ask for the message again. When there is no way back to the sender, it must repair. That is next.`,
};

const DB = S`function spread(db, rate) {
  let ratio = 10 ** (db / 10)
  return Math.sqrt(1 / (2 * ⟪rate * ¦⟫ratio))
}
`;

export const fec = {
  id: 'fec', title: 'repairing errors', minutes: 36, bench: 'radio',
  blurb: 'Bits that point at their own mistakes, a shuffle against static, and a search for the likeliest message.',
  steps: [
    {
      say: S`<p>In 1950 Richard Hamming, tired of a computer that stopped at every error, put three parity bits among four data bits. Each watches a different group of places:</p>
<pre>place   1  2  3  4  5  6  7
test 1  x     x     x     x
test 2     x  x        x  x
test 4           x  x  x  x</pre>
<p>If a test comes out odd, add its number. The sum <i>is</i> the place of the wrong bit: 3 is in tests 1 and 2 and in no other. This sum is called the <b>syndrome</b>, and 0 means all is well.</p>`,
      task: 'Write <code>fix(w)</code> for a list of seven bits. Mind that place 1 is <code>w[0]</code>. Give back the repaired seven.',
      ...fill(S`
function fix(w) {
  let out = [...w]
  ⟪let t1 = w[0] ^ w[2] ^ w[4] ^ w[6]
  let t2 = w[1] ^ w[2] ^ w[5] ^ w[6]
  let t4 = w[3] ^ w[4] ^ w[5] ^ w[6]
  let place = t1 + 2 * t2 + 4 * t4
  if (place) out[place - 1] ^= 1¦// your turn⟫
  return out
}

let sent = rf.hammingEncode([1, 0, 1, 1])
print('sent ', sent.join(''))
for (let k = 0; k < 7; k++) {
  let hurt = rf.burst(sent, k, 1)
  print('got  ', hurt.join(''), 'fixed', fix(hurt).join(''))
}`),
      check: tries('fix', () => [[1, 0, 1, 1], [0, 1, 1, 0], [0, 0, 0, 1]].flatMap(d => { const w = c.hammingEncode(d); return [['An unharmed word', [w], equals(w)], ...[0, 1, 2, 3, 4, 5, 6].map(k => [`A word hurt at place ${k + 1}`, [c.burst(w, k, 1)], equals(w)])]; })),
      hints: ['Test 1 is <code>w[0] ^ w[2] ^ w[4] ^ w[6]</code>.', 'With the three results: <code>place = t1 + 2 * t2 + 4 * t4</code>, and flip <code>out[place - 1]</code> if it isn\'t 0.'],
    },
    {
      say: S`<p>One error per word is all it can mend. Lightning doesn't spread its damage so kindly: it takes out ten bits in a row. So shuffle before sending. An <b>interleaver</b> writes the words as rows, and sends the columns:</p>
<pre>a1 a2 a3 …
b1 b2 b3 …     goes out as  a1 b1 c1 a2 b2 c2 …
c1 c2 c3 …</pre>
<p>Ten neighbours on the air then belong to ten different words.</p>`,
      task: 'Write <code>unshuffle(bits, rows)</code>, for words of 7 bits. What arrives at place <code>k</code> belongs in column <code>Math.floor(k / rows)</code> and row <code>k % rows</code>.',
      ...fill(S`
function unshuffle(bits, rows) {
  let out = []
  ⟪for (let k = 0; k < bits.length; k++) {
    let col = Math.floor(k / rows), row = k % rows
    out[row * 7 + col] = bits[k]
  }¦out = [...bits]        // your turn⟫
  return out
}

let data = rf.randomBits(40, 5)
let air = rf.interleave(rf.hammingSend(data), 10)
let hurt = rf.burst(air, 23, 10)
let got = rf.hammingReceive(unshuffle(hurt, 10))
let wrong = got.filter((b, k) => b !== data[k]).length
print('10 bits lost in a row,', wrong, 'wrong after repair')`),
      check: tries('unshuffle', () => [[10, 5], [4, 6], [16, 7]].map(([rows, seed]) => { const w = m.randomBits(rows * 7, seed); return [`${rows} words, shuffled`, [c.interleave(w, rows), rows], o => { const q = equals(w)(o); return q === true || (isList(o) && o.length === w.length ? `bit ${w.findIndex((v, k) => v !== o[k])} is not back in its place` : `I expected ${w.length} bits`); }]; })),
      hints: ['Every row is seven places long, so row <code>r</code>, column <code>c</code> is place <code>r * 7 + c</code>.', '<code>out[row * 7 + col] = bits[k]</code>'],
    },
    {
      say: S`<p>Space probes use another kind, a <b>convolutional code</b>. The encoder remembers the last two data bits, <code>a</code> (the last) and <code>b</code> (the one before), and for each new bit <code>x</code> it sends two:</p>
<pre>first  = x ^ a ^ b
second = x ^ b</pre>
<p>Every data bit leaves its mark on five sent bits. Any two different messages differ in at least five places on the air.</p>`,
      task: 'Write <code>encode(data)</code>. Start with <code>a</code> and <code>b</code> at 0, and send two extra noughts at the end, which bring the memory back to rest.',
      ...fill(S`
function encode(data) {
  let out = [], a = 0, b = 0
  for (let x of [...data, 0, 0]) {
    ⟪out.push(x ^ a ^ b, x ^ b)
    b = a
    a = x¦// your turn⟫
  }
  return out
}

print(encode([1]).join(''))
print(encode([1, 0, 1, 1]).join(''))`),
      check: tries('encode', () => [[1], [1, 0, 1, 1], [0, 0, 1], m.randomBits(30, 14)].map(d => [`The data ${d.join('')}`, [d], equals(c.convolve2(d))])),
      hints: ['<code>out.push(x ^ a ^ b, x ^ b)</code> adds both bits at once.', 'Then the memory moves on: first <code>b = a</code>, then <code>a = x</code>.'],
    },
    {
      say: S`<p>To decode, ask which message would have looked most like what arrived. For 100 bits there are 2¹⁰⁰ messages, but the encoder only has four memories (<b>states</b>). Andrew Viterbi saw in 1967 that if two histories arrive in the same state, the worse one can never win again. Drop it. Four survivors are enough, however long the message.</p>
<p>Received values are about +1 for a 1 and −1 for a 0. <code>rf.branch(s, bit)</code> gives the two bits sent from state <code>s</code>. The <code>cost</code> of a history is the sum of <code>(received − expected)²</code>.</p>`,
      task: 'Fill in the heart. For each new state <code>n</code>, both old states <code>s</code> are tried. Work out the total <code>c</code> of coming from <code>s</code>. If it is below <code>next[n]</code>, remember it, and remember <code>s</code> in <code>from[n]</code>.',
      ...fill(S`
function viterbi(r) {
  let cost = [0, 1e9, 1e9, 1e9], back = []
  let sign = bit => bit ? 1 : -1
  for (let k = 0; k < r.length; k += 2) {
    let next = [1e12, 1e12, 1e12, 1e12], from = [0, 0, 0, 0]
    for (let n = 0; n < 4; n++) {
      let bit = n >> 1, old = 2 * (n & 1)
      for (let s of [old, old + 1]) {
        let [p, q] = rf.branch(s, bit)
        ⟪let c = cost[s]
        c += (r[k] - sign(p)) ** 2
        c += (r[k + 1] - sign(q)) ** 2
        if (c < next[n]) {
          next[n] = c
          from[n] = s
        }¦// your turn⟫
      }
    }
    back.push(from)
    cost = next
  }
  let out = [], s = 0
  for (let from of back.reverse()) {
    out.unshift(s >> 1)
    s = from[s]
  }
  return out.slice(0, -2)
}

let sent = rf.convolve2([1, 0, 1, 1, 0, 0, 1])
let got = rf.burst(rf.burst(sent, 3, 1), 11, 1)
print('sent', sent.join(''))
print('got ', got.join(''))
print('data', viterbi(got.map(b => b ? 1 : -1)).join(''))`),
      check: r => tries('viterbi', () => [[24, 0, 0], [60, 0, 0], [60, 0.55, 21], [60, 0.55, 22], [60, 0.55, 23]].map(([n, noise, seed]) => {
        const d = m.randomBits(n, 30 + seed), t = c.convolve2(d), g = m.gauss(t.length, seed || 1);
        const x = t.map((b, k) => ((b ? 1 : -1) * (!noise && (k === 5 || k === 31) ? -1 : 1)) + noise * g[k]), best = c.viterbi(x);
        return [noise ? `${n} bits in noise` : `${n} bits with two flipped on the way`, [x], o => { const q = equals(best)(o); return q === true || (isList(o) && o.length === n ? `${best.filter((b, k) => b !== o[k]).length} of ${n} bits differ from the likeliest message` : `I expected ${n} bits`); }];
      }))(r),
      hints: ['Start from <code>cost[s]</code>, the price of being there, and add two squares.', '<code>(r[k] - sign(p)) ** 2</code> and <code>(r[k + 1] - sign(q)) ** 2</code>, then compare with <code>next[n]</code>.'],
    },
    {
      say: S`<p>What does it buy? A fair test counts the cost. The measure is <b>Eb/N0</b>, the energy spent per <i>data</i> bit against the noise, in decibels. A code of <b>rate</b> 1/2 sends twice as many bits, so each gets half the energy, and is noisier.</p>
<p>This table compares no code, the code with every value first rounded to a hard 0 or 1, and the code with the real values. But it was made by somebody selling the code. Its <code>spread</code>, the size of the noise beside a bit of size 1, forgets something.</p>`,
      task: 'Repair <code>spread(db, rate)</code>. The noise is <code>√(1 / (2 · rate · ratio))</code>. Then read the honest table.',
      ...fill(DB + S`
print('dB     none    hard    soft')
for (let db of [2, 4, 6]) {
  let bad = [0, 0, 0]
  for (let turn = 0; turn < 60; turn++) {
    let data = rf.randomBits(200, turn)
    let air = rf.convolve2(data)
    let g = rf.gauss(air.length, turn + 500)
    let coded = air.map((b, k) => (b ? 1 : -1)
      + spread(db, 1 / 2) * g[k])
    let plain = data.map((b, k) => (b ? 1 : -1)
      + spread(db, 1) * g[k])
    let hard = rf.viterbi(coded.map(Math.sign))
    let soft = rf.viterbi(coded)
    for (let k = 0; k < 200; k++) {
      bad[0] += (plain[k] > 0) != data[k]
      bad[1] += hard[k] != data[k]
      bad[2] += soft[k] != data[k]
    }
  }
  let part = bad.map(n => (n / 12000).toFixed(4))
  print(db, '  ', part.join('  '))
}`),
      check: tries('spread', () => [[4, 1 / 2], [4, 1], [7, 4 / 7]].map(([db, rate]) => [`${db} dB with a rate of ${show(rate)}`, [db, rate], v => near(v, Math.sqrt(1 / (2 * rate * 10 ** (db / 10))), 1e-6) || `the noise should be ${show(Math.sqrt(1 / (2 * rate * 10 ** (db / 10))))}, and yours is ${show(v)}. A code of rate 1/2 must see more noise per sent bit, not the same`])),
      hints: ['<code>rate</code> comes into the function and is never used.', '<code>Math.sqrt(1 / (2 * rate * ratio))</code>'],
    },
    {
      say: S`<p>At 2 dB the hard decoder makes things <i>worse</i>: a code can drown. At 4 dB it breaks even, while the soft one makes about one error where plain bits make twenty. Rounding too early throws away how sure you were, and costs about 2 dB.</p>
<p>Longer memories do better. The code with a memory of six bits, on Voyager and in Wi-Fi, keeps messages ten places apart instead of five, and needs 64 states.</p>`,
      quiz: {
        q: 'Your telemetry uses this code with soft Viterbi, and in steady noise it is perfect. Every few seconds a motor sparks for 20 bits, and then a line is garbage. What is the best next step?',
        options: ['round the values to 0 and 1 first', 'interleave, so that the 20 bad bits are spread over a long stretch', 'add a CRC', 'send every bit twice more'],
        answer: 1,
        why: 'Yes. The decoder can mend scattered damage and drowns in a dense patch. The price is delay: you wait for the whole block before you can put it back in order.',
        wrong: { 0: 'That throws away what the decoder knows about sureness. It costs 2 dB and the spark is still there.', 2: 'Worth having, to know that a line is bad. It doesn\'t bring the line back.', 3: 'The copies stand side by side, and one spark takes them all. It also costs power or time all day long.' },
      },
    },
  ],
  outro: `Real links stack these: a CRC to be sure, a code to repair, an interleaver against bursts. Newer codes (turbo, LDPC, polar) get within a decibel of the limit Claude Shannon worked out in 1948.`,
};
