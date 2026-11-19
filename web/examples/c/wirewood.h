/* wirewood.h: a little help for C lessons.
 *
 *   #include "wirewood.h"
 *
 * In a sound lesson you write one function and Wirewood plays what it makes:
 *
 *   float sound(long n)          // n = which sample (48000 of them every second); give back -1..1
 *
 * or, to fill a whole block at once (how real audio code like the SP-1's works):
 *
 *   #define USE_RENDER           // (before the #include)
 *   void render(float *out, long frames)
 */
#ifndef WIREWOOD_H
#define WIREWOOD_H
#include <stdio.h>
#include <stdlib.h>
#include <stdint.h>
#include <string.h>
#include <math.h>

#define SR 48000                         /* samples every second */
#ifndef PI
#define PI 3.14159265358979f
#endif

/* MIDI note number -> frequency in Hz (69 is the A above middle C, 440 Hz) */
static inline float mtof(float note) { return 440.0f * powf(2.0f, (note - 69.0f) / 12.0f); }
/* keep x between lo and hi */
static inline float clampf(float x, float lo, float hi) { return x < lo ? lo : (x > hi ? hi : x); }
/* a random number from 0 to 1 */
static inline float rnd(void) { return (float)rand() / (float)RAND_MAX; }

#ifdef WW_AUDIO
#ifndef WW_SECONDS
#define WW_SECONDS 2
#endif
#ifdef USE_RENDER
void render(float *out, long frames);
#else
float sound(long n);
#endif
static void ww_put16(FILE *f, unsigned v) { fputc(v & 255, f); fputc((v >> 8) & 255, f); }
static void ww_put32(FILE *f, unsigned long v) { ww_put16(f, (unsigned)(v & 65535)); ww_put16(f, (unsigned)(v >> 16)); }
int main(int argc, char **argv)
{
    long frames = (long)(WW_SECONDS * SR);
    float *buf = (float *)calloc((size_t)frames, sizeof(float));
#ifdef USE_RENDER
    for (long at = 0; at < frames; at += 96) render(buf + at, frames - at < 96 ? frames - at : 96);   /* 96 at a time, like the SP-1 */
#else
    for (long n = 0; n < frames; n++) buf[n] = sound(n);
#endif
    FILE *f = fopen(argc > 1 ? argv[1] : "out.wav", "wb");
    if (!f) return 1;
    fwrite("RIFF", 1, 4, f); ww_put32(f, 36 + (unsigned long)frames * 2); fwrite("WAVEfmt ", 1, 8, f);
    ww_put32(f, 16); ww_put16(f, 1); ww_put16(f, 1); ww_put32(f, SR); ww_put32(f, SR * 2); ww_put16(f, 2); ww_put16(f, 16);
    fwrite("data", 1, 4, f); ww_put32(f, (unsigned long)frames * 2);
    int clipped = 0;
    for (long n = 0; n < frames; n++) {
        float x = buf[n];
        if (x != x) x = 0;                               /* not a number: silence */
        if (x > 1 || x < -1) { clipped++; x = x > 1 ? 1 : -1; }
        ww_put16(f, (unsigned)(int16_t)(x * 32767));
    }
    fclose(f);
    if (clipped) fprintf(stderr, "%d samples were louder than 1 and got clipped\n", clipped);
    free(buf);
    return 0;
}
#endif
#endif
