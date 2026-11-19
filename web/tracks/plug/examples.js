// The two plug-ins the plug lessons build, written as plug "recipes": one text the editor holds,
// with a few // name: / // kind: / // param: lines on top, then the plug-in's memory (members)
// and the code that runs inside processBlock (process). parseRecipe() turns it into what
// ww.api('plugin.build') wants. No DOM here: node tests import this file.

export const FUZZBOX = `// name: Fuzzbox
// kind: effect
// param: drive   Drive   1    20     4
// param: tone    Tone    200  12000  3000
// param: mix     Mix     0    1      1

// ---- members: memory kept between blocks
float lpL = 0, lpR = 0;

// ---- process: runs for every block
const float drive = p("drive"), mix = p("mix");
const float a = 1.0f - std::exp(-2.0f * 3.14159265f * p("tone") / sr);
for (int i = 0; i < n; i++) {
    const float inL = left[i], inR = right[i];
    lpL += a * (std::tanh(inL * drive) - lpL);   // fuzz, then smooth
    lpR += a * (std::tanh(inR * drive) - lpR);
    left[i]  = inL * (1 - mix) + lpL * mix;
    right[i] = inR * (1 - mix) + lpR * mix;
}
`;

export const GLOWBOX = `// name: Glowbox
// kind: synth
// param: attack   Attack   0.001  1    0.01
// param: release  Release  0.01   3    0.4
// param: bright   Bright   0      1    0.3
// param: volume   Volume   0      1    0.5

// ---- members
float phase = 0, env = 0;

// ---- process
const float up = 1.0f / (p("attack") * sr), down = 1.0f / (p("release") * sr);
const float bright = 1 + 6 * p("bright"), volume = p("volume");
for (int i = 0; i < n; i++) {
    if (gate > 0) env = std::min(1.0f, env + up);      // key down: rise
    else          env = std::max(0.0f, env - down);    // key up: fall
    phase += hz / sr;
    if (phase >= 1) phase -= 1;
    float s = std::tanh(std::sin(2 * 3.14159265f * phase) * bright);
    left[i] = right[i] = s * env * velocity * volume;
}
`;

/** a recipe's text -> { name, kind, params: [[id, name, min, max, def]], members, process, problems } */
export function parseRecipe(text) {
  const lines = String(text).split('\n');
  let name = 'Mine', kind = 'effect', section = 'process', sawSection = false;
  const params = [], members = [], process = [], problems = [];
  lines.forEach((line, i) => {
    const head = line.match(/^\s*\/\/\s*(name|kind|param)\s*:\s*(.*)$/i);
    if (head) {
      const [, key, rest] = head;
      if (key.toLowerCase() === 'name') name = rest.replace(/[^A-Za-z0-9]/g, '').slice(0, 24) || 'Mine';
      else if (key.toLowerCase() === 'kind') kind = /synth/i.test(rest) ? 'synth' : 'effect';
      else {
        const w = rest.trim().split(/\s+/);
        const nums = w.slice(2).map(Number);
        if (w.length < 5 || nums.some(x => !isFinite(x))) problems.push([i + 1, 'a param line is: // param: id Name min max default']);
        else if (!/^[A-Za-z_]\w*$/.test(w[0])) problems.push([i + 1, 'a param id is one word of letters (and digits after the first)']);
        else if (!(nums[0] < nums[1]) || nums[2] < nums[0] || nums[2] > nums[1]) problems.push([i + 1, 'min must be below max, and the default between them']);
        else params.push([w[0], w[1], nums[0], nums[1], nums[2]]);
      }
      return;
    }
    const sec = line.match(/^\s*\/\/\s*-+\s*(members|process)\b/i);
    if (sec) { section = sec[1].toLowerCase(); sawSection = true; return; }
    (section === 'members' ? members : process).push(line);
  });
  const trim = a => a.join('\n').replace(/^\s*\n/, '').replace(/\s+$/, '');
  if (!sawSection) problems.push([1, 'add a "// ---- process" line above the code that runs every block']);
  return { name, kind, params, members: trim(members), process: trim(process), problems };
}

/** what the build would fill in: the lines Plugin.cpp gets for @PARAMS@ (same as the Mac does) */
export function paramLines(params) {
  return params.map(p => `    add ("${p[0]}", "${p[1]}", ${p[2]}, ${p[3]}, ${p[4]});`).join('\n');
}

/**
 * A test rig: the same names processBlock has (left, right, n, sr, p("id"), hz, gate, velocity,
 * note), in a little C++ program the app compiles in a second, so you can hear the code before
 * the real build (which takes minutes). An effect gets a test sound to change; a synth gets a
 * short tune. Writes 96 frames at a time through wirewood.h's render().
 */
