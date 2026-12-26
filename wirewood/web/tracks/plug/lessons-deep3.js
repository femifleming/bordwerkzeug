// plug, going deep (part three): latency and oversampling, and the capstone with its torture test.
import { S, step, harness } from './deep.js';

const solved = text => text.replace(/⟪([\s\S]*?)¦[\s\S]*?⟫/g, '$1');
const HEAD = S`
#include <clap/clap.h>
#include <math.h>
#include <string.h>
`;
const LATENCY = S`
static const clap_plugin_latency_t LATE = { late };
static const void *get_extension(const clap_plugin_t *p,
                                 const char *id)
{
    (void) p;
    return strcmp(id, CLAP_EXT_LATENCY) == 0 ? &LATE : NULL;
}
#include "shell.h"
`;
const REPORT = S`static uint32_t report(const clap_plugin_t *p) {
    const clap_plugin_latency_t *l = p->get_extension(p, CLAP_EXT_LATENCY);
    return l ? l->get(p) : 0;
}
static float in[96000], out[96000];
static void sine(double hz, double size, long n, double rate) { for (long i = 0; i < n; i++) in[i] = (float) (size * sin(6.283185307179586 * hz * i / rate)); }`;

const GATE = HEAD + S`#define MOST 1024               /* 5 ms at 192 kHz fits */
typedef struct {
    float line[2][MOST];        /* the last bit of sound */
    uint32_t at, wait, open;
    float gain, glide;
} Plug;
static void setup(Plug *me) { memset(me, 0, sizeof *me); }

static bool activate(const clap_plugin_t *p, double rate,
                     uint32_t min, uint32_t max)
{
    Plug *me = p->plugin_data;
    (void) min; (void) max;
    setup(me);
    me->wait = (uint32_t) lround(0.005 * rate);  /* 5 ms */
    if (me->wait > MOST) return false;
    me->glide = (float) (1 - exp(-1 / (0.0005 * rate)));
    return true;
}
static clap_process_status
process(const clap_plugin_t *p, const clap_process_t *pr)
{
    Plug *me = p->plugin_data;
    float **in = pr->audio_inputs[0].data32;
    float **out = pr->audio_outputs[0].data32;
    for (uint32_t i = 0; i < pr->frames_count; i++) {
        float loud = fmaxf(fabsf(in[0][i]), fabsf(in[1][i]));
        if (loud > 0.1f) me->open = 2 * me->wait;
        else if (me->open > 0) me->open--;
        float to = me->open > 0 ? 1 : 0;
        me->gain += me->glide * (to - me->gain);
        for (int c = 0; c < 2; c++) {
            float x = in[c][i];
            ⟪float old = me->line[c][me->at];
            me->line[c][me->at] = x;
            out[c][i] = me->gain * old;¦out[c][i] = me->gain * x;⟫
        }
        ⟪me->at = (me->at + 1) % me->wait;¦/* and one place further in the line */⟫
    }
    return CLAP_PROCESS_CONTINUE;
}
/* how many samples late the sound comes out */
static uint32_t late(const clap_plugin_t *p)
{
    ⟪const Plug *me = p->plugin_data;
    return me->wait;¦(void) p;
    return 0;⟫
}
` + LATENCY;
const GATE_TEST = harness(S`    double rates[3] = { 44100, 48000, 96000 };
    for (int k = 0; k < 3; k++) {
        const clap_plugin_t *p = h_make(); h_on(p, rates[k], 512);
        long L = report(p);
        sine(1000, 0.5, 20000, rates[k]); for (int i = 0; i < 3000; i++) in[i] = 0;
        for (int i = 3000; i < 20000; i++) in[i] = (float) (0.5 * cos(6.283185307179586 * 1000 * (i - 3000) / rates[k]));
        h_run(p, in, out, 20000, 512, NULL, 0);
        long first = 0; while (first < 20000 && fabsf(out[first]) < 0.4f) first++;
        if (k == 0) { h_plot("the_attack/in", in, 2900, 3500, 1); h_plot("the_attack/out", out, 2900, 3500, 1); }
        T(first == 3000 + lround(0.005 * rates[k]), "at %g Hz the hit at sample 3000 comes out whole at %ld (5 ms later is %ld)", rates[k], first, 3000 + lround(0.005 * rates[k]));
        T(L == first - 3000, "you report %ld samples, it is %ld", L, first - 3000);
        double d = 0; for (long i = 3000; i < 19000; i++) d = fmax(d, fabs(out[i + first - 3000 < 20000 ? i + first - 3000 : 19999] - in[i]));
        T(d < 0.01, "moved back by that much, it is the input again (biggest difference %.4f)", d);
        T(h_peak(out, 0, 3000) == 0, "the gate is shut before the hit");
        h_drop(p);
    }
    H_CLEAN("the sound");`, REPORT);

