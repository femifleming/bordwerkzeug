// radio: software-defined radio, live data from the internet, and decoding signals, in JavaScript
// (and C where it has to keep up). Built around the owner's own radio work in Neurosonde
// (~/neural-instrument/Source/radio: Kiwi.h, RadioDsp.h, SpectralTuner.h, Solar.h; Source/weather:
// Same.h): the KiwiSDR protocol, the receiver chain, match mode, space weather, SAME alerts.
//
// The numbers live in rf.js (no page, tested by node); the benches in bench.js.
import { radioBench, dialBench, cBench, receive, dialState, declared, wrap } from './bench.js';
import * as rf from './rf.js';
import { friendly } from '../signal/bench.js';
import { goertzel as gz, measure, numbers, near } from '../iron/clang.js';
import { deepLessons } from './lessons-deep.js';
import { failWell, honest, reassemble, netTests } from './lessons-net.js';

const J = String.raw;          // code keeps its backslashes exactly as written

// ---- little helpers the checks share
const nums = r => numbers((r.prints || []).join('\n'));
const said = (r, x) => (r.prints || []).some(l => l.includes(x));
const avg = a => { let s = 0; for (const v of a) s += v; return s / (a.length || 1); };
const stopped = r => (r.ok === false ? (r.error || 'It stopped with a problem: the console says why.') : null);
function call(r, name, ...args) {
  const bad = stopped(r);
  if (bad) return { why: bad };
  const f = r.fns && typeof r.fns[name] === 'function' ? r.fns[name] : null;
  if (!f) return { why: `I can't find a function called <code>${name}</code>: keep that name, at the left edge of a line.` };
  try { return { v: f(...args) }; } catch (e) { return { why: `your ${name}( ) broke: ` + friendly(e) }; }
}
const isList = x => x && typeof x.length === 'number' && typeof x !== 'string';
const peakOf = x => { let p = 0; for (const v of x) p = Math.max(p, Math.abs(v)); return p; };
const loudest = r => (r.drawn && r.drawn.spectrum ? rf.strongest(r.drawn.spectrum) : null);
const heardC = r => (r.stage === 'compile' ? 'It didn\'t compile yet: the console and the red line say why.' : r.error ? r.error : r.samples ? null : 'No sound came back.');
const clone = o => JSON.parse(JSON.stringify(o));

