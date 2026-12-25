/* Arduino.h: a pretend Arduino Uno that runs on the Mac (Wirewood's boards module).
 *
 * The real Arduino.h comes with the Arduino IDE and talks to the ATmega328P's registers. This one
 * keeps the same names (setup, loop, pinMode, digitalWrite, analogRead, tone, Serial...) but runs
 * your sketch against a pretend clock instead:
 *
 *   - time only moves when the sketch does something: delay(500) jumps half a second, a call to
 *     digitalWrite costs about 4 microseconds and analogRead about 112, like on a real Uno;
 *   - every pin change, analogWrite and tone is written down (on stderr, lines starting "@@");
 *   - Serial prints go to stdout, like the Serial Monitor;
 *   - after WW_SECONDS of pretend time it stops, and the pins that made sound (tone, analogWrite,
 *     or a pin switched on and off quickly) are mixed into out.wav, through a pretend coupling
 *     capacitor that takes away the steady part (DC), as the real circuit would.
 *
 * What the pots and buttons say comes in on stdin, one per line:
 *   A0 512             analogRead(A0) gives 512
 *   A0 ramp 0 1023     A0 turns from 0 to 1023 over the run
 *   D2 0               digitalRead(2) gives LOW (a button pressed against INPUT_PULLUP)
 *   D2 0 500 1500      ... only between 500 ms and 1500 ms
 *   GET /set?freq=440  a web request (for the ESP32's WebServer)
 */
#ifndef WW_ARDUINO_H
#define WW_ARDUINO_H
#include <cstdio>
#include <cstdlib>
#include <cstdint>
#include <cstring>
#include <cmath>
#include <cstdarg>
#include <cctype>
/* (no <string> or <vector>: they'd make every compile seconds slower) */

#ifndef WW_SECONDS
#define WW_SECONDS 3
#endif

typedef uint8_t byte;
typedef bool boolean;
typedef unsigned int word;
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
#define OCT 8
#define BIN 2
#ifndef PI
#define PI 3.1415926535897932384626433832795
#endif
#define HALF_PI 1.5707963267948966192313216916398
#define TWO_PI 6.283185307179586476925286766559
#define DEG_TO_RAD 0.017453292519943295769236907684886
#define F(x) (x)
#define PROGMEM
#define bitRead(v, b) (((v) >> (b)) & 1)
#define bitSet(v, b) ((v) |= (1UL << (b)))
#define bitClear(v, b) ((v) &= ~(1UL << (b)))
#define bitWrite(v, b, x) ((x) ? bitSet(v, b) : bitClear(v, b))
#define bit(b) (1UL << (b))
#define lowByte(w) ((uint8_t)((w) & 0xff))
#define highByte(w) ((uint8_t)((w) >> 8))
#define sq(x) ((x) * (x))

template <class T, class U> static inline auto min(T a, U b) -> decltype(a < b ? a : b) { return a < b ? a : b; }
template <class T, class U> static inline auto max(T a, U b) -> decltype(a > b ? a : b) { return a > b ? a : b; }
template <class T, class U, class V> static inline T constrain(T x, U lo, V hi) { return x < lo ? (T)lo : x > hi ? (T)hi : x; }
static inline long map(long x, long inLo, long inHi, long outLo, long outHi) {
  if (inHi == inLo) return outLo;
  return (x - inLo) * (outHi - outLo) / (inHi - inLo) + outLo;
}

void setup();
void loop();