const FOLD = S`
#include <math.h>

/* Where does a tone of f Hz end up, once it is written
 * down in "rate" samples per second? Between 0 and rate/2. */
double fold(double f, double rate)
{
    ⟪f = fmod(f, rate);
    return f > rate / 2 ? rate - f : f;¦(void) rate;
    return f;⟫
}
`;
const FOLD_TEST = harness(S`    double f[7] = { 5000, 24000, 25000, 35000, 45000, 55000, 100000 }, want[7] = { 5000, 24000, 23000, 13000, 3000, 7000, 4000 };
    for (int i = 0; i < 7; i++) T(fabs(fold(f[i], 48000) - want[i]) < 1e-6, "at 48000: %g Hz lands on %g (wanted %g)", f[i], fold(f[i], 48000), want[i]);
    T(fabs(fold(30000, 44100) - 14100) < 1e-6, "at 44100: 30000 Hz lands on %g (wanted 14100)", fold(30000, 44100));
    static float x[48000]; for (int i = 0; i < 48000; i++) x[i] = tanhf(4 * sinf(6.2831853f * (float) ((5000LL * i) % 48000) / 48000));
    for (int h = 5; h <= 9; h += 2) {
        double hz = fold(5000 * h, 48000), a = h_tone(x, 48000, hz, 48000);
        T(a > 0.005, "measured in a distorted 5000 Hz: there is a tone of %.3f at %g Hz", a, hz);
    }`);

