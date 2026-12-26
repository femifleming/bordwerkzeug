// boards, chapter 2: the chip without the training wheels. Registers, timers, interrupts, the ADC, MIDI bytes,
// FreeRTOS, and the Teensy and Daisy in depth. The pretend boards in sim/ model all of it.
import * as R from './runtime.js';
import { fill } from '../../core/fill.js';

const S = String.raw;
const compiled = r => r.stage === 'compile' ? 'It doesn\'t compile yet: ' + (r.line ? 'line ' + r.line + ': ' : '') + r.error : null;
const ran = r => compiled(r) || (r.ok === false && r.error ? r.error : null) || (!r.trace ? 'Press run.' : null);
const hw = r => (r.trace && r.trace.hw) || { timers: {}, isr: {}, tx: [], dac: [] };
const near = (a, b, tol) => typeof a === 'number' && Math.abs(a - b) <= tol;
const ser = r => (r.serial || []).map(l => l.trim()).filter(Boolean);
const hzOf = (r, a = 0, b = 1) => r.samples ? R.measure(r.samples, r.sr, Math.floor(a * r.samples.length), Math.floor(b * r.samples.length)) : { hz: 0, rms: 0 };
const check = f => r => ran(r) || f(r);
const printed = want => check(r => {
  const got = ser(r);
  return got.join('|') === want.join('|') ? true : `The sketch printed ${got.slice(0, 10).join(', ') || 'nothing'}; it should print ${want.join(', ')}.`;
});
const q = (question, options, answer, why, wrong) => ({ quiz: { q: question, options, answer, why, wrong } });

// ------------------------------------------------------------------ 1. ports
const ports = {
  id: 'ports', title: 'the pins are three registers', minutes: 18, bench: 'uno',
  chapter: 'going deep', chapterNote: 'registers, timers, interrupts and buses, with no helper functions in between',
  blurb: 'DDRB, PORTB, PINB, what digitalWrite costs, and a square wave by hand',
  steps: [
    {
      say: `<p>The Uno's pins are wired to the chip in groups of up to eight, called <b>ports</b>. Pins 8 to 13 are bits 0 to 5 of
        port B. Each port has three registers:</p>
        <ul><li><code>DDRB</code>: a 1 bit makes that pin an output</li>
        <li><code>PORTB</code>: the level each output has</li>
        <li><code>PINB</code>: reads the levels. Writing a 1 here flips that pin</li></ul>
        <p>One write sets eight bits at the same instant. <code>0b010101</code> puts a 1 in bits 0, 2 and 4.</p>`,
      task: 'Make pins 8 to 13 outputs, then switch on pins 8, 10 and 12 together, with one write each.',
      ...fill(S`void setup() {
  DDRB = ⟪0b111111¦0⟫;     // which pins are outputs
  PORTB = ⟪0b010101¦0⟫;    // which are on
}

void loop() {
}
`),
      seconds: 0.2,
      check: check(r => {
        const lit = [8, 9, 10, 11, 12, 13].filter(p => (r.trace.stats[p] || {}).level === 1);
        if (lit.join() !== '8,10,12') return `Lit now: ${lit.join(', ') || 'none'}. Wanted: 8, 10, 12. Bit 0 is pin 8.`;
        const t = r.trace.events.filter(e => e.kind === 'pin' && e.v === 1).map(e => e.t);
        return Math.max(...t) - Math.min(...t) < 0.002 ? true : 'They came on one after another. Write PORTB once.';
      }),
      hints: ['An output is a 1 in <code>DDRB</code>. All six are <code>0b111111</code>.'],
    },
    {
      bench: 'chip', lang: 'c', target: 'avr',
      say: `<p><code>digitalWrite(13, HIGH)</code> is kind to you: it looks the pin number up in tables in flash, checks whether PWM
        is running on it, switches interrupts off, reads the port, changes one bit and writes it back. Compiled from the Arduino AVR
        core 1.8.6 that is around 60 ticks of the clock, near 4 µs.</p>
        <p>When the port and bit are known while compiling, <code>PORTB |= _BV(5)</code> becomes the single instruction
        <code>sbi</code>, 2 ticks. <code>_BV(5)</code> means <code>1 &lt;&lt; 5</code>.</p>
        <p>Here the bit number sits in a <code>volatile</code> variable, so the compiler can't know it in advance.</p>`,
      task: 'Run it and read the assembly. Then write the bit number into both lines, so that each becomes one instruction.',
      ...fill(S`#include <avr/io.h>

volatile uint8_t bit = 5;

int main(void)
{
  DDRB |= _BV(5);
  for (;;) {
    PORTB |= _BV(⟪5¦bit⟫);    // on
    PORTB &= ~_BV(⟪5¦bit⟫);   // off
  }
}
`),
      check: r => compiled(r) || (r.ok === false ? r.error : r.target !== 'avr' ? 'Choose the ATmega328P tab.'
        : /sbi\s+0x05, 5[\s\S]*cbi\s+0x05, 5/.test(r.asm) ? true : 'I don\'t see sbi 0x05, 5 followed by cbi 0x05, 5 yet. 0x05 is PORTB.'),
    },
    {
      say: `<p>Make a sound by hand: flip a pin, wait, flip it again. This is <b>bit-banging</b>. One full wave is two flips, so
        5000 Hz means a flip every 100 µs. <code>PINB = _BV(0);</code> flips pin 8.</p>
        <p>It works, and the processor can do nothing else while it waits. The next lesson hands the job to a timer.</p>`,
      task: 'Make a 5000 Hz square wave on pin 8.',
      ...fill(S`void setup() {
  DDRB |= _BV(0);
}

void loop() {
  ⟪PINB = _BV(0);
  delayMicroseconds(100);¦⟫
}
`),
      seconds: 0.5,
      check: check(r => { const h = hzOf(r).hz; return near(h, 4950, 150) ? true : `I measure ${Math.round(h || 0)} Hz. Flip once, then wait 100 µs.`; }),
    },
    q('A speaker is on pin 8 and an LED on pin 13, both on port B. You write <code>PORTB = _BV(0);</code> to raise pin 8. What happens to the LED?',
      ['it goes off: = writes all eight bits', 'nothing: only bit 0 is named', 'it blinks once'], 0,
      'Yes. <code>|=</code> sets a bit and keeps the others. A plain <code>=</code> decides all eight.',
      { 1: 'The bits you did not name are written as 0.', 2: 'It goes off and stays off.' }),
  ],
};

