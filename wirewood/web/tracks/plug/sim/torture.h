/* torture.h: everything an unkind host can do to the little instrument, in the tests of the last lesson.
 * torture() prints one test line per cruelty; tune() plays a short piece into out.wav. */
#pragma once
#include "host.h"

static float t_ref[H_LEN], t_out[H_LEN];
static HEvent t_ev[512];
static int t_n;
static void t_add(HEvent e) { t_ev[t_n++] = e; }
static int t_by_time(const void *a, const void *b)
{
    const HEvent *x = a, *y = b;
    if (x->at != y->at) return x->at < y->at ? -1 : 1;
    return x->e.note.note_id - y->e.note.note_id;       /* keep the same order every time */
}
static double t_hz(int key) { return 440 * pow(2, (key - 69) / 12.0); }

/* a messy song: overlapping notes, several events on one sample, knobs turning */
static void t_song(long len)
{
    t_n = 0;
    for (int i = 0; i < 40; i++) {
        long at = ww_rand() % (len - 12000);
        if (i % 4 == 0) at = at / 441 * 441 + 440;      /* the last sample of a block of 441 */
        if (i % 4 == 1) at = at / 64 * 64 + 63;         /* and of 64 */
        int key = 40 + ww_rand() % 45;
        t_add(h_note(at, CLAP_EVENT_NOTE_ON, key, 0.2 + 0.8 * ww_frand(), 2 * i));
        HEvent off = h_note(at + 200 + ww_rand() % 6000, CLAP_EVENT_NOTE_OFF, key, 0, 2 * i);
        t_add(off);
    }
    for (int i = 0; i < 30; i++) {
        int which = i % 3;
        double v = which == 0 ? -20 + 20 * ww_frand() : which == 1 ? ww_frand() : 0.02 + 0.1 * ww_frand();
        t_add(h_param(ww_rand() % (len - 8000), (clap_id) (10 + 10 * which), v));
    }
    qsort(t_ev, (size_t) t_n, sizeof *t_ev, t_by_time);
}

typedef struct { uint8_t data[4096]; uint64_t size, at; } TMem;
static int64_t t_write(const clap_ostream_t *s, const void *d, uint64_t n)
{
    TMem *m = s->ctx;
    if (n > 3) n = 3;
    if (m->size + n > sizeof m->data) return -1;
    memcpy(m->data + m->size, d, n);
    m->size += n;
    return (int64_t) n;
}
static int64_t t_read(const clap_istream_t *s, void *d, uint64_t n)
{
    TMem *m = s->ctx;
    if (n > 3) n = 3;
    if (n > m->size - m->at) n = m->size - m->at;
    memcpy(d, m->data + m->at, n);
    m->at += n;
    return (int64_t) n;
}