const OVER_TOP = HEAD + S`#define TIMES 4                 /* times as many samples */
#define TAPS 97                 /* odd, so it has a middle */

typedef struct { float past[128]; uint32_t at; } Fir;
typedef struct { Fir up, down; } Side;
typedef struct { float tap[TAPS]; Side side[2];⟪MORE⟫ } Plug;

/* a low-pass: a sinc, faded out at both ends (Blackman) */
static void setup(Plug *me)
{
    double sum = 0, cut = 0.44 / TIMES, pi = 3.14159265358979;
    memset(me, 0, sizeof *me);
    for (int i = 0; i < TAPS; i++) {
        double x = i - (TAPS - 1) / 2;
        double a = 2 * pi * i / (TAPS - 1);
        double h = x == 0 ? 2 * cut : sin(2 * pi * cut * x) / (pi * x);
        h *= 0.42 - 0.5 * cos(a) + 0.08 * cos(2 * a);
        me->tap[i] = (float) h;
        sum += h;
    }
    for (int i = 0; i < TAPS; i++) me->tap[i] /= (float) sum;
}
/* one sample in, one sample out, (TAPS - 1) / 2 late */
static float fir(Fir *f, const float *tap, float x)
{
    float sum = 0;
    f->past[f->at & 127] = x;
    for (uint32_t i = 0; i < TAPS; i++)
        sum += tap[i] * f->past[(f->at - i) & 127];
    f->at++;
    return sum;
}
static float bend(float x) { return tanhf(4 * x) / 4; }
`.replace('        double h = x == 0 ? 2 * cut : sin(2 * pi * cut * x) / (pi * x);', '        double h = x == 0 ? 2 * cut\n                          : sin(2 * pi * cut * x) / (pi * x);');
const SHAPE = S`
static float shape(Side *s, const float *tap, float x)
{
    ⟪float y = 0;
    for (int k = 0; k < TIMES; k++) {
        float u = fir(&s->up, tap, k == 0 ? TIMES * x : 0);
        float d = fir(&s->down, tap, bend(u));
        if (k == 0) y = d;       /* keep one in four */
    }
    return y;¦(void) s; (void) tap;
    return bend(x);⟫
}
`;
const LATE_OF = S`
static uint32_t late(const clap_plugin_t *p)
{
    (void) p;
    return ⟪(TAPS - 1) / TIMES¦0⟫;
}
`;
const OVER_ACT = extra => S`
static bool activate(const clap_plugin_t *p, double rate,
                     uint32_t min, uint32_t max)
{
    (void) rate; (void) min; (void) max;
    setup(p->plugin_data);
    return true;
}
static clap_process_status
process(const clap_plugin_t *p, const clap_process_t *pr)
{
    Plug *me = p->plugin_data;
    float **in = pr->audio_inputs[0].data32;
    float **out = pr->audio_outputs[0].data32;
    for (uint32_t i = 0; i < pr->frames_count; i++) {
        for (int c = 0; c < 2; c++) {
            float x = in[c][i];
${extra}
        }
    }
    return CLAP_PROCESS_CONTINUE;
}
`;
const OVER = OVER_TOP.replace('⟪MORE⟫', '') + SHAPE + OVER_ACT('            out[c][i] = shape(&me->side[c], me->tap, x);') + LATE_OF + LATENCY;
const OVER_TEST = harness(S`    const clap_plugin_t *p = h_make(); h_on(p, 48000, 512);
    sine(7000, 1, 60000, 48000); h_run(p, in, out, 60000, 512, NULL, 0);
    static float raw[48000]; for (int i = 0; i < 48000; i++) raw[i] = tanhf(4 * in[i]) / 4;
    const float *x = out + 6000;
    double base = h_tone(x, 48000, 7000, 48000), worst = 0, was = 0;
    double hz[3] = { 13000, 1000, 15000 };              /* 35, 49 and 63 kHz, folded */
    for (int i = 0; i < 3; i++) { worst = fmax(worst, h_tone(x, 48000, hz[i], 48000)); was = fmax(was, h_tone(raw, 48000, hz[i], 48000)); }
    printf("@plot the_tones_in_dB/plain"); for (int i = 0; i < 24; i++) printf(" %.1f", 20 * log10(h_tone(raw, 48000, 1000 * i, 48000) + 1e-5)); printf("\n");
    printf("@plot the_tones_in_dB/yours"); for (int i = 0; i < 24; i++) printf(" %.1f", 20 * log10(h_tone(x, 48000, 1000 * i, 48000) + 1e-5)); printf("\n");
    T(base > 0.28 && base < 0.34, "7000 Hz, distorted, comes out at %.3f (between 0.28 and 0.34)", base);
    T(worst < base * 0.001, "the loudest folded tone lies %.0f dB below it (wanted 60 or more; without oversampling: %.0f)", 20 * log10(base / (worst + 1e-12)), 20 * log10(base / was));
    h_off(p); h_on(p, 48000, 512);
    sine(1000, 0.01, 20000, 48000); h_run(p, in, out, 20000, 512, NULL, 0);
    double g = h_tone(out + 4800, 9600, 1000, 48000) / 0.01;
    T(fabs(g - 1) < 0.01, "a quiet 1000 Hz passes at %.3f times its size (wanted 1.000)", g);
    h_off(p); h_on(p, 48000, 512);
    memset(in, 0, sizeof in); in[1000] = 0.01f; h_run(p, in, out, 3000, 512, NULL, 0);
    long top = 0; for (long i = 0; i < 3000; i++) if (fabsf(out[i]) > fabsf(out[top])) top = i;
    T((long) report(p) == top - 1000, "a single tick comes out %ld samples later, and you report %u", top - 1000, report(p));
    H_CLEAN("the sound");`, REPORT);

