/* ww_avr.h: the ATmega328P underneath the pretend Uno (Wirewood's boards module).
 *
 * Arduino's friendly names sit on top of the chip's registers. This file is those registers, with
 * their real names and bit names, behaving the way the datasheet says:
 *
 *   ports      DDRB PORTB PINB (pins 8..13), DDRC PORTC PINC (A0..A5), DDRD PORTD PIND (pins 0..7);
 *              writing a 1 to a PINx bit toggles the pin
 *   timers     Timer0 and Timer2 (8 bits), Timer1 (16 bits): TCCRnA TCCRnB TCNTn OCRnA OCRnB ICR1 TIMSKn.
 *              Normal, CTC, fast PWM and phase-correct PWM; prescalers; compare and overflow interrupts;
 *              the OC pins (6 5, 9 10, 11 3) toggling or making PWM by themselves
 *   the ADC    ADMUX ADCSRA ADCSRB ADC ADCL ADCH: 13 ADC clocks a conversion (25 the first time),
 *              single conversions, free-running, the ADC interrupt
 *   the UART   UBRR0 UCSR0A UCSR0B UCSR0C UDR0, and the receive interrupt. Bytes arrive from the bench
 *              ("RX <ms> <hex bytes>" on stdin), 10 bits each; what the sketch sends is written down
 *   interrupts ISR(TIMER1_COMPA_vect) { } and friends, cli() sei() SREG
 *
 * Time: one tick of the 16 MHz clock is a sixteenth of a microsecond. A register write costs 2 or 3
 * ticks, an interrupt about 49 on top of what its code does. Plain C sums cost nothing here (on the
 * real chip they do: the "on the real chip" view counts them properly).
 */
#ifndef WW_AVR_H
#define WW_AVR_H

#ifndef F_CPU
#define F_CPU 16000000UL
#endif
#define _BV(b) (1 << (b))
#define pgm_read_byte(p) (*(const uint8_t *)(p))
#define pgm_read_word(p) (*(const uint16_t *)(p))
#define pgm_read_dword(p) (*(const uint32_t *)(p))
#define pgm_read_float(p) (*(const float *)(p))
#define pgm_read_byte_near(p) pgm_read_byte(p)
#define pgm_read_word_near(p) pgm_read_word(p)

/* ------------------------------------------------------------------ bit names (as in avr/io.h for the ATmega328P) */
enum {
  PB0 = 0, PB1, PB2, PB3, PB4, PB5, PB6, PB7, PC0 = 0, PC1, PC2, PC3, PC4, PC5, PC6, PD0 = 0, PD1, PD2, PD3, PD4, PD5, PD6, PD7,
  DDB0 = 0, DDB1, DDB2, DDB3, DDB4, DDB5, DDB6, DDB7, DDC0 = 0, DDC1, DDC2, DDC3, DDC4, DDC5, DDD0 = 0, DDD1, DDD2, DDD3, DDD4, DDD5, DDD6, DDD7,
  PORTB0 = 0, PORTB1, PORTB2, PORTB3, PORTB4, PORTB5, PORTC0 = 0, PORTC1, PORTC2, PORTC3, PORTC4, PORTC5,
  PORTD0 = 0, PORTD1, PORTD2, PORTD3, PORTD4, PORTD5, PORTD6, PORTD7,
  PINB0 = 0, PINB1, PINB2, PINB3, PINB4, PINB5, PINC0 = 0, PINC1, PINC2, PINC3, PINC4, PINC5,
  PIND0 = 0, PIND1, PIND2, PIND3, PIND4, PIND5, PIND6, PIND7,
  WGM00 = 0, WGM01 = 1, COM0B0 = 4, COM0B1 = 5, COM0A0 = 6, COM0A1 = 7, CS00 = 0, CS01 = 1, CS02 = 2, WGM02 = 3,
  TOIE0 = 0, OCIE0A = 1, OCIE0B = 2, TOV0 = 0, OCF0A = 1, OCF0B = 2,
  WGM10 = 0, WGM11 = 1, COM1B0 = 4, COM1B1 = 5, COM1A0 = 6, COM1A1 = 7, CS10 = 0, CS11 = 1, CS12 = 2, WGM12 = 3, WGM13 = 4,
  TOIE1 = 0, OCIE1A = 1, OCIE1B = 2, ICIE1 = 5, TOV1 = 0, OCF1A = 1, OCF1B = 2,
  WGM20 = 0, WGM21 = 1, COM2B0 = 4, COM2B1 = 5, COM2A0 = 6, COM2A1 = 7, CS20 = 0, CS21 = 1, CS22 = 2, WGM22 = 3,
  TOIE2 = 0, OCIE2A = 1, OCIE2B = 2, TOV2 = 0, OCF2A = 1, OCF2B = 2,
  MUX0 = 0, MUX1 = 1, MUX2 = 2, MUX3 = 3, ADLAR = 5, REFS0 = 6, REFS1 = 7,
  ADPS0 = 0, ADPS1 = 1, ADPS2 = 2, ADIE = 3, ADIF = 4, ADATE = 5, ADSC = 6, ADEN = 7, ADTS0 = 0, ADTS1 = 1, ADTS2 = 2,
  MPCM0 = 0, U2X0 = 1, UPE0 = 2, DOR0 = 3, FE0 = 4, UDRE0 = 5, TXC0 = 6, RXC0 = 7,
  TXB80 = 0, RXB80 = 1, UCSZ02 = 2, TXEN0 = 3, RXEN0 = 4, UDRIE0 = 5, TXCIE0 = 6, RXCIE0 = 7,
  UCPOL0 = 0, UCSZ00 = 1, UCSZ01 = 2, USBS0 = 3, UPM00 = 4, UPM01 = 5, UMSEL00 = 6, UMSEL01 = 7,
};

