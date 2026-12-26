/* keys.h: the parts of the instrument that you wrote in the lessons before, together: the voices ("voices"), the
 * parameters ("parameters") and the state ("state that still opens in ten years"). Your own file adds activate,
 * on_event, render and process, and ends with shell.h. */
#pragma once
#include <clap/clap.h>
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "watch.h"
#define PLUG_KIND CLAP_PLUGIN_FEATURE_INSTRUMENT
#define PLUG_NAME "Keys"
#define VOICES 4

enum { LEVEL, TONE, RELEASE, COUNT };
static const struct { clap_id id; const char *name; double low, high, start; } PARAM[COUNT] = {
    { 10, "Level",   -60, 6, 0 },       /* dB */
    { 20, "Tone",      0, 1, 0.5 },
    { 30, "Release", 0.01, 2, 0.1 },    /* seconds until it is silent */
};

typedef struct {
    bool on, held;
    int32_t note_id;
    int16_t port, channel, key;
    float loud, level, phase, step;
    uint32_t born;
} Voice;
typedef struct {
    Voice voice[VOICES];
    _Atomic double value[COUNT];        /* set by the host's main thread too, so atomic */
    double rate;
    float glide, fall;                  /* per sample: for levels and knobs, and for a note that is let go */
    float gain, to_gain, tone, to_tone;
    uint32_t born;
} Plug;

static void setup(Plug *me)
{
    memset(me, 0, sizeof *me);
    for (int i = 0; i < COUNT; i++) me->value[i] = PARAM[i].start;
}
static int find(clap_id id)
{
    for (int i = 0; i < COUNT; i++) if (PARAM[i].id == id) return i;
    return -1;
}
static double hold(int i, double v)
{
    return v < PARAM[i].low ? PARAM[i].low : v > PARAM[i].high ? PARAM[i].high : v;
}
static bool any_on(const Plug *me)
{
    for (int i = 0; i < VOICES; i++) if (me->voice[i].on) return true;
    return false;
}
/* from the parameters to what render needs */
static void take_values(Plug *me)
{
    me->to_gain = (float) pow(10, me->value[LEVEL] / 20);
    me->to_tone = (float) me->value[TONE];
    me->fall = (float) (1 - exp(-9.21 / (me->value[RELEASE] * me->rate)));      /* e to the -9.21 is 0.0001 */
}
static void set_param(Plug *me, const clap_event_param_value_t *e)
{
    int i = find(e->param_id);
    if (i < 0 || !isfinite(e->value)) return;
    me->value[i] = hold(i, e->value);
    take_values(me);
}

/* ---------------------------------------------------------------- voices */

static int pick(const Plug *me)
{
    int quiet = -1, old = 0;
    for (int i = 0; i < VOICES; i++) {
        const Voice *v = &me->voice[i];
        if (!v->on) return i;
        if (!v->held && (quiet < 0 || v->level < me->voice[quiet].level)) quiet = i;
        if (v->born < me->voice[old].born) old = i;
    }
    return quiet >= 0 ? quiet : old;
}
static void tell_end(const clap_process_t *pr, const Voice *v, uint32_t time)
{
    clap_event_note_t e;
    memset(&e, 0, sizeof e);
    e.header.size = sizeof e;
    e.header.time = time;
    e.header.space_id = CLAP_CORE_EVENT_SPACE_ID;
    e.header.type = CLAP_EVENT_NOTE_END;
    e.note_id = v->note_id;
    e.port_index = v->port;
    e.channel = v->channel;
    e.key = v->key;
    pr->out_events->try_push(pr->out_events, &e.header);
}
static void note_on(Plug *me, const clap_process_t *pr, const clap_event_note_t *e)
{
    if (!any_on(me)) {                  /* nothing sounds: knobs needn't glide */
        me->gain = me->to_gain;
        me->tone = me->to_tone;
    }
    Voice *v = &me->voice[pick(me)];
    if (v->on) tell_end(pr, v, e->header.time);
    else v->level = v->phase = 0;
    v->on = v->held = true;
    v->note_id = e->note_id;
    v->port = e->port_index;
    v->channel = e->channel;
    v->key = e->key;
    v->loud = (float) e->velocity;
    v->step = (float) (440 * pow(2, (e->key - 69) / 12.0) / me->rate);
    v->born = ++me->born;
}
static bool same(int asked, int mine) { return asked == -1 || asked == mine; }
static void note_off(Plug *me, const clap_event_note_t *e)
{
    for (int i = 0; i < VOICES; i++) {
        Voice *v = &me->voice[i];
        if (v->on && v->held && same(e->note_id, v->note_id) && same(e->port_index, v->port)
            && same(e->channel, v->channel) && same(e->key, v->key)) v->held = false;
    }
}

/* ---------------------------------------------------------------- parameters */

