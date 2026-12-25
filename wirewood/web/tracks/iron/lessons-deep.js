// iron, the second chapter (part one): pointers, where memory lives, bits and registers.
// Every step runs on the lab bench (labbench.js). Most steps end in a hidden test: C that is added after the
// learner's code (lab.js, KIT) and prints "@test ok ..." lines the check reads. Steps with chip: true are
// also compiled by arm-none-eabi-gcc for the SP-1's Cortex-M4F, and the check reads the real sizes and assembly.
import { ran, passed } from './lab.js';

const C = String.raw;
/** wrap a test's body in main() */
export const T = body => '\nint main(void)\n{\n    ww_begin();\n' + body + '\n    ww_end();\n    return 0;\n}\n';
const chip = r => (r.chip ? null : (ran(r) || 'The chip\'s compiler didn\'t answer.'));

// ------------------------------------------------------------------ pointers

const STEP_START = C`#include <stdio.h>
#include <stdint.h>

int main(void)
{
    float  block[4] = { 0.1f, 0.2f, 0.3f, 0.4f };
    float *p = block;                    /* an array's name turns into the address of its first element */

    printf("*p       = %.1f\n", *p);         /* the float p points at */
    printf("*(p + 2) = %.1f\n", *(p + 2));   /* two floats further on: the same thing as p[2] */

    /* how many bytes does p + 1 move? */
    printf("@val float_step %d bytes\n", (int)((char *)(p + 1) - (char *)p));
    return 0;
}
`;
const STEP_DONE = C`#include <stdio.h>
#include <stdint.h>

int main(void)
{
    float  block[4] = { 0.1f, 0.2f, 0.3f, 0.4f };
    float *p = block;                    /* an array's name turns into the address of its first element */
    int16_t samples[4] = { 100, 200, 300, 400 };
    int16_t *q = samples;

    printf("*p       = %.1f\n", *p);         /* the float p points at */
    printf("*(p + 2) = %.1f\n", *(p + 2));   /* two floats further on: the same thing as p[2] */

    /* how many bytes does p + 1 move? */
    printf("@val float_step %d bytes\n", (int)((char *)(p + 1) - (char *)p));
    printf("@val int16_step %d bytes\n", (int)((char *)(q + 1) - (char *)q));
    return 0;
}
`;

const MIX_START = C`#include <stdint.h>

/* add src into dst at gain g: dst[i] += g * src[i], for n samples */
void mix_into(float *dst, const float *src, int n, float g)
{
    const float *end = src + n;          /* one past the last sample: fine to compare with, never to read */

}
`;
const MIX_DONE = C`#include <stdint.h>

/* add src into dst at gain g: dst[i] += g * src[i], for n samples */
void mix_into(float *dst, const float *src, int n, float g)
{
    const float *end = src + n;          /* one past the last sample: fine to compare with, never to read */
    while (src < end) {
        *dst += g * *src;
        dst++;
        src++;
    }
}
`;
const MIX_TEST = T(C`    struct { uint32_t before; float d[96]; uint32_t after; } g;
    float src[96], want[96];
    void (*volatile f)(float *, const float *, int, float) = mix_into;
    g.before = g.after = 0xC0FFEE00u;
    for (int i = 0; i < 96; i++) { g.d[i] = ww_frand(); src[i] = ww_frand(); want[i] = g.d[i] + 0.5f * src[i]; }
    f(g.d, src, 96, 0.5f);
    int bad = 0;
    for (int i = 0; i < 96; i++) if (fabsf(g.d[i] - want[i]) > 1e-6f) bad++;
    T(bad == 0, "96 samples mixed in at half gain (%d came out wrong)", bad);
    T(g.before == 0xC0FFEE00u && g.after == 0xC0FFEE00u, "the guard words on both sides of dst are untouched");
    float one[2] = { 0.25f, 0.25f };
    f(one, src, 0, 1.0f);
    T(one[0] == 0.25f && one[1] == 0.25f, "n = 0 changes nothing");
    f(one, src, 1, 1.0f);
    T(one[0] == 0.25f + src[0] && one[1] == 0.25f, "n = 1 changes exactly one sample");`);

const SWAP_START = C`#include <stdint.h>

static float block_a[96], block_b[96];
float *front = block_a;                  /* the block being played */
float *back  = block_b;                  /* the block being filled */

/* swap two float pointers. a and b are the ADDRESSES of those pointers */
void swap_blocks(float **a, float **b)
{

}
`;
const SWAP_DONE = C`#include <stdint.h>

static float block_a[96], block_b[96];
float *front = block_a;                  /* the block being played */
float *back  = block_b;                  /* the block being filled */

/* swap two float pointers. a and b are the ADDRESSES of those pointers */
void swap_blocks(float **a, float **b)
{
    float *keep = *a;
    *a = *b;
    *b = keep;
}
`;
const SWAP_TEST = T(C`    for (int i = 0; i < 96; i++) { block_a[i] = 1.0f + i; block_b[i] = -1.0f - i; }
    void (*volatile f)(float **, float **) = swap_blocks;
    f(&front, &back);
    T(front == block_b && back == block_a, "after one swap, front is block_b and back is block_a");
    int moved = 0;
    for (int i = 0; i < 96; i++) if (block_a[i] != 1.0f + i || block_b[i] != -1.0f - i) moved++;
    T(moved == 0, "no sample was copied or changed (%d were)", moved);
    f(&front, &back);
    T(front == block_a && back == block_b, "a second swap puts them back");
    float x = 1, y = 2, *px = &x, *py = &y;
    f(&px, &py);
    T(px == &y && py == &x, "it swaps any two float pointers, not only front and back");
    printf("@val copying_a_block_moves %d bytes\n", (int)sizeof block_a);
    printf("@val swapping_two_pointers_moves 8 bytes on the SP-1 (two 4-byte addresses)\n");`);

const MODES_START = C`#include <stdint.h>

static float shape_clean(float x) { return x; }
static float shape_clip(float x)  { return x > 0.5f ? 0.5f : (x < -0.5f ? -0.5f : x); }
/* write shape_fold here: past 0.5 the wave folds back down (0.8 becomes 0.2),
   below -0.5 it folds back up (-0.7 becomes -0.3) */

typedef float (*shape_fn)(float);        /* shape_fn: a pointer to a function that takes a float and gives one */

static const shape_fn MODES[] = { shape_clean, shape_clip };
#define MODE_COUNT (int)(sizeof MODES / sizeof MODES[0])

/* run mode number "mode" on x. A mode that isn't in the table behaves like mode 0 */
float shape(int mode, float x)
{
    return x;
}
`;
const MODES_DONE = C`#include <stdint.h>

static float shape_clean(float x) { return x; }
static float shape_clip(float x)  { return x > 0.5f ? 0.5f : (x < -0.5f ? -0.5f : x); }
static float shape_fold(float x)  { return x > 0.5f ? 1.0f - x : (x < -0.5f ? -1.0f - x : x); }

typedef float (*shape_fn)(float);        /* shape_fn: a pointer to a function that takes a float and gives one */

static const shape_fn MODES[] = { shape_clean, shape_clip, shape_fold };
#define MODE_COUNT (int)(sizeof MODES / sizeof MODES[0])

/* run mode number "mode" on x. A mode that isn't in the table behaves like mode 0 */
float shape(int mode, float x)
{
    if (mode < 0 || mode >= MODE_COUNT) mode = 0;
    return MODES[mode](x);
}
`;
const MODES_TEST = T(C`    float (*volatile f)(int, float) = shape;
    T(MODE_COUNT == 3, "the table holds 3 modes (it holds %d)", MODE_COUNT);
    T(fabsf(f(0, 0.8f) - 0.8f) < 1e-6f, "mode 0 (clean): 0.8 stays 0.8");
    T(fabsf(f(1, 0.8f) - 0.5f) < 1e-6f, "mode 1 (clip): 0.8 becomes 0.5");
    T(MODE_COUNT > 2 && fabsf(f(2, 0.8f) - 0.2f) < 1e-6f, "mode 2 (fold): 0.8 folds down to 0.2");
    T(MODE_COUNT > 2 && fabsf(f(2, -0.7f) + 0.3f) < 1e-6f, "mode 2 (fold): -0.7 folds up to -0.3");
    T(MODE_COUNT > 2 && fabsf(f(2, 0.3f) - 0.3f) < 1e-6f, "mode 2 (fold): 0.3 is left alone");
    T(fabsf(f(7, 0.8f) - 0.8f) < 1e-6f, "mode 7 isn't in the table: it behaves like mode 0");
    T(fabsf(f(-1, 0.8f) - 0.8f) < 1e-6f, "mode -1 isn't in the table either");`);