export function rigSource(recipe) {
  const r = typeof recipe === 'string' ? parseRecipe(recipe) : recipe;
  const defaults = r.params.map(p => `        if (!std::strcmp(id, "${p[0]}")) return (float) (${Number(p[4])});`).join('\n');
  const synth = r.kind === 'synth';
  return `#define USE_RENDER
#include "wirewood.h"
#include <cmath>
#include <cstring>
#include <algorithm>
// ---- the test rig: pretends to be the DAW ----
struct Plugin {
    double sampleRate = 48000.0;
    int note = -1;
    float hz = 0, gate = 0, velocity = 0;
#line 1 "members"
${r.members}
#line 20 "rig"
    float p(const char *id) {
${defaults}
        return 0.0f;
    }
    void processBlock(float *left, float *right, int n) {
        const float sr = (float) sampleRate;
        (void) sr;
#line 1 "process"
${r.process}
#line 40 "rig"
    }
};
static Plugin plug;
static long t = 0;
static float L[96], R[96];
void render(float *out, long frames) {
${synth ? `    static const int tune[][3] = { {0, 57, 100}, {14000, 0, 0}, {19200, 64, 70}, {33000, 0, 0}, {38400, 60, 120}, {60000, 0, 0}, {67200, 69, 90}, {84000, 0, 0} };
    for (auto &e : tune) if (e[0] >= t && e[0] < t + frames) {          // notes are read once a block, like JUCE
        if (e[1]) { plug.note = e[1]; plug.hz = mtof((float) e[1]); plug.velocity = e[2] / 127.0f; plug.gate = 1; }
        else plug.gate = 0;
    }
    for (long i = 0; i < frames; i++) L[i] = R[i] = 0;` : `    for (long i = 0; i < frames; i++) {                                 // the test sound: a plucked chord, over and over
        long k = (t + i) % 24000;
        float e = std::exp(-k / 5000.0f), s = 0;
        const float f[3] = { 110.0f, 164.8f, 220.0f };
        for (float fr : f) s += 0.25f * std::sin(2 * PI * fr * (t + i) / SR);
        L[i] = R[i] = s * e;
    }`}
    plug.processBlock(L, R, (int) frames);
    for (long i = 0; i < frames; i++) out[i] = 0.5f * (L[i] + R[i]);
    t += frames;
}
`;
}

/** clang's messages about the rig, pointed back at the recipe's own lines */
export function rigLine(recipeText, file, line) {
  const lines = String(recipeText).split('\n');
  const find = re => lines.findIndex(l => re.test(l));
  const start = file === 'members' ? find(/^\s*\/\/\s*-+\s*members/i) : file === 'process' ? find(/^\s*\/\/\s*-+\s*process/i) : -1;
  if (start < 0) return undefined;
  // the first lines after the section header may be blank: the rig trimmed them
  let k = start + 1;
  while (k < lines.length && !lines[k].trim()) k++;
  return k + line;
}

/** Glowbox with a second, detuned oscillator: the "make it yours" step's answer */
export const GLOWBOX2 = GLOWBOX
  .replace('// param: volume   Volume   0      1    0.5', '// param: volume   Volume   0      1    0.5\n// param: detune   Detune   0      20   6')
  .replace('float phase = 0, env = 0;', 'float phase = 0, phase2 = 0, env = 0;')
  .replace('const float bright = 1 + 6 * p("bright"), volume = p("volume");', 'const float bright = 1 + 6 * p("bright"), volume = p("volume"), detune = p("detune");')
  .replace('    if (phase >= 1) phase -= 1;\n    float s = std::tanh(std::sin(2 * 3.14159265f * phase) * bright);',
    '    if (phase >= 1) phase -= 1;\n    phase2 += (hz + detune) / sr;                       // a second voice, a few Hz sharp\n    if (phase2 >= 1) phase2 -= 1;\n    float s = std::tanh((std::sin(2 * 3.14159265f * phase) + std::sin(2 * 3.14159265f * phase2)) * 0.5f * bright);');

/** Plugin.cpp's template filled in with a recipe, exactly as the Mac's plugin.build does it */
export function fillPlugin(template, recipe) {
  const r = typeof recipe === 'string' ? parseRecipe(recipe) : recipe;
  return String(template).split('@PROCESS@').join(r.process).split('@MEMBERS@').join(r.members)
    .split('@PARAMS@').join(r.params.map(p => `    add ("${p[0]}", "${p[1]}", ${p[2]}, ${p[3]}, ${p[4]});\n`).join(''));
}