static uint32_t par_count(const clap_plugin_t *p) { (void) p; return COUNT; }
static bool par_info(const clap_plugin_t *p, uint32_t i, clap_param_info_t *to)
{
    (void) p;
    if (i >= COUNT) return false;
    memset(to, 0, sizeof *to);
    to->id = PARAM[i].id;
    to->flags = CLAP_PARAM_IS_AUTOMATABLE;
    snprintf(to->name, sizeof to->name, "%s", PARAM[i].name);
    to->min_value = PARAM[i].low;
    to->max_value = PARAM[i].high;
    to->default_value = PARAM[i].start;
    return true;
}
static bool par_value(const clap_plugin_t *p, clap_id id, double *to)
{
    Plug *me = p->plugin_data;
    int i = find(id);
    if (i < 0) return false;
    *to = me->value[i];
    return true;
}
static bool par_text(const clap_plugin_t *p, clap_id id, double v, char *to, uint32_t size)
{
    (void) p;
    int i = find(id);
    if (i < 0) return false;
    snprintf(to, size, i == LEVEL ? "%.1f dB" : i == RELEASE ? "%.2f s" : "%.2f", v);
    return true;
}
static bool par_number(const clap_plugin_t *p, clap_id id, const char *text, double *to)
{
    (void) p;
    char *end;
    double v = strtod(text, &end);
    int i = find(id);
    if (i < 0 || end == text || !isfinite(v)) return false;
    *to = hold(i, v);
    return true;
}
static void par_flush(const clap_plugin_t *p, const clap_input_events_t *in, const clap_output_events_t *out)
{
    (void) out;
    for (uint32_t i = 0; i < in->size(in); i++) {
        const clap_event_header_t *e = in->get(in, i);
        if (e->space_id == CLAP_CORE_EVENT_SPACE_ID && e->type == CLAP_EVENT_PARAM_VALUE)
            set_param(p->plugin_data, (const void *) e);
    }
}
static const clap_plugin_params_t PARAMS = { par_count, par_info, par_value, par_text, par_number, par_flush };

/* ---------------------------------------------------------------- state */

static bool write_all(const clap_ostream_t *s, const void *data, uint64_t size)
{
    for (const uint8_t *from = data; size > 0;) {
        int64_t n = s->write(s, from, size);
        if (n <= 0) return false;
        from += n;
        size -= (uint64_t) n;
    }
    return true;
}
static bool read_all(const clap_istream_t *s, void *data, uint64_t size)
{
    for (uint8_t *to = data; size > 0;) {
        int64_t n = s->read(s, to, size);
        if (n <= 0) return false;
        to += n;
        size -= (uint64_t) n;
    }
    return true;
}
static bool put32(const clap_ostream_t *s, uint32_t v)
{
    uint8_t b[4];
    for (int i = 0; i < 4; i++) b[i] = (uint8_t) (v >> 8 * i);
    return write_all(s, b, 4);
}
static bool get32(const clap_istream_t *s, uint32_t *v)
{
    uint8_t b[4];
    if (!read_all(s, b, 4)) return false;
    *v = b[0] | (uint32_t) b[1] << 8 | (uint32_t) b[2] << 16 | (uint32_t) b[3] << 24;
    return true;
}
static bool save(const clap_plugin_t *p, const clap_ostream_t *s)
{
    Plug *me = p->plugin_data;
    if (!write_all(s, "KEYS", 4) || !put32(s, 1) || !put32(s, COUNT)) return false;
    for (int i = 0; i < COUNT; i++) {
        double v = me->value[i];
        uint64_t bits;
        memcpy(&bits, &v, 8);
        if (!put32(s, PARAM[i].id) || !put32(s, (uint32_t) bits) || !put32(s, (uint32_t) (bits >> 32))) return false;
    }
    return true;
}
static bool load(const clap_plugin_t *p, const clap_istream_t *s)
{
    Plug *me = p->plugin_data;
    char magic[4];
    uint32_t version, count, id, low, high;
    double next[COUNT];
    if (!read_all(s, magic, 4) || memcmp(magic, "KEYS", 4) != 0) return false;
    if (!get32(s, &version) || version != 1 || !get32(s, &count)) return false;
    for (int i = 0; i < COUNT; i++) next[i] = PARAM[i].start;
    while (count-- > 0) {
        double v;
        if (!get32(s, &id) || !get32(s, &low) || !get32(s, &high)) return false;
        uint64_t bits = (uint64_t) high << 32 | low;
        memcpy(&v, &bits, 8);
        int i = find(id);
        if (i >= 0 && isfinite(v)) next[i] = hold(i, v);
    }
    for (int i = 0; i < COUNT; i++) me->value[i] = next[i];
    return true;
}
static const clap_plugin_state_t STATE = { save, load };

static const void *get_extension(const clap_plugin_t *p, const char *id)
{
    (void) p;
    if (strcmp(id, CLAP_EXT_PARAMS) == 0) return &PARAMS;
    if (strcmp(id, CLAP_EXT_STATE) == 0) return &STATE;
    return NULL;
}