// ------------------------------------------------------------------ 2. timers
const timers = {
  id: 'timers', title: 'timers and interrupts', minutes: 22, bench: 'uno',
  blurb: 'Timer1 in CTC mode, prescalers, and a function the hardware calls',
  steps: [
    {
      say: `<p>A <b>timer</b> is a counter that the clock drives by itself. The <b>prescaler</b> N decides that it counts once every
        1, 8, 64, 256 or 1024 ticks. In <b>CTC mode</b> (clear timer on compare) Timer1 counts up to the number in
        <code>OCR1A</code>, goes back to 0 and starts again.</p>
        <p>So it comes round <code>16 000 000 / (N × (1 + OCR1A))</code> times a second.</p>`,
    },
    q('With prescaler 8, which OCR1A makes Timer1 come round 1000 times a second?', ['1999', '2000', '16000'], 0,
      'Yes: 16 000 000 / (8 × 2000) = 1000. Counting from 0 to 1999 is 2000 steps.',
      { 1: 'That is 2001 steps, because 0 counts too.', 2: 'With prescaler 8 that comes round about 125 times a second.' }),
    {
      say: `<p>A timer can flip its own pin with no code running. <code>COM1A0</code> says: flip OC1A (pin 9) at each compare.
        <code>WGM12</code> picks CTC, and <code>CS11</code> picks prescaler 8. Two flips make one wave, so the pin runs at
        <code>16 000 000 / (2 × 8 × (1 + OCR1A))</code>.</p>`,
      task: 'Make pin 9 sound an A, 440 Hz, while <code>loop</code> stays empty.',
      ...fill(S`void setup() {
  DDRB |= _BV(1);                 // pin 9 out
  TCCR1A = _BV(COM1A0);           // flip pin 9 on compare
  TCCR1B = _BV(WGM12) ⟪| _BV(CS11)¦⟫;   // CTC, and the clock
  OCR1A = ⟪2272¦100⟫;
}

void loop() {
}
`),
      seconds: 0.5,
      check: check(r => {
        const t = hw(r).timers[1];
        if (!t || !t.pre) return 'The timer has no clock yet: add a CS bit to TCCR1B.';
        const h = hzOf(r).hz;
        return t.kind === 'ctc' && near(h, 440, 4) ? true : `I measure ${Math.round(h || 0)} Hz. Solve 440 = 16000000 / (16 × (1 + OCR1A)).`;
      }),
    },
    {
      say: `<p>An <b>interrupt</b> makes the hardware call a function of yours. The processor drops what it was doing, runs the
        <b>ISR</b> (interrupt service routine), and carries on where it was. <code>OCIE1A</code> in <code>TIMSK1</code> asks for
        one at every compare, and <code>sei()</code> allows interrupts.</p>
        <p>This timer comes round 1000 times a second. Count 250 of those and flip the LED.</p>`,
      task: 'Finish the ISR so the LED on pin 13 changes every 250 ms.',
      ...fill(S`volatile uint16_t n = 0;

ISR(TIMER1_COMPA_vect) {
  ⟪n++;
  if (n == 250) {
    n = 0;
    PINB = _BV(5);
  }¦⟫
}

void setup() {
  DDRB |= _BV(5);
  TCCR1A = 0;
  TCCR1B = _BV(WGM12) | _BV(CS11);
  OCR1A = 1999;
  TIMSK1 = _BV(OCIE1A);
  sei();
}

void loop() {
}
`),
      seconds: 2,
      check: check(r => {
        const b = R.blinks(r.trace, 13);
        if (!b.length) return 'Pin 13 never blinked. Count in the ISR, and flip with PINB = _BV(5).';
        return near(b[0].on, 250, 5) ? true : `The LED stays on for ${Math.round(b[0].on)} ms; wanted 250.`;
      }),
    },
    q('You want one interrupt a second and write <code>TCCR1B = _BV(WGM12) | _BV(CS10);</code> (prescaler 1) with <code>OCR1A = 15999999;</code>. What goes wrong?',
      ['OCR1A has 16 bits, so only the low part of the number is kept', 'the chip waits one second, correctly', 'the compiler refuses to build it'], 0,
      'Yes: the biggest value is 65535. The compiler may warn and then cuts the number. Use prescaler 256 and 62499.',
      { 1: 'The number doesn\'t fit in the register.', 2: 'It builds, at most with a warning, which makes this a quiet fault.' }),
  ],
};