const HUNT_START = C`#include <stdint.h>

struct voice { float phase, freq, amp; };

/* 1. fade a block out: sample i is multiplied by (n - i) / n */
void fade_out(float *block, int n)
{
    for (int i = 0; i <= n; i++)
        block[i] = block[i] * (n - i) / n;
}

/* 2. get a voice ready to play from the start of its wave */
void voice_start(struct voice *v, float freq)
{
    v->freq = freq;
    v->amp = 0.3f;
}

/* 3. a block of n zeros to start from (n is at most 96) */
float *silence(int n)
{
    float zeros[96];
    for (int i = 0; i < n; i++) zeros[i] = 0;
    return zeros;
}
`;
const HUNT_DONE = C`#include <stdint.h>

struct voice { float phase, freq, amp; };

/* 1. fade a block out: sample i is multiplied by (n - i) / n */
void fade_out(float *block, int n)
{
    for (int i = 0; i < n; i++)
        block[i] = block[i] * (n - i) / n;
}

/* 2. get a voice ready to play from the start of its wave */
void voice_start(struct voice *v, float freq)
{
    v->phase = 0;
    v->freq = freq;
    v->amp = 0.3f;
}

/* 3. a block of n zeros to start from (n is at most 96) */
float *silence(int n)
{
    static float zeros[96];
    for (int i = 0; i < n; i++) zeros[i] = 0;
    return zeros;
}
`;
const HUNT_TEST = C`
static void __attribute__((noinline)) ww_dirty(void) { volatile unsigned char junk[4096]; for (int i = 0; i < 4096; i++) junk[i] = 0xAA; }
` + T(C`    struct { uint32_t before; float d[8]; uint32_t after; } g;
    g.before = g.after = 0xC0FFEE00u;
    for (int i = 0; i < 8; i++) g.d[i] = 1.0f;
    void (*volatile f1)(float *, int) = fade_out;
    f1(g.d, 8);
    int in = g.after == 0xC0FFEE00u && g.before == 0xC0FFEE00u;
    T(in, "1. fade_out stays inside its 8 samples%s", in ? "" : ": it wrote block[8], which is someone else's memory (the guard word after the block changed)");
    T(fabsf(g.d[0] - 1.0f) < 1e-6f && fabsf(g.d[4] - 0.5f) < 1e-6f && fabsf(g.d[7] - 0.125f) < 1e-6f, "1. fade_out fades 1.0 down to 0.125 over 8 samples");
    struct voice v;
    memset(&v, 0xAA, sizeof v);
    void (*volatile f2)(struct voice *, float) = voice_start;
    f2(&v, 220.0f);
    T(v.freq == 220.0f && v.amp > 0, "2. voice_start sets freq and amp");
    T(v.phase == 0.0f, "2. voice_start starts the phase at 0, even in memory full of leftovers (the test filled it with 0xAA)");
    float *(*volatile f3)(int) = silence;
    float *z = f3(8);
    char here;
    long far = (long)((char *)z - &here);
    if (far < 0) far = -far;
    int on_stack = z != 0 && far < 65536;
    T(z != 0 && !on_stack, "3. silence() gives back memory that still exists after it returns%s", on_stack ? ": that address is on the stack, in a function that has already ended" : "");
    if (z && !on_stack) {
        ww_dirty();
        int nz = 0;
        for (int i = 0; i < 8; i++) if (z[i] != 0) nz++;
        T(nz == 0, "3. and it is still 8 zeros after other functions have used the stack");
    }`);

// ------------------------------------------------------------------ where memory lives

const MEM_START = C`#include <stdint.h>

#define DELAY 4800                       /* samples: a tenth of a second */

static float delay[DELAY];               /* no starting value: .bss */
static float level = 0.5f;               /* a starting value that isn't zero: .data */
static const float window[4] = { 0.25f, 0.5f, 0.75f, 1.0f };   /* const: .rodata */

float tick(float x)
{
    static uint32_t at;                  /* static inside a function: .bss too */
    float y = delay[at];                 /* y is a local: it lives in a register, or on the stack */
    delay[at] = x + level * y;
    at = (at + 1) % DELAY;
    level *= 0.9999f;
    return y * window[at & 3];
}
`;
const MEM_DONE = MEM_START.replace('#define DELAY 4800                       /* samples: a tenth of a second */', '#define DELAY 48000                      /* samples: a whole second */');

const RODATA_START = C`#include <stdint.h>

/* one octave of note frequencies, C4 to B4 */
float notes[12] = {
    261.63f, 277.18f, 293.66f, 311.13f, 329.63f, 349.23f,
    369.99f, 392.00f, 415.30f, 440.00f, 466.16f, 493.88f,
};

float note_hz(int n, int octave)
{
    float hz = notes[n % 12];
    for (int i = 4; i < octave; i++) hz *= 2;
    return hz;
}
`;
const RODATA_DONE = RODATA_START.replace('float notes[12] = {', 'static const float notes[12] = {');

const STACK_START = C`#include <stdint.h>

/* turn a block of n samples round (n is at most 4800), through a scratch copy */
void reverse(float *out, const float *in, int n)
{
    float scratch[4800];
    for (int i = 0; i < n; i++) scratch[i] = in[n - 1 - i];
    for (int i = 0; i < n; i++) out[i] = scratch[i];
}
`;
const STACK_DONE = STACK_START.replace('    float scratch[4800];', '    static float scratch[4800];           /* in .bss: there before the music starts, counted by the linker */');
const STACK_TEST = T(C`    static float in[4800], out[4800];
    for (int i = 0; i < 4800; i++) in[i] = (float)i;
    void (*volatile f)(float *, const float *, int) = reverse;
    f(out, in, 5);
    T(out[0] == 4 && out[2] == 2 && out[4] == 0, "5 samples come out backwards");
    f(out, in, 4800);
    int bad = 0;
    for (int i = 0; i < 4800; i++) if (out[i] != (float)(4799 - i)) bad++;
    T(bad == 0, "4800 samples come out backwards (%d wrong)", bad);`);

const POOL_START = C`#include <stdint.h>
#include <stddef.h>

#define POOL_BYTES 4096
static uint32_t pool[POOL_BYTES / 4];    /* made of uint32_t, so it starts on a 4-byte boundary */
static uint32_t used;                    /* bytes handed out so far */

/* hand out the next "bytes" of the pool, rounded up to a multiple of 4.
   Gives 0 (no memory) when that much isn't left */
void *pool_take(uint32_t bytes)
{
    return 0;
}

/* a new dream starts: everything handed out is forgotten */
void pool_reset(void)
{

}
`;
const POOL_DONE = C`#include <stdint.h>
#include <stddef.h>

#define POOL_BYTES 4096
static uint32_t pool[POOL_BYTES / 4];    /* made of uint32_t, so it starts on a 4-byte boundary */
static uint32_t used;                    /* bytes handed out so far */

/* hand out the next "bytes" of the pool, rounded up to a multiple of 4.
   Gives 0 (no memory) when that much isn't left */
void *pool_take(uint32_t bytes)
{
    if (bytes > POOL_BYTES - used) return 0;
    bytes = (bytes + 3u) & ~3u;
    if (bytes > POOL_BYTES - used) return 0;
    void *piece = (uint8_t *)pool + used;
    used += bytes;
    return piece;
}

/* a new dream starts: everything handed out is forgotten */
void pool_reset(void)
{
    used = 0;
}
`;
const POOL_TEST = T(C`    void *(*volatile take)(uint32_t) = pool_take;
    void (*volatile reset)(void) = pool_reset;
    reset();
    char *a = take(5), *b = take(1), *c = take(8);
    T(a == (char *)pool, "the first piece is the start of the pool");
    T(a && b == a + 8, "5 bytes are rounded up to 8: the next piece starts 8 bytes on");
    T(b && c == b + 4, "1 byte is rounded up to 4");
    T(a && b && c && (uintptr_t)a % 4 == 0 && (uintptr_t)b % 4 == 0 && (uintptr_t)c % 4 == 0, "every piece starts on a 4-byte boundary");
    char *d = c ? take(POOL_BYTES - 20) : 0;
    T(c && d == c + 8, "a piece that fills the pool exactly still fits");
    T(d && take(1) == 0, "a full pool says no (0): it never hands out memory past its end");
    T(d && take(0xFFFFFFF0u) == 0, "a huge request says no too, even one so big that used + bytes wraps round to a small number");
    reset();
    T(take(16) == (void *)pool, "after pool_reset, the pool starts again from the beginning");
    printf("@val pool %d bytes, set aside before the music starts\n", POOL_BYTES);`);

