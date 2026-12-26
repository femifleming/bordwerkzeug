/* watch.h: counts what must not happen on the audio thread.
 * Include it at the top of a plug-in. While the test host is inside process(), every malloc, free, printf
 * and fopen in that file is counted. Outside process() they work as always. */
#pragma once
#include <stdio.h>
#include <stdlib.h>

static int watch_on, watch_calls;
static inline void watch(void) { if (watch_on) watch_calls++; }

#ifndef WATCH_ONLY_COUNT
#define malloc(n)     (watch(), malloc(n))
#define calloc(a, b)  (watch(), calloc(a, b))
#define realloc(p, n) (watch(), realloc(p, n))
#define free(p)       (watch(), free(p))
#define printf(...)   (watch(), printf(__VA_ARGS__))
#define fopen(a, b)   (watch(), fopen(a, b))
#endif
