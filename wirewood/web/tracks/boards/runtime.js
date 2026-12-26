// boards' pure helpers (no DOM, so node can test them): turning a sketch into a program for the
// Mac or for a real ATmega328P, and reading back what the pretend board did.
//
//   simProgram(sketch)        C++ for clang: the sketch + sim/Arduino.h (runs on the Mac)
//   avrProgram(sketch)        C for avr-gcc: the sketch + a tiny real Arduino core (for mcu.size)
//   parseTrace(stderr)        the "@@" lines the pretend board wrote: pin changes, tones, PWM, web pages
//   compileProblem(errors)    the first compiler error, its line, said kindly
//   parseSize(text, target)   flash and RAM from avr-size / arm-none-eabi-size
//   tidyAsm(text)             the disassembly without the noise
//   parseWav(b64)             a WAV file -> numbers
//   blinks, tonesOf, pitch... small measurements the checks use

// ------------------------------------------------------------------ the sketch, for the Mac

/** the learner's sketch with the pretend Arduino in front; #line keeps error lines matching the editor */
export function simProgram(sketch, { seconds = 3 } = {}) {
  return `#define WW_SECONDS ${+seconds || 3}\n#include "Arduino.h"\n#line 1\n` + sketch;
}

/** pots and buttons for stdin: { A0: 512, A1: [0, 1023] (a ramp), D2: 0, D3: [0, 500, 1500] (pressed from..to ms) } */
export function inputsText(inputs = {}, requests = []) {
  const lines = [];
  for (const [k, v] of Object.entries(inputs)) {
    if (v == null) continue;
    if (Array.isArray(v) && /^A/.test(k)) lines.push(`${k} ramp ${v[0] | 0} ${v[1] | 0}`);
    else if (Array.isArray(v)) lines.push(`${k} ${v[0] | 0} ${v[1] | 0} ${v[2] | 0}`);
    else lines.push(`${k} ${v | 0}`);
  }
  for (const r of requests) lines.push('GET ' + String(r).replace(/^GET\s+/, ''));
  return lines.join('\n') + '\n';
}

// ------------------------------------------------------------------ the sketch, for a real ATmega328P

