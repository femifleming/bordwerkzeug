// module/dream.c from Orca Seaflake for Teletype (~/orcastuffnew/orca-seaflake-teletype), copied as it is.
export default String.raw`// The screensaver: a dream from femishonuga.com/dd.html, 2024-10-08.
//
//   The above-ground train flies over crystal clear waters in a valley
//   between dark umber mountains and low fog, as the sky dims.
//
// Seen from the side: two ranges of mountains (the far one paler in the haze,
// the near one dark umber), low fog along the valley floor, and clear water
// below that mirrors all of it. Now and then the train crosses over the water,
// its windows lit and reflected. Over one pass of four minutes the sky dims
// from dusk to night and the first stars come out. Everything drifts, and each
// pass is a different valley, so nothing stays lit in one place (OLEDs burn
// in). Drawn one 8-pixel band at a time, integers only.

#include "dream.h"

#include <string.h>

#define W 128
#define H 64
#define T 240000UL     // one pass, ms
#define SHORE 40       // the waterline: the row where the mirror is
#define TRAIN_LEN 46
#define TRAIN_Y 33     // the bottom of the train
#define TRAIN_EVERY 40000UL
#define TRAIN_CROSS 16000UL

static uint32_t hash(uint32_t a, uint32_t b, uint32_t c) {
    uint32_t h = a * 0x9E3779B1u ^ (b + 0x7F4A7C15u) * 0x85EBCA77u ^ (c + 0x165667B1u) * 0xC2B2AE3Du;
    h ^= h >> 15;
    h *= 0x2C1B3C6Du;
    h ^= h >> 12;
    h *= 0x297A2D39u;
    h ^= h >> 15;
    return h;
}

// smooth value noise: x in 1/256ths, a value 0..range
static int32_t noise(uint32_t seed, int32_t x, int32_t range) {
    const int32_t i = x >> 8, f = x & 255;
    const int32_t a = (int32_t)(hash(seed, (uint32_t)i, 0) % (uint32_t)range);
    const int32_t b = (int32_t)(hash(seed, (uint32_t)(i + 1), 0) % (uint32_t)range);
    const int32_t s = f * f * (768 - 2 * f) / 65536;   // smoothstep, 0..256
    return a + (b - a) * s / 256;
}

// this frame: where the ridges are, how dim the sky is, where the train is
static uint32_t frame_ms = 0xFFFFFFFF, seed;
static int16_t far_top[W], near_top[W];
static uint8_t dusk;        // 16 at dusk, down to 3 at night
static uint8_t fade;        // 0..16, the fade in and out of each pass
static int32_t train_x;     // its front, or < -1000 when there is none
static uint32_t tms;

static void prepare(uint32_t ms) {
    frame_ms = ms;
    const uint32_t pass = ms / T;
    tms = ms % T;
    seed = hash(pass, 0x5EA, 1);
    dusk = (uint8_t)(16 - tms * 13 / T);
    fade = tms < 6000 ? (uint8_t)(tms * 16 / 6000) : tms > T - 6000 ? (uint8_t)((T - tms) * 16 / 6000) : 16;
    // the far range drifts slowly, the near one faster (we are moving)
    const int32_t far_shift = (int32_t)(tms / 160), near_shift = (int32_t)(tms / 70);
    for (int16_t x = 0; x < W; x++) {
        const int32_t fx = (x + far_shift) * 256 / 22, nx = (x + near_shift) * 256 / 15;
        far_top[x] = (int16_t)(14 + noise(seed, fx, 14) + noise(seed + 7, fx * 3, 4));
        near_top[x] = (int16_t)(24 + noise(seed + 1, nx, 12) + noise(seed + 9, nx * 4, 3));
    }
    // the train: one crossing every 40 seconds, left to right
    const uint32_t tt = (tms + 20000) % TRAIN_EVERY;
    train_x = tt < TRAIN_CROSS ? (int32_t)(tt * (W + TRAIN_LEN + 20) / TRAIN_CROSS) - 10 : -10000;
}

// the train at (x, y): -1 where it isn't, else its brightness
static int8_t train_at(int32_t x, int32_t y) {
    const int32_t back = train_x - TRAIN_LEN;
    if (x < back || x > train_x || y > TRAIN_Y || y < TRAIN_Y - 6) return -1;
    if (y == TRAIN_Y - 6 && (x == back || x == train_x)) return -1;          // rounded ends
    if (y == TRAIN_Y && ((x - back) % 15) < 2) return -1;                   // gaps between the cars
    if (y >= TRAIN_Y - 4 && y <= TRAIN_Y - 3) {
        const int32_t k = (x - back) % 15;
        if (k >= 3 && k <= 12 && (k % 3) != 0) return 11;                    // the lit windows
    }
    if (x == train_x && y == TRAIN_Y - 2) return 15;                          // the headlight
    return 1;                                                                  // the dark body
}

// the scene above the waterline
static uint8_t above(int32_t x, int32_t y) {
    if (x < 0) x = 0;
    if (x >= W) x = W - 1;
    // the sky: lightest at the horizon, dimming as the pass goes on
    int32_t v = y * y * 9 * dusk / (SHORE * SHORE * 16);
    // and stars, once it is dark enough
    if (dusk < 9 && y < 20) {
        const uint32_t h = hash(seed, (uint32_t)(x + (int32_t)(tms / 160)) , (uint32_t)y);
        if (h % 157 == 0) v = (h >> 12) % 3 + 2 + ((tms / 700 + h) % 7 == 0 ? 2 : 0);
    }
    if (y >= far_top[x]) v = 5 * dusk / 16 + 1;            // the far range, pale in the haze
    if (y >= near_top[x]) v = 1;                            // the near range, dark umber
    // low fog along the valley floor, drifting
    if (y >= 27) {
        const int32_t d = noise(seed + 3, (x * 256 + (int32_t)tms * 2) / 18, 6) + noise(seed + 4, (x * 256 + (int32_t)tms * 3) / 7, 3);
        const int32_t fog = (d - 2 - (SHORE - y) / 2) * dusk / 16;
        if (fog > v) v = fog;
    }
    const int8_t tr = train_at(x, y);
    if (tr >= 0) v = tr;
    return (uint8_t)(v < 0 ? 0 : v > 15 ? 15 : v);
}

void dream_band(uint32_t ms, uint8_t line, uint8_t *buf) {
    if (line == 0 || ms != frame_ms) prepare(ms);
    const int16_t y0 = (int16_t)line * 8;
    for (int16_t j = 0; j < 8; j++) {
        const int16_t y = y0 + j;
        uint8_t *row = &buf[j * W];
        if (y <= SHORE) {
            for (int16_t x = 0; x < W; x++) row[x] = (uint8_t)(above(x, y) * fade >> 4);
            continue;
        }
        // the water: the scene mirrored, a little darker, broken by ripples
        const int16_t my = (int16_t)(2 * SHORE - y);
        const int32_t ripple = (int32_t)(hash(seed, (uint32_t)y, tms / 240) % 3) - 1;
        for (int16_t x = 0; x < W; x++) {
            int32_t v = above(x + ripple * ((y - SHORE) / 5 + 1), my);
            v = v * 2 / 3;
            // crystal clear: now and then a glint
            const uint32_t h = hash(seed, (uint32_t)x * 64u + (uint32_t)y, tms / 300);
            if (h % 900 == 0) v += 4;
            row[x] = (uint8_t)((v > 15 ? 15 : v) * fade >> 4);
        }
    }
}
`;