/* ------------------------------------------------------------------ the clock, in ticks of 16 MHz */
static const uint64_t WW_NEVER = ~(uint64_t)0;
static inline uint64_t ww_now() { return ww_us * 16 + ww_sub; }
static inline void ww_set_now(uint64_t c) { ww_us = c >> 4; ww_sub = (uint32_t)(c & 15); }
static void ww_note_once(bool &said, const char *text) { if (!said) { said = true; fprintf(stderr, "note: %s\n", text); } }

/* ------------------------------------------------------------------ interrupts */
enum { WW_T0_OVF, WW_TIMER0_COMPA_vect, WW_TIMER0_COMPB_vect, WW_TIMER1_OVF_vect, WW_TIMER1_COMPA_vect, WW_TIMER1_COMPB_vect,
  WW_TIMER2_OVF_vect, WW_TIMER2_COMPA_vect, WW_TIMER2_COMPB_vect, WW_ADC_vect, WW_USART_RX_vect, WW_NIRQ };
static const char *const ww_irq_name[WW_NIRQ] = { "TIMER0_OVF", "TIMER0_COMPA", "TIMER0_COMPB", "TIMER1_OVF", "TIMER1_COMPA", "TIMER1_COMPB",
  "TIMER2_OVF", "TIMER2_COMPA", "TIMER2_COMPB", "ADC", "USART_RX" };
typedef void (*WwIsr)();
static WwIsr ww_isr_fn[WW_NIRQ];
static uint64_t ww_irq_next[WW_NIRQ] = { WW_NEVER, WW_NEVER, WW_NEVER, WW_NEVER, WW_NEVER, WW_NEVER, WW_NEVER, WW_NEVER, WW_NEVER, WW_NEVER, WW_NEVER };
static long ww_irq_count[WW_NIRQ], ww_irq_missed[WW_NIRQ];
static uint64_t ww_irq_longest[WW_NIRQ];
static bool ww_irq_nohandler[WW_NIRQ];
static bool ww_sreg_i = true;                    /* the I bit of SREG: Arduino switches interrupts on before setup() */
static bool ww_in_isr = false;
struct WwIsrReg { WwIsrReg(int src, WwIsr f) { ww_isr_fn[src] = f; ww_hw = true; } };
/* ISR(TIMER1_COMPA_vect) { ... }: the function the chip jumps to when that interrupt comes */
#define ISR(vec, ...) static void ww_isr_##vec(); static WwIsrReg ww_isrreg_##vec(WW_##vec, ww_isr_##vec); static void ww_isr_##vec()
static inline void cli() { ww_hw = true; ww_sreg_i = false; ww_cycles(1); }
static inline void sei() { ww_hw = true; ww_sreg_i = true; ww_cycles(1); }
#define noInterrupts() cli()
#define interrupts() sei()
#define ATOMIC_RESTORESTATE 0
#define ATOMIC_FORCEON 1
#define ATOMIC_BLOCK(how) for (int ww_ab_was = (ww_sreg_i ? 1 : 0), ww_ab_once = (cli(), 1); ww_ab_once; ww_ab_once = 0, ww_sreg_i = ((how) || ww_ab_was))

/* ------------------------------------------------------------------ the timers */
enum { WW_NORMAL, WW_CTC, WW_FAST, WW_PHASE };
struct WwTimer {
  int bits; uint8_t a, b; uint16_t ocra, ocrb, icr; uint8_t timsk;
  uint64_t origin; bool touched;
  uint32_t pre, top, period; int kind; bool topIsA;       /* worked out from a and b */
  float sentTone[2], sentDuty[2]; bool warned[2];
  float wantTone[2]; uint64_t toneAt[2];        /* a new square-wave pitch is noted once the registers have settled */
};
static WwTimer ww_t[3] = { {8, 3, 3}, {16, 1, 3}, {8, 1, 4} };   /* as Arduino leaves them: prescaler 64, PWM modes */
static const int ww_oc_pin[3][2] = { {6, 5}, {9, 10}, {11, 3} };
static bool ww_oc_pending = false;

