/* host.h: a small test host. It does to a plug-in what a DAW does, in the same order and through the same structs.
 * A real host opens the .clap file (dlopen, or LoadLibrary on Windows) and looks up the name clap_entry. Here host
 * and plug-in are compiled into one program, so the host simply uses the name.
 *
 *   h_make()                 factory, create_plugin, init                 h_drop(p)   destroy
 *   h_on(p, rate, max)       activate, start_processing                   h_off(p)    stop_processing, deactivate
 *   h_run(p, in, out, ...)   a stretch of sound cut into blocks, each with the events that fall in it
 *   h_param h_note           events at a sample of the whole stretch (not of a block)
 * After h_run: h_right, h_outs (events the plug-in sent), h_slept, and h_fault: the first thing it did wrong. */
#pragma once
#include <clap/clap.h>
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#define WATCH_ONLY_COUNT
#include "watch.h"

#define H_BLOCK 8192            /* the biggest block this host ever gives */
#define H_LEN   400000          /* the longest stretch */
#define H_EMPTY 1234.5f         /* what lies in an output buffer before the plug-in writes there */

typedef union {
    clap_event_header_t header;
    clap_event_note_t note;
    clap_event_param_value_t param;
} HAny;
typedef struct { long at; HAny e; } HEvent;

static HAny h_ins[1024], h_outs[1024];
static uint32_t h_nin, h_nout;
static float h_right[H_LEN];
static char h_fault[200];
static long h_slept;            /* blocks not asked for, because the plug-in said it sleeps */
static int32_t h_status;
static bool h_inplace;          /* give the same memory as input and output, as many hosts do */

#define H_FAULT(...) do { if (!h_fault[0]) snprintf(h_fault, sizeof h_fault, __VA_ARGS__); } while (0)

static uint32_t h_in_size(const clap_input_events_t *l) { (void) l; return h_nin; }
static const clap_event_header_t *h_in_get(const clap_input_events_t *l, uint32_t i)
{
    (void) l;
    if (i >= h_nin) { H_FAULT("it asked for event %u of %u", i, h_nin); return NULL; }
    return &h_ins[i].header;
}
static bool h_push(const clap_output_events_t *l, const clap_event_header_t *e)
{
    (void) l;
    if (h_nout >= 1024 || e->size > sizeof(HAny)) return false;
    memcpy(&h_outs[h_nout++], e, e->size);
    return true;
}
static const clap_input_events_t h_in = { NULL, h_in_size, h_in_get };
static const clap_output_events_t h_out = { NULL, h_push };

static const void *h_host_ext(const clap_host_t *h, const char *id) { (void) h; (void) id; return NULL; }
static void h_host_nop(const clap_host_t *h) { (void) h; }
static const clap_host_t h_host = { CLAP_VERSION_INIT, NULL, "Wirewood test host", "Wirewood", "", "1.0",
                                    h_host_ext, h_host_nop, h_host_nop, h_host_nop };

static HEvent h_param(long at, clap_id id, double value)
{
    HEvent x;
    memset(&x, 0, sizeof x);
    x.at = at;
    x.e.param.header.size = sizeof(clap_event_param_value_t);
    x.e.param.header.type = CLAP_EVENT_PARAM_VALUE;
    x.e.param.param_id = id;
    x.e.param.note_id = x.e.param.port_index = x.e.param.channel = x.e.param.key = -1;
    x.e.param.value = value;
    return x;
}
static HEvent h_note(long at, int type, int key, double velocity, int note_id)
{
    HEvent x;
    memset(&x, 0, sizeof x);
    x.at = at;
    x.e.note.header.size = sizeof(clap_event_note_t);
    x.e.note.header.type = (uint16_t) type;
    x.e.note.note_id = note_id;
    x.e.note.key = (int16_t) key;
    x.e.note.velocity = velocity;
    return x;
}

static const clap_plugin_t *h_make(void)
{
    const clap_plugin_factory_t *f = NULL;
    const clap_plugin_t *p = NULL;
    if (clap_entry.init("/plug-ins/lesson.clap")) f = clap_entry.get_factory(CLAP_PLUGIN_FACTORY_ID);
    if (f && f->get_plugin_count(f) > 0) p = f->create_plugin(f, &h_host, f->get_plugin_descriptor(f, 0)->id);
    if (!p || !p->init(p)) { printf("@test FAIL the host could not make an instance\n"); exit(0); }
    h_fault[0] = 0;
    return p;
}
static bool h_on(const clap_plugin_t *p, double rate, uint32_t max)
{
    bool ok = p->activate(p, rate, 1, max) && p->start_processing(p);
    if (!ok) H_FAULT("activate or start_processing said no at %g Hz", rate);
    return ok;
}
static void h_off(const clap_plugin_t *p) { p->stop_processing(p); p->deactivate(p); }
static void h_drop(const clap_plugin_t *p) { p->destroy(p); }