/* ------------------------------------------------------------------ the pretend world */
struct WwEvent { uint32_t t, seq; uint8_t pin, kind; float v; };     /* kind: 0 level, 1 pwm, 2 tone (v = Hz, 0 = off) */
static WwEvent *ww_ev = nullptr;
static size_t ww_nev = 0, ww_capev = 0;
static uint64_t ww_us = 0;                     /* pretend time, in microseconds */
static const uint64_t ww_limit = (uint64_t)(WW_SECONDS * 1000000.0);
static int ww_traced = 0;
static const int ww_trace_max = 4000;
static uint8_t ww_mode[20], ww_level[20], ww_used[20];
static long ww_writes[20], ww_pwms[20], ww_toggles[20], ww_tones[20];
static bool ww_pwmseen[20][256];
static bool ww_warned[20];
static long ww_serial_chars = 0;
static char ww_requests[32][256];             /* web requests waiting (ESP32) */
static int ww_nreq = 0, ww_atreq = 0;
static int16_t *ww_i2s = nullptr;              /* samples written to I2S (ESP32), interleaved */
static size_t ww_ni2s = 0, ww_capi2s = 0;
static int ww_i2s_rate = 44100, ww_i2s_ch = 2;
static void ww_i2s_add(const int16_t *s, size_t n) {
  if (ww_ni2s + n > 48000u * 2 * 40) return;
  if (ww_ni2s + n > ww_capi2s) { ww_capi2s = (ww_ni2s + n) * 2; ww_i2s = (int16_t *)realloc(ww_i2s, ww_capi2s * 2); }
  memcpy(ww_i2s + ww_ni2s, s, n * 2); ww_ni2s += n;
}

struct WwInput { int value, a, b; long from, to; bool ramp; };
static WwInput ww_in[20];
static bool ww_inset[20];

static void ww_finish();
/* one tick of the Uno's 16 MHz clock is a sixteenth of a microsecond: ww_sub counts those.
 * ww_hw goes true once a sketch touches a timer, the ADC or the UART by register: from then on time
 * moves through ww_hw_advance, which runs any interrupt (ISR) that comes due on the way. */
static uint32_t ww_sub = 0;
static bool ww_hw = false;
static void ww_hw_advance(uint64_t cycles);
static void ww_oc_refresh();
/* the pretend ESP32 (ww_rtos.h) has tasks: there, time a task spends working or waiting goes through these */
static void (*ww_busy_hook)(uint64_t us) = nullptr;
static void (*ww_block_hook)(uint64_t us) = nullptr;
static void (*ww_report_hook[4])();
static int ww_nreport = 0;
static bool ww_wifi_on = false;
struct WwUdp { long ms; int len; uint8_t data[512]; };
static WwUdp ww_udp[32];                         /* "UDP <ms> <hex bytes>": packets on their way to the board */
static int ww_nudp = 0;
static inline void ww_tick(uint64_t us) { if (ww_busy_hook) { ww_busy_hook(us); return; } if (ww_hw) { ww_hw_advance(us * 16); return; } ww_us += us; if (ww_us >= ww_limit) ww_finish(); }
static inline void ww_cycles(uint32_t n) {
  if (ww_hw) { ww_hw_advance(n); return; }
  ww_sub += n;
  if (ww_sub >= 16) { ww_us += ww_sub >> 4; ww_sub &= 15; if (ww_us >= ww_limit) ww_finish(); }
}

static void ww_trace(const char *kind, int pin, double v) {
  if (ww_traced < ww_trace_max) { fprintf(stderr, "@@ %s %.3f %d %g\n", kind, ww_us / 1000.0, pin, v); ww_traced++; }
}
static void ww_event_at(uint64_t t, int pin, int kind, float v) {
  if (ww_nev >= 4000000) return;
  if (ww_nev == ww_capev) { ww_capev = ww_capev ? ww_capev * 2 : 4096; ww_ev = (WwEvent *)realloc(ww_ev, ww_capev * sizeof(WwEvent)); }
  ww_ev[ww_nev] = {(uint32_t)t, (uint32_t)ww_nev, (uint8_t)pin, (uint8_t)kind, v}; ww_nev++;
}
static void ww_event(int pin, int kind, float v) { ww_event_at(ww_us, pin, kind, v); }
static int ww_pinno(int pin) { return pin >= 0 && pin < 20 ? pin : -1; }