const AVR_CORE = String.raw`/* a tiny Arduino core for the ATmega328P (Wirewood): the same names, straight onto the registers.
   The real Arduino core does the same jobs with more care (and more bytes). */
#include <avr/io.h>
#include <avr/interrupt.h>
#include <util/delay.h>
#include <stdint.h>
#include <stdbool.h>
#include <stdlib.h>
typedef uint8_t byte;
typedef bool boolean;
#define HIGH 1
#define LOW 0
#define INPUT 0
#define OUTPUT 1
#define INPUT_PULLUP 2
#define LED_BUILTIN 13
#define A0 14
#define A1 15
#define A2 16
#define A3 17
#define A4 18
#define A5 19
#define DEC 10
#define HEX 16
#define BIN 2
#define PI 3.1415926535897932384626433832795
#define TWO_PI 6.283185307179586476925286766559
#define F(x) (x)
#define PROGMEM
#define min(a, b) ((a) < (b) ? (a) : (b))
#define max(a, b) ((a) > (b) ? (a) : (b))
#define constrain(x, lo, hi) ((x) < (lo) ? (lo) : ((x) > (hi) ? (hi) : (x)))
#define WW_IN static inline __attribute__((always_inline))
WW_IN long map(long x, long a, long b, long c, long d) { return (x - a) * (d - c) / (b - a) + c; }
WW_IN volatile uint8_t *ww_port(uint8_t p) { return p < 8 ? &PORTD : p < 14 ? &PORTB : &PORTC; }
WW_IN volatile uint8_t *ww_ddr(uint8_t p) { return p < 8 ? &DDRD : p < 14 ? &DDRB : &DDRC; }
WW_IN volatile uint8_t *ww_pin(uint8_t p) { return p < 8 ? &PIND : p < 14 ? &PINB : &PINC; }
WW_IN uint8_t ww_bit(uint8_t p) { return (uint8_t)(1 << (p < 8 ? p : p < 14 ? p - 8 : p - 14)); }
WW_IN void pinMode(uint8_t p, uint8_t m) {
  if (m == OUTPUT) *ww_ddr(p) |= ww_bit(p);
  else { *ww_ddr(p) &= (uint8_t)~ww_bit(p); if (m == INPUT_PULLUP) *ww_port(p) |= ww_bit(p); else *ww_port(p) &= (uint8_t)~ww_bit(p); }
}
WW_IN void digitalWrite(uint8_t p, uint8_t v) { if (v) *ww_port(p) |= ww_bit(p); else *ww_port(p) &= (uint8_t)~ww_bit(p); }
WW_IN int digitalRead(uint8_t p) { return (*ww_pin(p) & ww_bit(p)) ? HIGH : LOW; }
static int analogRead(uint8_t p) {
  if (p >= 14) p -= 14;
  ADMUX = (uint8_t)((1 << REFS0) | (p & 7));
  ADCSRA = (1 << ADEN) | (1 << ADSC) | 7;
  while (ADCSRA & (1 << ADSC)) {}
  return ADC;
}
static void analogWrite(uint8_t p, int v) {
  pinMode(p, OUTPUT);
  switch (p) {
    case 6: TCCR0A |= 1 << COM0A1; OCR0A = (uint8_t)v; break;
    case 5: TCCR0A |= 1 << COM0B1; OCR0B = (uint8_t)v; break;
    case 9: TCCR1A |= 1 << COM1A1; OCR1A = (uint8_t)v; break;
    case 10: TCCR1A |= 1 << COM1B1; OCR1B = (uint8_t)v; break;
    case 11: TCCR2A |= 1 << COM2A1; OCR2A = (uint8_t)v; break;
    case 3: TCCR2A |= 1 << COM2B1; OCR2B = (uint8_t)v; break;
    default: digitalWrite(p, v >= 128);
  }
}
#ifdef WW_USE_MILLIS
static volatile unsigned long ww_overflows;
ISR(TIMER0_OVF_vect) { ww_overflows++; }
static unsigned long micros(void) {
  uint8_t s = SREG; cli();
  unsigned long o = ww_overflows; uint8_t t = TCNT0;
  if ((TIFR0 & (1 << TOV0)) && t < 255) o++;
  SREG = s;
  return ((o << 8) + t) * 4;
}
static unsigned long millis(void) { return micros() / 1000; }
#endif
static void delay(unsigned long ms) { while (ms--) _delay_ms(1); }
static void delayMicroseconds(unsigned int us) { while (us--) _delay_us(1); }
#ifdef WW_USE_TONE
static volatile uint8_t *ww_tone_port;
static uint8_t ww_tone_mask;
static volatile long ww_tone_left;
ISR(TIMER2_COMPA_vect) {
  if (ww_tone_left) { *ww_tone_port ^= ww_tone_mask; if (ww_tone_left > 0) ww_tone_left--; }
  else { TIMSK2 = 0; *ww_tone_port &= (uint8_t)~ww_tone_mask; }
}
static void ww_tone(uint8_t p, unsigned int f, unsigned long ms) {
  static const uint16_t pre[] = {1, 8, 32, 64, 128, 256, 1024};
  uint8_t i = 0; unsigned long top;
  if (!f) return;
  do { top = F_CPU / 2 / pre[i] / f - 1; } while (top > 255 && ++i < 6);
  pinMode(p, OUTPUT);
  ww_tone_port = ww_port(p); ww_tone_mask = ww_bit(p);
  TCCR2A = 1 << WGM21; TCCR2B = (uint8_t)(i + 1); OCR2A = (uint8_t)top;
  ww_tone_left = ms ? (long)(2UL * f * ms / 1000) : -1;
  TIMSK2 = 1 << OCIE2A;
}
static void noTone(uint8_t p) { (void)p; TIMSK2 = 0; *ww_tone_port &= (uint8_t)~ww_tone_mask; }
#define WW_PICK3(a, b, c, name, ...) name
#define tone(...) WW_PICK3(__VA_ARGS__, ww_tone, ww_tone2, ww_tone1)(__VA_ARGS__)
#define ww_tone2(p, f) ww_tone(p, f, 0)
#endif
#define WW_PICK2(a, b, name, ...) name
static long ww_random1(long hi) { return hi > 0 ? rand() % hi : 0; }
static long ww_random2(long lo, long hi) { return hi > lo ? lo + rand() % (hi - lo) : lo; }
#define random(...) WW_PICK2(__VA_ARGS__, ww_random2, ww_random1)(__VA_ARGS__)
#define randomSeed(s) srand((unsigned)(s))
#ifdef WW_USE_SERIAL
static void ww_putc(char c) { while (!(UCSR0A & (1 << UDRE0))) {} UDR0 = (uint8_t)c; }
static void ww_puts(const char *s) { while (*s) ww_putc(*s++); }
static void serial_begin(long baud) { uint16_t u = (uint16_t)(F_CPU / 8 / baud - 1); UCSR0A = 1 << U2X0; UBRR0H = (uint8_t)(u >> 8); UBRR0L = (uint8_t)u; UCSR0B = 1 << TXEN0; }
static void ww_pl(long v) { char b[12]; ltoa(v, b, 10); ww_puts(b); }
static void ww_pb(long v, int base) { char b[34]; ltoa(v, b, base); ww_puts(b); }
static void ww_pf(double v) { char b[20]; dtostrf(v, 0, 2, b); ww_puts(b); }
static void ww_pc(char c) { ww_putc(c); }
#define ww_print1(x) _Generic((x), char *: ww_puts, const char *: ww_puts, char: ww_pc, float: ww_pf, double: ww_pf, default: ww_pl)(x)
#define ww_print2(x, base) ww_pb((long)(x), base)
#define serial_print(...) WW_PICK2(__VA_ARGS__, ww_print2, ww_print1)(__VA_ARGS__)
#define serial_println(...) do { serial_print(__VA_ARGS__); ww_puts("\r\n"); } while (0)
#define serial_newline() ww_puts("\r\n")
#define serial_write(c) ww_putc((char)(c))
#define serial_available() 0
#define serial_read() (-1)
#endif
static inline void ww_init(void) {
#ifdef WW_USE_MILLIS
  TCCR0A = (1 << WGM01) | (1 << WGM00); TCCR0B = (1 << CS01) | (1 << CS00); TIMSK0 = 1 << TOIE0;
#endif
#ifdef WW_USE_PWM
  TCCR0A = (1 << WGM01) | (1 << WGM00); TCCR0B = (1 << CS01) | (1 << CS00);
  TCCR1A = 1 << WGM10; TCCR1B = (1 << CS11) | (1 << CS10);
  TCCR2A = 1 << WGM20; TCCR2B = 1 << CS22;
#endif
#if defined(WW_USE_MILLIS) || defined(WW_USE_TONE)
  sei();
#endif
}
void setup(void) __attribute__((noinline));
void loop(void) __attribute__((noinline));
/* main sits right after the startup code, so the disassembly starts here */
int main(void) __attribute__((section(".init9")));
int main(void) { ww_init(); setup(); for (;;) loop(); }
`;