const MIX = OVER_TOP.replace('⟪MORE⟫', '\n               float dry[2][LATE_BY]; uint32_t at;').replace('/* odd, so it has a middle */', '/* odd, so it has a middle */\n#define LATE_BY ((TAPS - 1) / TIMES)')
  + solved(SHAPE) + OVER_ACT(S`            float wet = shape(&me->side[c], me->tap, x);
            ⟪float dry = me->dry[c][me->at];
            me->dry[c][me->at] = x;¦float dry = x;⟫
            out[c][i] = 0.5f * dry + 0.5f * wet;`).replace('        }\n    }\n    return', '        }\n        ⟪me->at = (me->at + 1) % LATE_BY;¦/* here a sample is done */⟫\n    }\n    return') + S`
static uint32_t late(const clap_plugin_t *p)
{ (void) p; return LATE_BY; }
` + LATENCY;
const MIX_TEST = harness(S`    const clap_plugin_t *p = h_make();
    double hz[6] = { 250, 500, 1000, 2000, 3000, 9000 };
    printf("@plot half_dry,_half_wet/loudness");
    printf(" 1"); for (int k = 1; k <= 60; k++) { h_on(p, 48000, 512); sine(100 * k, 0.01, 4000, 48000); h_run(p, in, out, 4000, 512, NULL, 0); printf(" %.3f", h_tone(out + 1000, 2400, 100 * k, 48000) / 0.01); h_off(p); }
    printf("\n");
    for (int k = 0; k < 6; k++) {
        h_on(p, 48000, 512); sine(hz[k], 0.01, 12000, 48000); h_run(p, in, out, 12000, 512, NULL, 0);
        double g = h_tone(out + 2000, 9600, hz[k], 48000) / 0.01; h_off(p);
        T(fabs(g - 1) < 0.02, "%g Hz, quiet, passes at %.2f times its size (wanted 1.00)", hz[k], g);
    }
    h_on(p, 48000, 512); memset(in, 0, sizeof in); in[1000] = 0.01f; h_run(p, in, out, 3000, 512, NULL, 0);
    T(h_peak(out, 0, 1000 + report(p) - 20) < 0.0045f, "nothing comes out ahead of time: before the reported sample the most is %.4f", h_peak(out, 0, 1000 + report(p) - 20));
    H_CLEAN("the sound");`, REPORT);