/* Events must be in time order. in may be NULL (an instrument). Blocks are at most `block` long. */
static void h_run(const clap_plugin_t *p, const float *in, float *out, long frames, uint32_t block,
                  const HEvent *ev, int nev)
{
    static float il[H_BLOCK + 8], ir[H_BLOCK + 8], ol[H_BLOCK + 8], or_[H_BLOCK + 8];
    int e = 0;
    bool asleep = false;
    h_nout = 0;
    h_slept = 0;
    for (long start = 0; start < frames; start += block) {
        uint32_t n = frames - start < (long) block ? (uint32_t) (frames - start) : block;
        for (h_nin = 0; e < nev && ev[e].at < start + (long) n; e++) {
            h_ins[h_nin] = ev[e].e;
            h_ins[h_nin++].header.time = (uint32_t) (ev[e].at - start);
        }
        if (asleep && !h_nin && !in) {
            memset(out + start, 0, n * sizeof *out);
            memset(h_right + start, 0, n * sizeof *out);
            h_slept++;
            continue;
        }
        float *ins[2] = { il, ir }, *outs[2] = { ol, or_ };
        if (h_inplace) { outs[0] = il; outs[1] = ir; }
        for (uint32_t i = 0; i < n + 8; i++) {
            ol[i] = or_[i] = H_EMPTY;
            il[i] = ir[i] = in && i < n ? in[start + i] : H_EMPTY;
        }
        clap_audio_buffer_t ab = { ins, NULL, 2, 0, 0 }, bb = { outs, NULL, 2, 0, 0 };
        clap_process_t pr = { start, n, NULL, in ? &ab : NULL, &bb, in ? 1 : 0, 1, &h_in, &h_out };
        uint32_t sent = h_nout;
        watch_on = 1;
        h_status = p->process(p, &pr);
        watch_on = 0;
        asleep = h_status == CLAP_PROCESS_SLEEP;
        if (h_status == CLAP_PROCESS_ERROR) H_FAULT("process gave back CLAP_PROCESS_ERROR");
        for (uint32_t i = sent; i < h_nout; i++)
            if (h_outs[i].header.time >= n) H_FAULT("an event it sent says sample %u of a block of %u", h_outs[i].header.time, n);
        for (int c = 0; c < 2; c++) {
            for (uint32_t i = 0; i < n; i++) {
                float v = outs[c][i];
                if (v == H_EMPTY) H_FAULT("nothing was written at sample %u of a block of %u, %s channel", i, n, c ? "right" : "left");
                if (!isfinite(v)) H_FAULT("sample %ld is not a number (block of %u, %s channel)", start + (long) i, n, c ? "right" : "left");
            }
            for (int i = 0; i < 8; i++)
                if (outs[c][n + i] != H_EMPTY) H_FAULT("it wrote past the end of a block of %u", n);
        }
        memcpy(out + start, outs[0], n * sizeof *out);
        memcpy(h_right + start, outs[1], n * sizeof *out);
    }
}

/* one test line: did the plug-in keep to the rules during the last h_run()s? */
#define H_CLEAN(what) T(!h_fault[0], "%s: %s", what, h_fault[0] ? h_fault : "the host found nothing wrong")

/* ---------------------------------------------------------------- looking at what came back */

static float h_peak(const float *x, long from, long to)
{
    float m = 0;
    for (long i = from; i < to; i++) if (fabsf(x[i]) > m) m = fabsf(x[i]);
    return m;
}
static float h_jump(const float *x, long from, long to)     /* the biggest step between neighbours */
{
    float m = 0;
    for (long i = from + 1; i < to; i++) if (fabsf(x[i] - x[i - 1]) > m) m = fabsf(x[i] - x[i - 1]);
    return m;
}
static double h_differ(const float *a, const float *b, long n)
{
    double m = 0;
    for (long i = 0; i < n; i++) if (fabs((double) a[i] - b[i]) > m) m = fabs((double) a[i] - b[i]);
    return m;
}
/* how strong one frequency is, 0..1 for a sine of that size (a Hann window keeps the neighbours out) */
static double h_tone(const float *x, long n, double hz, double rate)
{
    double re = 0, im = 0, w = 6.283185307179586 * hz / rate;
    for (long i = 0; i < n; i++) {
        double win = 1 - cos(6.283185307179586 * i / n);
        re += win * x[i] * cos(w * i);
        im += win * x[i] * sin(w * i);
    }
    return 2 * sqrt(re * re + im * im) / n;
}
static void h_plot(const char *name, const float *x, long from, long to, long every)
{
    printf("@plot %s", name);
    for (long i = from; i < to; i += every) printf(" %.5g", x[i]);
    printf("\n");
}
/* out.wav: the page plays it */
static void h_wav(const float *x, long n, uint32_t rate)
{
    FILE *f = fopen("out.wav", "wb");
    if (!f) return;
    uint32_t bytes = (uint32_t) n * 2, v;
    uint16_t s;
#define H4(z) (v = (z), fwrite(&v, 4, 1, f))
#define H2(z) (s = (z), fwrite(&s, 2, 1, f))
    fwrite("RIFF", 1, 4, f); H4(36 + bytes); fwrite("WAVEfmt ", 1, 8, f); H4(16); H2(1); H2(1);
    H4(rate); H4(rate * 2); H2(2); H2(16); fwrite("data", 1, 4, f); H4(bytes);
    for (long i = 0; i < n; i++) {
        float c = x[i] > 1 ? 1 : x[i] < -1 ? -1 : x[i];
        H2((uint16_t) (int16_t) lrintf(c * 32767));
    }
    fclose(f);
}