const VOICES_START = C`#include <stdint.h>

struct voice {
    uint8_t  on;                         /* 0 or 1 */
    float    phase;                      /* 0 to 1 */
    uint8_t  note;                       /* 0 to 127 */
    double   freq;                       /* Hz, up to 20000 */
    uint8_t  velocity;                   /* 0 to 127 */
    int      age;                        /* blocks since it started: at most 60000 */
};

static struct voice voices[64];

void all_notes_off(void)
{
    for (int i = 0; i < 64; i++) { voices[i].on = 0; voices[i].age = 0; }
}

float voice_freq(int i) { return (float)voices[i].freq; }
`;
const VOICES_DONE = C`#include <stdint.h>

struct voice {
    float    phase;                      /* 0 to 1 */
    float    freq;                       /* Hz, up to 20000 */
    uint16_t age;                        /* blocks since it started: at most 60000 */
    uint8_t  on;                         /* 0 or 1 */
    uint8_t  note;                       /* 0 to 127 */
    uint8_t  velocity;                   /* 0 to 127 */
};

static struct voice voices[64];

void all_notes_off(void)
{
    for (int i = 0; i < 64; i++) { voices[i].on = 0; voices[i].age = 0; }
}

float voice_freq(int i) { return (float)voices[i].freq; }
`;
const VOICES_TEST = T(C`    T(sizeof voices / sizeof voices[0] == 64, "there are still 64 voices");
    voices[63].on = 1; voices[63].phase = 0.75f; voices[63].note = 127; voices[63].freq = 440.5f; voices[63].velocity = 127; voices[63].age = 60000;
    T(voices[63].on == 1 && voices[63].note == 127 && voices[63].velocity == 127, "on, note and velocity still hold 1, 127 and 127");
    T(voices[63].phase == 0.75f && fabsf(voice_freq(63) - 440.5f) < 0.01f, "phase still holds 0.75, and freq 440.5");
    T(voices[63].age == 60000, "age still counts to 60000");
    printf("@val one_voice %d bytes\n", (int)sizeof voices[0]);
    printf("@val all_64_voices %d bytes of RAM\n", (int)sizeof voices);`);

// ------------------------------------------------------------------ bits and registers

const LED_START = C`#include <stdint.h>

/* the SP-1's eight LEDs as one byte: bits 0 to 3 are the track row, bits 4 to 7 the play row */

uint8_t led_on(uint8_t leds, int n)     { return leds; }       /* bit n becomes 1 */
uint8_t led_off(uint8_t leds, int n)    { return leds; }       /* bit n becomes 0 */
uint8_t led_toggle(uint8_t leds, int n) { return leds; }       /* bit n flips */
int     led_is_on(uint8_t leds, int n)  { return 0; }          /* 1 if bit n is 1, else 0 */
`;
const LED_DONE = C`#include <stdint.h>

/* the SP-1's eight LEDs as one byte: bits 0 to 3 are the track row, bits 4 to 7 the play row */

uint8_t led_on(uint8_t leds, int n)     { return leds | (1u << n); }       /* bit n becomes 1 */
uint8_t led_off(uint8_t leds, int n)    { return leds & ~(1u << n); }      /* bit n becomes 0 */
uint8_t led_toggle(uint8_t leds, int n) { return leds ^ (1u << n); }       /* bit n flips */
int     led_is_on(uint8_t leds, int n)  { return (leds >> n) & 1; }        /* 1 if bit n is 1, else 0 */
`;
const LED_TEST = T(C`    uint8_t (*volatile on)(uint8_t, int) = led_on, (*volatile off)(uint8_t, int) = led_off, (*volatile tog)(uint8_t, int) = led_toggle;
    int (*volatile is)(uint8_t, int) = led_is_on;
    T(on(0x00, 0) == 0x01 && on(0x01, 7) == 0x81, "led_on: 0x00 with bit 0 on is 0x01, then with bit 7 on 0x81");
    T(on(0x81, 7) == 0x81, "led_on for a bit that is already on changes nothing");
    T(off(0xFF, 3) == 0xF7 && off(0xF7, 3) == 0xF7, "led_off: 0xFF with bit 3 off is 0xF7, and doing it again changes nothing");
    T(tog(0x0F, 0) == 0x0E && tog(0x0E, 0) == 0x0F, "led_toggle flips bit 0, there and back");
    T(is(0x10, 4) == 1 && is(0x10, 3) == 0 && is(0x80, 7) == 1, "led_is_on gives exactly 1 or 0");
    uint8_t leds = 0;
    leds = on(leds, 0); leds = on(leds, 2); leds = on(leds, 5); leds = tog(leds, 7); leds = on(leds, 1); leds = off(leds, 1);
    printf("@reg leds %02X 8\n", leds);
    T(leds == 0xA5, "track LEDs 1 and 3 and play LEDs 2 and 4 lit: the byte is 0xA5");`);

