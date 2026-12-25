// er301: write your own units for the ER-301 (stolmine firmware 0.7.0-stolmine.9.7.0), from a
// frame of samples in JavaScript to a package installed from the SD card. The owner's own
// packages, Chloaelis and sürialeuis (~/chloe/ER301), are the worked examples.
import { toyBench, frameBench, objBench, unitBench, pkgBench, cpuBench, runObject, runUnits, checkSheet } from './benches.js';
import * as X from './examples.js';
import { measure, goertzel, near } from '../iron/clang.js';
import { runFrames, compileFrameCode, parseSheet, lit, topLit, connects, SR } from './sim.js';
import { deepLessons, deepPuzzles } from './lessons-deep.js';

const heard = r => (r.stage === 'compile' ? 'It didn\'t compile yet: the console and the red line say why.' : r.error ? r.error : r.samples ? null : 'No sound came back.');
const lintErr = r => { const e = (r.lint || []).find(l => l[2] === 'error'); return e ? `line ${e[0]}: ${e[1]}` : null; };
const seg = (r, a, b) => measure(r.samples, r.sr, a * r.sr, b * r.sr);
function brightness(r, a = 0, b = 2) {
  const s = r.samples, from = Math.floor(a * r.sr), to = Math.min(s.length, Math.floor(b * r.sr));
  let d = 0, e = 0;
  for (let i = from + 1; i < to; i++) { d += (s[i] - s[i - 1]) ** 2; e += s[i] ** 2; }
  return e > 0 ? Math.sqrt(d / e) : 0;
}
const ranLua = r => (r.unavailable ? null : r.error ? r.error : !r.mono ? 'The unit didn\'t load.' : null);
const ctl = (u, type) => u && Object.entries(u.controls).find(([, c]) => c.type === type);