const latency = {
  id: 'latency', title: 'latency and oversampling', minutes: 28, bench: 'deep', lang: 'c',
  blurb: 'say how late you are, and keep distortion free of tones that fold back',
  steps: [
    step({
      say: `<p>This is a gate: it stays shut until something is louder than 0.1. By the time it hears the hit, the front of that hit is
        already over. The way out is to let the sound wait a little, 5 ms, and decide on what is <i>coming in</i> while playing
        what came in 5 ms ago. That's called <b>look-ahead</b>.</p>
        <p>The price is that your track comes out late. Tell the host by how much, through <code>CLAP_EXT_LATENCY</code>, and it
        starts your track that much earlier. That only works if the number is exact to the sample.</p>`,
      task: 'Let the sound wait <code>me->wait</code> samples in <code>me->line</code>, and report that number in <code>late</code>.',
      src: GATE, harness: GATE_TEST,
      hints: ['A line of <code>wait</code> places, used in a circle: take out the old one at <code>me->at</code>, put the new one in the same place.', 'Move <code>at</code> on once per sample, after both channels: <code>me->at = (me->at + 1) % me->wait;</code>'],
    }),
    step({
      say: `<p>Now a different problem, that ends up costing latency too. Distortion makes new tones at 3, 5, 7 times the frequency
        and on. With 48000 samples a second, nothing above 24000 Hz can be written down. A tone that should go there doesn't vanish; it
        <b>folds</b> back like a ruler against a wall: 25000 becomes 23000, 35000 becomes 13000. This is <b>aliasing</b>, and it sounds
        out of tune, because those tones have nothing to do with your note.</p>
        <p>A tone at the sample rate itself lands on 0, and from there it all starts again. <code>fmod(f, rate)</code> is what is left of f after
        taking off whole times the rate.</p>`,
      task: 'Write <code>fold</code>: where does a tone land?',
      src: FOLD, harness: FOLD_TEST,
      hints: ['First <code>f = fmod(f, rate);</code>', 'If it is above half the rate, it lands at <code>rate - f</code>.'],
    }),
    step({
      say: `<p>The remedy is <b>oversampling</b>: do the distortion at four times the rate, where there is room up to 96000 Hz,
        filter away what doesn't fit, and only then go back.</p>
        <ul><li>up: your sample times 4, then three zeros, all through a low-pass that draws the line between them. Times 4 makes up for the zeros.</li>
        <li><code>bend</code> each of the four</li><li>down: all four through a low-pass, and keep one of the four</li></ul>
        <p>The filter is an FIR: a weighted sum of the last 97 samples. It is the same before and after the middle, so it delays
        everything by exactly 48. Two of those is 96, at four times the rate: 24 samples late.</p>`,
      task: 'Write <code>shape</code>, and report the latency.',
      src: OVER, harness: OVER_TEST, across: 'kHz',
      hints: ['A loop of <code>TIMES</code>: <code>float u = fir(&amp;s->up, tap, k == 0 ? TIMES * x : 0);</code>', 'All four go through the second filter, <code>fir(&amp;s->down, tap, bend(u))</code>, or its memory misses samples.', 'Keep the one with <code>k == 0</code>. The latency is <code>(TAPS - 1) / TIMES</code>.'],
    }),
    step({
      say: `<p>A bug hunt. Someone added a mix: half the clean sound, half the distorted. Since then it sounds hollow, even on quiet
        sound, that <code>bend</code> hardly touches. Run it and look at the picture: some tones are gone.</p>
        <p>Two copies of a sound, 24 samples apart. At 1000 Hz those 24 samples are half a wave, so one copy goes up while the other goes
        down. The host knows nothing of this. It only sees one plug-in, with one latency.</p>`,
      task: 'Find out why the two halves don\'t line up, and repair it. The space you need is already in <code>Plug</code>.',
      src: MIX, harness: MIX_TEST, across: 'times 100 Hz',
      hints: ['The wet sound is late and the dry isn\'t.', 'Let the dry wait <code>LATE_BY</code> samples too, in <code>me->dry[c]</code>, the way the gate did.'],
    }),
    {
      quiz: { q: 'Oversampling four times costs about four times the work, and it makes you late. Where is it worth that?',
        options: ['Everywhere: a higher rate is better sound', 'In a volume knob and an echo', 'Around the part that bends the wave, such as distortion or a hard clipper, and nowhere else in the plug-in'], answer: 2,
        why: 'Yes. Only bending the wave makes new tones that can fold. Louder, softer, later and added together make none.',
        wrong: { 0: 'Where no new tones are made, nothing folds, and you pay for nothing.', 1: 'Both only change the size or the time of what is there. No new tones, so nothing that folds.' } },
    },
  ],
  outro: 'You can be late, as long as you say exactly how late. If a setting changes your latency while you play, ask for <code>host->request_restart(host)</code>: the host switches you off and on, and reads the new number.',
};

// ------------------------------------------------------------------ 8: the capstone

const SLICE = S`
#include <stdint.h>

typedef struct {
    long at;             /* which sample of the song */
    uint32_t time;       /* which sample of this block */
    int what;
} Event;

/* The block runs from sample "start", "frames" long. Copy its
 * events into block[] and give each its time in the block.
 * *next is the first event of the song not handed out yet. */
int slice(const Event *song, int count, int *next,
          long start, uint32_t frames, Event *block)
{
    int n = 0;
    ⟪while (*next < count
           && song[*next].at < start + (long) frames) {
        block[n] = song[*next];
        block[n].time = (uint32_t) (song[*next].at - start);
        n++;
        (*next)++;
    }¦while (*next < count
           && song[*next].at <= start + (long) frames) {
        block[n] = song[*next];
        block[n].time = 0;
        n++;
        (*next)++;
    }⟫
    return n;
}
`;
const SLICE_TEST = harness(S`    static Event song[60], got[64]; long at = 0;
    for (int i = 0; i < 60; i++) { at += i % 3 ? ww_rand() % 90 : 0; song[i] = (Event) { at, 0, i }; }
    song[59].at = at = 2999;
    for (int i = 58; i >= 0 && song[i].at > 2999; i--) song[i].at = 2999;
    uint32_t size[6] = { 1, 7, 64, 441, 3000, 0 };
    for (int k = 0; k < 6; k++) {
        int next = 0, seen = 0, late = 0, order = 0, outside = 0;
        for (long s = 0; s < 3000;) {
            uint32_t f = size[k] ? size[k] : 1 + ww_rand() % 300; if (s + f > 3000) f = (uint32_t) (3000 - s);
            int n = slice(song, 60, &next, s, f, got);
            for (int i = 0; i < n && i < 64; i++) { order += got[i].what != seen++; outside += got[i].time >= f; late += s + (long) got[i].time != song[got[i].what].at; }
            s += f;
        }
        char name[40]; if (size[k]) snprintf(name, sizeof name, "blocks of %u", size[k]); else snprintf(name, sizeof name, "blocks of any size");
        T(seen == 60 && !order && !outside && !late, "%s: %d of 60 events, %d out of order, %d outside their block, %d at the wrong sample", name, seen, order, outside, late);
    }
    Event two[2] = { { 63, 0, 0 }, { 64, 0, 1 } }; int next = 0;
    int a = slice(two, 2, &next, 0, 64, got); uint32_t t = got[0].time; int b = slice(two, 2, &next, 64, 64, got);
    T(a == 1 && t == 63 && b == 1 && got[0].time == 0, "sample 63 is the last of the first block of 64, sample 64 the first of the second");`);