// ------------------------------------------------------------------ 3. wavetable
const OSC_SETUP = S`void setup() {
  for (int i = 0; i < 256; i++) table[i] = 128 + 127 * sin(6.2831853 * i / 256);
  DDRB |= _BV(3);                                  // pin 11 is OC2A
  TCCR2A = _BV(COM2A1) | _BV(WGM21) | _BV(WGM20);  // fast PWM
  TCCR2B = _BV(CS20);                              // 62500 Hz
  TCCR1A = 0;
  TCCR1B = _BV(WGM12) | _BV(CS10);
  OCR1A = 799;                                     // 20000 Hz
  TIMSK1 = _BV(OCIE1A);
  sei();
}
`;
const wavetable = {
  id: 'wavetable', title: 'an oscillator inside an interrupt', minutes: 24, bench: 'uno',
  blurb: 'a phase accumulator, a wavetable, PWM out, and variables two places share',
  steps: [
    {
      say: `<p>Now two timers work together. Timer2 makes fast PWM on pin 11, 62500 pulses a second, and <code>OCR2A</code> sets how
        wide each pulse is: that is your output voltage, after a resistor and capacitor. Timer1 interrupts 20000 times a second to
        give it the next value.</p>
        <p>The value comes from a <b>wavetable</b>: one cycle of a wave, 256 numbers. A 16-bit <b>phase</b> goes round it. Each time,
        add <code>step</code>, then use the top 8 bits, <code>phase &gt;&gt; 8</code>, as the place in the table. For a pitch f,
        step is <code>f × 65536 / 20000</code>.</p>`,
      task: 'Write the two lines of the ISR. The step given is for 440 Hz.',
      ...fill(S`uint8_t table[256];
uint16_t phase = 0;
volatile uint16_t step = 1442;

ISR(TIMER1_COMPA_vect) {
  ⟪phase += step;
  OCR2A = table[phase >> 8];¦⟫
}

` + OSC_SETUP + S`
void loop() {
}
`),
      seconds: 0.5,
      check: check(r => {
        const i = hw(r).isr.TIMER1_COMPA;
        if (!i) return 'The interrupt never ran.';
        const h = hzOf(r).hz;
        return near(h, 440, 5) ? true : `I measure ${Math.round(h || 0)} Hz. Add step to phase, then write table[phase >> 8] to OCR2A.`;
      }),
    },
    {
      say: `<p>Now <code>loop</code> chooses the pitch while the ISR plays it. A 16-bit number takes two instructions to copy on an
        8-bit chip. If the interrupt lands between them it reads half old, half new. Switch interrupts off for that one line:
        <code>cli();</code> then <code>sei();</code>.</p>
        <p>Do the sum in 32 bits: <code>(uint32_t)hz * 65536 / 20000</code>.</p>`,
      task: 'Make the pot on A0 set the pitch: <code>hz</code> is given, work out the step and hand it over safely. The pot is at 1023, so hz is 880.',
      ...fill(S`uint8_t table[256];
uint16_t phase = 0;
volatile uint16_t step = 0;

ISR(TIMER1_COMPA_vect) {
  phase += step;
  OCR2A = table[phase >> 8];
}

` + OSC_SETUP + S`
void loop() {
  int hz = map(analogRead(A0), 0, 1023, 110, 880);
  ⟪uint16_t s = (uint32_t)hz * 65536 / 20000;
  cli();
  step = s;
  sei();¦⟫
  delay(5);
}
`),
      inputs: { A0: 1023 }, seconds: 0.5,
      check: check(r => { const h = hzOf(r, 0.2, 1).hz; return near(h, 880, 10) ? true : `I measure ${Math.round(h || 0)} Hz; wanted 880.`; }),
      hints: ['<code>step = (uint32_t)hz * 65536 / 20000</code>, between <code>cli()</code> and <code>sei()</code>.'],
    },
    q('<code>bool ready = false;</code> is set to true inside an ISR. <code>loop</code> has <code>while (!ready) {}</code> and never gets past it on the real chip. Why?',
      ['without volatile the compiler may read ready once and keep that copy', 'interrupts can\'t write to variables', 'bool is too small to share'], 0,
      'Yes. <code>volatile</code> says: read it from memory every time, someone else changes it. It does not make a 16-bit copy safe, that is what cli and sei are for.',
      { 1: 'They can, and do.', 2: 'One byte is the safest size there is.' }),
    q('The interrupt comes every 50 µs. Someone puts <code>sin()</code> in the ISR, which takes around 100 µs on this chip. What do you hear and see?',
      ['a low, wrong pitch, and loop() hardly runs', 'the same pitch, a bit quieter', 'a clean tone with more harmonics'], 0,
      'Yes. Interrupts are missed, so the phase advances too rarely. That is why the sine is worked out once, into a table. Flip a spare pin at the start and end of the ISR and an oscilloscope shows the time it takes.',
      { 1: 'Fewer updates a second means a lower pitch.', 2: 'The ISR can\'t finish in time.' }),
  ],
};