/* ------------------------------------------------------------------ time */
static inline unsigned long micros() { ww_tick(1); return (unsigned long)ww_us; }
static inline unsigned long millis() { ww_tick(1); return (unsigned long)(ww_us / 1000); }
static inline void delay(unsigned long ms) { if (ww_block_hook) { ww_block_hook((uint64_t)ms * 1000); return; } ww_tick((uint64_t)ms * 1000); }
static inline void delayMicroseconds(unsigned int us) { ww_tick(us); }
static inline void yield() { ww_tick(1); }

/* ------------------------------------------------------------------ pins */
static void pinMode(int pin, int mode) {
  int p = ww_pinno(pin); if (p < 0) return;
  ww_mode[p] = (uint8_t)mode;
  if (ww_traced < ww_trace_max) { fprintf(stderr, "@@ mode %.3f %d %d\n", ww_us / 1000.0, p, mode); ww_traced++; }
  if (ww_hw) ww_oc_refresh();
  ww_tick(2);
}
static void digitalWrite(int pin, int v) {
  int p = ww_pinno(pin); if (p < 0) return;
  v = v ? 1 : 0;
  ww_writes[p]++; ww_used[p] = 1;
  if (v != ww_level[p]) { ww_toggles[p]++; ww_level[p] = (uint8_t)v; ww_event(p, 0, (float)v); ww_trace("pin", p, v); }
  ww_tick(4);
}
struct WwSeq { int n; long t[64]; int v[64]; };
static WwSeq ww_seq[20];                       /* "A0 seq 0 1023 300 205 ...": the value from each time on */
static int ww_mux_pin = -1, ww_mux_sel[3], ww_mux_val[8];   /* "MUX A0 2 3 4 v0..v7": a 4051 in front of an analog pin */
static int ww_noise = 0;                       /* "NOISE 3": every ADC reading wobbles by up to 3 either way */
static uint32_t ww_noise_seed = 12345;
static int ww_noisy(int v) {
  if (ww_noise <= 0) return v;
  ww_noise_seed = ww_noise_seed * 1664525u + 1013904223u;
  v += (int)((ww_noise_seed >> 16) % (unsigned)(2 * ww_noise + 1)) - ww_noise;
  return v < 0 ? 0 : v > 1023 ? 1023 : v;
}
static int ww_inputValue(int p) {
  WwInput &in = ww_in[p];
  long ms = (long)(ww_us / 1000);
  if (p == ww_mux_pin) return ww_mux_val[(ww_level[ww_mux_sel[0]] ? 1 : 0) | (ww_level[ww_mux_sel[1]] ? 2 : 0) | (ww_level[ww_mux_sel[2]] ? 4 : 0)];
  if (ww_seq[p].n) { int v = ww_seq[p].v[0]; for (int i = 0; i < ww_seq[p].n; i++) if (ms >= ww_seq[p].t[i]) v = ww_seq[p].v[i]; return v; }
  if (in.ramp) return in.a + (int)((in.b - in.a) * (double)ww_us / (double)ww_limit);
  if (in.to > in.from && (ms < in.from || ms >= in.to)) return -1;
  return in.value;
}
static int digitalRead(int pin) {
  int p = ww_pinno(pin); if (p < 0) return 0;
  ww_tick(4);
  if (ww_inset[p]) { int v = ww_inputValue(p); if (v >= 0) return v ? HIGH : LOW; }
  if (ww_mode[p] == OUTPUT) return ww_level[p];
  if (ww_mode[p] == INPUT_PULLUP) return HIGH;
  return LOW;                                   /* a floating input: really it could read anything */
}
static int analogRead(int pin) {
  int p = pin < 14 ? pin + 14 : pin;
  ww_tick(112);
  if (p < 14 || p > 19) return 0;
  if (ww_inset[p]) { int v = ww_inputValue(p); if (v >= 0) return ww_noisy(v < 0 ? 0 : v > 1023 ? 1023 : v); }
  return 0;
}
static void analogWrite(int pin, int v) {
  int p = ww_pinno(pin); if (p < 0) return;
  v = v < 0 ? 0 : v > 255 ? 255 : v;
  ww_used[p] = 1;
  bool pwm = p == 3 || p == 5 || p == 6 || p == 9 || p == 10 || p == 11;
  if (!pwm) {
    if (!ww_warned[p]) { fprintf(stderr, "note: pin %d can't do PWM on an Uno (only 3, 5, 6, 9, 10, 11), so analogWrite just switches it %s\n", p, v >= 128 ? "on" : "off"); ww_warned[p] = true; }
    ww_tick(1); digitalWrite(p, v >= 128); return;
  }
  ww_pwms[p]++; ww_pwmseen[p][v] = true;
  ww_event(p, 1, v / 255.0f);
  ww_trace("pwm", p, v);
  ww_tick(5);
}
static void noTone(int pin) {
  int p = ww_pinno(pin); if (p < 0) return;
  ww_event(p, 2, 0); ww_trace("tone", p, 0);
}
static void tone(int pin, unsigned int freq, unsigned long duration = 0) {
  int p = ww_pinno(pin); if (p < 0) return;
  ww_used[p] = 1; ww_tones[p]++;
  ww_event(p, 2, (float)freq); ww_trace("tone", p, freq);
  if (duration) {                               /* the timer turns it off by itself later */
    ww_event_at(ww_us + duration * 1000, p, 2, 0.0f);
    if (ww_traced < ww_trace_max) { fprintf(stderr, "@@ tone %.3f %d 0\n", (ww_us + duration * 1000) / 1000.0, p); ww_traced++; }
  }
  ww_tick(10);
}