const K_TOP = S`/* Plug, the voices, the parameters and the state: all
 * from the lessons before, put together in one file */
#include "keys.h"
`;
const K_WAVE = S`
/* phase runs from 0 to 1, tone too */
static float wave(float phase, float tone)
{
    float a = 6.2831853f * phase;
    return (1 - tone / 2) * sinf(a) + tone / 2 * sinf(2 * a);
}
`;
const K_ACT = S`
static bool activate(const clap_plugin_t *p, double rate,
                     uint32_t min, uint32_t max)
{
    Plug *me = p->plugin_data;
    (void) min; (void) max;
    me->rate = rate;
    me->glide = (float) (1 - exp(-1 / (0.005 * ⟪rate¦48000⟫)));
    ⟪memset(me->voice, 0, sizeof me->voice);
    ¦⟫take_values(me);         /* from the parameters */
    return true;
}
`;
const K_EVENT = hole => S`
static void on_event(Plug *me, const clap_process_t *pr,
                     const clap_event_header_t *e)
{
    if (e->space_id != CLAP_CORE_EVENT_SPACE_ID) return;
    ${hole(S`if (e->type == CLAP_EVENT_NOTE_ON)
        note_on(me, pr, (const void *) e);
    if (e->type == CLAP_EVENT_NOTE_OFF)
        note_off(me, (const void *) e);
    if (e->type == CLAP_EVENT_PARAM_VALUE)
        set_param(me, (const void *) e);`)}
}
`;
const K_RENDER = S`
static void render(Plug *me, const clap_process_t *pr,
                   uint32_t from, uint32_t to)
{
    float **out = pr->audio_outputs[0].data32;
⟪¦    me->gain += me->glide * (me->to_gain - me->gain);
    me->tone += me->glide * (me->to_tone - me->tone);
⟫    for (uint32_t i = from; i < to; i++) {
⟪        me->gain += me->glide * (me->to_gain - me->gain);
        me->tone += me->glide * (me->to_tone - me->tone);
¦⟫        float sum = 0;
        for (int n = 0; n < VOICES; n++) {
            Voice *v = &me->voice[n];
            if (!v->on) continue;
            v->level += v->held
                ? me->glide * (v->loud - v->level)
                : -me->fall * v->level;
            if (!v->held && v->level < 0.0001f) {
                v->on = false;
                tell_end(pr, v, i);
            }
            sum += v->level * wave(v->phase, me->tone);
            v->phase += v->step;
            if (v->phase >= 1) v->phase -= 1;
        }
        out[0][i] = out[1][i] = 0.25f * me->gain * sum;
    }
}
`;
const K_LOOP = S`for (uint32_t i = 0; i < ev->size(ev); i++) {
        const clap_event_header_t *e = ev->get(ev, i);
        render(me, pr, from, e->time);
        on_event(me, pr, e);
        from = e->time;
    }
    render(me, pr, from, pr->frames_count);
    return any_on(me) ? CLAP_PROCESS_CONTINUE
                      : CLAP_PROCESS_SLEEP;`;
