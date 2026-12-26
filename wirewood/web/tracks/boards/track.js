// boards: little computers. What a microcontroller is, then four real boards for sound: the
// ATmega328P of an Arduino Uno, the ESP32 (Wi-Fi, and a web page you write in HTML), the Teensy 4
// (the Audio Library: objects and patch cords) and the Daisy Seed (an AudioCallback, like the SP-1).
// Sketches run on pretend boards (sim/*.h compiled by clang on the Mac; teensy.js for the Teensy),
// and the "real chip" bench compiles your C for the real chips to show real sizes and assembly.
import { unoBench, chipBench, espBench, teensyBench, daisyBench, runSim } from './benches.js';
import * as R from './runtime.js';
import { readTeensy, renderTeensy } from './teensy.js';
import { DEEP, DEEP_PUZZLES } from './lessons-deep.js';

// ------------------------------------------------------------------ helpers the checks share
const compiled = r => r.stage === 'compile' ? 'It doesn\'t compile yet: ' + (r.line ? 'line ' + r.line + ': ' : '') + r.error : null;
const ran = r => compiled(r) || (r.ok === false && r.error ? r.error : null) || (!r.trace ? 'Press run.' : null);
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const ser = r => (r.serial || []).map(l => l.trim()).filter(Boolean);
const tones = r => r.trace ? R.tonesOf(r.trace) : [];
const stat = (r, p) => (r.trace && r.trace.stats[p]) || { writes: 0, pwms: 0, distinct: 0, toggles: 0, tones: 0 };
const code = r => r.code || '';
const tRan = r => r.ok === false ? (r.line ? 'line ' + r.line + ': ' : '') + r.error : !r.patch ? 'Press run.' : null;
const objOf = (r, type) => (r.objects || []).filter(o => o.type === type);
const callsOf = (r, method, obj) => (r.events || []).filter(e => e.method === method && (!obj || e.obj === obj));
const fed = (r, to) => (r.cords || []).filter(c => c.to === to);
const isType = (r, name, re) => { const o = (r.objects || []).find(x => x.name === name); return !!o && re.test(o.type); };
/** is there a path of cords from an object of type `a` to one of type `b`? */
function path(r, a, b) {
  const start = (r.objects || []).filter(o => a.test(o.type)).map(o => o.name);
  const seen = new Set(start), todo = [...start];
  while (todo.length) { const n = todo.pop(); for (const c of r.cords || []) if (c.from === n && !seen.has(c.to)) { seen.add(c.to); todo.push(c.to); } }
  return (r.objects || []).some(o => b.test(o.type) && seen.has(o.name) && !start.includes(o.name));
}
const dRan = r => compiled(r) || (r.ok === false && r.error ? r.error : null) || (!r.samples ? (r.error || 'No sound came back: does main() end with hw.StartAudio(AudioCallback)?') : null);
/** how many notes start in a sound: the loudness jumps up past half its top */
function attacks(samples, sr) {
  const env = R.envelope(samples, sr, 0.01), top = Math.max(...env, 1e-9);
  let n = 0, low = true;
  for (const e of env) { if (low && e > top * 0.5) { n++; low = false; } else if (e < top * 0.2) low = true; }
  return n;
}