static void torture(void)
{
    const long LEN = 48000;
    const clap_plugin_t *p = h_make();
    watch_calls = 0;

    /* one plain note, at four rates */
    double rates[4] = { 22050, 44100, 96000, 192000 };
    for (int k = 0; k < 4; k++) {
        double r = rates[k];
        long on = 100, off = on + (long) (0.3 * r), len = (long) (0.6 * r);
        HEvent n[2] = { h_note(on, CLAP_EVENT_NOTE_ON, 69, 1, 1), h_note(off, CLAP_EVENT_NOTE_OFF, 69, 0, 1) };
        const clap_plugin_t *q = h_make();
        h_on(q, r, 512);
        h_run(q, NULL, t_out, len, 512, n, 2);
        double a = h_tone(t_out + on, (long) (0.25 * r), 440, r), b = h_tone(t_out + on, (long) (0.25 * r), 466, r);
        long rise = on, last = len - 1;
        float top = h_peak(t_out, on, off);
        while (rise < off && h_peak(t_out, rise, rise + (long) (0.0025 * r)) < 0.7f * top) rise++;
        while (last > 0 && fabsf(t_out[last]) < 1e-7f) last--;
        double up = 1000 * (rise - on) / r, down = 1000 * (last - off) / r;
        T(a > 0.02 && a > 10 * b && up < 9 && up > 2 && down > 85 && down < 110,
          "at %g Hz: 440 Hz at %.2f, up in %.1f ms (2 to 9), silent %.0f ms after the key goes up (about 100)", r, a, up, down);
        h_drop(q);
    }

    /* an event on the very last sample of a block */
    p = h_make();
    h_on(p, 48000, 8192);
    HEvent edge = h_note(63, CLAP_EVENT_NOTE_ON, 69, 1, 1);
    h_run(p, NULL, t_out, 4800, 64, &edge, 1);
    T(h_peak(t_out, 63, 4800) > 0.05f, "a note on the last sample of a block sounds (peak %.2f)", h_peak(t_out, 63, 4800));

    /* off and on again with a note still down */
    h_off(p);
    h_on(p, 48000, 8192);
    h_run(p, NULL, t_out, 4800, 64, NULL, 0);
    T(h_peak(t_out, 0, 4800) == 0, "switched off and on in the middle of a note: silence after it (peak %.2f)", h_peak(t_out, 0, 4800));
    h_drop(p);

    /* the same song in blocks of every size */
    t_song(LEN);
    uint32_t size[5] = { 8192, 1, 7, 64, 441 };
    for (int k = 0; k < 5; k++) {
        p = h_make();
        h_on(p, 48000, 8192);
        h_run(p, NULL, k ? t_out : t_ref, LEN, size[k], t_ev, t_n);
        if (k == 0) T(h_peak(t_ref, 0, LEN) > 0.05f && h_peak(t_ref, 0, LEN) <= 1.01f, "a messy song of 40 notes and 30 knob turns: peak %.2f", h_peak(t_ref, 0, LEN));
        else {
            double d = h_differ(t_out, t_ref, LEN);
            T(d < 1e-5, "in blocks of %u it sounds the same as in big ones (biggest difference %.5f)", size[k], d);
        }
        h_drop(p);
    }

    /* forty notes on one sample, and note-offs for notes that never were */
    p = h_make();
    h_on(p, 48000, 8192);
    t_n = 0;
    for (int i = 0; i < 40; i++) t_add(h_note(10, CLAP_EVENT_NOTE_ON, 40 + i, 1, i));
    t_add(h_note(3000, CLAP_EVENT_NOTE_OFF, 100, 0, 999));
    HEvent all = h_note(5000, CLAP_EVENT_NOTE_OFF, -1, 0, -1);
    all.e.note.channel = all.e.note.port_index = -1;
    t_add(all);
    h_run(p, NULL, t_out, LEN, 441, t_ev, t_n);
    int seen[40] = { 0 }, once = 0;
    for (uint32_t i = 0; i < h_nout; i++)
        if (h_outs[i].header.type == CLAP_EVENT_NOTE_END && h_outs[i].note.note_id >= 0 && h_outs[i].note.note_id < 40) seen[h_outs[i].note.note_id]++;
    for (int i = 0; i < 40; i++) once += seen[i] == 1;
    T(once == 40, "forty notes on one sample: %d of 40 got exactly one NOTE_END", once);
    T(h_peak(t_out, 4000, 5000) > 0.05f && h_peak(t_out, 20000, LEN) == 0 && h_slept > 0,
      "they sound, end in silence, and then it sleeps (%ld blocks skipped)", h_slept);
    h_drop(p);

    /* a song loaded in the middle of a note */
    TMem mem = { { 0 }, 0, 0 };
    clap_ostream_t os = { &mem, t_write };
    clap_istream_t is = { &mem, t_read };
    p = h_make();
    h_on(p, 48000, 8192);
    HEvent quiet[2] = { h_param(0, 10, -40), h_note(0, CLAP_EVENT_NOTE_ON, 57, 1, 1) }, loud = h_note(0, CLAP_EVENT_NOTE_ON, 57, 1, 1);
    h_run(p, NULL, t_out, 9600, 441, quiet, 2);
    const clap_plugin_state_t *st = p->get_extension(p, CLAP_EXT_STATE);
    bool ok = st->save(p, &os);
    const clap_plugin_t *q = h_make();
    h_on(q, 48000, 8192);
    h_run(q, NULL, t_out, 9600, 441, &loud, 1);
    float before = h_peak(t_out, 4800, 9600);
    ok = ok && st->load(q, &is);
    h_run(q, NULL, t_out, 9600, 441, NULL, 0);
    float after = h_peak(t_out, 4800, 9600);
    T(ok && after > 0 && fabs(20 * log10(after / before) + 40) < 0.5, "a state with Level at -40 dB, loaded during a note: %.1f dB, and the note goes on", 20 * log10(after / (before + 1e-12) + 1e-12));
    T(h_jump(t_out, 0, 9600) < 0.02f, "and no click (biggest step %.3f)", h_jump(t_out, 0, 9600));
    h_drop(p);
    h_drop(q);
    T(watch_calls == 0, "calls for memory or files on the audio thread: %d", watch_calls);
    H_CLEAN("all of it");
}

static void tune(void)
{
    static const int key[16] = { 57, 64, 69, 72, 53, 60, 69, 76, 55, 62, 67, 71, 52, 59, 68, 76 };
    const clap_plugin_t *p = h_make();
    t_n = 0;
    t_add(h_param(0, 30, 0.8));
    for (int i = 0; i < 16; i++) {
        t_add(h_param(9000 * i, 20, i / 15.0));
        t_add(h_note(9000 * i, CLAP_EVENT_NOTE_ON, key[i], 0.8, i));
        t_add(h_note(9000 * i + 8000, CLAP_EVENT_NOTE_OFF, key[i], 0, i));
    }
    h_on(p, 48000, 512);
    h_run(p, NULL, t_out, 190000, 512, t_ev, t_n);
    h_wav(t_out, 190000, 48000);
    h_drop(p);
}