// ------------------------------------------------------------------ 4. ADC
const adc = {
  id: 'adc', title: 'reading knobs properly', minutes: 22, bench: 'uno',
  blurb: 'conversion time, noise, hysteresis and eight knobs on one pin',
  steps: [
    {
      say: `<p>The <b>ADC</b> turns 0 to 5 V into 0 to 1023. It needs its own slower clock, 50 to 200 kHz for the full 10 bits, so
        with a 16 MHz chip the prescaler is 128: 125 kHz. A conversion takes 13 of those, about 104 µs (the first takes 25).</p>
        <p>By hand: <code>ADMUX = _BV(REFS0) | channel;</code> picks 5 V as the top and the pin. <code>ADSC</code> starts a
        conversion, and the chip clears it when the answer is in <code>ADC</code>.</p>`,
      task: 'Finish <code>read_adc</code>: choose the channel, start, wait, return the answer.',
      ...fill(S`int read_adc(uint8_t channel) {
  ⟪ADMUX = _BV(REFS0) | channel;
  ADCSRA |= _BV(ADSC);
  while (ADCSRA & _BV(ADSC)) {}
  return ADC;¦return 0;⟫
}

void setup() {
  Serial.begin(9600);
  ADCSRA = _BV(ADEN) | 7;        // on, prescaler 128
  Serial.println(read_adc(0));
}

void loop() {
}
`),
      inputs: { A0: 700 }, seconds: 0.2,
      check: printed(['700']),
    },
    q('In <b>free-running</b> mode (<code>ADATE</code> set) each conversion starts the next. With prescaler 128, about how many readings a second is that?',
      ['9600', '125000', '16000000'], 0, 'Yes: 125000 / 13. Enough for many knobs, too slow for audio sampled well.',
      { 1: 'That is the ADC clock; one reading takes 13 ticks of it.', 2: 'That is the processor clock.' }),
    {
      say: `<p>A real reading wobbles by a few steps, so a knob nobody touches keeps sending changes. <b>Hysteresis</b>: keep the
        last value you used, and accept a new one only when it differs by more than a small margin.</p>
        <p>Here every reading has a wobble of up to 3 either way. The knob starts at 300 and is turned to 800 after 200 ms.</p>`,
      task: 'Print only real moves. The sketch should print about 300 once, then about 800 once.',
      ...fill(S`int last = -100;

void setup() {
  Serial.begin(9600);
}

void loop() {
  int v = analogRead(A0);
  if (⟪abs(v - last) > 8¦v != last⟫) {
    last = v;
    Serial.println(v);
  }
  delay(10);
}
`),
      world: ['NOISE 3', 'A0 seq 0 300 200 800'], seconds: 0.5,
      check: check(r => {
        const v = ser(r).map(Number);
        return v.length === 2 && near(v[0], 300, 4) && near(v[1], 800, 4) ? true
          : `It printed ${v.length} values (${v.slice(0, 8).join(', ')}). Ask for a difference bigger than the wobble: two readings can be 6 apart.`;
      }),
    },
    {
      say: `<p>Six analog pins is not many. A <b>4051</b> chip connects one of eight inputs to one pin, chosen by three select wires
        holding a number from 0 to 7 in binary. Here they are on pins 2, 3 and 4, lowest bit on pin 2, and the output is on A0.
        <code>(c &gt;&gt; i) &amp; 1</code> is bit i of c.</p>`,
      task: 'Set the three select pins for each channel before reading it.',
      ...fill(S`void setup() {
  Serial.begin(9600);
  for (int p = 2; p <= 4; p++) pinMode(p, OUTPUT);
  for (int c = 0; c < 8; c++) {
    ⟪for (int i = 0; i < 3; i++) digitalWrite(2 + i, (c >> i) & 1);¦⟫
    delayMicroseconds(10);
    Serial.println(analogRead(A0));
  }
}

void loop() {
}
`),
      world: ['MUX A0 2 3 4 11 222 333 444 555 666 777 888'], seconds: 0.3,
      check: printed(['11', '222', '333', '444', '555', '666', '777', '888']),
    },
    q('Averaging 16 readings makes random noise about 4 times smaller. When is that the wrong tool?',
      ['when the signal must react within a millisecond: 16 readings take about 1.7 ms', 'when the noise is random', 'when the knob is turned slowly'], 0,
      'Yes. Averaging buys calm with time. It also does nothing against a steady error, such as a bad reference voltage.',
      { 1: 'Random noise is what it is good at.', 2: 'A slow knob hardly notices the delay.' }),
  ],
};