#include "ww_avr.h"   /* the ATmega328P underneath: ports, timers, the ADC, the UART, interrupts */

/* ------------------------------------------------------------------ random */
static inline long random(long hi) { ww_tick(10); return hi > 0 ? (long)(rand() % hi) : 0; }
static inline long random(long lo, long hi) { return hi > lo ? lo + random(hi - lo) : lo; }
static inline void randomSeed(unsigned long s) { srand((unsigned)s); }

/* ------------------------------------------------------------------ String: a small one */
class String {
  char *b = nullptr; unsigned n = 0;
  void set(const char *c, unsigned len) { char *x = (char *)malloc(len + 1); memcpy(x, c, len); x[len] = 0; free(b); b = x; n = len; }
public:
  String() { set("", 0); }
  String(const char *c) { c = c ? c : ""; set(c, (unsigned)strlen(c)); }
  String(const String &o) { set(o.b, o.n); }
  String(char c) { set(&c, 1); }
  String(int v) { char t[24]; snprintf(t, sizeof t, "%d", v); set(t, (unsigned)strlen(t)); }
  String(unsigned v) { char t[24]; snprintf(t, sizeof t, "%u", v); set(t, (unsigned)strlen(t)); }
  String(long v) { char t[24]; snprintf(t, sizeof t, "%ld", v); set(t, (unsigned)strlen(t)); }
  String(unsigned long v) { char t[24]; snprintf(t, sizeof t, "%lu", v); set(t, (unsigned)strlen(t)); }
  String(double v, int places = 2) { char t[64]; snprintf(t, sizeof t, "%.*f", places, v); set(t, (unsigned)strlen(t)); }
  ~String() { free(b); }
  String &operator=(const String &o) { if (this != &o) set(o.b, o.n); return *this; }
  const char *c_str() const { return b; }
  unsigned length() const { return n; }
  long toInt() const { return atol(b); }
  float toFloat() const { return (float)atof(b); }
  bool equals(const String &o) const { return !strcmp(b, o.b); }
  bool operator==(const String &o) const { return !strcmp(b, o.b); }
  bool operator==(const char *o) const { return !strcmp(b, o ? o : ""); }
  bool operator!=(const String &o) const { return strcmp(b, o.b) != 0; }
  String &operator+=(const String &o) { char *x = (char *)malloc(n + o.n + 1); memcpy(x, b, n); memcpy(x + n, o.b, o.n + 1); free(b); b = x; n += o.n; return *this; }
  String operator+(const String &o) const { String r(*this); r += o; return r; }
  friend String operator+(const char *a, const String &o) { String r(a); r += o; return r; }
  char operator[](unsigned i) const { return i < n ? b[i] : 0; }
  int indexOf(char c) const { const char *p = strchr(b, c); return p ? (int)(p - b) : -1; }
  int indexOf(const String &x) const { const char *p = strstr(b, x.b); return p ? (int)(p - b) : -1; }
  String substring(unsigned a) const { return a < n ? String(b + a) : String(); }
  String substring(unsigned a, unsigned z) const { if (a >= n || z <= a) return String(); String r; r.set(b + a, (z > n ? n : z) - a); return r; }
  bool startsWith(const String &x) const { return !strncmp(b, x.b, x.n); }
  void trim() { unsigned i = 0; while (i < n && isspace((unsigned char)b[i])) i++; unsigned e = n; while (e > i && isspace((unsigned char)b[e - 1])) e--; String t; t.set(b + i, e - i); *this = t; }
};