static void ww_timer_derive(int k) {
  WwTimer &t = ww_t[k];
  static const uint32_t pre01[8] = {0, 1, 8, 64, 256, 1024, 0, 0}, pre2[8] = {0, 1, 8, 32, 64, 128, 256, 1024};
  t.pre = k == 2 ? pre2[t.b & 7] : pre01[t.b & 7];
  t.topIsA = false;
  if (k == 1) {
    int wgm = (t.a & 3) | ((t.b >> 1) & 12);
    switch (wgm) {
      case 1: t.kind = WW_PHASE; t.top = 0xFF; break;
      case 2: t.kind = WW_PHASE; t.top = 0x1FF; break;
      case 3: t.kind = WW_PHASE; t.top = 0x3FF; break;
      case 4: t.kind = WW_CTC; t.top = t.ocra; t.topIsA = true; break;
      case 5: t.kind = WW_FAST; t.top = 0xFF; break;
      case 6: t.kind = WW_FAST; t.top = 0x1FF; break;
      case 7: t.kind = WW_FAST; t.top = 0x3FF; break;
      case 8: case 10: t.kind = WW_PHASE; t.top = t.icr; break;
      case 9: case 11: t.kind = WW_PHASE; t.top = t.ocra; t.topIsA = true; break;
      case 12: t.kind = WW_CTC; t.top = t.icr; break;
      case 14: t.kind = WW_FAST; t.top = t.icr; break;
      case 15: t.kind = WW_FAST; t.top = t.ocra; t.topIsA = true; break;
      default: t.kind = WW_NORMAL; t.top = 0xFFFF;
    }
  } else {
    int wgm = (t.a & 3) | ((t.b >> 1) & 4);
    switch (wgm) {
      case 1: t.kind = WW_PHASE; t.top = 0xFF; break;
      case 2: t.kind = WW_CTC; t.top = t.ocra; t.topIsA = true; break;
      case 3: t.kind = WW_FAST; t.top = 0xFF; break;
      case 5: t.kind = WW_PHASE; t.top = t.ocra; t.topIsA = true; break;
      case 7: t.kind = WW_FAST; t.top = t.ocra; t.topIsA = true; break;
      default: t.kind = WW_NORMAL; t.top = 0xFF;
    }
  }
  t.period = t.kind == WW_PHASE ? 2 * t.top : t.top + 1;
  if (!t.period) t.period = 1;
}

/* when interrupt `src` of a timer next comes, strictly after `after` */
static uint64_t ww_timer_when(int src, uint64_t after) {
  int k = src / 3, what = src % 3;
  WwTimer &t = ww_t[k];
  if (!t.pre || !(t.timsk & (1 << what))) return WW_NEVER;
  uint64_t per = (uint64_t)t.period * t.pre;
  uint64_t start = after >= t.origin ? t.origin + (after - t.origin) / per * per : t.origin;
  uint32_t max = t.bits == 16 ? 0xFFFF : 0xFF;
  uint64_t off[2]; int n = 0;
  if (what == 0) {                               /* overflow: at MAX in normal and CTC mode, at TOP in fast PWM, at BOTTOM in phase-correct */
    if (t.kind == WW_CTC && t.top != max) return WW_NEVER;
    off[n++] = per;
  } else {
    uint32_t ocr = what == 1 ? t.ocra : t.ocrb;
    if (ocr > t.top) return WW_NEVER;
    if (t.kind == WW_PHASE) { off[n++] = (uint64_t)ocr * t.pre; off[n++] = (uint64_t)(2 * t.top - ocr) * t.pre; }
    else off[n++] = (uint64_t)(ocr + 1) * t.pre;
  }
  uint64_t best = WW_NEVER;
  for (int i = 0; i < n; i++) { uint64_t at = start + off[i]; while (at <= after) at += per; if (at < best) best = at; }
  return best;
}
static void ww_timer_sched(int k) { for (int w = 0; w < 3; w++) ww_irq_next[k * 3 + w] = ww_timer_when(k * 3 + w, ww_now()); }

static void ww_pwm_emit(int p, float duty) {
  duty = duty < 0 ? 0 : duty > 1 ? 1 : duty;
  int v = (int)(duty * 255 + 0.5f);
  ww_used[p] = 1; ww_pwms[p]++; ww_pwmseen[p][v] = true;
  ww_event(p, 1, duty);
  ww_trace("pwm", p, v);
}
/* what an OC pin does by itself: toggle on every compare match (a square wave), or PWM */
static void ww_oc_channel(int k, int ch, bool wrote) {
  WwTimer &t = ww_t[k];
  int p = ww_oc_pin[k][ch], com = (t.a >> (ch ? 4 : 6)) & 3;
  uint32_t ocr = ch ? t.ocrb : t.ocra;
  float tone = 0, duty = -1;
  bool out = ww_mode[p] == OUTPUT;
  if (t.pre && com == 1 && (t.kind == WW_CTC || t.kind == WW_NORMAL || (ch == 0 && t.topIsA)) && ocr <= t.top)
    tone = (float)((double)F_CPU / (2.0 * t.pre * t.period));
  else if (t.pre && com >= 2 && (t.kind == WW_FAST || t.kind == WW_PHASE) && !(ch == 0 && t.topIsA)) {
    duty = t.kind == WW_FAST ? (ocr >= t.top ? 1.0f : (ocr + 1.0f) / (t.top + 1.0f)) : (t.top ? (float)ocr / t.top : 0);
    if (duty > 1) duty = 1;
    if (com == 3) duty = 1 - duty;
  }
  if ((tone > 0 || duty >= 0) && !out) {
    if (!t.warned[ch]) { t.warned[ch] = true; fprintf(stderr, "note: Timer%d is set to drive pin %d, but pin %d isn't an output yet, so nothing comes out of it (set its DDR bit, or pinMode(%d, OUTPUT))\n", k, p, p, p); }
    tone = 0; duty = -1;
  }
  if (tone != t.wantTone[ch]) { t.wantTone[ch] = tone; t.toneAt[ch] = ww_now(); ww_oc_pending = true; }
  if (duty >= 0 && (wrote || duty != t.sentDuty[ch])) { t.sentDuty[ch] = duty; ww_pwm_emit(p, duty); }
  if (duty < 0) t.sentDuty[ch] = -1;
}
/* setting a timer up takes a few register writes; only the pitch that stays (100 microseconds or more) is written down */
static void ww_oc_flush(bool all) {
  uint64_t now = ww_now();
  ww_oc_pending = false;
  for (int k = 0; k < 3; k++) for (int ch = 0; ch < 2; ch++) {
    WwTimer &t = ww_t[k];
    if (t.wantTone[ch] == t.sentTone[ch]) continue;
    if (!all && now - t.toneAt[ch] < 1600) { ww_oc_pending = true; continue; }
    int p = ww_oc_pin[k][ch]; float tone = t.wantTone[ch];
    t.sentTone[ch] = tone;
    if (tone > 0) { ww_used[p] = 1; ww_tones[p]++; }
    ww_event_at(t.toneAt[ch] / 16, p, 2, tone);
    if (ww_traced < ww_trace_max) { fprintf(stderr, "@@ tone %.3f %d %g\n", t.toneAt[ch] / 16000.0, p, tone); ww_traced++; }
  }
}
static void ww_oc_refresh() { for (int k = 0; k < 3; k++) if (ww_t[k].touched) { ww_oc_channel(k, 0, false); ww_oc_channel(k, 1, false); } }