// ------------------------------------------------------------------ the editor: C++ colours and the boards' words
const C_RULES = [
  [/\/\/.*/, 'c'], [/\/\*[\s\S]*?\*\//, 'c'], [/#\s*\w+.*/, 'm'], [/R"(\w*)\([\s\S]*?\)\1"/, 's'], [/'(?:\\.|[^'\\])'|"(?:\\.|[^"\\\n])*"/, 's'],
  [/\b(?:int|long|float|double|char|void|unsigned|signed|short|const|static|struct|typedef|return|if|else|for|while|do|switch|case|break|continue|sizeof|uint8_t|uint16_t|uint32_t|int16_t|int32_t|size_t|bool|byte|boolean|auto|class|public|private|template|namespace|using|true|false|nullptr|volatile|String)\b/, 'k'],
  [/\b(?:HIGH|LOW|INPUT|OUTPUT|INPUT_PULLUP|LED_BUILTIN|A[0-5]|WAVEFORM_\w+|WAVE_\w+|I2S_\w+|TWO_PI|PI)\b/, 'v'],
  [/\b(?:0x[0-9a-fA-F]+|0b[01]+|\d+(?:\.\d+)?f?)\b/, 'n'], [/[A-Za-z_]\w*(?=\s*\()/, 'f'], [/[{}()[\];,.]/, 'p'],
];
const BASE = ['void', 'int', 'long', 'unsigned', 'float', 'const', 'byte', 'bool', 'true', 'false', 'return', 'if', 'else', 'for', 'while', 'static',
  'uint8_t', 'int16_t', 'uint16_t', 'uint32_t', 'size_t', 'sinf', 'TWO_PI'];
const ARDUINO_WORDS = [...BASE, 'setup', 'loop', 'pinMode', 'digitalWrite', 'digitalRead', 'analogRead', 'analogWrite', 'tone', 'noTone', 'delay',
  'delayMicroseconds', 'millis', 'micros', 'map', 'constrain', 'random', 'randomSeed', 'Serial', 'Serial.begin', 'Serial.print', 'Serial.println',
  'Serial.printf', 'print', 'println', 'begin', 'HIGH', 'LOW', 'INPUT', 'OUTPUT', 'INPUT_PULLUP', 'LED_BUILTIN', 'A0', 'A1', 'A2', 'TCCR1B',
  'WiFi', 'WiFi.softAP', 'WiFi.begin', 'WiFi.softAPIP', 'WiFi.localIP', 'WebServer', 'server', 'server.on', 'server.send', 'server.arg',
  'server.begin', 'server.handleClient', 'handleClient', 'toFloat', 'toInt', 'I2SClass', 'i2s', 'i2s.setPins', 'i2s.begin', 'i2s.write',
  'setPins', 'I2S_MODE_STD', 'I2S_DATA_BIT_WIDTH_16BIT', 'I2S_SLOT_MODE_STEREO', 'text/html', 'text/plain'];
const TEENSY_WORDS = [...BASE, 'setup', 'loop', 'delay', 'random', 'AudioMemory', 'AudioConnection', 'patchCord', 'AudioSynthWaveform', 'AudioSynthWaveformSine',
  'AudioSynthWaveformDc', 'AudioSynthNoiseWhite', 'AudioSynthNoisePink', 'AudioSynthSimpleDrum', 'AudioMixer4', 'AudioAmplifier', 'AudioEffectEnvelope',
  'AudioEffectDelay', 'AudioEffectBitcrusher', 'AudioEffectMultiply', 'AudioEffectWaveshaper', 'AudioFilterStateVariable', 'AudioOutputI2S',
  'AudioOutputUSB', 'AudioInputI2S', 'AudioControlSGTL5000', 'begin', 'frequency', 'amplitude', 'gain', 'noteOn', 'noteOff', 'attack', 'hold',
  'decay', 'sustain', 'release', 'resonance', 'octaveControl', 'enable', 'volume', 'bits', 'sampleRate', 'pulseWidth', 'length', 'secondMix',
  'WAVEFORM_SINE', 'WAVEFORM_SAWTOOTH', 'WAVEFORM_SQUARE', 'WAVEFORM_TRIANGLE', 'WAVEFORM_PULSE', 'WAVEFORM_SAMPLE_HOLD', 'sgtl5000_1'];
const DAISY_WORDS = [...BASE, 'main', 'daisy', 'daisysp', 'using namespace', 'DaisySeed', 'hw', 'hw.Init', 'hw.SetAudioBlockSize', 'hw.AudioSampleRate',
  'hw.StartAudio', 'hw.SetLed', 'hw.adc', 'hw.adc.GetFloat', 'hw.adc.Init', 'hw.adc.Start', 'AdcChannelConfig', 'InitSingle', 'seed::A0', 'seed::A1',
  'AudioCallback', 'AudioHandle::InputBuffer', 'AudioHandle::OutputBuffer', 'Oscillator', 'Svf', 'AdEnv', 'Adsr', 'Metro', 'WhiteNoise', 'DelayLine',
  'Init', 'SetFreq', 'SetAmp', 'SetWaveform', 'SetRes', 'SetDrive', 'Process', 'Low', 'High', 'Band', 'Trigger', 'SetTime', 'SetMax', 'SetMin',
  'ADENV_SEG_ATTACK', 'ADENV_SEG_DECAY', 'Oscillator::WAVE_SIN', 'Oscillator::WAVE_SAW', 'Oscillator::WAVE_TRI', 'Oscillator::WAVE_SQUARE',
  'Oscillator::WAVE_POLYBLEP_SAW', 'mtof', 'fclamp', 'GetFloat', 'StartAudio', 'out[0][i]', 'out[1][i]'];
const lang = (words, snippets) => ({ rules: C_RULES, words, comment: '//', pairs: '()[]{}""\'\'', word: /[\w$.:]/,
  snippets: Object.assign({ for: 'for (int i = 0; i < $; i++) {\n  \n}', if: 'if ($) {\n  \n}', ife: 'if ($) {\n  \n} else {\n  \n}' }, snippets) });
const LANGS = {
  arduino: lang(ARDUINO_WORDS, { setup: 'void setup() {\n  $\n}\n\nvoid loop() {\n  \n}\n', pr: 'Serial.println($);', dw: 'digitalWrite($, HIGH);',
    on: 'server.on("/$", []() {\n  \n  server.send(200, "text/plain", "ok");\n});', page: 'const char page[] = R"html(\n$\n)html";' }),
  teensy: lang(TEENSY_WORDS, { cord: 'AudioConnection patchCord$(, 0, , 0);', setup: 'void setup() {\n  AudioMemory(20);\n  $\n}\n\nvoid loop() {\n  \n}\n' }),
  daisy: lang(DAISY_WORDS, { cb: 'void AudioCallback(AudioHandle::InputBuffer in, AudioHandle::OutputBuffer out, size_t size)\n{\n    for (size_t i = 0; i < size; i++)\n    {\n        $\n    }\n}',
    main: 'int main(void)\n{\n    hw.Init();\n    $\n    hw.StartAudio(AudioCallback);\n    while (1) {}\n}' }),
};

// ------------------------------------------------------------------ programs used more than once
const BARE_BLINK = String.raw`#include <avr/io.h>
#include <util/delay.h>

int main(void)
{
  DDRB = DDRB | (1 << 5);          // pin 13 is bit 5 of port B: make it an output

  while (1) {
    PORTB = PORTB | (1 << 5);      // switch bit 5 on: the LED lights
    _delay_ms(500);
    PORTB = PORTB & ~(1 << 5);     // switch bit 5 off
    _delay_ms(500);
  }
}
`;
const SP1_LED = String.raw`#include <stdint.h>

// the nRF52840's port 0, at fixed addresses in its memory
#define P0_DIRSET (*(volatile uint32_t *)0x50000518)
#define P0_OUTSET (*(volatile uint32_t *)0x50000508)
#define P0_OUTCLR (*(volatile uint32_t *)0x5000050C)

void led_setup(void) { P0_DIRSET = 1u << 29; }   // P0.29: the SP-1's first track LED
void led_on(void)    { P0_OUTSET = 1u << 29; }
void led_off(void)   { P0_OUTCLR = 1u << 29; }
`;
const BLINK = String.raw`void setup() {
  pinMode(13, OUTPUT);       // pin 13 has the L LED
}

void loop() {
  digitalWrite(13, HIGH);    // on (5 volts)
  delay(500);                // wait 500 milliseconds
  digitalWrite(13, LOW);     // off (0 volts)
  delay(500);
}
`;
const FAST = BLINK.replace('delay(500);                // wait 500 milliseconds', 'delay(100);                // wait 100 milliseconds').replace(/delay\(500\);\n}/, 'delay(100);\n}');
const HEART = String.raw`void setup() {
  pinMode(13, OUTPUT);
}

void beat() {                // a function of your own: one short flash
  digitalWrite(13, HIGH);
  delay(100);
  digitalWrite(13, LOW);
}

void loop() {
  beat();
  delay(100);
  beat();
  delay(700);
}
`;
const COUNT = String.raw`int count = 0;

void setup() {
  pinMode(13, OUTPUT);
  Serial.begin(9600);        // the USB cable becomes a text line, 9600 bits a second
}

void loop() {
  Serial.println(count);
  count = count + 1;
  digitalWrite(13, HIGH);
  delay(250);
  digitalWrite(13, LOW);
  delay(250);
}
`;
const POT = String.raw`void setup() {
  Serial.begin(9600);
}

void loop() {
  int value = analogRead(A0);   // 0 (0 volts) to 1023 (5 volts)
  Serial.println(value);
  delay(200);
}
`;
const TWO_TONES = String.raw`void setup() {
}

void loop() {
  tone(8, 440);      // a square wave at 440 Hz on pin 8, until told otherwise
  delay(200);
  tone(8, 660);
  delay(200);
}
`;
const THEREMIN = String.raw`void setup() {
}

void loop() {
  int value = analogRead(A0);
  int pitch = map(value, 0, 1023, 110, 880);   // 0..1023 becomes 110..880 Hz
  tone(8, pitch);
  delay(20);
}
`;
const BUTTON = String.raw`void setup() {
  pinMode(2, INPUT_PULLUP);    // pin 2 rests HIGH; the button pulls it to LOW
}

void loop() {
  int pitch = map(analogRead(A0), 0, 1023, 110, 880);
  if (digitalRead(2) == LOW) {
    tone(8, pitch);
  } else {
    noTone(8);
  }
  delay(20);
}
`;
const FADE = String.raw`void setup() {
  pinMode(9, OUTPUT);
}

void loop() {
  for (int b = 0; b < 256; b++) {
    analogWrite(9, b);        // 0 = always off ... 255 = always on
    delay(4);
  }
}
`;
const BYTEBEAT = String.raw`unsigned long t = 0;          // counts samples
unsigned long next = 0;       // when the next sample is due, in microseconds

void setup() {
  pinMode(9, OUTPUT);
  TCCR1B = (TCCR1B & 0b11111000) | 1;   // real Uno: pin 9's PWM at 31 kHz, too fast to hear
}

void loop() {
  while (micros() < next) { }           // wait for the next sample time
  next = next + 125;                    // 125 microseconds: 8000 samples a second
  byte s = t * ((t >> 5) | (t >> 8));   // the classic bytebeat, kept to 0..255 by byte
  analogWrite(9, s);
  t++;
}
`;
const BYTEBEAT2 = BYTEBEAT.replace('byte s = t * ((t >> 5) | (t >> 8));   // the classic bytebeat, kept to 0..255 by byte', 'byte s = (t * 5 & t >> 7) | (t * 3 & t >> 10);');
const ESP_HELLO = String.raw`#include <WiFi.h>
#include <WebServer.h>

WebServer server(80);         // a web server, on port 80 like any website

const char page[] = R"html(
<!doctype html>
<h1>hello from the ESP32</h1>
)html";

void setup() {
  Serial.begin(115200);
  WiFi.softAP("wirewood", "listen1234");   // the ESP32 makes its own Wi-Fi network
  Serial.println(WiFi.softAPIP());         // the address to type on your phone
  server.on("/", []() {                    // when someone asks for "/"...
    server.send(200, "text/html", page);   // ...send them the page
  });
  server.begin();
}

void loop() {
  server.handleClient();      // answer anyone who's asking
  delay(2);
}
`;
const ESP_MINE = ESP_HELLO.replace('<h1>hello from the ESP32</h1>', '<h1>the drone box</h1>\n<p>a synth that lives in a chip, on its own Wi-Fi</p>');
const ESP_SLIDER = String.raw`#include <WiFi.h>
#include <WebServer.h>

WebServer server(80);
float freq = 220;

const char page[] = R"html(
<!doctype html>
<h1>the drone box</h1>
<input type="range" min="55" max="880" value="220"
  oninput="fetch('/set?freq=' + this.value)">
)html";

void setup() {
  Serial.begin(115200);
  WiFi.softAP("wirewood", "listen1234");
  server.on("/", []() {
    server.send(200, "text/html", page);
  });
  server.on("/set", []() {
    freq = server.arg("freq").toFloat();   // the number after ?freq=
    Serial.printf("freq %.0f\n", freq);
    server.send(200, "text/plain", "ok");
  });
  server.begin();
}

void loop() {
  server.handleClient();
  delay(2);
}
`;
const ESP_SYNTH = String.raw`#include <WiFi.h>
#include <WebServer.h>
#include <ESP_I2S.h>

WebServer server(80);
I2SClass i2s;
float freq = 220;
float phase = 0;

const char page[] = R"html(
<!doctype html>
<h1>the drone box</h1>
<input type="range" min="55" max="880" value="220"
  oninput="fetch('/set?freq=' + this.value)">
)html";

void setup() {
  Serial.begin(115200);
  WiFi.softAP("wirewood", "listen1234");
  server.on("/", []() {
    server.send(200, "text/html", page);
  });
  server.on("/set", []() {
    freq = server.arg("freq").toFloat();
    Serial.printf("freq %.0f\n", freq);
    server.send(200, "text/plain", "ok");
  });
  server.begin();
  i2s.setPins(26, 25, 22);     // BCK, LRCK, DIN of the PCM5102
  i2s.begin(I2S_MODE_STD, 44100, I2S_DATA_BIT_WIDTH_16BIT, I2S_SLOT_MODE_STEREO);
}

void loop() {
  server.handleClient();
  int16_t buf[256];            // 128 moments, left and right
  for (int i = 0; i < 256; i += 2) {
    phase = phase + freq / 44100.0;
    if (phase >= 1) phase = phase - 1;
    int16_t s = sinf(phase * TWO_PI) * 8000;
    buf[i] = s;                // left
    buf[i + 1] = s;            // right
  }
  i2s.write((uint8_t *)buf, sizeof(buf));   // waits until the DAC has room
}
`;
const T_SINE = String.raw`#include <Audio.h>

AudioSynthWaveform     voice;
AudioOutputI2S         out;
AudioControlSGTL5000   shield;
AudioConnection        cord1(voice, 0, out, 0);   // voice -> left
AudioConnection        cord2(voice, 0, out, 1);   // voice -> right

void setup() {
  AudioMemory(10);             // blocks of 128 samples for the objects to share
  shield.enable();             // wake up the audio shield's chip
  shield.volume(0.5);
  voice.begin(0.4, 220, WAVEFORM_SINE);
}

void loop() {
}
`;
const T_SAW = T_SINE.replace('voice.begin(0.4, 220, WAVEFORM_SINE);', 'voice.begin(0.4, 110, WAVEFORM_SAWTOOTH);');
const T_FILTER = String.raw`#include <Audio.h>

AudioSynthWaveform       voice;
AudioFilterStateVariable filter;
AudioOutputI2S           out;
AudioControlSGTL5000     shield;
AudioConnection          cord1(voice, 0, filter, 0);   // voice -> filter
AudioConnection          cord2(filter, 0, out, 0);     // filter's low-pass -> left
AudioConnection          cord3(filter, 0, out, 1);     // ... and right

void setup() {
  AudioMemory(10);
  shield.enable();
  shield.volume(0.5);
  voice.begin(0.4, 110, WAVEFORM_SAWTOOTH);
  filter.frequency(600);
  filter.resonance(3);
}

void loop() {
}
`;
const T_ENV = String.raw`#include <Audio.h>

AudioSynthWaveform       voice;
AudioFilterStateVariable filter;
AudioEffectEnvelope      env;
AudioOutputI2S           out;
AudioControlSGTL5000     shield;
AudioConnection          cord1(voice, 0, filter, 0);
AudioConnection          cord2(filter, 0, env, 0);
AudioConnection          cord3(env, 0, out, 0);
AudioConnection          cord4(env, 0, out, 1);

void setup() {
  AudioMemory(10);
  shield.enable();
  shield.volume(0.5);
  voice.begin(0.5, 110, WAVEFORM_SAWTOOTH);
  filter.frequency(600);
  filter.resonance(3);
  env.attack(2);
  env.decay(120);
  env.sustain(0.2);
  env.release(80);
}

void loop() {
  env.noteOn();
  delay(150);
  env.noteOff();
  delay(150);
}
`;
const D_SINE = String.raw`#include "daisy_seed.h"

using namespace daisy;

DaisySeed hw;
float phase = 0;

void AudioCallback(AudioHandle::InputBuffer in, AudioHandle::OutputBuffer out, size_t size)
{
    for (size_t i = 0; i < size; i++)
    {
        float s = sinf(phase * 6.2831853f) * 0.4f;
        phase += 220.0f / 48000.0f;
        if (phase >= 1.0f) phase -= 1.0f;
        out[0][i] = s;      // left
        out[1][i] = s;      // right
    }
}

int main(void)
{
    hw.Init();
    hw.SetAudioBlockSize(48);        // 48 samples a block: one millisecond at 48 kHz
    hw.StartAudio(AudioCallback);    // from now on the codec calls AudioCallback, forever
    while (1) {}
}
`;
const D_440 = D_SINE.replace('220.0f / 48000.0f', '440.0f / 48000.0f');
const D_SP = String.raw`#include "daisy_seed.h"
#include "daisysp.h"

using namespace daisy;
using namespace daisysp;

DaisySeed hw;
Oscillator osc;
Svf filter;

void AudioCallback(AudioHandle::InputBuffer in, AudioHandle::OutputBuffer out, size_t size)
{
    float knob = hw.adc.GetFloat(0);          // 0 to 1
    filter.SetFreq(100.0f + knob * 3000.0f);  // the knob opens the filter
    for (size_t i = 0; i < size; i++)
    {
        filter.Process(osc.Process());
        out[0][i] = out[1][i] = filter.Low();
    }
}

int main(void)
{
    hw.Init();
    hw.SetAudioBlockSize(48);
    AdcChannelConfig knob;
    knob.InitSingle(seed::A0);                // a pot on pin A0
    hw.adc.Init(&knob, 1);
    hw.adc.Start();
    osc.Init(hw.AudioSampleRate());
    osc.SetWaveform(Oscillator::WAVE_SAW);
    osc.SetFreq(55.0f);
    osc.SetAmp(0.5f);
    filter.Init(hw.AudioSampleRate());
    filter.SetRes(0.7f);
    hw.StartAudio(AudioCallback);
    while (1) {}
}
`;
const D_PLUCK = String.raw`#include "daisy_seed.h"
#include "daisysp.h"

using namespace daisy;
using namespace daisysp;

DaisySeed hw;
Oscillator osc;
Metro tick;
AdEnv env;

void AudioCallback(AudioHandle::InputBuffer in, AudioHandle::OutputBuffer out, size_t size)
{
    for (size_t i = 0; i < size; i++)
    {
        if (tick.Process()) env.Trigger();   // every tick: start the envelope again
        float s = osc.Process() * env.Process();
        out[0][i] = out[1][i] = s;
    }
}

int main(void)
{
    hw.Init();
    float sr = hw.AudioSampleRate();
    osc.Init(sr);
    osc.SetWaveform(Oscillator::WAVE_TRI);
    osc.SetFreq(330.0f);
    osc.SetAmp(0.5f);
    tick.Init(4.0f, sr);                     // four ticks a second
    env.Init(sr);
    env.SetTime(ADENV_SEG_ATTACK, 0.005f);
    env.SetTime(ADENV_SEG_DECAY, 0.15f);
    hw.StartAudio(AudioCallback);
    while (1) {}
}
`;
const C_CALLBACK = String.raw`#include <math.h>
#include <stddef.h>

static float phase;

// the heart of a Daisy program, in plain C: fill one block of samples
void callback(const float *in, float *out, size_t size)
{
    for (size_t i = 0; i < size; i++) {
        out[i] = sinf(phase * 6.2831853f) * 0.4f;
        phase += 220.0f / 48000.0f;
        if (phase >= 1.0f) phase -= 1.0f;
    }
}
`;
const SOS = String.raw`void setup() {
  pinMode(13, OUTPUT);
}

void flash(int ms) {
  digitalWrite(13, HIGH);
  delay(ms);
  digitalWrite(13, LOW);
  delay(200);
}

void loop() {
  for (int i = 0; i < 3; i++) flash(200);   // S
  for (int i = 0; i < 3; i++) flash(600);   // O
  for (int i = 0; i < 3; i++) flash(200);   // S
  delay(1400);
}
`;
const SCALE = String.raw`int notes[] = {262, 294, 330, 349, 392, 440, 494, 523};

void setup() {
  for (int i = 0; i < 8; i++) {
    tone(8, notes[i], 200);
    delay(250);
  }
}

void loop() {
}
`;
const DIMMER = String.raw`void setup() {
  pinMode(9, OUTPUT);
}

void loop() {
  int value = analogRead(A0);
  analogWrite(9, value / 4);   // 0..1023 becomes 0..255
  delay(10);
}
`;
const T_CHORD = String.raw`#include <Audio.h>

AudioSynthWaveform     root;
AudioSynthWaveform     third;
AudioSynthWaveform     fifth;
AudioMixer4            mixer;
AudioOutputI2S         out;
AudioControlSGTL5000   shield;
AudioConnection        c1(root, 0, mixer, 0);
AudioConnection        c2(third, 0, mixer, 1);
AudioConnection        c3(fifth, 0, mixer, 2);
AudioConnection        c4(mixer, 0, out, 0);
AudioConnection        c5(mixer, 0, out, 1);

void setup() {
  AudioMemory(10);
  shield.enable();
  shield.volume(0.5);
  root.begin(0.3, 220, WAVEFORM_TRIANGLE);
  third.begin(0.3, 275, WAVEFORM_TRIANGLE);
  fifth.begin(0.3, 330, WAVEFORM_TRIANGLE);
}

void loop() {
}
`;
const D_TREM = String.raw`#include "daisy_seed.h"
#include "daisysp.h"

using namespace daisy;
using namespace daisysp;

DaisySeed hw;
Oscillator osc;
Oscillator lfo;

void AudioCallback(AudioHandle::InputBuffer in, AudioHandle::OutputBuffer out, size_t size)
{
    for (size_t i = 0; i < size; i++)
    {
        float wobble = 0.5f + 0.5f * lfo.Process();   // 0..1, six times a second
        float s = osc.Process() * wobble;
        out[0][i] = out[1][i] = s;
    }
}

int main(void)
{
    hw.Init();
    float sr = hw.AudioSampleRate();
    osc.Init(sr);
    osc.SetFreq(220.0f);
    osc.SetAmp(0.5f);
    lfo.Init(sr);
    lfo.SetFreq(6.0f);
    lfo.SetAmp(1.0f);
    hw.StartAudio(AudioCallback);
    while (1) {}
}
`;

// ------------------------------------------------------------------ the track
export default {
  id: 'boards', name: 'boards', tagline: 'ATmega, ESP32, Teensy, Daisy', glyph: 'μC', color: '#3f7a46', ink: '#eaf5e4', order: 10.5, hp: 8,
  lang: 'arduino',
  languages: LANGS,
  css: 'tracks/boards/style.css',
  about: `<p>Inside the SP-1, the Teletype and every Eurorack module with a screen is a <b>microcontroller</b>: a whole small computer
    (processor, memory and pins) on one chip, running one program, with no operating system. This module is about the four little computers
    people build sound things with: the <b>ATmega328P</b> of an Arduino Uno, the <b>ESP32</b> (Wi-Fi, and a web page you write in HTML),
    the <b>Teensy 4</b> (its Audio Library is a modular in C++: objects and patch cords) and the electrosmith <b>Daisy Seed</b>
    (an AudioCallback, exactly like the SP-1's render).</p>
    <p>Your code runs on pretend boards here: real C++, compiled on your Mac, against a pretend clock and pretend pins, so you can watch an
    LED blink and hear a sketch without a board on the desk. Then the "real chip" bench compiles the same code for the real chip, and shows you
    how many bytes it takes and the instructions it becomes. When you plug a real board in, the same sketch goes onto it.</p>`,
  benches: { uno: unoBench, chip: chipBench, esp32: espBench, teensy: teensyBench, daisy: daisyBench },

  lessons: [
    // ---------------------------------------------------------------- 1
    {
      id: 'mcu', title: 'a computer on one chip', minutes: 10, bench: 'chip', lang: 'c',
      blurb: 'processor, memory and pins, no operating system: what a microcontroller is',
      steps: [
        {
          say: `<p>Your Mac runs macOS, and macOS runs hundreds of programs at once. A <b>microcontroller</b> is a computer so small
            it runs <i>one</i> program, with nothing underneath it. Everything is on one chip:</p>
            <ul><li>a <b>processor</b> (CPU) that does one instruction after another, millions a second</li>
            <li><b>flash</b>: memory that keeps the program when the power is off (like the SP-1 keeps its dreams)</li>
            <li><b>RAM</b>: scratch paper for the numbers it's working on, gone when the power goes</li>
            <li><b>pins</b>: legs that the program can switch on and off, or listen to</li></ul>
            <p>Power arrives, and the program starts. It never ends: there is nowhere to go back to.</p>
            <table><tr><th>chip</th><th>in</th><th>speed</th><th>flash</th><th>RAM</th></tr>
            <tr><td>ATmega328P</td><td>Arduino Uno, Nano</td><td>16 MHz, 8-bit</td><td>32 KB</td><td>2 KB</td></tr>
            <tr><td>AVR32 UC3B0512</td><td>your Teletype</td><td>up to 60 MHz, 32-bit</td><td>512 KB</td><td>96 KB</td></tr>
            <tr><td>nRF52840</td><td>your SP-1</td><td>64 MHz Cortex-M4F</td><td>1 MB</td><td>256 KB</td></tr>
            <tr><td>ESP32</td><td>DevKit boards</td><td>2 × 240 MHz</td><td>4 MB (outside)</td><td>520 KB</td></tr>
            <tr><td>i.MX RT1062</td><td>Teensy 4.0 / 4.1</td><td>600 MHz Cortex-M7</td><td>2 / 8 MB</td><td>1 MB</td></tr>
            <tr><td>STM32H750</td><td>Daisy Seed</td><td>480 MHz Cortex-M7</td><td>128 KB + 8 MB</td><td>1 MB + 64 MB</td></tr></table>
            <p class="aside">MHz is millions of ticks a second. The Uno's 2 KB of RAM is less than this paragraph of text takes in your browser.</p>`,
        },
        {
          quiz: { q: 'You plug a microcontroller into power. What runs?', options: ['an operating system, which you then ask to open your program',
            'the one program in its flash, straight away, forever', 'nothing until a computer sends it a program over USB'], answer: 1,
            why: 'Yes. No desktop, no files: the chip starts at the first instruction of your program and keeps going. That\'s why an SP-1 or a Eurorack module is ready the moment it\'s on.',
            wrong: { 0: 'There\'s no room (or need) for one: just your program.', 2: 'The program stays in flash with the power off, so it runs on its own.' } },
        },
        {
          say: `<p>Here's a blink for the Uno's chip in plain C, talking to it directly. A chip's pins are controlled by <b>registers</b>:
            little 8-switch boxes at fixed places in its memory. <code>DDRB</code> says which pins of "port B" are outputs, <code>PORTB</code>
            says which are on. The Uno's pin 13 (with the LED) is switch number 5 of port B.</p>
            <ul><li><code>1 &lt;&lt; 5</code> is the number with only switch 5 on: binary <code>00100000</code></li>
            <li><code>x | (1 &lt;&lt; 5)</code> turns switch 5 on and leaves the others alone; <code>x &amp; ~(1 &lt;&lt; 5)</code> turns it off</li></ul>
            <p><b>▶ run</b> sends it to <code>avr-gcc</code>, the real compiler for the ATmega328P, and shows how many bytes it needs and the
            instructions it became.</p>`,
          task: 'Run it, and look at the flash bar: how much of the 32 KB does a blink need?',
          code: BARE_BLINK,
          check: r => r.ok === false ? r.error : r.target !== 'avr' ? 'Pick the ATmega328P tab above the sizes, then run.' : r.flash < 1024 ? true : 'It should be a few hundred bytes.',
          solution: BARE_BLINK, target: 'avr',
        },
        {
          quiz: { q: 'In the assembly you can find <code>sbi 0x05, 5</code> and <code>cbi 0x05, 5</code>. 0x05 is PORTB. What do they do?',
            options: ['set and clear bit 5 of PORTB: LED on, LED off', 'subtract and compare', 'send a byte to the USB port'], answer: 0,
            why: 'Yes: "set bit in I/O register" and "clear bit". Your whole C line became one instruction of two bytes, done in two ticks of the 16 MHz clock.' },
        },
        {
          say: `<p>The same idea on your SP-1's nRF52840. It's a 32-bit chip, so its registers are 32 switches wide, and it has a nicer
            trick: writing a 1 to <code>OUTSET</code> turns that pin on, writing a 1 to <code>OUTCLR</code> turns it off, and the
            other pins are never touched. P0.29 is the SP-1's first track LED.</p>
            <p><code>volatile</code> tells the compiler "this address is hardware: really write to it every time". The
            <code>(volatile uint32_t *)0x50000508</code> means "the 32-bit number living at address 0x50000508".</p>`,
          task: 'The bench has switched to the <b>nRF52840</b> tab: run this, and find the <code>str</code> (store) instruction that lights the LED.',
          code: SP1_LED,
          check: r => r.ok === false ? r.error : r.target !== 'm4' ? 'Choose the nRF52840 (the SP-1) tab, then run.' : /\bstr\b/.test(r.asm) ? true : 'Look for str in the assembly.',
          solution: SP1_LED, target: 'm4',
        },
      ],
      outro: `A chip, its registers, and the compiler that turns C into its instructions. Everything after this is friendlier names for the same switches. (The <a href="#/track/chip">chip</a> module goes deeper into assembly.)`,
    },

    // ---------------------------------------------------------------- 2
    {
      id: 'blink', title: 'Arduino: setup and loop', minutes: 12, bench: 'uno',
      blurb: 'the Uno, pinMode and digitalWrite, delay, Serial, then your sketch on the real chip',
      steps: [
        {
          say: `<p>Arduino hides the <code>main()</code> from the last lesson and gives you two functions to fill in, a <b>sketch</b>:</p>
            <ul><li><code>setup()</code> runs once, when the board starts</li><li><code>loop()</code> runs again and again, forever</li></ul>
            <p>And friendlier names for the registers: <code>pinMode(13, OUTPUT)</code> instead of <code>DDRB</code>,
            <code>digitalWrite(13, HIGH)</code> instead of <code>PORTB</code>. HIGH is 5 volts on the pin, LOW is 0.
            <code>delay(500)</code> waits half a second.</p>
            <p>The language is C++ (C with a few extras). Every statement ends with <code>;</code>, and <code>{ }</code> hold
            what a function does, like a tag's opening and closing.</p>`,
          task: 'Run it, and watch the L LED (and pin 13\'s LED) on the board.',
          code: BLINK,
          check: r => ran(r) || (stat(r, 13).toggles >= 4 ? true : 'Pin 13 should switch on and off a few times.'),
          solution: BLINK,
        },
        {
          say: `<p>The pretend Uno runs your sketch for 3 seconds of Arduino time, writing down every pin change, then plays it back in
            real time. (On the real chip, <code>delay</code> just waits; here time jumps forward, so 3 seconds take a moment.)</p>`,
          task: 'Make it blink faster: 100 ms on, 100 ms off.',
          code: BLINK,
          check: r => {
            const e = ran(r); if (e) return e;
            const b = R.blinks(r.trace, 13);
            if (b.length < 3) return 'Pin 13 should blink several times.';
            return b.every(x => near(x.on, 100, 5) && (x.off == null || near(x.off, 100, 5))) ? true : `I see on for ${Math.round(b[0].on)} ms, off for ${Math.round(b[0].off)} ms: both should be 100.`;
          },
          hints: ['Both numbers in <code>delay( )</code> say how long.'],
          solution: FAST,
        },
        {
          say: `<p>You can make your own functions, like the <code>beat()</code> here. <code>void</code> means it gives nothing back; it
            just does things. It has to be written above where it's used.</p>`,
          task: 'Make a heartbeat: two quick 100 ms flashes with 100 ms between, then a 700 ms rest.',
          code: HEART.replace('  beat();\n  delay(100);\n  beat();\n  delay(700);', '  beat();\n  delay(700);'),
          check: r => {
            const e = ran(r); if (e) return e;
            const offs = R.blinks(r.trace, 13).map(b => b.off).filter(x => x != null).map(Math.round);
            return offs.some(x => near(x, 100, 5)) && offs.some(x => near(x, 700, 5)) ? true : 'Between the two flashes, 100 ms; after the pair, 700 ms. Call beat() twice in loop.';
          },
          solution: HEART,
        },
        {
          say: `<p>A board has no screen, but it can send text back over the USB cable: <code>Serial.begin(9600)</code> in setup, then
            <code>Serial.println(x)</code> sends <code>x</code> and a new line. In the Arduino IDE this shows in the <b>Serial Monitor</b>;
            here, in the console. It's how you see what the chip is thinking.</p>
            <p><code>int count = 0;</code> outside the functions makes a variable that keeps its value between loops.</p>`,
          task: 'Run it: the console should count 0, 1, 2… Then make it count up in twos.',
          code: COUNT,
          check: r => {
            const e = ran(r); if (e) return e;
            const n = ser(r).map(Number).filter(x => !isNaN(x));
            if (n.length < 3) return 'Print the count each time round with Serial.println(count).';
            return n.slice(1).every((x, i) => x - n[i] === 2) ? true : `It goes ${n.slice(0, 4).join(', ')}: add 2 each time.`;
          },
          solution: COUNT.replace('count = count + 1;', 'count = count + 2;'),
        },
        {
          say: `<p>Now the real thing. Open <b>on the real chip</b> under the board: this step compiles your sketch with avr-gcc for the
            ATmega328P, using a tiny Arduino core of Wirewood's own (<code>pinMode</code> and friends written straight onto the registers),
            and shows the size and the assembly. Your <code>loop</code> is in there: find the <code>sbi 0x05, 5</code>.</p>
            <p>The other buttons are for when you have an Uno or Nano: <b>compile with arduino-cli</b> uses the real Arduino core
            (a blink is about 900 bytes there: it does more for you), and <b>look for a plugged-in board</b> offers an upload.</p>`,
          task: 'Run to see the blink as real AVR code.',
          code: BLINK, real: true,
          check: r => r.ok === false ? (r.line ? 'line ' + r.line + ': ' : '') + r.error : r.flash == null ? 'Run it.' : r.flash < 32768 && /\b(sbi|cbi|out)\b/.test(r.asm) ? true : 'Look for the sbi lines.',
          solution: BLINK,
        },
      ],
      outro: `setup, loop, pins and Serial: every Arduino sketch ever written starts here.`,
    },

    // ---------------------------------------------------------------- 3
    {
      id: 'knob', title: 'a knob, a speaker, a button', minutes: 14, bench: 'uno',
      blurb: 'analogRead a pot, tone( ) a speaker, map( ), and INPUT_PULLUP',
      steps: [
        {
          say: `<p>A <b>pot</b> (potentiometer) is a resistor with a slider: its middle leg gives anything from 0 to 5 volts (it's a voltage
            divider, from the <a href="#/track/circuit">circuit</a> module). <code>analogRead(A0)</code> measures pin A0 and gives back a
            whole number from <b>0</b> (0 V) to <b>1023</b> (5 V): the chip's ADC has 10 bits, and 2<sup>10</sup> is 1024.</p>
            <p>Move the <b>pot on A0</b> slider under the board: the sketch runs again by itself.</p>`,
          task: 'Run it and watch the console. Move the pot and see the number follow.',
          code: POT,
          check: r => {
            const e = ran(r); if (e) return e;
            const a = r.inputs && r.inputs.A0, n = ser(r).map(Number).filter(x => !isNaN(x));
            if (!n.length) return 'Print analogRead(A0) with Serial.println.';
            return Array.isArray(a) ? (new Set(n).size >= 3 ? true : 'The values should change as the pot turns.') : n.includes(a) ? true : `The pot is at ${a}, but I see ${n[0]}.`;
          },
          solution: POT,
        },
        {
          say: `<p>A small speaker (through a 100 Ω resistor) on pin 8, and <code>tone(8, 440)</code> makes a square wave at 440 Hz on that pin,
            using one of the chip's timers, while your code carries on. <code>noTone(8)</code> stops it. Give it a third number,
            <code>tone(8, 440, 200)</code>, and it stops by itself after 200 ms.</p>`,
          task: 'Run the two-note siren, then change the second note to 330 Hz, an octave below 660.',
          code: TWO_TONES,
          check: r => {
            const e = ran(r); if (e) return e;
            const f = tones(r).map(t => Math.round(t.freq));
            return f.includes(440) && f.includes(330) ? true : f.length ? `I hear ${[...new Set(f)].join(' and ')} Hz: make the second one 330.` : 'Use tone(8, frequency).';
          },
          solution: TWO_TONES.replace('tone(8, 660);', 'tone(8, 330);'),
        },
        {
          say: `<p><code>map(value, 0, 1023, 110, 880)</code> rescales a number from one range to another: 0 becomes 110, 1023 becomes 880,
            512 lands near the middle. Pot to pitch: a theremin with a knob.</p>
            <p>This step turns the pot slowly from 0 to 1023 while the sketch runs (the box under the board is ticked), so you hear it glide.</p>`,
          task: 'Finish the theremin: map the pot to 110…880 Hz and play it with tone.',
          code: THEREMIN.replace('  int pitch = map(value, 0, 1023, 110, 880);   // 0..1023 becomes 110..880 Hz\n  tone(8, pitch);\n', '  // your turn: map value to a pitch, then play it with tone\n'),
          inputs: { A0: [0, 1023] },
          check: r => {
            const e = ran(r); if (e) return e;
            const t = tones(r);
            if (t.length < 5) return 'Call tone(8, pitch) each time round the loop.';
            const lo = Math.min(...t.map(x => x.freq)), hi = Math.max(...t.map(x => x.freq));
            return lo >= 100 && lo < 200 && hi > 800 && hi <= 890 ? true : `The pitch goes from ${Math.round(lo)} to ${Math.round(hi)} Hz: map 0..1023 to 110..880.`;
          },
          hints: ['<code>int pitch = map(value, 0, 1023, 110, 880);</code>', 'then <code>tone(8, pitch);</code>'],
          solution: THEREMIN,
        },
        {
          say: `<p>A button between pin 2 and GND. <code>pinMode(2, INPUT_PULLUP)</code> switches on a resistor inside the chip that holds
            pin 2 HIGH; pressing the button connects it to 0 V, so it reads LOW. Pressed = LOW, which feels backwards, and is how nearly
            every button on every synth is wired.</p>
            <p>This step's pretend finger holds the button from 1 to 2 seconds.</p>`,
          task: 'Make it play only while the button is held: <code>if (digitalRead(2) == LOW)</code> tone, <code>else</code> noTone.',
          code: THEREMIN.replace('void setup() {\n}', 'void setup() {\n  pinMode(2, INPUT_PULLUP);\n}'),
          inputs: { D2: [0, 1000, 2000] },
          check: r => {
            const e = ran(r); if (e) return e;
            const t = tones(r);
            if (!t.length) return 'No tone at all: play it when digitalRead(2) == LOW.';
            if (t.some(x => x.t < 990 || x.t > 2010)) return 'It plays when the button isn\'t pressed: put tone( ) inside the if, and noTone(8) in the else.';
            return true;
          },
          hints: ['<code>==</code> asks "equal?" (one <code>=</code> would set the value).'],
          solution: BUTTON,
        },
        {
          quiz: { q: 'Why INPUT_PULLUP, instead of a plain INPUT, for a button?', options: ['it makes the button louder',
            'without something holding it, an unconnected pin "floats" and reads random HIGHs and LOWs', 'the Uno only reads LOW'], answer: 1,
            why: 'Right: a pin connected to nothing picks up noise from the air and your hand. The pull-up gives it a definite HIGH until the button says otherwise.' },
        },
      ],
      outro: `Knobs, buttons and a speaker: the whole interface of most instruments. Next: the Uno makes real sound samples.`,
    },

    // ---------------------------------------------------------------- 4
    {
      id: 'pwm', title: '8-bit sound from an Uno', minutes: 14, bench: 'uno',
      blurb: 'analogWrite is PWM; a resistor and capacitor make it a DAC; bytebeat on the chip',
      steps: [
        {
          say: `<p>The Uno can't make in-between voltages: a pin is 0 V or 5 V. <code>analogWrite(9, 64)</code> cheats with
            <b>PWM</b> (pulse-width modulation): the pin switches on and off about 490 times a second, on for 64/255 of each cycle. An
            LED looks a quarter bright; a motor runs at a quarter speed. Only pins marked <b>~</b> can do it: 3, 5, 6, 9, 10, 11.</p>`,
          task: 'Run the fade, and watch pin 9\'s LED breathe.',
          code: FADE,
          check: r => ran(r) || (stat(r, 9).distinct >= 100 ? true : 'analogWrite(9, b) with b counting 0 to 255.'),
          solution: FADE,
        },
        {
          say: `<p>Make the PWM fast (31 kHz, with one line that sets the timer's register) and put a resistor and a capacitor after the pin:
            they smooth the pulses into the in-between voltage. That's a DAC (digital-to-analog converter) for two cheap parts. Now change
            the value 8000 times a second and you have 8-bit audio.</p>
            <p>This is bytebeat, as in the <a href="#/track/signal">signal</a> module, on the chip itself. <code>micros()</code> is the
            time in microseconds; the <code>while</code> waits until the next sample is due. <code>byte</code> holds 0..255 and quietly
            drops the rest, which is what makes bytebeat wrap round.</p>`,
          task: 'Run it and listen (the pretend RC filter is on the pin).',
          code: BYTEBEAT,
          check: r => {
            const e = ran(r); if (e) return e;
            const s = stat(r, 9), rate = s.pwms / (r.trace.end / 1000);
            if (s.pwms < 1000) return 'analogWrite(9, s) once a sample.';
            return near(rate, 8000, 400) ? true : `That's ${Math.round(rate)} samples a second; keep next = next + 125 for 8000.`;
          },
          solution: BYTEBEAT,
        },
        {
          task: 'Make it yours: change the formula on the <code>byte s =</code> line. Try <code>(t * 5 &amp; t &gt;&gt; 7) | (t * 3 &amp; t &gt;&gt; 10)</code>, or your own.',
          say: `<p><code>&gt;&gt;</code> shifts right (halves, again and again), <code>&amp;</code> keeps the bits two numbers share,
            <code>|</code> keeps the bits either has. Small changes, very different songs.</p>`,
          code: BYTEBEAT, keep: true,
          check: r => {
            const e = ran(r); if (e) return e;
            const line = (code(r).match(/byte\s+s\s*=([^;]*);/) || [])[1];
            if (!line) return 'Keep a line byte s = ...;';
            if (line.replace(/\s/g, '') === 't*((t>>5)|(t>>8))') return 'That\'s still the classic: change the formula.';
            return stat(r, 9).distinct >= 16 ? true : 'It barely moves: use t in a few places.';
          },
          solution: BYTEBEAT2,
        },
        {
          quiz: { q: 'At 8000 samples a second, how many ticks of the Uno\'s 16 MHz clock are there for each sample?',
            options: ['2', '2000', '16 million'], answer: 1,
            why: '16,000,000 ÷ 8000 = 2000. The SP-1 has about 1333 per sample (64 MHz at 48 kHz), but each of its ticks does 32-bit and floating-point work an 8-bit AVR needs dozens of ticks for. For serious Uno sound, the <b>Mozzi</b> library does all this properly (sensorium.github.io/Mozzi).' },
        },
        {
          say: `<p>Will it fit? Compile your bytebeat for the real ATmega328P.</p>`,
          task: 'Run to see its size on the real chip: flash out of 32 KB, RAM out of 2 KB.',
          code: BYTEBEAT, keep: true, real: true,
          check: r => r.ok === false ? (r.line ? 'line ' + r.line + ': ' : '') + r.error : r.flash == null ? 'Run it.' : r.flash < 32768 && r.ram < 2048 ? true : 'Too big for the chip.',
          solution: BYTEBEAT,
        },
      ],
      outro: `PWM, a filter, and a sample clock: the same three parts as every digital synth, on a 16 MHz chip.`,
    },

    // ---------------------------------------------------------------- 5
    {
      id: 'esp32', title: 'ESP32: a page that plays', minutes: 16, bench: 'esp32',
      blurb: 'Wi-Fi on a chip: it serves an HTML page with sliders, and sends sound to an I2S DAC',
      steps: [
        {
          say: `<p>The <b>ESP32</b> (by Espressif) is a few euros for two 240 MHz cores, 520 KB of RAM, <b>Wi-Fi and Bluetooth</b>.
            Its pins work at <b>3.3 V</b>, not 5. For sound it has <b>I2S</b>: three wires that carry samples to a DAC chip like the
            PCM5102, which gives a clean line output.</p>
            <p>You can program it the Arduino way (Arduino-ESP32: <code>setup</code>, <code>loop</code>, the same names) or with
            Espressif's own <b>ESP-IDF</b> (plain C, FreeRTOS tasks, more control). We'll use the Arduino way. The ESP32 needs its own
            core in arduino-cli, which isn't installed here; when you have a board, in Terminal:</p>
            <pre>arduino-cli config add board_manager.additional_urls \\
  https://espressif.github.io/arduino-esp32/package_esp32_index.json
arduino-cli core update-index
arduino-cli core install esp32:esp32</pre>
            <p>and its boards are then called <code>esp32:esp32:esp32</code>. Until then, the pretend ESP32 on the right.</p>`,
        },
        {
          say: `<p>Here's the part you already know: the ESP32 can be a <b>web server</b>, and the page it serves is your HTML.</p>
            <ul><li><code>WiFi.softAP("wirewood", "listen1234")</code> makes its own Wi-Fi network; join it on your phone and open
            <code>192.168.4.1</code></li>
            <li><code>server.on("/", ...)</code> says what to do when someone asks for the address "/"</li>
            <li><code>[]() { ... }</code> is a function with no name, like <code>() =&gt; { }</code> in JavaScript</li>
            <li><code>R"html( ... )html"</code> is a <b>raw string</b>: everything between, quotes and all, is text. (The
            <code>html</code> makes the end marker unique, so a <code>)"</code> in your page can't end it early.)</li></ul>`,
          task: 'Run it, then make the page yours: keep the <code>&lt;h1&gt;</code> and add a <code>&lt;p&gt;</code> under it.',
          code: ESP_HELLO,
          check: r => {
            const e = compiled(r); if (e) return e;
            if (r.page == null) return 'Nothing answered "/" with an HTML page: keep server.on("/", ...) and server.begin().';
            return /<h1[\s>]/i.test(r.page) && /<p[\s>]/i.test(r.page) ? true : 'The page needs an <h1> and a <p>.';
          },
          solution: ESP_MINE,
        },
        {
          say: `<p>A page can talk back. <code>fetch('/set?freq=440')</code> (JavaScript, in the page) asks the ESP32 for
            <code>/set</code>, carrying <code>freq=440</code>. On the chip, a second <code>server.on("/set", ...)</code> answers, and
            <code>server.arg("freq")</code> is the "440" (as text; <code>.toFloat()</code> makes it a number).</p>
            <p><code>oninput</code> on a range slider runs every time it moves: <code>this.value</code> is where it is.</p>`,
          task: 'Run it, then drag the slider in the page: the console shows each request reaching the chip.',
          code: ESP_SLIDER, requests: ['/', '/set?freq=660'],
          check: r => {
            const e = compiled(r); if (e) return e;
            if (r.page != null && !/type=["']?range/.test(r.page)) return 'The page needs an <input type="range">.';
            if (r.page != null && !/fetch\(['"`]\/set/.test(r.page)) return 'The slider should fetch(\'/set?freq=\' + this.value).';
            return ser(r).some(l => /^freq \d+/.test(l)) ? true : 'The /set handler should print the new freq with Serial.printf.';
          },
          solution: ESP_SLIDER,
        },
        {
          say: `<p>Now the sound. <code>I2SClass</code> (from <code>ESP_I2S.h</code>) sends samples to the PCM5102: three pins, 44100
            samples a second, 16 bits, stereo. <code>loop()</code> fills a buffer of 128 stereo samples with a sine wave and
            <code>i2s.write</code>s it; write waits until the DAC has room, so the loop runs exactly as fast as the sound needs.</p>
            <p>Between buffers, <code>server.handleClient()</code> answers the page. One chip: a web server and a synth.</p>`,
          task: 'Run it, then move the slider: the drone follows your page.',
          code: ESP_SYNTH, requests: ['/', '/set?freq=330'],
          check: r => {
            const e = compiled(r); if (e) return e;
            if (!r.samples) return 'No sound: i2s.begin in setup, i2s.write in loop.';
            const f = +((ser(r).filter(l => /^freq/.test(l)).pop() || 'freq 220').split(' ')[1]);
            const hz = r.info.hz;
            return near(hz, f, f * 0.04) ? true : `The page asked for ${f} Hz but I hear about ${Math.round(hz)}.`;
          },
          solution: ESP_SYNTH,
        },
        {
          quiz: { q: 'Where does the page\'s HTML live when the ESP32 serves it?', options: ['on a website the ESP32 downloads it from',
            'in the chip\'s flash, as a string inside your program', 'on your phone'], answer: 1,
            why: 'Yes: the R"html( )html" string is part of the program, so the whole instrument, page and all, is one file in one chip. No internet needed.' },
        },
      ],
      outro: `HTML on a chip, controlling a synth on the same chip: a Wi-Fi sound sculpture is now a weekend.`,
    },

    // ---------------------------------------------------------------- 6
    {
      id: 'teensy', title: 'Teensy: patch cords in C++', minutes: 15, bench: 'teensy', lang: 'teensy',
      blurb: 'the Audio Library: objects like modules, AudioConnection like cables',
      steps: [
        {
          say: `<p>The <b>Teensy 4</b> (PJRC) is a 600 MHz Cortex-M7 with 1 MB of RAM on a board the size of a stick of gum. With its
            <b>audio shield</b> (an SGTL5000 codec) and the <b>Teensy Audio Library</b>, it's a modular synth in C++:</p>
            <ul><li>each <b>object</b> is a module: <code>AudioSynthWaveform voice;</code></li>
            <li>each <b>AudioConnection</b> is a patch cable: from an object's output to another's input</li></ul>
            <p>It's your Sleepcousonique, nearly word for word: <code>the voice is sine 3</code> is an object, and
            <code>voice -&gt; out</code> is a cord. Under the bench, the patch is written that way too.</p>
            <p><code>AudioMemory(10)</code> gives the library blocks of 128 samples to pass along the cords, and
            <code>shield.enable()</code> wakes the codec up. Forget either and a real Teensy is silent (the pretend one too).</p>`,
          task: 'Run it. Then make the voice a sawtooth at 110 Hz.',
          code: T_SINE,
          check: r => {
            const e = tRan(r); if (e) return e;
            const b = callsOf(r, 'begin', 'voice')[0];
            if (!b) return 'Keep voice.begin(amplitude, frequency, waveform) in setup.';
            return b.args[1] === 110 && b.args[2] === 1 ? true : 'begin(0.4, 110, WAVEFORM_SAWTOOTH).';
          },
          solution: T_SAW,
        },
        {
          say: `<p>Patch a filter in. <code>AudioFilterStateVariable</code> has two inputs (0: the sound, 1: a control to sweep it) and
            <b>three outputs</b> at once: 0 low-pass, 1 band-pass, 2 high-pass. A cord says which: <code>(filter, 0, out, 0)</code>
            is "filter's output 0 to out's input 0".</p>
            <p>The Audio Design Tool (pjrc.com/teensy/gui) lets you draw this with the mouse and gives you exactly these lines.</p>`,
          task: 'Put the filter between voice and out: voice → filter, and the filter\'s low-pass to both sides of out. Set its frequency.',
          code: T_SAW,
          check: r => {
            const e = tRan(r); if (e) return e;
            const f = objOf(r, 'AudioFilterStateVariable')[0];
            if (!f) return 'Add an AudioFilterStateVariable object.';
            if (!fed(r, f.name).some(c => isType(r, c.from, /Waveform/))) return 'A cord from voice to the filter\'s input 0.';
            if (!path(r, /FilterStateVariable/, /Output/)) return 'A cord from the filter to out.';
            if (fed(r, 'out').some(c => c.from === 'voice')) return 'Take the cords from voice to out away: the sound should go through the filter.';
            return callsOf(r, 'frequency', f.name).length ? true : `Call ${f.name}.frequency(600) in setup.`;
          },
          solution: T_FILTER,
        },
        {
          quiz: { q: 'Two cords both go into <code>out</code>\'s input 0. What happens on a Teensy?', options: ['they mix', 'only one is listened to: you need an AudioMixer4 to join them',
            'the Teensy restarts'], answer: 1,
            why: 'Right: an input takes one cord. Unlike voltages in Eurorack, blocks of samples don\'t add up by themselves: AudioMixer4 adds four inputs, each with its own gain.' },
        },
        {
          say: `<p>An <code>AudioEffectEnvelope</code> is a VCA with its own ADSR: <code>noteOn()</code> opens it, <code>noteOff()</code>
            lets it close. <code>loop()</code> can play it: everything there runs again and again, with <code>delay(ms)</code> between,
            while the library keeps the sound going underneath.</p>`,
          task: 'Run the sequence, then make it faster: notes every 100 ms (two delays of 50 and 50, or your own rhythm).',
          code: T_ENV,
          check: r => {
            const e = tRan(r); if (e) return e;
            if (!path(r, /Envelope/, /Output/)) return 'The envelope should be on the way to out.';
            const on = callsOf(r, 'noteOn').length;
            return on >= 25 ? true : `${on} notes in 3 seconds: shorten the delays for more.`;
          },
          solution: T_ENV.replace('delay(150);\n  env.noteOff();\n  delay(150);', 'delay(50);\n  env.noteOff();\n  delay(50);'),
        },
        {
          say: `<p>Two more things that make Teensy loved for instruments. Set <b>Tools → USB Type → MIDI</b> in the Arduino IDE (with
            Teensyduino) and it plugs in as a USB MIDI device: <code>usbMIDI.sendNoteOn(60, 100, 1)</code>, and incoming notes with
            <code>usbMIDI.read()</code>. Choose <b>Audio</b> and it's a USB sound card: an <code>AudioOutputUSB</code> object sends the
            patch straight into your Mac. No drivers.</p>`,
          quiz: { q: 'You want a box with 16 knobs that controls Ableton over USB. Which is the easiest start?', options: ['an Arduino Uno', 'a Teensy, set to USB MIDI', 'a Daisy Seed'], answer: 1,
            why: 'Yes: the Teensy is a USB MIDI device with one menu choice. The Uno\'s USB is a separate chip that only does serial.' },
        },
      ],
      outro: `Objects and cords: the same shape as a modular, Sleepcousonique, Max and the Nord Modular. Teensy just writes it in C++.`,
    },

    // ---------------------------------------------------------------- 7
    {
      id: 'daisy', title: 'Daisy: the AudioCallback', minutes: 16, bench: 'daisy', lang: 'daisy',
      blurb: 'blocks of samples, like the SP-1 and a VST; DaisySP; the same code on a real Cortex-M7',
      steps: [
        {
          say: `<p>The electrosmith <b>Daisy Seed</b>: a 480 MHz Cortex-M7, a 24-bit stereo audio codec, 64 MB of SDRAM (seconds and seconds
            of delay lines), on a board made for audio. It's inside many Eurorack modules and pedals.</p>
            <p>A Daisy program hands one function to the audio hardware: the <b>AudioCallback</b>. Every millisecond, the codec says
            "I need 48 more samples", and your function fills <code>out[0][i]</code> (left) and <code>out[1][i]</code> (right).
            That's exactly how your SP-1's firmware works (a render that fills 96 frames at a time, and Sleepcousonique's places fill
            <code>n-&gt;out[k][i]</code>), and exactly a VST's <code>processBlock</code> (the <a href="#/track/plug">plug</a> module).</p>
            <p><code>hw.StartAudio(AudioCallback)</code> starts it; on the real board <code>main</code> then carries on with the
            <code>while (1)</code> while the callback is called in between. Here it renders 2 seconds and stops.</p>`,
          task: 'Run it, then make it 440 Hz.',
          code: D_SINE,
          check: r => {
            const e = dRan(r); if (e) return e;
            return near(r.info.hz, 440, 5) ? true : `I hear about ${Math.round(r.info.hz)} Hz: change 220.0f.`;
          },
          hints: ['<code>f</code> after a number makes it a <code>float</code> (a number with a point), the kind the chip\'s FPU is fast at.'],
          solution: D_440,
        },
        {
          say: `<p>The block size is a choice: <code>hw.SetAudioBlockSize(4)</code> calls you 12,000 times a second with 4 samples each
            (quick to react to a knob, more overhead); 256 calls you less often, with more latency. The status line under the scope
            counts the calls.</p>`,
          task: 'Change the block size to 4 and run it: how many times was AudioCallback called?',
          code: D_440, keep: true,
          check: r => {
            const e = dRan(r); if (e) return e;
            return r.daisy && r.daisy.block === 4 ? true : `The block is ${r.daisy ? r.daisy.block : '?'} samples: SetAudioBlockSize(4).`;
          },
          solution: D_440.replace('hw.SetAudioBlockSize(48);', 'hw.SetAudioBlockSize(4); '),
        },
        {
          say: `<p><b>DaisySP</b> is a library of synth parts: <code>Oscillator</code>, <code>Svf</code> (filter), envelopes, delays,
            reverbs, drums. Each one: <code>Init(samplerate)</code> once in main, settings, then <code>Process()</code> once per sample in
            the callback.</p>
            <p>A knob is a pot on an ADC pin: <code>hw.adc.GetFloat(0)</code> is 0 to 1. Turn the knob under the board (or tick
            the box) and it runs again.</p>`,
          task: 'Run it and turn knob 0: the knob opens the filter. Then raise the oscillator to 110 Hz.',
          code: D_SP,
          check: r => {
            const e = dRan(r); if (e) return e;
            if (!/GetFloat\s*\(\s*0\s*\)/.test(code(r))) return 'Keep hw.adc.GetFloat(0) for the knob.';
            return near(r.info.hz, 110, 6) ? true : `I hear about ${Math.round(r.info.hz)} Hz: osc.SetFreq(110.0f).`;
          },
          solution: D_SP.replace('osc.SetFreq(55.0f);', 'osc.SetFreq(110.0f);'),
        },
        {
          say: `<p>A <code>Metro</code> is a clock: its <code>Process()</code> gives 1 on each tick. Each tick <code>Trigger()</code>s an
            <code>AdEnv</code> (attack, then decay), and the envelope multiplies the oscillator: a pluck, four times a second.</p>`,
          task: 'Run it, then make it pluck eight times a second.',
          code: D_PLUCK,
          check: r => {
            const e = dRan(r); if (e) return e;
            const n = attacks(r.samples, r.sr);
            return n >= 14 ? true : `I count ${n} plucks in 2 seconds: the Metro's first number is ticks a second.`;
          },
          solution: D_PLUCK.replace('tick.Init(4.0f, sr);', 'tick.Init(8.0f, sr);'),
        },
        {
          bench: 'chip', lang: 'c', target: 'm7',
          say: `<p>The heart of it in plain C (no libraries), compiled by <code>arm-none-eabi-gcc</code> for the real Cortex-M7. Look for
            <code>vadd.f32</code>, <code>vmul.f32</code>, <code>vfma.f32</code>: the chip's floating-point unit, adding and multiplying
            decimals in a tick each. <code>bl sinf</code> calls the maths library for the sine.</p>`,
          task: 'Run it on the Cortex-M7 tab.',
          code: C_CALLBACK,
          check: r => r.ok === false ? r.error : r.target !== 'm7' ? 'Use the Cortex-M7 tab (Daisy / Teensy 4).' : /\bv(add|mul|fma|mla|sub)\.f32/.test(r.asm) ? true : 'Look for the v... floating-point instructions.',
          solution: C_CALLBACK,
        },
        {
          bench: 'chip', lang: 'c', target: 'm4', keep: true,
          say: `<p>Now the same function for your SP-1's Cortex-M4F. Same instruction set (Thumb-2), a smaller FPU, 64 MHz instead of 480.
            Your C doesn't change at all: that's what C is for.</p>`,
          task: 'The bench has switched to the nRF52840 tab: run the same code.',
          code: C_CALLBACK,
          check: r => r.ok === false ? r.error : r.target !== 'm4' ? 'Choose the nRF52840 (the SP-1) tab.' : true,
          solution: C_CALLBACK,
        },
        {
          say: `<p>On a real Daisy: install the toolchain (<code>arm-none-eabi-gcc</code> is already on this Mac), clone
            <b>DaisyExamples</b> (it has libDaisy and DaisySP inside), and in an example's folder:</p>
            <pre>make                 # build the .bin
# hold BOOT, tap RESET: the Seed waits for a program
make program-dfu     # dfu-util sends it over USB</pre>
            <p>Or drop the .bin on the <b>Daisy Web Programmer</b> (flash.daisy.audio, in Chrome). <b>Oopsy</b> turns a Max
            <code>gen~</code> patch into Daisy firmware without writing C++. And the <b>Patch.Init()</b> is a Eurorack module built
            around the Daisy Patch SM: CV and gate jacks, knobs, ready for your own firmware.</p>`,
          quiz: { q: 'What do the Daisy\'s AudioCallback, the SP-1\'s render and a VST\'s processBlock have in common?',
            options: ['they all run once when the device starts', 'they are all asked, over and over, to fill a block of samples, fast',
              'they all run on a Cortex-M7'], answer: 1,
            why: 'Yes. Learn one and you know the shape of all three: never wait, never allocate, fill the block, give it back.' },
        },
      ],
      outro: `Blocks of samples, filled on time: the shape of all real-time audio, from a Eurorack module to a plug-in.`,
    },

    // ---------------------------------------------------------------- 8
    {
      id: 'choose', title: 'which board, and how not to fry it', minutes: 10, bench: 'uno',
      blurb: 'a board for each idea; 3.3 V and 5 V; how much a pin can give',
      steps: [
        {
          say: `<table><tr><th>idea</th><th>start with</th><th>why</th></tr>
            <tr><td>a drone box: knobs, a speaker, batteries</td><td>Arduino Nano + Mozzi, or a Daisy Seed</td><td>Nano: cheap and simple; Daisy: hi-fi sound</td></tr>
            <tr><td>a MIDI controller</td><td>Teensy</td><td>USB MIDI with one menu choice, lots of pins</td></tr>
            <tr><td>a Eurorack module</td><td>Daisy Patch SM (Patch.Init), or Teensy + audio shield</td><td>CV-ready, real codecs</td></tr>
            <tr><td>a Wi-Fi sound sculpture, a web page as its panel</td><td>ESP32 + PCM5102</td><td>Wi-Fi built in, I2S out</td></tr>
            <tr><td>blink, read a sensor, learn</td><td>Arduino Uno</td><td>5 V, forgiving, endless examples</td></tr></table>`,
        },
        {
          quiz: { q: 'A ceiling of 30 speakers that people control from their phones. Which board?', options: ['Arduino Uno', 'ESP32', 'Teensy 4'], answer: 1,
            why: 'The ESP32: Wi-Fi is on the chip, and the panel can be the HTML page you write.' },
        },
        {
          say: `<p><b>Volts.</b> The Uno's pins are <b>5 V</b>. The ESP32, the Teensy 4 and the Daisy are <b>3.3 V</b>, and their pins are
            <i>not</i> 5 V tolerant: 5 V into one can destroy it. Between the two worlds: a voltage divider (two resistors, see
            <a href="#/track/circuit">circuit</a>) or a level-shifter chip. Eurorack's ±12 V never goes straight into any pin: a series
            resistor and clamping diodes first.</p>
            <p><b>Current.</b> A pin is a signal, not a power supply. An Uno pin should give 20 mA at most (40 mA breaks it), the whole chip
            200 mA. A Teensy 4 pin is happiest with a few mA. An LED needs a resistor; a motor or an LED strip needs a transistor and its own
            power.</p>
            <p><b>USB.</b> A computer's USB port gives about 500 mA at 5 V. Plenty for a board and some LEDs, not for a speaker amp turned up.</p>`,
          quiz: { q: 'A red LED (about 2 V) on an Uno pin, aiming for 10 mA. Which resistor? (Volts across the resistor ÷ amps.)',
            options: ['30 Ω', '330 Ω', '33 kΩ'], answer: 1,
            why: '(5 V − 2 V) ÷ 0.010 A = 300 Ω, and 330 Ω is the nearest common value. Bright, and the pin stays well under its 20 mA.',
            wrong: { 0: 'That lets 100 mA through: too much for the pin and the LED.', 2: 'That\'s 0.1 mA: you\'d barely see it.' } },
        },
        {
          say: `<p>Gentler on the pin and on your eyes: drive the LED with PWM at a quarter, and it draws a quarter of the current on
            average.</p>`,
          task: 'Light the LED on pin 9 at a quarter brightness (64) with analogWrite, and keep it there.',
          code: `void setup() {\n  pinMode(9, OUTPUT);\n}\n\nvoid loop() {\n  digitalWrite(9, HIGH);\n  delay(100);\n}\n`,
          check: r => {
            const e = ran(r); if (e) return e;
            const p = R.pwmOf(r.trace, 9);
            if (!p.length) return 'Use analogWrite(9, 64) instead of digitalWrite.';
            return p.every(x => x.v > 0 && x.v <= 64) ? true : 'Keep it at 64 or less.';
          },
          solution: `void setup() {\n  pinMode(9, OUTPUT);\n}\n\nvoid loop() {\n  analogWrite(9, 64);\n  delay(100);\n}\n`,
        },
        {
          quiz: { q: 'You want to read an Arduino Uno\'s 5 V output with an ESP32 input. What goes in between?',
            options: ['a wire', 'a voltage divider (say 10 kΩ and 20 kΩ) or a level shifter', 'a capacitor'], answer: 1,
            why: 'Yes: 5 V × 20k ÷ (10k + 20k) = 3.3 V. The ESP32 hears HIGH and survives.' },
        },
      ],
      outro: `Pick the board by the idea, keep the volts matched and the milliamps small, and the chips will last for years.`,
    },
    ...DEEP,
  ],

  playground: { bench: 'uno', lang: 'arduino', file: 'sketch.ino',
    about: `<p>A pretend Arduino Uno: pins 0 to 13 (PWM on ~3 5 6 9 10 11), pots on A0 to A2, a button on pin 2 (to GND), a speaker on any pin you
      <code>tone</code> or <code>analogWrite</code>. It runs 3 seconds of Arduino time and plays it back. Under the board, <b>on the real chip</b>
      shows the size and assembly, and can compile with the real Arduino core or upload to an Uno or Nano you plug in.</p>
      <p>Everything from the lessons: <code>pinMode digitalWrite digitalRead analogRead analogWrite tone noTone delay millis micros map random Serial</code>.</p>`,
    starter: String.raw`// a pot theremin with a blinking beat. Pull it apart.
int beat = 0;

void setup() {
  pinMode(13, OUTPUT);
  pinMode(2, INPUT_PULLUP);
  Serial.begin(9600);
}

void loop() {
  int pitch = map(analogRead(A0), 0, 1023, 110, 880);
  if (digitalRead(2) == LOW) pitch = pitch * 2;       // hold the button: an octave up
  tone(8, pitch, 80);
  digitalWrite(13, beat % 4 == 0);                    // the LED on every fourth beat
  Serial.println(pitch);
  beat++;
  delay(125);
}
` },

  puzzles: [
    { id: 'boards-sos', title: 'SOS', bench: 'uno', lang: 'arduino', seconds: 7,
      say: '<p>Morse code on pin 13: S is three short flashes, O is three long ones.</p>',
      task: 'Blink SOS: three 200 ms flashes, three 600 ms flashes, three 200 ms flashes, 200 ms dark between flashes, then a long rest.',
      code: `void setup() {\n  pinMode(13, OUTPUT);\n}\n\nvoid loop() {\n}\n`,
      check: r => {
        const e = ran(r); if (e) return e;
        const on = R.blinks(r.trace, 13).map(b => Math.round(b.on));
        if (on.length < 9) return `I see ${on.length} flashes; SOS has 9.`;
        const want = [200, 200, 200, 600, 600, 600, 200, 200, 200];
        return want.every((w, i) => near(on[i], w, 10)) ? true : `The flashes last ${on.slice(0, 9).join(', ')} ms.`;
      },
      hints: ['A function <code>flash(int ms)</code> that lights the LED for ms, then waits 200 ms dark, saves a lot of lines.'],
      solution: SOS },
    { id: 'boards-scale', title: 'a scale on pin 8', bench: 'uno', lang: 'arduino',
      say: '<p>C major, one octave up, with <code>tone</code>: 262, 294, 330, 349, 392, 440, 494, 523 Hz.</p>',
      task: 'Play the eight notes in order, rising, on pin 8 (once is enough).',
      code: `int notes[] = {262, 294, 330, 349, 392, 440, 494, 523};\n\nvoid setup() {\n}\n\nvoid loop() {\n}\n`,
      check: r => {
        const e = ran(r); if (e) return e;
        const f = tones(r).map(t => Math.round(t.freq)).slice(0, 8);
        return f.join(' ') === '262 294 330 349 392 440 494 523' ? true : 'I hear ' + (f.join(' ') || 'nothing') + '. Loop through notes[i] with tone(8, notes[i], 200) and a delay.';
      },
      solution: SCALE },
    { id: 'boards-dimmer', title: 'a dimmer', bench: 'uno', lang: 'arduino', inputs: { A0: 800 },
      say: '<p>The pot on A0 sets the brightness of the LED on pin 9. analogRead gives 0..1023, analogWrite wants 0..255.</p>',
      task: 'With the pot at 800, pin 9 should get 200.',
      code: `void setup() {\n  pinMode(9, OUTPUT);\n}\n\nvoid loop() {\n}\n`,
      check: r => {
        const e = ran(r); if (e) return e;
        const p = R.pwmOf(r.trace, 9), want = Math.round((r.inputs && typeof r.inputs.A0 === 'number' ? r.inputs.A0 : 800) / 4);
        if (!p.length) return 'analogWrite(9, ...) with a value made from analogRead(A0).';
        return near(p[p.length - 1].v, want, 1) ? true : `pin 9 got ${p[p.length - 1].v}; with the pot at ${want * 4} it should get ${want}.`;
      },
      hints: ['Divide by 4, or <code>map(value, 0, 1023, 0, 255)</code>.'],
      solution: DIMMER },
    { id: 'boards-chord', title: 'a chord through a mixer', bench: 'teensy', lang: 'teensy',
      say: '<p>Three Teensy oscillators, a major chord (ratios 1, 1.25, 1.5), joined in an AudioMixer4 and sent to both sides of the output.</p>',
      task: 'Three AudioSynthWaveforms → AudioMixer4 → AudioOutputI2S, playing a major chord.',
      code: `#include <Audio.h>\n\nAudioOutputI2S         out;\nAudioControlSGTL5000   shield;\n\nvoid setup() {\n  AudioMemory(10);\n  shield.enable();\n  shield.volume(0.5);\n}\n\nvoid loop() {\n}\n`,
      check: r => {
        const e = tRan(r); if (e) return e;
        const mix = objOf(r, 'AudioMixer4')[0];
        if (!mix) return 'Add an AudioMixer4.';
        const srcs = fed(r, mix.name).filter(c => isType(r, c.from, /Waveform/));
        if (srcs.length < 3) return 'Three oscillators into the mixer\'s inputs 0, 1 and 2.';
        if (!path(r, /Mixer4/, /Output/)) return 'A cord from the mixer to out.';
        const f = srcs.map(c => { const b = callsOf(r, 'begin', c.from)[0] || callsOf(r, 'frequency', c.from)[0]; return b ? (b.method === 'begin' ? b.args[1] : b.args[0]) : 0; }).sort((a, b) => a - b);
        if (!f[0]) return 'Give each oscillator a frequency (begin(amplitude, frequency, waveform)).';
        return near(f[1] / f[0], 1.25, 0.01) && near(f[2] / f[0], 1.5, 0.01) ? true : `The frequencies are ${f.join(', ')}: the other two should be 1.25 and 1.5 times the lowest.`;
      },
      solution: T_CHORD },
    { id: 'boards-tremolo', title: 'a Daisy tremolo', bench: 'daisy', lang: 'daisy',
      say: '<p>Tremolo: the volume wobbles up and down a few times a second. On the Daisy, a second, slow Oscillator (an LFO) can do the wobbling.</p>',
      task: 'A 220 Hz tone whose loudness wobbles 4 to 8 times a second, deep enough to hear.',
      code: D_SINE,
      check: r => {
        const e = dRan(r); if (e) return e;
        const env = R.envelope(r.samples, r.sr, 0.01), top = Math.max(...env), bottom = Math.min(...env.slice(5));
        if (top < 0.05) return 'It\'s too quiet to hear.';
        if (bottom > top * 0.4) return 'The loudness hardly moves: let the LFO take it close to 0.';
        const n = attacks(r.samples, r.sr);
        return n >= 8 && n <= 16 ? true : `It wobbles ${n / 2} times a second; aim for 4 to 8.`;
      },
      hints: ['<code>float wobble = 0.5f + 0.5f * lfo.Process();</code> goes from 0 to 1.'],
      solution: D_TREM },
    ...DEEP_PUZZLES,
  ],

  tests: [
    { name: 'the Teensy reads and plays a patch', run: async () => {
      const p = readTeensy(T_ENV);
      if (!p.ok) return p.error;
      const r = renderTeensy(p, 1);
      return r.events.filter(e => e.method === 'noteOn').length >= 3 && R.measure(r.mono).peak > 0.05 ? true : JSON.stringify(r.notes);
    } },
    { name: 'the AVR core turns Serial into C', run: async () => /serial_println\(count\)/.test(R.avrProgram(COUNT).code) ? true : 'no rewrite' },
    { name: 'the pretend Uno blinks (clang)', run: async ww => {
      const r = await runSim(ww, R.simProgram(BLINK, { seconds: 1.2 }), { stdin: '' });
      if (r.stage !== 'run') return r.error || 'didn\'t run';
      const b = R.blinks(r.trace, 13);
      return b.length === 1 && near(b[0].on, 500, 2) ? true : JSON.stringify(b);
    } },
    { name: 'compile errors land on the sketch\'s line', run: async ww => {
      const r = await runSim(ww, R.simProgram('void setup() {\n  pinMod(13, OUTPUT);\n}\nvoid loop() {}\n'), {});
      return r.stage === 'compile' && r.line === 2 ? true : 'line ' + r.line + ': ' + r.error;
    } },
  ],

  links: [['Arduino language reference', 'https://docs.arduino.cc/language-reference/'], ['Mozzi: sound on an Arduino', 'https://sensorium.github.io/Mozzi/'],
    ['Arduino-ESP32', 'https://docs.espressif.com/projects/arduino-esp32/'], ['Teensy Audio Library + Design Tool', 'https://www.pjrc.com/teensy/td_libs_Audio.html'],
    ['Daisy (electrosmith)', 'https://daisy.audio/'], ['DaisySP', 'https://github.com/electro-smith/DaisySP']],
};