const CPP = [
  [/\/\/.*/, 'c'], [/\/\*[\s\S]*?\*\//, 'c'], [/#\s*\w+.*/, 'm'], [/'(?:\\.|[^'\\])'|"(?:\\.|[^"\\])*"/, 's'],
  [/\b(?:int|long|float|double|char|void|unsigned|const|static|struct|class|public|private|protected|virtual|return|if|else|for|while|do|break|continue|sizeof|bool|auto|namespace|using|true|false|new|delete|inline|float32x4_t|uint32_t|int32_t)\b/, 'k'],
  [/\b(?:od::\w+|FRAMELENGTH|globalConfig|WHITE|BLACK|GRAY\d+)\b/, 'v'],
  [/\b(?:0x[0-9a-fA-F]+|\d+(?:\.\d+)?(?:e-?\d+)?f?)\b/, 'n'], [/[A-Za-z_][\w:]*(?=\s*\()/, 'f'], [/[{}()[\];,.]/, 'p']];
const SHEET = [
  [/^==>.*$/, 'm'], [/^--\s*package:.*$/, 'm'], [/--\[\[[\s\S]*?\]\]|--.*|\/\/.*/, 'c'], [/\/\*[\s\S]*?\*\//, 'c'], [/#\s*\w+.*/, 'm'], [/%\w+.*/, 'm'],
  [/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/, 's'],
  [/\b(?:local|function|end|then|if|else|elseif|return|for|do|in|nil|not|and|or|true|false|class|public|private|virtual|void|float|int|const|namespace|include|new)\b/, 'k'],
  [/\b(?:self|app|od::\w+|FRAMELENGTH|globalConfig|connect|tie)\b/, 'v'],
  [/\b\d+(?:\.\d+)?f?\b/, 'n'], [/[A-Za-z_][\w.:]*(?=\s*[({])/, 'f'], [/[{}()[\];,.]/, 'p']];

export default {
  id: 'er301', name: 'er-301 units', tagline: 'your own effects for the ER-301, from scratch', glyph: '301', color: '#c2c2c2', ink: '#0b0b0b', order: 11.5, hp: 8,
  lang: 'cpp',
  css: 'tracks/er301/style.css',
  about: `<p>The ER-301 is a sound computer: a 1 GHz ARM in a Eurorack panel, running chains of <b>units</b>.
    Every unit is two halves: a little <b>C++ object</b> that does the sound, 128 samples at a time, and a
    <b>Lua file</b> that says what the unit is made of and which faders it shows. A package zips the two
    together; the module's Package Manager installs it.</p>
    <p>You'll go from one frame of samples in JavaScript to C++ objects, the Lua side, real packages built
    with the firmware's own compiler, the emulator, and a .pkg for the SD card. Then delays, folders,
    followers, filters, speed (NEON), displays, and the units you made yourself: <b>Chloaelis</b> and
    <b>sürialeuis</b>. Everything here is for the stolmine firmware <b>0.7.0-stolmine.9.7.0</b>, the one on your module.</p>`,
  languages: {
    cpp: CPP,
    sheet: { rules: SHEET, words: ['connect', 'tie', 'self:addObject', 'self:addMonoBranch', 'app.ParameterAdapter()', 'GainBias', 'FRAMELENGTH', 'globalConfig.sampleRate', 'addInput', 'addOutput', 'addParameter', 'od::Inlet', 'od::Outlet', 'od::Parameter'], comment: '--' },
  },
  benches: { toy: toyBench, frame: frameBench, obj: objBench, unit: unitBench, pkg: pkgBench, cpu: cpuBench },

  lessons: [
    // ------------------------------------------------------------------ 1
    {
      id: 'unit', title: 'what a unit is', minutes: 8, bench: 'toy',
      blurb: 'chains, faders, sub-chains, the CPU meter; the two halves of a unit',
      steps: [
        {
          say: `<p>On the ER-301 sound flows through <b>chains</b>. Each of the four outputs (OUT1 to OUT4) has one:
            units in a row, left to right, the last one feeding the jack. A chain can be mono or stereo
            (OUT1 + OUT2 linked).</p>
            <p>A <b>unit</b> is a box in the chain: a Sine Osc, a Delay, a Ladder LPF, or one you'll write. It shows
            its controls on the screen, one above each of the six soft buttons. Most are <b>faders</b>: turn the knob
            under the screen to move them.</p>
            <p>On the right is a sketch of a chain: a Sine Osc, then your unit, a Gain.</p>`,
        },
        {
          say: `<p>A fader on the ER-301 is a number your unit's sound code reads: here, how loud.</p>`,
          task: `Move your Gain unit's <b>gain</b> fader to about <b>0.25</b>.`,
          check: r => (typeof r.gain === 'number' && near(r.gain, 0.25, 0.03) ? true : `gain is ${(+r.gain || 0).toFixed(2)}: move it to 0.25.`),
          solution: '{"gain":0.25}',
        },
        {
          say: `<p>Here's the ER-301's big idea. Every fader can have its own <b>sub-chain</b>: a little chain of units
            whose output is added to the fader. Put an LFO in the gain fader's sub-chain and the volume wobbles.
            Put an envelope in the cutoff's sub-chain and the filter opens with each note.</p>
            <p>So the fader is an <b>offset</b> (the ER-301 calls it the <i>bias</i>), the sub-chain is the
            <b>CV</b>, and each has a <i>gain</i> for how much. On the module you get there by pressing the fader's
            button (M) and then the sub-chain's.</p>`,
          task: `Give the gain fader a sub-chain (<b>+ sub-chain</b>), and watch OUT1 and the CPU meter.`,
          check: r => (r.sub ? true : 'Press + sub-chain under the gain fader.'),
          solution: '{"gain":0.5,"sub":true}',
        },
        {
          say: `<p>Under the screen, each unit is two halves:</p>
            <ul><li>an <b>object</b> in C++ (an <code>od::Object</code>): the sound. The audio thread calls its
            <code>process()</code> 375 times a second, each time with 128 samples. It has named
            <b>inlets</b>, <b>outlets</b> and <b>parameters</b>.</li>
            <li>a <b>unit</b> in Lua: which objects it's made of, how they're wired, which faders it shows. Lua
            runs on the user interface's thread, never in the sound.</li></ul>
            <p><b>SWIG</b> is the glue: a tool that reads your C++ headers and writes the code that lets Lua say
            <code>lib.Gain()</code> to make one of your objects.</p>`,
          quiz: { q: 'Where does the sound of a unit get made?',
            options: ['in its Lua file, every time the screen redraws', 'in its C++ object\'s process(), 128 samples at a time, on the audio thread', 'in SWIG'], answer: 1,
            why: 'Yes. Lua builds the unit and its controls; the C++ object makes the sound. SWIG only connects the two.' },
        },
        {
          say: `<p>One more ER-301 habit worth keeping from the start. A Eurorack module has CV <i>output</i> jacks.
            An ER-301 unit doesn't think that way: signals stay <b>inside</b> the module. A unit makes sound (or
            a control signal) that flows down its chain; anything that modulates a fader lives in that fader's
            sub-chain (or in a global chain the sub-chain picks up). The four OUT jacks are just the ends of the
            four chains.</p>`,
          quiz: { q: 'You write an envelope follower and want it to open another unit\'s filter. How does it get there?',
            options: ['give your unit a CV output jack', 'put your follower in the filter fader\'s sub-chain (it hears the sound there, or a global chain)', 'it can\'t'], answer: 1,
            why: 'That\'s it: modulation is a sub-chain, inside the module. That\'s how sürialeuis was designed too: no unit is built around a CV output.' },
        },
      ],
      outro: `Chains, units, faders, sub-chains: the whole ER-301 in four words. Now the sound half.`,
    },

    // ------------------------------------------------------------------ 2
    {
      id: 'frames', title: 'sound in frames of 128', minutes: 12, bench: 'frame', lang: 'js',
      blurb: 'process() in JavaScript first: a gain, a filter, memory between calls',
      steps: [
        {
          say: `<p>The ER-301 never works one sample at a time. It works in <b>frames</b>: 128 samples, about
            2.7 milliseconds of sound. 375 times a second the audio thread says to every object in every chain:
            "here are your 128 samples in, fill your 128 out".</p>
            <p>That's a function, and you know functions from JavaScript. Here <code>process(input, output, p)</code>
            gets two arrays of 128 numbers and <code>p</code>, your faders. Levels: <b>1.0 is 10 volts</b>, so the
            test sound peaks at 0.5 (5 V), like a real oscillator.</p>`,
          task: `Make it a gain: multiply every sample by <code>p.gain</code>.`,
          code: X.JS_PASS,
          check: r => (r.error ? r.error : near(r.sound.peak, 0.25, 0.02) ? true : `The loudest sample is ${r.sound.peak.toFixed(2)}: with gain 0.5 it should be 0.25.`),
          hints: ['output[i] = input[i] * p.gain;'],
          solution: X.JS_GAIN,
        },
        {
          say: `<p>A filter needs <b>memory</b>: the one-pole low-pass from plug and signal, <code>y += a * (x - y)</code>,
            remembers <code>y</code> from the sample before. Between two calls of <code>process</code> that memory
            has to live somewhere: here, in <code>state</code>, an object the bench keeps for you (in C++ it will
            be a member of your class).</p>
            <p>The amount <code>a</code> comes from the cutoff: <code>1 - e<sup>-2π·cutoff/48000</sup></code>. It only
            changes when the fader moves, and faders change once a frame, so work it out once, before the loop.</p>`,
          task: `Set <code>a</code> from <code>p.cutoff</code> and hear the noise turn into a rumble.`,
          code: X.JS_LP, input: 'noise',
          check: r => (r.error ? r.error : brightness(r) < 0.5 && r.sound.rms > 0.01 ? true : 'Still bright: const a = 1 - Math.exp(-2 * Math.PI * p.cutoff / 48000);'),
          hints: ['const a = 1 - Math.exp(-2 * Math.PI * p.cutoff / 48000);'],
          solution: X.JS_LP_DONE,
        },
        {
          say: `<p>This one keeps its memory in a <code>let</code> inside <code>process</code>. Run it and look: every
            128 samples the filter starts again from zero, 375 times a second. That's a buzz at 375 Hz that was never
            in the sound. Objects on the ER-301 keep their memory <b>in the object</b>, never inside process().</p>`,
          task: `Move <code>y</code> into <code>state</code> so it lasts from one frame to the next.`,
          code: X.JS_FORGET, input: 'saw',
          check: r => {
            if (r.error) return r.error;
            const ref = runFrames(compileFrameCode(X.JS_REMEMBER).process, { input: 'saw', params: r.params, seconds: 2 }).samples;
            let d = 0;
            for (let i = 0; i < ref.length; i++) d = Math.max(d, Math.abs(ref[i] - r.samples[i]));
            return d < 1e-4 ? true : 'It still starts again at each frame: keep y in state (state.y), and set it to 0 only the first time.';
          },
          hints: ['if (state.y === undefined) state.y = 0;', 'state.y += a * (input[i] - state.y); output[i] = state.y;'],
          solution: X.JS_REMEMBER,
        },
        {
          quiz: { q: 'At 48 kHz a frame is 128 samples. How often does a fader\'s value reach process()?',
            options: ['48000 times a second', '375 times a second, once a frame', 'only when you let go of the knob'], answer: 1,
            why: '48000 / 128 = 375. Parameters are frame-rate. A sub-chain that needs to move faster than that (audio-rate FM, say) goes into an inlet instead: lesson 4.' },
        },
      ],
      outro: `process(input, output) once a frame, memory kept outside it. That's the shape of every ER-301 object.`,
    },

    // ------------------------------------------------------------------ 3
    {
      id: 'object', title: 'the same in C++: od::Object', minutes: 14, bench: 'obj', lang: 'cpp',
      blurb: 'inlets, outlets, parameters, process(); heard on the Mac',
      steps: [
        {
          say: `<p>Now the real shape. An ER-301 object is a C++ <b>class</b> that <b>derives</b> from
            <code>od::Object</code> (<code>: public od::Object</code>: "is a kind of"). It has:</p>
            <ul><li><code>od::Inlet mIn{"In"}</code> and <code>od::Outlet mOut{"Out"}</code>: ports with names (Lua finds them by name, like an HTML id);</li>
            <li>a <b>constructor</b> (the function named like the class) that hands each port to the firmware with <code>addInput</code> / <code>addOutput</code>;</li>
            <li><code>process()</code>: <code>mIn.buffer()</code> is the 128 samples in, <code>mOut.buffer()</code> the 128 out.
            <code>FRAMELENGTH</code> is 128.</li></ul>
            <p>Wirewood compiles it with clang on the Mac against stand-ins of the firmware's headers (same names, same calls)
            and plays a test sound through it, a frame at a time.</p>`,
          task: `Run it: a straight wire, sound in, sound out.`,
          code: X.OBJ_PASS,
          check: r => heard(r) || (r.rig.inputs.includes('In') && near(r.sound.peak, 0.5, 0.03) ? true : 'Keep the In inlet and pass the sound through.'),
          solution: X.OBJ_PASS,
        },
        {
          say: `<p>A <b>parameter</b> is a fader's value inside the object: <code>od::Parameter mGain{"Gain", 0.5f}</code>,
            handed over with <code>addParameter(mGain)</code>, read with <code>mGain.value()</code>. The <code>f</code> on
            <code>0.5f</code> means float: the ER-301 thinks in floats.</p>
            <p>The rig sets your Gain to 0.25 before it starts, by name, the way the Lua side will.</p>`,
          task: `Add a parameter called <code>"Gain"</code> and multiply by it.`,
          code: X.OBJ_GAIN_START, rig: { set: { Gain: 0.25 } },
          check: r => {
            if (r.rig && r.rig.complaints.length) return 'The rig wants a parameter called "Gain": od::Parameter mGain{"Gain", 0.5f}; and addParameter(mGain) in the constructor.';
            return heard(r) || (near(r.sound.peak, 0.125, 0.01) ? true : `Loudest ${r.sound.peak.toFixed(3)}: with Gain at 0.25 it should be 0.125.`);
          },
          hints: ['od::Parameter mGain{"Gain", 0.5f};  next to the ports', 'addParameter(mGain); in the constructor', 'float g = mGain.value(); before the loop, out[i] = in[i] * g; inside'],
          solution: X.OBJ_GAIN,
        },
        {
          say: `<p>The filter, in C++. Its memory <code>mY</code> is a <b>member</b>: a variable that belongs to the object and
            lasts as long as it does (your JavaScript <code>state.y</code>). <code>expf</code> is e to the power, from
            <code>&lt;math.h&gt;</code>: the firmware lets packages call it. <code>globalConfig.sampleRate</code> is 48000
            (or 96000, if you set the module that way).</p>`,
          task: `Work out <code>a</code> from <code>mCutoff.value()</code>.`,
          code: X.OBJ_SMOOTH, rig: { input: 'noise' },
          check: r => heard(r) || (brightness(r) < 0.5 && r.sound.rms > 0.01 ? true : 'Still bright: float a = 1.0f - expf(-6.2831853f * mCutoff.value() / globalConfig.sampleRate);'),
          hints: ['float a = 1.0f - expf(-6.2831853f * mCutoff.value() / globalConfig.sampleRate);'],
          solution: X.OBJ_SMOOTH_DONE,
        },
        {
          say: `<p>Two lines you'll see in every package. <code>#ifndef SWIGLUA</code> … <code>#endif</code> hides what's
            between them from SWIG: SWIG reads your header to make the Lua side, and Lua only needs the class and its
            constructor (and any methods you want to call from Lua). <code>process()</code> and the ports stay C++'s business.</p>
            <p>And <code>process()</code> is written <b>inside</b> the class, never as <code>Smooth::process()</code> in a .cpp.
            A package class that derives from a firmware class must keep its <code>virtual</code> functions inline:
            otherwise its table of virtual functions comes out laid out in a way the firmware on the module can't use
            (stolmine's habitat guide; Chloaelis and sürialeuis follow it: their Units.h is all inline).</p>`,
          quiz: { q: 'Why is process() written inside the class in an ER-301 package?',
            options: ['it\'s faster to type', 'virtual functions of a package class must be inline, or the module can\'t call them properly', 'SWIG needs to read it'], answer: 1,
            why: 'Right. And SWIG doesn\'t even see it: it\'s inside #ifndef SWIGLUA.' },
        },
      ],
      outro: `A real ER-301 object: ports with names, a constructor, process(), members for memory.`,
    },

    // ------------------------------------------------------------------ 4
    {
      id: 'lua', title: 'the Lua half: a unit', minutes: 16, bench: 'unit', lang: 'lua',
      blurb: 'objects and wires, a fader with a sub-chain, stereo, options, a gate',
      steps: [
        {
          say: `<p>The unit file is Lua (the lua module taught you its shape). The ER-301 runs it when you load the unit:</p>
            <ul><li><code>Gain:init(args)</code>: its title and a two-letter mnemonic;</li>
            <li><code>Gain:onLoadGraph(channelCount)</code>: make objects with <code>self:addObject(name, lib.Gain())</code>
            and wire them with <code>connect(from, "outlet", to, "inlet")</code>. The unit itself is <code>self</code>: its
            inputs are <code>In1</code> (and <code>In2</code> in stereo), its outputs <code>Out1</code>, <code>Out2</code>;</li>
            <li><code>Gain:onLoadViews(objects, branches)</code>: the controls on screen.</li></ul>
            <p>The object here is a <code>Gain</code> with inlets <code>In</code>, <code>Mute</code>, outlet <code>Out</code>,
            parameter <code>Gain</code> and option <code>Curve</code>. Wirewood runs your file in a stand-in of the firmware's Lua side.</p>`,
          task: `Wire it: the unit's <code>In1</code> into op's <code>"In"</code>, op's <code>"Out"</code> to <code>Out1</code>.`,
          code: X.LUA_WIRE, file: 'Gain.lua', header: X.GAIN_H,
          check: r => ranLua(r) || (r.unavailable ? true : connects(r.mono, 'self', 'In1', 'op', 'In') && connects(r.mono, 'op', 'Out', 'self', 'Out1') ? true : 'connect(self, "In1", op, "In") and connect(op, "Out", self, "Out1")'),
          hints: ['connect(self, "In1", op, "In")', 'connect(op, "Out", self, "Out1")'],
          solution: X.LUA_WIRED,
        },
        {
          say: `<p>A fader with a sub-chain takes three things in the graph, the way Chloaelis' <code>Kit.param</code> does it:</p>
            <ol><li>an <code>app.ParameterAdapter()</code>: it adds the sub-chain's CV (times its gain) to the fader's value (its <b>Bias</b>);</li>
            <li><code>tie(op, "Gain", level, "Out")</code>: op's Gain parameter now follows the adapter's result;</li>
            <li><code>self:addMonoBranch("level", level, "In", level, "Out")</code>: the sub-chain, feeding the adapter's input.</li></ol>
            <p>Then in onLoadViews a <code>GainBias</code> control shows it: the fader is the bias, the M button opens the
            sub-chain and its gain. List it in the <code>expanded</code> view so it's on screen.</p>`,
          task: `Give the unit a <b>level</b> fader with a sub-chain (the four numbered comments).`,
          code: X.LUA_FADER_START, file: 'Gain.lua', header: X.GAIN_H,
          check: r => {
            if (ranLua(r)) return ranLua(r);
            if (r.unavailable) return true;
            const u = r.mono;
            if (!u.ties.some(t => t[0] === 'op' && t[1] === 'Gain')) return 'tie(op, "Gain", level, "Out"): op\'s Gain should follow the adapter.';
            if (!Object.keys(u.branches).length) return 'Add the sub-chain: self:addMonoBranch("level", level, "In", level, "Out")';
            const g = ctl(u, 'GainBias');
            if (!g) return 'Add controls.level = GainBias { ... } in onLoadViews.';
            if (!(u.views.expanded || []).includes(g[0])) return `List "${g[0]}" in the expanded view: { expanded = { "${g[0]}" }, collapsed = {} }`;
            return true;
          },
          hints: ['local level = self:addObject("level", app.ParameterAdapter())  then  level:hardSet("Bias", 0.5)', 'tie(op, "Gain", level, "Out")', 'controls.level = GainBias { button = "level", description = "Level", branch = branches.level, gainbias = objects.level, range = objects.level, biasMap = app.LinearDialMap(0, 1), initialBias = 0.5 }'],
          solution: X.LUA_FADER,
        },
        {
          say: `<p>In a stereo chain <code>channelCount</code> is 2 and the unit has <code>In2</code> and <code>Out2</code> too.
            The tutorial's units make a second object for the right side; Chloaelis' objects take both sides at once
            (cheaper with NEON). Either way, one fader should drive both.</p>`,
          task: `When <code>channelCount > 1</code>, add <code>op2</code> for In2 → Out2, its Gain tied to the same adapter.`,
          code: X.LUA_FADER, file: 'Gain.lua', header: X.GAIN_H,
          check: r => {
            if (ranLua(r)) return ranLua(r);
            if (r.unavailable) return true;
            const s = r.stereo;
            if (!s) return 'The stereo unit didn\'t load.';
            if (!s.connections.some(c => c[0] === 'self' && c[1] === 'In2')) return 'In a stereo chain, connect(self, "In2", op2, "In").';
            if (!s.connections.some(c => c[2] === 'self' && c[3] === 'Out2')) return 'And connect(op2, "Out", self, "Out2").';
            return s.ties.length >= 2 ? true : 'Tie op2\'s Gain to the adapter too: tie(op2, "Gain", level, "Out")';
          },
          hints: ['if channelCount > 1 then ... end', 'local op2 = self:addObject("op2", lib.Gain())'],
          solution: X.LUA_STEREO,
        },
        {
          say: `<p>An <b>option</b> is a choice, not a fader: <code>od::Option mCurve{"Curve", 1}</code> in C++ (1 is the first
            choice). On screen it's an <code>OptionControl</code>: a button that steps through named choices. It has no
            sub-chain: options don't take CV (that's why Chloaelis made Tube's valve type a parameter instead).</p>`,
          task: `Add <code>controls.curve</code>: an OptionControl for op's <code>"Curve"</code>, choices <code>"lin"</code> and <code>"sq"</code>, and show it.`,
          code: X.LUA_OPTION_START, file: 'Gain.lua', header: X.GAIN_H,
          check: r => {
            if (ranLua(r)) return ranLua(r);
            if (r.unavailable) return true;
            const o = ctl(r.mono, 'OptionControl');
            if (!o) return 'Add controls.curve = OptionControl { button = "curve", description = "...", option = objects.op:getOption("Curve"), choices = { "lin", "sq" } }';
            if (!/Curve/.test(o[1].option || '')) return 'option = objects.op:getOption("Curve")';
            return (r.mono.views.expanded || []).includes(o[0]) ? true : `Add "${o[0]}" to the expanded view.`;
          },
          solution: X.LUA_OPTION,
        },
        {
          say: `<p>A <b>gate</b>: a <code>app.Comparator()</code> turns its sub-chain into 0 or 1 (a gate, a trigger on the
            rising edge, or a toggle that flips at each one). Its output goes into an <b>inlet</b> of your object, so it's read
            every sample, not once a frame. The control is a <code>Gate</code>.</p>`,
          task: `Add a <b>mute</b>: a Comparator in toggle mode, into op's <code>"Mute"</code> inlet, with a sub-chain and a Gate control.`,
          code: X.LUA_OPTION, file: 'Gain.lua', header: X.GAIN_H,
          check: r => {
            if (ranLua(r)) return ranLua(r);
            if (r.unavailable) return true;
            const u = r.mono;
            const cmp = Object.entries(u.objects).find(([, c]) => c === 'Comparator');
            if (!cmp) return 'local mute = self:addObject("mute", app.Comparator()) and mute:setToggleMode()';
            if (!connects(u, cmp[0], 'Out', 'op', 'Mute')) return `connect(${cmp[0]}, "Out", op, "Mute")`;
            if (!u.branches[cmp[0]]) return `self:addMonoBranch("${cmp[0]}", ${cmp[0]}, "In", ${cmp[0]}, "Out")`;
            const g = ctl(u, 'Gate');
            return g && (u.views.expanded || []).includes(g[0]) ? true : 'controls.mute = Gate { button = "mute", description = "Mute", branch = branches.mute, comparator = objects.mute }, in the expanded view';
          },
          hints: ['local mute = self:addObject("mute", app.Comparator())', 'mute:setToggleMode()', 'connect(mute, "Out", op, "Mute")'],
          solution: X.LUA_GATE,
        },
        {
          quiz: { q: 'You want the sub-chain of your <b>level</b> fader to do audio-rate tremolo (a 200 Hz sine). Through a ParameterAdapter and tie, what happens?',
            options: ['it works perfectly', 'it\'s sampled once a frame (375 times a second): the 200 Hz comes out as steps and aliasing. Audio-rate CV goes into an inlet (a GainBias object, connect) instead', 'the unit crashes'], answer: 1,
            why: 'Yes: a ParameterAdapter reads the last sample of its input each frame (od/objects/adapters/ParameterAdapter.cpp). The FM tutorial unit connects app.GainBias objects to inlets for exactly this.' },
        },
      ],
      outro: `Objects, wires, ties, sub-chains, controls: the Lua half, complete.`,
    },

    // ------------------------------------------------------------------ 5
    {
      id: 'package', title: 'a package: build it, run it', minutes: 18, bench: 'pkg', lang: 'sheet',
      blurb: 'toc.lua, the SWIG file, the emulator, a .pkg for the module',
      steps: [
        {
          say: `<p>A <b>package</b> is a zip file ending in <code>.pkg</code>: the Lua files, plus one compiled library,
            <code>lib&lt;name&gt;.so</code>, with all your objects. Its <b>toc.lua</b> (table of contents) names it and lists
            its units: title, the Lua file (<code>moduleName</code>), the category it shows under.</p>
            <p>Here the whole package is one <b>sheet</b>: the first line names it, and each <code>==&gt; file</code> line starts
            a file. Wirewood checks it on the Mac in a second (compiles the C++, loads every unit in Lua).</p>`,
          task: `List the Gain unit in toc.lua's <code>units</code>.`,
          code: X.SHEET_TOC_START,
          check: r => (r.error ? r.error : (r.check.report.toc || []).some(t => t.moduleName === 'Gain') ? true : 'units = { { title = "Gain", moduleName = "Gain", category = "Mine" } }'),
          hints: ['{ title = "Gain", moduleName = "Gain", category = "Mine", keywords = "gain" }'],
          solution: X.SHEET_TOC,
        },
        {
          say: `<p>The <b>SWIG file</b> (<code>mine.cpp.swig</code>) tells SWIG what to wrap. Its <code>%module</code> name is
            <code>&lt;package&gt;_lib&lt;package&gt;</code>, which is why the Lua says <code>require "mine.libmine"</code>.
            Chloaelis' is eleven lines:</p>
<pre>%module chloaelis_libchloaelis
%include &lt;od/glue/mod.cpp.swig&gt;
%{
#undef SWIGLUA
#include "Units.h"
#include "Graphics.h"
#define SWIGLUA
%}
%include "Units.h"
%include "Graphics.h"</pre>
            <p>Between <code>%{ %}</code> goes C++ copied into the wrapper as it is; <code>%include</code> asks SWIG to read a
            header and make Lua for every class in it.</p>`,
          task: `Write <code>mine.cpp.swig</code> at the end of the sheet.`,
          code: X.SHEET_SWIG_START,
          check: r => {
            if (r.error) return r.error;
            const f = r.check.sheet.file('mine.cpp.swig');
            if (!f) return 'Keep the ==> mine.cpp.swig file.';
            if (!/%module\s+mine_libmine\b/.test(f.text)) return 'The first line: %module mine_libmine';
            if (!/%include\s*<od\/glue\/mod\.cpp\.swig>/.test(f.text)) return '%include <od/glue/mod.cpp.swig>: the firmware\'s glue for packages';
            return /%include\s*"Gain\.h"/.test(f.text) && /#include\s*"Gain\.h"/.test(f.text) ? true : 'Both #include "Gain.h" (inside %{ %}) and %include "Gain.h" (after).';
          },
          solution: X.SHEET,
        },
        {
          say: `<p>Now for real. <b>Build for the emulator</b> does what the firmware's own makefiles do: SWIG writes the
            wrapper, GCC compiles it (with <code>-fno-tree-vectorize</code>, more on that in speed), links
            <code>libmine.so</code>, zips the package. It uses the emulator build of the stolmine firmware that's on this Mac
            (in <code>~/chloe/ER301/er-301</code>, read only). Your files land in <code>~/Documents/Wirewood/er301/mine</code>.</p>`,
          task: `Press <b>run</b>: it checks, then builds the package for the emulator.`,
          code: X.SHEET, real: 'build',
          check: r => (r.unavailable ? true : r.error ? r.error : r.built && r.built.ok ? true : 'The build didn\'t make a package: the log says why.'),
          solution: X.SHEET,
        },
        {
          say: `<p>The <b>emulator</b> is the ER-301's firmware compiled for the Mac, with the real Lua side and the real
            package manager. Wirewood starts it with no window, installs <code>core</code> and your package, loads a
            Test Osc into chain 1 and your Gain after it, lets 150 frames run, and takes a picture of the screen.</p>`,
          task: `Press <b>run</b> to try it in the emulator.`,
          code: X.SHEET, real: 'emu',
          check: r => (r.unavailable ? true : r.error ? r.error : r.emu && r.emu.ok && /Gain/.test(r.emu.chain || '') ? true : 'It didn\'t load in the emulator: the log under the picture says why.'),
          solution: X.SHEET,
        },
        {
          say: `<p>The module needs the same package built for its processor, a Cortex-A8: the firmware's own compiler
            (<code>gcc-arm-none-eabi-4_9-2015q3</code> in <code>~/ti</code>, run under Rosetta), SWIG 4.2.1, and the headers of the
            exact release the module runs (<code>er-301-release</code>, v0.7.0-stolmine.9.7.0). A package only works with
            the firmware it was built for.</p>
            <p>Then the <b>package checker</b>, the same three tests as <code>tools/check-package.py</code>: every call it makes
            is one the firmware exports; under 512 bytes of stack below each process(); no NEON load or store that promises
            an alignment. Those are the three things that crash a module without a word.</p>`,
          task: `Press <b>run</b> to build it for the module and check it.`,
          code: X.SHEET, real: 'hw',
          check: r => (r.unavailable ? true : r.error ? r.error : r.checks && r.checks.ok ? true : 'The checker found something: see the red lines.'),
          solution: X.SHEET,
        },
        {
          quiz: { q: 'You built mine-0.0.1.pkg for the module. Where does it go?',
            options: ['ER-301/packages on the front SD card; then Admin → Package Manager → install', 'the rear SD card\'s root', 'it\'s flashed like firmware'], answer: 0,
            why: 'Yes: packages live in ER-301/packages on the front card (xroot/Package/Manager.lua), and the Package Manager in admin mode installs them. Lesson 9 walks through it.' },
        },
      ],
      outro: `Built, emulated, built again for the module, checked. That's the whole road from text to the SD card.`,
    },

    // ------------------------------------------------------------------ 6
    {
      id: 'effects', title: 'real effects', minutes: 22, bench: 'obj', lang: 'cpp',
      blurb: 'a delay with feedback, a wavefolder, an envelope follower, a resonant filter',
      steps: [
        {
          say: `<p>An echo is the past played back. The memory is a <b>ring buffer</b>: an array written round and round, made
            <b>once</b>, in the constructor (<code>new float[mSize]()</code>; the <code>()</code> fills it with silence) and given back
            in the destructor (<code>~Echo</code>, with <code>delete[]</code>). Never make memory inside process(): it can take
            any amount of time, and the audio thread has 2.7 ms.</p>
            <p><code>r</code> is where the past is: <code>delay</code> samples behind <code>mPos</code>, wrapped round.</p>`,
          task: `Read the echo from <code>mBuffer[r]</code>, and write the input plus <code>echo * fb</code> back.`,
          code: X.ECHO, rig: { input: 'blip', set: { Time: 0.25, Feedback: 0.5 } },
          check: r => {
            if (heard(r)) return heard(r);
            const a = seg(r, 0, 0.05).rms, e1 = seg(r, 0.25, 0.3).rms, e3 = seg(r, 0.75, 0.8).rms;
            if (e1 < 0.5 * a) return 'No echo at a quarter second yet: float echo = mBuffer[r];';
            return e3 > 0.05 * a && e3 < 0.5 * a ? true : 'One echo, but no repeats: mBuffer[mPos] = in[i] + echo * fb;';
          },
          hints: ['float echo = mBuffer[r];', 'mBuffer[mPos] = in[i] + echo * fb;'],
          solution: X.ECHO_DONE,
        },
        {
          say: `<p>A <b>wavefolder</b> (west coast, Serge, Buchla 259): push the wave past the edge and it folds back instead of
            flattening. The usual way is <code>sin(drive · x)</code>, but a package mustn't call the C library's
            <code>sin</code> (it comes out wrong on the module). A <b>triangle</b> folds just as well and needs no sin:</p>
<pre>t = 0.25·x + 0.25, keep only its fraction (0..1)
y = 1 - 4·|t - 0.5|</pre>
            <p><code>(float)(int)t</code> chops off the fraction; <code>fabsf</code> is |…| (allowed).</p>`,
          task: `Fold <code>x</code> with the triangle, at half volume.`,
          code: X.FOLD, rig: { set: { Drive: 6 } },
          check: r => heard(r) || lintErr(r) || (brightness(r, 0, 0.05) > 2 * brightness(r, 0.35, 0.45) && r.sound.peak > 0.3 ? true : 'The loud start of each pluck should come out much brighter than its quiet end.'),
          hints: ['float t = 0.25f * x + 0.25f;  t = t - (float)(int)t;  if (t < 0.0f) t += 1.0f;', 'out[i] = 0.5f * (1.0f - 4.0f * fabsf(t - 0.5f));'],
          solution: X.FOLD_DONE,
        },
        {
          say: `<p>An <b>envelope follower</b> turns sound into a slow signal: how loud it is now. It rises quickly (attack)
            and falls slowly (release): two one-poles, chosen by whether the sound is above or below it.</p>
            <p>On the ER-301 you'd put it in a sub-chain: listening to a chain's sound to move a filter's cutoff, say.
            The output is still just an outlet: CV stays inside.</p>`,
          task: `Move <code>mEnv</code> towards <code>x</code>: by <code>up</code> when x is above it, by <code>down</code> when below.`,
          code: X.FOLLOW,
          check: r => {
            if (heard(r)) return heard(r);
            const hi = seg(r, 0.005, 0.02).rms, lo = seg(r, 0.44, 0.49).rms;
            let neg = 0; for (const x of r.samples) if (x < -1e-4) neg++;
            if (neg) return 'An envelope never goes below zero: follow fabsf(in[i]).';
            return hi > 0.2 && lo < 0.5 * hi ? true : 'It should be high just after each pluck and fall away after.';
          },
          hints: ['mEnv += (x > mEnv ? up : down) * (x - mEnv);'],
          solution: X.FOLLOW_DONE,
        },
        {
          say: `<p>A <b>resonant filter</b>: Hal Chamberlin's state-variable filter gives low, band and high-pass at once from two
            memories. Resonance comes from damping <code>q</code>: 2 is calm, towards 0 it rings at the cutoff. The textbook
            tuning is <code>2·sin(π·fc/sr)</code>; below a few kHz <code>2π·fc/sr</code> is nearly the same, so: no sin.</p>
            <p>Keep <code>q</code> above 0 (resonance below 1) or it rings for ever and grows.</p>`,
          task: `Make <code>q</code> from <code>mResonance</code> (q = 2·(1 - res), res kept between 0 and 0.98), and listen to the <b>band-pass</b>: <code>0.5f * mBand</code>.`,
          code: X.SVF, rig: { input: 'noise', set: { Cutoff: 1000, Resonance: 0.9 } },
          check: r => {
            if (heard(r)) return heard(r);
            if (r.rig.broken || r.sound.peak > 1.5) return 'It blew up: keep res below 0.98 so q stays above 0.';
            const at = goertzel(r.samples, r.sr, 1000, 4800, 96000), off = goertzel(r.samples, r.sr, 3000, 4800, 96000);
            return at > 6 * off ? true : 'I don\'t hear it ringing at 1000 Hz yet: q = 2 * (1 - res), and out[i] = 0.5f * mBand.';
          },
          hints: ['float res = mResonance.value(); if (res > 0.98f) res = 0.98f; float q = 2.0f * (1.0f - res);', 'out[i] = 0.5f * mBand;'],
          solution: X.SVF_DONE,
        },
        {
          quiz: { q: 'Your echo wants up to 10 seconds at 96 kHz. Where should that memory come from?',
            options: ['a float array inside process()', 'new float[...] in the constructor (or, for long ones, a sample buffer from the pool, as rainlap does)', 'a static array in the header'], answer: 1,
            why: 'Yes: never in process() (2 KB of stack for everything) and not hidden in the library. Long buffers belong in the sample pool, where the user can see, save and reuse them: lesson 9.' },
        },
      ],
      outro: `Delay, folder, follower, resonant filter: most of a modular's effects, in four small objects.`,
    },

    // ------------------------------------------------------------------ 7
    {
      id: 'speed', title: 'speed: the A8, NEON, and the rules', minutes: 20, bench: 'cpu', lang: 'cpp',
      blurb: 'what process() costs, four samples at once, no sin, denormals, the stack',
      steps: [
        {
          say: `<p>The ER-301 has a 1 GHz Cortex-A8. At 48 kHz that's about <b>20 800 cycles a sample</b> for every unit in every
            chain together, and the firmware starts dropping out around 80%. Chloaelis 1.0.0 took 15 to 140% a unit; reworked
            (1.1.0) it's 0.2 to 3%.</p>
            <p>Why it was slow: the A8's ordinary floating point unit (VFP) is not pipelined: a float add or multiply takes
            about <b>9 to 10 cycles</b> by ARM's manual, and the bench in <code>~/chloe/ER301/bench</code>, fitted to readings
            from real modules, puts it nearer 20. Its <b>NEON</b> unit does four floats at once, about one instruction a cycle.</p>
            <p>This bench compiles your object with the module's own compiler, shows <code>process()</code> in ARM assembly
            (VFP in red, NEON in green) and gives a rough cost. The real model is in the bench folder.</p>`,
          task: `Run the Gain object and look at its loop.`,
          code: X.OBJ_GAIN, rig: { set: { Gain: 0.5 } },
          check: r => heard(r) || (r.asm || r.asmUnavailable ? true : 'No assembly came back.'),
          solution: X.OBJ_GAIN,
        },
        {
          say: `<p><b>NEON intrinsics</b> are C functions that are really single NEON instructions (<code>#include &lt;arm_neon.h&gt;</code>):</p>
            <ul><li><code>float32x4_t</code>: four floats in one register;</li>
            <li><code>vdupq_n_f32(g)</code>: four copies of g; <code>vld1q_f32(p)</code>: load four; <code>vmulq_f32(a, b)</code>: multiply four pairs;
            <code>vst1q_f32(p, v)</code>: store four.</li></ul>
            <p>128 is a multiple of 4, so the loop steps by 4. (The Mac's processor speaks the same intrinsics, so the rig still plays it.)</p>`,
          task: `Rewrite the loop four samples at a time.`,
          code: X.NEON_START, rig: { set: { Gain: 0.5 } },
          check: r => heard(r) || (!near(r.sound.peak, 0.25, 0.02) ? `Loudest ${r.sound.peak.toFixed(3)}: it should still be 0.25.` : r.asmUnavailable || r.vectors ? true : 'The loop still works one sample at a time: use vld1q_f32, vmulq_f32, vst1q_f32 and i += 4.'),
          hints: ['float32x4_t g = vdupq_n_f32(mGain.value());', 'for (int i = 0; i < FRAMELENGTH; i += 4) { vst1q_f32(out + i, vmulq_f32(vld1q_f32(in + i), g)); }'],
          solution: X.NEON,
        },
        {
          say: `<p>Rule one: <b>no C library sin, cos, tan or tanh</b> in a package: called from a package on the module they come
            out wrong. Chloaelis makes its sines from two parabolas instead (<code>gfx::psin</code> in Graphics.h): close to a sine,
            a few multiplies, no library.</p>`,
          task: `This tremolo calls <code>sinf</code>. Replace it with <code>psin(mPhase)</code> (paste the psin function above the class: the hint has it).`,
          code: X.TREM,
          check: r => heard(r) || lintErr(r) || (r.imports && r.imports.refused.length ? 'It still calls ' + r.imports.refused.join(', ') : true),
          hints: ['static inline float psin(float p) { p -= (float)(int)p; if (p < 0.0f) p += 1.0f; float x = p < 0.5f ? p : p - 1.0f; float ax = x < 0.0f ? -x : x; float y = 8.0f * x * (1.0f - 2.0f * ax); return y * (0.775f + 0.225f * (y < 0.0f ? -y : y)); }', 'float wobble = 0.5f + 0.5f * psin(mPhase);'],
          solution: X.TREM_DONE,
        },
        {
          say: `<p><b>Denormals</b> (subnormal numbers): floats so small (below about 10<sup>-38</sup>) the processor handles them
            the slow way. A filter's memory fading after the sound stops goes there and stays, and every multiply on it costs
            extra: CPU climbs while nothing plays. The rig counts them: here the sound stops at 0.2 s.</p>`,
          task: `After the filter line, set <code>mY</code> to exactly 0 once it's tiny: <code>if (fabsf(mY) &lt; 1e-15f) mY = 0.0f;</code>`,
          code: X.TAIL, rig: { input: 'noise', stopAt: 0.2 },
          check: r => heard(r) || (r.rig.subnormal === 0 ? true : `${r.rig.subnormal} subnormal samples came out after the sound stopped.`),
          solution: X.TAIL_DONE,
        },
        {
          say: `<p>The audio thread's <b>stack</b> (where a function's local variables live) is 2 KB, for the whole chain of
            units. <code>tools/check-package.py</code> allows 512 bytes under one process(). This one puts 4 KB of array on it:
            on the module, that writes over whatever lies below and it crashes, silently.</p>`,
          task: `Keep the history as a <b>member</b> instead (eight floats are enough for an average of eight).`,
          code: X.STACK,
          check: r => heard(r) || lintErr(r) || (r.lint.some(l => /stack/.test(l[1])) ? 'Still a big array on the stack.' : true),
          hints: ['float mHistory[8] = {0}; int mPos = 0;  under private:', 'mHistory[mPos] = in[i]; mPos = (mPos + 1) & 7; then add up all eight'],
          solution: X.STACK_DONE,
        },
        {
          quiz: { q: 'Every package makefile here says <code>-fno-tree-vectorize</code>. Why turn GCC\'s own vectorizer off, when NEON is so fast?',
            options: ['GCC can\'t vectorize at all', 'its vector loads and stores promise alignments the module can\'t keep (they trap); write the vector code by hand, where you know the addresses', 'it makes the package bigger'], answer: 1,
            why: 'Right: habitat\'s top NEON-safety rule, checked by check-package.py ("NEON loads and stores that promise an alignment"). Chloaelis and sürialeuis write their NEON by hand (ChloeSimd.h, SuriSimd.h).' },
        },
      ],
      outro: `VFP slow, NEON fast; no sin; no denormals; tiny stack. Chloaelis went from 140% to 7% on these rules.`,
    },

    // ------------------------------------------------------------------ 8
    {
      id: 'screens', title: 'your own display', minutes: 15, bench: 'obj', lang: 'cpp',
      blurb: 'od::Graphic, the frame buffer, following the object: a Chloaelis cell',
      steps: [
        {
          say: `<p>A unit can draw. A display is a class deriving from <code>od::Graphic</code> with a <code>draw(od::FrameBuffer &amp;fb)</code>
            the firmware calls whenever it redraws (the screen's own rate, not the audio's). The screen is grey: 16 levels,
            <code>BLACK</code>, <code>GRAY1</code> … <code>GRAY14</code>, <code>WHITE</code>. Coordinates start at the
            <b>bottom left</b>; <code>mWorldLeft</code>, <code>mWorldBottom</code>, <code>mWidth</code>, <code>mHeight</code> say
            where your graphic sits.</p>
            <p>Same rule as objects: draw() is inline, inside the class. The rig draws it into a 128 × 64 frame.</p>`,
          task: `Draw a circle: <code>fb.circle(WHITE, cx, cy, 24)</code>.`,
          code: X.RING, rig: { draw: [0.1] },
          check: r => heard(r) || (r.screens && r.screens.length && lit(r.screens[0]) > 60 ? true : 'Nothing drawn yet: fb.circle(WHITE, cx, cy, 24);'),
          solution: X.RING_DONE,
        },
        {
          say: `<p>A display that shows the sound <b>follows</b> its object. Lua hands the object over once
            (<code>g:follow(op)</code>, like Chloaelis' TubeGraphic); the graphic holds on to it with <code>attach()</code> and lets go
            with <code>release()</code>, so the object can't disappear while it's being drawn. In draw() it reads what the object
            keeps (here <code>level()</code>). The rig draws at 0.02 s (just after a pluck) and 0.45 s (nearly silent).</p>`,
          task: `Fill the meter's bar from the bottom, <code>(int)(v * 56)</code> pixels tall.`,
          code: X.METER, rig: { draw: [0.02, 0.45] },
          check: r => {
            if (heard(r)) return heard(r);
            const [a, b] = r.screens || [];
            if (!a || !b) return 'The rig didn\'t get two pictures.';
            const ha = topLit(a, 58, 70, 8), hb = topLit(b, 58, 70, 8);
            return ha > hb + 6 ? true : 'The bar should be tall after the pluck and short when it\'s quiet: fb.fill(WHITE, x - 6, mWorldBottom + 3, x + 6, top);';
          },
          hints: ['int top = mWorldBottom + 3 + (int)(v * 56.0f);', 'fb.fill(WHITE, x - 6, mWorldBottom + 3, x + 6, top);'],
          solution: X.METER_DONE,
        },
        {
          say: `<p>The Chloaelis look: glass <b>cells</b>, a membrane, a faint inner wall, a nucleus that glows with the sound, a glint
            on the glass (Graphics.h, <code>gfx::cell</code>). Everything is circles and grey levels: the screen does the rest.</p>`,
          task: `Draw the nucleus: <code>fb.fillCircle</code>, grey <code>3 + glow·12</code>, radius <code>6 + glow·8</code>.`,
          code: X.CELL, rig: { draw: [0.02, 0.45] },
          check: r => {
            if (heard(r)) return heard(r);
            const [a, b] = r.screens || [];
            if (!a || !b) return 'The rig didn\'t get two pictures.';
            const hotA = Math.max(...a.rows.slice(26, 38).map(row => Math.max(...row.slice(58, 70)))), hotB = Math.max(...b.rows.slice(26, 38).map(row => Math.max(...row.slice(58, 70))));
            return lit(a, { x0: 50, x1: 78, y0: 18, y1: 46 }) > lit(b, { x0: 50, x1: 78, y0: 18, y1: 46 }) && hotA > hotB ? true : 'The nucleus should be bigger and brighter just after a pluck.';
          },
          hints: ['int grey = 3 + (int)(glow * 12.0f);', 'fb.fillCircle(grey, cx, cy, 6 + (int)(glow * 8.0f));'],
          solution: X.CELL_DONE,
        },
        {
          say: `<p>On the Lua side a display is a <b>ViewControl</b> (Chloaelis' <code>CellView.lua</code>, the tutorial's
            MinimalViewControl): it makes an <code>app.Graphic</code> 2 plies wide (a ply is one soft button's column), adds your
            graphic to it, and makes a second one, 128 × 64, for the <b>sub display</b> on the right, which shows while the
            control has the cursor. The unit's onLoadViews puts it first in the expanded view; every fader stays a normal fader beside it.</p>
<pre>controls.cells = CellView {
  make = function(w, h)
    local g = lib.TubeGraphic(0, 0, w, h)
    g:follow(op)
    return g
  end
}</pre>`,
          quiz: { q: 'Why does CellView call make() twice?',
            options: ['once for the main screen (2 plies wide), once for the sub display (128 × 64)', 'one is a spare', 'once for mono, once for stereo'], answer: 0,
            why: 'Yes: two graphics following the same object, one on each screen.' },
        },
      ],
      outro: `od::Graphic, follow, attach and release: your units can look like yours.`,
    },

    // ------------------------------------------------------------------ 9
    {
      id: 'yours', title: 'your own units, and one more', minutes: 25, bench: 'obj', lang: 'cpp',
      blurb: 'Chloaelis and sürialeuis taken apart; a tape in the sample pool; your package on the SD card',
      steps: [
        {
          bench: null,
          say: `<p>Open <code>~/chloe/ER301/mods/chloaelis</code>. You can read all of it now:</p>
            <ul><li><code>Units.h</code>: eight <code>od::Object</code> classes, all inline. Each process() fills a plain struct
            (<code>io.inL</code>, <code>io.drive</code> …) and calls one function in <code>Engine.cpp</code>, which is compiled at -O3:
            the classes are compiled inside the SWIG wrapper at -Os, so the real DSP lives outside them.</li>
            <li><code>assets/Kit.lua</code>: <code>Kit.param</code> is your lesson-4 fader (ParameterAdapter, Bias, tie, addMonoBranch);
            <code>Kit.gate</code> your Comparator; <code>Kit.wire</code> one stereo object for both channels.</li>
            <li><code>assets/Tube.lua</code>: a CellView, two faders, an OptionControl for oversampling.</li></ul>`,
          quiz: { q: 'Chloaelis\' Tube type (12AX7, EL84, 6L6, starved) is a <b>parameter</b>, not an option. Why?',
            options: ['options are slower', 'so it takes CV: a parameter has a fader with a sub-chain, an option doesn\'t', 'SWIG can\'t wrap options'], answer: 1,
            why: 'Right (the comment in Units.h says so). Every control a fader with a sub-chain, gain and offset: your rule for these units.' },
        },
        {
          say: `<p><b>rainlap</b> (sürialeuis) records into a buffer from the ER-301's <b>sample pool</b>, like the firmware's own
            loopers: its menu has <i>Create New…</i>, <i>Attach Existing…</i>, <i>Detach Buffer</i> (Rainlap.lua). The Lua side
            hands the object an <code>od::Sample</code> (<code>op:setSample(sample.pSample)</code>), claims it in the pool and saves
            it with the preset. The object <code>attach()</code>es it while it uses it.</p>
            <p>A sample's frames are interleaved: frame i, channel c is <code>mpData[i * mChannelCount + c]</code>. (rainlap also
            hands the new buffer to the audio thread through a counter, so it never swaps one halfway through a frame.)</p>`,
          task: `A half-second tape loop: read <code>old</code> from the tape at <code>mPos</code>, write the input plus <code>old * fb</code> back.`,
          code: X.TAPE, rig: { input: 'blip', sample: 0.5, set: { Feedback: 0.5 } },
          check: r => {
            if (heard(r)) return heard(r);
            const a = seg(r, 0, 0.05).rms, e1 = seg(r, 0.5, 0.55).rms, e2 = seg(r, 1.0, 1.05).rms;
            if (e1 < 0.5 * a) return 'Nothing comes back after half a second: float old = tape[mPos * channels];';
            return e2 > 0.1 * a && e2 < 0.8 * a ? true : 'It comes back once: write tape[mPos * channels] = in[i] + old * fb; so it keeps going round.';
          },
          hints: ['float old = tape[mPos * channels];', 'tape[mPos * channels] = in[i] + old * fb;'],
          solution: X.TAPE_DONE,
        },
        {
          bench: null,
          say: `<p>sürialeuis' quad pair: <b>froth</b> (stereo to quad) and <b>froth rear</b>. A unit lives in one chain and feeds
            that chain's outputs only, so froth plays the front in the OUT1+OUT2 chain and leaves the rear in a shared slot chosen
            by its <b>Link</b> fader; froth rear, in the OUT3+OUT4 chain with the same Link, plays it (SuriQuad.h).</p>
            <p>The catch: the firmware runs the four chains one after another in an order that can change. So a tiny
            <code>od::Task</code> (FrameClock, added to the audio thread from Lua with the highest priority) counts frames, every
            slot is stamped with its frame, and the rear always plays the <b>previous</b> frame's slot. The front delays itself one
            frame too: all four outputs 128 samples late, always in step.</p>`,
          quiz: { q: 'Why does froth rear play the previous frame instead of the current one?',
            options: ['to save CPU', 'it can\'t know whether froth\'s chain has run yet in this frame; the previous frame is always complete', 'the rear speakers are further away'], answer: 1,
            why: 'Exactly. One frame of latency (2.7 ms) bought certainty, whatever order the chains run in.' },
        },
        {
          bench: 'pkg', lang: 'sheet',
          say: `<p>Your own package. The sheet starts you with <b>Fuzz</b>: a soft clip (x / (1 + |x|): no tanh) and a drive fader.
            Make it yours: name it, change the sound, add faders. It passes when it compiles, every unit loads, each has at
            least two faders with sub-chains, and it runs in the emulator.</p>`,
          task: `Give Fuzz a second fader with a sub-chain (a <b>tone</b>, say: a one-pole after the clip), then <b>run</b>.`,
          code: X.FINAL_START, real: 'emu',
          check: r => {
            if (r.unavailable && r.check && r.check.ok) return true;
            if (r.error) return r.error;
            const units = (r.check.units || []).filter(u => u.channels === 1);
            const thin = units.find(u => Object.values(u.controls).filter(c => c.type === 'GainBias' && /^branch:/.test(c.branch || '')).length < 2);
            if (thin) return `${thin.title} has fewer than two faders with sub-chains.`;
            return r.emu && r.emu.ok ? true : 'It didn\'t load in the emulator.';
          },
          solution: X.FINAL,
        },
        {
          bench: 'pkg', lang: 'sheet', keep: true,
          say: `<p>Now for the module: build it with the module's compiler and let the checker look it over.</p>`,
          task: `Press <b>run</b> to build it for the module.`,
          real: 'hw',
          check: r => (r.unavailable ? true : r.error ? r.error : r.checks && r.checks.ok ? true : 'The checker found something: see the red lines.'),
          solution: X.FINAL,
        },
        {
          bench: null,
          say: `<h3>onto the module</h3>
            <ol><li>The package is in <code>~/Documents/Wirewood/er301/&lt;name&gt;/for-the-module/</code> (the pkg bench's
            <b>show in Finder</b>).</li>
            <li>On the ER-301, flip the storage switch to <b>eject</b>, take out the <b>front</b> SD card, put it in the Mac.</li>
            <li>Copy the .pkg into <code>ER-301/packages</code> on the card (or the bench's <b>send to the SD card</b>), eject it,
            put it back, and flip the switch back.</li>
            <li>Flip the storage switch to <b>admin</b>, choose <b>Package Manager</b> (under Maintenance), select your package, press <b>install</b>
            (the button above it on the main screen). Back to user mode: your units are in the unit list under their category.</li></ol>
            <p>If it doesn't load: the log (Admin → Log History, or the USB serial console) says why, usually
            "Unresolved symbol": something the firmware doesn't export. The checker tries to catch those first.</p>
            <p>Your Chloaelis 1.1.0 and sürialeuis packages go on exactly the same way. Neither has been on the module yet:
            yours might be the first thing that is.</p>`,
          quiz: { q: 'The package manager says your package failed: "Failed to load ELF File", unresolved symbol <code>sinf</code>. The fix?',
            options: ['reinstall the firmware', 'take sinf out of the package (a parabola or a table), rebuild, copy the new .pkg', 'rename the package'], answer: 1,
            why: 'Yes. The firmware doesn\'t give packages sinf; your package asked for it. The checker flags exactly this before you copy anything.' },
        },
      ],
      outro: `From one frame of samples to a package on your ER-301. Go and make the unit nobody else would.`,
    },
    ...deepLessons,
  ],

  playground: {
    bench: 'pkg', lang: 'sheet', file: 'mine.sheet',
    about: '<p>A whole package as one sheet. <b>run</b> checks it on the Mac in a second; then <b>build for the emulator</b>, <b>try it in the emulator</b>, <b>build for the module</b>. The first line names it (lowercase); every <code>==&gt; file</code> line starts a file. Your files are kept in ~/Documents/Wirewood/er301.</p>',
    starter: X.PLAY,
  },

  puzzles: [
    { id: 'er301-crush', title: 'sixteen steps', bench: 'obj', lang: 'cpp',
      say: '<p>A bit crusher object: round every sample to steps of 1/8 (rounding half away from zero, no library).</p>', task: 'Make out[i] the nearest multiple of 1/8.',
      code: X.CRUSH, solution: X.CRUSH_DONE,
      check: r => { if (heard(r)) return heard(r); const v = new Set(); for (const x of r.samples) v.add(Math.round(x * 4096)); return v.size <= 17 && r.sound.peak > 0.3 ? true : `${v.size} different levels.`; } },
    { id: 'er301-slew', title: 'a slew limiter', bench: 'obj', lang: 'cpp',
      say: '<p>slowdive\'s idea: the output may move at most 0.002 a sample. A pluck comes out softened and quieter.</p>', task: 'Limit each step of mY to ±0.002.',
      code: X.SLEW, solution: X.SLEW_DONE,
      check: r => (heard(r) || (r.sound.jump <= 0.0021 && r.sound.peak > 0.05 ? true : `The biggest step is ${r.sound.jump.toFixed(4)}.`)) },
    { id: 'er301-ring', title: 'ring modulation, no sin', bench: 'obj', lang: 'cpp',
      say: '<p>Multiply the sound by a 300 Hz sine, made by psin (already there): sum and difference tones, a bell.</p>', task: 'out[i] = in[i] * psin(mPhase);',
      code: X.RINGMOD, solution: X.RINGMOD_DONE,
      check: r => heard(r) || lintErr(r) || (goertzel(r.samples, r.sr, 520, 0, 9600) > 2 * goertzel(r.samples, r.sr, 220, 0, 9600) ? true : 'I still hear 220 Hz more than 520 Hz (220 + 300).') },
    { id: 'er301-combs', title: 'a small reverb', bench: 'obj', lang: 'cpp', rig: { input: 'blip' },
      say: '<p>Four feedback combs side by side, the start of Schroeder\'s reverb: a blip becomes a wash.</p>', task: 'Fill in the comb loop.',
      code: X.COMBS, solution: X.COMBS_DONE,
      check: r => { if (heard(r)) return heard(r); const a = seg(r, 0, 0.05).rms, t = seg(r, 0.3, 0.5).rms; return t > 0.05 * a ? true : 'No tail yet after the blip.'; } },
    ...deepPuzzles,
  ],

  tests: [
    { name: 'the rig hears an object (clang, stand-in od:: headers)', run: async ww => {
      const r = await runObject(ww, X.OBJ_GAIN, { set: { Gain: 0.25 } });
      return r.samples && near(r.sound.peak, 0.125, 0.01) && r.rig.params.Gain === 0.25 ? true : JSON.stringify([r.error, r.output, r.rig]);
    } },
    { name: 'the Lua stand-in loads a unit, mono and stereo', run: async ww => {
      const r = await runUnits(ww, { files: { 'Gain.lua': X.LUA_GATE }, header: X.GAIN_H, only: ['Gain'] });
      return r.units && r.units.length === 2 && r.units[1].connections.some(c => c[3] === 'Out2') ? true : JSON.stringify(r.report || r.error);
    } },
    { name: 'a package sheet checks (compiles, loads)', run: async ww => {
      const c = await checkSheet(ww, X.SHEET);
      return c.ok ? true : c.error;
    } },
    { name: 'a C++ mistake points at the right sheet line', run: async ww => {
      const bad = X.SHEET.replace('float g = mGain.value();', 'float g = mGian.value();');
      const c = await checkSheet(ww, bad);
      const want = bad.split('\n').findIndex(l => l.includes('mGian')) + 1;
      return !c.ok && c.line === want ? true : `line ${c.line}, wanted ${want}: ${c.error}`;
    } },
    { name: 'the Mac says what it has for ER-301 builds', run: async ww => {
      const t = await ww.api('er301.tools');
      return t.ok && typeof t.build === 'boolean' && typeof t.emu === 'boolean' ? true : JSON.stringify(t);
    } },
  ],

  links: [
    ['stolmine\'s ER-301 firmware', 'https://github.com/stolmine/er-301-stolmine'],
    ['the ER-301 SDK tutorial (in the firmware: tutorial/README.md)', 'https://github.com/odevices/er-301/tree/master/tutorial'],
    ['Orthogonal Devices: the ER-301 manual', 'https://www.orthogonaldevices.com/er-301'],
    ['ARM: NEON intrinsics reference', 'https://developer.arm.com/architectures/instruction-sets/intrinsics/'],
    ['Hal Chamberlin: Musical Applications of Microprocessors (the state-variable filter)', 'https://archive.org/details/musicalapplicati00cham'],
  ],
};
