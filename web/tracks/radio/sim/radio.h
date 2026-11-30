/* radio.h: a pretend radio for the C lessons.
 *
 *   #include "radio.h"
 *
 * Like the KiwiSDR stream Neurosonde reads, it hands you IQ: two numbers for every sample,
 * at SR (48000) samples a second, already tuned so the station sits at 0 Hz.
 *
 *   station_am(n, &i, &q)   an AM broadcast (a C E G E tune), its carrier slowly turning
 *   station_fm(n, &i, &q)   an FM link: 440 Hz for one second, then 660 Hz
 *   alarm_signal(n)         NOAA weather radio hiss, with the 1050 Hz warning tone from 1.0 to 2.0 s
 *
 * n is the sample number: 0, 1, 2... (any n works, in any order: nothing is remembered here).
 */
#ifndef RADIO_H
#define RADIO_H
#include "wirewood.h"

/* noise you can ask for at any sample (a hash, not rand()): roughly -1.7..1.7 */
static inline float radio_noise(long n, unsigned salt)
{
    float s = 0;
    for (unsigned k = 0; k < 4; k++) {
        uint32_t h = (uint32_t)(n * 4 + k) ^ (salt * 0x9E3779B1u);
        h *= 0x85EBCA6Bu; h ^= h >> 13; h *= 0xC2B2AE35u; h ^= h >> 16;
        s += (float)h / 4294967296.0f;
    }
    return (s - 2.0f) * 1.7320508f;
}

/* the AM tune: C E G E, a quarter second each, round and round (phase in turns, no clicks) */
static inline double radio_melody(double t)
{
    static const double f[4] = { 523.25, 659.26, 783.99, 659.26 };
    const double per = (f[0] + f[1] + f[2] + f[3]) * 0.25;
    double k = floor(t / 1.0), r = t - k;
    int j = (int)(r / 0.25); if (j > 3) j = 3;
    double p = k * per;
    for (int x = 0; x < j; x++) p += f[x] * 0.25;
    p += f[j] * (r - j * 0.25);
    return p - floor(p);
}

static inline void station_am(long n, float *i, float *q)
{
    double t = (double)n / SR;
    double m = sin(2 * M_PI * radio_melody(t));
    double a = 0.5 * (1 + 0.6 * m);
    double th = 2 * M_PI * (2.0 * t + 0.3);            /* the carrier is 2 Hz off: the arrow turns */
    *i = (float)(a * cos(th)) + 0.004f * radio_noise(n, 1);
    *q = (float)(a * sin(th)) + 0.004f * radio_noise(n, 2);
}

static inline void station_fm(long n, float *i, float *q)
{
    double t = (double)n / SR, fm = t < 1.0 ? 440.0 : 660.0, u = t < 1.0 ? t : t - 1.0;
    double turns = 2500.0 * (1 - cos(2 * M_PI * fm * u)) / (2 * M_PI * fm);   /* 2.5 kHz deviation */
    *i = (float)(0.4 * cos(2 * M_PI * turns)) + 0.004f * radio_noise(n, 3);
    *q = (float)(0.4 * sin(2 * M_PI * turns)) + 0.004f * radio_noise(n, 4);
}

static inline float alarm_signal(long n)
{
    double t = (double)n / SR;
    float x = 0.05f * radio_noise(n, 5);
    if (t >= 1.0 && t < 2.0) x += (float)(0.4 * sin(2 * M_PI * 1050.0 * t));
    return x;
}
#endif