/* ------------------------------------------------------------------ the ADC */
static uint8_t ww_admux = 0, ww_adcsra = 0, ww_adcsrb = 0;
static uint16_t ww_adc_val = 0;
static uint64_t ww_adc_done = WW_NEVER;
static bool ww_adc_busy = false, ww_adc_first = true, ww_adc_flag = false, ww_adc_noref = false, ww_adc_used = false;
static long ww_adc_convs = 0;
static inline uint32_t ww_adc_pre() { int p = ww_adcsra & 7; return p ? 1u << p : 2; }
static int ww_adc_sample() {
  int ch = ww_admux & 15, v = 0;
  if (ch <= 5) { int p = 14 + ch; if (ww_inset[p]) { v = ww_inputValue(p); if (v < 0) v = 0; } v = ww_noisy(v > 1023 ? 1023 : v); }
  else if (ch == 14) v = 225;                    /* the chip's own 1.1 V, measured against 5 V */
  int refs = ww_admux >> 6;
  if (refs == 0) ww_note_once(ww_adc_noref, "ADMUX has no voltage reference chosen (REFS0 is 0), so the ADC measures against the AREF pin. Nothing is connected there on an Uno: a real board's readings would be wrong. Use ADMUX = (1 << REFS0) | channel.");
  if (refs == 3 && ch <= 5) { v = (int)(v * 5.0 / 1.1); if (v > 1023) v = 1023; }
  return v;
}
static void ww_adc_complete() {
  ww_adc_val = (uint16_t)ww_adc_sample();
  ww_adc_convs++; ww_adc_flag = true;
  if ((ww_adcsra & (1 << ADATE)) && (ww_adcsrb & 7) == 0) {      /* free-running: the next one starts at once */
    uint64_t per = 13ull * ww_adc_pre(), now = ww_now();
    uint64_t n = now > ww_adc_done ? (now - ww_adc_done) / per : 0;
    ww_adc_convs += (long)n;
    ww_adc_done += (n + 1) * per;
  } else { ww_adc_busy = false; ww_adc_done = WW_NEVER; }
  ww_irq_next[WW_ADC_vect] = (ww_adc_busy && (ww_adcsra & (1 << ADIE))) ? ww_adc_done : WW_NEVER;
}
static inline void ww_adc_poll() { if (ww_adc_busy && ww_now() >= ww_adc_done) ww_adc_complete(); }