/* ------------------------------------------------------------------ Serial: prints go to stdout */
class WwSerial {
  void out(const char *t) {
    long n = (long)strlen(t);
    if (ww_serial_chars > 20000) return;
    ww_serial_chars += n;
    fputs(t, stdout);
    if (ww_serial_chars > 20000) fputs("\n... (that's a lot of printing: the Serial Monitor stops here)\n", stdout);
    ww_tick((uint64_t)n * 4);                    /* sending takes time too */
  }
  void num(unsigned long v, int base, bool neg) {
    char b[70]; int i = 68; b[69] = 0;
    if (!v) b[i--] = '0';
    while (v) { int d = (int)(v % base); b[i--] = (char)(d < 10 ? '0' + d : 'A' + d - 10); v /= base; }
    if (neg) b[i--] = '-';
    out(b + i + 1);
  }
public:
  void begin(long baud) { ww_uart_begin(baud); }
  void end() {}
  operator bool() const { return true; }
  int available() { return ww_uart_available(63); }
  int read() { return ww_uart_read(63); }
  int peek() { return ww_uart_peek(63); }
  void flush() { fflush(stdout); }
  size_t write(uint8_t c) { if (ww_uart_midi) { ww_uart_send(c); return 1; } char t[2] = {(char)c, 0}; out(t); return 1; }
  size_t write(const uint8_t *b, size_t n) { for (size_t i = 0; i < n; i++) write(b[i]); return n; }
  void print(const char *t) { out(t ? t : ""); }
  void print(const String &t) { out(t.c_str()); }
  void print(char c) { char t[2] = {c, 0}; out(t); }
  void print(int v, int base = DEC) { print((long)v, base); }
  void print(unsigned v, int base = DEC) { print((unsigned long)v, base); }
  void print(long v, int base = DEC) { if (base == DEC && v < 0) num((unsigned long)(-v), 10, true); else num((unsigned long)v, base, false); }
  void print(unsigned long v, int base = DEC) { num(v, base, false); }
  void print(unsigned char v, int base = DEC) { num(v, base, false); }
  void print(double v, int places = 2) { char b[64]; snprintf(b, sizeof b, "%.*f", places, v); out(b); }
  void println() { out("\n"); }
  template <class T> void println(T v) { print(v); out("\n"); }
  template <class T> void println(T v, int base) { print(v, base); out("\n"); }
  void printf(const char *f, ...) { char b[512]; va_list a; va_start(a, f); vsnprintf(b, sizeof b, f, a); va_end(a); out(b); }
};
static WwSerial Serial;

