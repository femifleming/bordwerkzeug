// going deep: stereo FM, and text by radioteleprinter
import { S, fill, call, tries, equals, near, isList, show } from './deep-kit.js';
import * as m from './modes.js';

const TWO_PI = 2 * Math.PI;
const tail = x => { const y = Array.from(x).slice(x.length >> 1); y.rate = x.rate; return y; };

export const stereo = {
  id: 'stereo', title: 'fm broadcast, in stereo', minutes: 30, bench: 'radio',
  blurb: 'Take a music station apart: the sum for old radios, a hidden tone at 19 kHz, and the difference tucked in above hearing.',
  steps: [
    {
      say: S`<p>A music station swings its frequency by up to 75 kHz each way (the <b>deviation</b>). Stereo came later, and old mono radios had to keep working. So what the station sends is a stack, called the <b>multiplex</b>:</p>
<pre>0 to 15 kHz    left + right: all a mono radio hears
19 kHz         a quiet steady tone, the pilot
23 to 53 kHz   left - right, multiplied by a 38 kHz tone</pre>
<p>Our station plays 700 Hz in the left ear and 1900 Hz in the right.</p>`,
      task: 'Write <code>multiplex(s)</code>: for every sample, the turn since the last one (<code>Math.atan2(im, re)</code>), times <code>s.rate / (2π)</code> to get Hz, divided by 75000. Then find the three layers in the spectrum.',
      ...fill(S`
function multiplex(s) {
  let out = [0]
  for (let k = 1; k < s.i.length; k++) {
    let re = s.i[k] * s.i[k - 1] + s.q[k] * s.q[k - 1]
    let im = s.q[k] * s.i[k - 1] - s.i[k] * s.q[k - 1]
    ⟪let hz = Math.atan2(im, re) * s.rate / (2 * Math.PI)
    out.push(hz / 75000)¦out.push(im)        // your turn⟫
  }
  out.rate = s.rate
  return out
}

let x = multiplex(rf.stereoFm())
spectrum(x)
for (let hz of [700, 1900, 19000, 37300, 38700]) {
  print(hz, 'Hz:', rf.level(x, hz).toFixed(1), 'dB')
}`),
      check: tries('multiplex', () => [['A station with 700 Hz left and 1900 Hz right', {}], ['One with 400 Hz left and silence right', { left: 400, right: 0 }]].map(([what, o]) => [what, [m.stereoFm({ ...o, seconds: 0.05 })], x => {
        if (!isList(x) || x.length < 11990) return 'I expected one number per sample';
        const p = m.level(x, 19000, 240000), l = m.level(x, o.left || 700, 240000);
        if (!near(p, -20, 0.5)) return `the pilot is a tenth of full swing, -20 dB, and yours stands at ${p.toFixed(1)}`;
        return near(l, 20 * Math.log10(0.45), 0.5) || `the left tone should stand at -6.9 dB, and yours at ${l.toFixed(1)}`;
      }])),
      hints: ['Radians per sample, times samples a second, over 2π: that is Hz.', '<code>out.push(hz / 75000)</code>'],
    },
    {
      say: S`<p>Noise in FM grows with frequency, so treble suffers most. Stations boost the treble before sending, and radios turn it down again, noise included. That is <b>pre-emphasis</b> and <b>de-emphasis</b>.</p>
<p>The filter is the simplest there is. Each output moves a fraction <code>a</code> of the way to the input. Its slowness is a time, <code>tau</code>: 75 µs in the Americas and South Korea, 50 µs in most other places. Its corner, where it has lost 3 dB, is at <code>1 / (2π · tau)</code>: 2122 Hz or 3183 Hz.</p>`,
      task: 'Write <code>deemph(x, rate, tau)</code> with <code>a = 1 - Math.exp(-1 / (rate * tau))</code>.',
      ...fill(S`
function deemph(x, rate, tau) {
  let a = 1 - Math.exp(-1 / (rate * tau))
  let y = 0
  return Array.from(x, v => {
    ⟪y += a * (v - y)
    return y¦return v        // your turn⟫
  })
}

let boosted = rf.multiplex(rf.stereoFm({ tau: 75e-6 }))
let flat = deemph(boosted, 240000, 75e-6)
for (let hz of [700, 1900]) {
  let was = rf.level(boosted, hz)
  let is = rf.level(flat, hz, 240000)
  print(hz, 'Hz:', was.toFixed(1), 'then', is.toFixed(1), 'dB')
}`),
      check: tries('deemph', () => [[75e-6, 2122], [50e-6, 3183], [50e-6, 10000]].map(([tau, hz]) => {
        const x = Array.from({ length: 24000 }, (_, k) => Math.sin(TWO_PI * hz * k / 240000)), want = -10 * Math.log10(1 + (TWO_PI * hz * tau) ** 2);
        return [`${hz} Hz with ${Math.round(tau * 1e6)} µs`, [x, 240000, tau], y => {
          if (!isList(y) || y.length !== x.length) return 'I expected as many samples as went in';
          const g = m.level(tail(y), hz, 240000);
          return near(g, want, 0.4) || `it should come out at ${want.toFixed(1)} dB, and yours at ${g.toFixed(1)}`;
        }];
      })),
      hints: ['<code>y</code> remembers the last output. Move it towards <code>v</code>, then give it back.', '<code>y += a * (v - y)</code>'],
    },
    {
      say: S`<p>The difference sits on a 38 kHz tone that the station does <i>not</i> send. It sends the pilot, at exactly half that. Lock a loop to the pilot and double the angle.</p>
<p>This time the signal is a plain wave, with no Q. The error detector is a multiplication: <code>x · cos(phase)</code> averages to zero when <code>phase</code> is in step with the pilot's sine, and leans to one side when it isn't. The music averages out, if the loop is narrow.</p>`,
      task: 'Finish the loop. <code>e</code> is <code>20 * x[k] * Math.cos(phase)</code> (the 20 makes up for the quiet pilot). Then <code>speed</code> and <code>phase</code> as before, plus <code>step</code>, the turn of a perfect 19 kHz.',
      ...fill(S`
function pilot(x, rate) {
  let g = rf.loopGains(50, rate), out = []
  let step = 2 * Math.PI * 19000 / rate, phase = 0, speed = 0
  for (let k = 0; k < x.length; k++) {
    out.push(phase)
    ⟪let e = 20 * x[k] * Math.cos(phase)
    speed += g.beta * e
    phase += step + speed + g.alpha * e¦phase += step        // your turn⟫
  }
  return out
}

let x = rf.multiplex(rf.stereoFm({ pilot: 19002 }))
let p = pilot(x, x.rate), n = p.length
let turns = (p[n - 1] - p[n / 2]) / (2 * Math.PI)
let hz = turns / (n / 2 - 1) * x.rate
print('pilot at', hz.toFixed(1), 'Hz')`),
      check: tries('pilot', () => [19002, 18999, 19000].map(hz => [`A pilot at ${hz} Hz`, [m.multiplex(m.stereoFm({ pilot: hz })), 240000], p => {
        if (!isList(p) || p.length !== 48000) return 'I expected one angle per sample';
        let worst = 0;
        for (let k = 36000; k < 48000; k++) { const d = p[k] - TWO_PI * (hz * k / 240000 + 0.13); worst = Math.max(worst, Math.abs(Math.atan2(Math.sin(d), Math.cos(d)))); }
        return worst < 0.15 || `in the last quarter your angle is up to ${worst.toFixed(2)} radians away from the pilot's`;
      }])),
      hints: ['Three lines: <code>e</code>, <code>speed += g.beta * e</code>, then the phase.', '<code>phase += step + speed + g.alpha * e</code>'],
    },
    {
      say: S`<p>Now the ears. Multiply the multiplex by the 38 kHz sine and low-pass it, and the difference is back. Sum plus difference is left, sum minus difference is right.</p>
<p>This decoder was tested on a perfect station, and there it worked. On this one, whose pilot is 2 Hz high, the left tone wanders over to the right ear and back.</p>`,
      task: 'Repair <code>ears(x)</code>, so that each tone is at least 30 dB weaker in the wrong ear. <code>rf.pilotPhase(x)</code> is your loop from the last step.',
      ...fill(S`
function ears(x) {
  let h = rf.fir(15000, x.rate, 201)
  ⟪let p = rf.pilotPhase(x)¦let turn = 2 * Math.PI * 38000 / x.rate⟫
  let d = x.map((v, k) => 2 * v * Math.sin(⟪2 * p[k]¦turn * k⟫))
  let sum = rf.filter(x, h), diff = rf.filter(d, h)
  return {
    left: sum.map((v, k) => v + diff[k]),
    right: sum.map((v, k) => v - diff[k]),
  }
}

let x = rf.multiplex(rf.stereoFm({ pilot: 19002 }))
let two = ears(x)
for (let ear of ['left', 'right']) {
  let y = two[ear].slice(24000)
  for (let hz of [700, 1900]) {
    let db = rf.level(y, hz, x.rate).toFixed(0)
    print(ear, hz, 'Hz:', db, 'dB')
  }
}`),
      check: tries('ears', () => [[700, 1900, 19002], [1200, 500, 18999.5]].map(([left, right, pilot]) => [`${left} Hz left, ${right} Hz right, pilot at ${pilot} Hz`, [m.multiplex(m.stereoFm({ left, right, pilot }))], two => {
        if (!two || !isList(two.left) || !isList(two.right)) return 'I expected { left, right }';
        for (const [ear, own, other] of [['left', left, right], ['right', right, left]]) {
          const y = tail(two[ear]), a = m.level(y, own, 240000), b = m.level(y, other, 240000);
          if (a < -6) return `the ${ear} ear has nearly lost its own tone (${a.toFixed(0)} dB)`;
          if (a - b < 30) return `in the ${ear} ear the other side's tone is only ${(a - b).toFixed(0)} dB weaker. Where does the 38 kHz angle come from?`;
        }
        return true;
      }])),
      hints: ['<code>turn * k</code> is a 38 kHz of your own making. The station\'s is twice its pilot.', '<code>let p = rf.pilotPhase(x)</code>, and then <code>Math.sin(2 * p[k])</code>.'],
    },
    {
      quiz: {
        q: 'Driving away from the city, the station starts to hiss. The car radio slides over to mono by itself and the hiss almost goes. Why does that help?',
        options: ['mono needs half the data, so the signal is stronger', 'the pilot is lost, so the radio has no choice', 'the difference is sent high up in the multiplex, where FM noise is much stronger, and mono leaves it out', 'the two ears\' noises cancel when you add them'],
        answer: 2,
        why: 'Yes. FM noise voltage grows in step with frequency, so 23 to 53 kHz is far noisier than 0 to 15. On this lesson\'s station, stereo comes out about 20 dB noisier than mono.',
        wrong: { 0: 'The transmitter sends the same thing either way. Only the radio changed its mind.', 1: 'The pilot is one narrow tone and holds on much longer than the music. Radios blend to mono on purpose, well before that.', 3: 'Close, as adding the ears does remove the difference. But think about where in the multiplex that noise comes from.' },
      },
    },
  ],
  outro: `Above the difference there is room for one more passenger: at 57 kHz, three times the pilot, many stations send their name and the song title as slow data. It is called RDS, and it rides on the same loop.`,
};