/* ------------------------------------------------------------------ the UART (the Uno's one serial port: pins 0 and 1) */
struct WwRx { uint64_t t; uint8_t b; };
static WwRx ww_rx[4096];
static int ww_rx_n = 0, ww_rx_at = 0;
static long ww_rx_lost = 0, ww_rx_read = 0, ww_tx_n = 0;
static uint16_t ww_ubrr = 0;
static uint8_t ww_ucsra = 0, ww_ucsrb = 0, ww_ucsrc = 6;
static long ww_uart_baud = 0;                    /* what Serial.begin( ) asked for (0: the registers decide) */
static bool ww_uart_midi = false, ww_uart_set = false, ww_uart_garble_said = false, ww_uart_lost_said = false, ww_uart_off_said = false;
static uint64_t ww_tx_free = 0;
static double ww_baud_now() {
  if (ww_uart_baud) return (double)ww_uart_baud;
  return (double)F_CPU / ((ww_ucsra & (1 << U2X0) ? 8.0 : 16.0) * (ww_ubrr + 1.0));
}
static void ww_uart_feed(const char *text) {      /* "<ms> <hex> <hex> ...": bytes arriving one after another from that moment */
  double ms = 0; int used = 0;
  if (sscanf(text, "%lf%n", &ms, &used) != 1) return;
  const char *at = text + used; unsigned b; int k;
  uint64_t t = (uint64_t)(ms * 16000.0);
  if (ww_rx_n && t < ww_rx[ww_rx_n - 1].t) t = ww_rx[ww_rx_n - 1].t;
  while (ww_rx_n < 4096 && sscanf(at, "%x%n", &b, &k) == 1) { t += 320 * 16; ww_rx[ww_rx_n++] = {t, (uint8_t)b}; at += k; }   /* 10 bits at 31250 baud: 320 microseconds a byte */
  ww_hw = true;
}
/* how many bytes have arrived and wait to be read; a buffer of `room` bytes loses what doesn't fit */
static int ww_rx_waiting(int room) {
  uint64_t now = ww_now();
  int hi = ww_rx_at;
  while (hi < ww_rx_n && ww_rx[hi].t <= now) hi++;
  int waiting = hi - ww_rx_at;
  if (waiting > room) {
    int drop = waiting - room;
    memmove(&ww_rx[ww_rx_at + room], &ww_rx[hi], (size_t)(ww_rx_n - hi) * sizeof(WwRx));
    ww_rx_n -= drop; ww_rx_lost += drop; waiting = room;
  }
  return waiting;
}
static uint8_t ww_rx_take() {
  uint8_t b = ww_rx[ww_rx_at++].b;
  ww_rx_read++;
  if (ww_rx_at < ww_rx_n && (ww_ucsrb & (1 << RXCIE0))) ww_irq_next[WW_USART_RX_vect] = ww_rx[ww_rx_at].t; else ww_irq_next[WW_USART_RX_vect] = WW_NEVER;
  double baud = ww_baud_now();
  if (baud < 31250 * 0.97 || baud > 31250 * 1.03) {
    if (!ww_uart_garble_said) { ww_uart_garble_said = true; fprintf(stderr, "note: the serial port is set to %.0f baud, but MIDI arrives at 31250: every byte is misread\n", baud); }
    b = (uint8_t)(b * 37 + 11);
  }
  return b;
}
static void ww_uart_begin(long baud) {
  ww_uart_baud = baud; ww_uart_set = true;
  ww_uart_midi = baud == 31250;
  ww_ucsrb |= (1 << RXEN0) | (1 << TXEN0);
}
static int ww_uart_available(int room) { if (ww_rx_n) ww_cycles(8); return ww_rx_n ? ww_rx_waiting(room) : 0; }
static int ww_uart_read(int room) { if (!ww_rx_n) return -1; ww_cycles(8); return ww_rx_waiting(room) ? ww_rx_take() : -1; }
static int ww_uart_peek(int room) { return ww_rx_n && ww_rx_waiting(room) ? ww_rx[ww_rx_at].b : -1; }
static void ww_uart_send(uint8_t b) {
  uint64_t now = ww_now(), byteTime = (uint64_t)(10.0 * F_CPU / ww_baud_now());
  ww_tx_free = (ww_tx_free > now ? ww_tx_free : now) + byteTime;
  double baud = ww_baud_now();
  if (baud < 31250 * 0.97 || baud > 31250 * 1.03) { ww_tx_n++; fputc(b, stdout); ww_cycles(16); return; }   /* not MIDI speed: text for the Serial Monitor */
  if (ww_tx_n++ < 3000) fprintf(stderr, "@@ tx %.3f %02X\n", ww_us / 1000.0, b);
  ww_cycles(16);
}

/* ------------------------------------------------------------------ time moves: run the interrupts that come due */
static void ww_irq_fire(int src) {
  uint64_t due = ww_irq_next[src], began = ww_now();
  if (src == WW_ADC_vect) { if (ww_adc_busy && began >= ww_adc_done) ww_adc_complete(); else { ww_irq_next[src] = WW_NEVER; return; } ww_adc_flag = false; }
  if (!ww_isr_fn[src]) {
    if (!ww_irq_nohandler[src]) {
      ww_irq_nohandler[src] = true;
      fprintf(stderr, "note: the %s interrupt is switched on, but there is no ISR(%s_vect) { }. A real ATmega328P jumps to the reset vector when that happens: the sketch starts again, over and over.\n", ww_irq_name[src], ww_irq_name[src]);
    }
    ww_irq_next[src] = WW_NEVER;
    return;
  }
  ww_in_isr = true;
  ww_set_now(began + 26);                         /* 4 ticks to get there, 3 for the jump in the vector table, and the registers pushed on the stack */
  int rxBefore = ww_rx_at;
  ww_isr_fn[src]();
  ww_set_now(ww_now() + 23);                      /* the registers popped back, and reti */
  ww_in_isr = false;
  ww_irq_count[src]++;
  uint64_t now = ww_now(), took = now - began;
  if (took > ww_irq_longest[src]) ww_irq_longest[src] = took;
  if (src < 9) {
    uint64_t next = ww_timer_when(src, due);
    if (next <= now) {                            /* it came due again while the ISR was still running: the chip remembers one, loses the rest */
      WwTimer &t = ww_t[src / 3];
      ww_irq_missed[src] += (long)((now - next) / ((uint64_t)t.period * t.pre));
      next = now;
    }
    ww_irq_next[src] = next;
  } else if (src == WW_USART_RX_vect) {
    if (ww_rx_at == rxBefore) { ww_rx_at++; ww_rx_lost++; }     /* the ISR didn't read UDR0 */
    ww_irq_next[src] = (ww_rx_at < ww_rx_n && (ww_ucsrb & (1 << RXCIE0))) ? ww_rx[ww_rx_at].t : WW_NEVER;
  }
  if (ww_us >= ww_limit) ww_finish();
}
static void ww_hw_advance(uint64_t cycles) {
  uint64_t target = ww_now() + cycles;
  if (!ww_in_isr && ww_sreg_i) {
    for (;;) {
      int which = -1; uint64_t te = WW_NEVER;
      for (int i = 0; i < WW_NIRQ; i++) if (ww_irq_next[i] < te) { te = ww_irq_next[i]; which = i; }
      if (which < 0 || te > target) break;
      if (te > ww_now()) ww_set_now(te);
      if (ww_us >= ww_limit) ww_finish();
      ww_irq_fire(which);
    }
  }
  if (ww_now() < target) ww_set_now(target);
  if (ww_oc_pending) ww_oc_flush(false);
  if (ww_us >= ww_limit) ww_finish();
}