/* ------------------------------------------------------------------ the end: the trace, and the sound */
static void ww_put16(FILE *f, unsigned v) { fputc(v & 255, f); fputc((v >> 8) & 255, f); }
static void ww_put32(FILE *f, unsigned long v) { ww_put16(f, (unsigned)(v & 65535)); ww_put16(f, (unsigned)(v >> 16)); }
static void ww_wav(const char *name, const int16_t *data, long frames, int channels, int rate) {
  FILE *f = fopen(name, "wb"); if (!f) return;
  fwrite("RIFF", 1, 4, f); ww_put32(f, 36 + (unsigned long)frames * 2 * channels); fwrite("WAVEfmt ", 1, 8, f);
  ww_put32(f, 16); ww_put16(f, 1); ww_put16(f, channels); ww_put32(f, rate); ww_put32(f, (unsigned long)rate * 2 * channels);
  ww_put16(f, 2 * channels); ww_put16(f, 16); fwrite("data", 1, 4, f); ww_put32(f, (unsigned long)frames * 2 * channels);
  fwrite(data, 2, (size_t)(frames * channels), f);
  fclose(f);
}

/* which pins make sound: tone, analogWrite, or switched at audio speed (more than 40 times a second) */
static void ww_render() {
  const int SRATE = 48000;
  uint64_t end = ww_us < ww_limit ? ww_us : ww_limit;
  long frames = (long)(end * SRATE / 1000000);
  if (frames <= 0) return;
  bool audio[20]; int count = 0;
  for (int p = 0; p < 20; p++) {
    audio[p] = ww_tones[p] > 0 || ww_pwms[p] > 1000.0 * (end / 1e6) || ww_toggles[p] > 40.0 * (end / 1e6);
    if (audio[p]) count++;
  }
  if (!count) return;
  qsort(ww_ev, ww_nev, sizeof(WwEvent), [](const void *x, const void *y) {
    const WwEvent *a = (const WwEvent *)x, *b = (const WwEvent *)y;
    return a->t != b->t ? (a->t < b->t ? -1 : 1) : (a->seq < b->seq ? -1 : 1); });
  float *mix = (float *)calloc((size_t)frames, sizeof(float));
  for (int p = 0; p < 20; p++) {
    if (!audio[p]) continue;
    float level = 0, toneHz = 0, phase = 0, smooth = 0;
    size_t e = 0;
    for (long n = 0; n < frames; n++) {
      uint64_t t = (uint64_t)n * 1000000 / SRATE;
      while (e < ww_nev && ww_ev[e].t <= t) {
        const WwEvent &ev = ww_ev[e++];
        if (ev.pin != p) continue;
        if (ev.kind == 2) { toneHz = ev.v; if (toneHz <= 0) level = 0; }
        else level = ev.v;
      }
      float x = level;
      if (toneHz > 0) { phase += toneHz / SRATE; phase -= floorf(phase); x = phase < 0.5f ? 1.0f : 0.0f; }
      smooth += (x - smooth) * 0.45f;            /* the RC filter after the pin smooths the edges */
      mix[n] += smooth / count;
    }
  }
  int16_t *pcm = (int16_t *)malloc((size_t)frames * 2);
  float x1 = 0, y1 = 0;
  for (long n = 0; n < frames; n++) {             /* the coupling capacitor: only the changes get through */
    float x = mix[n], y = x - x1 + 0.9995f * y1;
    x1 = x; y1 = y;
    float s = y * 1.4f; s = s > 1 ? 1 : s < -1 ? -1 : s;
    pcm[n] = (int16_t)(s * 32000);
  }
  ww_wav("out.wav", pcm, frames, 1, SRATE);
  free(mix); free(pcm);
}