// ------------------------------------------------------------------ 5. MIDI
const midi = {
  id: 'midi', title: 'MIDI, byte by byte', minutes: 24, bench: 'uno',
  blurb: 'the serial port at 31250, the input circuit, a parser, and pitch without floats',
  steps: [
    {
      say: `<p>A MIDI cable carries bytes one bit after another, 31250 bits a second, 10 bits a byte, so 320 µs each. The chip's
        <b>UART</b> does the timing.</p>
        <p>The input circuit: the cable drives a small LED inside an <b>optocoupler</b> (such as a 6N138 or H11L1) through a 220 Ω
        resistor, with a diode such as a 1N4148 across the LED, facing backwards, in case the plug is wired wrong. The other side of
        the optocoupler, with a pull-up resistor, goes to RX, pin 0. Unplug it while you upload: USB uses the same pins.</p>`,
    },
    q('Why put light between the cable and your chip?', ['no wire joins the two grounds, so no hum loop, and a fault can\'t reach the chip', 'light is faster than copper', 'it turns bytes into notes'], 0,
      'Yes. The receiver leaves the cable\'s shield pin unconnected for the same reason.',
      { 1: 'Speed is not the point; an optocoupler is slower than a wire.', 2: 'It only passes the bits on.' }),
    {
      say: `<p>The UART by register: <code>UBRR0 = 31</code> gives 31250 from a 16 MHz clock. <code>RXC0</code> in
        <code>UCSR0A</code> says a byte has arrived, and reading <code>UDR0</code> takes it. <code>UDRE0</code> says there is room
        to send, and writing <code>UDR0</code> sends.</p>`,
      task: 'Make a MIDI thru: send on every byte that arrives.',
      ...fill(S`void setup() {
  UBRR0 = 31;
  UCSR0B = _BV(RXEN0) | _BV(TXEN0);
  UCSR0C = _BV(UCSZ01) | _BV(UCSZ00);   // 8 bits
}

void loop() {
  if (UCSR0A & _BV(RXC0)) {
    ⟪uint8_t b = UDR0;
    while (!(UCSR0A & _BV(UDRE0))) {}
    UDR0 = b;¦⟫
  }
}
`),
      world: ['RX 10 90 3C 64 3E 64', 'RX 100 80 3C 00'], seconds: 0.3,
      check: check(r => {
        const got = hw(r).tx.map(x => x.byte).join(' ');
        return got === '144 60 100 62 100 128 60 0' ? true : `Sent: ${got || 'nothing'}. Every byte that came in should go out, in order.`;
      }),
    },
    {
      say: `<p>A <b>status</b> byte has its top bit set (128 or more) and names the message; <b>data</b> bytes are below 128.
        Note on is 0x9c, note off 0x8c, where c is the channel. A note on with velocity 0 means off.</p>
        <p><b>Running status</b>: after one status byte, more pairs of data may follow without repeating it. Two more rules: bytes
        from 0xF8 up (clock and friends) can arrive anywhere and must not disturb anything; bytes from 0xF0 to 0xF7 cancel the
        running status.</p>`,
      task: 'Finish <code>midi_byte</code>. It should print <code>on 60</code> or <code>off 60</code> for each complete note message.',
      ...fill(S`uint8_t status = 0, data[2], have = 0;

void midi_byte(uint8_t b) {
  ⟪if (b >= 0xF8) return;
  if (b >= 0x80) {
    status = b < 0xF0 ? b : 0;
    have = 0;
    return;
  }
  if (!status) return;
  data[have++] = b;
  if (have < 2) return;
  have = 0;
  uint8_t kind = status & 0xF0;
  if (kind == 0x90 && data[1] > 0) Serial.print("on ");
  else if (kind == 0x90 || kind == 0x80) Serial.print("off ");
  else return;
  Serial.println(data[0]);¦⟫
}

const uint8_t in[] = {0x90, 60, 100, 0xF8, 64, 100,
  60, 0xF8, 0, 0xF0, 1, 2, 0xF7, 5, 5, 0x80, 64, 0};

void setup() {
  Serial.begin(9600);
  for (unsigned i = 0; i < sizeof in; i++) midi_byte(in[i]);
}

void loop() {
}
`),
      seconds: 0.3,
      check: printed(['on 60', 'on 64', 'off 60', 'off 64']),
      hints: ['First throw out 0xF8 and up. Then: a status byte is stored (or cleared) and resets the count. Data is collected until there are two.'],
    },
    {
      say: `<p>The pitch of note n is <code>440 × 2^((n − 69) / 12)</code>. That needs floating point, which an Uno does slowly.
        Instead keep the steps of the twelve highest notes (120 to 131) for our 20000 Hz oscillator. An octave down is half the
        step, and halving is a shift: <code>&gt;&gt; 1</code>.</p>`,
      task: 'Return the step for any note from 0 to 127.',
      ...fill(S`const uint16_t top[12] = {27433, 29064, 30793, 32624,
  34564, 36619, 38796, 41103, 43547, 46137, 48880, 51787};

uint16_t step_for(uint8_t n) {
  return ⟪top[n % 12] >> (10 - n / 12)¦top[n % 12]⟫;
}

void setup() {
  Serial.begin(9600);
  Serial.println(step_for(69));
  Serial.println(step_for(60));
  Serial.println(step_for(81));
}

void loop() {
}
`),
      seconds: 0.3,
      check: printed(['1441', '857', '2883']),
    },
    q('A Teensy 4 plugged into a computer should appear as a MIDI instrument. What do you do?',
      ['choose Tools, USB Type, MIDI, then call usbMIDI.sendNoteOn and usbMIDI.read', 'wire a DIN socket to its USB pins', 'open Serial at 31250 baud'], 0,
      'Yes. USB MIDI needs no baud rate and no optocoupler. An Uno\'s USB chip appears as a serial port unless its firmware is replaced.',
      { 1: 'USB and DIN MIDI are different electrical worlds.', 2: 'That sends MIDI-speed bytes as serial data, which a computer does not take for a MIDI device.' }),
  ],
};