const CNF_START = C`#include <stdint.h>

/* nRF52840, GPIO PIN_CNF[n]: where each field sits (the names and numbers of Nordic's nrf52840_bitfields.h) */
#define GPIO_PIN_CNF_DIR_Pos    0u       /* 1 bit:  0 input, 1 output */
#define GPIO_PIN_CNF_INPUT_Pos  1u       /* 1 bit:  0 connect the input buffer, 1 disconnect it */
#define GPIO_PIN_CNF_PULL_Pos   2u       /* 2 bits: 0 no pull, 1 pull down, 3 pull up */
#define GPIO_PIN_CNF_PULL_Msk   (0x3u << GPIO_PIN_CNF_PULL_Pos)

/* build a whole PIN_CNF value from its three lowest fields */
uint32_t pin_cnf(uint32_t dir, uint32_t input, uint32_t pull)
{
    return 0;
}

/* read the 2-bit PULL field back out of a PIN_CNF value */
uint32_t pull_of(uint32_t cnf)
{
    return 0;
}

/* change only the PULL field: every other bit stays as it was */
uint32_t with_pull(uint32_t cnf, uint32_t pull)
{
    return cnf;
}
`;
const CNF_DONE = C`#include <stdint.h>

/* nRF52840, GPIO PIN_CNF[n]: where each field sits (the names and numbers of Nordic's nrf52840_bitfields.h) */
#define GPIO_PIN_CNF_DIR_Pos    0u       /* 1 bit:  0 input, 1 output */
#define GPIO_PIN_CNF_INPUT_Pos  1u       /* 1 bit:  0 connect the input buffer, 1 disconnect it */
#define GPIO_PIN_CNF_PULL_Pos   2u       /* 2 bits: 0 no pull, 1 pull down, 3 pull up */
#define GPIO_PIN_CNF_PULL_Msk   (0x3u << GPIO_PIN_CNF_PULL_Pos)

/* build a whole PIN_CNF value from its three lowest fields */
uint32_t pin_cnf(uint32_t dir, uint32_t input, uint32_t pull)
{
    return (dir << GPIO_PIN_CNF_DIR_Pos) | (input << GPIO_PIN_CNF_INPUT_Pos) | (pull << GPIO_PIN_CNF_PULL_Pos);
}

/* read the 2-bit PULL field back out of a PIN_CNF value */
uint32_t pull_of(uint32_t cnf)
{
    return (cnf & GPIO_PIN_CNF_PULL_Msk) >> GPIO_PIN_CNF_PULL_Pos;
}

/* change only the PULL field: every other bit stays as it was */
uint32_t with_pull(uint32_t cnf, uint32_t pull)
{
    return (cnf & ~GPIO_PIN_CNF_PULL_Msk) | ((pull << GPIO_PIN_CNF_PULL_Pos) & GPIO_PIN_CNF_PULL_Msk);
}
`;
const CNF_TEST = T(C`    uint32_t (*volatile cnf)(uint32_t, uint32_t, uint32_t) = pin_cnf, (*volatile pull)(uint32_t) = pull_of, (*volatile with)(uint32_t, uint32_t) = with_pull;
    T(cnf(0, 0, 3) == 0x0000000Cu, "the dots button, P0.27 (input, buffer connected, pull-up) is 0x0000000C");
    T(cnf(1, 1, 0) == 0x00000003u, "an output pin with its input buffer disconnected is 0x00000003");
    T(cnf(0, 0, 1) == 0x00000004u, "an input with a pull-down is 0x00000004");
    T(pull(0x0003000Cu) == 3 && pull(0x00000703u) == 0 && pull(0x00000004u) == 1, "pull_of reads the 2-bit field out of three values: 3, 0, 1");
    T(with(0x0003070Cu, 1) == 0x00030704u, "with_pull(0x0003070C, 1) changes only bits 2 and 3: 0x00030704");
    T(with(0x00000001u, 3) == 0x0000000Du, "with_pull(0x00000001, 3) is 0x0000000D");
    T(with(0x00000000u, 7) == 0x0000000Cu, "a value too big for the field (7) is cut to its 2 bits, not spilled into bit 4");
    printf("@reg PIN_CNF[27] %08X 32\n", (unsigned)cnf(0, 0, 3));`);

const GPIO_START = C`#include <stdint.h>
#include <stddef.h>

/* the nRF52840's GPIO port, as Nordic's nrf52840.h lays it out */
typedef struct {
    volatile uint32_t RESERVED[1];       /* nothing here: how many 4-byte words until 0x504? */
    volatile uint32_t OUT;               /* 0x504  the level every output pin is driven to */
    volatile uint32_t OUTSET;            /* 0x508  write 1s: those pins go high */
    volatile uint32_t OUTCLR;            /* 0x50C  write 1s: those pins go low */
    volatile uint32_t IN;                /* 0x510  read the pins */
    volatile uint32_t DIR;               /* 0x514 */
    volatile uint32_t DIRSET;            /* 0x518 */
    volatile uint32_t DIRCLR;            /* 0x51C */
    volatile uint32_t LATCH;             /* 0x520 */
    volatile uint32_t DETECTMODE;        /* 0x524 */
    volatile uint32_t RESERVED1[1];      /* and how many from 0x528 until 0x700? */
    volatile uint32_t PIN_CNF[32];       /* 0x700  one word of settings for each pin */
} NRF_GPIO_Type;

/* on the chip:  #define NRF_P0 ((NRF_GPIO_Type *)0x50000000UL)  */
`;
const GPIO_DONE = GPIO_START.replace('RESERVED[1]; ', 'RESERVED[321];').replace('RESERVED1[1]; ', 'RESERVED1[118];');
const GPIO_TEST = T(C`    printf("@val OUT_is_at 0x%03X (the datasheet says 0x504)\n", (unsigned)offsetof(NRF_GPIO_Type, OUT));
    printf("@val PIN_CNF_is_at 0x%03X (the datasheet says 0x700)\n", (unsigned)offsetof(NRF_GPIO_Type, PIN_CNF));
    T(offsetof(NRF_GPIO_Type, OUT) == 0x504, "OUT is 0x504 bytes into the block");
    T(offsetof(NRF_GPIO_Type, IN) == offsetof(NRF_GPIO_Type, OUT) + 12, "IN comes 12 bytes after OUT (0x510)");
    T(offsetof(NRF_GPIO_Type, PIN_CNF) == 0x700, "PIN_CNF[0] is at 0x700");
    T(sizeof(NRF_GPIO_Type) == 0x780, "the whole block is 0x780 bytes");
    static NRF_GPIO_Type fake;
    NRF_GPIO_Type *p0 = &fake;
    p0->PIN_CNF[27] = 0xC;
    T(offsetof(NRF_GPIO_Type, PIN_CNF) == 0x700 && *(volatile uint32_t *)((char *)p0 + 0x76C) == 0xC, "writing PIN_CNF[27] lands at 0x700 + 27 x 4 = 0x76C");`);

const VOL_START = C`#include <stdint.h>

/* wait while the dots button (P0.27) reads high, which means not pressed.
   in_reg is the address of the port's IN register. Gives back how many times it looked */
uint32_t wait_for_press(uint32_t *in_reg)
{
    uint32_t looks = 0;
    while (*in_reg & (1u << 27)) looks++;
    return looks;
}
`;
const VOL_DONE = VOL_START.replace('uint32_t wait_for_press(uint32_t *in_reg)', 'uint32_t wait_for_press(volatile uint32_t *in_reg)');

const PORT_START = C`#include <stdint.h>

typedef struct {                         /* the four registers this step needs, in a pretend port */
    volatile uint32_t OUT, OUTSET, OUTCLR, IN;
} port_t;
static port_t pretend_p0;
#define P0 (&pretend_p0)                 /* on the chip: ((NRF_GPIO_Type *)0x50000000UL) */

/* drive one pin of the port high (level 1) or low (level 0) */
void pin_write(int pin, int level)
{
    if (level) P0->OUT |= 1u << pin;     /* read OUT, change one bit, write OUT back */
    else       P0->OUT &= ~(1u << pin);
}

/* 1 while the dots button is held. It is on P0.27 and reads LOW when pressed */
int dots_pressed(void)
{
    return 0;
}
`;
const PORT_DONE = C`#include <stdint.h>

typedef struct {                         /* the four registers this step needs, in a pretend port */
    volatile uint32_t OUT, OUTSET, OUTCLR, IN;
} port_t;
static port_t pretend_p0;
#define P0 (&pretend_p0)                 /* on the chip: ((NRF_GPIO_Type *)0x50000000UL) */

/* drive one pin of the port high (level 1) or low (level 0) */
void pin_write(int pin, int level)
{
    if (level) P0->OUTSET = 1u << pin;   /* one write: nothing to read first, nothing to lose */
    else       P0->OUTCLR = 1u << pin;
}

/* 1 while the dots button is held. It is on P0.27 and reads LOW when pressed */
int dots_pressed(void)
{
    return (P0->IN & (1u << 27)) == 0;
}
`;
const PORT_TEST = C`
static uint32_t ww_shadow;
static int ww_direct;
static void ww_hw(void)                  /* what the chip does with OUTSET and OUTCLR */
{
    if (P0->OUT != ww_shadow) ww_direct++;
    ww_shadow = (ww_shadow | P0->OUTSET) & ~P0->OUTCLR;
    P0->OUT = ww_shadow; P0->OUTSET = 0; P0->OUTCLR = 0;
}
` + T(C`    void (*volatile w)(int, int) = pin_write;
    int (*volatile pressed)(void) = dots_pressed;
    ww_shadow = P0->OUT = 1u << 26;
    w(29, 1); ww_hw();
    T(P0->OUT == ((1u << 26) | (1u << 29)), "pin_write(29, 1): P0.29 goes high, and P0.26 (already high) stays high");
    w(29, 0); ww_hw();
    T(P0->OUT == (1u << 26), "pin_write(29, 0): P0.29 goes low again");
    w(0, 1); w(31, 1); ww_hw();
    T(P0->OUT == ((1u << 26) | 1u | (1u << 31)), "it works for pin 0 and pin 31 too");
    T(ww_direct == 0, "OUT itself was never written, only OUTSET and OUTCLR%s", ww_direct ? " (it was written: OUT |= ... is a read, a change and a write, and an interrupt can land in between)" : "");
    P0->IN = ~(1u << 27);
    T(pressed() == 1, "dots_pressed is 1 when P0.27 reads low");
    P0->IN = 0xFFFFFFFFu;
    T(pressed() == 0, "dots_pressed is 0 when P0.27 reads high");
    P0->IN = 0;
    int a = pressed();
    P0->IN = 1u << 27;
    T(a == 1 && pressed() == 0, "and it looks at bit 27 only");
    printf("@reg OUT %08X 32\n", (unsigned)P0->OUT);`);

