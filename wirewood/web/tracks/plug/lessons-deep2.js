// plug, going deep (part two): state, voices, latency and oversampling, and the capstone with its torture test.
import { S, step, harness, plain } from './deep.js';

const NO_EXT = S`static const void *get_extension(const clap_plugin_t *p,
                                 const char *id)
{ (void) p; (void) id; return NULL; }
`;
const ACTIVATE = S`static bool activate(const clap_plugin_t *p, double rate,
                     uint32_t min, uint32_t max)
{
    (void) p; (void) rate; (void) min; (void) max;
    return true;
}
`;

// ------------------------------------------------------------------ 5: state

const WHOLE = S`
#include <clap/clap.h>
#include <math.h>
#include <string.h>

/* a stream may take less than you offer */
bool write_all(const clap_ostream_t *s,
               const void *data, uint64_t size)
{
    const uint8_t *from = data;
    ⟪while (size > 0) {
        int64_t n = s->write(s, from, size);
        if (n <= 0) return false;
        from += n;
        size -= (uint64_t) n;
    }
    return true;¦return s->write(s, from, size) > 0;⟫
}
/* and give less than you ask for */
bool read_all(const clap_istream_t *s,
              void *data, uint64_t size)
{
    uint8_t *to = data;
    ⟪while (size > 0) {
        int64_t n = s->read(s, to, size);
        if (n <= 0) return false;
        to += n;
        size -= (uint64_t) n;
    }
    return true;¦return s->read(s, to, size) > 0;⟫
}
`;
const STREAM = S`
typedef struct { uint8_t data[8192]; uint64_t size, at, chunk, room; long calls; } Mem;
static int64_t m_write(const clap_ostream_t *s, const void *d, uint64_t n) {
    Mem *m = s->ctx; m->calls++;
    if (n > m->chunk) n = m->chunk;
    if (m->size + n > m->room) return -1;
    memcpy(m->data + m->size, d, n); m->size += n; return (int64_t) n;
}
static int64_t m_read(const clap_istream_t *s, void *d, uint64_t n) {
    Mem *m = s->ctx; m->calls++;
    if (n > m->chunk) n = m->chunk;
    if (n > m->size - m->at) n = m->size - m->at;
    memcpy(d, m->data + m->at, n); m->at += n; return (int64_t) n;
}
static Mem mem; static const clap_ostream_t o = { &mem, m_write }; static const clap_istream_t in = { &mem, m_read };
static void fresh(uint64_t chunk) { memset(&mem, 0, sizeof mem); mem.chunk = chunk; mem.room = sizeof mem.data; }
static void rewind_(uint64_t chunk) { mem.at = 0; mem.chunk = chunk; }`;
const WHOLE_TEST = harness(S`    uint8_t a[300], b[300]; for (int i = 0; i < 300; i++) a[i] = (uint8_t) (i * 7);
    uint64_t chunks[3] = { 1000, 64, 1 };
    for (int k = 0; k < 3; k++) {
        fresh(chunks[k]); memset(b, 0, 300);
        bool w = write_all(&o, a, 300);
        T(w && mem.size == 300 && !memcmp(mem.data, a, 300), "a stream that takes %d bytes at a time got %d of 300", (int) chunks[k], (int) mem.size);
        mem.size = 300; memcpy(mem.data, a, 300);
        bool r = read_all(&in, b, 300);
        T(r && !memcmp(a, b, 300), "and reading them back at that pace works too");
    }
    fresh(64); mem.room = 200; T(!write_all(&o, a, 300), "a stream that runs full after 200 bytes: false");
    fresh(64); mem.size = 299; T(!read_all(&in, b, 300), "a stream that ends one byte early: false");
    fresh(64); T(write_all(&o, a, 0) && read_all(&in, b, 0), "0 bytes is no trouble: true");`, STREAM);

const between = (text, a, b) => { const i = text.indexOf(a); return text.slice(i, text.indexOf(b, i)); };
const solved = text => text.replace(/⟪([\s\S]*?)¦[\s\S]*?⟫/g, '$1');