// ------------------------------------------------------------------ 6. ESP32 tasks
const RTOS_TOP = S`#include <ESP_I2S.h>
#include <freertos/FreeRTOS.h>
#include <freertos/task.h>
#include <freertos/queue.h>

I2SClass i2s;
QueueHandle_t pitches;
`;
const RTOS_AUDIO = S`
void audio_task(void *arg) {
  static int16_t block[256];
  float phase = 0, hz = 220;
  for (;;) {
    ⟪xQueueReceive(pitches, &hz, 0);¦⟫
    for (int i = 0; i < 128; i++) {
      block[2 * i] = block[2 * i + 1] = 8000 * sin(phase);
      phase += TWO_PI * hz / 44100;
      if (phase > TWO_PI) phase -= TWO_PI;
    }
    i2s.write((uint8_t *)block, sizeof block);
  }
}

void setup() {
  i2s.setPins(26, 25, 22);
  i2s.begin(I2S_MODE_STD, 44100, I2S_DATA_BIT_WIDTH_16BIT,
            I2S_SLOT_MODE_STEREO);
  pitches = xQueueCreate(4, sizeof(float));
  xTaskCreatePinnedToCore(audio_task, "audio", 4096, NULL,
                          5, NULL, 1);
  float f = 660;
  xQueueSend(pitches, &f, 0);
}

void loop() {
  delay(100);
}
`;
const BUSY = S`
void screen_task(void *arg) {
  for (;;) {
    delayMicroseconds(60000);   // 60 ms of busy work: drawing
    vTaskDelay(5);
  }
}
`;
const rtos = {
  id: 'rtos', title: 'ESP32: tasks, queues and packets', minutes: 26, bench: 'esp32',
  blurb: 'FreeRTOS priorities, two cores, DMA buffers and OSC over UDP',
  steps: [
    {
      say: `<p>An Arduino sketch on an ESP32 already runs on <b>FreeRTOS</b>, a small system that shares two processors (cores) between
        <b>tasks</b>: functions that loop for ever, each with a priority. <code>loop()</code> is a task of priority 1 on core 1.</p>
        <p>The sound goes out over <b>I2S</b> through <b>DMA</b> buffers: memory that the hardware empties by itself.
        <code>i2s.write</code> waits while they are full, and in that wait other tasks get their turn.</p>
        <p>Tasks hand values over through a <b>queue</b>. <code>xQueueReceive(queue, &amp;where, 0)</code> takes a value if there is
        one and does not wait, which is what an audio task needs.</p>`,
      task: 'The pitch sent by <code>setup</code> is 660 Hz. Make the audio task take it from the queue.',
      ...fill(RTOS_TOP + RTOS_AUDIO), seconds: 0.6,
      check: check(r => { const h = hzOf(r, 0.2, 1).hz; return near(h, 660, 10) ? true : `I measure ${Math.round(h || 0)} Hz; the queue holds 660.`; }),
    },
    {
      say: `<p>A bug hunt. A screen task was added. It works for 60 ms at a time, at priority 10 on core 1, and the sound now breaks
        up. On each core the ready task with the highest priority runs, so audio waits until the screen is done, longer than the
        buffers last. That gap is an <b>underrun</b>.</p>`,
      task: 'Fix it without removing the screen work. Change where, or how urgently, the screen task runs.',
      ...fill((RTOS_TOP + BUSY + RTOS_AUDIO).replace(/⟪(.*?)¦⟫/, '$1').replace('  float f = 660;', S`  xTaskCreatePinnedToCore(screen_task, "screen", 4096, NULL,
                          ⟪1¦10⟫, NULL, 1);
  float f = 660;`)), seconds: 1,
      check: check(r => {
        const d = hw(r).dma, t = (hw(r).tasks || []).find(x => x.name === 'screen');
        if (!t || t.ranMs < 100) return 'Keep the screen task and its work.';
        return d && !d.underruns && near(hzOf(r, 0.2, 1).hz, 660, 10) ? true : `The buffers ran dry ${d ? d.underruns : '?'} times. Give the screen a lower priority than audio, or core 0.`;
      }),
    },
    q('The driver holds 6 buffers of 240 frames at 44100 Hz. What do more or bigger buffers cost?',
      ['delay between a knob and the sound: these hold about 33 ms', 'sound quality', 'nothing'], 0,
      'Yes: 1440 / 44100. Bigger survives longer pauses and answers later. Choose the smallest that never runs dry.',
      { 1: 'The samples are the same either way.', 2: 'Each queued frame is heard later.' }),
    {
      say: `<p><b>OSC</b> (Open Sound Control) sends named numbers, usually inside one <b>UDP</b> packet over Wi-Fi. A message is the
        address text, then the type text such as <code>,f</code> (one float), each ended and padded with zeros to a multiple of 4
        bytes, then the value, biggest byte first. The ESP32 stores the smallest byte first, so turn the four round.</p>
        <p>For <code>/freq</code> the address takes 8 bytes and <code>,f</code> takes 4, so the value starts at byte 12.</p>`,
      task: 'Join bytes 12 to 15 into one 32-bit number. The packet on its way says 660.0.',
      ...fill(S`#include <WiFi.h>
#include <WiFiUdp.h>

WiFiUDP udp;

void setup() {
  Serial.begin(115200);
  WiFi.softAP("drone");
  udp.begin(8000);
}

void loop() {
  if (udp.parsePacket() >= 16) {
    uint8_t p[64];
    udp.read(p, sizeof p);
    uint32_t bits = ⟪((uint32_t)p[12] << 24) | ((uint32_t)p[13] << 16)
                  | ((uint32_t)p[14] << 8) | p[15]¦0⟫;
    float value;
    memcpy(&value, &bits, 4);
    Serial.println((int)value);
  }
  delay(5);
}
`),
      world: ['UDP 100 2f 66 72 65 71 00 00 00 2c 66 00 00 44 25 00 00'], seconds: 0.4,
      check: printed(['660']),
    },
    q('You want a phone to control the ESP32. Can a web page served by the board send OSC over UDP?',
      ['no: a browser page can\'t send raw UDP. Send HTTP or a WebSocket, or use an OSC app', 'yes, with fetch', 'yes, if the phone is on the same Wi-Fi'], 0,
      'Yes. The page from the first ESP32 lesson uses HTTP. Apps such as TouchOSC send real OSC.',
      { 1: 'fetch speaks HTTP, over TCP.', 2: 'The same network does not give a page a UDP socket.' }),
  ],
};