const LETTER = S`function letter(x, k, per) {
  let mid = b => x[Math.round(k + (b + 0.5) * per)]
  if (mid(0) > 0 || mid(6) <= 0) return -1
  let code = 0
  for (let b = 0; b < 5; b++) {
    if (mid(1 + b) > 0) code += 2 ** b
  }
  return code
}
`;
/** what a list of codes should be, said kindly */
const sameText = want => got => got === want || `expected "${want}", and yours gave ${show(got).slice(0, 80)}`;

export const rtty = {
  id: 'rtty', title: 'two tones and five bits', minutes: 32, bench: 'radio',
  blurb: 'Radioteletype: letters in five bits, sent as two tones, with no clock but the edges in the signal.',
  steps: [
    {
      say: S`<p>Between two shrill notes, 170 Hz apart, a teleprinter types. This is <b>RTTY</b>, still used by weather services and radio amateurs. Its code has only five bits a letter, so 32 patterns, too few for letters and figures together.</p>
<p>So there are two tables. Code 27 (<b>FIGS</b>) means "figures from here on", and 31 (<b>LTRS</b>) means "letters again". Neither prints anything. <code>rf.LTRS</code> and <code>rf.FIGS</code> are strings: the character for code 5 is at place 5. The code is called Baudot, after the engineer whose telegraph began it.</p>`,
      task: 'Write <code>text(codes)</code>. Remember which table is in force, starting with letters. Leave out <code>\'\\0\'</code>, which marks codes that print nothing.',
      ...fill(S`
function text(codes) {
  let table = rf.LTRS, out = ''
  for (let c of codes) {
    ⟪if (c === 27) table = rf.FIGS
    else if (c === 31) table = rf.LTRS
    else if (table[c] !== '\0') out += table[c]¦out += rf.LTRS[c]        // your turn⟫
  }
  return out
}

print(text([31, 20, 1, 18, 18, 24]))
print(text([31, 7, 10, 4, 27, 16, 24, 24]))`),
      check: tries('text', () => ['WIND 25 KNOTS', '73 DE F00D', 'A1B2'].map(t => [`The codes of "${t}"`, [m.baudotEncode(t)], sameText(t)])),
      hints: ['Three cases: 27 changes the table, 31 changes it back, anything else prints <code>table[c]</code>.', 'A code with nothing to print gives <code>\'\\0\'</code>: test for it before adding.'],
    },
    {
      say: S`<p>On the air a 1 is the upper tone, <b>mark</b>, 85 Hz above the middle. A 0 is <b>space</b>, 85 Hz below. <code>rf.hz(s)</code> says how fast the arrow turns at every sample, so it should read +85 or −85.</p>
<p>In noise it reads nonsense. The noise of the whole 12000 Hz drives it, and the tones need only a few hundred. Narrow first, then measure, then smooth: a bit lasts 22 ms, so nothing useful changes faster than some 45 Hz.</p>`,
      task: 'In <code>soft(s)</code>, filter <code>s</code> to 300 Hz with 201 taps, keep every 10th sample, take <code>rf.hz</code>, and filter that to 45 Hz with 101 taps.',
      ...fill(S`
function soft(s) {
  ⟪let x = rf.filter(s, rf.fir(300, s.rate, 201))
  x = rf.decimate(x, 10)
  let f = rf.hz(x)
  return rf.filter(f, rf.fir(45, x.rate, 101))¦return rf.hz(rf.decimate(s, 10))⟫
}

let x = soft(rf.rtty('RYRY', { noise: 0.4 }))
scope(x)
print(x.length, 'samples at', x.rate, 'a second')`),
      check: tries('soft', () => [['RYRY', 0.4, 31], ['THE QUICK FOX', 0.5, 71]].map(([t, noise, seed]) => {
        const s = m.rtty(t, { noise, seed }), want = m.rttySoft(m.rtty(t, { noise: 0 }));
        return [`"${t}" in noise`, [s], x => {
          if (!isList(x) || !near(x.length, want.length, 12)) return `I expected about ${want.length} samples (one in ten), and got ${isList(x) ? x.length : show(x)}`;
          let bad = 0, all = 0;
          for (let k = 40; k < want.length - 40; k++) if (Math.abs(want[k]) > 0.6) { all++; if (x[k] * want[k] <= 0) bad++; }
          return bad / all < 0.02 || `${Math.round(100 * bad / all)} % of the samples in the middle of a bit are on the wrong side of zero`;
        }];
      })),
      hints: ['<code>rf.filter(s, rf.fir(300, s.rate, 201))</code>, then <code>rf.decimate(x, 10)</code>.', 'The last filter runs at the new rate: <code>rf.fir(45, x.rate, 101)</code>.'],
    },
    {
      say: S`<p>Nobody sends a clock. Each letter brings its own timing: the line rests on mark, then falls to space for one bit (the <b>start bit</b>). Five data bits follow, smallest first, and at least one and a half bits of mark (the <b>stop bit</b>). The fall is the moment to start your stopwatch.</p>
<p>Look in the <i>middle</i> of each bit, where the wave has settled. Bit <code>b</code>, counting the start bit as 0, has its middle at <code>k + (b + 0.5) * per</code>, with <code>per</code> samples in a bit.</p>`,
      task: 'Write <code>letter(x, k, per)</code> for a start edge at <code>k</code>. If the start bit isn\'t space or the stop bit isn\'t mark, give back -1. Otherwise give back the code.',
      ...fill(S`
function letter(x, k, per) {
  let mid = b => x[Math.round(k + (b + 0.5) * per)]
  ⟪if (mid(0) > 0 || mid(6) <= 0) return -1
  let code = 0
  for (let b = 0; b < 5; b++) {
    if (mid(1 + b) > 0) code += 2 ** b
  }
  return code¦return 0        // your turn⟫
}

let x = rf.rttySoft(rf.rtty('Y'))
let per = x.rate / rf.RTTY.baud
let k = x.findIndex(v => v < 0)
print('first code:', letter(x, k, per))
print('one bit late:', letter(x, k + Math.round(per), per))`),
      check: r => {
        const per = 26.4;
        const wave = (code, stop = 1) => { const bits = [1, 0, ...[0, 1, 2, 3, 4].map(j => (code >> j) & 1), stop, 1, 1]; return Array.from({ length: 230 }, (_, k) => (bits[Math.floor(k / per)] ? 1 : -1)); };
        const list = [];
        for (const code of [1, 16, 21, 10, 31, 0]) list.push([`The code ${code}`, [wave(code), 27, per], equals(code)]);
        list.push(['A letter whose stop bit is space', [wave(21, 0), 27, per], equals(-1)]);
        list.push(['An edge that was only a click', [new Array(300).fill(1), 27, per], equals(-1)]);
        return tries('letter', list)(r);
      },
      hints: ['<code>mid(0)</code> is the start bit, <code>mid(1)</code> to <code>mid(5)</code> the data, <code>mid(6)</code> the stop bit.', 'Smallest first: the first data bit is worth 1, the next 2, then 4. That is <code>2 ** b</code>.'],
    },
    {
      say: S`<p>This receiver finds the first edge and then marches on, seven and a half bits a letter. With a perfect sender it reads everything. This sender's motor runs 3 % slow. The first words come out, and then rubbish.</p>
<p>Start-stop code was invented for exactly this: an error in speed only has to stay small for <i>one</i> letter.</p>`,
      task: 'Repair <code>codes(x, per)</code>: after each letter, look for the next edge instead of guessing where it is.',
      ...fill(LETTER + S`
function codes(x, per) {
  let out = []
  ⟪let k = 1
  while (k + 7 * per < x.length) {
    let c = -1
    if (x[k - 1] > 0 && x[k] <= 0) c = letter(x, k, per)
    if (c >= 0) out.push(c)
    k += c >= 0 ? Math.round(6.5 * per) : 1
  }¦let k = x.findIndex(v => v <= 0)
  while (k + 7 * per < x.length) {
    out.push(letter(x, k, per))
    k += Math.round(7.5 * per)
  }⟫
  return out
}

let s = rf.rtty('THE QUICK FOX AT 7 KNOTS', { clock: 0.03 })
let x = rf.rttySoft(s)
print(rf.baudotDecode(codes(x, x.rate / rf.RTTY.baud)))`),
      check: tries('codes', () => [['THE QUICK FOX AT 7 KNOTS', 0.03], ['WIND 25 KNOTS FROM THE WEST', -0.03], ['CQ CQ', 0]].map(([t, clock]) => {
        const x = m.rttySoft(m.rtty(t, { clock }));
        return [`A sender whose bits are ${clock ? Math.abs(clock * 100) + ' % too ' + (clock > 0 ? 'long' : 'short') : 'exact'}`, [x, x.rate / m.RTTY.baud], c => (isList(c) ? sameText(t)(m.baudotDecode(c)) : 'I expected a list of codes')];
      })),
      hints: ['An edge is where <code>x[k - 1] &gt; 0</code> and <code>x[k] &lt;= 0</code>. Walk <code>k</code> along one by one until you meet one.', 'After a good letter jump to the middle of its stop bit, <code>6.5 * per</code> further, and walk on from there.'],
    },
    {
      say: S`<p>One more trap. On the other <b>sideband</b> the spectrum is mirrored, mark and space change places, and every bit is upside down. Operators notice because it prints garbage. Your program can notice as well: read it both ways, and keep the way that makes sense.</p>
<p>What makes sense? The line rests on mark, before the first letter, after the last and in every stop bit. A right-way-up signal is above zero most of the time it rests, and gives letters with good stop bits.</p>`,
      task: 'Write <code>read(s)</code>, giving back the text whichever way up the signal is. <code>rf.rttySoft(s)</code> and <code>rf.rttyCodes(x, per)</code> are the parts you wrote (a letter with a bad stop bit is left out).',
      ...fill(S`
function read(s) {
  let x = rf.rttySoft(s), per = x.rate / rf.RTTY.baud
  ⟪if (x.slice(24, 120).filter(v => v > 0).length < 48) {
    x = x.map(v => -v)
  }¦// your turn⟫
  return rf.baudotDecode(rf.rttyCodes(x, per))
}

print(read(rf.rtty('GALE WARNING 8')))
print(read(rf.rtty('GALE WARNING 8', { reverse: true })))`),
      check: tries('read', () => [['GALE WARNING 8', false], ['GALE WARNING 8', true], ['73 AND GOOD NIGHT', true], ['RYRYRYRY', false]].map(([t, reverse]) => [`"${t}" sent ${reverse ? 'upside down' : 'the right way up'}`, [m.rtty(t, { reverse, noise: 0.1, seed: 61 })], sameText(t)])),
      hints: ['Turning it over is <code>x.map(v => -v)</code>.', 'The first 0.3 seconds are rest. At 1200 a second, look at samples 24 to 120: are most of them above zero?'],
    },
    {
      quiz: {
        q: 'A friend\'s signal report is always 599. Tonight your screen says "UR TOO TOO", and everything after it reads well. What happened?',
        options: ['the friend typed it wrong', 'one code was lost to noise: the FIGS before the figures', 'your clock is a little too fast', 'mark and space are swapped'],
        answer: 1,
        why: 'Yes. 5 and T share a code, and so do 9 and O. One lost shift turns a whole run of figures into letters, until the next shift. Many programs go back to letters at every space, which limits the damage, and senders repeat the shift.',
        wrong: { 0: 'Possible, but T for 5 and O for 9, twice over? Look at the two tables: print rf.LTRS.indexOf(\'T\') and rf.FIGS.indexOf(\'5\').', 2: 'A clock that is off would hurt random bits everywhere, not just figures.', 3: 'Then nothing at all would be readable.' },
      },
    },
  ],
  outro: `Start bit, data, stop bit: the serial port of a microcontroller does the same today, and it forgives a clock a few per cent off for the same reason.`,
};