const ST_TOP = solved(WHOLE).replace(/^\n/, '\n') + S`
enum { LEVEL, PAN, WIDTH, COUNT };
static const struct {
    clap_id id; double low, high, start;
} PARAM[COUNT] = {
    { 10, -60, 6, 0 },       /* Level, in dB */
    { 20,  -1, 1, 0 },       /* Pan */
    { 30,   0, 2, 1 },       /* Width */
};
typedef struct { double value[COUNT]; } Plug;
static void setup(Plug *me)
{
    for (int i = 0; i < COUNT; i++)
        me->value[i] = PARAM[i].start;
}
static int find(clap_id id)
{
    for (int i = 0; i < COUNT; i++)
        if (PARAM[i].id == id) return i;
    return -1;
}
`;
const PUT32 = S`
/* 4 bytes, the smallest part first, on every computer */
static bool put32(const clap_ostream_t *s, uint32_t v)
{
    uint8_t b[4];
    ⟪for (int i = 0; i < 4; i++) b[i] = (uint8_t) (v >> 8 * i);¦memset(b, 0, 4); (void) v;⟫
    return write_all(s, b, 4);
}
static bool put_num(const clap_ostream_t *s, double v)
{
    uint64_t bits;           /* the 8 bytes of the double */
    memcpy(&bits, &v, 8);
    return put32(s, (uint32_t) bits)
        && put32(s, (uint32_t) (bits >> 32));
}
`;
const saveWith = (version, answer) => S`
static bool save(const clap_plugin_t *p,
                 const clap_ostream_t *s)
{
    Plug *me = p->plugin_data;
    ${answer(S`if (!write_all(s, "SOFT", 4)) return false;
    if (!put32(s, ${version}) || !put32(s, COUNT)) return false;
    for (int i = 0; i < COUNT; i++)
        if (!put32(s, PARAM[i].id)
            || !put_num(s, me->value[i])) return false;
    return true;`)}
}
`;
const GET32 = S`
static bool get32(const clap_istream_t *s, uint32_t *v)
{
    uint8_t b[4];
    if (!read_all(s, b, 4)) return false;
    *v = b[0] | (uint32_t) b[1] << 8 | (uint32_t) b[2] << 16
       | (uint32_t) b[3] << 24;
    return true;
}
static bool get_num(const clap_istream_t *s, double *v)
{
    uint32_t low, high;
    if (!get32(s, &low) || !get32(s, &high)) return false;
    uint64_t bits = (uint64_t) high << 32 | low;
    memcpy(v, &bits, 8);
    return true;
}
`;
const ST_END = S`
static const clap_plugin_state_t STATE = { save, load };
static const void *get_extension(const clap_plugin_t *p,
                                 const char *id)
{
    (void) p;
    return strcmp(id, CLAP_EXT_STATE) == 0 ? &STATE : NULL;
}
` + ACTIVATE + S`static clap_process_status
process(const clap_plugin_t *p, const clap_process_t *pr)
{ (void) p; (void) pr; return CLAP_PROCESS_CONTINUE; }
#include "shell.h"
`;
const NO_LOAD = S`
/* the next step */
static bool load(const clap_plugin_t *p,
                 const clap_istream_t *s)
{ (void) p; (void) s; return false; }
`;
const SAVE = ST_TOP + PUT32 + saveWith(1, a => `⟪${a}¦(void) me; (void) s;\n    return false;⟫`) + NO_LOAD + ST_END;
const ST_HELP = STREAM + S`
static void w32(uint32_t v) { for (int i = 0; i < 4; i++) mem.data[mem.size++] = (uint8_t) (v >> 8 * i); }
static void w64(double d) { uint64_t b; memcpy(&b, &d, 8); w32((uint32_t) b); w32((uint32_t) (b >> 32)); }
static void head(uint32_t version, uint32_t count) { fresh(5); memcpy(mem.data, "SOFT", 4); mem.size = 4; w32(version); w32(count); }
static void item(uint32_t id, double v) { w32(id); w64(v); }
static const clap_plugin_t *p; static const clap_plugin_state_t *st;
static double *val(void) { return ((Plug *) p->plugin_data)->value; }
static void set(double a, double b, double c) { val()[0] = a; val()[1] = b; val()[2] = c; }
static bool is(double a, double b, double c) { return fabs(val()[0] - a) < 1e-9 && fabs(val()[1] - b) < 1e-9 && fabs(val()[2] - c) < 1e-9; }
static void start(void) { p = h_make(); st = p->get_extension(p, CLAP_EXT_STATE); }`;
const SAVE_TEST = harness(S`    start(); set(-6, 0.25, 1.5); fresh(5);
    bool ok = st->save(p, &o);
    T(ok, "save says true");
    T(mem.size == 48, "it wrote %d bytes (4 + 4 + 4, and 3 times 4 + 8, is 48)", (int) mem.size);
    T(!memcmp(mem.data, "SOFT", 4), "they start with SOFT");
    T(mem.data[4] == 1 && !mem.data[5] && !mem.data[6] && !mem.data[7], "then version 1, smallest part first");
    T(mem.data[8] == 3 && !mem.data[9], "then the count, 3");
    static uint8_t mine[48]; memcpy(mine, mem.data, 48);
    head(1, 3); item(10, -6); item(20, 0.25); item(30, 1.5);
    T(!memcmp(mine, mem.data, 48), "then id 10 with -6, id 20 with 0.25, id 30 with 1.5");
    fresh(5); mem.room = 30; T(!st->save(p, &o), "when the disk is full it says false");`, ST_HELP);

const loadWith = body => S`
static bool load(const clap_plugin_t *p,
                 const clap_istream_t *s)
{
    Plug *me = p->plugin_data;
    char magic[4];
    uint32_t version, count;
${body}
}
`;
const LOAD_HEAD = S`    if (!read_all(s, magic, 4)) return false;
    if (memcmp(magic, "SOFT", 4) != 0) return false;
    if (!get32(s, &version) || version != 1) return false;
    if (!get32(s, &count)) return false;
`;
const saver = solved(PUT32) + saveWith(1, a => a);
const LOAD = ST_TOP + saver + GET32 + loadWith(LOAD_HEAD + S`    ⟪setup(me);               /* not in there: default */
    for (uint32_t k = 0; k < count; k++) {
        uint32_t id;
        double v;
        if (!get32(s, &id) || !get_num(s, &v)) return false;
        int i = find(id);
        if (i >= 0) me->value[i] = v;
    }
    return true;¦(void) me;               /* read "count" pairs here */
    return false;⟫`) + ST_END;
const LOAD_TEST = harness(S`    start(); set(-6, 0.25, 1.5); fresh(5); st->save(p, &o);
    set(0, 0, 0); rewind_(3);
    T(st->load(p, &in) && is(-6, 0.25, 1.5), "saved and loaded again: %g, %g and %g (wanted -6, 0.25, 1.5)", val()[0], val()[1], val()[2]);
    head(1, 2); item(20, -0.5); item(10, -12); set(3, 1, 0.2);
    T(st->load(p, &in) && is(-12, -0.5, 1), "an older song without Width, in another order: %g, %g and %g (wanted -12, -0.5 and the default 1)", val()[0], val()[1], val()[2]);
    head(1, 4); item(10, -3); item(77, 123); item(20, 0.5); item(30, 2);
    T(st->load(p, &in) && is(-3, 0.5, 2), "an id it doesn't know, in the middle, is stepped over");
    head(1, 0); T(st->load(p, &in) && is(0, 0, 1), "no parameters at all: every default");`, ST_HELP);