static void ww_finish() {
  static bool done = false;
  if (done) exit(0);
  done = true;
  fflush(stdout);
  ww_oc_flush(true);
  if (ww_ni2s) ww_wav("out.wav", ww_i2s, (long)(ww_ni2s / ww_i2s_ch), ww_i2s_ch, ww_i2s_rate);
  else ww_render();
  for (int p = 0; p < 20; p++) if (ww_used[p] || ww_mode[p]) {
    int distinct = 0; for (int v = 0; v < 256; v++) distinct += ww_pwmseen[p][v];
    fprintf(stderr, "@@ stat %d %ld %ld %d %ld %ld %d %d\n", p, ww_writes[p], ww_pwms[p], distinct, ww_toggles[p], ww_tones[p], ww_mode[p], ww_level[p]);
  }
  ww_hw_report();
  for (int i = 0; i < ww_nreport; i++) ww_report_hook[i]();
  fprintf(stderr, "@@ end %.3f %d\n", (ww_us < ww_limit ? ww_us : ww_limit) / 1000.0, ww_traced >= ww_trace_max ? 1 : 0);
  fflush(stderr);
  exit(0);
}

static void ww_read_inputs() {
  char line[512];
  while (fgets(line, sizeof line, stdin)) {
    line[strcspn(line, "\r\n")] = 0;
    if (!strncmp(line, "GET ", 4)) { if (ww_nreq < 32) { strncpy(ww_requests[ww_nreq], line + 4, 255); ww_requests[ww_nreq++][255] = 0; } continue; }
    char name[8]; char word[16]; int pin = -1;
    if (sscanf(line, "%7s", name) != 1) continue;
    if (!strcmp(name, "NOISE")) { sscanf(line, "%*s %d", &ww_noise); continue; }
    if (!strcmp(name, "RX")) { ww_uart_feed(line + 2); continue; }
    if (!strcmp(name, "UDP")) {
      if (ww_nudp < 32) {
        WwUdp &u = ww_udp[ww_nudp]; int used = 0; unsigned b; int k;
        if (sscanf(line, "%*s %ld%n", &u.ms, &used) == 1) {
          const char *at = line + used; u.len = 0;
          while (u.len < 512 && sscanf(at, "%x%n", &b, &k) == 1) { u.data[u.len++] = (uint8_t)b; at += k; }
          ww_nudp++;
        }
      }
      continue;
    }
    if (!strcmp(name, "MUX")) {
      char a[8]; int n = 0, used = 0;
      if (sscanf(line, "%*s %7s %d %d %d%n", a, &ww_mux_sel[0], &ww_mux_sel[1], &ww_mux_sel[2], &used) == 4 && a[0] == 'A') {
        ww_mux_pin = 14 + (a[1] - '0'); ww_inset[ww_mux_pin] = true;
        const char *at = line + used; int v, k;
        while (n < 8 && sscanf(at, "%d%n", &v, &k) == 1) { ww_mux_val[n++] = v; at += k; }
        for (int i = 0; i < 3; i++) if (ww_mux_sel[i] < 0 || ww_mux_sel[i] > 19) ww_mux_pin = -1;
      }
      continue;
    }
    if (name[0] == 'A' && name[1] >= '0' && name[1] <= '5') pin = 14 + (name[1] - '0');
    else if (name[0] == 'D') pin = atoi(name + 1);
    if (pin < 0 || pin > 19) continue;
    WwInput in = {0, 0, 0, 0, 0, false};
    if (sscanf(line, "%*s %15s", word) == 1 && !strcmp(word, "seq")) {
      const char *at = strstr(line, "seq") + 3; long t; int v, k; WwSeq &q = ww_seq[pin]; q.n = 0;
      while (q.n < 64 && sscanf(at, "%ld %d%n", &t, &v, &k) == 2) { q.t[q.n] = t; q.v[q.n++] = v; at += k; }
    }
    else if (sscanf(line, "%*s %15s", word) == 1 && !strcmp(word, "ramp")) { in.ramp = true; sscanf(line, "%*s %*s %d %d", &in.a, &in.b); }
    else sscanf(line, "%*s %d %ld %ld", &in.value, &in.from, &in.to);
    ww_in[pin] = in; ww_inset[pin] = true;
  }
}

#ifndef WW_NO_MAIN
int main() {
  ww_read_inputs();
  setup();
  for (long i = 0; i < 40000000L; i++) { loop(); ww_tick(2); }
  ww_finish();
  return 0;
}
#endif
#endif