/* ------------------------------------------------------------------ the registers themselves */
enum { R_DDRB, R_PORTB, R_PINB, R_DDRC, R_PORTC, R_PINC, R_DDRD, R_PORTD, R_PIND,
  R_TCCR0A, R_TCCR0B, R_TCNT0, R_OCR0A, R_OCR0B, R_TIMSK0, R_TIFR0,
  R_TCCR1A, R_TCCR1B, R_TCCR1C, R_TCNT1, R_OCR1A, R_OCR1B, R_ICR1, R_TIMSK1, R_TIFR1,
  R_TCCR2A, R_TCCR2B, R_TCNT2, R_OCR2A, R_OCR2B, R_TIMSK2, R_TIFR2,
  R_ADMUX, R_ADCSRA, R_ADCSRB, R_ADC, R_ADCL, R_ADCH, R_DIDR0,
  R_UBRR0, R_UBRR0L, R_UBRR0H, R_UCSR0A, R_UCSR0B, R_UCSR0C, R_UDR0, R_SREG, R_OTHER };

static void ww_pin_level(int p, int v) {
  ww_used[p] = 1;
  if (v != ww_level[p]) { ww_writes[p]++; ww_toggles[p]++; ww_level[p] = (uint8_t)v; ww_event(p, 0, (float)v); ww_trace("pin", p, v); }
}
static void ww_port_span(int id, int &base, int &n) {
  if (id <= R_PINB) { base = 8; n = 6; } else if (id <= R_PINC) { base = 14; n = 6; } else { base = 0; n = 8; }
}
static unsigned ww_port_read(int id) {
  int base, n; ww_port_span(id, base, n);
  int what = id % 3;                             /* 0 DDR, 1 PORT, 2 PIN */
  unsigned v = 0;
  for (int i = 0; i < n; i++) {
    int p = base + i, bit;
    bool out = ww_mode[p] == OUTPUT;
    if (what == 0) bit = out;
    else if (what == 1) bit = out ? ww_level[p] : ww_mode[p] == INPUT_PULLUP;
    else {
      int in = ww_inset[p] ? ww_inputValue(p) : -1;
      bit = in >= 0 ? (in ? 1 : 0) : out ? ww_level[p] : ww_mode[p] == INPUT_PULLUP;
    }
    if (bit) v |= 1u << i;
  }
  return v;
}
static void ww_port_write(int id, unsigned x) {
  int base, n; ww_port_span(id, base, n);
  int what = id % 3;
  if (what == 2) { x = ww_port_read(id - 1) ^ x; what = 1; }     /* writing 1s to PINx toggles those bits of PORTx */
  for (int i = 0; i < n; i++) {
    int p = base + i, bit = (x >> i) & 1;
    bool out = ww_mode[p] == OUTPUT;
    if (what == 0) {
      if (bit && !out) {
        bool high = ww_mode[p] == INPUT_PULLUP;
        ww_mode[p] = OUTPUT;
        if (ww_traced < ww_trace_max) { fprintf(stderr, "@@ mode %.3f %d %d\n", ww_us / 1000.0, p, OUTPUT); ww_traced++; }
        ww_used[p] = 1;
        if (high) ww_pin_level(p, 1);
      } else if (!bit && out) {
        bool high = ww_level[p];
        if (high) ww_pin_level(p, 0);
        ww_mode[p] = high ? INPUT_PULLUP : INPUT;
      }
    } else {
      if (out) ww_pin_level(p, bit);
      else ww_mode[p] = bit ? INPUT_PULLUP : INPUT;
    }
  }
  if (what == 0 && ww_hw) ww_oc_refresh();
  ww_cycles(3);
}

