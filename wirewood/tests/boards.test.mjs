// boards: node tests for the pure parts (trace reading, the AVR core, the pretend Teensy) and, when
// the compilers are on this Mac, the pretend boards themselves (sim/Arduino.h, the ESP32 and Daisy headers).
//   node tests/boards.test.mjs
import assert from 'node:assert';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as R from '../web/tracks/boards/runtime.js';
import { readTeensy, renderTeensy, evalExpr, depths, asCords } from '../web/tracks/boards/teensy.js';

const here = dirname(fileURLToPath(import.meta.url));
const SIM = join(here, '../web/tracks/boards/sim');
let passed = 0;
const test = (name, fn) => { try { fn(); passed++; console.log('ok  ', name); } catch (e) { console.log('FAIL', name, '\n', e); process.exitCode = 1; } };

// ------------------------------------------------------------------ pure
test('trace lines are read', () => {
  const t = R.parseTrace('@@ mode 0.000 13 1\n@@ pin 0.004 13 1\n@@ pin 500.010 13 0\n@@ tone 600 8 440\nnote: hi\n@@ stat 13 2 0 0 2 0 1 0\n@@ end 3000.000 0\n');
  assert.equal(t.events.length, 3 + 1);
  assert.equal(t.stats[13].toggles, 2);
  assert.equal(t.end, 3000);
  assert.deepEqual(t.notes, ['note: hi']);
  assert.equal(R.blinks(t, 13).length, 1);
  assert.equal(Math.round(R.blinks(t, 13)[0].on), 500);
  assert.deepEqual(R.tonesOf(t).map(x => x.freq), [440]);
});
test('web pages come back whole', () => {
  const t = R.parseTrace('@@ http 200 / text/html 12\n<h1>hi</h1>\n\n@@ /http\n@@ http 200 /set text/plain 2\nok\n@@ /http\n');
  assert.equal(t.http.length, 2);
  assert.equal(t.http[0].body, '<h1>hi</h1>\n');
  assert.equal(t.http[1].path, '/set');
});
test('compiler errors point at the sketch line', () => {
  const p = R.compileProblem('/var/x/main.cpp:4:3: error: use of undeclared identifier \'pinMod\'\n');
  assert.equal(p.line, 4);
  assert.match(p.message, /pinMod/);
});
test('sizes add up', () => {
  const s = R.parseSize('main.elf  :\nsection   size   addr\n.data   4   8388864\n.text   208   0\n.bss   9   8388868\n.comment 38 0\n');
  assert.equal(s.flash, 212); assert.equal(s.ram, 13);
  const m = R.parseSize('.text.render 120 0\n.rodata 16 0\n.bss 8 0\n', 'm7');
  assert.equal(m.flash, 136);
});
test('the AVR core is switched on only as needed', () => {
  const a = R.avrProgram('void setup() { pinMode(13, OUTPUT); }\nvoid loop() { digitalWrite(13, HIGH); }\n');
  assert.deepEqual(a.defines, []);
  const b = R.avrProgram('void setup() { Serial.begin(9600); }\nvoid loop() { Serial.println(); Serial.println(millis()); tone(8, 440); }\n');
  assert.deepEqual(b.defines.sort(), ['WW_USE_MILLIS', 'WW_USE_SERIAL', 'WW_USE_TONE']);
  assert.match(b.code, /serial_newline\(\)/);
  assert.match(b.code, /serial_println\(millis\(\)\)/);
  assert.match(b.code, /#line 1\n/);
});
test('inputs go to stdin as lines', () => {
  assert.equal(R.inputsText({ A0: 512, A1: [0, 1023], D2: 0 }, ['/set?f=1']), 'A0 512\nA1 ramp 0 1023\nD2 0\nGET /set?f=1\n');
});
test('a WAV goes in and comes out', () => {
  const n = 100, buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVEfmt ', 8); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22); buf.writeUInt32LE(48000, 24); buf.writeUInt32LE(96000, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) buf.writeInt16LE(i % 2 ? 16384 : -16384, 44 + i * 2);
  const w = R.parseWav(buf.toString('base64'));
  assert.equal(w.sampleRate, 48000); assert.equal(w.mono.length, n); assert.equal(w.mono[1], 0.5);
});

// ------------------------------------------------------------------ the pretend Teensy
const PATCH = `#include <Audio.h>
// GUItool: begin automatically generated code
AudioSynthWaveform       wave1;          //xy=100,100
AudioFilterStateVariable filter1;
AudioEffectEnvelope      env1;
AudioOutputI2S           i2s1;
AudioConnection          patchCord1(wave1, 0, filter1, 0);
AudioConnection          patchCord2(filter1, 0, env1, 0);
AudioConnection          patchCord3(env1, 0, i2s1, 0);
AudioConnection          patchCord4(env1, 0, i2s1, 1);
AudioControlSGTL5000     sgtl5000_1;
float root = 110;

void setup() {
  AudioMemory(20);
  sgtl5000_1.enable();
  sgtl5000_1.volume(0.5);
  wave1.begin(0.6, root * 2, WAVEFORM_SAWTOOTH);
  filter1.frequency(800);
  env1.attack(5);
  env1.release(100);
}

void loop() {
  env1.noteOn();
  delay(250);
  env1.noteOff();
  delay(250);
}
`;
test('a patch is read', () => {
  const p = readTeensy(PATCH);
  assert.ok(p.ok, p.error);
  assert.equal(p.objects.length, 5);
  assert.equal(p.cords.length, 4);
  assert.equal(p.steps.setup.length, 7);
  assert.equal(p.steps.loop.length, 4);
  assert.deepEqual(asCords(p).slice(0, 2), ['wave1 -> filter1', 'filter1 -> env1']);
  const d = depths(p);
  assert.ok(d.i2s1 > d.env1 && d.env1 > d.filter1 && d.filter1 > d.wave1);
});
test('a patch plays, with notes from loop()', () => {
  const p = readTeensy(PATCH), r = renderTeensy(p, 2);
  assert.equal(r.events.filter(e => e.method === 'noteOn').length, 4);
  const env = R.envelope(r.mono, r.sr, 0.05);
  assert.ok(Math.max(...env) > 0.05, 'it makes sound');
  assert.ok(env[3] > 4 * env[8] || env[8] < 0.01, 'the envelope closes between notes');
  assert.deepEqual(r.notes, []);
  const m = R.measure(r.mono, r.sr, 0, r.sr / 5);
  assert.ok(m.hz > 150 && m.hz < 300, 'about 220 Hz, got ' + m.hz);
});
test('no AudioMemory, no sound (as on a real Teensy)', () => {
  const p = readTeensy(PATCH.replace('AudioMemory(20);', ''));
  const r = renderTeensy(p, 1);
  assert.equal(R.measure(r.mono).peak, 0);
  assert.match(r.notes.join(' '), /AudioMemory/);
});
test('mistakes get a line and a reason', () => {
  let p = readTeensy(PATCH.replace('patchCord2(filter1, 0, env1, 0)', 'patchCord2(filter1, 3, env1, 0)'));
  assert.equal(p.ok, false); assert.equal(p.line, 8); assert.match(p.error, /outputs 0 to 2/);
  p = readTeensy(PATCH.replace('filter1.frequency(800)', 'filter1.freq(800)'));
  assert.equal(p.line, 19); assert.match(p.error, /doesn't have \.freq/);
  p = readTeensy(PATCH.replace('AudioOutputI2S', 'AudioOutputI2Z'));
  assert.equal(p.line, 6);
  p = readTeensy(PATCH.replace('env1.release(100);', 'env1.release(100)'));
  assert.equal(p.ok, false); assert.match(p.error, /;/);
});
test('number sums', () => {
  assert.equal(evalExpr('root * 1.5 + (2 - 1)', { root: 100 }), 151);
  assert.equal(evalExpr('0.5f'), 0.5);
  assert.throws(() => evalExpr('nope + 1'), /don't know "nope"/);
});
test('mixer and delay', () => {
  const p = readTeensy(`AudioSynthWaveformSine s1;\nAudioSynthWaveformSine s2;\nAudioMixer4 mix;\nAudioEffectDelay dly;\nAudioOutputI2S out;\nAudioConnection c1(s1, 0, mix, 0);\nAudioConnection c2(s2, 0, mix, 1);\nAudioConnection c3(mix, dly);\nAudioConnection c4(dly, 0, out, 0);\nvoid setup() {\n  AudioMemory(30);\n  s1.frequency(220);\n  s2.frequency(330);\n  mix.gain(0, 0.4);\n  mix.gain(1, 0.4);\n  dly.delay(0, 100);\n}\nvoid loop() {\n}\n`);
  assert.ok(p.ok, p.error);
  const r = renderTeensy(p, 0.5);
  assert.equal(R.measure(r.left, r.sr, 0, Math.floor(0.09 * r.sr)).peak, 0, 'nothing before the delay time');
  assert.ok(R.measure(r.left, r.sr, Math.floor(0.2 * r.sr)).rms > 0.1);
});

// ------------------------------------------------------------------ the pretend boards (needs clang, avr-gcc)
function compileRun(code, { stdin = '' } = {}) {
  const d = mkdtempSync(join(tmpdir(), 'ww-boards-'));
  try {
    writeFileSync(join(d, 'main.cpp'), code);
    execFileSync('clang++', ['-O2', '-std=c++17', '-I', SIM, '-o', join(d, 'prog'), join(d, 'main.cpp')], { stdio: 'pipe' });
    const r = spawnSync(join(d, 'prog'), { cwd: d, input: stdin, encoding: 'utf8', timeout: 10000 });
    const wav = existsSync(join(d, 'out.wav')) ? readFileSync(join(d, 'out.wav')).toString('base64') : null;
    return { stdout: r.stdout, stderr: r.stderr, status: r.status, wav };
  } finally { rmSync(d, { recursive: true, force: true }); }
}
const have = tool => { try { execFileSync('/usr/bin/which', [tool], { stdio: 'pipe' }); return true; } catch (e) { return false; } };

if (have('clang++')) {
  test('the pretend Uno blinks and keeps time', () => {
    const r = compileRun(R.simProgram('void setup() {\n  pinMode(13, OUTPUT);\n  Serial.begin(9600);\n}\nvoid loop() {\n  digitalWrite(13, HIGH);\n  delay(200);\n  digitalWrite(13, LOW);\n  delay(300);\n  Serial.println(millis());\n}\n', { seconds: 2 }));
    const t = R.parseTrace(r.stderr);
    const b = R.blinks(t, 13);
    assert.equal(b.length, 4);
    assert.ok(Math.abs(b[0].on - 200) < 1 && Math.abs(b[0].off - 300) < 2);
    assert.equal(R.serialLines(r.stdout)[0], '500');
    assert.equal(t.end, 2000);
    assert.equal(r.wav, null, 'a slow blink makes no sound');
  });
  test('pots, tone and PWM', () => {
    const r = compileRun(R.simProgram('void setup() { pinMode(2, INPUT_PULLUP); }\nvoid loop() {\n  int v = analogRead(A0);\n  if (digitalRead(2) == LOW) tone(8, map(v, 0, 1023, 200, 800));\n  else noTone(8);\n  analogWrite(9, v / 4);\n  delay(100);\n}\n', { seconds: 1 }), { stdin: R.inputsText({ A0: [0, 1023], D2: [0, 0, 500] }) });
    const t = R.parseTrace(r.stderr);
    const tones = R.tonesOf(t);
    assert.ok(tones.length >= 4 && tones.every(x => x.t < 500), 'tones only while the button is held');
    assert.ok(tones[tones.length - 1].freq > tones[0].freq, 'pitch follows the pot');
    assert.ok(t.stats[9].distinct >= 8);
    assert.ok(r.wav, 'tone makes sound');
  });
  test('analogWrite on a pin without PWM says so', () => {
    const r = compileRun(R.simProgram('void setup() {}\nvoid loop() { analogWrite(7, 200); delay(10); }\n', { seconds: 0.1 }));
    assert.match(r.stderr, /can't do PWM/);
  });
  test('the pretend ESP32 serves a page and plays I2S', () => {
    const sketch = `#include <WiFi.h>\n#include <WebServer.h>\n#include <ESP_I2S.h>\nWebServer server(80);\nI2SClass i2s;\nfloat freq = 220, phase = 0;\nvoid setup() {\n  WiFi.softAP("x");\n  Serial.println(WiFi.softAPIP());\n  server.on("/", []() { server.send(200, "text/html", "<input type=range>"); });\n  server.on("/set", []() { freq = server.arg("freq").toFloat(); Serial.printf("freq %.0f\\n", freq); server.send(200, "text/plain", "ok"); });\n  server.begin();\n  i2s.begin(I2S_MODE_STD, 44100, I2S_DATA_BIT_WIDTH_16BIT, I2S_SLOT_MODE_STEREO);\n}\nvoid loop() {\n  server.handleClient();\n  int16_t b[128];\n  for (int i = 0; i < 128; i += 2) { phase += freq / 44100; if (phase >= 1) phase -= 1; b[i] = b[i + 1] = (int16_t)(sinf(phase * TWO_PI) * 8000); }\n  i2s.write((uint8_t *)b, sizeof(b));\n}\n`;
    const r = compileRun(R.simProgram(sketch, { seconds: 1 }), { stdin: R.inputsText({}, ['/', '/set?freq=660']) });
    const t = R.parseTrace(r.stderr);
    assert.equal(t.http[0].body, '<input type=range>');
    assert.match(r.stdout, /192\.168\.4\.1/);
    assert.match(r.stdout, /freq 660/);
    const w = R.parseWav(r.wav);
    assert.equal(w.channels, 2); assert.equal(w.sampleRate, 44100);
    assert.ok(Math.abs(R.measure(w.mono, w.sampleRate).hz - 660) < 10);
  });
  test('the pretend Daisy calls AudioCallback in blocks', () => {
    const code = `#include "daisy_seed.h"\n#include "daisysp.h"\nusing namespace daisy;\nusing namespace daisysp;\nDaisySeed hw;\nOscillator osc;\nvoid AudioCallback(AudioHandle::InputBuffer in, AudioHandle::OutputBuffer out, size_t size) {\n  osc.SetAmp(hw.adc.GetFloat(0));\n  for (size_t i = 0; i < size; i++) { float s = osc.Process(); out[0][i] = s; out[1][i] = s; }\n}\nint main(void) {\n  hw.Init();\n  hw.SetAudioBlockSize(48);\n  osc.Init(hw.AudioSampleRate());\n  osc.SetFreq(440);\n  hw.StartAudio(AudioCallback);\n  while (1) {}\n}\n`;
    const r = compileRun(code, { stdin: 'K0 0.5\n' });
    const t = R.parseTrace(r.stderr);
    assert.equal(t.daisy.block, 48); assert.equal(t.daisy.blocks, 2000);
    const w = R.parseWav(r.wav);
    assert.ok(Math.abs(R.measure(w.mono).hz - 440) < 3);
    assert.ok(Math.abs(R.measure(w.mono).peak - 0.5) < 0.02);
  });
}
if (have('avr-gcc')) {
  test('a sketch becomes real AVR code (sbi for digitalWrite)', () => {
    const d = mkdtempSync(join(tmpdir(), 'ww-avr-'));
    try {
      const sk = 'void setup() {\n  pinMode(13, OUTPUT);\n}\nvoid loop() {\n  digitalWrite(13, HIGH);\n  delay(500);\n  digitalWrite(13, LOW);\n  delay(500);\n}\n';
      writeFileSync(join(d, 'main.c'), R.avrProgram(sk).code);
      execFileSync('avr-gcc', ['-mmcu=atmega328p', '-Os', '-DF_CPU=16000000UL', '-o', 'main.elf', 'main.c'], { cwd: d, stdio: 'pipe' });
      const size = R.parseSize(execFileSync('avr-size', ['-A', 'main.elf'], { cwd: d, encoding: 'utf8' }));
      assert.ok(size.flash > 100 && size.flash < 400, 'tiny: ' + size.flash);
      const asm = execFileSync('avr-objdump', ['-d', '--no-show-raw-insn', 'main.elf'], { cwd: d, encoding: 'utf8' });
      const fromMain = R.tidyAsm(asm.split('\n').slice(asm.split('\n').findIndex(l => l.includes('<main>:'))).slice(0, 160).join('\n'));
      assert.match(fromMain, /<loop>:[\s\S]*sbi\s+0x05, 5/);
      // and one with everything in it still compiles
      const all = 'void setup() { Serial.begin(9600); pinMode(2, INPUT_PULLUP); }\nvoid loop() {\n  int v = analogRead(A0);\n  Serial.print("v ");\n  Serial.println(v);\n  Serial.println();\n  if (digitalRead(2) == LOW) tone(8, map(v, 0, 1023, 110, 880), 50); else noTone(8);\n  analogWrite(9, v / 4);\n  Serial.println(millis(), HEX);\n  Serial.println(random(5) + 0.5);\n  delay(20);\n}\n';
      writeFileSync(join(d, 'main.c'), R.avrProgram(all).code);
      execFileSync('avr-gcc', ['-mmcu=atmega328p', '-Os', '-DF_CPU=16000000UL', '-o', 'main.elf', 'main.c'], { cwd: d, stdio: 'pipe' });
    } finally { rmSync(d, { recursive: true, force: true }); }
  });
}

console.log(`\n${passed} passed${process.exitCode ? ', some failed' : ''}`);