const K_PROCESS = hole => S`
static clap_process_status
process(const clap_plugin_t *p, const clap_process_t *pr)
{
    Plug *me = p->plugin_data;
    const clap_input_events_t *ev = pr->in_events;
    uint32_t from = 0;
    take_values(me);         /* a song may just be loaded */
    ${hole(K_LOOP)}
}
#include "shell.h"
`;
const plainly = x => x;
const WHOLE = K_TOP + K_WAVE + solved(K_ACT) + K_EVENT(a => `⟪${a}¦(void) me; (void) pr;    /* note on, note off, value */⟫`) + solved(K_RENDER)
  + K_PROCESS(a => `⟪${a}¦(void) ev;               /* events, each at its time */\n    render(me, pr, from, pr->frames_count);\n    return CLAP_PROCESS_CONTINUE;⟫`);
const BROKEN = K_TOP + K_WAVE + K_ACT + K_EVENT(plainly) + K_RENDER
  + K_PROCESS(a => a.replace('        render(me, pr, from, e->time);', '⟪¦        if (e->time + 1 == pr->frames_count) break;\n⟫        render(me, pr, from, e->time);'));
const OWN = K_TOP + S`
/* phase runs from 0 to 1, tone too: your sound */
static float wave(float phase, float tone)
{
    float a = 6.2831853f * phase;
    ⟪    float sum = 0, size = 1, all = 0;
    for (int k = 1; k <= 6; k++) {
        sum += size * sinf(k * a);
        all += size;
        size *= 0.3f + 0.5f * tone;
    }
    return sum / all;¦(void) tone;
    return sinf(a);⟫
}
` + solved(K_ACT) + K_EVENT(plainly) + solved(K_RENDER) + K_PROCESS(plainly);

const TORTURE = '#include "torture.h"';
const WHOLE_TEST = harness(S`    torture(); tune();`, TORTURE);
const OWN_TEST = harness(S`    static float w[4800]; float tones[3] = { 0, 0.5f, 1 };
    for (int k = 0; k < 3; k++) {
        double sum = 0; int n = 0;
        for (int i = 0; i < 4800; i++) { w[i] = wave((float) i / 4800, tones[k]); sum += w[i]; }
        if (k != 1) h_plot(k ? "one_turn/tone_1" : "one_turn/tone_0", w, 0, 4800, 24);
        for (int h = 1; h <= 12; h++) { double re = 0, im = 0; for (int i = 0; i < 4800; i++) { re += w[i] * cos(6.283185307179586 * h * i / 4800); im += w[i] * sin(6.283185307179586 * h * i / 4800); } if (2 * sqrt(re * re + im * im) / 4800 > 0.02) n++; }
        T(n >= 3, "tone %g: %d harmonics you can hear (wanted 3 or more)", tones[k], n);
        T(h_peak(w, 0, 4800) <= 1.0001f && h_peak(w, 0, 4800) > 0.2f, "tone %g: the peak is %.2f (between 0.2 and 1)", tones[k], h_peak(w, 0, 4800));
        T(fabs(sum / 4800) < 0.01, "tone %g: it swings evenly around 0 (the average is %.3f)", tones[k], sum / 4800);
    }
    torture(); tune();`, TORTURE);