static unsigned ww_reg_read(int id, unsigned v) {
  if (id <= R_PIND) { ww_cycles(1); return ww_port_read(id); }
  switch (id) {
    case R_TCNT0: case R_TCNT1: case R_TCNT2: {
      WwTimer &t = ww_t[id == R_TCNT0 ? 0 : id == R_TCNT1 ? 1 : 2];
      ww_cycles(2);
      if (!t.pre) return v;
      uint64_t ticks = (ww_now() - t.origin) / t.pre % t.period;
      return (unsigned)(t.kind == WW_PHASE && ticks > t.top ? 2 * t.top - ticks : ticks);
    }
    case R_ADCSRA: ww_cycles(5); ww_adc_poll(); return (ww_adcsra & 0xAF) | (ww_adc_busy ? 1 << ADSC : 0) | (ww_adc_flag ? 1 << ADIF : 0);
    case R_ADC: ww_cycles(4); ww_adc_poll(); return ww_admux & (1 << ADLAR) ? (unsigned)(ww_adc_val << 6) : ww_adc_val;
    case R_ADCL: ww_cycles(2); ww_adc_poll(); return (ww_admux & (1 << ADLAR) ? ww_adc_val << 6 : ww_adc_val) & 0xFF;
    case R_ADCH: ww_cycles(2); ww_adc_poll(); return ((ww_admux & (1 << ADLAR) ? ww_adc_val << 6 : ww_adc_val) >> 8) & 0xFF;
    case R_UCSR0A: {
      ww_cycles(5);
      unsigned r = ww_ucsra & (1 << U2X0);
      if (ww_rx_n && !(ww_ucsrb & (1 << RXEN0))) ww_note_once(ww_uart_off_said, "bytes are arriving, but the receiver is off: set RXEN0 in UCSR0B");
      if ((ww_ucsrb & (1 << RXEN0)) && ww_rx_waiting(2)) r |= 1 << RXC0;
      if (ww_now() >= ww_tx_free) r |= (1 << UDRE0) | (1 << TXC0);
      return r;
    }
    case R_UDR0: ww_cycles(2); return (ww_ucsrb & (1 << RXEN0)) && ww_rx_waiting(2) ? ww_rx_take() : 0;
    case R_SREG: return ww_sreg_i ? 0x80 : 0;
    default: return v;
  }
}
static void ww_timer_wrote(int k, bool restart) {
  WwTimer &t = ww_t[k];
  ww_hw = true; t.touched = true;
  bool ran = t.pre != 0;
  ww_timer_derive(k);
  if (restart || !ran) t.origin = ww_now();
  ww_timer_sched(k);
}
static void ww_reg_write(int id, unsigned old, unsigned x) {
  (void)old;
  if (id <= R_PIND) { ww_port_write(id, x); return; }
  int k = id >= R_TCCR2A && id <= R_TIFR2 ? 2 : id >= R_TCCR1A && id <= R_TIFR1 ? 1 : 0;
  WwTimer &t = ww_t[k];
  switch (id) {
    case R_TCCR0A: case R_TCCR1A: case R_TCCR2A: t.a = (uint8_t)x; ww_timer_wrote(k, false); ww_oc_channel(k, 0, false); ww_oc_channel(k, 1, false); break;
    case R_TCCR0B: case R_TCCR1B: case R_TCCR2B: t.b = (uint8_t)x; ww_timer_wrote(k, false); ww_oc_channel(k, 0, false); ww_oc_channel(k, 1, false); break;
    case R_TCNT0: case R_TCNT1: case R_TCNT2: ww_hw = true; t.touched = true; ww_timer_derive(k); t.origin = ww_now() - (uint64_t)x * (t.pre ? t.pre : 1); ww_timer_sched(k); break;
    case R_OCR0A: case R_OCR1A: case R_OCR2A: t.ocra = (uint16_t)x; ww_timer_wrote(k, false); ww_oc_channel(k, 0, true); if (t.topIsA) ww_oc_channel(k, 1, false); break;
    case R_OCR0B: case R_OCR1B: case R_OCR2B: t.ocrb = (uint16_t)x; ww_timer_wrote(k, false); ww_oc_channel(k, 1, true); break;
    case R_ICR1: t.icr = (uint16_t)x; ww_timer_wrote(k, false); break;
    case R_TIMSK0: case R_TIMSK1: case R_TIMSK2: t.timsk = (uint8_t)x; ww_timer_wrote(k, false); break;
    case R_ADMUX: ww_hw = true; ww_adc_used = true; ww_admux = (uint8_t)x; break;
    case R_ADCSRB: ww_hw = true; ww_adcsrb = (uint8_t)x; break;
    case R_ADCSRA:
      ww_hw = true; ww_adc_used = true;
      ww_adc_poll();
      if (x & (1 << ADIF)) ww_adc_flag = false;      /* writing a 1 to ADIF clears it */
      ww_adcsra = (uint8_t)(x & ~((1 << ADIF) | (1 << ADSC)));
      if (!(x & (1 << ADEN))) { ww_adc_busy = false; ww_adc_first = true; ww_adc_done = WW_NEVER; }
      else if ((x & (1 << ADSC)) && !ww_adc_busy) {
        ww_adc_busy = true;
        ww_adc_done = ww_now() + (ww_adc_first ? 25ull : 13ull) * ww_adc_pre();     /* 13 ADC clocks a conversion; the first one takes 25 */
        ww_adc_first = false;
      }
      ww_irq_next[WW_ADC_vect] = (ww_adc_busy && (ww_adcsra & (1 << ADIE))) ? ww_adc_done : WW_NEVER;
      break;
    case R_UBRR0: ww_hw = true; ww_ubrr = (uint16_t)(x & 0xFFF); ww_uart_baud = 0; ww_uart_set = true; break;
    case R_UBRR0L: ww_hw = true; ww_ubrr = (uint16_t)((ww_ubrr & 0xF00) | (x & 0xFF)); ww_uart_baud = 0; ww_uart_set = true; break;
    case R_UBRR0H: ww_hw = true; ww_ubrr = (uint16_t)((ww_ubrr & 0xFF) | ((x & 0xF) << 8)); ww_uart_baud = 0; ww_uart_set = true; break;
    case R_UCSR0A: ww_hw = true; ww_ucsra = (uint8_t)(x & (1 << U2X0)); break;
    case R_UCSR0B:
      ww_hw = true; ww_ucsrb = (uint8_t)x; ww_uart_midi = true;
      ww_irq_next[WW_USART_RX_vect] = (ww_rx_at < ww_rx_n && (x & (1 << RXCIE0)) && (x & (1 << RXEN0))) ? ww_rx[ww_rx_at].t : WW_NEVER;
      break;
    case R_UCSR0C: ww_ucsrc = (uint8_t)x; break;
    case R_UDR0: ww_hw = true; if (ww_ucsrb & (1 << TXEN0)) ww_uart_send((uint8_t)x); break;
    case R_SREG: ww_hw = true; ww_sreg_i = (x & 0x80) != 0; break;
    default: break;
  }
  ww_cycles(2);
}