const WIDTH_START = C`#include <stdint.h>

/* 1. the average of two 8-bit readings */
uint8_t average(uint8_t a, uint8_t b)
{
    uint8_t sum = a + b;
    return sum / 2;
}

/* 2. are all eight LEDs on? */
int all_on(uint8_t leds)
{
    return ~leds == 0;
}

/* 3. have "period" samples gone by since "then"?
   now and then count samples for ever, and wrap round past 4294967295 */
int due(uint32_t now, uint32_t then, uint32_t period)
{
    return now >= then + period;
}
`;
const WIDTH_DONE = C`#include <stdint.h>

/* 1. the average of two 8-bit readings */
uint8_t average(uint8_t a, uint8_t b)
{
    return (a + b) / 2;                  /* a + b is worked out as an int: 300 fits */
}

/* 2. are all eight LEDs on? */
int all_on(uint8_t leds)
{
    return leds == 0xFF;
}

/* 3. have "period" samples gone by since "then"?
   now and then count samples for ever, and wrap round past 4294967295 */
int due(uint32_t now, uint32_t then, uint32_t period)
{
    return now - then >= period;         /* the difference is right even across the wrap */
}
`;
const WIDTH_TEST = T(C`    uint8_t (*volatile avg)(uint8_t, uint8_t) = average;
    int (*volatile all)(uint8_t) = all_on;
    int (*volatile d)(uint32_t, uint32_t, uint32_t) = due;
    T(avg(10, 20) == 15, "1. average(10, 20) is 15");
    T(avg(200, 100) == 150, "1. average(200, 100) is 150 (it gave %d)", avg(200, 100));
    T(all(0xFF) != 0, "2. all_on(0xFF) is true");
    T(all(0x7F) == 0 && all(0x00) == 0, "2. all_on(0x7F) and all_on(0x00) are false");
    T(d(1000, 500, 480) && !d(900, 500, 480), "3. due: 500 samples after then, a 480-sample wait is over; 400 after, it isn't");
    T(d(5, 4294967290u, 10), "3. across the wrap: then = 4294967290, now = 5 is 11 samples later: over");
    T(!d(4294967295u, 4294967290u, 10), "3. just before the wrap: then = 4294967290, now = 4294967295 is only 5 later: not yet");`);