// ------------------------------------------------------------------ 7. Teensy and Daisy
const DAISY_TOP = S`#include "daisy_seed.h"

using namespace daisy;

DaisySeed hw;
`;
const deep = {
  id: 'studio', title: 'Teensy and Daisy: latency, memory, voltage', minutes: 24, bench: 'daisy', lang: 'daisy',
  blurb: 'block size, CPU load, a delay line in SDRAM, control voltage and the bootloader',
  steps: [
    {
      say: `<p>Audio moves in <b>blocks</b>. A block of n samples at rate r lasts n / r seconds, and the sound is late by at least
        one block going in and one coming out. libDaisy starts at 48 samples (1 ms at 48 kHz). The Teensy Audio Library uses 128
        samples at about 44.1 kHz, 2.9 ms.</p>
        <p>Smaller blocks answer faster and leave less room: the callback runs more often, with its fixed costs each time.</p>`,
      task: 'Set a block of 4 samples.',
      ...fill(DAISY_TOP + S`
void AudioCallback(AudioHandle::InputBuffer in,
                   AudioHandle::OutputBuffer out, size_t size)
{
  for (size_t i = 0; i < size; i++) out[0][i] = out[1][i] = 0;
}

int main(void)
{
  hw.Init();
  hw.SetAudioBlockSize(⟪4¦48⟫);
  hw.StartAudio(AudioCallback);
  while (1) {}
}
`), seconds: 0.2,
      check: r => compiled(r) || (r.daisy && r.daisy.block === 4 ? true : `The block is ${r.daisy ? r.daisy.block : '?'} samples.`),
    },
    q('A block is 1 ms long and your callback takes 0.6 ms. libDaisy\'s <code>CpuLoadMeter</code> (OnBlockStart, OnBlockEnd) reports about 0.6. What if it reaches 1.1?',
      ['the block isn\'t ready in time and you hear clicks or garbage', 'the sample rate lowers itself', 'the second core takes over'], 0,
      'Yes. Measure the worst case (GetMaxCpuLoad), with every effect on. On a Teensy, AudioProcessorUsageMax() answers the same question. The pretend board times your Mac, so its figure is not a Seed\'s.',
      { 1: 'The codec keeps its clock whatever you do.', 2: 'The STM32H750 has one core.' }),
    {
      say: `<p>A <b>delay line</b> is a ring of memory: read the oldest sample, write the newest over it, step on. The Seed has 64 MB of
        <b>SDRAM</b> beside the processor for this. <code>DSY_SDRAM_BSS</code> puts an array there. That memory is not cleared at
        start, so clear it before the audio begins.</p>
        <p>The input here is silent, so the code makes a 10 ms beep to echo.</p>`,
      task: 'Write the ring: read the old sample, store the beep plus half of the old one, move on.',
      ...fill(DAISY_TOP + S`
static float DSY_SDRAM_BSS line[12000];   // 0.25 s
size_t pos = 0, t = 0;

void AudioCallback(AudioHandle::InputBuffer in,
                   AudioHandle::OutputBuffer out, size_t size)
{
  for (size_t i = 0; i < size; i++, t++) {
    float dry = t < 480 ? 0.6f * sinf(t * 0.13f) : 0.0f;
    float old = line[pos];
    ⟪line[pos] = dry + 0.5f * old;
    pos = (pos + 1) % 12000;¦⟫
    out[0][i] = out[1][i] = dry + old;
  }
}

int main(void)
{
  hw.Init();
  for (size_t i = 0; i < 12000; i++) line[i] = 0;
  hw.StartAudio(AudioCallback);
  while (1) {}
}
`), seconds: 1,
      check: r => {
        const e = compiled(r); if (e) return e;
        if (!r.samples) return 'No sound came back.';
        const at = s => R.measure(r.samples, r.sr, Math.floor(s * r.sr), Math.floor((s + 0.01) * r.sr)).rms;
        return at(0.25) > 0.2 && at(0.5) > 0.08 && at(0.5) < at(0.25) * 0.75 ? true : 'I want the beep again at 0.25 s, and quieter at 0.5 s.';
      },
    },
    {
      say: `<p><b>Control voltage</b> in a modular is often 1 volt per octave. The Seed's two DAC pins give only 0 to 3.3 V, as a number
        from 0 to 4095, so an op-amp stage after the pin scales it up. Say the stage has a gain of 2 and note 36 is 0 V.
        Then <code>volts out = (note − 36) / 12</code>, the pin must give half of that, and
        <code>number = pin volts / 3.3 × 4095</code>.</p>
        <p>CV inputs need the reverse: a stage that shifts and shrinks, for example −5 to +5 V, into 0 to 3.3 V. Never connect a
        modular's voltage straight to a pin.</p>`,
      task: 'Return the DAC number for a note. Note 60 should put 2 V on the jack, which is 1 V on the pin.',
      ...fill(DAISY_TOP + S`
uint16_t cv_for(int note)
{
  ⟪float pin = (note - 36) / 12.0f / 2.0f;
  return (uint16_t)(pin / 3.3f * 4095.0f + 0.5f);¦return 0;⟫
}

void AudioCallback(AudioHandle::InputBuffer in,
                   AudioHandle::OutputBuffer out, size_t size)
{
}

int main(void)
{
  hw.Init();
  DacHandle::Config cfg;
  hw.dac.Init(cfg);
  hw.dac.WriteValue(DacHandle::Channel::ONE, cv_for(60));
  hw.dac.WriteValue(DacHandle::Channel::ONE, cv_for(72));
  hw.StartAudio(AudioCallback);
  while (1) {}
}
`), seconds: 0.1,
      check: r => {
        const e = compiled(r); if (e) return e;
        const d = hw(r).dac.map(x => x.volts);
        return near(d[0], 1, 0.01) && near(d[1], 1.5, 0.01) ? true : `The pin gave ${d.map(v => v.toFixed(2)).join(' and ') || 'nothing'} V; wanted 1.00 and 1.50.`;
      },
    },
    q('How does a new program get into a Daisy Seed over USB?',
      ['hold BOOT, press and release RESET, then flash in DFU mode', 'copy the file onto it like a USB stick', 'it only takes programs from a hardware probe'], 0,
      'Yes: the chip\'s own bootloader speaks <b>DFU</b> (device firmware upgrade). <code>make program-dfu</code> sends the program. A probe such as an ST-Link works too and lets you debug.',
      { 1: 'It does not appear as a disk.', 2: 'USB works; the probe is an extra.' }),
  ],
};