const whole = {
  id: 'whole', title: 'a whole instrument, and a host that tries to break it', minutes: 35, bench: 'deep', lang: 'c',
  blurb: 'parameters, state and voices together, and a test host without mercy',
  steps: [
    step({
      say: `<p>Everything comes together here: a small four-voice synth with three parameters and state. To begin with, the other side.
        A plug-in is only as good as the host you test it with, so you write the heart of that host yourself.</p>
        <p>The song has events at samples counted from its start. The plug-in gets blocks, and each event has to be in the right one, with its time
        counted from the start of <i>that block</i>. This version works in one long block and nowhere else.</p>`,
      task: 'Repair <code>slice</code>, for blocks of any size.',
      src: SLICE, harness: SLICE_TEST,
      hints: ['A block of 64 that starts at 0 has samples 0 to 63. Sample 64 belongs to the next one.', 'The time in the block is <code>at - start</code>.'],
    }),
    step({
      say: `<p>Now the plug-in. <code>keys.h</code> holds what you wrote before: <code>note_on(me, pr, e)</code>, <code>note_off(me, e)</code>,
        <code>set_param(me, e)</code>, <code>any_on(me)</code>, and the extensions for parameters and state. The parameters are Level, Tone and
        Release.</p>
        <p>What is missing is the middle: which event goes where, and a <code>process</code> that renders up to each event, handles it, and goes
        on. After that the host starts on it: blocks of 1 and of 8192, rates from 22050 to 192000, events on the
        last sample, forty notes at once, and a song loaded in the middle of a note.</p>`,
      task: 'Write <code>on_event</code> and the rest of <code>process</code>. Sleep when no voice is on.',
      src: WHOLE, harness: WHOLE_TEST,
      hints: ['Three times <code>if (e->type == ...)</code>, with <code>(const void *) e</code> to pass the event on.', 'In the loop: <code>render(me, pr, from, e->time); on_event(me, pr, e); from = e->time;</code> and after it render the rest.', '<code>return any_on(me) ? CLAP_PROCESS_CONTINUE : CLAP_PROCESS_SLEEP;</code>'],
    }),
    step({
      say: `<p>The last bug hunt. This is the same plug-in after a busy week. At 48000 Hz, in blocks of 512, with the notes nicely spread
        out, it sounds fine, and it went out like that. There are <b>four</b> mistakes in it. The host finds the traces; you find the
        causes.</p>
        <p>Take the red lines one at a time and ask what is different in that test: the size of the block, the rate, the place of
        the event, or what happened before.</p>`,
      task: 'Find all four and repair them.',
      src: BROKEN, harness: WHOLE_TEST,
      hints: ['Two are in <code>activate</code>: one about the rate, one about what is left from last time.', 'What happens once per call of <code>render</code>, and should happen once per sample?', 'In <code>process</code>: what if the event is on the very last sample?'],
    }),
    step({
      say: `<p>Now make it yours. <code>wave</code> gives the shape of one turn: <code>phase</code> goes from 0 to 1, and <code>tone</code>
        is the Tone knob. A plain sine is all there is now.</p>
        <p>Add sines at 2, 3, 4 times the speed (<code>sinf(2 * a)</code> and so on), each with a size of its own, and let
        <code>tone</code> decide how strong the high ones are. Divide by the sum of the sizes to stay within 1. Sines you add yourself
        have one advantage over a sharp sawtooth: you know exactly how high it goes, so you know when it would fold.</p>`,
      task: 'Make a sound with at least three harmonics at every setting of Tone, never above 1. Then play it.',
      src: OWN, harness: OWN_TEST, across: 'one turn, in 200 parts',
      hints: ['For instance <code>(sinf(a) + 0.5f * sinf(2 * a) + 0.3f * sinf(3 * a)) / 1.8f</code>.', 'With tone: <code>float b = 0.2f + 0.8f * tone;</code> as the size of the higher ones. Keep some of them at tone 0.'],
    }),
    {
      quiz: { q: 'Your plug-in passes everything here. What do you still not know?',
        options: ['Nothing: the tests are green', 'How it does in real hosts, with their own threads, windows and habits, on other computers', 'Whether the notes are in tune'], answer: 1,
        why: 'Yes. This host runs on one thread and follows one order. So next: clap-validator, a free test program for CLAP plug-ins, and after that a few different DAWs.',
        wrong: { 0: 'Green says that what you thought of works. The rest comes from hosts that do something you didn\'t think of.', 2: 'That one was measured, at four sample rates.' } },
    },
  ],
  outro: 'A plug-in from nothing: an entry, parameters, a clean audio thread, state, voices and honest latency, and a host that has tried to break it. To load it in a DAW, build it as a shared library with the real CLAP headers and give it the ending .clap. On a Mac that is a folder with the library and an Info.plist inside.',
};

export const DEEP_LESSONS_3 = [latency, whole];