// the editor: JavaScript colours plus this bench's words for Tab to complete
const JS_RULES = [
  [/\/\/.*/, 'c'], [/\/\*[\s\S]*?\*\//, 'c'], [/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`/, 's'],
  [/\b(?:let|const|var|function|return|if|else|for|while|of|in|new|true|false|null|undefined|await|async|break|continue)\b/, 'k'],
  [/\b(?:rf|net|band|station|spectrum|waterfall|constellation|scope|listen|drone|kiwi|sleep|fetch|fft|print)\b/, 'v'],
  [/\b0x[0-9a-fA-F]+\b|\b\d+(?:\.\d+)?(?:e-?\d+)?\b/, 'n'], [/[A-Za-z_$][\w$]*(?=\s*\()/, 'f'], [/[{}()[\];,.]/, 'p'],
];
const RADIO_LANG = {
  rules: JS_RULES,
  words: ['let', 'const', 'function', 'return', 'if', 'else', 'for', 'of', 'while', 'await', 'async', 'true', 'false', 'null', 'undefined',
    'Math', 'Math.sin', 'Math.cos', 'Math.atan2', 'Math.hypot', 'Math.sqrt', 'Math.log10', 'Math.floor', 'Math.round', 'Math.abs', 'Math.max', 'Math.min', 'Math.exp', 'Math.PI',
    'Float32Array', 'Float64Array', 'Uint8Array', 'DataView', 'TextDecoder', 'JSON.parse', 'JSON.stringify', 'Promise', 'length', 'push', 'slice',
    'print', 'band', 'station', 'spectrum', 'waterfall', 'constellation', 'scope', 'listen', 'drone', 'fft', 'kiwi', 'sleep', 'fetch',
    'rf.mix', 'rf.lowpass', 'rf.decimate', 'rf.smooth', 'rf.am', 'rf.usb', 'rf.lsb', 'rf.fm', 'rf.agc', 'rf.squelch', 'rf.blank', 'rf.welch',
    'net.socket', 'net.world', 'net.receivers', 'net.frame', 'net.atlas', 'net.found', 'net.shimmer', 'Set', 'Number.isFinite', 'rf.rows', 'rf.spin', 'rf.goertzel', 'rf.afskBits', 'rf.toBytes', 'rf.parseSame', 'rf.pursuit', 'rf.pursuitData', 'rf.map', 'rf.MORSE', 'rf.SAME',
    'getInt16', 'getUint16', 'getUint32', 'onmessage', 'onopen', 'send', 'close'],
  snippets: { for: 'for (let k = 0; k < $; k++) {\n  \n}', fn: 'function $() {\n  \n}', if: 'if ($) {\n  \n}', ife: 'if ($) {\n  \n} else {\n  \n}',
    iq: 'let s = { i: new Float32Array($), q: new Float32Array(), rate: 48000 }', open: 'await new Promise(ok => ws.onopen = ok)$' },
  comment: '//', pairs: '()[]{}""\'\'``',
};

// ------------------------------------------------------------------ C pieces

const C_AM_START = J`#include "radio.h"

/* called 48000 times a second: give back the sound for sample n */
float sound(long n)
{
    float i, q;
    station_am(n, &i, &q);         /* radio.h fills in i and q for sample n */

    static float avg = 0.5f;       /* static: remembered from one call to the next */
    float len = 0;                 /* your turn: the arrow's length, with sqrtf( ) */
    avg += 0.001f * (len - avg);   /* a slow average: that's the carrier */
    return (len - avg) * 1.5f;     /* what's left is the tune */
}
`;
const C_AM_DONE = C_AM_START.replace('float len = 0;                 /* your turn: the arrow\'s length, with sqrtf( ) */', 'float len = sqrtf(i * i + q * q);');

const C_ALARM_START = J`#include "radio.h"

/* how strong hz is in alarm_signal( ), from sample "from", for "count" samples (0..about 0.4) */
float goertzel(long from, long count, float hz)
{
    float c = 2 * cosf(2 * PI * hz / SR);
    float s1 = 0, s2 = 0;
    for (long n = from; n < from + count; n++) {
        float s0 = 0;              /* your turn: alarm_signal(n) + c * s1 - s2 */
        s2 = s1;
        s1 = s0;
    }
    float power = s1 * s1 + s2 * s2 - c * s1 * s2;
    return 2 * sqrtf(power) / count;
}

int main(void)
{
    long block = SR / 20;                      /* 50 ms */
    int was = 0;
    for (long b = 0; b < 60; b++) {            /* three seconds of weather radio */
        float a = goertzel(b * block, block, 1050);
        int on = a > 0.1f;
        if (on && !was) printf("tone on at %.2f s\n", (float)(b * block) / SR);
        /* your turn: when it was on and now isn't, print "tone off at ..." */
        was = on;
    }
    return 0;
}
`;
const C_ALARM_DONE = C_ALARM_START
  .replace('float s0 = 0;              /* your turn: alarm_signal(n) + c * s1 - s2 */', 'float s0 = alarm_signal(n) + c * s1 - s2;')
  .replace('/* your turn: when it was on and now isn\'t, print "tone off at ..." */', 'if (!on && was) printf("tone off at %.2f s\\n", (float)(b * block) / SR);');

const C_FM_START = J`#include "radio.h"

float sound(long n)
{
    float i, q;
    station_fm(n, &i, &q);

    static float pi_ = 1, pq = 0;      /* the sample before (p for previous) */
    /* your turn: z times the previous one turned back (its conjugate):
       re = i * pi_ + q * pq,  im = q * pi_ - i * pq,  and the turn is atan2f(im, re) */
    float turn = 0;
    pi_ = i;
    pq = q;
    return turn * 2.0f;
}
`;
const C_FM_DONE = C_FM_START.replace('float turn = 0;', 'float re = i * pi_ + q * pq, im = q * pi_ - i * pq;\n    float turn = atan2f(im, re);');

// ------------------------------------------------------------------ JS pieces used in more than one place

const IQ_TONE = J`let rate = 48000
let n = 4800                          // a tenth of a second
let s = { i: new Float32Array(n), q: new Float32Array(n), rate: rate }

for (let k = 0; k < n; k++) {
  let turns = 1500 * k / rate         // how far round the circle (1 = once round)
  s.i[k] = Math.cos(2 * Math.PI * turns)
  s.q[k] = Math.sin(2 * Math.PI * turns)
}

constellation(s)
spectrum(s)
`;
const MIX_START = J`function mix(s, hz) {
  let out = { i: new Float32Array(s.i.length), q: new Float32Array(s.i.length), rate: s.rate }
  let phase = 0                                  // the NCO's phase, in turns
  for (let k = 0; k < s.i.length; k++) {
    let c = Math.cos(2 * Math.PI * phase)
    let d = -Math.sin(2 * Math.PI * phase)       // minus: this arrow turns backwards
    // your turn: (s.i[k] + s.q[k]·j) times (c + d·j)
    //   out.i[k] = ...      out.q[k] = ...
    phase += hz / s.rate
    phase -= Math.floor(phase)                   // keep it between 0 and 1
  }
  return out
}

let b = band(1)
let tuned = mix(b, 10000)                        // what was at +10 kHz is now at 0
spectrum(tuned)
`;
const MIX_DONE = MIX_START.replace('    // your turn: (s.i[k] + s.q[k]·j) times (c + d·j)\n    //   out.i[k] = ...      out.q[k] = ...\n',
  '    out.i[k] = s.i[k] * c - s.q[k] * d\n    out.q[k] = s.i[k] * d + s.q[k] * c\n');

const KIWI_HELLO = J`let ws = kiwi('/1234/SND')         // like new WebSocket('ws://receiver:8073/1234/SND')

ws.onmessage = e => {
  let bytes = new Uint8Array(e.data)        // the message as bytes, 0..255 each
  let tag = String.fromCharCode(bytes[0], bytes[1], bytes[2])
  if (tag === 'MSG') print(new TextDecoder().decode(bytes))
}

await new Promise(ok => ws.onopen = ok)     // wait until the line is open
ws.send('SET auth t=kiwi p=')               // hello: t=kiwi, and no password
await sleep(100)                            // let the answers arrive
`;
const KIWI_LISTEN = J`let ws = kiwi('/1234/SND')
let is = [], qs = []                          // every sample that arrives

ws.onmessage = e => {
  let bytes = new Uint8Array(e.data)
  if (String.fromCharCode(bytes[0], bytes[1], bytes[2]) !== 'SND') return
  let v = new DataView(e.data)
  for (let at = 20; at + 4 <= bytes.length; at += 4) {
    is.push(v.getInt16(at) / 16384)
    qs.push(v.getInt16(at + 2) / 16384)
  }
}

await new Promise(ok => ws.onopen = ok)
ws.send('SET auth t=kiwi p=')
ws.send('SET AR OK in=12000 out=48000')
ws.send('SET mod=iq low_cut=-5900 high_cut=5900 freq=7094.000')
await sleep(800)
ws.close()

let s = { i: Float32Array.from(is), q: Float32Array.from(qs), rate: 12000 }
print(s.i.length, 'samples')
spectrum(s)
// your turn: ask for 7110 kHz instead (the AM broadcast), then listen(rf.am(s))
`;
const KIWI_LISTEN_DONE = KIWI_LISTEN.replace('freq=7094.000', 'freq=7110.000').replace('// your turn: ask for 7110 kHz instead (the AM broadcast), then listen(rf.am(s))', 'listen(rf.am(s))');

const MAP_DONE = J`function map(x, a, b, lo, hi) {
  let t = (x - a) / (b - a)          // 0 at a, 1 at b
  t = Math.max(0, Math.min(1, t))    // held inside 0..1
  return lo + t * (hi - lo)
}
`;
const OPEN_METEO = 'https://api.open-meteo.com/v1/forecast?latitude=52.37&longitude=4.90&current=temperature_2m,relative_humidity_2m,wind_speed_10m';
const TOSOUND_START = MAP_DONE + J`
function toSound(w) {
  let now = w.current
  return {
    hz: map(now.temperature_2m, -10, 35, 110, 880),   // cold = low, warm = high
    wobble: 0,      // your turn: wind 0..60 km/h onto 0.2..12 wobbles a second
    hiss: 0,        // your turn: humidity 0..100 % onto 0..0.6
  }
}

let r = await fetch('${OPEN_METEO}')
let w = await r.json()
let p = toSound(w)
print(p)
drone(p)
`;
const TOSOUND_DONE = TOSOUND_START
  .replace('wobble: 0,      // your turn: wind 0..60 km/h onto 0.2..12 wobbles a second', 'wobble: map(now.wind_speed_10m, 0, 60, 0.2, 12),')
  .replace('hiss: 0,        // your turn: humidity 0..100 % onto 0..0.6', 'hiss: map(now.relative_humidity_2m, 0, 100, 0, 0.6),');

const GOERTZEL_DONE = J`function goertzel(x, hz, rate) {
  let c = 2 * Math.cos(2 * Math.PI * hz / rate)
  let s1 = 0, s2 = 0
  for (let n = 0; n < x.length; n++) {
    let s0 = x[n] + c * s1 - s2
    s2 = s1
    s1 = s0
  }
  let power = s1 * s1 + s2 * s2 - c * s1 * s2
  return 2 * Math.sqrt(Math.max(0, power)) / x.length
}
`;

export default {
  id: 'radio', name: 'radio', tagline: 'software radio, live data, decoding signals', glyph: '((·))', color: '#b8e0a0', ink: '#121a0e', order: 14, hp: 10,
  lang: 'radio',
  languages: { radio: RADIO_LANG },
  css: 'tracks/radio/style.css',
  about: `<p>A radio used to be a box of coils and valves. Now it's mostly a few lines of code: a fast
    converter samples the air, and everything after that (tuning, filtering, hearing AM, SSB and FM,
    the waterfall) is arithmetic on two lists of numbers called <b>I</b> and <b>Q</b>.</p>
    <p>This is the module behind Neurosonde's radio page: you'll build the receiver chain that
    <code>RadioDsp.h</code> runs, talk to a (pretend) KiwiSDR the way <code>Kiwi.h</code> does, pull live
    weather and space weather as JSON and turn it into sound, decode the SAME bursts and the 1050 Hz alarm
    that NOAA Weather Radio sends, and finish with the matching pursuit at the heart of the shortwave engine. Two lessons
    carry what Neurosonde 1.3 learned: a connection that fails well (and never takes the DAW down with it), and
    match mode made honest.
    JavaScript all the way, and C where it has to keep up with the sound.</p>`,
  benches: { radio: radioBench, dial: dialBench, c: cBench },

  lessons: [
    // ------------------------------------------------------------------ 1
    {
      id: 'air', title: 'waves in the air', minutes: 12, bench: 'radio',
      blurb: 'frequency and wavelength, the bands, the ionosphere, the sun; then turn a dial',
      steps: [
        {
          say: `<p>Radio is light you can't see. It's the same ripple of electricity and magnetism as sunlight,
            only much slower and much longer. A shortwave station at 7.1 MHz (<b>megahertz</b>: a million times
            a second) ripples 7.1 million times a second.</p>
            <p>The distance from one ripple to the next is the <b>wavelength</b>. Everything travels at the speed
            of light, so the wavelength is that speed divided by how often it ripples:</p>
            <pre>wavelength = speed of light / frequency</pre>
            <p>In the code, <code>7.1e6</code> means 7.1 times a million (the <code>e6</code> is "six zeros").</p>`,
          task: `Run it. Then add a line that prints the wavelength of 14.2 MHz too.`,
          code: `// the speed of light, in metres a second\nlet c = 299792458\nlet f = 7.1e6          // 7.1 MHz\n\nprint(c / f, 'metres')\n`,
          check: r => {
            const n = nums(r);
            if (!n.some(v => near(v, 42.22, 0.05))) return 'Run it first: it should print about 42.2 metres.';
            return n.some(v => near(v, 21.11, 0.05)) ? true : 'Now 14.2 MHz: <code>print(c / 14.2e6, \'metres\')</code>.';
          },
          hints: ['Copy the print line and divide by <code>14.2e6</code> instead of <code>f</code>.'],
          solution: `// the speed of light, in metres a second\nlet c = 299792458\nlet f = 7.1e6          // 7.1 MHz\n\nprint(c / f, 'metres')\nprint(c / 14.2e6, 'metres')\n`,
        },
        {
          say: `<p>42 metres: that's why radio amateurs (<b>hams</b>) call 7.0 to 7.2 MHz <i>the 40 metre band</i>.
            14 MHz is the 20 metre band. The whole radio spectrum is cut into bands by powers of ten:</p>
            <ul><li><b>LF</b>, low frequency: below 0.3 MHz (time signals, navigation beacons)</li>
            <li><b>MF</b>, medium: 0.3 to 3 MHz (medium-wave AM broadcasting)</li>
            <li><b>HF</b>, high: 3 to 30 MHz: <b>shortwave</b>, the band that goes round the world</li>
            <li><b>VHF</b>, very high: 30 to 300 MHz (FM radio, aircraft)</li>
            <li><b>UHF</b>, ultra high: 300 MHz and up (walkie-talkies, phones)</li></ul>
            <p>A KiwiSDR (the receivers Neurosonde listens to) hears 0 to 30 MHz: LF, MF and HF.</p>
            <p><code>if (test) return x</code> means: if the test is true, give back x and stop here.</p>`,
          task: `Finish <code>bandOf(mhz)</code> so it gives back 'LF', 'MF', 'HF', 'VHF' or 'UHF'. A frequency right on an edge (3 MHz) belongs to the band above.`,
          code: `function bandOf(mhz) {\n  if (mhz < 0.3) return 'LF'\n  // your turn: MF, HF, VHF, UHF\n}\n\nprint(bandOf(0.198))\nprint(bandOf(7.1))\nprint(bandOf(98.1))\n`,
          check: r => {
            const cases = [[0.198, 'LF'], [0.909, 'MF'], [3, 'HF'], [7.1, 'HF'], [29.9, 'HF'], [30, 'VHF'], [98.1, 'VHF'], [446, 'UHF']];
            for (const [f, want] of cases) {
              const a = call(r, 'bandOf', f);
              if (a.why) return a.why;
              if (a.v !== want) return `bandOf(${f}) gave ${JSON.stringify(a.v)}; it should be '${want}'.`;
            }
            return true;
          },
          hints: ['One <code>if</code> per edge, smallest first: <code>if (mhz &lt; 3) return \'MF\'</code>, then 30, then 300.', 'After the last <code>if</code>, everything left is UHF: <code>return \'UHF\'</code>.'],
          solution: `function bandOf(mhz) {\n  if (mhz < 0.3) return 'LF'\n  if (mhz < 3) return 'MF'\n  if (mhz < 30) return 'HF'\n  if (mhz < 300) return 'VHF'\n  return 'UHF'\n}\n\nprint(bandOf(0.198))\nprint(bandOf(7.1))\nprint(bandOf(98.1))\n`,
        },
        {
          say: `<p>Why does shortwave go round the world? Because of the <b>ionosphere</b>: layers of thin air
            60 to 400 km up, made electric by sunlight (the sun's ultraviolet knocks electrons off atoms:
            that's what <b>ionised</b> means). HF waves bend back down off the high <b>F layer</b>, land
            thousands of kilometres away, bounce off the sea and go up again. Each bounce is a <b>hop</b>.</p>
            <p>The low <b>D layer</b> only exists in daylight, and it soaks up the low bands. So 80 m and
            40 m come alive at night, and the high bands (20, 15, 10 m) need a busy sun to bend them back.</p>
            <p>Two numbers tell you how the sun is doing, and Neurosonde's <i>space weather</i> panel shows both
            (from N0NBH's feed at hamqsl.com and NOAA):</p>
            <ul><li><b>solar flux</b> (SFI): radio noise from the sun at 10.7 cm. About 65 is a sleepy sun,
            150 a lively one, 250 a roaring one. Higher flux, higher bands open.</li>
            <li><b>K index</b>, 0 to 9: how shaken the Earth's magnetic field has been over the last three hours.
            High K means a geomagnetic storm: noise, fading, aurora, bands closing.</li></ul>`,
          quiz: { q: 'It\'s midnight, the solar flux is 70 and K is 1. Which is most likely to carry a voice from another continent?',
            options: ['10 m (28 MHz)', '40 m (7 MHz)', 'VHF FM (98 MHz)'], answer: 1,
            why: 'Yes. At night the D layer is gone, so 40 m isn\'t swallowed, and the F layer still bends 7 MHz back down. A quiet sun can\'t hold 10 m open, and VHF goes straight up through the ionosphere and away.',
            wrong: { 0: '10 m needs a lively sun (high flux) and daylight. At night with flux 70 it\'s usually silent.', 2: 'VHF is too fast for the ionosphere to bend: it goes straight through, so it only reaches the horizon.' } },
        },
        {
          say: `<p>NOAA describes the K index in words, and Neurosonde's panel (and hamqsl.com's
            <i>geomagnetic field</i> line) does the same: 0 and 1 are <b>quiet</b>, 2 and 3 <b>unsettled</b>,
            4 <b>active</b>, and 5 or more is a <b>storm</b>.</p>
            <p><code>else</code> isn't needed after a <code>return</code>: once a function has given back a value, it's done.</p>`,
          task: `Write <code>field(k)</code>: 'quiet', 'unsettled', 'active' or 'storm'. K can have decimals (NOAA's Kp does: 3.67).`,
          code: `function field(k) {\n  // your turn\n}\n\nprint(field(1), field(3.67), field(4.33), field(7))\n`,
          check: r => {
            const cases = [[0, 'quiet'], [1.67, 'quiet'], [2, 'unsettled'], [3.67, 'unsettled'], [4, 'active'], [4.67, 'active'], [5, 'storm'], [9, 'storm']];
            for (const [k, want] of cases) {
              const a = call(r, 'field', k);
              if (a.why) return a.why;
              if (a.v !== want) return `field(${k}) gave ${JSON.stringify(a.v)}; it should be '${want}'.`;
            }
            return true;
          },
          hints: ['<code>if (k &lt; 2) return \'quiet\'</code>, then 4, then 5.'],
          solution: `function field(k) {\n  if (k < 2) return 'quiet'\n  if (k < 4) return 'unsettled'\n  if (k < 5) return 'active'\n  return 'storm'\n}\n\nprint(field(1), field(3.67), field(4.33), field(7))\n`,
        },
        {
          bench: 'dial',
          say: `<p>Now listen. On the right is a pretend receiver over 48 kHz of the 40 metre band. The picture is a
            <b>waterfall</b>: frequency goes across, time comes down from the top, and brightness is strength.
            There are four stations in it. Each sends its sound a different way (its <b>mode</b>):</p>
            <ul><li><b>AM</b>: a steady carrier whose strength follows the sound (broadcasters)</li>
            <li><b>USB</b>, <b>LSB</b>: single sideband, half of AM with no carrier (hams' voices)</li>
            <li><b>FM</b>: the frequency wobbles with the sound</li>
            <li><b>CW</b>: a carrier switched on and off: morse code</li></ul>
            <p>You'll build each of these by hand in the next lessons.</p>`,
          task: `Find the AM broadcast: put the dial on it, choose AM and press listen. (Look for a bright steady line with a fuzz each side.)`,
          check: s => (s.right && s.stationMode === 'am' ? true : s.station ? (s.mode !== s.stationMode && s.stationMode === 'am' ? 'That\'s the broadcast, but you\'re in ' + s.mode.toUpperCase() + ': choose AM.' : 'That\'s a station, but not the AM broadcast: try the others (AM has a bright line down its middle, its carrier).') : 'Only hiss there: move the dial onto one of the bright stripes.'),
          hints: ['The AM station is above 7100 kHz.', 'It\'s at 7110 kHz.'],
          solution: '7110 am',
        },
      ],
      outro: `Frequency, wavelength, bands, bounces off the sky, and the sun's moods: that's the weather a radio lives in.`,
    },

    // ------------------------------------------------------------------ 2
    {
      id: 'iq', title: 'two numbers: IQ', minutes: 14, bench: 'radio',
      blurb: 'why a radio samples twice, complex numbers as arrows, the constellation',
      steps: [
        {
          say: `<p>A microphone gives one number per sample. A radio gives two, called <b>I</b> and <b>Q</b>. Why?</p>
            <p>Picture a dot going round a circle. Seen from the side, it just goes up and down: a sine wave.
            But from the side you can't tell if it's going round clockwise or anticlockwise. Look from above as
            well and you can. <b>I</b> (in-phase) is the view from one side; <b>Q</b> (quadrature, meaning a
            quarter turn later) is the view from the other.</p>
            <p>Together the pair is a <b>complex number</b>: a point on a flat plane, I across and Q up. Think of
            it as an arrow from the middle to that point. A tone is the arrow going round: anticlockwise for a
            <b>positive</b> frequency, clockwise for a <b>negative</b> one. That's why a radio's spectrum has a
            left half: frequencies below where you tuned.</p>
            <p><code>new Float32Array(n)</code> is a list of n numbers, all 0 to start, made for sound.
            <code>{ i: ..., q: ..., rate: ... }</code> is an object with three named parts: our IQ signal.</p>`,
          task: `Run it: the <b>constellation</b> (every sample as a dot) is a circle, and the spectrum has one peak at +1.5 kHz. Then make it go round 3000 times a second.`,
          code: IQ_TONE,
          check: r => {
            const f = loudest(r);
            if (f === null) return stopped(r) || 'Keep the spectrum(s) line so I can see it.';
            return near(f, 3000, 100) ? true : `The peak is at ${Math.round(f)} Hz; I want +3000.`;
          },
          hints: ['Change the 1500 in <code>let turns = 1500 * k / rate</code>.'],
          solution: IQ_TONE.replace('1500 * k', '3000 * k'),
        },
        {
          say: `<p>Now the other way round. A negative frequency is the same arrow turning clockwise. On the
            spectrum it lands to the left of the middle, and to a radio it's just as real: it's a station
            3 kHz <i>below</i> where you're tuned.</p>
            <p>Handy fact: <code>Math.sin(-x)</code> is <code>-Math.sin(x)</code>, and <code>Math.cos(-x)</code>
            is <code>Math.cos(x)</code>. So turning backwards only flips Q.</p>`,
          task: `Make it turn at -3000 Hz (either way: a negative frequency, or flip the sign of Q).`,
          code: IQ_TONE.replace('1500 * k', '3000 * k'),
          check: r => {
            const f = loudest(r);
            if (f === null) return stopped(r) || 'Keep the spectrum(s) line.';
            return near(f, -3000, 100) ? true : `The peak is at ${Math.round(f)} Hz; I want -3000.`;
          },
          hints: ['<code>let turns = -3000 * k / rate</code>'],
          solution: IQ_TONE.replace('1500 * k', '-3000 * k'),
        },
        {
          say: `<p>Every arrow has a <b>length</b> and an <b>angle</b>:</p>
            <ul><li>length: <code>Math.hypot(i, q)</code>, which is Pythagoras: √(i² + q²)</li>
            <li>angle: <code>Math.atan2(q, i)</code>, in <b>radians</b> (−π to π; a whole turn is 2π, about 6.28)</li></ul>
            <p>The length is how strong the signal is right now, whatever its angle. That's already most of an AM
            radio: an AM station's strength follows its sound, so the lengths <i>are</i> the sound.</p>
            <p><code>station('am')</code> gives you the AM broadcast from the dial, already tuned to 0 Hz, at
            12000 samples a second.</p>`,
          task: `Finish <code>lengths(s)</code>: a list with each sample's arrow length. Then look at the scope: the tune's shape is in there.`,
          code: `function lengths(s) {\n  let out = new Float32Array(s.i.length)\n  for (let k = 0; k < s.i.length; k++) {\n    // your turn: out[k] = the length of arrow k\n  }\n  return out\n}\n\nlet am = station('am')\nconstellation(am)\nscope(lengths(am))\n`,
          check: r => {
            const t = rf.testAM(12000, 0.05).sig;
            const a = call(r, 'lengths', t);
            if (a.why) return a.why;
            if (!isList(a.v) || a.v.length !== t.i.length) return 'Give back a list as long as the signal.';
            for (let k = 0; k < t.i.length; k += 37) if (Math.abs(a.v[k] - Math.hypot(t.i[k], t.q[k])) > 1e-4) return `Sample ${k}: length ${(+a.v[k]).toFixed(4)}, but √(i² + q²) is ${Math.hypot(t.i[k], t.q[k]).toFixed(4)}.`;
            return true;
          },
          hints: ['<code>out[k] = Math.hypot(s.i[k], s.q[k])</code>'],
          solution: `function lengths(s) {\n  let out = new Float32Array(s.i.length)\n  for (let k = 0; k < s.i.length; k++) {\n    out[k] = Math.hypot(s.i[k], s.q[k])\n  }\n  return out\n}\n\nlet am = station('am')\nconstellation(am)\nscope(lengths(am))\n`,
        },
        {
          say: `<p>Complex numbers multiply in a way that's lovely to draw: <b>the lengths multiply and the angles
            add</b>. In numbers, with <b>j</b> meaning "a quarter turn" (engineers say j because i is taken by I):</p>
            <pre>(a + b·j) × (c + d·j) = (a·c − b·d) + (a·d + b·c)·j</pre>
            <p>The minus comes from j × j = −1: two quarter turns face backwards. We'll write a complex number as
            <code>{ re: a, im: b }</code> (the <b>real</b> part is the I-like one, the <b>imaginary</b> part the Q-like one).</p>`,
          task: `Finish <code>cmul(a, b)</code>.`,
          code: `function cmul(a, b) {\n  return { re: 0, im: 0 }     // your turn\n}\n\nprint(cmul({ re: 0, im: 1 }, { re: 0, im: 1 }))   // a quarter turn, twice: re should be -1\nprint(cmul({ re: 1, im: 2 }, { re: 3, im: -1 }))\n`,
          check: r => {
            const cases = [[[0, 1], [0, 1], [-1, 0]], [[1, 2], [3, -1], [5, 5]], [[2, 0], [0.5, 0.5], [1, 1]], [[0.6, -0.8], [0.6, 0.8], [1, 0]]];
            for (const [a, b, w] of cases) {
              const x = call(r, 'cmul', { re: a[0], im: a[1] }, { re: b[0], im: b[1] });
              if (x.why) return x.why;
              if (!x.v || Math.abs(x.v.re - w[0]) > 1e-9 || Math.abs(x.v.im - w[1]) > 1e-9) return `(${a[0]} + ${a[1]}j) × (${b[0]} + ${b[1]}j) should be { re: ${w[0]}, im: ${w[1]} }; yours gave ${JSON.stringify(x.v)}.`;
            }
            return true;
          },
          hints: ['<code>re: a.re * b.re - a.im * b.im</code>', '<code>im: a.re * b.im + a.im * b.re</code>'],
          solution: `function cmul(a, b) {\n  return { re: a.re * b.re - a.im * b.im, im: a.re * b.im + a.im * b.re }\n}\n\nprint(cmul({ re: 0, im: 1 }, { re: 0, im: 1 }))   // a quarter turn, twice: re should be -1\nprint(cmul({ re: 1, im: 2 }, { re: 3, im: -1 }))\n`,
        },
        {
          quiz: { q: 'You multiply every sample of a signal by an arrow of length 1 that turns <i>backwards</i> 1000 times a second. What happens to a station at +1000 Hz?',
            options: ['it moves to 0 Hz: it stops turning', 'it gets twice as loud', 'it moves up to +2000 Hz'], answer: 0,
            why: 'Yes: angles add, so +1000 turns a second plus −1000 turns a second is no turning at all. Everything else slides down by 1000 Hz too. That is tuning, and it\'s the next lesson.',
            wrong: { 1: 'The arrow has length 1, and lengths multiply: nothing gets louder.', 2: 'That\'s what an arrow turning <i>forwards</i> would do.' } },
        },
      ],
      outro: `Two numbers per sample, a point on a plane, an arrow that turns. Every software radio, from a KiwiSDR to Neurosonde, works in IQ.`,
    },

    // ------------------------------------------------------------------ 3
    {
      id: 'tune', title: 'turning the dial', minutes: 18, bench: 'radio',
      blurb: 'an NCO to tune, a moving average to filter, decimation, and aliasing',
      steps: [
        {
          say: `<p><code>band(seconds)</code> gives you the band from the dial as IQ: 48000 samples a second, which
            covers 48 kHz of radio, from 24 kHz below its <code>center</code> (7100 kHz) to 24 kHz above.</p>
            <p>A receiver wants one station out of that crowd. Three steps, and every software radio does them:
            <b>move</b> the station to 0 Hz, <b>filter</b> away everything else, and <b>slow down</b> (fewer samples).</p>`,
          task: `Run it and count the stations in the spectrum. Print <code>b.rate</code> and <code>b.center</code> too.`,
          code: `let b = band(1)          // one second of the band\nspectrum(b)\nwaterfall(b)\nconstellation(b)\n`,
          check: r => (stopped(r) || (!r.drawn.spectrum ? 'Keep spectrum(b).' : nums(r).includes(48000) && nums(r).includes(7100) ? true : 'Add <code>print(b.rate, b.center)</code>.')),
          solution: `let b = band(1)          // one second of the band\nspectrum(b)\nwaterfall(b)\nconstellation(b)\nprint(b.rate, b.center)\n`,
        },
        {
          say: `<p>To move a station, multiply by an arrow turning the other way (last lesson's quiz). The thing
            that makes that arrow is an <b>NCO</b>, a numerically controlled oscillator: a <b>phase</b> (how far
            round, in turns) that grows by <code>hz / rate</code> every sample, and a cosine and sine of it.</p>
            <p>Two details from real receivers. Keep the phase between 0 and 1 (<code>phase -= Math.floor(phase)</code>):
            a number that grows for hours loses its precision. And never reset it: Neurosonde's receiver retunes
            inside the slice it has "phase-continuously, so it cannot click".</p>`,
          task: `Finish <code>mix(s, hz)</code>: each sample times the NCO's arrow, using last lesson's complex multiply.`,
          code: MIX_START,
          check: r => {
            for (const [f, amp] of [[5000, 0.5], [-2000, 0.3]]) {
              const a = call(r, 'mix', rf.spin(f, 0.05, 48000, amp), f);
              if (a.why) return a.why;
              const o = a.v;
              if (!rf.isIQ(o)) return 'mix should give back a signal: <code>out</code>, with i, q and rate.';
              if (o.rate !== 48000) return 'Keep the rate: <code>rate: s.rate</code>.';
              const mi = avg(o.i), mq = avg(o.q);
              if (Math.abs(mi - amp) > 0.02 || Math.abs(mq) > 0.02) return `A tone at ${f} Hz, mixed by ${f}, should stop turning: I stays at ${amp}, Q at 0. I got I ≈ ${mi.toFixed(2)}, Q ≈ ${mq.toFixed(2)}.`;
            }
            return true;
          },
          hints: ['<code>out.i[k] = s.i[k] * c - s.q[k] * d</code>', '<code>out.q[k] = s.i[k] * d + s.q[k] * c</code>'],
          solution: MIX_DONE,
        },
        {
          say: `<p>After the mix, the station you want sits at 0 Hz: it changes slowly. The neighbours are now far from 0:
            they whizz round. A <b>lowpass filter</b> keeps the slow and drops the fast.</p>
            <p>The simplest one is a <b>moving average</b>: each output is the average of the last k inputs. Fast wiggles
            average out to nothing. Keep a running sum: add the new sample, take away the one from k samples ago.</p>
            <p>From here on <code>rf.mix</code> is a ready-made copy of your <code>mix</code>. The <code>rf</code>
            box fills up as you go: everything you build has a twin in there.</p>`,
          task: `Finish <code>smooth(s, k)</code> for both I and Q.`,
          code: `function smooth(s, k) {\n  let out = { i: new Float32Array(s.i.length), q: new Float32Array(s.i.length), rate: s.rate }\n  let si = 0, sq = 0                  // running sums\n  for (let n = 0; n < s.i.length; n++) {\n    si += s.i[n]\n    sq += s.q[n]\n    // your turn: if n >= k, take away s.i[n - k] and s.q[n - k]\n    // then out.i[n] = si / k, and the same for q\n  }\n  return out\n}\n\nlet tuned = rf.mix(band(1), 10000)\nspectrum(smooth(tuned, 16))\n`,
          check: r => {
            const t = rf.addIQ(rf.spin(0, 0.02, 48000, 0.5), rf.spin(6000, 0.02, 48000, 0.5));
            const a = call(r, 'smooth', t, 8);
            if (a.why) return a.why;
            if (!rf.isIQ(a.v)) return 'Give back the signal <code>out</code>.';
            for (let n = 16; n < 900; n += 7) {
              if (Math.abs(a.v.i[n] - 0.5) > 0.01) return `With k = 8, a steady 0.5 plus a 6 kHz whizz should come out as a steady 0.5 (8 samples is exactly one turn of 6 kHz, so it averages away). Sample ${n} is ${(+a.v.i[n]).toFixed(3)}.`;
              if (Math.abs(a.v.q[n]) > 0.01) return 'I looks right; Q needs the same treatment.';
            }
            return true;
          },
          hints: ['<code>if (n &gt;= k) { si -= s.i[n - k]; sq -= s.q[n - k] }</code>', '<code>out.i[n] = si / k</code> and <code>out.q[n] = sq / k</code>'],
          solution: `function smooth(s, k) {\n  let out = { i: new Float32Array(s.i.length), q: new Float32Array(s.i.length), rate: s.rate }\n  let si = 0, sq = 0                  // running sums\n  for (let n = 0; n < s.i.length; n++) {\n    si += s.i[n]\n    sq += s.q[n]\n    if (n >= k) {\n      si -= s.i[n - k]\n      sq -= s.q[n - k]\n    }\n    out.i[n] = si / k\n    out.q[n] = sq / k\n  }\n  return out\n}\n\nlet tuned = rf.mix(band(1), 10000)\nspectrum(smooth(tuned, 16))\n`,
        },
        {
          say: `<p>Once only slow wiggles are left, 48000 numbers a second is far more than you need. Keep every 4th and you
            have 12000 a second, which is just what a KiwiSDR sends (Neurosonde then resamples it to your audio rate).
            Throwing samples away is <b>decimation</b>.</p>
            <p>But only <i>after</i> the filter. A sampled signal can't tell frequencies apart that differ by the
            sample rate: at 12000 a second, 15 kHz and 3 kHz look identical. Anything you didn't filter away
            <b>folds back</b> into what you keep. That's <b>aliasing</b>, and it's the reason every receiver filters first.</p>`,
          task: `Write <code>decimate(s, m)</code>: every m-th sample of I and Q, and a rate m times smaller.`,
          code: `function decimate(s, m) {\n  let n = Math.ceil(s.i.length / m)\n  let out = { i: new Float32Array(n), q: new Float32Array(n), rate: s.rate / m }\n  // your turn: out.i[k] = s.i[k * m], and the same for q\n  return out\n}\n\nlet slow = decimate(rf.smooth(rf.mix(band(1), 10000), 16), 4)\nprint(slow.rate, slow.i.length)\nspectrum(slow)\n`,
          check: r => {
            const t = rf.bandIQ(7100, 48000, 0.01);
            const a = call(r, 'decimate', t, 4);
            if (a.why) return a.why;
            const o = a.v;
            if (!rf.isIQ(o)) return 'Give back a signal with i, q and rate.';
            if (o.rate !== 12000) return `The rate should be 48000 / 4 = 12000, not ${o.rate}.`;
            if (Math.abs(o.i.length - t.i.length / 4) > 1) return `${t.i.length} samples kept 1 in 4 is ${t.i.length / 4}; yours has ${o.i.length}.`;
            for (let k = 0; k < o.i.length - 1; k++) if (o.i[k] !== t.i[k * 4] || o.q[k] !== t.q[k * 4]) return `Sample ${k} should be sample ${k * 4} of the input (I and Q).`;
            return true;
          },
          hints: ['A loop: <code>for (let k = 0; k &lt; n; k++)</code>, and inside, <code>out.i[k] = s.i[k * m]</code> and <code>out.q[k] = s.q[k * m]</code>.'],
          solution: `function decimate(s, m) {\n  let n = Math.ceil(s.i.length / m)\n  let out = { i: new Float32Array(n), q: new Float32Array(n), rate: s.rate / m }\n  for (let k = 0; k < n; k++) {\n    out.i[k] = s.i[k * m]\n    out.q[k] = s.q[k * m]\n  }\n  return out\n}\n\nlet slow = decimate(rf.smooth(rf.mix(band(1), 10000), 16), 4)\nprint(slow.rate, slow.i.length)\nspectrum(slow)\n`,
        },
        {
          quiz: { q: 'You decimate from 48000 to 12000 samples a second <i>without</i> filtering first. A station 15 kHz from where you tuned ends up where?',
            options: ['still at 15 kHz', 'at 3 kHz, right in the middle of what you\'re listening to', 'nowhere: it disappears'], answer: 1,
            why: 'Yes. At 12000 samples a second only −6 to +6 kHz exist, and 15 kHz folds to 15 − 12 = 3 kHz. An alias. Filter first, always.',
            wrong: { 0: 'At 12000 samples a second there is no 15 kHz any more: the highest is 6 kHz.', 2: 'It would be nice. Instead it folds back in as an alias.' } },
        },
        {
          say: `<p>The moving average is a blunt knife: it lets plenty through just past where it should stop. Real receivers use a
            <b>windowed-sinc FIR</b> filter: a weighted average whose weights (the <b>taps</b>) are worked out so the
            cut is sharp. <code>rf.lowpass(s, hz)</code> is one, with 101 taps; Neurosonde's passband filter is the same
            idea with a Kaiser window.</p>
            <p>The whole receiver front end is now three lines: mix, lowpass, decimate.</p>`,
          task: `Tune to the AM broadcast at 7110 kHz: mix the band by the right amount, <code>rf.lowpass</code> it to 5000 Hz, decimate by 4, and draw its spectrum. You should see the carrier at 0 and the tune's sidebands either side.`,
          code: `let b = band(1)\nlet x = rf.mix(b, 0)            // your turn: how far is 7110 kHz from b.center?\nx = rf.lowpass(x, 5000)\nx = rf.decimate(x, 4)\nspectrum(x)\nconstellation(x)\n`,
          check: r => {
            const sp = r.drawn && r.drawn.spectrum;
            if (!sp) return stopped(r) || 'Keep spectrum(x).';
            if (sp.rate !== 12000) return `The spectrum shows ${sp.rate} samples a second: decimate by 4 to get 12000.`;
            const f = rf.strongest(sp);
            if (Math.abs(f) > 150) return `The loudest thing is at ${Math.round(f)} Hz: mix by the gap between 7110 and 7100 kHz, in Hz.`;
            return true;
          },
          hints: ['7110 − 7100 = 10 kHz = 10000 Hz.'],
          solution: `let b = band(1)\nlet x = rf.mix(b, 10000)\nx = rf.lowpass(x, 5000)\nx = rf.decimate(x, 4)\nspectrum(x)\nconstellation(x)\n`,
        },
      ],
      outro: `Move, filter, slow down. That's a tuner: the top of every software radio, Neurosonde's included.`,
    },

    // ------------------------------------------------------------------ 4
    {
      id: 'demod', title: 'hearing it: AM, SSB, FM', minutes: 20, bench: 'radio',
      blurb: 'three demodulators in JavaScript, then AM in C at audio rate',
      steps: [
        {
          say: `<p><b>AM</b>, amplitude modulation: a steady carrier whose strength follows the sound. On a spectrum
            the sound shows up twice, as a copy above the carrier and a mirror copy below it: the upper and lower
            <b>sidebands</b>. (Mixing a carrier with a 523 Hz note makes 523 Hz above and below it.)</p>
            <p>To hear it: the length of each IQ arrow, minus the average length (that average is the carrier, which carries no sound).</p>
            <p><code>out.rate = s.rate</code> puts the sample rate on the list so <code>listen</code> knows how fast to play it.</p>`,
          task: `Write <code>am(s)</code>. Then listen.`,
          code: `function am(s) {\n  let out = new Float32Array(s.i.length)\n  // your turn: each sample's arrow length\n  // then the average of them all, taken away from each\n  out.rate = s.rate\n  return out\n}\n\nlet x = am(station('am'))\nscope(x)\nlisten(x)\n`,
          check: r => {
            const { sig, msg } = rf.testAM();
            const a = call(r, 'am', sig);
            if (a.why) return a.why;
            if (!isList(a.v) || a.v.length !== msg.length) return 'Give back a list, one number per sample.';
            const c = rf.corr(a.v, msg);
            if (c < 0.95) return `That doesn't follow the sound yet (likeness ${c.toFixed(2)} out of 1). Is it the length, Math.hypot(s.i[k], s.q[k])?`;
            const m = avg(a.v);
            return Math.abs(m) < 0.02 ? true : `The tune is there, sitting on the carrier (the average is ${m.toFixed(2)}): take the average away from every sample.`;
          },
          hints: ['Two loops: one fills <code>out[k] = Math.hypot(s.i[k], s.q[k])</code> and adds it to a sum; the second does <code>out[k] -= sum / out.length</code>.'],
          solution: `function am(s) {\n  let out = new Float32Array(s.i.length)\n  let sum = 0\n  for (let k = 0; k < out.length; k++) {\n    out[k] = Math.hypot(s.i[k], s.q[k])\n    sum += out[k]\n  }\n  for (let k = 0; k < out.length; k++) out[k] -= sum / out.length\n  out.rate = s.rate\n  return out\n}\n\nlet x = am(station('am'))\nscope(x)\nlisten(x)\n`,
        },
        {
          say: `<p>AM is wasteful: the carrier carries no sound, and the two sidebands carry the same sound.
            <b>SSB</b>, single sideband, sends just one: <b>USB</b> (upper) or <b>LSB</b> (lower). Hams use it for
            voices; by habit LSB below 10 MHz, USB above, but our pretend voice is on USB.</p>
            <p>Tuned to where the carrier would be, the sound is just the I part, once the other side is gone. To cut
            one side away: slide the half you want (0 to 3 kHz) to the middle (mix by +1500), lowpass to ±1500, slide it
            back (mix by −1500), keep I. <b>A sideband filter is a lowpass, moved</b>; Neurosonde's
            <code>PassbandFilter</code> is exactly that.</p>`,
          task: `Write <code>usb(s)</code> with <code>rf.mix</code> and <code>rf.lowpass</code>. Give back the I part, with the rate on it.`,
          code: `function usb(s) {\n  // your turn: rf.mix by 1500, rf.lowpass to 1500, rf.mix by -1500\n  let x = s\n  let out = x.i\n  out.rate = s.rate\n  return out\n}\n\nlet x = usb(station('usb'))\nspectrum(x)\nlisten(x)\n`,
          check: r => {
            const { sig } = rf.testSSB();
            const a = call(r, 'usb', sig);
            if (a.why) return a.why;
            if (!isList(a.v)) return 'Give back a list of numbers (the .i of the result).';
            const up = gz(a.v, 12000, 700, 600, a.v.length - 600), down = gz(a.v, 12000, 1300, 600, a.v.length - 600);
            if (up < 0.15) return 'The upper sideband (a 700 Hz test tone) didn\'t come through. Mix by +1500 first, lowpass to 1500, then mix by −1500.';
            return down < 0.05 ? true : `The lower sideband leaks through (a 1300 Hz tone at ${down.toFixed(2)}): the lowpass should cut at 1500 Hz after the first mix.`;
          },
          hints: ['<code>let x = rf.mix(rf.lowpass(rf.mix(s, 1500), 1500), -1500)</code>'],
          solution: `function usb(s) {\n  let x = rf.mix(rf.lowpass(rf.mix(s, 1500), 1500), -1500)\n  let out = x.i\n  out.rate = s.rate\n  return out\n}\n\nlet x = usb(station('usb'))\nspectrum(x)\nlisten(x)\n`,
        },
        {
          quiz: { q: 'How would you hear the <i>lower</i> sideband instead?',
            options: ['mix by −1500, lowpass to 1500, mix back by +1500, keep I', 'do the same as USB but keep Q', 'play the USB sound backwards'], answer: 0,
            why: 'Yes: the wanted half is now −3 to 0 kHz, so its middle is −1500. Slide that to 0, filter, slide back.',
            wrong: { 1: 'Q is the same sound a quarter turn later; it doesn\'t pick a side.', 2: 'Backwards in time isn\'t mirrored in frequency, sadly.' } },
        },
        {
          say: `<p><b>FM</b>, frequency modulation: the arrow's length stays the same, and the sound is in how fast it
            turns. Louder sound, faster turning (that range is the <b>deviation</b>: ±2 kHz for our station).</p>
            <p>To hear it, ask each sample how far the arrow turned since the last one. Multiply it by the previous
            sample turned back, its <b>conjugate</b> (flip the sign of Q): the angles subtract. Then
            <code>Math.atan2</code> reads the angle. That's Neurosonde's FM demodulator, line for line.</p>`,
          task: `Finish <code>fm(s)</code>.`,
          code: `function fm(s) {\n  let out = new Float32Array(s.i.length)\n  for (let k = 1; k < s.i.length; k++) {\n    // z[k] times the conjugate of z[k-1]:\n    //   re = i[k]·i[k-1] + q[k]·q[k-1]     im = q[k]·i[k-1] − i[k]·q[k-1]\n    let re = 0\n    let im = 0\n    out[k] = Math.atan2(im, re)       // the turn since the last sample, in radians\n  }\n  out.rate = s.rate\n  return out\n}\n\nlet x = fm(station('fm'))\nscope(x)\nlisten(x)\n`,
          check: r => {
            const { sig, msg } = rf.testFM();
            const a = call(r, 'fm', sig);
            if (a.why) return a.why;
            if (!isList(a.v)) return 'Give back a list of numbers.';
            const c = rf.corr(a.v, msg, 1);
            return c > 0.95 ? true : c < -0.95 ? 'It\'s upside down: check the order in im (q[k]·i[k−1] − i[k]·q[k−1]).' : `That doesn't follow the sound yet (likeness ${c.toFixed(2)}). Fill in re and im.`;
          },
          hints: ['<code>let re = s.i[k] * s.i[k - 1] + s.q[k] * s.q[k - 1]</code>', '<code>let im = s.q[k] * s.i[k - 1] - s.i[k] * s.q[k - 1]</code>'],
          solution: `function fm(s) {\n  let out = new Float32Array(s.i.length)\n  for (let k = 1; k < s.i.length; k++) {\n    let re = s.i[k] * s.i[k - 1] + s.q[k] * s.q[k - 1]\n    let im = s.q[k] * s.i[k - 1] - s.i[k] * s.q[k - 1]\n    out[k] = Math.atan2(im, re)       // the turn since the last sample, in radians\n  }\n  out.rate = s.rate\n  return out\n}\n\nlet x = fm(station('fm'))\nscope(x)\nlisten(x)\n`,
        },
        {
          bench: 'c', lang: 'c', mode: 'audio', seconds: 2,
          say: `<p>In a plug-in or on a module this runs one sample at a time, 48000 times a second, with no time to spare.
            That's C's job. <code>radio.h</code> hands you the AM station's IQ for any sample n.</p>
            <ul><li><code>float i, q;</code> makes two numbers. <code>station_am(n, &amp;i, &amp;q)</code> fills them in:
            <code>&amp;</code> means "the address of", so the function can write into your variables.</li>
            <li><code>static</code> keeps a variable between calls, so <code>avg</code> remembers.</li>
            <li><code>sqrtf</code> is the square root (the f means float).</li></ul>
            <p>Here the carrier is 2 Hz off, so the arrow keeps turning slowly: the I part alone fades in and out,
            but the length doesn't care.</p>`,
          task: `Fill in <code>len</code>, run it, and hear C E G E.`,
          code: C_AM_START,
          check: r => {
            const w = heardC(r); if (w) return w;
            const s = r.samples, sr = r.sr;
            const m = measure(s, sr, 0.3 * sr, 1.9 * sr);
            if (m.rms < 0.02) return 'Silent so far: len should be the arrow\'s length, sqrtf(i * i + q * q).';
            let lo = 1e9, hi = 0;
            for (let t = 0.3; t < 1.9; t += 0.02) { const v = measure(s, sr, t * sr, (t + 0.02) * sr).rms; lo = Math.min(lo, v); hi = Math.max(hi, v); }
            if (lo < hi * 0.35) return 'It fades in and out: that\'s the turning carrier. Use the length, with both i and q.';
            return gz(s, sr, 523.25, 1.0 * sr, 1.25 * sr) > 0.1 ? true : 'I don\'t hear the tune\'s C (523 Hz) where it should be.';
          },
          hints: ['<code>float len = sqrtf(i * i + q * q);</code>'],
          solution: C_AM_DONE,
        },
      ],
      outro: `Length for AM, a moved lowpass and I for SSB, the turn between samples for FM. Three demodulators, the heart of RadioDsp.h.`,
    },

    // ------------------------------------------------------------------ 5
    {
      id: 'level', title: 'level and quiet', minutes: 16, bench: 'radio',
      blurb: 'decibels and S-units, AGC for fading, squelch, a noise blanker',
      steps: [
        {
          say: `<p>Radio signals range from deafening to barely there, so we measure them in <b>decibels</b> (dB): 20 × log10 of
            how many times stronger. +6 dB is about twice the voltage, +20 dB ten times. <b>dBm</b> is dB compared with
            one milliwatt.</p>
            <p>A receiver's <b>S-meter</b> counts in S-units: <b>S9 is −73 dBm</b> and each unit is 6 dB, down to S0. Above
            S9 it says how much above: "S9+20". Neurosonde's s-meter follows exactly this rule (<code>sUnitsText</code> in RadioDsp.h).</p>`,
          task: `Write <code>sUnits(dbm)</code>: 'S0' to 'S9' (rounded to the nearest unit, never below S0), or 'S9+NN' when it's more than half a dB above −73.`,
          code: `function sUnits(dbm) {\n  if (dbm > -72.5) return 'S9+' + Math.round(dbm + 73)\n  // your turn: how many units of 6 dB above or below S9? Round, and keep it 0..9\n}\n\nprint(sUnits(-73), sUnits(-85), sUnits(-53))\n`,
          check: r => {
            for (const d of [-73, -79, -85, -97, -127, -140, -63, -53, -75, -70]) {
              const a = call(r, 'sUnits', d);
              if (a.why) return a.why;
              if (a.v !== rf.sUnits(d)) return `sUnits(${d}) gave ${JSON.stringify(a.v)}; it should be '${rf.sUnits(d)}'.`;
            }
            return true;
          },
          hints: ['Units: <code>9 + (dbm + 73) / 6</code>. Then <code>Math.round</code>, then hold it with <code>Math.max(0, Math.min(9, ...))</code>.'],
          solution: `function sUnits(dbm) {\n  if (dbm > -72.5) return 'S9+' + Math.round(dbm + 73)\n  let s = Math.round(9 + (dbm + 73) / 6)\n  return 'S' + Math.max(0, Math.min(9, s))\n}\n\nprint(sUnits(-73), sUnits(-85), sUnits(-53))\n`,
        },
        {
          say: `<p>Shortwave <b>fades</b> (hams say QSB): the ionosphere drifts and a station swells and sinks over seconds.
            <b>AGC</b>, automatic gain control, turns the volume up as it fades and down as it swells.</p>
            <p>It follows the <b>envelope</b> (how loud it's been lately): when a sample is louder than the envelope, the
            envelope jumps up to it at once; otherwise it sinks slowly. Then divide the sound by the envelope.
            <code>Math.exp(-1 / (0.25 * rate))</code> is how much to keep each sample so it sinks to about a third in a quarter second.</p>
            <p><code>station('fading')</code> is the AM tune, fading to a twentieth over two seconds.</p>`,
          task: `Finish <code>agc(x)</code> so the fading tune comes out level.`,
          code: `function agc(x) {\n  let out = new Float32Array(x.length)\n  let env = 0.0001                             // how loud it's been lately\n  let fall = Math.exp(-1 / (0.25 * x.rate))   // how slowly env sinks\n  for (let k = 0; k < x.length; k++) {\n    let a = Math.abs(x[k])\n    // your turn: louder than env? env = a. otherwise env = env * fall\n    out[k] = x[k] * 0.3 / env\n  }\n  out.rate = x.rate\n  return out\n}\n\nlet x = station('fading')\nscope(x)\nlisten(agc(x))\n`,
          check: r => {
            const x = rf.fading();
            const a = call(r, 'agc', x);
            if (a.why) return a.why;
            if (!isList(a.v) || a.v.length !== x.length) return 'Give back a list as long as the sound.';
            const first = rf.rms(a.v, 0, 2400), last = rf.rms(a.v, 21600, 24000);
            if (!(first > 0.02)) return 'It came out silent: is env ever set from a?';
            if (peakOf(a.v) > 1.5) return 'Some of it is far too loud: does env jump up at once when a is bigger?';
            const ratio = last / first;
            return ratio > 0.6 && ratio < 1.6 ? true : `The end is ${ratio.toFixed(2)} times as loud as the start; with AGC it should be about the same.`;
          },
          hints: ['<code>if (a &gt; env) env = a\n    else env = env * fall</code>'],
          solution: `function agc(x) {\n  let out = new Float32Array(x.length)\n  let env = 0.0001                             // how loud it's been lately\n  let fall = Math.exp(-1 / (0.25 * x.rate))   // how slowly env sinks\n  for (let k = 0; k < x.length; k++) {\n    let a = Math.abs(x[k])\n    if (a > env) env = a\n    else env = env * fall\n    out[k] = x[k] * 0.3 / env\n  }\n  out.rate = x.rate\n  return out\n}\n\nlet x = station('fading')\nscope(x)\nlisten(agc(x))\n`,
        },
        {
          say: `<p>Neurosonde's AGC adds two refinements. A <b>hang</b>: after a peak the envelope holds still for a moment
            (0.1 s on <i>fast</i>, 0.8 s on <i>slow</i>) before it starts to sink. And a 6 ms <b>look-ahead</b>: the sound is
            delayed a little, so the gain is already down when a sudden peak arrives.</p>`,
          quiz: { q: 'Why hold the AGC level for a moment (the hang) instead of letting go straight away?',
            options: ['so the hiss doesn\'t swell up in every little pause between words', 'to save the battery', 'so the clock stays in time'], answer: 0,
            why: 'Yes: without the hang, every gap between syllables would let the gain race up and pump the noise in. A hang rides over short pauses.' },
        },
        {
          say: `<p>Between stations there's only hiss. A <b>squelch</b> mutes the output while the signal is weaker than a
            threshold, so you hear silence until someone talks (it's the knob on every walkie-talkie).</p>
            <p>Work in 10 ms blocks: measure each block's <b>RMS</b> (root mean square: the square root of the average of the
            squares, a fair "how loud"), turn it into dB with <code>20 * Math.log10(rms)</code>, and copy the block only
            if it's at or above the threshold.</p>`,
          task: `Finish <code>squelch(x, threshold)</code>. <code>station('squelchy')</code> is hiss, a station, then hiss again.`,
          code: `function squelch(x, threshold) {\n  let out = new Float32Array(x.length)      // all silent to start\n  let block = Math.round(x.rate / 100)       // 10 ms\n  for (let a = 0; a < x.length; a += block) {\n    let b = Math.min(x.length, a + block)\n    let sum = 0\n    for (let k = a; k < b; k++) sum += x[k] * x[k]\n    let level = 20 * Math.log10(Math.sqrt(sum / (b - a)) + 1e-12)\n    // your turn: if level >= threshold, copy x[a..b) into out\n  }\n  out.rate = x.rate\n  return out\n}\n\nlet x = squelch(station('squelchy'), -30)\nscope(x)\nlisten(x)\n`,
          check: r => {
            const x = rf.squelchy();
            const a = call(r, 'squelch', x, -30);
            if (a.why) return a.why;
            if (!isList(a.v)) return 'Give back a list.';
            if (rf.rms(a.v, 600, 3000) > 1e-4 || rf.rms(a.v, 9000, 11400) > 1e-4) return 'The hiss still comes through: copy a block only when its level is at least the threshold.';
            return rf.rms(a.v, 4200, 7800) > 0.25 ? true : 'The station got muted too: copy the loud blocks.';
          },
          hints: ['<code>if (level &gt;= threshold) {\n      for (let k = a; k &lt; b; k++) out[k] = x[k]\n    }</code>'],
          solution: `function squelch(x, threshold) {\n  let out = new Float32Array(x.length)      // all silent to start\n  let block = Math.round(x.rate / 100)       // 10 ms\n  for (let a = 0; a < x.length; a += block) {\n    let b = Math.min(x.length, a + block)\n    let sum = 0\n    for (let k = a; k < b; k++) sum += x[k] * x[k]\n    let level = 20 * Math.log10(Math.sqrt(sum / (b - a)) + 1e-12)\n    if (level >= threshold) {\n      for (let k = a; k < b; k++) out[k] = x[k]\n    }\n  }\n  out.rate = x.rate\n  return out\n}\n\nlet x = squelch(station('squelchy'), -30)\nscope(x)\nlisten(x)\n`,
        },
        {
          say: `<p>Lightning, electric fences and car ignitions make <b>impulse noise</b>: single samples far louder than anything
            around them. A <b>noise blanker</b> watches the running average of the arrow lengths and blanks (sets to 0) any sample
            that's many times bigger. Neurosonde's blanker uses 8 times, and leaves sustained jumps alone: a station switching
            on is a signal, not a click.</p>
            <p><code>station('clicks')</code> is an AM station with clicks in it. Listen to it raw first.</p>`,
          task: `Finish <code>blank(s)</code>: zero any sample more than 8 times the running average; only quiet samples update the average.`,
          code: `function blank(s) {\n  let out = { i: new Float32Array(s.i.length), q: new Float32Array(s.i.length), rate: s.rate }\n  let average = Math.hypot(s.i[0], s.q[0])\n  for (let k = 0; k < s.i.length; k++) {\n    let len = Math.hypot(s.i[k], s.q[k])\n    // your turn: if len > 8 * average, skip it (continue: out stays 0 there)\n    average += 0.01 * (len - average)\n    out.i[k] = s.i[k]\n    out.q[k] = s.q[k]\n  }\n  return out\n}\n\nlet raw = station('clicks')\nlet clean = blank(raw)\nscope(rf.am(clean))\nlisten(rf.am(clean))\n`,
          check: r => {
            const { sig, msg } = rf.testClicks();
            const a = call(r, 'blank', sig);
            if (a.why) return a.why;
            if (!rf.isIQ(a.v)) return 'Give back a signal with i and q.';
            let mx = 0; for (let k = 0; k < a.v.i.length; k++) mx = Math.max(mx, Math.hypot(a.v.i[k], a.v.q[k]));
            if (mx > 2) return 'The clicks are still there: skip a sample whose length is more than 8 times the average.';
            const c = rf.corr(rf.am(a.v), msg);
            return c > 0.9 ? true : 'The clicks are gone, but so is too much of the station: only skip the loud ones.';
          },
          hints: ['<code>if (len &gt; 8 * average) continue</code> (continue jumps straight to the next k).'],
          solution: `function blank(s) {\n  let out = { i: new Float32Array(s.i.length), q: new Float32Array(s.i.length), rate: s.rate }\n  let average = Math.hypot(s.i[0], s.q[0])\n  for (let k = 0; k < s.i.length; k++) {\n    let len = Math.hypot(s.i[k], s.q[k])\n    if (len > 8 * average) continue\n    average += 0.01 * (len - average)\n    out.i[k] = s.i[k]\n    out.q[k] = s.q[k]\n  }\n  return out\n}\n\nlet raw = station('clicks')\nlet clean = blank(raw)\nscope(rf.am(clean))\nlisten(rf.am(clean))\n`,
        },
      ],
      outro: `Meter, AGC, squelch, blanker: the parts that make a receiver pleasant to sit with for an evening.`,
    },

    // ------------------------------------------------------------------ 6
    {
      id: 'waterfall', title: 'the waterfall', minutes: 18, bench: 'radio',
      blurb: 'one DFT bin by hand, the FFT, spectra stacked over time, and matching pursuit',
      steps: [
        {
          say: `<p>A spectrum says how much of each frequency there is. Remember mix-then-average? That's all one
            <b>DFT bin</b> is (DFT: discrete Fourier transform). Take N samples. Bin k is the frequency that turns
            exactly k times in those N samples: mix it down to 0 Hz, and average.</p>
            <p>The average of something still turning is 0; the average of something now standing still is its arrow.
            So the length of the average is how much of bin k's frequency was there.</p>
            <p><code>rf.spin(hz, seconds, rate, amp)</code> makes an IQ tone. Here: 64 samples that turn exactly 5 times.</p>`,
          task: `Finish <code>bin(s, k)</code>. Bin 5 should come out 0.7, the others 0.`,
          code: `function bin(s, k) {\n  let N = s.i.length\n  let re = 0, im = 0\n  for (let n = 0; n < N; n++) {\n    let a = -2 * Math.PI * k * n / N         // bin k's arrow, turning backwards\n    let c = Math.cos(a), d = Math.sin(a)\n    // your turn: add (s.i[n] + s.q[n]·j) times (c + d·j) into re and im\n  }\n  return Math.hypot(re, im) / N\n}\n\nlet s = rf.spin(48000 / 64 * 5, 64 / 48000, 48000, 0.7)\nfor (let k = 0; k < 8; k++) print(k, bin(s, k).toFixed(3))\n`,
          check: r => {
            const t = rf.addIQ(rf.spin(48000 / 64 * 5, 64 / 48000, 48000, 0.7), rf.spin(-48000 / 64 * 3, 64 / 48000, 48000, 0.2, 0.3));
            for (const k of [0, 3, 5, 9, 61]) {
              const a = call(r, 'bin', t, k);
              if (a.why) return a.why;
              const want = rf.bin(t, k);
              if (!(Math.abs(a.v - want) < 1e-3)) return `bin(s, ${k}) gave ${(+a.v).toFixed(4)}; it should be ${want.toFixed(4)}.` + (k === 61 ? ' (Bin 61 of 64 is a negative frequency: −3.)' : '');
            }
            return true;
          },
          hints: ['<code>re += s.i[n] * c - s.q[n] * d</code>', '<code>im += s.i[n] * d + s.q[n] * c</code>'],
          solution: `function bin(s, k) {\n  let N = s.i.length\n  let re = 0, im = 0\n  for (let n = 0; n < N; n++) {\n    let a = -2 * Math.PI * k * n / N         // bin k's arrow, turning backwards\n    let c = Math.cos(a), d = Math.sin(a)\n    re += s.i[n] * c - s.q[n] * d\n    im += s.i[n] * d + s.q[n] * c\n  }\n  return Math.hypot(re, im) / N\n}\n\nlet s = rf.spin(48000 / 64 * 5, 64 / 48000, 48000, 0.7)\nfor (let k = 0; k < 8; k++) print(k, bin(s, k).toFixed(3))\n`,
        },
        {
          say: `<p>Every bin that way costs N steps, so a whole spectrum of N bins costs N × N: a million for 1024 bins. The
            <b>FFT</b> (fast Fourier transform; Cooley and Tukey, 1965, though Gauss had it in 1805) gets all N bins in about
            N × log2(N): ten thousand. <code>fft(re, im)</code> does it in place: it overwrites the two lists with the bins.</p>
            <p>A <b>waterfall</b> is one spectrum per slice of time, stacked into <b>rows</b>. Two details:</p>
            <ul><li>a <b>Hann window</b> fades each slice in and out, so its hard edges don't smear across the picture</li>
            <li>the FFT puts 0 Hz first, then the positive bins, then the negative ones. For a picture we want negative on the
            left, so bin k goes to place <code>(k + n / 2) % n</code> (<code>%</code> is the remainder after dividing: it wraps round).</li></ul>
            <p>Power in dB is <code>10 * Math.log10(power)</code>: 10, not 20, because power is already squared.</p>`,
          task: `Finish <code>rows(s, n)</code>, then look at two seconds of the band.`,
          code: `function rows(s, n) {\n  let out = []\n  for (let start = 0; start + n <= s.i.length; start += n) {\n    let re = new Float64Array(n), im = new Float64Array(n)\n    for (let k = 0; k < n; k++) {\n      let w = 0.5 - 0.5 * Math.cos(2 * Math.PI * k / n)    // Hann: soft edges\n      re[k] = s.i[start + k] * w\n      im[k] = s.q[start + k] * w\n    }\n    fft(re, im)\n    let row = new Float32Array(n)\n    for (let k = 0; k < n; k++) {\n      let power = re[k] * re[k] + im[k] * im[k]\n      // your turn: row at place (k + n / 2) % n = 10 * Math.log10(power + 1e-20)\n    }\n    out.push(row)\n  }\n  return out\n}\n\nwaterfall(rows(band(2), 256))\n`,
          check: r => {
            let t = rf.addIQ(rf.spin(3000, 0.1, 48000, 0.5), rf.spin(-9000, 0.1, 48000, 0.05));
            t = rf.addIQ(t, { i: Float32Array.from(t.i, (_, k) => 0.001 * rf.noiseAt(k, 21)), q: Float32Array.from(t.i, (_, k) => 0.001 * rf.noiseAt(k, 22)), rate: 48000 });
            const a = call(r, 'rows', t, 256);
            if (a.why) return a.why;
            if (!Array.isArray(a.v) || a.v.length !== 18) return `0.1 s is 4800 samples: 18 rows of 256. Yours gave ${Array.isArray(a.v) ? a.v.length : 'no list'}.`;
            for (const row of a.v) {
              let b = 0; for (let k = 1; k < 256; k++) if (row[k] > row[b]) b = k;
              if (b !== 144) return `A +3000 Hz tone should be loudest at place 144 (128 + 16) of each row; yours is loudest at ${b}. Is the shift (k + n / 2) % n?`;
              const sorted = Array.from(row).sort((x, y) => x - y);
              if (!(row[80] > sorted[128] + 15)) return 'The −9000 Hz tone should show at place 80 (128 − 48): use dB, 10 * Math.log10(power + 1e-20).';
            }
            return true;
          },
          hints: ['<code>row[(k + n / 2) % n] = 10 * Math.log10(power + 1e-20)</code>'],
          solution: `function rows(s, n) {\n  let out = []\n  for (let start = 0; start + n <= s.i.length; start += n) {\n    let re = new Float64Array(n), im = new Float64Array(n)\n    for (let k = 0; k < n; k++) {\n      let w = 0.5 - 0.5 * Math.cos(2 * Math.PI * k / n)    // Hann: soft edges\n      re[k] = s.i[start + k] * w\n      im[k] = s.q[start + k] * w\n    }\n    fft(re, im)\n    let row = new Float32Array(n)\n    for (let k = 0; k < n; k++) {\n      let power = re[k] * re[k] + im[k] * im[k]\n      row[(k + n / 2) % n] = 10 * Math.log10(power + 1e-20)\n    }\n    out.push(row)\n  }\n  return out\n}\n\nwaterfall(rows(band(2), 256))\n`,
        },
        {
          say: `<p>In the waterfall you can read the stations' characters: the AM carrier's steady line, the FM station's wide
            smear, the morse dashes, the voice's stepping tones. Now let the computer find the strongest.</p>
            <p><code>rf.welch(b)</code> gives an averaged spectrum: <code>.db</code> (the levels) and <code>.hz</code> (each level's
            frequency, from −24000 to +24000).</p>`,
          task: `Find the loudest place in <code>sp.db</code>, and print its frequency in kHz on the dial: <code>b.center + sp.hz[best] / 1000</code>.`,
          code: `let b = band(1)\nlet sp = rf.welch(b)\nlet best = 0\n// your turn: a loop that keeps in best the place of the biggest sp.db[k]\n\nprint(b.center + sp.hz[best] / 1000, 'kHz')\n`,
          check: r => (stopped(r) || (nums(r).some(v => near(v, 7110, 0.2)) ? true : `I'm looking for about 7110 kHz (the AM carrier); you printed ${nums(r).join(', ') || 'nothing'}.`)),
          hints: ['<code>for (let k = 0; k &lt; sp.db.length; k++) {\n  if (sp.db[k] &gt; sp.db[best]) best = k\n}</code>'],
          solution: `let b = band(1)\nlet sp = rf.welch(b)\nlet best = 0\nfor (let k = 0; k < sp.db.length; k++) {\n  if (sp.db[k] > sp.db[best]) best = k\n}\n\nprint(b.center + sp.hz[best] / 1000, 'kHz')\n`,
        },
        {
          say: `<p>Neurosonde's <b>shortwave engine</b> turns this round: given the spectrum of a sound (the <b>target</b>), it tunes
            receivers to wherever the band's spectrum looks most like it, so the radios <i>play</i> your sound. With several
            voices it uses <b>matching pursuit</b>:</p>
            <ol><li>score every candidate (an <b>atom</b>: one place's spectrum) against what's still missing (the <b>residual</b>)</li>
            <li>take the best, with as much gain as fits</li>
            <li>subtract it from the residual, and go again for the next voice</li></ol>
            <p>The score is how much they point the same way: <code>dot(res, a) / √dot(a, a)</code>. A <b>dot product</b> multiplies two
            lists place by place and adds it all up: big when they're loud in the same places.</p>
            <p><code>rf.pursuitData()</code> gives 8 atoms and a target made of three of them.</p>`,
          task: `Finish <code>pursue(target, atoms, k)</code>: give back the k picked atoms' places, in the order picked.`,
          code: `function dot(a, b) {\n  let s = 0\n  for (let x = 0; x < a.length; x++) s += a[x] * b[x]\n  return s\n}\n\nfunction pursue(target, atoms, k) {\n  let res = target.slice()          // what's still missing (a copy)\n  let picks = []\n  for (let t = 0; t < k; t++) {\n    let best = -1, score = -Infinity\n    for (let j = 0; j < atoms.length; j++) {\n      if (picks.includes(j)) continue\n      // your turn: the score of atoms[j]; keep the best\n    }\n    let a = atoms[best]\n    let g = Math.max(0, dot(res, a) / dot(a, a))     // as much as fits\n    for (let x = 0; x < res.length; x++) res[x] = Math.max(0, res[x] - g * a[x])\n    picks.push(best)\n  }\n  return picks\n}\n\nlet d = rf.pursuitData()\nprint(pursue(d.target, d.atoms, 3))\n`,
          check: r => {
            for (const seed of [4, 9, 2]) {
              const d = rf.pursuitData(seed);
              const a = call(r, 'pursue', d.target, d.atoms, 3);
              if (a.why) return a.why;
              const want = rf.pursuit(d.target, d.atoms, 3).picks.map(p => p.index);
              if (!Array.isArray(a.v) || a.v.join(',') !== want.join(',')) return `For one target I expected the picks ${want.join(', ')}; yours gave ${Array.isArray(a.v) ? a.v.join(', ') : JSON.stringify(a.v)}.`;
            }
            return true;
          },
          hints: ['<code>let s = dot(res, atoms[j]) / Math.sqrt(dot(atoms[j], atoms[j]))</code>', '<code>if (s &gt; score) { score = s; best = j }</code>'],
          solution: `function dot(a, b) {\n  let s = 0\n  for (let x = 0; x < a.length; x++) s += a[x] * b[x]\n  return s\n}\n\nfunction pursue(target, atoms, k) {\n  let res = target.slice()          // what's still missing (a copy)\n  let picks = []\n  for (let t = 0; t < k; t++) {\n    let best = -1, score = -Infinity\n    for (let j = 0; j < atoms.length; j++) {\n      if (picks.includes(j)) continue\n      let s = dot(res, atoms[j]) / Math.sqrt(dot(atoms[j], atoms[j]))\n      if (s > score) {\n        score = s\n        best = j\n      }\n    }\n    let a = atoms[best]\n    let g = Math.max(0, dot(res, a) / dot(a, a))     // as much as fits\n    for (let x = 0; x < res.length; x++) res[x] = Math.max(0, res[x] - g * a[x])\n    picks.push(best)\n  }\n  return picks\n}\n\nlet d = rf.pursuitData()\nprint(pursue(d.target, d.atoms, 3))\n`,
        },
      ],
      outro: `From one bin by hand to a waterfall, and from a waterfall to radios that chase a sound. That last part is match mode.`,
    },

    // ------------------------------------------------------------------ 7
    {
      id: 'kiwi', title: 'talking to a receiver', minutes: 18, bench: 'radio',
      blurb: 'WebSockets and the KiwiSDR protocol: text commands, binary frames, IQ',
      steps: [
        {
          say: `<p>A web page usually asks and gets one answer. A <b>WebSocket</b> is a line kept open: both ends can send whenever
            they like, as text or as raw bytes. That's how a KiwiSDR streams its radio, and how Neurosonde's <code>Kiwi.h</code>
            listens: an audio socket at <code>/&lt;timestamp&gt;/SND</code> (and a waterfall socket at <code>/W/F</code>).</p>
            <p><code>kiwi(path)</code> opens a pretend Kiwi that behaves like the real one. A few new things:</p>
            <ul><li><code>e =&gt; { ... }</code> is a function, run once for every message that arrives</li>
            <li>every Kiwi message starts with a three-letter tag: <code>MSG</code> (text) or <code>SND</code> (sound)</li>
            <li><code>Uint8Array</code> is a list of bytes (0 to 255); <code>TextDecoder</code> turns bytes into text</li>
            <li><code>await</code> waits for something that comes later (a <b>Promise</b>), without freezing the page</li></ul>`,
          task: `Run it, and read what the receiver tells you about itself.`,
          code: KIWI_HELLO,
          check: r => {
            const bad = stopped(r); if (bad) return bad;
            const s = r.sockets[0];
            if (!s) return 'Open a socket with kiwi(\'/1234/SND\').';
            if (!s.log.some(l => l.startsWith('SET auth'))) return 'Send <code>SET auth t=kiwi p=</code> so the receiver lets you in.';
            return said(r, 'sample_rate') ? true : 'Print the MSG messages: one of them says sample_rate.';
          },
          solution: KIWI_HELLO,
        },
        {
          say: `<p>The messages are <code>MSG key=value key=value</code>. Values that could contain spaces are
            <b>url-encoded</b>: <code>%7B</code> is <code>{</code>, <code>%22</code> is a quote. <code>decodeURIComponent</code> undoes that.
            Neurosonde reads <code>sample_rate</code>, <code>audio_rate</code>, <code>badp</code> (0 means the password was fine),
            <code>too_busy</code> and more out of these.</p>
            <p><code>text.split(' ')</code> cuts text into a list at every space; <code>kv.indexOf('=')</code> says where the = is;
            <code>kv.slice(a, b)</code> cuts out a piece.</p>`,
          task: `Finish <code>parseMsg(text)</code>: an object with every key and its (decoded) value.`,
          code: `function parseMsg(text) {\n  let out = {}\n  let parts = text.split(' ')\n  for (let p = 1; p < parts.length; p++) {     // parts[0] is 'MSG'\n    let kv = parts[p]\n    let eq = kv.indexOf('=')\n    // your turn: out[the key] = decodeURIComponent(the value)\n  }\n  return out\n}\n\nprint(parseMsg('MSG sample_rate=12000.000 badp=0'))\n`,
          check: r => {
            const cases = ['MSG sample_rate=12000.000 badp=0', 'MSG load_cfg=%7B%22inactivity_timeout_mins%22%3A30%7D', 'MSG version_maj=1 version_min=902 audio_rate=12000'];
            for (const c of cases) {
              const a = call(r, 'parseMsg', c);
              if (a.why) return a.why;
              const want = rf.parseMsg(c);
              for (const k in want) if (!a.v || String(a.v[k]) !== want[k]) return `For "${c}" I expected ${k} = ${want[k]}; yours has ${a.v ? JSON.stringify(a.v[k]) : 'nothing'}.`;
            }
            return true;
          },
          hints: ['The key is <code>kv.slice(0, eq)</code>, the value <code>kv.slice(eq + 1)</code>.'],
          solution: `function parseMsg(text) {\n  let out = {}\n  let parts = text.split(' ')\n  for (let p = 1; p < parts.length; p++) {     // parts[0] is 'MSG'\n    let kv = parts[p]\n    let eq = kv.indexOf('=')\n    out[kv.slice(0, eq)] = decodeURIComponent(kv.slice(eq + 1))\n  }\n  return out\n}\n\nprint(parseMsg('MSG sample_rate=12000.000 badp=0'))\n`,
        },
        {
          say: `<p>To get sound, tell the receiver three things, just as <code>Kiwi.h</code> does:</p>
            <ul><li><code>SET AR OK in=12000 out=48000</code>: "I accept your audio rate"</li>
            <li><code>SET mod=iq low_cut=-5900 high_cut=5900 freq=7110.000</code>: send raw IQ (Neurosonde always asks for IQ and
            demodulates itself), this wide, centred on this frequency in kHz</li>
            <li><code>SET keepalive</code> now and then, or it hangs up</li></ul>
            <p>Then <code>SND</code> frames start arriving, about one every 20 ms of sound.</p>`,
          task: `After the auth, send the AR and mod lines for 7110 kHz, wait half a second, and print how many SND frames came.`,
          code: `let ws = kiwi('/1234/SND')\nlet frames = 0\n\nws.onmessage = e => {\n  let bytes = new Uint8Array(e.data)\n  if (String.fromCharCode(bytes[0], bytes[1], bytes[2]) === 'SND') frames++\n}\n\nawait new Promise(ok => ws.onopen = ok)\nws.send('SET auth t=kiwi p=')\n// your turn: the AR line, and the mod line for 7110 kHz\nawait sleep(500)\nprint(frames, 'frames')\nws.close()\n`,
          check: r => {
            const bad = stopped(r); if (bad) return bad;
            const s = r.sockets[0];
            if (!s) return 'Keep the kiwi socket.';
            if (!s.log.some(l => /^SET AR OK/.test(l))) return 'Send <code>SET AR OK in=12000 out=48000</code>.';
            if (s.freq === null) return 'Send the mod line: <code>SET mod=iq low_cut=-5900 high_cut=5900 freq=7110.000</code>.';
            if (Math.abs(s.freq - 7110) > 0.5) return `You asked for ${s.freq} kHz; I want 7110.`;
            return s.frames >= 5 && nums(r).some(v => v >= 5) ? true : 'Wait a little and print the count of frames.';
          },
          hints: ["<code>ws.send('SET AR OK in=12000 out=48000')</code>", "<code>ws.send('SET mod=iq low_cut=-5900 high_cut=5900 freq=7110.000')</code>"],
          solution: `let ws = kiwi('/1234/SND')\nlet frames = 0\n\nws.onmessage = e => {\n  let bytes = new Uint8Array(e.data)\n  if (String.fromCharCode(bytes[0], bytes[1], bytes[2]) === 'SND') frames++\n}\n\nawait new Promise(ok => ws.onopen = ok)\nws.send('SET auth t=kiwi p=')\nws.send('SET AR OK in=12000 out=48000')\nws.send('SET mod=iq low_cut=-5900 high_cut=5900 freq=7110.000')\nawait sleep(500)\nprint(frames, 'frames')\nws.close()\n`,
        },
        {
          say: `<p>An SND frame is bytes laid out exactly (this is the layout <code>Kiwi.h</code> reads):</p>
            <pre>0..2   "SND"
3      flags: 0x08 = IQ, 0x04 = first frame at a new frequency
4..7   sequence number (counts up)
8..9   s-meter: dBm = value / 10 − 127
10..19 GPS time (we skip it)
20..   I, Q, I, Q... each a 16-bit signed number</pre>
            <p><code>0x08</code> is <b>hexadecimal</b> (base 16): 0x08 is 8, 0x0c is 12. A 16-bit number takes two bytes; which comes
            first is the <b>endianness</b>. The sequence is <i>little-endian</i> (small byte first), everything else <i>big-endian</i>.
            A <code>DataView</code> reads numbers out of bytes: <code>v.getUint32(4, true)</code> (true = little-endian),
            <code>v.getUint16(8)</code>, <code>v.getInt16(at)</code> (big-endian when you leave the true out). The IQ is scaled so
            16384 means 1.0.</p>`,
          task: `Finish <code>unpack(buffer)</code>: <code>{ flags, seq, dbm, i, q }</code>.`,
          code: `function unpack(buffer) {\n  let bytes = new Uint8Array(buffer)\n  let v = new DataView(buffer)\n  let n = (bytes.length - 20) / 4\n  let out = { flags: bytes[3], seq: 0, dbm: 0, i: new Float32Array(n), q: new Float32Array(n) }\n  // your turn: seq (4, little-endian), dbm (8, big-endian, / 10 - 127),\n  // and for each k: i from byte 20 + 4k, q from 22 + 4k, divided by 16384\n  return out\n}\n\nlet ws = kiwi('/1234/SND')\nlet first = null\nws.onmessage = e => {\n  let b = new Uint8Array(e.data)\n  if (!first && String.fromCharCode(b[0], b[1], b[2]) === 'SND') first = unpack(e.data)\n}\nawait new Promise(ok => ws.onopen = ok)\nws.send('SET auth t=kiwi p=')\nws.send('SET AR OK in=12000 out=48000')\nws.send('SET mod=iq low_cut=-5900 high_cut=5900 freq=7110.000')\nawait sleep(200)\nprint(first.flags, first.seq, first.dbm, first.i.length)\n`,
          check: r => {
            const s = rf.spin(700, 64 / 12000, 12000, 0.4, 0.1);
            const b = rf.sndFrame(77, s, 0x0c, -80.3);
            const a = call(r, 'unpack', b.buffer.slice(0));
            if (a.why) return a.why;
            const o = a.v || {};
            if (o.flags !== 0x0c) return 'flags is byte 3.';
            if (o.seq !== 77) return `seq should be 77 (getUint32(4, true)); yours is ${o.seq}.`;
            if (!(Math.abs(o.dbm + 80.3) < 0.06)) return `dbm should be −80.3 (getUint16(8) / 10 − 127); yours is ${o.dbm}.`;
            if (!o.i || o.i.length !== 64) return 'i and q should hold 64 samples each.';
            for (let k = 0; k < 64; k++) if (Math.abs(o.i[k] - s.i[k]) > 1e-3 || Math.abs(o.q[k] - s.q[k]) > 1e-3) return `Sample ${k} should be i ${s.i[k].toFixed(3)}, q ${s.q[k].toFixed(3)}; yours ${(+o.i[k]).toFixed(3)}, ${(+o.q[k]).toFixed(3)}.`;
            return true;
          },
          hints: ['<code>out.seq = v.getUint32(4, true)</code> and <code>out.dbm = v.getUint16(8) / 10 - 127</code>', '<code>for (let k = 0; k &lt; n; k++) {\n    out.i[k] = v.getInt16(20 + 4 * k) / 16384\n    out.q[k] = v.getInt16(22 + 4 * k) / 16384\n  }</code>'],
          solution: `function unpack(buffer) {\n  let bytes = new Uint8Array(buffer)\n  let v = new DataView(buffer)\n  let n = (bytes.length - 20) / 4\n  let out = { flags: bytes[3], seq: 0, dbm: 0, i: new Float32Array(n), q: new Float32Array(n) }\n  out.seq = v.getUint32(4, true)\n  out.dbm = v.getUint16(8) / 10 - 127\n  for (let k = 0; k < n; k++) {\n    out.i[k] = v.getInt16(20 + 4 * k) / 16384\n    out.q[k] = v.getInt16(22 + 4 * k) / 16384\n  }\n  return out\n}\n\nlet ws = kiwi('/1234/SND')\nlet first = null\nws.onmessage = e => {\n  let b = new Uint8Array(e.data)\n  if (!first && String.fromCharCode(b[0], b[1], b[2]) === 'SND') first = unpack(e.data)\n}\nawait new Promise(ok => ws.onopen = ok)\nws.send('SET auth t=kiwi p=')\nws.send('SET AR OK in=12000 out=48000')\nws.send('SET mod=iq low_cut=-5900 high_cut=5900 freq=7110.000')\nawait sleep(200)\nprint(first.flags, first.seq, first.dbm, first.i.length)\n`,
        },
        {
          say: `<p>All together: collect the IQ from every frame into two long lists, make a signal of them, demodulate, listen.
            This program asks for the voice at 7094 kHz. <code>Float32Array.from(list)</code> turns a growing list into a sound list.</p>
            <p>Want a real receiver? In the playground, switch on <i>live internet</i> and give <code>kiwi</code> a whole address
            (<code>'ws://host:8073/' + Date.now() + '/SND'</code>) from the KiwiSDR map at rx.kiwisdr.com. Be kind: they're
            volunteers' radios with a few slots each.</p>`,
          task: `Retune to the AM broadcast at 7110 kHz and <code>listen(rf.am(s))</code>.`,
          code: KIWI_LISTEN,
          check: r => {
            const bad = stopped(r); if (bad) return bad;
            const s = r.sockets[0];
            if (!s || s.freq === null) return 'Keep the socket and its mod line.';
            if (Math.abs(s.freq - 7110) > 0.5) return `You're tuned to ${s.freq} kHz: the broadcast is at 7110.`;
            const h = r.heard[r.heard.length - 1];
            if (!h) return 'Now listen(rf.am(s)).';
            return h.samples.length >= 6000 ? true : 'That was very short: wait longer before closing (sleep(800)).';
          },
          solution: KIWI_LISTEN_DONE,
        },
      ],
      outro: `Text commands one way, binary frames the other, a DataView in the middle. You've written a KiwiSDR client: the same shape as Kiwi.h.`,
    },

    // ------------------------------------------------------------------ 7b, 7c: what Neurosonde 1.3 learned (lessons-net.js)
    failWell,
    honest,

    // ------------------------------------------------------------------ 8
    {
      id: 'weather', title: 'the weather as sound', minutes: 16, bench: 'radio',
      blurb: 'JSON, fetch and await, Open-Meteo and NOAA, mapping data onto sound',
      steps: [
        {
          say: `<p>Live data on the internet mostly comes as <b>JSON</b> (JavaScript Object Notation): curly brackets holding
            <code>"name": value</code> pairs, much like a CSS rule's <code>property: value</code>, with quotes and commas.
            <code>JSON.parse(text)</code> turns the text into an object; then dots reach inside.</p>
            <p>This is what Open-Meteo (one of Neurosonde's two weather sources) sends back for Amsterdam.</p>`,
          task: `Print the wind speed as well (it's called <code>wind_speed_10m</code>: the wind 10 metres up).`,
          code: `let text = '{"latitude": 52.366, "current": {"temperature_2m": 6.8, "relative_humidity_2m": 88, "wind_speed_10m": 31.7}}'\nlet w = JSON.parse(text)\n\nprint(w.current.temperature_2m, '°C')\n`,
          check: r => (stopped(r) || (nums(r).includes(31.7) ? true : 'Print <code>w.current.wind_speed_10m</code> too.')),
          solution: `let text = '{"latitude": 52.366, "current": {"temperature_2m": 6.8, "relative_humidity_2m": 88, "wind_speed_10m": 31.7}}'\nlet w = JSON.parse(text)\n\nprint(w.current.temperature_2m, '°C')\nprint(w.current.wind_speed_10m, 'km/h')\n`,
        },
        {
          say: `<p><code>fetch(url)</code> asks a server across the internet. The answer takes a while, so <code>fetch</code> gives back
            a Promise and <code>await</code> waits for it. The answer's <code>.json()</code> reads it as JSON (and that's a wait too).</p>
            <p>The address carries the question after the <code>?</code>: <code>latitude=52.37&amp;longitude=4.90&amp;current=...</code>,
            pairs joined by <code>&amp;</code>. In lessons the bench answers from a recording of the internet, so it always works and
            never changes; the playground can switch on the real one.</p>`,
          task: `Ask for Washington, DC instead (latitude 38.9, longitude −77.04: Neurosonde's default place) and print its temperature.`,
          code: `let url = '${OPEN_METEO}'\nlet r = await fetch(url)\nlet w = await r.json()\nprint(w.current.temperature_2m, '°C at', w.latitude, w.longitude)\n`,
          check: r => {
            const bad = stopped(r); if (bad) return bad;
            if (!r.fetched.some(u => /latitude=38\.9/.test(u))) return 'Change the latitude in the url to 38.9 (and the longitude to -77.04).';
            return nums(r).includes(14.2) ? true : 'Print w.current.temperature_2m.';
          },
          solution: `let url = '${OPEN_METEO}'\nlet r = await fetch(url)\nlet w = await r.json()\nprint(w.current.temperature_2m, '°C at', w.latitude, w.longitude)\n`.replace('latitude=52.37&longitude=4.90', 'latitude=38.9&longitude=-77.04'),
        },
        {
          say: `<p>Neurosonde maps 45 kinds of weather onto any knob: each is squeezed into 0..1 first, then spread over the knob's
            range. The tool for that is <code>map</code>: take x from the range a..b onto lo..hi, and hold it inside lo..hi when the
            weather goes past what you planned for.</p>`,
          task: `Write <code>map(x, a, b, lo, hi)</code>.`,
          code: `function map(x, a, b, lo, hi) {\n  let t = (x - a) / (b - a)          // 0 at a, 1 at b\n  // your turn: hold t inside 0..1, then give back lo + t * (hi - lo)\n}\n\nprint(map(12.5, -10, 35, 110, 880))\n`,
          check: r => {
            for (const c of [[12.5, -10, 35, 110, 880], [-30, -10, 35, 110, 880], [50, -10, 35, 110, 880], [30, 0, 60, 0.2, 12], [50, 0, 100, 1, 0]]) {
              const a = call(r, 'map', ...c);
              if (a.why) return a.why;
              const want = rf.map(...c);
              if (!(Math.abs(a.v - want) < 1e-9)) return `map(${c.join(', ')}) should be ${+want.toFixed(4)}; yours gave ${a.v}.` + (c[0] < c[1] || c[0] > c[2] ? ' (Past the edge: hold it.)' : '');
            }
            return true;
          },
          hints: ['<code>t = Math.max(0, Math.min(1, t))</code>'],
          solution: MAP_DONE + `\nprint(map(12.5, -10, 35, 110, 880))\n`,
        },
        {
          say: `<p>Now the weather plays. <code>drone({ hz, wobble, hiss })</code> plays three seconds: a tone at <code>hz</code>, its
            loudness wobbling <code>wobble</code> times a second, with <code>hiss</code> (0..1) of noise in it. Temperature already
            sets the pitch.</p>`,
          task: `Finish <code>toSound</code>: wind 0..60 km/h onto wobble 0.2..12, humidity 0..100 % onto hiss 0..0.6.`,
          code: TOSOUND_START,
          check: r => {
            const p = [rf.WEATHER.amsterdam, rf.WEATHER.washington, { current: { temperature_2m: 40, wind_speed_10m: 0, relative_humidity_2m: 0 } }].map(w => call(r, 'toSound', clone(w)));
            const why = p.find(x => x.why); if (why) return why.why;
            const [a, b, c] = p.map(x => x.v || {});
            for (const x of [a, b, c]) if (![x.hz, x.wobble, x.hiss].every(v => typeof v === 'number' && Number.isFinite(v))) return 'Give back numbers for hz, wobble and hiss.';
            if (!(b.hz > a.hz)) return 'Warmer weather should be higher.';
            if (!(a.wobble > b.wobble) || a.wobble > 12.01 || c.wobble < 0.19) return 'Wind: 0 km/h should wobble 0.2 times a second, 60 or more 12 times. Use map on now.wind_speed_10m.';
            if (!(a.hiss > b.hiss) || c.hiss > 0.01 || a.hiss > 0.6) return 'Humidity: 0 % should be no hiss, 100 % a hiss of 0.6. Use map on now.relative_humidity_2m.';
            return true;
          },
          hints: ['<code>wobble: map(now.wind_speed_10m, 0, 60, 0.2, 12),</code>'],
          solution: TOSOUND_DONE,
        },
        {
          say: `<p>Back to the sky. NOAA's Space Weather Prediction Center publishes the planetary K index as JSON, but a different
            shape: a list of lists. The first row is the column names, then one row every three hours, newest last, and every value
            is text (so <code>parseFloat</code> turns it into a number). Neurosonde plots this under its space weather panel.</p>
            <p><code>list[list.length - 1]</code> is the last item of a list.</p>`,
          task: `Print the newest Kp as a number, and what lesson 1's words would call it.`,
          code: `function field(k) {\n  if (k < 2) return 'quiet'\n  if (k < 4) return 'unsettled'\n  if (k < 5) return 'active'\n  return 'storm'\n}\n\nlet r = await fetch('https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json')\nlet rows = await r.json()\nprint(rows[0])          // the column names\n// your turn: the last row's Kp (column 1), as a number, and field( ) of it\n`,
          check: r => (stopped(r) || (!r.fetched.some(u => /k-index/.test(u)) ? 'Keep the fetch.' : nums(r).includes(4.67) && said(r, 'active') ? true : 'Print parseFloat of the last row\'s Kp (4.67), and field( ) of it.')),
          hints: ['<code>let kp = parseFloat(rows[rows.length - 1][1])</code>', '<code>print(kp, field(kp))</code>'],
          solution: `function field(k) {\n  if (k < 2) return 'quiet'\n  if (k < 4) return 'unsettled'\n  if (k < 5) return 'active'\n  return 'storm'\n}\n\nlet r = await fetch('https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json')\nlet rows = await r.json()\nprint(rows[0])          // the column names\nlet kp = parseFloat(rows[rows.length - 1][1])\nprint(kp, field(kp))\n`,
        },
      ],
      outro: `fetch, await, JSON, map: the whole of Neurosonde's weather → parameters, in a few lines. The sky can play your patch now.`,
    },

    // ------------------------------------------------------------------ 9
    {
      id: 'decode', title: 'tones and bits: SAME', minutes: 20, bench: 'radio',
      blurb: 'the Goertzel algorithm, the 1050 Hz alarm (in JS and C), AFSK at 520.83 baud, a weather alert header',
      steps: [
        {
          say: `<p>NOAA Weather Radio sends warnings as sound, and Neurosonde decodes them. The first tool is the <b>Goertzel
            algorithm</b>: one DFT bin, but cheap. Instead of a cosine and a sine every sample, it keeps two numbers (s1, s2)
            and does one multiply:</p>
            <pre>s0 = x[n] + c · s1 − s2        c = 2·cos(2π · hz / rate)
s2 = s1,  s1 = s0</pre>
            <p>At the end, <code>s1² + s2² − c·s1·s2</code> is the power at that frequency. Telephones used it to hear the
            touch-tone keys; Neurosonde's alarm detector runs one per 50 ms.</p>`,
          task: `Finish <code>goertzel(x, hz, rate)</code>: give back <code>2 * Math.sqrt(power) / x.length</code> (a sine of amplitude A gives about A).`,
          code: `function goertzel(x, hz, rate) {\n  let c = 2 * Math.cos(2 * Math.PI * hz / rate)\n  let s1 = 0, s2 = 0\n  for (let n = 0; n < x.length; n++) {\n    // your turn: s0, then move s1 into s2 and s0 into s1\n  }\n  let power = s1 * s1 + s2 * s2 - c * s1 * s2\n  return 2 * Math.sqrt(Math.max(0, power)) / x.length\n}\n\nlet x = station('alarm').slice(48000, 48000 + 2400)    // 50 ms, during the alarm\nprint(goertzel(x, 1050, 48000).toFixed(3), goertzel(x, 900, 48000).toFixed(3))\n`,
          check: r => {
            const t = rf.alarm(48000, 1.2, 0, 1).slice(0, 2400);
            for (const f of [1050, 900, 2083.3]) {
              const a = call(r, 'goertzel', t, f, 48000);
              if (a.why) return a.why;
              const want = rf.goertzel(t, f, 48000);
              if (!(Math.abs(a.v - want) < 0.01)) return `At ${f} Hz I expected ${want.toFixed(3)}; yours gave ${a.v}.`;
            }
            return true;
          },
          hints: ['<code>let s0 = x[n] + c * s1 - s2\n    s2 = s1\n    s1 = s0</code>'],
          solution: GOERTZEL_DONE + `\nlet x = station('alarm').slice(48000, 48000 + 2400)    // 50 ms, during the alarm\nprint(goertzel(x, 1050, 48000).toFixed(3), goertzel(x, 900, 48000).toFixed(3))\n`,
        },
        {
          say: `<p>Before a serious warning, the station sounds the <b>warning alarm</b>: a steady 1050 Hz tone for 8 to 10 seconds
            (weather-alert radios wake up for it). <code>station('alarm')</code> is three seconds of the weather radio with the
            tone somewhere in it.</p>
            <p>Cut it into 50 ms blocks, ask Goertzel about 1050 Hz in each, and say when it turns on and off.</p>`,
          task: `Print the time (in seconds) the tone starts and the time it stops.`,
          code: GOERTZEL_DONE + `\nlet x = station('alarm')\nlet block = 2400                  // 50 ms at 48000\nlet was = false\nfor (let b = 0; b * block < x.length; b++) {\n  let a = goertzel(x.slice(b * block, (b + 1) * block), 1050, 48000)\n  let on = a > 0.1\n  // your turn: print when it goes on, and when it goes off (b * block / 48000 seconds)\n  was = on\n}\n`,
          check: r => (stopped(r) || (nums(r).some(v => near(v, 1, 0.06)) && nums(r).some(v => near(v, 2, 0.06)) ? true : `I'm looking for the tone's start (about 1.0 s) and end (about 2.0 s); you printed ${nums(r).join(', ') || 'nothing'}.`)),
          hints: ['<code>if (on &amp;&amp; !was) print(\'on at\', b * block / 48000)</code> (<code>!</code> means not, <code>&amp;&amp;</code> means and)', 'and <code>if (!on &amp;&amp; was) print(\'off at\', b * block / 48000)</code>'],
          solution: GOERTZEL_DONE + `\nlet x = station('alarm')\nlet block = 2400                  // 50 ms at 48000\nlet was = false\nfor (let b = 0; b * block < x.length; b++) {\n  let a = goertzel(x.slice(b * block, (b + 1) * block), 1050, 48000)\n  let on = a > 0.1\n  if (on && !was) print('on at', b * block / 48000)\n  if (!on && was) print('off at', b * block / 48000)\n  was = on\n}\n`,
        },
        {
          bench: 'c', lang: 'c', mode: 'main',
          say: `<p>The same detector in C, the way it would sit on a module watching a radio all day. Goertzel is the right shape for
            small chips: two numbers of state, one multiply and two adds per sample. <code>alarm_signal(n)</code> in radio.h gives sample n.</p>
            <p><code>printf("%.2f", x)</code> prints a number with two decimals; <code>\\n</code> ends the line.</p>`,
          task: `Fill in the Goertzel step, then print when the tone goes off.`,
          code: C_ALARM_START,
          check: r => {
            if (r.stage === 'compile') return 'It didn\'t compile yet: the console and the red line say why.';
            if (r.error) return r.error;
            const n = numbers(r.stdout);
            if (!n.some(v => near(v, 1, 0.06))) return 'No "tone on" near 1.0 s yet: is s0 = alarm_signal(n) + c * s1 - s2?';
            return n.some(v => near(v, 2, 0.06)) ? true : 'Now print when it goes off: <code>if (!on &amp;&amp; was)</code>.';
          },
          hints: ['<code>float s0 = alarm_signal(n) + c * s1 - s2;</code>', '<code>if (!on &amp;&amp; was) printf("tone off at %.2f s\\n", (float)(b * block) / SR);</code>'],
          solution: C_ALARM_DONE,
        },
        {
          say: `<p>The warning itself comes first, as data: <b>SAME</b> (Specific Area Message Encoding). It's
            <b>AFSK</b>, audio frequency-shift keying: a 1 is sent as one tone (the <b>mark</b>, 2083.3 Hz), a 0 as another
            (the <b>space</b>, 1562.5 Hz), at <b>520.83 baud</b>. Baud is symbols a second, so each bit lasts 1/520.83 s:
            92.16 samples at 48000.</p>
            <p>To read a bit, Goertzel both tones over that bit's samples and see which is stronger. (This recording starts exactly on
            the first bit. A real decoder, like Neurosonde's, has to find the bit edges itself with a small clock that nudges itself
            onto the changes: a DPLL.)</p>`,
          task: `Finish <code>bits(x, rate)</code>: one 0 or 1 per bit.`,
          code: GOERTZEL_DONE + `\nfunction bits(x, rate) {\n  let per = rate / 520.83          // samples in one bit (not a whole number!)\n  let out = []\n  for (let b = 0; (b + 1) * per <= x.length; b++) {\n    let piece = x.slice(Math.floor(b * per), Math.floor((b + 1) * per))\n    // your turn: push 1 if mark (2083.3 Hz) is stronger than space (1562.5 Hz), else 0\n  }\n  return out\n}\n\nlet x = station('same')\nprint(bits(x, 48000).slice(0, 32).join(''))\n`,
          check: r => {
            const x = rf.afsk([0x41, 0x0f, 0xf0, 0x5a, 0x33], 48000, 2);
            const a = call(r, 'bits', x, 48000);
            if (a.why) return a.why;
            const want = rf.afskBits(x);
            if (!Array.isArray(a.v) || Math.abs(a.v.length - want.length) > 1) return `${want.length} bits went in; yours gave back ${Array.isArray(a.v) ? a.v.length : 'no list'}.`;
            const wrong = want.filter((v, k) => a.v[k] !== v).length;
            return wrong === 0 ? true : `${wrong} of ${want.length} bits are wrong: 1 when goertzel at 2083.3 beats goertzel at 1562.5.`;
          },
          hints: ['<code>out.push(goertzel(piece, 2083.3, rate) &gt; goertzel(piece, 1562.5, rate) ? 1 : 0)</code> (<code>a ? b : c</code> means "if a then b, else c")'],
          solution: GOERTZEL_DONE + `\nfunction bits(x, rate) {\n  let per = rate / 520.83          // samples in one bit (not a whole number!)\n  let out = []\n  for (let b = 0; (b + 1) * per <= x.length; b++) {\n    let piece = x.slice(Math.floor(b * per), Math.floor((b + 1) * per))\n    out.push(goertzel(piece, 2083.3, rate) > goertzel(piece, 1562.5, rate) ? 1 : 0)\n  }\n  return out\n}\n\nlet x = station('same')\nprint(bits(x, 48000).slice(0, 32).join(''))\n`,
        },
        {
          say: `<p>Eight bits make a byte, sent <b>least significant bit first</b>: the first bit is worth 1, the next 2, then 4, 8, 16,
            32, 64, 128. <code>v | (bit &lt;&lt; b)</code> puts a bit in place b (<code>&lt;&lt;</code> shifts it left b places,
            <code>|</code> joins bits).</p>
            <p>A burst starts with 16 bytes of <code>0xAB</code> (171, which is 10101011: a pattern to lock onto), then the header in
            plain letters. <code>String.fromCharCode</code> turns byte numbers into letters.</p>`,
          task: `Finish <code>bytes(list)</code>, drop the 0xAB preamble, and print the header text.`,
          code: `function bytes(list) {\n  let out = []\n  for (let k = 0; k + 8 <= list.length; k += 8) {\n    let v = 0\n    // your turn: for b from 0 to 7, v = v | (list[k + b] << b)\n    out.push(v)\n  }\n  return out\n}\n\nlet b = bytes(rf.afskBits(station('same')))\nlet text = String.fromCharCode(...b.filter(v => v !== 0xAB))\nprint(text)\n`,
          check: r => {
            const bitsIn = rf.afskBits(rf.afsk('Hi 73', 48000, 1));
            const a = call(r, 'bytes', bitsIn);
            if (a.why) return a.why;
            const want = rf.toBytes(bitsIn);
            if (!Array.isArray(a.v) || a.v.join(',') !== want.join(',')) return `Those bits should make ${want.join(', ')}; yours made ${Array.isArray(a.v) ? a.v.join(', ') : 'no list'}.`;
            return said(r, 'ZCZC-WXR-TOR') ? true : 'Now print the header text.';
          },
          hints: ['<code>for (let b = 0; b &lt; 8; b++) v = v | (list[k + b] &lt;&lt; b)</code>'],
          solution: `function bytes(list) {\n  let out = []\n  for (let k = 0; k + 8 <= list.length; k += 8) {\n    let v = 0\n    for (let b = 0; b < 8; b++) v = v | (list[k + b] << b)\n    out.push(v)\n  }\n  return out\n}\n\nlet b = bytes(rf.afskBits(station('same')))\nlet text = String.fromCharCode(...b.filter(v => v !== 0xAB))\nprint(text)\n`,
        },
        {
          say: `<p>Read it like Neurosonde does:</p>
            <pre>ZCZC-WXR-TOR-011001-011003+0030-3341705-KLWX/NWS-</pre>
            <ul><li><b>ZCZC</b>: a header starts here</li>
            <li><b>WXR</b>: from the National Weather Service</li>
            <li><b>TOR</b>: Tornado Warning (the third letter W is a warning, A a watch, S a statement)</li>
            <li><b>011001</b>, <b>011003</b>: where: part of area (0 = all), state 11, county 001 (District of Columbia)...</li>
            <li><b>+0030</b>: good for 30 minutes</li>
            <li><b>3341705</b>: issued on day 334 of the year at 17:05 UTC</li>
            <li><b>KLWX/NWS</b>: the station that sent it (the Sterling, Virginia office)</li></ul>
            <p>It's sent three times; Neurosonde takes a 2-of-3 vote on every character. Then (maybe) the 1050 Hz alarm, the voice,
            and <b>NNNN</b> three times: end of message. Parsing a header into its parts is one of the puzzles.</p>`,
          quiz: { q: 'A header reads <code>ZCZC-WXR-SVA-...</code>. What kind of message is it?',
            options: ['a warning: it\'s happening', 'a watch: conditions are right for it', 'a test'], answer: 1,
            why: 'Yes: SVA is a Severe Thunderstorm Watch. SVR would be the warning.' },
        },
      ],
      outro: `Goertzel, bits, bytes, a header: you can read the warnings a weather radio sings. That's Same.h.`,
    },
    ...deepLessons,
  ],

  playground: { bench: 'radio', lang: 'radio', file: 'receiver.js',
    about: `<p>A whole receiver in a page. Everything from the lessons is here: <code>band</code>, <code>station</code>,
      <code>spectrum</code>, <code>waterfall</code>, <code>constellation</code>, <code>scope</code>, <code>listen</code>,
      <code>drone</code>, <code>fft</code>, <code>kiwi</code>, <code>sleep</code>, <code>fetch</code>, and the ready-made
      parts in <code>rf</code> (mix, lowpass, decimate, am, usb, lsb, fm, agc, squelch, blank, welch, goertzel...).</p>
      <p>Tick <i>live internet</i> on the right and <code>fetch</code> talks to the real Open-Meteo and NOAA, and
      <code>kiwi('ws://...')</code> to a real KiwiSDR (find one at rx.kiwisdr.com; port 8073, path /&lt;time&gt;/SND).</p>`,
    starter: J`// a receiver: change the dial and the mode, run again
let dial = 7110      // kHz. try 7094 usb,
let mode = 'am'      // 7121 fm, 7085 cw

let b = band(2)
let x = rf.mix(b, (dial - b.center) * 1000)
x = rf.decimate(rf.lowpass(x, 5000), 4)
waterfall(b)
spectrum(x)
constellation(x)

let hear = { am: rf.am, usb: rf.usb, lsb: rf.lsb, fm: rf.fm }
let sound = hear[mode] ? hear[mode](x) : x.i
sound = rf.agc(sound, x.rate)
scope(sound)
listen(sound)

// the weather as a drone (tick "live internet"
// for today's real weather):
// let r = await fetch('https://api.open-meteo.com/v1/forecast' +
//   '?latitude=52.37&longitude=4.90' +
//   '&current=temperature_2m,relative_humidity_2m,wind_speed_10m')
// let w = (await r.json()).current
// drone({
//   hz: rf.map(w.temperature_2m, -10, 35, 110, 880),
//   wobble: rf.map(w.wind_speed_10m, 0, 60, 0.2, 12),
//   hiss: rf.map(w.relative_humidity_2m, 0, 100, 0, 0.6),
// })

// a SAME header, decoded:
// let bytes = rf.toBytes(rf.afskBits(station('same')))
// print(String.fromCharCode(...bytes.filter(v => v !== 0xAB)))
` },

  puzzles: [
    { id: 'radio-lsb', title: 'the other side', bench: 'radio', lang: 'radio',
      say: '<p>Hams on 40 metres talk on the <b>lower</b> sideband. Hear it, and not its upper neighbour.</p>',
      task: 'Write <code>lsb(s)</code>: the sound from −3 kHz to 0, as a list with its rate.',
      code: `function lsb(s) {\n  \n}\n`,
      check: r => {
        const { sig } = rf.testSSB(12000, 0.5, [700], [1300]);
        const a = call(r, 'lsb', sig);
        if (a.why) return a.why;
        if (!isList(a.v)) return 'Give back a list of numbers.';
        const want = gz(a.v, 12000, 1300, 600, a.v.length - 600), leak = gz(a.v, 12000, 700, 600, a.v.length - 600);
        if (want < 0.15) return 'The lower sideband (a 1300 Hz test tone) didn\'t come through.';
        return leak < 0.05 ? true : 'The upper sideband leaks in: filter after moving −1500 Hz to the middle.';
      },
      hints: ['Like usb, mirrored: mix by −1500, lowpass 1500, mix by +1500, keep .i.'],
      solution: `function lsb(s) {\n  let x = rf.mix(rf.lowpass(rf.mix(s, -1500), 1500), 1500)\n  let out = x.i\n  out.rate = s.rate\n  return out\n}\n` },
    { id: 'radio-morse', title: 'CQ CQ', bench: 'radio', lang: 'radio',
      say: '<p>A CW station is a carrier switched on and off. A <b>dot</b> is one unit on, a <b>dash</b> three; inside a letter the gaps are one unit, between letters three, between words seven. <code>rf.MORSE</code> is the table (<code>rf.MORSE.C</code> is <code>\'-.-.\'</code>). Try it on <code>station(\'cw\')</code>.</p>',
      task: 'Write <code>morse(s)</code>: IQ in, text out (capital letters, one space between words).',
      code: `function morse(s) {\n  // the arrow lengths say on or off; count how long each on and off lasts\n  \n}\n\nprint(morse(station('cw')))\n`,
      check: r => {
        for (const text of ['SOS TEST', 'WIREWOOD 73']) {
          const a = call(r, 'morse', rf.cwIQ(text));
          if (a.why) return a.why;
          if (String(a.v).trim() !== text) return `That station sent "${text}"; yours read "${a.v}".`;
        }
        return true;
      },
      hints: ['Lengths above half the loudest are "on". Walk through them and collect runs: [on?, how many samples].', 'The shortest "on" run is one unit. On runs under 2 units are dots; off runs of 2 or more end a letter, 5 or more a word.', 'Turn the table round to look codes up: <code>Object.fromEntries(Object.entries(rf.MORSE).map(([k, v]) =&gt; [v, k]))</code>.'],
      solution: `function morse(s) {\n  let len = rf.smooth(Float32Array.from(s.i, (v, k) => Math.hypot(v, s.q[k])), 48)   // 4 ms: no flicker at the edges\n  let top = 0\n  for (let v of len) top = Math.max(top, v)\n  let runs = []\n  let on = len[0] > top / 2, count = 0\n  for (let v of len) {\n    let o = v > top / 2\n    if (o === on) count++\n    else {\n      runs.push([on, count])\n      on = o\n      count = 1\n    }\n  }\n  runs.push([on, count])\n  let unit = Math.min(...runs.filter(r => r[0]).map(r => r[1]))\n  let table = Object.fromEntries(Object.entries(rf.MORSE).map(([k, v]) => [v, k]))\n  let text = '', letter = ''\n  for (let [o, n] of runs) {\n    let u = n / unit\n    if (o) letter += u < 2 ? '.' : '-'\n    else if (u >= 2) {\n      if (letter) text += table[letter] || '?'\n      letter = ''\n      if (u >= 5) text += ' '\n    }\n  }\n  if (letter) text += table[letter] || '?'\n  return text.trim()\n}\n\nprint(morse(station('cw')))\n` },
    { id: 'radio-header', title: 'read the warning', bench: 'radio', lang: 'radio',
      say: '<p>Split a SAME header into its parts: <code>ZCZC-ORG-EEE-PSSCCC-PSSCCC+TTTT-JJJHHMM-LLLLLLLL-</code>. There can be one place code or up to 31.</p>',
      task: 'Write <code>parseSame(text)</code> giving <code>{ org, event, areas: [...], purge, issued, station }</code>.',
      code: `function parseSame(text) {\n  \n}\n\nprint(parseSame('ZCZC-WXR-TOR-011001-011003+0030-3341705-KLWX/NWS-'))\n`,
      check: r => {
        for (const h of ['ZCZC-WXR-TOR-011001-011003+0030-3341705-KLWX/NWS-', 'ZCZC-CIV-EVI-024031+0600-0011200-MDCOUNTY-', 'ZCZC-WXR-SVA-051059-051107-051153-011001+0400-1821930-KLWX/NWS-']) {
          const a = call(r, 'parseSame', h);
          if (a.why) return a.why;
          const want = rf.parseSame(h), o = a.v || {};
          for (const k of ['org', 'event', 'purge', 'issued', 'station']) if (o[k] !== want[k]) return `For ${h} the ${k} is "${want[k]}"; yours is ${JSON.stringify(o[k])}.`;
          if (!Array.isArray(o.areas) || o.areas.join(',') !== want.areas.join(',')) return `For ${h} the areas are ${want.areas.join(', ')}; yours ${JSON.stringify(o.areas)}.`;
        }
        return true;
      },
      hints: ['Split at the <code>+</code> first: the left side is ZCZC, org, event and the areas (split by -); the right side is purge, issued, station.'],
      solution: `function parseSame(text) {\n  let [left, right] = text.split('+')\n  let a = left.split('-')\n  let b = right.split('-')\n  return { org: a[1], event: a[2], areas: a.slice(3), purge: b[0], issued: b[1], station: b[2] }\n}\n\nprint(parseSame('ZCZC-WXR-TOR-011001-011003+0030-3341705-KLWX/NWS-'))\n` },
    { id: 'radio-gains', title: 'how much of each', bench: 'radio', lang: 'radio',
      say: '<p>Matching pursuit again, but now say how much of each atom you took: the shortwave engine needs the gains to set each receiver\'s level. <code>rf.pursuitData(seed)</code> gives atoms and a target.</p>',
      task: 'Write <code>pursueGains(target, atoms, k)</code>: a list of <code>{ index, gain }</code> in the order picked.',
      code: `function pursueGains(target, atoms, k) {\n  \n}\n\nlet d = rf.pursuitData(4)\nprint(pursueGains(d.target, d.atoms, 3))\n`,
      check: r => {
        for (const seed of [4, 7]) {
          const d = rf.pursuitData(seed);
          const a = call(r, 'pursueGains', d.target, d.atoms, 3);
          if (a.why) return a.why;
          const want = rf.pursuit(d.target, d.atoms, 3).picks;
          if (!Array.isArray(a.v) || a.v.length !== 3) return 'Give back a list of three { index, gain }.';
          for (let k = 0; k < 3; k++) {
            if (a.v[k].index !== want[k].index) return `Pick ${k + 1} should be atom ${want[k].index}; yours is ${a.v[k].index}.`;
            if (!(Math.abs(a.v[k].gain - want[k].gain) < 0.02)) return `Atom ${want[k].index}'s gain should be about ${want[k].gain.toFixed(2)}; yours is ${a.v[k].gain}.`;
          }
        }
        return true;
      },
      hints: ['Score: dot(res, a) / √dot(a, a). Gain: max(0, dot(res, a) / dot(a, a)). Then res = max(0, res − gain · a).'],
      solution: `function dot(a, b) {\n  let s = 0\n  for (let x = 0; x < a.length; x++) s += a[x] * b[x]\n  return s\n}\n\nfunction pursueGains(target, atoms, k) {\n  let res = target.slice()\n  let picks = []\n  for (let t = 0; t < k; t++) {\n    let best = -1, score = -Infinity\n    for (let j = 0; j < atoms.length; j++) {\n      if (picks.some(p => p.index === j)) continue\n      let s = dot(res, atoms[j]) / Math.sqrt(dot(atoms[j], atoms[j]))\n      if (s > score) { score = s; best = j }\n    }\n    let a = atoms[best]\n    let g = Math.max(0, dot(res, a) / dot(a, a))\n    for (let x = 0; x < res.length; x++) res[x] = Math.max(0, res[x] - g * a[x])\n    picks.push({ index: best, gain: g })\n  }\n  return picks\n}\n\nlet d = rf.pursuitData(4)\nprint(pursueGains(d.target, d.atoms, 3))\n` },
    { id: 'radio-fm-c', title: 'FM in C', bench: 'c', lang: 'c', mode: 'audio', seconds: 2,
      say: '<p>The FM demodulator, sample by sample in C. <code>station_fm(n, &amp;i, &amp;q)</code> from radio.h plays 440 Hz for a second, then 660 Hz.</p>',
      task: 'Make <code>turn</code> the angle the arrow turned since the last sample.',
      code: C_FM_START,
      check: r => {
        const w = heardC(r); if (w) return w;
        const s = r.samples, sr = r.sr;
        if (measure(s, sr).rms < 0.02) return 'Silent so far: compute re, im, and atan2f(im, re).';
        const a = gz(s, sr, 440, 0.1 * sr, 0.9 * sr), b = gz(s, sr, 660, 1.1 * sr, 1.9 * sr);
        return a > 0.1 && b > 0.1 ? true : 'I don\'t hear 440 Hz then 660 Hz yet.';
      },
      hints: ['<code>float re = i * pi_ + q * pq, im = q * pi_ - i * pq;</code>', '<code>float turn = atan2f(im, re);</code>'],
      solution: C_FM_DONE },
    reassemble,
  ],

  tests: [
    ...netTests,
    { name: 'the bench runs code, draws and hands back functions', run: async ww => {
      const el = document.createElement('div'); const b = radioBench(el, ww, {});
      const r = await b.run('function twice(x) {\n  return x * 2\n}\nlet b = band(0.1)\nspectrum(b)\nprint(twice(21))');
      b.destroy();
      return r.ok && r.output === '42' && r.fns.twice(2) === 4 && r.drawn.spectrum.rate === 48000 ? true : JSON.stringify([r.ok, r.output, r.error]);
    } },
    { name: 'errors point at the line', run: async ww => {
      const el = document.createElement('div'); const b = radioBench(el, ww, {});
      const r = await b.run('print(1)\nprint(2)\nprint(nope)');
      b.destroy();
      return !r.ok && r.line === 3 ? true : 'line ' + r.line + ': ' + r.error;
    } },
    { name: 'the pretend KiwiSDR answers and streams', run: async ww => {
      const el = document.createElement('div'); const b = radioBench(el, ww, {});
      const r = await b.run(KIWI_LISTEN_DONE);
      b.stop(); b.destroy();
      return r.ok && r.sockets[0].frames > 10 && r.heard.length === 1 ? true : JSON.stringify([r.error, r.sockets[0] && r.sockets[0].frames]);
    } },
    { name: 'fetch answers from the recording', run: async ww => {
      const el = document.createElement('div'); const b = radioBench(el, ww, {});
      const r = await b.run(`let r = await fetch('${OPEN_METEO}')\nlet w = await r.json()\nprint(w.current.wind_speed_10m)`);
      b.destroy();
      return r.ok && r.output === '31.7' ? true : r.error || r.output;
    } },
    { name: 'the dial knows its stations', run: async ww => {
      const el = document.createElement('div'); const seen = [];
      const b = dialBench(el, ww, { report: s => seen.push(s) });
      const r = await b.run('7094 usb'); b.load('7085 cw'); b.destroy();
      const x = receive(rf.bandIQ(7100, 48000, 0.5), 7110, 'am', 0.5);
      return r.right && seen[0].stationMode === 'cw' && dialState(7100, 'am').station === null && x.length > 1000 ? true : JSON.stringify([r, seen]);
    } },
    { name: 'declared names and the wrapper', run: async () => {
      const d = declared('function a() {}\nlet b = 1\n  let c = 2\nconst e = 3');
      return d.join(',') === 'a,b,e' && wrap('let x = 1').includes('return {x:') ? true : d.join(',');
    } },
  ],

  links: [['KiwiSDR receivers map', 'http://rx.kiwisdr.com/'], ["The Scientist and Engineer's Guide to DSP", 'https://www.dspguide.com/'],
    ['Open-Meteo API', 'https://open-meteo.com/en/docs'], ['NOAA SWPC: planetary K index', 'https://www.swpc.noaa.gov/products/planetary-k-index'],
    ['N0NBH solar data (hamqsl.com)', 'https://www.hamqsl.com/solar.html'], ['NOAA Weather Radio SAME', 'https://www.weather.gov/nwr/nwrsame'],
    ['The Goertzel algorithm', 'https://en.wikipedia.org/wiki/Goertzel_algorithm']],
};