/** the sketch as plain C for avr-gcc, with Serial.print(...) turned into serial_print(...) */
export function avrProgram(sketch) {
  const uses = re => re.test(sketch);
  const defs = [];
  if (uses(/\b(millis|micros)\s*\(/)) defs.push('WW_USE_MILLIS');
  if (uses(/\b(tone|noTone)\s*\(/)) defs.push('WW_USE_TONE');
  if (uses(/\banalogWrite\s*\(/)) defs.push('WW_USE_PWM');
  if (uses(/\bSerial\s*\./)) defs.push('WW_USE_SERIAL');
  const body = sketch
    .replace(/\bSerial\s*\.\s*println\s*\(\s*\)/g, 'serial_newline()')
    .replace(/\bSerial\s*\.\s*(begin|println|print|write|available|read)\s*\(/g, 'serial_$1(')
    .replace(/^\s*#\s*include\s*[<"]Arduino\.h[>"].*$/gm, '');
  const code = defs.map(d => `#define ${d}`).join('\n') + '\n' + AVR_CORE + '#line 1\n' + body + '\n';
  return { code, defines: defs };
}

// ------------------------------------------------------------------ reading back

/** the "@@" lines: { events, stats, end, truncated, http, notes, i2s, wifi, daisy, leds } */
export function parseTrace(text) {
  const out = { events: [], stats: {}, end: 0, truncated: false, http: [], notes: [], i2s: null, wifi: null, daisy: null, leds: [] };
  const lines = String(text || '').split('\n');
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (!l.startsWith('@@ ')) { if (l.trim()) out.notes.push(l); continue; }
    const w = l.slice(3).split(' ');
    const k = w[0];
    if (k === 'pin' || k === 'pwm' || k === 'tone' || k === 'mode') out.events.push({ kind: k, t: +w[1], pin: +w[2], v: +w[3] });
    else if (k === 'stat') {
      const [pin, writes, pwms, distinct, toggles, tones, mode, level] = w.slice(1).map(Number);
      out.stats[pin] = { writes, pwms, distinct, toggles, tones, mode, level };
    } else if (k === 'end') { out.end = +w[1]; out.truncated = w[2] === '1'; }
    else if (k === 'http') {
      // @@ http <code> <path> <type> <length>, then the body, then "@@ /http"
      const body = [];
      let j = i + 1;
      while (j < lines.length && lines[j] !== '@@ /http') body.push(lines[j++]);
      out.http.push({ code: +w[1], path: w[2], type: w[3], body: body.join('\n').slice(0, +w[4] || undefined) });
      i = j;
    } else if (k === 'i2s') { out.i2s = Object.assign(out.i2s || {}, w[1] === 'pins' ? { pins: w.slice(2).map(Number) } : { rate: +w[2], bits: +w[3], channels: +w[4] }); }
    else if (k === 'wifi') out.wifi = { how: w[1], name: w.slice(2).join(' ') };
    else if (k === 'daisy') {
      if (w[1] === 'init') out.daisy = Object.assign(out.daisy || {}, { mhz: +w[2] });
      else out.daisy = Object.assign(out.daisy || {}, { block: +w[2], blocks: +w[3], rate: +w[4], clipped: +w[5], bad: +w[6] });
    } else if (k === 'led') out.leds.push({ t: +w[1], on: w[2] === '1' });
    else hwLine(out.hw || (out.hw = { timers: {}, isr: {}, tx: [], tasks: [], dac: [] }), k, w);
  }
  return out;
}

/** what the chip underneath did: timers, interrupts, the ADC, the serial port, tasks, the I2S buffer, the DAC pins */
function hwLine(hw, k, w) {
  const n = i => +w[i];
  if (k === 'timer') hw.timers[w[1]] = { kind: w[2], top: n(3), pre: n(4), hz: n(5) };
  else if (k === 'isr') hw.isr[w[1]] = { n: n(2), longestUs: n(3), missed: n(4) };
  else if (k === 'adc') hw.adc = { n: n(1), pre: n(2) };
  else if (k === 'uart') hw.uart = { baud: n(1), read: n(2), lost: n(3), sent: n(4), left: n(5) };
  else if (k === 'tx') hw.tx.push({ t: n(1), byte: parseInt(w[2], 16) });
  else if (k === 'task') hw.tasks.push({ name: w[1], prio: n(2), core: n(3), ranMs: n(4), waitedMs: n(5) });
  else if (k === 'dma') hw.dma = { cap: n(1), rate: n(2), underruns: n(3), gapMs: n(4), ms: n(5) };
  else if (k === 'dac') hw.dac.push({ t: n(1), ch: n(2), value: n(3), volts: n(4) });
}

/** the first error in compiler output: { line, message, text } (line only when it's in your file) */
export function compileProblem(errors) {
  const text = String(errors || '');
  const tidy = text.replace(/\/[^\s:]*\/(main\.(?:c|cpp))/g, '$1').replace(/\/[^\s:]*\/sim\//g, '').replace(/\/[^\s:]*\/(include|avr)\//g, '$1/');
  const m = tidy.match(/main\.(?:c|cpp):(\d+):(\d+): (?:fatal )?error: ([^\n]*)/);
  const undef = tidy.match(/undefined reference to [`'"]?(\w+)/);
  if (!m && undef) return { line: undefined, message: undef[1] === 'main' ? 'the chip needs a whole program here: an int main(void) { ... }' : `"${undef[1]}" is used but never written (is it spelled the same where you made it?)`, text: tidy };
  const any = tidy.match(/error: ([^\n]*)/);
  let message = m ? m[3] : any ? any[1] : tidy.split('\n')[0];
  message = kindly(message);
  return { line: m ? +m[1] : undefined, message, text: tidy };
}

function kindly(m) {
  let x;
  if ((x = m.match(/use of undeclared identifier '(\w+)'|'(\w+)' undeclared|'(\w+)' was not declared/))) {
    const v = x[1] || x[2] || x[3];
    return `I don't know "${v}": is it spelled the same everywhere (capitals count)? Made before it's used?` + (/^[a-z]+[A-Z]/.test(v) ? '' : '');
  }
  if (/expected ';'/.test(m)) return m + ': every statement in C++ ends with a semicolon ;';
  if (/expected '}'|expected '\)'/.test(m)) return m + ': a bracket isn\'t closed';
  if (/no matching function for call to '(\w+)'/.test(m)) return m + ': check how many things you gave it, and their kind';
  return m;
}

/** section sizes -> { flash, ram, rows }. Flash keeps the program (.text) and the starting values (.data); RAM holds .data and .bss */
export function parseSize(text, target = 'avr') {
  const rows = [];
  for (const l of String(text || '').split('\n')) {
    const m = l.match(/^(\.\S+)\s+(\d+)\s+(\d+)/);
    if (m) rows.push({ name: m[1], size: +m[2] });
  }
  const sum = re => rows.filter(r => re.test(r.name)).reduce((n, r) => n + r.size, 0);
  const code = sum(/^\.(text|rodata)/), data = sum(/^\.data/), bss = sum(/^\.bss/);
  const vectors = target === 'avr' ? 0 : 0;
  return { flash: code + data + vectors, ram: data + bss, text: code, data, bss, rows };
}

export const TARGETS = {
  avr: { chip: 'ATmega328P', board: 'Arduino Uno / Nano', cpu: '8-bit AVR, 16 MHz', flash: 32768, ram: 2048 },
  m4: { chip: 'nRF52840', board: 'the SP-1', cpu: '32-bit Cortex-M4F, 64 MHz', flash: 1048576, ram: 262144 },
  m7: { chip: 'STM32H750 / i.MX RT1062', board: 'Daisy Seed / Teensy 4', cpu: '32-bit Cortex-M7, 480 / 600 MHz', flash: 131072, ram: 524288 },
};

/** the disassembly, without local labels and blank lines; marks which lines are instructions */
export function tidyAsm(text) {
  return String(text || '').split('\n')
    .filter(l => l.trim() && !/^[0-9a-f]+ <\.L[^>]*>:$/.test(l.trim()) && !/^Disassembly of|file format/.test(l.trim()))
    .map(l => l.replace(/\s+;\s*0x[0-9a-f]+ <__(?:DATA|TEXT)_REGION[^>]*>/, '').replace(/\t/g, '  '))
    .join('\n');
}

/** how many instructions the disassembly shows (lines with an address and a mnemonic) */
export function countInstructions(asm) {
  return String(asm || '').split('\n').filter(l => /^\s*[0-9a-f]+:\s+[a-z]/.test(l)).length;
}

// ------------------------------------------------------------------ sound files

/** WAV (base64) -> { sampleRate, channels, data: [Float32Array per channel], mono } */
export function parseWav(b64) {
  if (!b64) return null;
  const bin = atob(b64);
  const u8 = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
  const dv = new DataView(u8.buffer);
  if (bin.slice(0, 4) !== 'RIFF' || bin.slice(8, 12) !== 'WAVE') return null;
  let at = 12, rate = 48000, ch = 1, bits = 16, data = null;
  while (at + 8 <= u8.length) {
    const id = bin.slice(at, at + 4), len = dv.getUint32(at + 4, true);
    if (id === 'fmt ') { ch = dv.getUint16(at + 10, true); rate = dv.getUint32(at + 12, true); bits = dv.getUint16(at + 22, true); }
    if (id === 'data') { data = [at + 8, Math.min(len, u8.length - at - 8)]; break; }
    at += 8 + len + (len & 1);
  }
  if (!data || bits !== 16) return null;
  const frames = Math.floor(data[1] / (2 * ch));
  const chans = Array.from({ length: ch }, () => new Float32Array(frames));
  for (let f = 0; f < frames; f++) for (let c = 0; c < ch; c++) chans[c][f] = dv.getInt16(data[0] + (f * ch + c) * 2, true) / 32768;
  const mono = ch === 1 ? chans[0] : chans[0].map((x, i) => (x + chans[1][i]) / 2);
  return { sampleRate: rate, channels: ch, data: chans, mono };
}

/** loudness, and a rough pitch from how often the wave crosses zero going up */
export function measure(s, sr = 48000, from = 0, to = s ? s.length : 0) {
  if (!s || !s.length) return { rms: 0, peak: 0, hz: 0, seconds: 0 };
  let sum = 0, peak = 0, ups = 0, first = -1, last = -1;
  for (let i = Math.max(1, from); i < to; i++) {
    const x = s[i]; sum += x * x; peak = Math.max(peak, Math.abs(x));
    if (s[i - 1] <= 0 && x > 0) { ups++; if (first < 0) first = i; last = i; }
  }
  const n = Math.max(1, to - from);
  const hz = ups > 1 ? (ups - 1) * sr / (last - first) : 0;
  return { rms: Math.sqrt(sum / n), peak, hz, seconds: s.length / sr };
}

/** loudness in slices (for tremolo, notes, envelopes) */
export function envelope(s, sr = 48000, slice = 0.02) {
  const n = Math.max(1, Math.round(sr * slice)), out = [];
  for (let i = 0; i + n <= s.length; i += n) { let a = 0; for (let k = i; k < i + n; k++) a += s[k] * s[k]; out.push(Math.sqrt(a / n)); }
  return out;
}

// ------------------------------------------------------------------ what the pins did

/** a pin's level changes as [{t, v}] (t in ms) */
export function changes(trace, pin) { return trace.events.filter(e => e.kind === 'pin' && e.pin === pin).map(e => ({ t: e.t, v: e.v })); }

/** how long each "on" and each "off" lasted on a pin, in ms: [{on, off}] (the last off may be missing) */
export function blinks(trace, pin) {
  const ch = changes(trace, pin), out = [];
  for (let i = 0; i < ch.length; i++) if (ch[i].v === 1 && i + 1 < ch.length) out.push({ at: ch[i].t, on: ch[i + 1].t - ch[i].t, off: i + 2 < ch.length ? ch[i + 2].t - ch[i + 1].t : null });
  return out;
}

/** the tones that started, in order: [{t, pin, freq}] (noTone and the ends of timed tones left out) */
export function tonesOf(trace) { return trace.events.filter(e => e.kind === 'tone' && e.v > 0).map(e => ({ t: e.t, pin: e.pin, freq: e.v })); }

/** PWM values written to a pin: [{t, v}] */
export function pwmOf(trace, pin) { return trace.events.filter(e => e.kind === 'pwm' && (pin == null || e.pin === pin)).map(e => ({ t: e.t, pin: e.pin, v: e.v })); }

/** the Serial Monitor's lines */
export function serialLines(stdout) { return String(stdout || '').split('\n').map(l => l.replace(/\r$/, '')).filter((l, i, a) => l || i < a.length - 1); }

/** a pin's level at time t (ms), from the trace */
export function levelAt(trace, pin, t) {
  let v = 0;
  for (const e of trace.events) { if (e.t > t) break; if (e.pin === pin && (e.kind === 'pin')) v = e.v; if (e.pin === pin && e.kind === 'pwm') v = e.v / 255; if (e.pin === pin && e.kind === 'tone') v = e.v > 0 ? 0.5 : 0; }
  return v;
}