const HARD = ST_TOP + saver + GET32 + loadWith(S`    ⟪${LOAD_HEAD.trim()}
    Plug next;               /* first in a copy */
    setup(&next);
    for (uint32_t k = 0; k < count; k++) {
        uint32_t id;
        double v;
        if (!get32(s, &id) || !get_num(s, &v)) return false;
        int i = find(id);
        if (i < 0 || !isfinite(v)) continue;
        if (v < PARAM[i].low) v = PARAM[i].low;
        if (v > PARAM[i].high) v = PARAM[i].high;
        next.value[i] = v;
    }
    *me = next;              /* all of it was fine */
    return true;¦if (!read_all(s, magic, 4)) return false;
    if (!get32(s, &version) || version != 1) return false;
    if (!get32(s, &count)) return false;
    setup(me);
    for (uint32_t k = 0; k < count; k++) {
        uint32_t id;
        double v;
        if (!get32(s, &id) || !get_num(s, &v)) return false;
        int i = find(id);
        if (i >= 0) me->value[i] = v;
    }
    return true;⟫`) + ST_END;
const HARD_TEST = harness(S`    start(); set(-6, 0.25, 1.5); fresh(5); st->save(p, &o);
    uint64_t whole = mem.size; int bad = 0, says = 0;
    for (uint64_t n = 0; n < whole; n++) { mem.size = n; rewind_(5); set(1, 0.1, 0.3); if (st->load(p, &in)) says++; if (!is(1, 0.1, 0.3)) bad++; }
    T(says == 0, "cut off at any of %d places: load says false", (int) whole);
    T(bad == 0, "and nothing changed (%d times it was left half loaded)", bad);
    head(1, 1); item(10, -3); memcpy(mem.data, "RIFF", 4); set(1, 0.1, 0.3);
    T(!st->load(p, &in) && is(1, 0.1, 0.3), "data that doesn't start with SOFT is refused");
    head(1, 0xFFFFFFFFu); item(10, -3);
    T(!st->load(p, &in) && is(1, 0.1, 0.3), "a count of four billion with one parameter behind it is refused");
    head(1, 3); item(10, NAN); item(20, -40); item(30, INFINITY);
    bool ok = st->load(p, &in);
    T(ok && is(0, -1, 1), "not a number, -40 and infinity: %g, %g and %g (wanted default 0, lowest -1, default 1)", val()[0], val()[1], val()[2]);
    bad = 0; fresh(5); set(-6, 0.25, 1.5); st->save(p, &o); static Mem good; good = mem;
    for (int k = 0; k < 5000; k++) {
        mem = good; for (int j = 0; j < 3; j++) mem.data[ww_rand() % whole] = (uint8_t) ww_rand();
        rewind_(5); st->load(p, &in);
        for (int i = 0; i < 3; i++) if (!(val()[i] >= PARAM[i].low && val()[i] <= PARAM[i].high)) { bad++; break; }
    }
    T(bad == 0, "5000 times three random bytes changed: %d times a value ended up outside its range", bad);`, ST_HELP);

const loadV2 = extra => loadWith(S`    if (!read_all(s, magic, 4)) return false;
    if (memcmp(magic, "SOFT", 4) != 0) return false;
    if (!get32(s, &version)) return false;
    if (version ⟪< 1 || version > 2¦!= 2⟫) return false;
    if (!get32(s, &count)) return false;
    Plug next;
    setup(&next);
    for (uint32_t k = 0; k < count; k++) {
        uint32_t id;
        double v;
        if (!get32(s, &id) || !get_num(s, &v)) return false;
        int i = find(id);
        if (i < 0 || !isfinite(v)) continue;
${extra}        if (v < PARAM[i].low) v = PARAM[i].low;
        if (v > PARAM[i].high) v = PARAM[i].high;
        next.value[i] = v;
    }
    *me = next;
    return true;`);