export const deepLessons1 = [
  // ------------------------------------------------------------------ 10
  {
    id: 'pointers', title: 'pointers without fear', minutes: 22, bench: 'lab',
    chapter: 'firmware grade', chapterNote: 'pointers, memory, bits, fixed point, interrupts, and finding your own bugs',
    blurb: 'pointer arithmetic, const, pointers to pointers, a table of functions, and three classic bugs caught by guard words',
    steps: [
      {
        say: `<p>You have used pointers already: <code>float *out</code> in render, <code>struct voice *v</code> with its arrow.
          This chapter makes them ordinary. One rule carries almost all of it:</p>
          <p><b>A pointer is an address, and it knows the size of what it points at.</b></p>
          <p>So <code>p + 1</code> is not "one byte further". It is "one whole <i>thing</i> further": 4 bytes on for a float.
          That is why <code>p[2]</code> works at all: it is only another way to write <code>*(p + 2)</code>.
          <code>*</code> in front of a pointer means "the thing at this address".</p>
          <p>An array's name, used as a value, turns into the address of its first element. People call that
          <b>decay</b>: <code>float *p = block;</code> needs no <code>&amp;</code>.</p>
          <p>This chapter has a new bench, <b>the lab</b>. A program talks to it by printing a line that starts with
          <code>@val</code>, then a name, then a number: it shows up as a reading.</p>`,
        task: `Run it. Then add an array <code>int16_t samples[4]</code>, a pointer <code>q</code> to it, and print how far <code>q + 1</code> moves as <code>@val int16_step</code>.`,
        code: STEP_START,
        check: r => ran(r) || (r.vals.float_step !== 4 ? 'Keep the float_step line: it should read 4.' : r.vals.int16_step === 2 ? true
          : r.vals.int16_step === undefined ? 'Print a second reading: printf("@val int16_step %d bytes\\n", ...) with q in place of p.' : `int16_step reads ${r.vals.int16_step}: an int16_t is 2 bytes, so q + 1 should move 2.`),
        hints: ['int16_t samples[4] = { 100, 200, 300, 400 }; then int16_t *q = samples;', 'Copy the @val line, rename it int16_step, and write q where it says p (both times).'],
        solution: STEP_DONE,
      },
      {
        say: `<p>Walking a block with a pointer is the oldest idiom in C, and the one every DSP library is written in.
          Instead of counting <code>i</code>, you move the pointers themselves until one reaches the end:</p>
          <pre>const float *end = src + n;\nwhile (src &lt; end) {\n    *dst += g * *src;\n    dst++;\n    src++;\n}</pre>
          <p><code>src + n</code> is the address just past the last sample. C lets you <i>hold</i> that address and compare
          with it. Reading what is there is the bug.</p>
          <p><code>const float *src</code> is a promise: "through this pointer I only read". clang refuses to compile a
          write through it. Read such types from right to left: Sleepcousonique's
          <code>const float *const in[]</code> is "an array of constant pointers to constant floats": the place may
          neither repoint an inlet nor write into it.</p>
          <p>From here on, most steps end in a <b>test</b>: C that Wirewood adds after yours. It calls your function
          and prints what it found on the bench. This one also puts a <b>guard word</b> on each side of
          <code>dst</code>, to see whether you stayed inside.</p>`,
        task: `Finish <code>mix_into</code> with a pointer walk: no <code>[i]</code> needed.`,
        code: MIX_START, harness: MIX_TEST,
        check: passed,
        hints: ['The loop is in the story on the left: while (src < end) { ... }', 'Inside it: *dst += g * *src; then dst++; and src++;'],
        solution: MIX_DONE,
      },
      {
        say: `<p>A pointer is a variable too, so it has an address of its own. A pointer to a pointer is written with two stars:</p>
          <pre>float **a      // the address of a float pointer\n*a             // that pointer itself\n**a            // the float it points at</pre>
          <p>Why would you want one? So a function can change <i>where a pointer points</i>. The firmware has one block being
          played and one being filled. When the fill is done they trade places. Copying 96 floats would move 384 bytes.
          Swapping the two pointers moves 8.</p>`,
        task: `Write <code>swap_blocks</code>: after it, <code>*a</code> holds what <code>*b</code> held, and the other way round.`,
        code: SWAP_START, harness: SWAP_TEST,
        check: passed,
        hints: ['You need a third pointer to hold one of them for a moment: float *keep = *a;', '*a = *b; then *b = keep;'],
        solution: SWAP_DONE,
      },
      {
        say: `<p>Functions have addresses too. A <b>function pointer</b> holds one, and calling through it runs whichever
          function it points at:</p>
          <pre>typedef float (*shape_fn)(float);\nshape_fn f = shape_clip;\nf(0.8f);                // runs shape_clip</pre>
          <p>Put several in an array and you have a <b>table of modes</b>: the mode number picks the function, with no
          chain of <code>if</code>s. This is how Sleepcousonique knows forty-odd places: every row of its
          <code>SCQ_PLACES</code> table ends in the function that runs that place (<code>run_vca</code>,
          <code>run_sine</code>).</p>
          <p><code>sizeof MODES / sizeof MODES[0]</code> is the size of the whole array divided by the size of one entry:
          how many entries there are. Add a row and the count follows by itself.</p>
          <p>The one danger: a mode number from outside (a fader, a MIDI byte) that isn't in the table.
          <code>MODES[7]</code> would read whatever lies past the array and <i>jump to it</i>.</p>`,
        task: `Write <code>shape_fold</code>, add it to the table as mode 2, and make <code>shape</code> call through the table, safely.`,
        code: MODES_START, harness: MODES_TEST,
        check: passed,
        hints: ['Fold: return x > 0.5f ? 1.0f - x : (x < -0.5f ? -1.0f - x : x);', 'In shape: if (mode < 0 || mode >= MODE_COUNT) mode = 0;', 'Then: return MODES[mode](x);'],
        solution: MODES_DONE,
      },
      {
        say: `<h3>a bug hunt</h3>
          <p>Three functions, three of the bugs every C programmer has written:</p>
          <ul><li><b>off by one</b>: a loop that takes one step too many, and writes past the end of its block;</li>
          <li><b>uninitialised</b>: something used before anything was put in it. Memory is not empty when you get it:
          it holds whatever was there last;</li>
          <li><b>dangling</b>: a pointer to memory that no longer belongs to you, like a local of a function that has returned.</li></ul>
          <p>On the Mac, clang can hunt these for you: built with <code>-fsanitize=address,undefined</code> it surrounds every
          array with poisoned memory and checks every read and write. The chip has no room for that, so firmware uses the
          cheap version of the same idea, and so does this step's test: a <b>guard word</b> (here <code>0xC0FFEE00</code>)
          placed right after a block. If it has changed, somebody wrote past the end. Zephyr guards each thread's stack the
          same way (<code>CONFIG_STACK_SENTINEL</code>).</p>`,
        task: `Run it and read what the test caught. Then fix all three functions.`,
        code: HUNT_START, harness: HUNT_TEST,
        check: passed,
        hints: ['1: block[n] is not yours. The last sample is block[n - 1].', '2: nothing ever sets v->phase.', '3: zeros lives on the stack and dies when silence returns. One word in front of it makes it live for ever.', 'static float zeros[96];'],
        solution: HUNT_DONE,
      },
      {
        quiz: { q: 'Inside <code>void fill(float block[96])</code>, what is <code>sizeof(block)</code> on the SP-1?',
          options: ['384: ninety-six floats of 4 bytes', '4: a parameter written as an array is really a pointer, and the SP-1\'s addresses are 32 bits', '96: the number of elements'], answer: 1,
          why: 'Yes. The array decayed on its way in: the function only received an address. That is why every block function takes its length as a second parameter, and why the sizeof-divided-by-sizeof count only works where the real array is in sight.',
          wrong: { 0: 'That is what it would be where the array was made. Inside the function only the address arrived.', 2: 'sizeof counts bytes, never elements, and here it only sees a pointer.' } },
      },
    ],
    outro: `Addresses, sizes, const, tables of functions, and guard words for the day you get it wrong. Open <code>engine/scq_places.c</code> in Sleepcousonique: you can now read every line of a place's signature.`,
  },

  // ------------------------------------------------------------------ 11
  {
    id: 'memory', title: 'where memory lives', minutes: 22, bench: 'lab',
    blurb: '.text, .rodata, .data, .bss and the stack on the real chip: read the sections, then shrink them',
    steps: [
      {
        chip: true,
        say: `<p>The SP-1 has two kinds of memory. <b>Flash</b> keeps the firmware with the power off (about 800 KB for
          yours). <b>RAM</b> is what the running program works in: 256 KB, and that is all there will ever be.</p>
          <p>When C is compiled, everything you wrote is sorted into <b>sections</b>:</p>
          <table><tr><th>section</th><th>what goes there</th><th>costs</th></tr>
          <tr><td><code>.text</code></td><td>the code itself</td><td>flash</td></tr>
          <tr><td><code>.rodata</code></td><td><code>const</code> tables, text in quotes</td><td>flash</td></tr>
          <tr><td><code>.data</code></td><td>variables with a starting value</td><td>RAM, and flash for the starting values</td></tr>
          <tr><td><code>.bss</code></td><td>variables that start at zero</td><td>RAM only</td></tr></table>
          <p>Locals are in none of them: they live on the <b>stack</b>, which grows and shrinks as functions are called.</p>
          <p>From this step the lab compiles your code a second way: with <code>arm-none-eabi-gcc</code>, for the SP-1's own
          Cortex-M4F. The numbers on the right are the real ones.</p>
          <p><code>static</code> in front of a global means "only this file can see it". Write it by habit: it is also
          what lets this listing show the variable (a global without it is only given its place later, by the linker).</p>`,
        task: `Run it and find each variable in the table. Then make the delay a whole second long (48000 samples) and watch what that costs.`,
        code: MEM_START,
        check: r => chip(r) || (r.chip.sections.bss >= 192000 && r.chip.sections.bss < 200000 ? true
          : `.bss is ${r.chip.sections.bss.toLocaleString('en')} bytes. A second of floats is 48000 x 4 = 192,000: change the number after #define DELAY.`),
        hints: ['#define DELAY 48000'],
        solution: MEM_DONE,
      },
      {
        chip: true,
        say: `<p>One second of float delay: 192,000 bytes, three quarters of all the RAM there is. Keep that picture.</p>
          <p>Now a table that never changes: an octave of note frequencies. As written it lands in <code>.data</code>, the
          most expensive section: 48 bytes of RAM, <i>plus</i> 48 bytes of flash holding the starting values, plus a copy
          from one to the other at every boot. All for numbers nobody will ever write to.</p>
          <p><code>const</code> is the promise "this never changes". The compiler then leaves the table in flash
          (<code>.rodata</code>) and the RAM is free again.</p>`,
        task: `Move the table out of RAM: make it <code>static const</code>. <code>.data</code> should drop to 0.`,
        code: RODATA_START,
        check: r => chip(r) || (r.chip.sections.data === 0 && r.chip.sections.rodata >= 48 ? true
          : r.chip.sections.data ? `.data is still ${r.chip.sections.data} bytes: the table needs const in front of float.` : 'The table has gone missing: keep all 12 numbers.'),
        hints: ['static const float notes[12] = {'],
        solution: RODATA_DONE,
      },
      {
        chip: true, harness: STACK_TEST,
        say: `<h3>a bug hunt: fine on the Mac, dead on the SP-1</h3>
          <p>This function passes its test. Run it and look at the bench: next to its name is how much <b>stack</b> it takes
          the moment it is called.</p>
          <p>On your Mac a thread's stack is 8 megabytes. In Sleepcousonique's firmware the audio thread's is
          <b>4096 bytes</b> (<code>K_THREAD_STACK_DEFINE(audio_stack, 4096)</code>). A function that asks for more
          simply writes over whatever lies below the stack. Nothing complains. Some other variable changes, and the crash
          comes later, somewhere unrelated.</p>
          <p>The way to see it coming is the first line of the function's assembly: <code>sub sp, #…</code> is the stack
          pointer being moved down by that many bytes.</p>`,
        task: `Get <code>reverse</code>'s stack under 256 bytes, without changing what it does.`,
        code: STACK_START,
        check: r => { const p = passed(r); if (p !== true) return p; if (!r.chip) return 'The chip\'s compiler didn\'t answer.'; const f = r.chip.fn('reverse');
          return !f ? 'Keep the function called reverse.' : f.frame <= 256 ? true : `reverse still takes ${f.frame.toLocaleString('en')} bytes of stack, and the audio thread has 4096 in all.`; },
        hints: ['The 4800 floats have to live somewhere that isn\'t the stack.', 'static float scratch[4800]; puts them in .bss, where the linker counts them before the firmware ever runs.', 'Even better, if you want a challenge: swap the ends towards the middle with two pointers, and no scratch is needed at all.'],
        solution: STACK_DONE,
      },
      {
        harness: POOL_TEST,
        say: `<p>What about <code>malloc</code>, C's way to ask for memory while running? In the audio path, firmware doesn't
          use it. Three reasons: you can't say how long it takes, after hours of asking and giving back the free space is
          in crumbs too small to use, and when it fails it fails in the middle of a song.</p>
          <p>The firmware-grade answer is a <b>pool</b> (also called an arena, or a bump allocator): one static array, set
          aside before the music starts, and a counter of how much is handed out. Taking memory is adding to the counter.
          Nothing is ever freed one piece at a time: when a new dream loads, the counter goes back to 0. Sleepcousonique's
          engine has exactly this, a function called <code>pool_take</code>, and the editor shows you how full it is.</p>
          <p>Two details make it correct:</p>
          <ul><li><b>Alignment.</b> A float must start at an address that is a multiple of 4. So every request is rounded
          up: <code>(bytes + 3u) &amp; ~3u</code> (the next lesson takes that line apart).</li>
          <li><b>The "does it fit" test.</b> <code>used + bytes &gt; POOL_BYTES</code> looks right and breaks when bytes is huge:
          the sum wraps past 4294967295 and comes out small. Ask it the other way round:
          <code>bytes &gt; POOL_BYTES - used</code>.</li></ul>`,
        task: `Write <code>pool_take</code> and <code>pool_reset</code>.`,
        code: POOL_START,
        check: passed,
        hints: ['First: if (bytes > POOL_BYTES - used) return 0;', 'Round up: bytes = (bytes + 3u) & ~3u; and ask "does it fit" once more.', 'The piece is at (uint8_t *)pool + used. Remember it, add bytes to used, give it back.', 'pool_reset is one line: used = 0;'],
        solution: POOL_DONE,
      },
      {
        chip: true, harness: VOICES_TEST,
        say: `<p>Sixty-four voices. Each one is this struct, and the compiler has quietly made it bigger than the sum of its
          fields. A <code>float</code> must start on a multiple of 4 and a <code>double</code> on a multiple of 8, so
          after each lone <code>uint8_t</code> the compiler leaves <b>padding</b>: bytes that hold nothing.</p>
          <p>Three ways to shrink a struct, all free at run time:</p>
          <ul><li><b>Order the fields from biggest to smallest.</b> The small ones then pack together at the end.</li>
          <li><b>Pick the smallest type that holds the range.</b> A count up to 60000 fits a <code>uint16_t</code> (0 to 65535).</li>
          <li><b>No <code>double</code>.</b> A float is plenty for a frequency, and (next lessons) the SP-1 can't even
          do double arithmetic in hardware.</li></ul>`,
        task: `The 64 voices take 2048 bytes of <code>.bss</code>. Get them to 1024 or less: same fields, same ranges.`,
        code: VOICES_START,
        check: r => { const p = passed(r); if (p !== true) return p; if (!r.chip) return 'The chip\'s compiler didn\'t answer.';
          return r.chip.sections.bss <= 1024 ? true : `.bss is ${r.chip.sections.bss} bytes, so one voice is ${r.chip.sections.bss / 64}. It can be 16: floats first, then the uint16_t, then the three bytes.`; },
        hints: ['double freq becomes float freq; int age becomes uint16_t age.', 'Order: float phase, float freq, uint16_t age, then the three uint8_t fields.'],
        solution: VOICES_DONE,
      },
      {
        quiz: { q: 'You want a two-second stereo echo on the SP-1. In floats that is 2 x 96000 x 4 = 768,000 bytes. The chip has 262,144 bytes of RAM. What does a firmware writer do?',
          options: ['malloc it when the dream loads, and see', 'put the delay line in flash: there is more of it',
            'shrink the need until it fits, then reserve it statically: 16-bit samples halve it, mono halves it again, a shorter line or half the sample rate does the rest'], answer: 2,
          why: 'Yes. The budget is fixed, so the design bends: int16_t storage, one channel, a shorter time. And because it is a static array, a version that doesn\'t fit fails when you build it, not on stage.',
          wrong: { 0: 'malloc can\'t find memory the chip doesn\'t have. It would give back 0, in the middle of loading a dream.', 1: 'Flash can\'t be written a sample at a time: it is erased a whole 4096-byte page at once, slowly, and each page wears out after some ten thousand erases.' } },
      },
    ],
    outro: `You can now say where every variable of a firmware lives and what it costs. Sleepcousonique's README lists its build output: <code>build/zephyr/sleepcousonique-sp1.map</code> is this same table for the whole firmware, one line for every function and variable.`,
  },

  // ------------------------------------------------------------------ 12
  {
    id: 'bits', title: 'bits and registers', minutes: 24, bench: 'lab',
    blurb: 'masks and shifts, fields inside a word, volatile, the nRF52840\'s real GPIO registers, and three bugs of width',
    steps: [
      {
        harness: LED_TEST,
        say: `<p>Hardware is switched one <b>bit</b> at a time, but C only moves whole numbers. So you need four moves, and
          you'll use them for the rest of your life. With <code>n</code> the number of the bit (0 is the lowest):</p>
          <table><tr><th>to</th><th>write</th><th>how it works</th></tr>
          <tr><td>set bit n</td><td><code>x | (1u &lt;&lt; n)</code></td><td>OR: a 1 forces that bit to 1</td></tr>
          <tr><td>clear bit n</td><td><code>x &amp; ~(1u &lt;&lt; n)</code></td><td>AND with everything-but: a 0 forces that bit to 0</td></tr>
          <tr><td>flip bit n</td><td><code>x ^ (1u &lt;&lt; n)</code></td><td>XOR: a 1 flips that bit</td></tr>
          <tr><td>read bit n</td><td><code>(x &gt;&gt; n) &amp; 1</code></td><td>slide it down to the bottom, keep only that</td></tr></table>
          <p><code>1u &lt;&lt; n</code> is a 1 slid n places to the left: a number with only bit n set, called a <b>mask</b>.
          The <code>u</code> says "unsigned": always write it when you shift. <code>~</code> flips every bit.</p>
          <p>Numbers that are really bit patterns are written in <b>hex</b>: <code>0xA5</code>. Each hex digit is exactly
          four bits, so <code>A5</code> is <code>1010 0101</code>.</p>`,
        task: `Fill in the four functions. The bench draws the byte bit by bit.`,
        code: LED_START,
        check: passed,
        hints: ['The four expressions are in the table: put leds where it says x.', 'led_on: return leds | (1u << n);'],
        solution: LED_DONE,
      },
      {
        harness: CNF_TEST,
        say: `<p>A register often packs several small numbers into one 32-bit word. Each is a <b>field</b>: it has a position
          (how far it is shifted up) and a width. Here is the real word that configures one pin of your SP-1's chip,
          <code>PIN_CNF[n]</code>:</p>
          <table><tr><th>field</th><th>bits</th><th>values</th></tr>
          <tr><td>DIR</td><td>0</td><td>0 input, 1 output</td></tr>
          <tr><td>INPUT</td><td>1</td><td>0 connect the input buffer, 1 disconnect</td></tr>
          <tr><td>PULL</td><td>2 and 3</td><td>0 none, 1 pull down, 3 pull up</td></tr></table>
          <p>Three moves again:</p>
          <ul><li><b>build</b>: shift each value to its position and OR them together;</li>
          <li><b>read</b> a field: AND with its mask, shift down: <code>(cnf &amp; MSK) &gt;&gt; POS</code>;</li>
          <li><b>change</b> one field: clear it with <code>&amp; ~MSK</code>, then OR the new value in, masked so it can't spill:
          <code>(cnf &amp; ~MSK) | ((v &lt;&lt; POS) &amp; MSK)</code>.</li></ul>
          <p>The •• button sits on P0.27, with a pull-up, and reads low when pressed. Its configuration is DIR 0, INPUT 0, PULL 3.</p>`,
        task: `Write <code>pin_cnf</code>, <code>pull_of</code> and <code>with_pull</code>.`,
        code: CNF_START,
        check: passed,
        hints: ['pin_cnf: return (dir << GPIO_PIN_CNF_DIR_Pos) | (input << GPIO_PIN_CNF_INPUT_Pos) | (pull << GPIO_PIN_CNF_PULL_Pos);', 'pull_of: return (cnf & GPIO_PIN_CNF_PULL_Msk) >> GPIO_PIN_CNF_PULL_Pos;', 'with_pull: return (cnf & ~GPIO_PIN_CNF_PULL_Msk) | ((pull << GPIO_PIN_CNF_PULL_Pos) & GPIO_PIN_CNF_PULL_Msk);'],
        solution: CNF_DONE,
      },
      {
        harness: GPIO_TEST,
        say: `<p>Where <i>is</i> a register? At a fixed address. On the nRF52840, port 0's block of GPIO registers starts at
          <code>0x50000000</code>, and the datasheet gives each register's distance from there: <code>OUT</code> at
          <code>0x504</code>, <code>IN</code> at <code>0x510</code>, <code>PIN_CNF[0]</code> at <code>0x700</code>.</p>
          <p>The classic trick: describe the block as a <b>struct</b> whose fields fall on exactly those distances, then
          point a struct pointer at the address. After that, <code>NRF_P0-&gt;OUT</code> <i>is</i> the register. That is
          what a <b>memory-mapped register</b> means, and how every vendor header is written.</p>
          <p>The gaps where the chip has nothing are filled with arrays called RESERVED. Each <code>uint32_t</code> is 4
          bytes, so a gap of 0x504 bytes is 0x504 / 4 words.</p>
          <p><code>volatile</code> tells the compiler: this memory changes by itself and reacts to being touched, so do
          every read and every write exactly as written. Next step shows what happens without it.</p>`,
        task: `Give the two RESERVED arrays their right sizes, so every register lands on its datasheet address.`,
        code: GPIO_START,
        check: passed,
        hints: ['0x504 is 1284 in decimal. 1284 / 4 = 321 words before OUT.', 'After DETECTMODE (at 0x524) the next free address is 0x528. From there to 0x700 is 0x1D8 = 472 bytes: 118 words.'],
        solution: GPIO_DONE,
      },
      {
        chip: true,
        say: `<h3>a bug hunt, in assembly</h3>
          <p>This function waits for the •• button. It is correct C, and on the chip it hangs for ever, even when you
          press the button. Run it and read the assembly on the bench.</p>
          <p>The compiler reasoned: "nothing in this loop writes <code>*in_reg</code>, so it can't change. I'll read it
          once, before the loop." For ordinary memory that is a fine optimisation. For a register it is a disaster:
          the pin changes because a <i>finger</i> moved.</p>
          <p>Look for <code>ldr</code> (load: read memory into a register of the processor). There is one, above the loop.
          The loop itself, the lit lines, only counts.</p>`,
        task: `One word fixes it. Make the loop read the register on every pass: the lit lines must contain an <code>ldr</code>.`,
        code: VOL_START,
        check: r => { const c = chip(r); if (c) return c; const f = r.chip.fn('wait_for_press');
          if (!f) return 'Keep the function called wait_for_press.';
          if (!f.loops.length) return 'There is no loop left in the assembly: keep the while.';
          return f.loops.some(l => l.loads > 0) ? true : 'The loop still never reads the register. The pointer needs to point at a volatile uint32_t.'; },
        hints: ['The parameter: volatile uint32_t *in_reg'],
        solution: VOL_DONE,
      },
      {
        harness: PORT_TEST,
        say: `<p>Now drive a pin. The obvious way is the set-bit move on <code>OUT</code>: <code>P0-&gt;OUT |= 1u &lt;&lt; pin</code>.
          On the chip that is three steps: load OUT, OR the bit in, store OUT back. Called <b>read-modify-write</b>.</p>
          <p>Suppose an interrupt fires between the load and the store, and switches a <i>different</i> pin. Your store then
          writes the old value back over its change. A light flickers once a week and nobody can find out why.</p>
          <p>The nRF52840 gives a way out that needs no reading at all: write a 1 to a bit of <code>OUTSET</code> and that
          pin goes high; write a 1 to <code>OUTCLR</code> and it goes low. Zeros do nothing. One store, nothing to lose.</p>
          <p>The test plays the chip: after each call it applies OUTSET and OUTCLR to OUT, as the hardware would, and it
          notices if OUT itself was written.</p>`,
        task: `Rewrite <code>pin_write</code> with OUTSET and OUTCLR, and write <code>dots_pressed</code> (bit 27 of <code>IN</code>, low when pressed).`,
        code: PORT_START,
        check: passed,
        hints: ['if (level) P0->OUTSET = 1u << pin; else P0->OUTCLR = 1u << pin;', 'dots_pressed: return (P0->IN & (1u << 27)) == 0;'],
        solution: PORT_DONE,
      },
      {
        harness: WIDTH_TEST,
        say: `<h3>a bug hunt: how wide is that number?</h3>
          <p>Three rules about width that C never tells you out loud:</p>
          <ul><li><b>Small types are widened before any arithmetic.</b> A <code>uint8_t</code> or <code>int16_t</code>
          becomes an <code>int</code> first. The sum of two bytes is worked out in 32 bits and is correct. It only goes wrong
          when you squeeze it back into a byte too early.</li>
          <li><b>That goes for <code>~</code> as well.</b> <code>~leds</code> flips 32 bits, not 8: for 0xFF it gives
          0xFFFFFF00, which is not 0.</li>
          <li><b>Unsigned numbers wrap, and their differences survive it.</b> A <code>uint32_t</code> counting samples at
          48 kHz wraps to 0 after 4294967296 / 48000 = 89,478 seconds: just under 25 hours. A firmware that compares
          <code>now &gt;= then + period</code> works for a day, then misbehaves once. <code>now - then &gt;= period</code>
          is always right, because the subtraction wraps the same way the counter did. Your firmware's log does exactly
          this: its header says positions are "compared by difference, so the wrap at 4 GB is harmless".</li></ul>`,
        task: `Each function has one bug of width. Run it, read the test, fix all three.`,
        code: WIDTH_START,
        check: passed,
        hints: ['1: 200 + 100 = 300 doesn\'t fit in the uint8_t called sum. Don\'t store it there: return (a + b) / 2;', '2: compare with the byte itself: return leds == 0xFF;', '3: return now - then >= period;'],
        solution: WIDTH_DONE,
      },
      {
        quiz: { q: 'C has <b>bit-fields</b>: <code>struct { uint32_t dir : 1; uint32_t input : 1; uint32_t pull : 2; }</code> names each field and the compiler does the shifting. Yet Nordic\'s header for your chip uses <code>_Pos</code> and <code>_Msk</code> numbers and plain shifts. Why?',
          options: ['bit-fields are slower', 'with masks you say exactly which bits, on every compiler, and you can build a whole value and write the register once; the layout of bit-fields is up to each compiler, and every field you set is a separate read-modify-write of the register', 'bit-fields can\'t be 2 bits wide'], answer: 1,
          why: 'Yes: a register\'s layout is fixed by the silicon, so the code must fix it too. And writing a register is an event the hardware sees, so you want to choose when it happens, once. Bit-fields are fine for your own structs in RAM (they would shrink that voice struct further).',
          wrong: { 0: 'They compile to the same shifts and masks. The trouble is who decides the layout, and how many times the register is written.', 2: 'They can be any width. That isn\'t the reason.' } },
      },
    ],
    outro: `Set, clear, flip, read; fields; registers at fixed addresses; volatile; and widths. In Sleepcousonique's firmware, <code>sp1_board.h</code> is a page of exactly these: <code>SP1_FNC_PORT NRF_P0</code>, <code>SP1_FNC_PIN 27u</code>.`,
  },
];