// ------------------------------------------------------------------ 8. capstone
const bare = {
  id: 'bare', title: 'an instrument, no training wheels', minutes: 35, bench: 'uno',
  blurb: 'MIDI in, an interrupt oscillator out, and choosing the board for an idea',
  steps: [
    {
      say: `<p>Put it together: a one-voice synth module. MIDI arrives at pin 0, the sound leaves pin 11, and every part is a register.
        The oscillator and its setup are written. <code>loop</code> must read the bytes, keep the running status, and turn notes into
        <code>step</code>.</p>
        <ul><li>note on: <code>step = step_for(note)</code></li>
        <li>note off (or velocity 0) for the sounding note: <code>step = 0</code> and <code>phase = 0</code></li></ul>`,
      task: 'Write the parser in <code>loop</code>. The keyboard plays A, lets go, then plays the A above.',
      ...fill(S`uint8_t table[256];
volatile uint16_t phase = 0, step = 0;
const uint16_t top[12] = {27433, 29064, 30793, 32624,
  34564, 36619, 38796, 41103, 43547, 46137, 48880, 51787};

uint16_t step_for(uint8_t n) {
  return top[n % 12] >> (10 - n / 12);
}

ISR(TIMER1_COMPA_vect) {
  phase += step;
  OCR2A = step ? table[phase >> 8] : 128;
}

` + OSC_SETUP.replace('  sei();', '  UBRR0 = 31;\n  UCSR0B = _BV(RXEN0);\n  sei();') + S`
uint8_t status = 0, note = 0, sounding = 255, have = 0;

void loop() {
  if (!(UCSR0A & _BV(RXC0))) return;
  uint8_t b = UDR0;
  ⟪if (b >= 0xF8) return;
  if (b >= 0x80) { status = b < 0xF0 ? b : 0; have = 0; return; }
  if ((status & 0xE0) != 0x80) return;
  if (!have) { note = b; have = 1; return; }
  have = 0;
  bool on = (status & 0xF0) == 0x90 && b > 0;
  if (!on && note != sounding) return;
  uint16_t s = on ? step_for(note) : 0;
  sounding = on ? note : 255;
  cli();
  step = s;
  if (!on) phase = 0;
  sei();¦⟫
}
`),
      world: ['RX 100 90 45 64', 'RX 500 45 00', 'RX 700 90 51 64'], seconds: 1,
      check: check(r => {
        const a = hzOf(r, 0.15, 0.45), gap = hzOf(r, 0.55, 0.68), b = hzOf(r, 0.75, 0.98);
        if (!near(a.hz, 440, 8)) return `From 0.1 to 0.5 s I want 440 Hz; I measure ${Math.round(a.hz || 0)}.`;
        if (gap.rms > a.rms * 0.1) return 'After the note is released there should be silence. A velocity of 0 means off, and it arrives without a new status byte.';
        return near(b.hz, 880, 12) ? true : `After 0.7 s I want 880 Hz; I measure ${Math.round(b.hz || 0)}.`;
      }),
      hints: ['It is your parser from the MIDI lesson: instead of printing, set <code>step</code> between <code>cli()</code> and <code>sei()</code>.'],
    },
    q('Idea one: a battery drone box in a tin, four knobs, lo-fi is welcome, built in an edition of twenty.',
      ['a bare ATmega328P or Nano: cheap, frugal, and this module\'s oscillator already runs on it', 'a Daisy Seed for each', 'an ESP32 with Wi-Fi on'], 0,
      'A good reason: the cost times twenty, and enough power for the sound wanted. A Daisy is also right if the sound must be clean and twenty boards are affordable.',
      { 1: 'It works, at many times the cost, for quality the idea does not ask for.', 2: 'The radio drains batteries and nothing here needs it.' }),
    q('Idea two: five speakers around a room, each with its own box, all told what to play from one laptop.',
      ['ESP32 boards with I2S DACs, controlled by OSC', 'Unos with USB cables', 'one Teensy with very long wires'], 0,
      'Yes: Wi-Fi built in and two cores. UDP packets can be lost and arrive at uneven times, so don\'t rely on it for sample-tight sync between boxes.',
      { 1: 'Five long USB runs, and poor sound.', 2: 'Long audio and control wires pick up noise.' }),
    q('Idea three: a Eurorack module with a long reverb, two CV inputs and low latency.',
      ['a Daisy (Seed or Patch SM) with its SDRAM and codec, plus input protection and scaling', 'an Uno with a 4051', 'an ESP32 running a web server'], 0,
      'Yes. A Teensy 4 with an audio board is a fair second choice where the delay memory is small enough or PSRAM is fitted.',
      { 1: '2 KB of RAM holds a tiny fraction of a second.', 2: 'The web server solves nothing a module needs.' }),
  ],
};

export const DEEP = [ports, timers, wavetable, adc, midi, rtos, deep, bare];

// ------------------------------------------------------------------ puzzles
export const DEEP_PUZZLES = [
  { id: 'boards-timer2', title: 'a kilohertz from Timer2', bench: 'uno', lang: 'arduino', seconds: 0.5,
    say: `<p>Timer2 has 8 bits and drives OC2A on pin 11. Its CTC bit is <code>WGM21</code> (in TCCR2A), its flip bit
      <code>COM2A0</code>, and <code>CS22</code> alone means prescaler 64.</p>`,
    task: 'Make pin 11 carry 1000 Hz with no code in <code>loop</code>.',
    ...fill(S`void setup() {
  DDRB |= _BV(3);
  ⟪TCCR2A = _BV(COM2A0) | _BV(WGM21);
  TCCR2B = _BV(CS22);
  OCR2A = 124;¦⟫
}

void loop() {
}
`),
    check: check(r => {
      const t = hw(r).timers[2], h = hzOf(r).hz;
      return t && near(h, 1000, 8) ? true : `I measure ${Math.round(h || 0)} Hz. The pin runs at 16000000 / (2 × N × (1 + OCR2A)).`;
    }) },
  { id: 'boards-bend', title: 'the pitch wheel', bench: 'uno', lang: 'arduino', seconds: 0.3,
    say: `<p>Pitch bend is status 0xE0 plus the channel, then two data bytes of 7 bits, low first. Together they make 0 to 16383,
      with 8192 at rest. Running status applies.</p>`,
    task: 'Print each bend as a number from -8192 to 8191.',
    ...fill(S`const uint8_t in[] = {0xE0, 0, 64, 127, 127, 0xF8, 0, 0};
int low = -1;

void midi_byte(uint8_t b) {
  ⟪if (b >= 0xF8) return;
  if (b >= 0x80) { low = -1; return; }
  if (low < 0) { low = b; return; }
  Serial.println((b << 7 | low) - 8192);
  low = -1;¦⟫
}

void setup() {
  Serial.begin(9600);
  for (unsigned i = 0; i < sizeof in; i++) midi_byte(in[i]);
}

void loop() {
}
`),
    check: printed(['0', '8191', '-8192']) },
];