const MIGRATE = ST_TOP + solved(PUT32) + saveWith(2, a => a) + GET32 + loadV2(S`        ⟪if (version == 1 && i == LEVEL)
            v = v > 0 ? 20 * log10(v) : PARAM[LEVEL].low;
        ¦/* version 1 kept Level as a plain gain */
        ⟫`) .replace(/⟫ {8}if \(v </, '⟫if (v <') + ST_END;
const MIGRATE_TEST = harness(S`    start();
    head(1, 3); item(10, 0.5); item(20, 0.25); item(30, 1.5);
    bool ok = st->load(p, &in);
    T(ok, "a song from version 1 still opens");
    T(fabs(val()[0] + 6.0206) < 0.001, "its gain of 0.5 becomes %.2f dB (wanted -6.02)", val()[0]);
    T(val()[1] == 0.25 && val()[2] == 1.5, "Pan and Width stay as they were");
    head(1, 1); item(10, 1); T(st->load(p, &in) && fabs(val()[0]) < 1e-9, "a gain of 1 becomes 0 dB");
    head(1, 1); item(10, 0); T(st->load(p, &in) && val()[0] == -60, "a gain of 0 becomes %g (wanted -60, the bottom)", val()[0]);
    set(-6, 0.5, 0.75); fresh(5); st->save(p, &o); set(0, 0, 0); rewind_(5);
    T(mem.data[4] == 2 && st->load(p, &in) && is(-6, 0.5, 0.75), "a song from version 2 isn't converted again: Level %g (wanted -6)", val()[0]);
    head(3, 1); item(10, -3); set(1, 0.1, 0.3);
    T(!st->load(p, &in) && is(1, 0.1, 0.3), "version 3 comes from the future: refused, nothing changed");`, ST_HELP);

const state = {
  id: 'state', title: 'state that still opens in ten years', minutes: 28, bench: 'deep', lang: 'c',
  blurb: 'save and load with a version, read old songs, and survive broken data',
  steps: [
    step({
      say: `<p>When someone saves a song, the host asks your plug-in for its <b>state</b>: any bytes you like. Later it hands those
        same bytes back. The extension is <code>CLAP_EXT_STATE</code>, with two functions, <code>save</code> and <code>load</code>.</p>
        <p>The bytes go through a <b>stream</b>. <code>s->write(s, data, size)</code> answers how many bytes it took,
        and that can be fewer than you offered. -1 means it went wrong. <code>s->read</code> works the same way, and there 0 means: this
        is the end. A plug-in that ignores this answer works for years, until a host reads in small pieces.</p>`,
      task: 'Write <code>write_all</code> and <code>read_all</code>: go on until everything went through, and give <code>false</code> when it can\'t.',
      src: WHOLE, harness: WHOLE_TEST,
      hints: ['<code>while (size > 0) { int64_t n = s->write(s, from, size); ... }</code>', 'After each piece: <code>from += n; size -= (uint64_t) n;</code> and when n is 0 or less, return false.'],
    }),
    step({
      say: `<p>What do you write down? Copying your struct is tempting, but then a new field, another compiler or another
        processor makes every old song unreadable. So write a small format of your own:</p>
        <ul><li>4 letters, <code>SOFT</code>, so that you recognise your own data</li><li>the version, 1, and the number of parameters</li>
        <li>for each parameter its id, and its value as a <code>double</code></li></ul>
        <p>Whole numbers go in 4 bytes, the smallest part first (little endian). <code>v >> 8 * i</code> moves byte number
        <code>i</code> down to the bottom, and <code>(uint8_t)</code> keeps only that byte.</p>`,
      task: 'Fill the four bytes in <code>put32</code>, and write <code>save</code>. Say <code>false</code> as soon as one write fails.',
      src: SAVE, harness: SAVE_TEST,
      hints: ['<code>for (int i = 0; i &lt; 4; i++) b[i] = (uint8_t) (v >> 8 * i);</code>', '<code>if (!write_all(s, "SOFT", 4)) return false;</code> then <code>put32(s, 1)</code>, <code>put32(s, COUNT)</code>, and the loop.'],
    }),
    step({
      say: `<p>Loading. Because every value has its id with it, you don't depend on order or number. A parameter you
        added last week isn't in an old song: it gets its default, not whatever the knob happened to be at. An id you don't know, from a newer or older
        version, you read and step over.</p>
        <p><code>setup(me)</code> puts all defaults in. <code>get32(s, &amp;x)</code> and <code>get_num(s, &amp;v)</code> are there for you.</p>`,
      task: 'Write the second half of <code>load</code>.',
      src: LOAD, harness: LOAD_TEST,
      hints: ['First <code>setup(me)</code>, then <code>count</code> times: read an id, read a number, <code>find(id)</code>.', 'Also read the number of an unknown id, or everything after it shifts.'],
    }),
    step({
      say: `<p>A bug hunt, and a rule: what comes from a file can be anything. A disk ran full, a song was cut short, a byte fell over. This
        <code>load</code> believes everything, and it empties your settings before it knows whether the rest is any good.</p>
        <p>The safe way: read into a <i>copy</i>, check everything, and only at the very end put the copy in place. Either all of it changes or none of it.
        <code>isfinite(v)</code> is false for infinity and for NaN, "not a number". One NaN in a filter and it stays silent until the plug-in is reloaded.</p>`,
      task: 'Repair <code>load</code>: refuse foreign and cut-off data without changing anything; a value that isn\'t finite counts as missing, and one outside its range goes to the nearest end.',
      src: HARD, harness: HARD_TEST,
      hints: ['<code>memcmp(magic, "SOFT", 4) != 0</code>: not ours.', '<code>Plug next; setup(&amp;next);</code> fill next, and at the end <code>*me = next;</code>', 'The ranges are in <code>PARAM[i].low</code> and <code>PARAM[i].high</code>.'],
    }),
    step({
      say: `<p>In version 1, Level was a plain gain: 1 was full, 0.5 half. In version 2 it is in dB. The songs people
        made with version 1 have to sound the same tomorrow, and that is why the version is in there.</p>
        <p>A gain <code>g</code> is <code>20 * log10(g)</code> dB. The logarithm of 0 is minus infinity, so silence needs a line of its own.
        Always change old into new while loading; from then on the rest of your code knows only the newest form.</p>`,
      task: 'Let <code>load</code> open versions 1 and 2, convert the old Level, and refuse a version from the future.',
      src: MIGRATE, harness: MIGRATE_TEST,
      hints: ['<code>if (version &lt; 1 || version > 2) return false;</code>', 'Convert before the value is held to its range: <code>if (version == 1 &amp;&amp; i == LEVEL) ...</code>'],
    }),
    {
      quiz: { q: 'Some plug-ins save each knob as a position from 0 to 1. You save the real value: -6 dB. When does that pay off?',
        options: ['When you make the range wider later, from 6 dB at the top to 12', 'It makes the file smaller', 'Never: it comes to the same thing'], answer: 0,
        why: 'Yes. -6 dB stays -6 dB in any range. A position of 0.82 would suddenly mean something else, in every song.',
        wrong: { 1: 'Both are one number.', 2: 'As long as the range never changes. Ranges do change.' } },
    },
  ],
  outro: 'Your own bytes, a version in front, ids with the values, and nothing believed until it is checked. In a real plug-in load runs on the main thread, so the new values travel to the audio thread the way you made in "the audio thread".',
};

// ------------------------------------------------------------------ 6: voices

const V_TOP = S`
#include <clap/clap.h>
#include <math.h>
#include <string.h>
#define PLUG_KIND CLAP_PLUGIN_FEATURE_INSTRUMENT
#define VOICES 4

typedef struct {
    bool on;                 /* it makes sound */
    bool held;               /* its key is still down */
    int32_t note_id;         /* who it is, for the host */
    int16_t port, channel, key;
    float loud;              /* the level it goes to, 0-1 */
    float level;             /* where the level is */
    float phase, step;       /* the sine, in turns */
    uint32_t born;           /* a higher number is younger */
} Voice;
typedef struct {
    Voice voice[VOICES];
    double rate;
    float glide;
    uint32_t born;
} Plug;
static void setup(Plug *me) { memset(me, 0, sizeof *me); }

static bool activate(const clap_plugin_t *p, double rate,
                     uint32_t min, uint32_t max)
{
    Plug *me = p->plugin_data;
    (void) min; (void) max;
    me->rate = rate;
    me->glide = (float) (1 - exp(-1 / (0.005 * rate)));
    return true;
}
`;
const V_PICK1 = S`
/* a voice that is free, or -1 */
static int pick(const Plug *me)
{
    ⟪for (int i = 0; i < VOICES; i++)
        if (!me->voice[i].on) return i;
    return -1;¦(void) me;
    return -1;⟫
}
`;
const V_ON = S`
static void note_on(Plug *me, const clap_event_note_t *e)
{
    int i = pick(me);
    if (i < 0) return;
    Voice *v = &me->voice[i];
    ⟪if (!v->on) v->level = v->phase = 0;
    v->on = v->held = true;
    v->note_id = e->note_id;
    v->port = e->port_index;
    v->channel = e->channel;
    v->key = e->key;
    v->loud = (float) e->velocity;
    v->step = (float) (440 * pow(2, (e->key - 69) / 12.0)
                       / me->rate);
    v->born = ++me->born;¦v->on = v->held = true;
    /* who it is, how loud, how fast */⟫
}
`;
const V_MATCH = S`
static bool same(int asked, int mine)
{ return asked == -1 || asked == mine; }
static bool matches(const Voice *v,
                    const clap_event_note_t *e)
{
    ⟪return same(e->note_id, v->note_id)
        && same(e->port_index, v->port)
        && same(e->channel, v->channel)
        && same(e->key, v->key);¦return e->key == v->key;⟫
}
`;
const V_OFF = off => S`
static void note_off(Plug *me, const clap_event_note_t *e)
{
    for (int i = 0; i < VOICES; i++) {
        Voice *v = &me->voice[i];
        if (v->on && v->held && matches(v, e))
            ${off}
    }
}
`;
const V_RENDER = (one) => S`
static void render(Plug *me, const clap_process_t *pr,
                   uint32_t from, uint32_t to)
{
    float **out = pr->audio_outputs[0].data32;
    for (uint32_t i = from; i < to; i++) {
        float sum = 0;
        for (int n = 0; n < VOICES; n++) {
            Voice *v = &me->voice[n];
            if (!v->on) continue;
            ${one}
            sum += 0.25f * v->level
                 * sinf(6.2831853f * v->phase);
            v->phase += v->step;
            if (v->phase >= 1) v->phase -= 1;
        }
        out[0][i] = out[1][i] = sum;
    }
}
`;
const V_PROCESS = (on, end) => S`
static clap_process_status
process(const clap_plugin_t *p, const clap_process_t *pr)
{
    Plug *me = p->plugin_data;
    const clap_input_events_t *ev = pr->in_events;
    uint32_t from = 0;
    for (uint32_t i = 0; i < ev->size(ev); i++) {
        const clap_event_header_t *e = ev->get(ev, i);
        render(me, pr, from, e->time);
        from = e->time;
        if (e->space_id != CLAP_CORE_EVENT_SPACE_ID) continue;
        if (e->type == CLAP_EVENT_NOTE_ON)
            ${on};
        if (e->type == CLAP_EVENT_NOTE_OFF)
            note_off(me, (const void *) e);
    }
    render(me, pr, from, pr->frames_count);
    ${end}
}
`;
const CONT = 'return CLAP_PROCESS_CONTINUE;', ON = 'note_on(me, (const void *) e)';
const END = NO_EXT + '#include "shell.h"\n';
const HARD_ENV = 'v->level = v->loud;       /* at once: for now */';
const ENV = S`v->level += me->glide
                      * ((v->held ? v->loud : 0) - v->level);`;
const FREE = S`
            if (!v->held && v->level < 0.0001f) v->on = false;`;

const NOTES = V_TOP + V_PICK1 + V_ON + solved(V_MATCH) + V_OFF('v->on = false;') + V_RENDER(HARD_ENV) + V_PROCESS(ON, CONT) + END;
const V_HELP = S`
static float out[96000];
static const clap_plugin_t *p;
static int busy(void) { int n = 0; for (int i = 0; i < VOICES; i++) n += ((Plug *) p->plugin_data)->voice[i].on; return n; }
static double hz(int key) { return 440 * pow(2, (key - 69) / 12.0); }
static void start(void) { p = h_make(); h_on(p, 48000, 480); }`;
const NOTES_TEST = harness(S`    start();
    HEvent one[2] = { h_note(100, CLAP_EVENT_NOTE_ON, 69, 0.8, 1), h_note(24100, CLAP_EVENT_NOTE_OFF, 69, 0, 1) };
    h_run(p, NULL, out, 30000, 480, one, 2);
    T(h_peak(out, 0, 101) == 0, "silent until the note at sample 100");
    T(fabs(h_tone(out + 100, 24000, 440, 48000) - 0.2) < 0.005, "key 69 with velocity 0.8 gives 440 Hz at %.2f (wanted 0.20)", h_tone(out + 100, 24000, 440, 48000));
    T(h_peak(out, 24100, 30000) == 0 && busy() == 0, "after the note-off it is quiet and every voice is free");
    HEvent chord[3] = { h_note(0, CLAP_EVENT_NOTE_ON, 60, 1, 2), h_note(0, CLAP_EVENT_NOTE_ON, 64, 1, 3), h_note(0, CLAP_EVENT_NOTE_ON, 67, 0.5, 4) };
    h_run(p, NULL, out, 48000, 480, chord, 3);
    double a = h_tone(out, 48000, hz(60), 48000), b = h_tone(out, 48000, hz(64), 48000), c = h_tone(out, 48000, hz(67), 48000);
    T(fabs(a - 0.25) < 0.01 && fabs(b - 0.25) < 0.01 && fabs(c - 0.125) < 0.01, "a chord: C, E and a softer G sound together (%.2f, %.2f, %.2f)", a, b, c);
    HEvent more[3] = { h_note(0, CLAP_EVENT_NOTE_ON, 72, 1, 5), h_note(0, CLAP_EVENT_NOTE_ON, 74, 1, 6), h_note(0, CLAP_EVENT_NOTE_ON, 76, 1, 7) };
    h_run(p, NULL, out + 48000, 48000, 480, more, 3);
    T(busy() == 4, "six keys on four voices: %d play, the rest waits for a later step", busy());
    H_CLEAN("the sound"); h_wav(out, 60000, 48000);`, V_HELP);

const RELEASE = V_TOP + solved(V_PICK1) + solved(V_ON) + solved(V_MATCH) + V_OFF('⟪v->held = false;¦v->on = false;⟫')
  + V_RENDER('⟪' + ENV + FREE + '¦' + HARD_ENV + '⟫') + V_PROCESS(ON, CONT) + END;
const RELEASE_TEST = harness(S`    start();
    HEvent n[2] = { h_note(100, CLAP_EVENT_NOTE_ON, 45, 1, 1), h_note(9730, CLAP_EVENT_NOTE_OFF, 45, 0, 1) };
    h_run(p, NULL, out, 24000, 480, n, 2);
    h_plot("around_the_note-off/output", out, 9000, 11400, 4);
    T(h_peak(out, 5000, 9700) > 0.24f, "it gets up to its full level: %.2f", h_peak(out, 5000, 9700));
    T(h_jump(out, 9600, 12000) < 0.01f, "the biggest step after the key goes up is %.3f (under 0.01: no click)", h_jump(out, 9600, 12000));
    T(h_peak(out, 9730, 9970) > 0.05f, "it still sounds just after the key goes up");
    T(h_peak(out, 14600, 24000) == 0, "a tenth of a second later it is silent");
    T(busy() == 0, "and its voice is free again (%d in use)", busy());
    H_CLEAN("the sound"); h_wav(out, 24000, 48000);`, V_HELP);

const V_PICK2 = S`
/* the best voice for a new note */
static int pick(const Plug *me)
{
    ⟪int quiet = -1, old = 0;
    for (int i = 0; i < VOICES; i++) {
        const Voice *v = &me->voice[i];
        if (!v->on) return i;
        if (!v->held && (quiet < 0
              || v->level < me->voice[quiet].level))
            quiet = i;
        if (v->born < me->voice[old].born) old = i;
    }
    return quiet >= 0 ? quiet : old;¦for (int i = 0; i < VOICES; i++)
        if (!me->voice[i].on) return i;
    return -1;⟫
}
`;
const V_SOFT = V_RENDER(ENV + FREE);
const STEAL = V_TOP + V_PICK2 + solved(V_ON) + solved(V_MATCH) + V_OFF('v->held = false;') + V_SOFT + V_PROCESS(ON, CONT) + END;
const STEAL_TEST = harness(S`    start(); Plug *me = p->plugin_data; Voice *v = me->voice;
#define SET(i, a, b, l, n) (v[i].on = a, v[i].held = b, v[i].level = l, v[i].born = n)
    SET(0, 1, 1, .5f, 9); SET(1, 1, 0, .4f, 1); SET(2, 0, 0, 0, 5); SET(3, 1, 0, .1f, 7);
    T(pick(me) == 2, "one voice is free: it takes that one (it took %d, wanted 2)", pick(me));
    SET(2, 1, 1, .2f, 5);
    T(pick(me) == 3, "none free, two are fading: the quietest of those (it took %d, wanted 3)", pick(me));
    SET(1, 1, 1, .4f, 3); SET(3, 1, 1, .1f, 7);
    T(pick(me) == 1, "all keys down: the oldest note goes (it took %d, wanted 1)", pick(me));
    setup(me); h_off(p); h_on(p, 48000, 480);
    HEvent n[6]; for (int i = 0; i < 6; i++) n[i] = h_note(3000 * i, CLAP_EVENT_NOTE_ON, 48 + 5 * i, 1, i);
    h_run(p, NULL, out, 48000, 480, n, 6);
    int high = 0, low = 0; for (int i = 0; i < 4; i++) { high += v[i].key == 68 || v[i].key == 73; low += v[i].key == 48 || v[i].key == 53; }
    T(high == 2 && low == 0, "six keys one after the other: the last two sound, the first two gave way");
    T(h_jump(out, 0, 48000) < 0.08f, "taking a voice over makes no click (biggest step %.3f)", h_jump(out, 0, 48000));
    H_CLEAN("the sound"); h_wav(out, 48000, 48000);`, V_HELP);

const MATCH = V_TOP + solved(V_PICK2) + solved(V_ON) + V_MATCH + V_OFF('v->held = false;') + V_SOFT + V_PROCESS(ON, CONT) + END;
const MATCH_TEST = harness(S`    start(); Voice *v = ((Plug *) p->plugin_data)->voice;
    HEvent n[4] = { h_note(0, CLAP_EVENT_NOTE_ON, 60, 1, 11), h_note(0, CLAP_EVENT_NOTE_ON, 60, 1, 12), h_note(0, CLAP_EVENT_NOTE_ON, 64, 1, 13), h_note(0, CLAP_EVENT_NOTE_ON, 60, 1, 14) };
    n[3].e.note.channel = 1;
#define DOWN (v[0].held * 1000 + v[1].held * 100 + v[2].held * 10 + v[3].held)
    h_run(p, NULL, out, 480, 480, n, 4);
    HEvent e = h_note(0, CLAP_EVENT_NOTE_OFF, 60, 0, 12); h_run(p, NULL, out, 480, 480, &e, 1);
    T(DOWN == 1011, "three notes on one key; off for note 12 ends only that one (still down: %04d)", DOWN);
    e = h_note(0, CLAP_EVENT_NOTE_OFF, -1, 0, 13); e.e.note.channel = e.e.note.port_index = -1; h_run(p, NULL, out, 480, 480, &e, 1);
    T(DOWN == 1001, "off for note 13, every other field -1: ends that note (still down: %04d)", DOWN);
    e = h_note(0, CLAP_EVENT_NOTE_OFF, 60, 0, -1); h_run(p, NULL, out, 480, 480, &e, 1);
    T(DOWN == 1, "off for key 60 on channel 0, note_id -1: leaves channel 1 alone (still down: %04d)", DOWN);
    e = h_note(0, CLAP_EVENT_NOTE_OFF, -1, 0, -1); e.e.note.channel = e.e.note.port_index = -1; h_run(p, NULL, out, 480, 480, &e, 1);
    T(DOWN == 0, "off with -1 everywhere ends everything (still down: %04d)", DOWN);
    H_CLEAN("the sound");`, V_HELP);

const V_TELL = S`
/* tell the host that this note is over */
static void tell_end(const clap_process_t *pr, const Voice *v,
                     uint32_t time)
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
`;
const V_ON2 = solved(V_ON).replace('note_on(Plug *me, const clap_event_note_t *e)', 'note_on(Plug *me, const clap_process_t *pr,\n                    const clap_event_note_t *e)')
  .replace('    if (!v->on) v->level = v->phase = 0;', '    ⟪if (v->on) tell_end(pr, v, e->header.time);\n    else v->level = v->phase = 0;¦(void) pr;               /* and if it was still on? */\n    if (!v->on) v->level = v->phase = 0;⟫');
const V_FREE2 = S`
            if (!v->held && v->level < 0.0001f) {
                v->on = false;⟪
                tell_end(pr, v, i);¦⟫
            }`;
const V_SLEEP = S`⟪for (int i = 0; i < VOICES; i++)
        if (me->voice[i].on) return CLAP_PROCESS_CONTINUE;
    return CLAP_PROCESS_SLEEP;¦return CLAP_PROCESS_CONTINUE;⟫`;
const V_LAST = V_TOP + solved(V_PICK2) + V_TELL + V_ON2 + solved(V_MATCH) + V_OFF('v->held = false;') + V_RENDER(ENV + V_FREE2) + V_PROCESS('note_on(me, pr, (const void *) e)', V_SLEEP) + END;
const LAST_TEST = harness(S`    start();
    HEvent n[2] = { h_note(1000, CLAP_EVENT_NOTE_ON, 57, 1, 41), h_note(5000, CLAP_EVENT_NOTE_OFF, 57, 0, 41) };
    h_run(p, NULL, out, 96000, 480, n, 2);
    clap_event_note_t *e = &h_outs[0].note;
    T(h_nout == 1 && e->header.type == CLAP_EVENT_NOTE_END && e->note_id == 41 && e->key == 57, "one note played, one NOTE_END sent, with its id and key (%u events came)", h_nout);
    T(h_slept > 170, "of the 200 blocks the host could skip %ld, because the plug-in slept", h_slept);
    T(h_peak(out, 1000, 5000) > 0.2f && h_peak(out, 5000, 5200) > 0.05f, "it wakes up for a note, and doesn't sleep before the end of the sound");
    HEvent six[7]; for (int i = 0; i < 6; i++) six[i] = h_note(100 * i, CLAP_EVENT_NOTE_ON, 50 + i, 1, i);
    six[6] = h_note(5000, CLAP_EVENT_NOTE_OFF, -1, 0, -1);
    h_run(p, NULL, out, 48000, 480, six, 7);
    int seen[6] = { 0 }; for (uint32_t i = 0; i < h_nout; i++) if (h_outs[i].note.note_id >= 0 && h_outs[i].note.note_id < 6) seen[h_outs[i].note.note_id]++;
    int once = 0; for (int i = 0; i < 6; i++) once += seen[i] == 1;
    T(once == 6, "six notes on four voices: %d of 6 got exactly one NOTE_END, the two that gave way as well", once);
    H_CLEAN("the sound");`, V_HELP);

const voices = {
  id: 'voices', title: 'voices: many notes at once', minutes: 30, bench: 'deep', lang: 'c',
  blurb: 'note events, polyphony, who gives way when it is full, and a plug-in that sleeps',
  steps: [
    step({
      say: `<p>An instrument has no sound coming in. It gets <b>note events</b>, in the same list as the parameters:
        <code>CLAP_EVENT_NOTE_ON</code> and <code>CLAP_EVENT_NOTE_OFF</code>, with a <code>key</code> (69 is the A of 440 Hz, a semitone per step),
        a <code>velocity</code> from 0 to 1, a <code>channel</code>, a <code>port_index</code> and a <code>note_id</code>.</p>
        <p>To play chords you keep a fixed number of <b>voices</b>, each a small synth of its own. They sit in the struct from the start,
        because on the audio thread you can't go and get memory for one more. A new note looks for a voice that is free.</p>
        <p>The phase counts in turns, 0 to 1, so <code>step</code>, the part of a turn per sample, is the frequency divided by the sample rate.</p>`,
      task: 'Write <code>pick</code>, and let <code>note_on</code> fill the voice in: who it is, how loud, which <code>step</code>, and its number, <code>++me->born</code>.',
      src: NOTES, harness: NOTES_TEST,
      hints: ['pick: a loop that returns the first <code>i</code> with <code>!me->voice[i].on</code>, and -1 after it.', 'The frequency: <code>440 * pow(2, (e->key - 69) / 12.0)</code>. Mind the 12.0: with 12, C divides whole numbers.', 'A fresh voice starts with <code>phase</code> 0.'],
    }),
    step({
      say: `<p>Listen to the end of a note: a click. The wave stops wherever it happens to be. A note that is let go has to
        <b>fade</b>, and until it is silent its voice is still at work.</p>
        <p>So a voice has two switches. <code>held</code>: the key is down. <code>on</code>: it makes sound. A note-off only
        turns <code>held</code> off. The level glides to <code>loud</code> while the key is held and to 0 after that,
        with the one-pole you know and <code>me->glide</code>. Below 0.0001 nobody hears it, and the voice is free.</p>`,
      task: 'Let notes glide in and out, and free the voice when the fade is done.',
      src: RELEASE, harness: RELEASE_TEST,
      hints: ['In note_off: <code>v->held = false;</code>', 'In render: <code>v->level += me->glide * ((v->held ? v->loud : 0) - v->level);</code>', 'Then: <code>if (!v->held &amp;&amp; v->level &lt; 0.0001f) v->on = false;</code>'],
    }),
    step({
      say: `<p>Four voices, five fingers. Dropping the new note is the worst answer: the player just pressed that key.
        Taking a voice from another note is called <b>stealing</b>, and the art is to steal where it's noticed least:</p>
        <ul><li>a free voice, if there is one</li><li>otherwise, of the notes that are already fading, the quietest</li>
        <li>otherwise the oldest: the one with the lowest <code>born</code></li></ul>
        <p>The level doesn't start again at 0 when a voice is taken over; it glides on from where it was, so there's no click.</p>`,
      task: 'Write the new <code>pick</code>. It always finds a voice.',
      src: STEAL, harness: STEAL_TEST,
      hints: ['One loop can keep both candidates: the quietest that is fading, and the oldest of all.', 'Start with <code>int quiet = -1, old = 0;</code> and at the end <code>return quiet >= 0 ? quiet : old;</code>'],
    }),
    step({
      say: `<p>A bug hunt. In one DAW, notes keep hanging. In another, letting go of one finger ends two notes. The fault is in how a note-off
        finds its voice.</p>
        <p>In CLAP a note is known by four things: port, channel, key and <code>note_id</code>. A note-off may leave any of them
        open by giving <b>-1</b>, which means "whichever". So <code>key 60, note_id -1</code> ends everything on that key, and
        <code>key -1, note_id 12</code> ends exactly one note. What isn't -1 must be equal.</p>`,
      task: 'Repair <code>matches</code>.',
      src: MATCH, harness: MATCH_TEST,
      hints: ['<code>same(asked, mine)</code> is already there: true when asked is -1 or when they are equal.', 'All four have to agree: join them with <code>&amp;&amp;</code>.'],
    }),
    step({
      say: `<p>Two more courtesies. When a note is really over, fade included, tell the host with a
        <code>CLAP_EVENT_NOTE_END</code>. It can then forget the note, and stop any modulation it was running for it. That also goes for a note whose
        voice was stolen. Events you send have to be in order of time, which is why <code>render</code> has the samples on the outside.</p>
        <p>And when no voice sounds, answer <code>CLAP_PROCESS_SLEEP</code> instead of CONTINUE. The host may then leave you alone
        until a new event comes. A song with fifty instruments, most of them silent, runs a lot lighter that way.</p>`,
      task: 'Send a NOTE_END when a voice fades out and when it is stolen, and sleep when everything is quiet. <code>tell_end</code> is there.',
      src: V_LAST, harness: LAST_TEST,
      hints: ['In note_on, before the voice gets its new name: <code>if (v->on) tell_end(pr, v, e->header.time);</code>', 'In render the time is <code>i</code>.', 'At the end of process: if any voice is <code>on</code>, CONTINUE; otherwise SLEEP.'],
    }),
    {
      quiz: { q: 'An echo effect repeats every two seconds, with silence in between. <code>CLAP_PROCESS_CONTINUE_IF_NOT_QUIET</code> lets the host stop calling you once your output is quiet. Is that the right answer for this echo?',
        options: ['Yes: silent is silent', 'No: the gap is silent while the next echo is still in memory. Say how long your tail is, or keep saying CONTINUE until the memory is empty', 'No: effects may never sleep'], answer: 1,
        why: 'Yes. For this CLAP has the answer CLAP_PROCESS_TAIL and an extension, clap.tail, that tells how many samples can still follow.',
        wrong: { 0: 'The host would stop in the gap, and the next echo never comes, or comes out when someone plays again.', 2: 'They may, and it saves a lot, as long as nothing is left to come out.' } },
    },
  ],
  outro: 'A fixed set of voices, a fade for every note, stealing where it hurts least, and sleep when it\'s quiet.',
};

export const DEEP_LESSONS_2 = [state, voices];
