// going deep: PSK31
import { S, fill, call, tries, about, near, isList, show } from './deep-kit.js';
import * as m from './modes.js';
import * as rf from './rf.js';

const sameText = want => got => got === want || `expected "${want}", and yours gave ${show(got).slice(0, 80)}`;

const COSTAS = S`function costas(s, start) {
  let g = rf.loopGains(8, s.rate), out = rf.blankIQ(0, s.rate)
  let phase = 0, speed = 2 * Math.PI * start / s.rate
  let I = [], Q = []
  for (let k = 0; k < s.i.length; k++) {
    let c = Math.cos(phase), d = Math.sin(phase)
    let i = s.i[k] * c + s.q[k] * d
    let q = s.q[k] * c - s.i[k] * d
    I.push(i)
    Q.push(q)
    ⟪let e = i * q
    speed += g.beta * e
    phase += speed + g.alpha * e¦phase += speed        // your turn⟫
  }
  out.i = I
  out.q = Q
  return out
}
`;

export const psk31 = {
  id: 'psk31', title: 'a half turn for every nought', minutes: 34, bench: 'radio',
  blurb: 'PSK31: a conversation in 31 Hz of bandwidth, carried by turning a tone around.',
  steps: [
    {
      say: S`<p>In 1998 Peter Martinez, a radio amateur, wanted a mode for typing to each other across an ocean with a few watts. <b>PSK31</b> sends 31.25 bits a second, about as fast as people type, and is hardly wider than its own bit rate.</p>
<p>Its alphabet, <b>Varicode</b>, gives common letters short codes: <code>e</code> is 11 and <code>z</code> is 111010101. No code has two noughts in a row inside it, so <code>00</code> can mean "end of letter". If a bit is lost, only a letter or two go with it.</p>`,
      task: 'Write <code>text(bits)</code>. <code>letters</code> goes from code to character. Collect bits in <code>cur</code>, and whenever it ends in 00, look up what came before. Codes begin with a 1, so skip noughts while <code>cur</code> is empty: that is only the station waiting.',
      ...fill(S`
let letters = {}
for (let ch in rf.VARICODE) letters[rf.VARICODE[ch]] = ch

function text(bits) {
  let out = '', cur = ''
  for (let b of bits) {
    ⟪if (b || cur) cur += b
    if (cur.endsWith('00')) {
      out += letters[cur.slice(0, -2)] || ''
      cur = ''
    }¦cur += b        // your turn⟫
  }
  return out
}

let bits = rf.varicodeEncode('hello')
print(bits.join(''))
print(text(bits))
print(text([0, 0, 0, 0, 0, ...bits]))`),
      check: tries('text', () => [['cq de ww', []], ['Pizza, 7 of them!', []], ['steady', [0, 0, 0, 0, 0, 0]], ['steady', [0, 0, 0, 0, 0]]].map(([t, lead]) => [`"${t}"${lead.length ? ` after ${lead.length} noughts of waiting` : ''}`, [[...lead, ...m.varicodeEncode(t)]], sameText(t)])),
      hints: ['<code>cur.endsWith(\'00\')</code> says when, and <code>cur.slice(0, -2)</code> is the letter\'s code.', 'To skip the waiting: <code>if (b || cur) cur += b</code>.'],
    },
    {
      say: S`<p>Each bit is about one tone's <b>phase</b>, the direction of its arrow. For a 0 the arrow turns half round. For a 1 it stays. A receiver never knows which way is "up", since that depends on distance and on when you switched on. Comparing each arrow with the one before makes it not matter. That is <b>differential</b> coding.</p>
<p>The comparison is the <b>dot product</b>, <code>i·i' + q·q'</code>. It is positive when two arrows point the same way.</p>`,
      task: 'Write <code>bits(sym)</code>: for every symbol from the second on, a 1 if it points the same way as the last one, else a 0. In the constellation, see the two clusters, at an angle nobody chose.',
      ...fill(S`
function bits(sym) {
  let out = []
  for (let k = 1; k < sym.i.length; k++) {
    ⟪let dot = sym.i[k] * sym.i[k - 1]
    dot += sym.q[k] * sym.q[k - 1]
    out.push(dot > 0 ? 1 : 0)¦out.push(sym.i[k] > 0 ? 1 : 0)⟫
  }
  return out
}

let s = rf.psk31('hello from a ship', { noise: 0.1 })
let sym = rf.clock(rf.pskFront(s), 16)
constellation(sym)
print(rf.varicodeDecode(bits(sym)))`),
      check: tries('bits', () => [0.13, 0.4, 0.75].map(phase => {
        const sym = m.clock(m.pskFront(m.psk31('hello from a ship', { noise: 0.1, phase })), 16);
        return [`An arrow that starts ${phase} of a turn round`, [sym], b => (!isList(b) ? 'I expected a list of bits' : m.varicodeDecode(b).includes('hello from a ship') || `the bits spell ${show(m.varicodeDecode(b)).slice(0, 60)}`)];
      })),
      hints: ['Two products, added: the i parts and the q parts of sample <code>k</code> and sample <code>k - 1</code>.', '<code>dot &gt; 0 ? 1 : 0</code>'],
    },
    {
      say: S`<p>When is the middle of a symbol? A PSK31 station fades its tone to nothing and back at each half turn, which keeps it narrow. The tone is strongest exactly in the middle.</p>
<p>So look a quarter of a symbol early and a quarter late. Equally strong: you are in the middle. Late one stronger: the peak is still to come, step a little later. This is an <b>early-late</b> clock.</p>`,
      task: 'Finish <code>clock(s, per)</code>. The last line moves on by one symbol, <code>per</code>, plus a correction: <code>2 * (late - early) / (late + early)</code>.',
      ...fill(S`
function clock(s, per) {
  let out = rf.blankIQ(0, s.rate / per), I = [], Q = []
  let size = t => Math.hypot(rf.at(s.i, t), rf.at(s.q, t))
  let t = per / 2
  while (t + per / 4 < s.i.length - 1) {
    I.push(rf.at(s.i, t))
    Q.push(rf.at(s.q, t))
    ⟪let early = size(t - per / 4), late = size(t + per / 4)
    t += per + 2 * (late - early) / (late + early + 1e-9)¦t += per        // your turn⟫
  }
  out.i = I
  out.q = Q
  return out
}

let s = rf.psk31('the band is open tonight', { clock: 0.004 })
let sym = clock(rf.pskFront(s), 16)
constellation(sym)
print(rf.varicodeDecode(rf.dbits(sym, 0.3)))`),
      check: tries('clock', () => [[0.004, 0.11], [-0.004, 0.11], [0, 0.125]].map(([clock, delay]) => {
        const t = 'the band is open tonight, over';
        return [`A sender ${clock ? Math.abs(clock * 100) + ' % too ' + (clock > 0 ? 'slow' : 'fast') : 'who is on time but starts later'}`, [m.pskFront(m.psk31(t, { clock, delay, noise: 0.05 })), 16], sym => {
          if (!rf.isIQ(sym) || !sym.i.length) return 'I expected symbols as { i, q }';
          const got = m.varicodeDecode(m.dbits(sym, 0.3));
          return got.includes(t) || `the text comes out as ${show(got).slice(0, 60)}`;
        }];
      })),
      hints: ['<code>size(t - per / 4)</code> is the early look and <code>size(t + per / 4)</code> the late one.', 'Add a tiny number under the division, <code>1e-9</code>, for the silence before the signal, where both are 0.'],
    },
    {
      say: S`<p>If your radio is a few Hz off, the arrows keep turning and the two clusters smear into a ring. Your PLL would cure it, but here half the symbols point backwards, and it would chase them.</p>
<p>John Costas's loop (1956) has an error that doesn't mind: <code>i · q</code>. With the arrow on the I axis it is 0, whichever way the arrow points. Turned a little ahead, <code>i</code> and <code>q</code> have the same sign, at either end.</p>`,
      task: 'Finish the loop: <code>e</code> is <code>i * q</code>, and <code>speed</code> and <code>phase</code> follow it with <code>g.beta</code> and <code>g.alpha</code>.',
      ...fill(COSTAS + S`
let air = rf.psk31('a few hertz off, sorry', { offset: 2 })
let s = rf.pskFront(air)
let x = costas(s, 0)
constellation(rf.clock(s, 16))
constellation(rf.clock(x, 16))`),
      check: tries('costas', () => [2, -2.5, 0].map(offset => {
        const t = 'a few hertz off, sorry about that';
        return [`A signal ${offset} Hz off`, [m.pskFront(m.psk31(t, { offset, noise: 0.05 })), 0], x => {
          if (!rf.isIQ(x)) return 'I expected the signal back as { i, q }';
          let I = 0, Q = 0;
          for (let k = x.i.length >> 1; k < x.i.length * 0.9; k++) { I += x.i[k] ** 2; Q += x.q[k] ** 2; }
          return Q < I * 0.03 || `the arrows should end up along the I axis, and ${Math.round(100 * Q / (I + Q))} % of the power is still on Q`;
        }];
      })),
      hints: ['The same two lines as your second-order loop, with a new <code>e</code>.', '<code>speed += g.beta * e</code>, then <code>phase += speed + g.alpha * e</code>.'],
    },
    {
      say: S`<p>Too far off, and the loop never catches it, or locks onto the wrong thing. It needs a first guess. Multiply every sample by itself, and its angle doubles. A half turn becomes a whole turn, which is no turn at all: the message vanishes and a bare carrier is left, at twice the offset. <code>rf.carrierOffset</code> does this and finds the line.</p>`,
      task: 'Put the receiver together. <code>read(s)</code> should print stations up to 12 Hz off. In order: <code>rf.pskFront</code>, a guess, <code>rf.costas(x, guess)</code>, <code>rf.clock(x, 16)</code>, <code>rf.dbits(sym, 0.3)</code> and <code>rf.varicodeDecode</code>.',
      ...fill(S`
function read(s) {
  let x = rf.pskFront(s)
  ⟪x = rf.costas(x, rf.carrierOffset(x))
  let sym = rf.clock(x, 16)¦let sym = rf.clock(x, 16)⟫
  constellation(sym)
  return rf.varicodeDecode(rf.dbits(sym, 0.3))
}

for (let offset of [0, 4, 12]) {
  let s = rf.psk31('cq cq from ww', { offset, noise: 0.1 })
  print(offset, 'Hz off:', read(s))
}`),
      check: tries('read', () => [[3, 'name is robin'], [12, 'cq cq from ww'], [-11, 'rain here, 7 degrees']].map(([offset, t]) => [`A station ${offset} Hz off`, [m.psk31(t, { offset, noise: 0.1, seed: 57 })], g => String(g).includes(t) || `expected "${t}", and yours gave ${show(g).slice(0, 60)}`])),
      hints: ['<code>rf.carrierOffset(x)</code> gives the guess in Hz.', 'One line between the front and the clock: <code>x = rf.costas(x, rf.carrierOffset(x))</code>.'],
    },
    {
      quiz: {
        q: 'On the waterfall most PSK31 stations are thin threads. One is wide, with extra threads on both sides, and spoils its neighbours. Its operator says the meter shows full power. What do you suggest?',
        options: ['type more slowly', 'turn the sound level into the transmitter down until the extra threads go', 'use a longer antenna', 'move further up the band'],
        answer: 1,
        why: 'Yes. The signal is narrow only because the tone fades smoothly through nothing at each half turn. Drive the transmitter into its limit and its loud parts are cut flat, so the fades turn steep, and steep means wide.',
        wrong: { 0: 'The bit rate is fixed. An idle PSK31 station still sends noughts at full speed.', 2: 'It would send the same dirt further.', 3: 'The extra threads would move with it, onto other people.' },
      },
    },
  ],
  outro: `Front end, coarse guess, carrier loop, symbol clock, bits, alphabet. Satellite modems and phones have the same row of boxes, with more arrows to choose from.`,
};