template <class T> struct WwReg {
  int id; T v;
  constexpr explicit WwReg(int i, T init = 0) : id(i), v(init) {}
  operator T() const { return (T)ww_reg_read(id, v); }
  WwReg &operator=(unsigned long x) { T old = v; v = (T)x; ww_reg_write(id, old, v); return *this; }
  WwReg &operator=(const WwReg &o) { return *this = (unsigned long)(T)o; }
  WwReg &operator|=(unsigned long x) { return *this = (unsigned long)(T)ww_reg_read(id, v) | x; }
  WwReg &operator&=(unsigned long x) { return *this = (unsigned long)(T)ww_reg_read(id, v) & x; }
  WwReg &operator^=(unsigned long x) { return *this = (unsigned long)(T)ww_reg_read(id, v) ^ x; }
  WwReg &operator+=(unsigned long x) { return *this = (unsigned long)(T)ww_reg_read(id, v) + x; }
  WwReg &operator-=(unsigned long x) { return *this = (unsigned long)(T)ww_reg_read(id, v) - x; }
  WwReg &operator++() { return *this += 1; }
  WwReg &operator--() { return *this -= 1; }
  T operator++(int) { T was = (T)*this; *this = (unsigned long)was + 1; return was; }
  T operator--(int) { T was = (T)*this; *this = (unsigned long)was - 1; return was; }
};
typedef WwReg<uint8_t> WwReg8;
typedef WwReg<uint16_t> WwReg16;
static WwReg8 DDRB(R_DDRB), PORTB(R_PORTB), PINB(R_PINB), DDRC(R_DDRC), PORTC(R_PORTC), PINC(R_PINC), DDRD(R_DDRD), PORTD(R_PORTD), PIND(R_PIND);
static WwReg8 TCCR0A(R_TCCR0A, 3), TCCR0B(R_TCCR0B, 3), TCNT0(R_TCNT0), OCR0A(R_OCR0A), OCR0B(R_OCR0B), TIMSK0(R_TIMSK0), TIFR0(R_TIFR0);
static WwReg8 TCCR1A(R_TCCR1A, 1), TCCR1B(R_TCCR1B, 3), TCCR1C(R_TCCR1C), TIMSK1(R_TIMSK1), TIFR1(R_TIFR1);
static WwReg16 TCNT1(R_TCNT1), OCR1A(R_OCR1A), OCR1B(R_OCR1B), ICR1(R_ICR1);
static WwReg8 TCCR2A(R_TCCR2A, 1), TCCR2B(R_TCCR2B, 4), TCNT2(R_TCNT2), OCR2A(R_OCR2A), OCR2B(R_OCR2B), TIMSK2(R_TIMSK2), TIFR2(R_TIFR2);
static WwReg8 ADMUX(R_ADMUX), ADCSRA(R_ADCSRA), ADCSRB(R_ADCSRB), ADCL(R_ADCL), ADCH(R_ADCH), DIDR0(R_DIDR0);
static WwReg16 ADC(R_ADC), ADCW(R_ADC);
static WwReg16 UBRR0(R_UBRR0);
static WwReg8 UBRR0L(R_UBRR0L), UBRR0H(R_UBRR0H), UCSR0A(R_UCSR0A), UCSR0B(R_UCSR0B), UCSR0C(R_UCSR0C, 6), UDR0(R_UDR0), SREG(R_SREG), GTCCR(R_OTHER), PRR(R_OTHER);

static inline void _delay_ms(double ms) { ww_tick((uint64_t)(ms * 1000)); }
static inline void _delay_us(double us) { ww_cycles((uint32_t)(us * 16)); }

/* ------------------------------------------------------------------ at the end: what the hardware did */
static void ww_hw_report() {
  static const char *const kinds[] = { "normal", "ctc", "fast", "phase" };
  double secs = (ww_us < ww_limit ? ww_us : ww_limit) / 1e6;
  if (secs <= 0) secs = 1e-9;
  for (int k = 0; k < 3; k++) if (ww_t[k].touched) {
    WwTimer &t = ww_t[k];
    fprintf(stderr, "@@ timer %d %s %u %u %.3f\n", k, kinds[t.kind], t.top, t.pre, t.pre ? (double)F_CPU / ((double)t.pre * t.period) : 0.0);
  }
  for (int i = 0; i < WW_NIRQ; i++) if (ww_irq_count[i] || ww_irq_missed[i]) {
    fprintf(stderr, "@@ isr %s %ld %.2f %ld\n", ww_irq_name[i], ww_irq_count[i], ww_irq_longest[i] / 16.0, ww_irq_missed[i]);
    if (ww_irq_missed[i] > 0 && i < 9) {
      WwTimer &t = ww_t[i / 3];
      fprintf(stderr, "note: ISR(%s_vect) takes up to %.0f microseconds, but that interrupt comes every %.1f: it ran %.0f times a second instead of %.0f, and the rest of the sketch barely got a turn\n",
        ww_irq_name[i], ww_irq_longest[i] / 16.0, (double)t.period * t.pre / 16.0, ww_irq_count[i] / secs, (double)F_CPU / ((double)t.pre * t.period));
    }
  }
  if (ww_adc_used) fprintf(stderr, "@@ adc %ld %u\n", ww_adc_convs, ww_adc_pre());
  if (ww_rx_n || ww_tx_n || ww_uart_set) {
    ww_rx_waiting(63);
    fprintf(stderr, "@@ uart %.0f %ld %ld %ld %d\n", ww_baud_now(), ww_rx_read, ww_rx_lost, ww_tx_n, ww_rx_n - ww_rx_at);
    if (ww_rx_lost > 0) fprintf(stderr, "note: %ld byte%s arrived on the serial port and got lost: nothing read %s in time\n", ww_rx_lost, ww_rx_lost == 1 ? "" : "s", ww_rx_lost == 1 ? "it" : "them");
  }
}
#endif
