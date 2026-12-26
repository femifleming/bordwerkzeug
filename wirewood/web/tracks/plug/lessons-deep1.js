// plug, going deep (part one): a CLAP plug-in in C from nothing. The entry and the factory, parameters, the audio
// thread, smoothing. Every step is compiled with the test host in sim/host.h and judged by what that host saw.
import { S, step, harness, plain, passed, clean } from './deep.js';

// ------------------------------------------------------------------ 1: clap

const ENTRY = S`
#include <clap/clap.h>
#include <string.h>

/* empty for now: the next step fills it */
static const clap_plugin_factory_t factory = { 0 };

static bool entry_init(const char *path)
{
    (void) path;             /* where the file is */
    return true;             /* true: ready */
}
static void entry_deinit(void) { }

/* the host asks for something by name */
static const void *entry_get_factory(const char *id)
{
    ⟪if (strcmp(id, CLAP_PLUGIN_FACTORY_ID) == 0)
        return &factory;
    return NULL;¦return NULL;⟫
}

CLAP_EXPORT const clap_plugin_entry_t clap_entry = {
    CLAP_VERSION_INIT,
    ⟪entry_init, entry_deinit, entry_get_factory¦/* init, deinit, get_factory */⟫
};
`;
const ENTRY_TEST = harness(S`    T(clap_entry.clap_version.major == 1, "clap_entry says which CLAP it was written for: %u.%u", clap_entry.clap_version.major, clap_entry.clap_version.minor);
    T(clap_entry.init && clap_entry.deinit && clap_entry.get_factory, "its three functions are filled in");
    if (clap_entry.init && clap_entry.get_factory) {
        char id[40]; snprintf(id, sizeof id, "%s", CLAP_PLUGIN_FACTORY_ID);
        T(clap_entry.init("/plug-ins/first.clap"), "init says true");
        T(clap_entry.get_factory(id) == &factory, "asked for \"%s\", it gives the address of the factory", id);
        T(clap_entry.get_factory("clap.something-else") == NULL, "asked for a name it doesn't know, it gives NULL");
    }`);

const HEAD = S`
#include <clap/clap.h>
#include <stdlib.h>
#include <string.h>

`;
const DESC_SOLVED = S`static const char *const features[] = {
    CLAP_PLUGIN_FEATURE_AUDIO_EFFECT,
    CLAP_PLUGIN_FEATURE_STEREO,
    NULL                     /* the end of the list */
};
static const clap_plugin_descriptor_t descriptor = {
    CLAP_VERSION_INIT,
    "org.example.first",     /* id: never changes */
    "First",                 /* name: what people see */
    "you",                   /* vendor */
    "", "", "",              /* web page, manual, support */
    "1.0.0",                 /* version */
    "passes sound through",  /* description */
    features
};
`;
const DESC = HEAD + S`static const char *const features[] = {
    CLAP_PLUGIN_FEATURE_AUDIO_EFFECT,
    CLAP_PLUGIN_FEATURE_STEREO,
    ⟪NULL                     /* the end of the list */¦/* how does the host know where this list ends? */⟫
};
static const clap_plugin_descriptor_t descriptor = {
    CLAP_VERSION_INIT,
    "org.example.first",     /* id: never changes */
    "First",                 /* name: what people see */
    "you",                   /* vendor */
    "", "", "",              /* web page, manual, support */
    "1.0.0",                 /* version */
    "passes sound through",  /* description */
    features
};

static uint32_t count(const clap_plugin_factory_t *f)
{
    (void) f;
    return ⟪1¦0⟫;
}
static const clap_plugin_descriptor_t *
describe(const clap_plugin_factory_t *f, uint32_t index)
{
    (void) f;
    ⟪return index == 0 ? &descriptor : NULL;¦(void) index;
    return NULL;⟫
}
static const clap_plugin_t *
create(const clap_plugin_factory_t *f,
       const clap_host_t *host, const char *id)
{
    (void) f; (void) host; (void) id;
    return NULL;             /* the next step */
}
static const clap_plugin_factory_t factory = {
    count, describe, create
};
`;
const DESC_TEST = harness(S`    T(factory.get_plugin_count(&factory) == 1, "the factory makes %u kind(s) of plug-in (wanted 1)", factory.get_plugin_count(&factory));
    const clap_plugin_descriptor_t *d = factory.get_plugin_descriptor(&factory, 0);
    T(d != NULL, "number 0 has a descriptor");
    T(factory.get_plugin_descriptor(&factory, 1) == NULL, "number 1 doesn't exist: NULL");
    T(factory.get_plugin_descriptor(&factory, 4000000000u) == NULL, "nor does number 4000000000");
    size_t n = sizeof features / sizeof features[0];
    T(n > 0 && features[n - 1] == NULL, "the list of features ends in NULL");
    if (d) {
        T(d->id && d->id[0] && d->name && d->name[0], "it has an id and a name: %s, \"%s\"", d->id, d->name);
        T(d->features && d->features[0] && !strcmp(d->features[0], "audio-effect"), "its first feature is audio-effect");
    }`);

const TABLE_TOP = S`
typedef struct {
    clap_plugin_t plugin;    /* the table the host sees */
    const clap_host_t *host; /* who made us */
} Instance;

static bool init(const clap_plugin_t *p)
{ (void) p; return true; }
static bool activate(const clap_plugin_t *p, double rate,
                     uint32_t min, uint32_t max)
{
    (void) p; (void) rate; (void) min; (void) max;
    return true;
}
static void deactivate(const clap_plugin_t *p) { (void) p; }
static bool start(const clap_plugin_t *p)
{ (void) p; return true; }
static void stop(const clap_plugin_t *p) { (void) p; }
static void reset(const clap_plugin_t *p) { (void) p; }
static const void *extension(const clap_plugin_t *p,
                             const char *id)
{ (void) p; (void) id; return NULL; }
static void main_thread(const clap_plugin_t *p) { (void) p; }
`;
const table = (destroy, process, create) => HEAD + DESC_SOLVED + TABLE_TOP + S`static void destroy(const clap_plugin_t *p)
{
    ${destroy}
}
static clap_process_status
process(const clap_plugin_t *p, const clap_process_t *pr)
{
    ${process}
}

static const clap_plugin_t TABLE = {
    &descriptor, NULL,       /* NULL: plugin_data, per copy */
    init, destroy, activate, deactivate, start, stop,
    reset, process, extension, main_thread
};

static uint32_t count(const clap_plugin_factory_t *f)
{ (void) f; return 1; }
static const clap_plugin_descriptor_t *
describe(const clap_plugin_factory_t *f, uint32_t index)
{ (void) f; return index == 0 ? &descriptor : NULL; }

static const clap_plugin_t *
create(const clap_plugin_factory_t *f,
       const clap_host_t *host, const char *id)
{
    (void) f;
    ${create}
}
static const clap_plugin_factory_t factory = {
    count, describe, create
};

static bool entry_init(const char *path)
{ (void) path; return true; }
static void entry_deinit(void) { }
static const void *entry_get_factory(const char *id)
{
    return strcmp(id, CLAP_PLUGIN_FACTORY_ID) == 0
         ? &factory : NULL;
}
CLAP_EXPORT const clap_plugin_entry_t clap_entry = {
    CLAP_VERSION_INIT,
    entry_init, entry_deinit, entry_get_factory
};
`;
const CREATE_SOLVED = S`if (strcmp(id, descriptor.id) != 0) return NULL;
    Instance *me = calloc(1, sizeof *me);
    if (!me) return NULL;
    me->plugin = TABLE;
    me->plugin.plugin_data = me;
    me->host = host;
    return &me->plugin;`;
const CREATE = table('⟪free(p->plugin_data);¦(void) p;⟫', '(void) p; (void) pr;         /* the next step */\n    return CLAP_PROCESS_CONTINUE;',
  '⟪' + CREATE_SOLVED + '¦(void) host; (void) id;\n    return NULL;⟫');
const CREATE_TEST = harness(S`    char id[40]; snprintf(id, sizeof id, "%s", descriptor.id);
    const clap_plugin_t *a = factory.create_plugin(&factory, &h_host, id);
    const clap_plugin_t *b = factory.create_plugin(&factory, &h_host, id);
    T(a && b, "asked for \"%s\" twice, it makes something both times", id);
    T(factory.create_plugin(&factory, &h_host, "org.example.other") == NULL, "asked for an id it doesn't have, it gives NULL");
    if (a && b) {
        T(a != b, "the two instances are two pieces of memory");
        T(a->desc == &descriptor && a->init && a->destroy && a->process && a->get_extension && a->on_main_thread, "the table is filled in");
        T(a->plugin_data && a->plugin_data != b->plugin_data, "plugin_data points at each instance's own memory");
        T(((Instance *) a->plugin_data)->host == &h_host, "it remembers its host");
        T(a->init(a) && b->init(b), "both start up");
        a->destroy(a);
        T(b->activate(b, 48000, 1, 512), "with one destroyed, the other still works");
        b->destroy(b);
    }`);

const PASS = table('free(p->plugin_data);', S`(void) p;
    ⟪const clap_audio_buffer_t *in = &pr->audio_inputs[0];
    clap_audio_buffer_t *out = &pr->audio_outputs[0];
    for (uint32_t c = 0; c < out->channel_count; c++)
        for (uint32_t i = 0; i < pr->frames_count; i++)
            out->data32[c][i] = in->data32[c][i];¦(void) pr;              /* copy the sound here */⟫
    return CLAP_PROCESS_CONTINUE;`, CREATE_SOLVED);
const PASS_TEST = harness(S`    static float in[9600], out[9600];
    for (int i = 0; i < 9600; i++) in[i] = 0.5f * ww_frand();
    const clap_plugin_t *p = h_make();
    h_on(p, 48000, 480);
    uint32_t sizes[3] = { 480, 64, 1 };
    for (int k = 0; k < 3; k++) {
        h_run(p, in, out, 9600, sizes[k], NULL, 0);
        T(!h_fault[0] && h_differ(in, out, 9600) == 0 && h_differ(in, h_right, 9600) == 0, "blocks of %u samples: %s", sizes[k], h_fault[0] ? h_fault : "what goes in comes out, left and right");
    }
    h_run(p, in, out, 1000, 480, NULL, 0);
    T(!h_fault[0] && h_differ(in, out, 1000) == 0, "1000 samples as 480 + 480 + 40: the last block is shorter");
    h_inplace = true;
    h_run(p, in, out, 9600, 128, NULL, 0);
    T(!h_fault[0] && h_differ(in, out, 9600) == 0, "input and output in the same memory: still right");
    h_inplace = false;
    float *one[1] = { in }, *two[1] = { out };
    clap_audio_buffer_t ab = { one, NULL, 1, 0, 0 }, bb = { two, NULL, 1, 0, 0 };
    clap_process_t pr = { 0, 64, NULL, &ab, &bb, 1, 1, &h_in, &h_out };
    memset(out, 0, sizeof out);
    T(p->process(p, &pr) == CLAP_PROCESS_CONTINUE && h_differ(in, out, 64) == 0, "a track with one channel works, and the answer is CLAP_PROCESS_CONTINUE");
    h_off(p); h_drop(p);`);

const LOWPASS = S`
#include <clap/clap.h>
#include <string.h>
#define PLUG_NAME "Soften"

/* what ONE copy of the plug-in remembers */
typedef struct {
    ⟪float last[2];           /* the filter's memory */¦int nothing_yet;⟫
} Plug;

static void setup(Plug *me) { memset(me, 0, sizeof *me); }

static bool activate(const clap_plugin_t *p, double rate,
                     uint32_t min, uint32_t max)
{
    (void) p; (void) rate; (void) min; (void) max;
    return true;
}

static clap_process_status
process(const clap_plugin_t *p, const clap_process_t *pr)
{
    ⟪Plug *me = p->plugin_data;¦Plug *me = p->plugin_data; (void) me;
    static float last[2];⟫
    for (uint32_t c = 0; c < 2; c++) {
        const float *in = pr->audio_inputs[0].data32[c];
        float *out = pr->audio_outputs[0].data32[c];
        for (uint32_t i = 0; i < pr->frames_count; i++) {
            ⟪me->last[c] += 0.05f * (in[i] - me->last[c]);
            out[i] = me->last[c];¦last[c] += 0.05f * (in[i] - last[c]);
            out[i] = last[c];⟫
        }
    }
    return CLAP_PROCESS_CONTINUE;
}
static const void *get_extension(const clap_plugin_t *p,
                                 const char *id)
{ (void) p; (void) id; return NULL; }

/* entry, factory, descriptor, create, destroy: lesson 1 */
#include "shell.h"
`;
const LOWPASS_TEST = harness(S`    static float loud[4800], none[4800], alone[4800], a[4800], b[4800];
    for (int i = 0; i < 4800; i++) loud[i] = i / 40 % 2 ? 0.8f : -0.8f;
    const clap_plugin_t *p = h_make();
    h_on(p, 48000, 480);
    h_run(p, loud, alone, 4800, 480, NULL, 0);
    T(h_peak(alone, 2400, 4800) > 0.3f && h_jump(alone, 0, 4800) < 0.1f, "one copy on its own softens the wave");
    h_off(p); h_drop(p);
    p = h_make();
    const clap_plugin_t *q = h_make();
    h_on(p, 48000, 480); h_on(q, 48000, 480);
    for (int at = 0; at < 4800; at += 480) {
        h_run(p, loud + at, a + at, 480, 480, NULL, 0);
        h_run(q, none + at, b + at, 480, 480, NULL, 0);
    }
    h_plot("the_silent_track/what_comes_out", b, 0, 1440, 4);
    T(h_peak(b, 0, 4800) == 0, "a second copy, on a silent track, stays silent (loudest sample: %.3f)", h_peak(b, 0, 4800));
    T(h_differ(a, alone, 4800) < 1e-6, "the first copy sounds the same with or without company");
    H_CLEAN("both copies");
    h_off(p); h_off(q); h_drop(p); h_drop(q);`);

const clap = {
  id: 'clap', chapter: 'going deep', chapterNote: 'a CLAP plug-in in C, from the first line to one that survives a torture test',
  title: 'a plug-in from nothing', minutes: 24, bench: 'deep', lang: 'c',
  blurb: 'the entry, the factory, the descriptor, and sound passing through: a real CLAP plug-in without a framework',
  steps: [
    step({
      say: `<p>JUCE wrote the outside of your plug-ins for you. In this chapter you write it yourself, in C, for
        <b>CLAP</b>: an open plug-in format with a small, readable interface. A <code>.clap</code> is a shared library, a
        program without a <code>main</code> that another program loads (on a Mac it sits inside a folder that looks like one file).</p>
        <p>The host, your DAW, opens the file and looks for one name: <code>clap_entry</code>. That is a struct with the CLAP
        version and pointers to three functions: <code>init</code> (the file was loaded), <code>deinit</code> (it goes away) and
        <code>get_factory</code> (give me the thing with this name). A <b>factory</b> is the object that makes plug-ins.</p>
        <p><code>strcmp(a, b)</code> compares two texts and gives 0 when they are equal. <code>a == b</code> would only
        compare two addresses. <code>(void) path;</code> says: yes, this one is unused on purpose.</p>`,
      task: 'Fill in the three functions in <code>clap_entry</code>, and let <code>entry_get_factory</code> give <code>&amp;factory</code> for <code>CLAP_PLUGIN_FACTORY_ID</code> and <code>NULL</code> for any other name.',
      src: ENTRY, harness: ENTRY_TEST,
      hints: ['The struct wants names of functions, without brackets: <code>entry_init, entry_deinit, entry_get_factory</code>.', '<code>if (strcmp(id, CLAP_PLUGIN_FACTORY_ID) == 0) return &amp;factory;</code>'],
    }),
    step({
      say: `<p>Now the factory. The host asks how many kinds of plug-in are in this file, and gets a <b>descriptor</b> for each:
        a card with its id, its name, its maker. The host can show it in a list without starting the plug-in.</p>
        <p>The <b>id</b> is written backwards like a web address, and it never changes once people have it: a saved song finds
        your plug-in by its id. The name can change.</p>
        <p><code>features</code> is a list of texts, so hosts know which menu to put you in. Nobody passes its length along.
        Lists like that end in <code>NULL</code>, an address that points nowhere, and the host reads until it meets one.</p>`,
      task: 'End the list of features. Then let the factory say it has one plug-in, give its descriptor for index 0, and <code>NULL</code> for every other index.',
      src: DESC, harness: DESC_TEST,
      hints: ['Without the NULL the host reads on into whatever lies behind the list.', '<code>return index == 0 ? &amp;descriptor : NULL;</code>'],
    }),
    step({
      say: `<p>Someone drags your plug-in onto a track. The host calls <code>create_plugin</code> with your id and wants a
        <code>clap_plugin_t</code> back: a table of functions, plus one free pointer, <code>plugin_data</code>, that is yours.</p>
        <p>On two tracks there are two of you, so every copy (an <b>instance</b>) needs its own memory. <code>calloc(1, size)</code>
        gives memory with every byte set to zero. The first field of <code>Instance</code> is the table; copy <code>TABLE</code> into
        it, and point <code>plugin_data</code> at the instance, so that every later call finds its way home.</p>
        <p>The life of an instance, always in this order: <code>init</code>, <code>activate</code> (here is the sample rate),
        <code>start_processing</code>, <code>process</code> again and again, <code>stop_processing</code>, <code>deactivate</code>,
        <code>destroy</code>.</p>`,
      task: 'Write <code>create</code>: a wrong id gives <code>NULL</code>, a right one a new instance that remembers its host. Then let <code>destroy</code> give the memory back.',
      src: CREATE, harness: CREATE_TEST,
      hints: ['<code>Instance *me = calloc(1, sizeof *me);</code> and check that it isn\'t NULL.', '<code>me->plugin = TABLE; me->plugin.plugin_data = me;</code> Then return <code>&amp;me->plugin</code>.', 'destroy gets the table; the memory to free is <code>p->plugin_data</code>.'],
    }),
    step({
      say: `<p>The sound. For every block the host calls <code>process</code> with one struct, <code>clap_process_t</code>:</p>
        <ul><li><code>frames_count</code>: how many samples this block has. It may differ every time.</li>
        <li><code>audio_inputs[0]</code> and <code>audio_outputs[0]</code>: the first stereo pair in and out. Each has a
        <code>channel_count</code>, and <code>data32[c][i]</code> is sample <code>i</code> of channel <code>c</code>.</li></ul>
        <p>What lies in the output before you write is rubbish, so every sample must be written. Input and output may be the
        same memory: read a sample before you overwrite it. The answer <code>CLAP_PROCESS_CONTINUE</code> means: call me again.</p>`,
      task: 'Copy every sample of every channel from input to output.',
      src: PASS, harness: PASS_TEST,
      hints: ['Two loops: <code>c</code> up to <code>channel_count</code>, inside it <code>i</code> up to <code>pr->frames_count</code>.', '<code>out->data32[c][i] = in->data32[c][i];</code>'],
    }),
    step({
      say: `<p>What you have now is a complete CLAP plug-in: built as a shared library, a DAW could load it.</p>
        <p>So, a bug hunt. This plug-in, Soften, is a one-pole low-pass. On one track it is fine. Put it on two, and the second
        track hums along with the first, even when it is silent. The plot shows what comes out of the silent one.</p>
        <p>The half you just wrote is the same for every plug-in, so from here on it is in <code>shell.h</code>, included at the bottom. Above it you
        write a struct called <code>Plug</code> (what one instance remembers), <code>setup</code> (its starting values),
        <code>activate</code>, <code>process</code> and <code>get_extension</code>. <code>p->plugin_data</code> is your <code>Plug</code>.</p>`,
      task: 'Find out why the two copies hear each other, and make every copy keep to itself.',
      src: LOWPASS, harness: LOWPASS_TEST,
      hints: ['A <code>static</code> variable inside a function exists once in the whole program. How many copies of the plug-in use it?', 'Move <code>float last[2];</code> into <code>Plug</code> and write <code>me->last[c]</code>.'],
    }),
    {
      quiz: { q: 'Your next plug-in has a delay of up to two seconds. The memory it needs depends on the sample rate. Where do you allocate it?',
        options: ['in <code>process</code>, the first time it is called', 'in <code>activate</code>, and free it in <code>deactivate</code>', 'in <code>create_plugin</code>, for 48000 samples a second'], answer: 1,
        why: 'Yes. activate is the first moment you know the sample rate, and it does not run on the audio thread, so taking memory is fine there. The host calls it again when the rate changes.',
        wrong: { 0: 'By then sound is already running, and asking for memory can take longer than the block lasts. A later lesson measures that.', 2: 'The rate isn\'t known yet there. At 96000 the delay would be half as long as promised.' } },
    },
  ],
  outro: 'Entry, factory, descriptor, instance, process: the whole outside of a plug-in, and you wrote it. The free tool <a href="https://github.com/free-audio/clap-validator">clap-validator</a> checks a built .clap for many of the same things.',
};

// ------------------------------------------------------------------ 2: params

const P_TOP = S`
#include <clap/clap.h>
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

enum { LEVEL, PAN, COUNT };          /* places in our array */
static const clap_id IDS[COUNT] = { 10, 20 };
static const double LOW[COUNT]  = { -60, -1 };
static const double HIGH[COUNT] = {   6,  1 };

typedef struct { double value[COUNT]; } Plug;
static void setup(Plug *me) { memset(me, 0, sizeof *me); }

static int find(clap_id id)          /* id -> place, or -1 */
{
    for (int i = 0; i < COUNT; i++)
        if (IDS[i] == id) return i;
    return -1;
}
`;
const P_LAZY = S`
static bool activate(const clap_plugin_t *p, double rate,
                     uint32_t min, uint32_t max)
{
    (void) p; (void) rate; (void) min; (void) max;
    return true;
}
`;
const P_SILENT = P_LAZY + S`static clap_process_status
process(const clap_plugin_t *p, const clap_process_t *pr)
{ (void) p; (void) pr; return CLAP_PROCESS_CONTINUE; }
`;
const P_COUNT = S`
static uint32_t count(const clap_plugin_t *p)
{ (void) p; return COUNT; }
`;
const P_INFO = S`static bool get_info(const clap_plugin_t *p, uint32_t index,
                     clap_param_info_t *info)
{
    (void) p;
    if (index >= COUNT) return false;
    memset(info, 0, sizeof *info);
    info->id = IDS[index];
    info->flags = CLAP_PARAM_IS_AUTOMATABLE;
    info->min_value = LOW[index];
    info->max_value = HIGH[index];
    info->default_value = 0;
    snprintf(info->name, sizeof info->name, "%s",
             index == LEVEL ? "Level" : "Pan");
    return true;
}
static bool get_value(const clap_plugin_t *p, clap_id id,
                      double *out)
{
    Plug *me = p->plugin_data;
    int i = find(id);
    if (i < 0) return false;
    *out = me->value[i];
    return true;
}
`;
const P_EXT = (toText, toValue, flush) => S`
static const clap_plugin_params_t PARAMS = {
    count, get_info, get_value, ${toText}, ${toValue}, ${flush}
};
static const void *get_extension(const clap_plugin_t *p,
                                 const char *id)
{
    (void) p;
    if (strcmp(id, CLAP_EXT_PARAMS) == 0) return &PARAMS;
    return NULL;
}
#include "shell.h"
`;
const between = (text, from, to) => text.slice(text.indexOf(from), text.indexOf(to));
const INFO = P_TOP + P_SILENT + P_COUNT + S`static bool get_info(const clap_plugin_t *p, uint32_t index,
                     clap_param_info_t *info)
{
    (void) p;
    ⟪${between(P_INFO, 'if (index', '    return true;\n}\nstatic bool get_value').trim()}
    return true;¦(void) index; (void) info;
    return false;⟫
}
static bool get_value(const clap_plugin_t *p, clap_id id,
                      double *out)
{
    Plug *me = p->plugin_data;
    ⟪int i = find(id);
    if (i < 0) return false;
    *out = me->value[i];
    return true;¦(void) me; (void) id; (void) out;
    return false;⟫
}
` + P_EXT('NULL', 'NULL', 'NULL');
const P_GET = S`    const clap_plugin_t *p = h_make();
    const clap_plugin_params_t *x = p->get_extension(p, CLAP_EXT_PARAMS);`;
const INFO_TEST = harness(P_GET + S`
    clap_param_info_t a, b;
    memset(&a, 0x55, sizeof a); memset(&b, 0x55, sizeof b);
    bool ok = x->get_info(p, 0, &a) && x->get_info(p, 1, &b);
    T(ok, "there is something to read about index 0 and index 1");
    if (ok) {
        T(a.id == 10 && b.id == 20, "their ids are 10 and 20 (they say %u and %u)", a.id, b.id);
        T(!strcmp(a.name, "Level") && !strcmp(b.name, "Pan"), "they are called Level and Pan");
        T(a.min_value == -60 && a.max_value == 6 && b.min_value == -1 && b.max_value == 1, "Level goes from %g to %g, Pan from %g to %g", a.min_value, a.max_value, b.min_value, b.max_value);
        T(a.default_value == 0 && b.default_value == 0, "both start at 0");
        T(a.flags == CLAP_PARAM_IS_AUTOMATABLE && b.flags == CLAP_PARAM_IS_AUTOMATABLE, "both can be automated, and no other flag is set by accident");
        T(a.module[0] == 0 && b.module[0] == 0, "the text you didn't use is empty, not rubbish");
    }
    T(!x->get_info(p, 2, &a), "index 2 doesn't exist: false");
    double v = 99;
    ((Plug *) p->plugin_data)->value[PAN] = 0.25;
    T(x->get_value(p, 20, &v) && v == 0.25, "get_value by id 20 finds Pan's value");
    T(!x->get_value(p, 1, &v), "get_value for id 1 says false: 1 is an index here, not an id");`);

const TEXT = P_TOP + P_SILENT + P_COUNT + P_INFO + S`
static bool to_text(const clap_plugin_t *p, clap_id id,
                    double value, char *out, uint32_t size)
{
    (void) p;
    ⟪if (id == IDS[PAN])
        snprintf(out, size, "%.2f", value);
    else if (id == IDS[LEVEL] && value <= LOW[LEVEL])
        snprintf(out, size, "off");
    else if (id == IDS[LEVEL])
        snprintf(out, size, "%.1f dB", value);
    else return false;
    return true;¦(void) id; (void) value; (void) out; (void) size;
    return false;⟫
}
static bool to_value(const clap_plugin_t *p, clap_id id,
                     const char *text, double *out)
{
    (void) p;
    int i = find(id);
    if (i < 0) return false;
    ⟪if (i == LEVEL && strcmp(text, "off") == 0) {
        *out = LOW[LEVEL];
        return true;
    }
    char *end;
    double v = strtod(text, &end);
    if (end == text) return false;       /* no number in it */
    if (!(v >= LOW[i])) v = LOW[i];
    if (v > HIGH[i]) v = HIGH[i];
    *out = v;
    return true;¦(void) text; (void) out;
    return false;⟫
}
` + P_EXT('to_text', 'to_value', 'NULL');
const TEXT_TEST = harness(P_GET + S`
    char t[64] = "", small[4] = "zzz"; double v = 99;
    T(x->value_to_text(p, 10, -6, t, sizeof t) && !strcmp(t, "-6.0 dB"), "Level -6 reads \"%s\" (wanted -6.0 dB)", t);
    T(x->value_to_text(p, 10, -60, t, sizeof t) && !strcmp(t, "off"), "Level -60 reads \"%s\" (wanted off)", t);
    T(x->value_to_text(p, 20, -0.5, t, sizeof t) && !strcmp(t, "-0.50"), "Pan -0.5 reads \"%s\" (wanted -0.50)", t);
    T(!x->value_to_text(p, 99, 0, t, sizeof t), "an id that doesn't exist: false");
    x->value_to_text(p, 10, -12.5, small, 3);
    T(small[3] == 0 && strlen(small) < 3, "with room for only 3 characters it stays inside them");
    T(x->text_to_value(p, 10, "-12.5 dB", &v) && v == -12.5, "the text -12.5 dB gives %g", v);
    T(x->text_to_value(p, 10, "3", &v) && v == 3, "3, without dB, gives %g", v);
    T(x->text_to_value(p, 10, "off", &v) && v == -60, "off gives %g", v);
    T(x->text_to_value(p, 20, "7", &v) && v == 1, "Pan 7 is too far: %g", v);
    T(!x->text_to_value(p, 10, "loud", &v), "loud is not a number: false");
    int bad = 0;
    for (double d = -59.9; d <= 6; d += 0.1) { if (!x->value_to_text(p, 10, d, t, sizeof t) || !x->text_to_value(p, 10, t, &v) || fabs(v - d) > 0.051) bad++; }
    T(bad == 0, "660 levels to text and back: %d come back wrong", bad);`);

const P_APPLY = S`
static void apply(Plug *me, const clap_event_header_t *e)
{
    if (e->space_id != CLAP_CORE_EVENT_SPACE_ID) return;
    if (e->type != CLAP_EVENT_PARAM_VALUE) return;
    const clap_event_param_value_t *v = (const void *) e;
    int i = find(v->param_id);
    if (i >= 0) me->value[i] = v->value;
}
`;
const P_RENDER = S`
/* samples from .. to-1, with the values as they are now */
static void render(Plug *me, const clap_process_t *pr,
                   uint32_t from, uint32_t to)
{
    double level = pow(10, me->value[LEVEL] / 20);
    double pan = me->value[PAN];
    float g[2];
    g[0] = (float) (level * (pan > 0 ? 1 - pan : 1));
    g[1] = (float) (level * (pan < 0 ? 1 + pan : 1));
    for (uint32_t c = 0; c < 2; c++) {
        const float *in = pr->audio_inputs[0].data32[c];
        float *out = pr->audio_outputs[0].data32[c];
        for (uint32_t i = from; i < to; i++)
            out[i] = g[c] * in[i];
    }
}
`;
const P_NOEXT = S`
/* the list of parameters is left out here: a shorter page */
static const void *get_extension(const clap_plugin_t *p,
                                 const char *id)
{ (void) p; (void) id; return NULL; }
#include "shell.h"
`;
const APPLY = P_TOP + P_LAZY + S`
static void apply(Plug *me, const clap_event_header_t *e)
{
    ⟪${between(P_APPLY, 'if (e->space', '\n}\n')}¦(void) me; (void) e;⟫
}
` + P_RENDER + S`
static clap_process_status
process(const clap_plugin_t *p, const clap_process_t *pr)
{
    Plug *me = p->plugin_data;
    const clap_input_events_t *ev = pr->in_events;
    for (uint32_t i = 0; i < ev->size(ev); i++)
        apply(me, ev->get(ev, i));
    render(me, pr, 0, pr->frames_count);
    return CLAP_PROCESS_CONTINUE;
}
` + P_NOEXT;
const APPLY_TEST = harness(S`    Plug m; setup(&m);
    HEvent e = h_param(0, 10, -6);
    apply(&m, &e.e.header);
    T(m.value[LEVEL] == -6 && m.value[PAN] == 0, "an event for id 10 sets Level to %g and leaves Pan alone", m.value[LEVEL]);
    e = h_param(0, 20, 0.5); apply(&m, &e.e.header);
    T(m.value[PAN] == 0.5 && m.value[LEVEL] == -6, "an event for id 20 sets Pan to %g", m.value[PAN]);
    Plug was = m;
    e = h_param(0, 77, 3); apply(&m, &e.e.header);
    T(!memcmp(&m, &was, sizeof m), "an id that doesn't exist changes nothing");
    e = h_param(0, 10, 3); e.e.header.space_id = 12; apply(&m, &e.e.header);
    T(!memcmp(&m, &was, sizeof m), "an event from another space changes nothing, whatever its type number");
    e = h_param(0, 10, 3); e.e.header.type = CLAP_EVENT_PARAM_GESTURE_BEGIN; apply(&m, &e.e.header);
    T(!memcmp(&m, &was, sizeof m), "an event of another type changes nothing");
    static float in[256], out[256];
    for (int i = 0; i < 256; i++) in[i] = 0.5f;
    const clap_plugin_t *p = h_make(); h_on(p, 48000, 256);
    e = h_param(0, 10, -20); h_run(p, in, out, 256, 256, &e, 1);
    T(!h_fault[0] && fabsf(out[255] - 0.05f) < 1e-6f, "in a block: 0.5 at -20 dB becomes %.3f", out[255]);`);

const SPLIT = P_TOP + P_LAZY + P_APPLY + P_RENDER + S`
static clap_process_status
process(const clap_plugin_t *p, const clap_process_t *pr)
{
    Plug *me = p->plugin_data;
    const clap_input_events_t *ev = pr->in_events;
    ⟪uint32_t from = 0;
    for (uint32_t i = 0; i < ev->size(ev); i++) {
        const clap_event_header_t *e = ev->get(ev, i);
        render(me, pr, from, e->time);
        from = e->time;
        apply(me, e);
    }
    render(me, pr, from, pr->frames_count);¦for (uint32_t i = 0; i < ev->size(ev); i++)
        apply(me, ev->get(ev, i));
    render(me, pr, 0, pr->frames_count);⟫
    return CLAP_PROCESS_CONTINUE;
}
` + P_NOEXT;
const SPLIT_HELP = S`
static float in[1764], out[1764], want[1764], first[1764];
static HEvent ev[8];
static void expect(int n) {          /* slowly, one sample at a time */
    double v[2] = { 0, 0 }; int k = 0;
    for (long i = 0; i < 1764; i++) {
        for (; k < n && ev[k].at <= i; k++) v[ev[k].e.param.param_id == 10 ? 0 : 1] = ev[k].e.param.value;
        want[i] = (float) (pow(10, v[0] / 20) * (v[1] > 0 ? 1 - v[1] : 1) * in[i]);
    }
}
static long wrong_at(const float *a) { for (long i = 0; i < 1764; i++) if (fabsf(a[i] - want[i]) > 1e-5f) return i; return -1; }`;
const SPLIT_TEST = harness(S`    for (int i = 0; i < 1764; i++) in[i] = 0.5f;
    ev[0] = h_param(37, 10, -6); ev[1] = h_param(200, 10, -30); ev[2] = h_param(300, 20, 0.5); ev[3] = h_param(301, 10, 0); ev[4] = h_param(1000, 20, 0);
    expect(5);
    const clap_plugin_t *p = h_make();
    uint32_t sizes[4] = { 441, 64, 7, 1 };
    for (int k = 0; k < 4; k++) {
        setup(p->plugin_data); h_on(p, 44100, 441);
        h_run(p, in, out, 1764, sizes[k], ev, 5);
        if (!k) memcpy(first, out, sizeof out);
        long w = wrong_at(out);
        char say[60]; snprintf(say, sizeof say, w < 0 ? "every change lands on its own sample" : "wrong from sample %ld on", w);
        T(w < 0 && !h_fault[0], "blocks of %u: %s", sizes[k], h_fault[0] ? h_fault : say);
        h_off(p);
    }
    h_plot("level_in_blocks_of_441/yours", first, 0, 500, 1);
    h_plot("level_in_blocks_of_441/asked_for", want, 0, 500, 1);`, SPLIT_HELP);

const LOST = P_TOP + P_LAZY + P_COUNT + P_INFO + P_APPLY + P_RENDER + S`
static clap_process_status
process(const clap_plugin_t *p, const clap_process_t *pr)
{
    Plug *me = p->plugin_data;
    const clap_input_events_t *ev = pr->in_events;
    uint32_t from = 0;
    for (uint32_t i = 0; i < ev->size(ev); i++) {
        const clap_event_header_t *e = ev->get(ev, i);
        ⟪if (e->time > from) render(me, pr, from, e->time);
        from = e->time;¦/* nothing to render in between? skip it */
        if (i > 0 && e->time == from) continue;
        /* one sample left? not worth it */
        if (e->time == pr->frames_count - 1) break;
        render(me, pr, from, e->time);
        from = e->time;⟫
        apply(me, e);
    }
    render(me, pr, from, pr->frames_count);
    return CLAP_PROCESS_CONTINUE;
}
static void flush(const clap_plugin_t *p,
                  const clap_input_events_t *ev,
                  const clap_output_events_t *out)
{
    (void) out;
    ⟪for (uint32_t i = 0; i < ev->size(ev); i++)
        apply(p->plugin_data, ev->get(ev, i));¦(void) p; (void) ev;       /* still to write */⟫
}
` + P_EXT('NULL', 'NULL', 'flush');
const LOST_TEST = harness(S`    for (int i = 0; i < 1764; i++) in[i] = 0.5f;
    const clap_plugin_t *p = h_make(); h_on(p, 44100, 441);
    ev[0] = h_param(100, 10, -6); ev[1] = h_param(100, 20, 0.5); expect(2);
    h_run(p, in, out, 1764, 441, ev, 2);
    long w = wrong_at(out);
    T(w < 0 && !h_fault[0], "Level and Pan, both at sample 100: %s", w < 0 ? "both arrive" : "one of them got lost");
    h_plot("both_at_sample_100/yours", out, 0, 300, 1); h_plot("both_at_sample_100/asked_for", want, 0, 300, 1);
    setup(p->plugin_data);
    ev[0] = h_param(440, 10, -20); expect(1);
    h_run(p, in, out, 1764, 441, ev, 1);
    w = wrong_at(out);
    T(w < 0 && !h_fault[0], "a change on the last sample of a block: %s", w < 0 ? "it arrives" : "it never happens");
    setup(p->plugin_data);
    ev[0] = h_param(0, 10, -20); ev[1] = h_param(0, 10, -6); ev[2] = h_param(0, 20, 0.5); expect(3);
    h_run(p, in, out, 1764, 441, ev, 3);
    T(wrong_at(out) < 0 && !h_fault[0], "three changes on sample 0, two for Level: the last one counts");
    h_off(p);
    const clap_plugin_params_t *x = p->get_extension(p, CLAP_EXT_PARAMS);
    HEvent e = h_param(0, 10, -40); h_ins[0] = e.e; h_nin = 1;
    x->flush(p, &h_in, &h_out);
    double v = 0; x->get_value(p, 10, &v);
    T(v == -40, "a knob turned while no sound runs, through flush: Level is %g (wanted -40)", v);`, SPLIT_HELP);

const params = {
  id: 'params', title: 'parameters and their events', minutes: 26, bench: 'deep', lang: 'c',
  blurb: 'ids and ranges, text for people, and automation that lands on the exact sample',
  steps: [
    step({
      say: `<p>A host can do much more with your plug-in once it knows its <b>parameters</b>: draw knobs, record automation,
        put them on a controller. It asks for that through an <b>extension</b>: it calls <code>get_extension</code> with
        the name <code>CLAP_EXT_PARAMS</code>, and gets a table with six functions back.</p>
        <p>Every parameter has an <b>index</b>, its place in the list, and an <b>id</b>, a number that is its real name. Songs store the id. Here
        Level has id 10 and Pan has id 20, and <code>find</code> turns an id into a place in our array.</p>
        <p><code>clap_param_info_t</code> has the fields <code>id</code>, <code>flags</code>, <code>name</code>,
        <code>min_value</code>, <code>max_value</code>, <code>default_value</code>, and a few you can leave empty. The struct is the host's memory and may be
        full of rubbish, so wipe it with <code>memset(info, 0, sizeof *info)</code> first.</p>`,
      task: 'Write <code>get_info</code> (an index past the end gives <code>false</code>; the flag is <code>CLAP_PARAM_IS_AUTOMATABLE</code>) and <code>get_value</code>, which gets an id.',
      src: INFO, harness: INFO_TEST,
      hints: ['The ranges are in LOW and HIGH; both defaults are 0.', '<code>name</code> is an array inside the struct: <code>snprintf(info->name, sizeof info->name, "%s", index == LEVEL ? "Level" : "Pan");</code>', 'get_value: <code>int i = find(id);</code>, false when that is -1, else <code>*out = me->value[i];</code>'],
    }),
    step({
      say: `<p>The host shows a number next to the knob, and people type numbers into it. Only you know that -6 means
        <code>-6.0 dB</code> and that all the way down means <code>off</code>. Two functions translate, and they must agree with each other: text made by the first has to be understood by the second.</p>
        <p><code>snprintf(out, size, ...)</code> writes text and never more than <code>size</code> characters.
        <code>strtod(text, &amp;end)</code> reads a number from the start of a text and points <code>end</code> at what comes after it. If
        <code>end == text</code> there was no number.</p>`,
      task: 'Level reads like <code>-6.0 dB</code>, and <code>off</code> at the bottom. Pan has two decimals. Back again: accept a number with or without dB, accept <code>off</code>, keep it in the range, and say <code>false</code> to text without a number.',
      src: TEXT, harness: TEXT_TEST,
      hints: ['<code>"%.1f dB"</code> gives one decimal, <code>"%.2f"</code> gives two.', 'Check for <code>off</code> with strcmp first, then <code>strtod</code>. It stops at the space before dB by itself.', 'Keep it in the range with LOW[i] and HIGH[i].'],
    }),
    step({
      say: `<p>Changes come in as <b>events</b>. <code>process</code> gets a list, <code>pr->in_events</code>, with two functions:
        <code>size</code> and <code>get</code>. Every event starts with the same header: its <code>type</code>, its
        <code>time</code> (a sample in this block), its <code>size</code>, and a <code>space_id</code>. Space 0,
        <code>CLAP_CORE_EVENT_SPACE_ID</code>, is CLAP's own; other companies can number their events in a space of their own, so the
        same type number can mean something else there.</p>
        <p>Once you know the type you may look at the address as the bigger struct it really is: a <code>clap_event_param_value_t</code>,
        with <code>param_id</code> and <code>value</code>.</p>`,
      task: 'Write <code>apply</code>: check the space, check that the type is <code>CLAP_EVENT_PARAM_VALUE</code>, and set the value that belongs to the id. Ignore everything else.',
      src: APPLY, harness: APPLY_TEST,
      hints: ['<code>const clap_event_param_value_t *v = (const void *) e;</code>', '<code>find(v->param_id)</code> gives -1 for an id you don\'t have.'],
    }),
    step({
      say: `<p>This works, but look at the plot after a run: a change meant for sample 37 happens at the start of the block.
        With blocks of 441 samples at 44100 Hz that is up to 10 milliseconds early, and it moves when someone picks another block size. The
        same song would sound different on another computer.</p>
        <p>The events are sorted by time, so there is a neat way: render up to the event, apply it, go on from there, and render the rest at the
        end. <code>render(me, pr, from, to)</code> does the samples from <code>from</code> up to, not including, <code>to</code>.</p>`,
      task: 'Split the block at the events, so that every change lands on its own sample.',
      src: SPLIT, harness: SPLIT_TEST,
      hints: ['Keep <code>uint32_t from = 0;</code>. For each event: render from <code>from</code> to <code>e->time</code>, then <code>from = e->time</code>, then apply.', 'After the loop there is still a piece left, up to <code>pr->frames_count</code>.'],
    }),
    step({
      say: `<p>Someone made the split "faster" and since then changes go missing, but only sometimes. That is what bugs with events are like: they need the
        right two things at the right moment. Both shortcuts have a comment that sounds reasonable.</p>
        <p>And one function is empty. When no sound runs, <code>process</code> isn't called, but people still turn knobs. Then the host
        hands the same events to <code>flush</code>.</p>`,
      task: 'Repair <code>process</code> so no change gets lost, and write <code>flush</code>.',
      src: LOST, harness: LOST_TEST,
      hints: ['Skipping the <i>rendering</i> is fine when there is nothing in between. What else does <code>continue</code> skip?', 'After <code>break</code> the event is never applied, and the next block doesn\'t bring it again.', 'flush: the same loop, only with <code>apply(p->plugin_data, ...)</code>.'],
    }),
    {
      quiz: { q: 'In version 2 you throw Pan (id 20) out and add Width. Which id does Width get?',
        options: ['20: it takes the free place', '30, or any number that was never used', '1: ids should follow the list'], answer: 1,
        why: 'Yes. Old songs still have automation for id 20. With a fresh id it is ignored; with id 20 it would suddenly move the width.',
        wrong: { 0: 'Then the pan automation in an old song starts turning the width.', 2: 'An id isn\'t a place in the list. The list may change; ids that are used stay.' } },
    },
  ],
  outro: 'Ids that never change, text both ways, and every change on its own sample whatever the block size. Next: what process may not do.',
};

// ------------------------------------------------------------------ 3: thread

const ECHO = S`
#include "watch.h"       /* counts what process may not do */
#include <clap/clap.h>
#include <string.h>
#define HAS_DEACTIVATE

typedef struct {
    float *memory;           /* left, right, left ... */
    uint32_t length, at;     /* how long, and where we are */
} Plug;
static void setup(Plug *me) { memset(me, 0, sizeof *me); }

/* not the audio thread: here you may take your time */
static bool activate(const clap_plugin_t *p, double rate,
                     uint32_t min, uint32_t max)
{
    Plug *me = p->plugin_data;
    (void) min; (void) max;
    ⟪me->at = 0;
    me->length = (uint32_t) (rate * 0.25);
    me->memory = calloc(2 * me->length, sizeof(float));
    return me->memory != NULL;¦(void) me; (void) rate;
    return true;⟫
}
static void deactivate(const clap_plugin_t *p)
{
    Plug *me = p->plugin_data;
    free(me->memory);
    me->memory = NULL;
}
/* the audio thread: an echo after a quarter of a second */
static clap_process_status
process(const clap_plugin_t *p, const clap_process_t *pr)
{
    Plug *me = p->plugin_data;
    ⟪¦if (me->memory == NULL) {
        me->length = 12000;
        me->memory = calloc(2 * me->length, sizeof(float));
        printf("echo: %u samples\n", me->length);
    }
    ⟫for (uint32_t i = 0; i < pr->frames_count; i++) {
        for (int c = 0; c < 2; c++) {
            float *old = &me->memory[2 * me->at + c];
            float in = pr->audio_inputs[0].data32[c][i];
            pr->audio_outputs[0].data32[c][i] =
                in + 0.5f * *old;
            *old = in;
        }
        if (++me->at == me->length) me->at = 0;
    }
    return CLAP_PROCESS_CONTINUE;
}
static const void *get_extension(const clap_plugin_t *p,
                                 const char *id)
{ (void) p; (void) id; return NULL; }
#include "shell.h"
`;
const ECHO_TEST = harness(S`    static float in[48000], out[48000];
    in[0] = 1;
    const clap_plugin_t *p = h_make();
    double rates[2] = { 48000, 96000 };
    for (int k = 0; k < 2; k++) {
        watch_calls = 0;
        if (!h_on(p, rates[k], 512)) { T(0, "activate said no"); break; }
        h_run(p, in, out, 48000, 512, NULL, 0);
        T(watch_calls == 0, "at %g Hz: process asked for memory or printed %d times (wanted 0)", rates[k], watch_calls);
        long at = 0; for (long i = 1; i < 48000 && !at; i++) if (out[i] != 0) at = i;
        T(at == (long) (rates[k] / 4) && out[at] == 0.5f, "at %g Hz: the echo comes after %.3f seconds", rates[k], at / rates[k]);
        H_CLEAN("the sound");
        h_off(p);
    }
    h_drop(p);`);

const SHARED = S`
#include <stdatomic.h>

typedef struct {
    ⟪_Atomic float level;     /* window -> sound */
    _Atomic float meter;     /* sound -> window */¦float level;             /* window -> sound */
    float meter;             /* sound -> window */⟫
} Shared;

/* the main thread: someone drags the knob */
void turn_knob(Shared *s, float level)
{
    ⟪atomic_store_explicit(&s->level, level,
                          memory_order_relaxed);¦s->level = level;⟫
}
/* the audio thread, once a block */
float next_block(Shared *s, float loudest)
{
    ⟪atomic_store_explicit(&s->meter, loudest,
                          memory_order_relaxed);
    return atomic_load_explicit(&s->level,
                                memory_order_relaxed);¦s->meter = loudest;
    return s->level;⟫
}
/* the main thread: draw the meter */
float read_meter(Shared *s)
{
    ⟪return atomic_load_explicit(&s->meter,
                                memory_order_relaxed);¦return s->meter;⟫
}
`;
const SHARED_TEST = plain(S`    pthread_t t;
    turn_knob(&sh, 0);
    pthread_create(&t, NULL, sound, NULL);
    int bad = 0; float was = 0;
    for (int i = 0; i <= 20000; i++) {
        turn_knob(&sh, (float) i);
        float m = read_meter(&sh);
        if (m < was || m != (float) (int) m) bad++;
        was = m;
    }
    pthread_join(t, NULL);
    last = next_block(&sh, 20000);
    T(back == 0 && last == 20000, "the audio thread saw the knob move forwards only, and ended at %g", last);
    T(bad == 0 && read_meter(&sh) == 20000, "the window saw the meter do the same");
    T(atomic_is_lock_free(&sh.level), "a float like this needs no lock on this computer");`, S`#include <pthread.h>
#include <stdatomic.h>
static Shared sh; static float last; static int back;
static void *sound(void *x) {
    for (int i = 1; i <= 20000; i++) {
        float v = next_block(&sh, (float) i);
        if (v < last) back++;
        last = v;
    }
    return x;
}`);

const Q_TYPES = S`
#include <stdatomic.h>
#include <stdbool.h>
#include <stdint.h>
#define SIZE 8u              /* a power of two */

typedef struct { uint32_t id; double value; } Change;
typedef struct {
    Change item[SIZE];
    _Atomic uint32_t head;   /* put in so far (window) */
    _Atomic uint32_t tail;   /* taken out so far (sound) */
} Queue;
`;
const QUEUE = Q_TYPES + S`
/* the window's side: false when the queue is full */
bool push(Queue *q, Change c)
{
    uint32_t head = q->head, tail = q->tail;
    ⟪if (head - tail == SIZE) return false;
    q->item[head % SIZE] = c;
    q->head = head + 1;
    return true;¦(void) head; (void) tail; (void) c;
    return false;⟫
}
/* the sound's side: false when there is nothing */
bool pop(Queue *q, Change *out)
{
    uint32_t head = q->head, tail = q->tail;
    ⟪if (head == tail) return false;
    *out = q->item[tail % SIZE];
    q->tail = tail + 1;
    return true;¦(void) head; (void) tail; (void) out;
    return false;⟫
}
`;
const QUEUE_TEST = plain(S`    static Queue q; Change c = { 0, 0 };
    T(!pop(&q, &c), "an empty queue gives nothing");
    T(push(&q, (Change) { 10, -6 }) && push(&q, (Change) { 20, 0.5 }), "two changes go in");
    T(pop(&q, &c) && c.id == 10 && c.value == -6, "the first one in comes out first");
    T(pop(&q, &c) && c.id == 20 && c.value == 0.5 && !pop(&q, &c), "then the second, then nothing");
    int n = 0; while (n < 100 && push(&q, (Change) { (uint32_t) n, n })) n++;
    T(n == 8, "it takes %d changes before it says it is full (wanted 8)", n);
    int bad = 0; for (int i = 0; i < 8; i++) if (!pop(&q, &c) || c.value != i) bad++;
    T(bad == 0 && !pop(&q, &c), "all 8 come out in order, the refused one doesn't");
    q.head = q.tail = 0xFFFFFFFDu;
    n = 0; while (n < 100 && push(&q, (Change) { (uint32_t) n, n })) n++;
    bad = 0; for (int i = 0; i < n; i++) if (!pop(&q, &c) || c.value != i) bad++;
    T(n == 8 && bad == 0 && !pop(&q, &c), "after four billion changes the counters wrap round to 0, and it still works");`);

const ORDER = Q_TYPES + S`
bool push(Queue *q, Change c)
{
    uint32_t head = atomic_load_explicit(&q->head,
                                       memory_order_relaxed);
    uint32_t tail = atomic_load_explicit(&q->tail,
                                       ⟪memory_order_acquire¦memory_order_relaxed⟫);
    if (head - tail == SIZE) return false;
    ⟪q->item[head % SIZE] = c;
    atomic_store_explicit(&q->head, head + 1,
                          memory_order_release);¦atomic_store_explicit(&q->head, head + 1,
                          memory_order_relaxed);
    q->item[head % SIZE] = c;⟫
    return true;
}
bool pop(Queue *q, Change *out)
{
    uint32_t tail = atomic_load_explicit(&q->tail,
                                       memory_order_relaxed);
    uint32_t head = atomic_load_explicit(&q->head,
                                       ⟪memory_order_acquire¦memory_order_relaxed⟫);
    if (head == tail) return false;
    *out = q->item[tail % SIZE];
    atomic_store_explicit(&q->tail, tail + 1,
                          ⟪memory_order_release¦memory_order_relaxed⟫);
    return true;
}
`;
const ORDER_TEST = plain(S`    pthread_t t; Change c; int bad = 0;
    pthread_create(&t, NULL, window, NULL);
    for (int i = 0; i < 20000; i++) {
        while (!pop(&q, &c)) sched_yield();
        if (c.id != (uint32_t) i || c.value != i * 0.5) bad++;
    }
    pthread_join(t, NULL);
    T(bad == 0, "20000 changes from one thread to the other: %d arrived wrong", bad);`, S`#include <pthread.h>
#include <sched.h>
static Queue q;
static void *window(void *x) {
    for (int i = 0; i < 20000; i++) while (!push(&q, (Change) { (uint32_t) i, i * 0.5 })) sched_yield();
    return x;
}`);

const DRAIN = S`
#include <clap/clap.h>
#include <stdatomic.h>
#include <string.h>
#define SIZE 64u

typedef struct { uint32_t id; double value; } Change;
typedef struct {
    Change item[SIZE];
    _Atomic uint32_t head, tail;
} Queue;
static bool push(Queue *q, Change c)
{
    uint32_t head = atomic_load_explicit(&q->head,
                                       memory_order_relaxed);
    if (head - atomic_load_explicit(&q->tail,
              memory_order_acquire) == SIZE) return false;
    q->item[head % SIZE] = c;
    atomic_store_explicit(&q->head, head + 1,
                          memory_order_release);
    return true;
}
static bool pop(Queue *q, Change *out)
{
    uint32_t tail = atomic_load_explicit(&q->tail,
                                       memory_order_relaxed);
    if (tail == atomic_load_explicit(&q->head,
                    memory_order_acquire)) return false;
    *out = q->item[tail % SIZE];
    atomic_store_explicit(&q->tail, tail + 1,
                          memory_order_release);
    return true;
}

typedef struct {
    double gain;             /* parameter 10: 0 to 1 */
    Queue from_window;
} Plug;
static void setup(Plug *me)
{ memset(me, 0, sizeof *me); me->gain = 1; }

/* the window calls this when someone turns the knob */
void knob_turned(Plug *me, double gain)
{ push(&me->from_window, (Change) { 10, gain }); }

static bool activate(const clap_plugin_t *p, double rate,
                     uint32_t min, uint32_t max)
{
    (void) p; (void) rate; (void) min; (void) max;
    return true;
}
/* tell the host: this parameter changed in our window */
static void tell(const clap_output_events_t *out, Change c)
{
    clap_event_param_value_t e;
    memset(&e, 0, sizeof e);
    ⟪e.header.size = sizeof e;
    e.header.time = 0;
    e.header.space_id = CLAP_CORE_EVENT_SPACE_ID;
    e.header.type = CLAP_EVENT_PARAM_VALUE;
    e.param_id = c.id;
    e.value = c.value;¦(void) c;                /* fill the event in */⟫
    e.note_id = -1;          /* -1: for every note, */
    e.port_index = e.channel = e.key = -1; /* everywhere */
    out->try_push(out, &e.header);
}
static clap_process_status
process(const clap_plugin_t *p, const clap_process_t *pr)
{
    Plug *me = p->plugin_data;
    ⟪Change c;
    while (pop(&me->from_window, &c)) {
        me->gain = c.value;
        tell(pr->out_events, c);
    }¦/* empty the queue here */⟫
    for (uint32_t c = 0; c < 2; c++)
        for (uint32_t i = 0; i < pr->frames_count; i++)
            pr->audio_outputs[0].data32[c][i] =
                (float) me->gain
                * pr->audio_inputs[0].data32[c][i];
    return CLAP_PROCESS_CONTINUE;
}
static const void *get_extension(const clap_plugin_t *p,
                                 const char *id)
{ (void) p; (void) id; return NULL; }
#include "shell.h"
`;
const DRAIN_TEST = harness(S`    static float in[256], out[256];
    for (int i = 0; i < 256; i++) in[i] = 0.5f;
    const clap_plugin_t *p = h_make(); h_on(p, 48000, 256);
    knob_turned(p->plugin_data, 0.5);
    h_run(p, in, out, 256, 256, NULL, 0);
    T(!h_fault[0] && out[0] == 0.25f, "the knob goes to 0.5: the next block plays 0.5 as %.3f", out[0]);
    T(h_nout == 1, "the host hears of it once (%u events)", h_nout);
    clap_event_param_value_t *e = &h_outs[0].param;
    T(h_nout && e->header.type == CLAP_EVENT_PARAM_VALUE && e->header.size == sizeof *e && e->header.space_id == 0 && e->header.time == 0, "as a parameter event with the right size, type, space and time");
    T(h_nout && e->param_id == 10 && e->value == 0.5, "for id %u, with value %g", e->param_id, e->value);
    h_run(p, in, out, 256, 256, NULL, 0);
    T(h_nout == 0 && out[0] == 0.25f, "a block later nothing is sent again, and the gain stays");
    for (int i = 1; i <= 20; i++) knob_turned(p->plugin_data, i / 20.0);
    h_run(p, in, out, 256, 256, NULL, 0);
    T(out[0] == 0.5f && h_nout == 20 && h_outs[19].param.value == 1, "20 turns in one block: all sent, in order, and the last one counts");`);

const thread = {
  id: 'thread', title: 'the audio thread', minutes: 28, bench: 'deep', lang: 'c',
  blurb: 'what process may never do, atomics, and a queue without a lock from the window to the sound',
  steps: [
    step({
      say: `<p>A <b>thread</b> is a line of work inside a program; several run at once. The host calls <code>process</code> on its
        audio thread, and that thread has a deadline: 64 samples at 48000 Hz last 1.3 milliseconds. Be late once and there is a click.</p>
        <p>So on that thread you never do anything whose length you don't know. Asking for memory
        (<code>malloc</code>, <code>calloc</code>, <code>free</code>) may have to wait for another thread. Files and <code>printf</code> go through the system, which may
        make you wait too. Locks are waiting by design. Most of the time it goes well, which is why these bugs reach other people's stages.</p>
        <p><code>watch.h</code> counts those calls while <code>process</code> runs. <code>activate</code> is not on the audio thread and it knows the sample rate.</p>`,
      task: 'Move the memory out of <code>process</code> and into <code>activate</code>, and make the echo a quarter of a second at every sample rate. Drop the printf.',
      src: ECHO, harness: ECHO_TEST,
      hints: ['In activate: <code>me->length = (uint32_t) (rate * 0.25);</code> then calloc, as process did.', 'activate runs again after a deactivate: set <code>me->at = 0</code> too. Return false when calloc gave NULL.'],
    }),
    step({
      say: `<p>The knob is drawn on the main thread and heard on the audio thread. If both touch one ordinary variable at the same
        time, C promises nothing at all: the compiler may keep an old copy, or assume it never changes. That is a <b>data race</b>.</p>
        <p>An <b>atomic</b> variable is made for this: reads and writes happen whole, one after the other. You write
        <code>_Atomic float level;</code> and use <code>atomic_store_explicit(&amp;x, value, order)</code> and
        <code>atomic_load_explicit(&amp;x, order)</code>. For one number that stands on its own the order
        <code>memory_order_relaxed</code> is enough.</p>
        <p>This step runs under the <b>thread sanitizer</b>, a clang tool that watches two real threads and reports every race.</p>`,
      task: 'Make both numbers atomic, and read and write them that way.',
      src: SHARED, harness: SHARED_TEST, san: 'thread', check: clean,
      hints: ['Only the two lines in the struct need <code>_Atomic</code> in front.', '<code>atomic_store_explicit(&amp;s->level, level, memory_order_relaxed);</code>'],
    }),
    step({
      say: `<p>An atomic holds the latest value. Sometimes you want every change, in order, with its id. That takes a <b>queue</b>, and one without a lock
        is short if one thread only puts in and the other only takes out.</p>
        <p>It is an array of 8 places and two counters that only ever go up: <code>head</code>, how many went in, and
        <code>tail</code>, how many came out. The place in the array is the counter <code>% SIZE</code>, so it goes round and round. Each
        counter is written by one thread only.</p>
        <p>A <code>uint32_t</code> starts at 0 again after about four billion. <code>head - tail</code> still comes out right then,
        because the subtraction wraps the same way, and with a power of two <code>% SIZE</code> keeps step as well.</p>`,
      task: 'Write <code>push</code> and <code>pop</code>. When is it empty? When is it full?',
      src: QUEUE, harness: QUEUE_TEST,
      hints: ['Empty: <code>head == tail</code>. Full: <code>head - tail == SIZE</code>.', 'push: first the item in <code>q->item[head % SIZE]</code>, then <code>q->head = head + 1</code>.'],
    }),
    step({
      say: `<p>A bug hunt with two threads. This queue passes the test of the last step, and still the thread sanitizer complains: the reader can see
        the new <code>head</code> before the item is there.</p>
        <p>Part of it is the order of two lines. The rest is subtler: compilers and processors may swap memory operations that don't seem
        to depend on each other, and <code>relaxed</code> allows it. A store with <code>memory_order_release</code> says: everything I wrote before this
        is finished. A load with <code>memory_order_acquire</code> that sees that store also sees everything before it. They work in
        pairs: release by the one who hands over, acquire by the one who receives.</p>`,
      task: 'Repair the queue. There are two hand-overs: a full place goes to the reader through <code>head</code>, an empty one goes back through <code>tail</code>.',
      src: ORDER, harness: ORDER_TEST, san: 'thread', check: clean,
      hints: ['In push the item must be written before <code>head</code> goes up.', 'Storing head: release. Loading head in pop: acquire. The same pair for tail, the other way round.', 'Loading your own counter can stay relaxed: nobody else writes it.'],
    }),
    step({
      say: `<p>Now the queue goes to work in a plug-in. The window calls <code>knob_turned</code>, which pushes a change. The audio thread empties the
        queue at the start of each block.</p>
        <p>The host should hear about it as well, or it can't record what your hand did. <code>process</code> has a second
        list for that, <code>pr->out_events</code>, with <code>try_push</code>. It takes the same kind of event as
        you got in the last lesson. (Real hosts also like to know when a hand grabs the knob and lets go: two small events around the
        changes, <code>CLAP_EVENT_PARAM_GESTURE_BEGIN</code> and <code>_END</code>.)</p>`,
      task: 'In <code>process</code>, pop until the queue is empty: set the gain and tell the host. In <code>tell</code>, fill in the event\'s header, id and value.',
      src: DRAIN, harness: DRAIN_TEST,
      hints: ['<code>Change c; while (pop(&amp;me->from_window, &amp;c)) { ... }</code>', 'The header wants <code>size = sizeof e</code>, <code>time = 0</code>, the core space and <code>CLAP_EVENT_PARAM_VALUE</code>.'],
    }),
    {
      quiz: { q: 'Your reverb loads a new impulse response, two megabytes, while sound is playing. How does it get to the audio thread?',
        options: ['Lock the memory, copy it over, unlock it', 'Load it on another thread, send the pointer through a queue, and send the old pointer back to be freed there', 'Load it on another thread and send the pointer; process frees the old one'], answer: 1,
        why: 'Yes. Swapping a pointer takes no time at all, and both the loading and the freeing happen where waiting is allowed.',
        wrong: { 0: 'While the copy runs the audio thread stands waiting for the lock, and two megabytes can take longer than a block.', 2: 'Nearly. But free is one of the calls that may wait, so the old one has to travel back.' } },
    },
  ],
  outro: 'Take memory in activate, share single numbers as atomics, send lists through a queue, and never wait in process.',
};

// ------------------------------------------------------------------ 4: smooth

const ZIP = S`
#include <clap/clap.h>
#include <math.h>
#include <string.h>

typedef struct {
    float target;            /* where the knob is */
    float now;               /* where the sound is */
    float amount;            /* part of the way, per sample */
} Plug;
static void setup(Plug *me)
{ me->target = me->now = 1; me->amount = 1; }

static bool activate(const clap_plugin_t *p, double rate,
                     uint32_t min, uint32_t max)
{
    Plug *me = p->plugin_data;
    (void) min; (void) max;
    ⟪me->amount = (float) (1 - exp(-1 / (0.010 * rate)));¦(void) me; (void) rate;⟫
    return true;
}
static void render(Plug *me, const clap_process_t *pr,
                   uint32_t from, uint32_t to)
{
    for (uint32_t i = from; i < to; i++) {
        ⟪me->now += me->amount * (me->target - me->now);¦me->now = me->target;⟫
        for (uint32_t c = 0; c < 2; c++)
            pr->audio_outputs[0].data32[c][i] =
                me->now * pr->audio_inputs[0].data32[c][i];
    }
}
static clap_process_status
process(const clap_plugin_t *p, const clap_process_t *pr)
{
    Plug *me = p->plugin_data;
    const clap_input_events_t *ev = pr->in_events;
    uint32_t from = 0;
    for (uint32_t i = 0; i < ev->size(ev); i++) {
        const clap_event_header_t *e = ev->get(ev, i);
        const clap_event_param_value_t *v = (const void *) e;
        render(me, pr, from, e->time);
        from = e->time;
        if (e->space_id == CLAP_CORE_EVENT_SPACE_ID
            && e->type == CLAP_EVENT_PARAM_VALUE)
            me->target = (float) v->value;
    }
    render(me, pr, from, pr->frames_count);
    return CLAP_PROCESS_CONTINUE;
}
static const void *get_extension(const clap_plugin_t *p,
                                 const char *id)
{ (void) p; (void) id; return NULL; }
#include "shell.h"
`;
const ZIP_TEST = harness(S`    static float in[96000], out[96000];
    double rates[2] = { 44100, 96000 };
    const clap_plugin_t *p = h_make();
    for (int i = 0; i < 96000; i++) in[i] = 0.5f;
    for (int k = 0; k < 2; k++) {
        double r = rates[k]; long ms10 = lrint(r * 0.010);
        HEvent ev[2] = { h_param(100, 10, 0), h_param(100 + (long) (r * 0.2), 10, 1) };
        h_on(p, r, 512); h_run(p, in, out, (long) (r * 0.4), 512, ev, 2);
        if (!k) h_plot("gain_1_to_0_in_10_milliseconds/output", out, 0, 2400, 4);
        T(fabsf(out[99] - 0.5f) < 0.001f && h_jump(out, 0, (long) (r * 0.4)) < 0.005f, "at %g Hz the biggest step between two samples is %.4f (wanted under 0.005)", r, h_jump(out, 0, (long) (r * 0.4)));
        T(fabsf(out[100 + ms10] - 0.5f * 0.3679f) < 0.006f, "at %g Hz, 10 ms on, %.0f %% of the way is left (wanted 37 %%)", r, 200 * out[100 + ms10]);
        T(h_peak(out, 100 + (long) (r * 0.19), 100 + (long) (r * 0.2)) < 1e-5f && out[(long) (r * 0.4) - 1] > 0.4999f, "at %g Hz it gets down to 0 and back up to 1", r);
        H_CLEAN("the sound"); h_off(p);
    }
    HEvent many[32]; for (int i = 0; i < 32; i++) many[i] = h_param(1500 * i, 10, i % 2 ? 0.9 : 0.3);
    for (int i = 0; i < 48000; i++) in[i] = 0.4f * sinf(6.2831853f * 110 * i / 48000);
    h_on(p, 48000, 512); h_run(p, in, out, 48000, 512, many, 32); h_wav(out, 48000, 48000);`);

const RAMP = S`
typedef struct {
    float now, step, target;
    int left;                /* samples still to go */
} Ramp;

/* be at target after exactly this many samples */
void ramp_to(Ramp *r, float target, int samples)
{
    r->target = target;
    ⟪r->left = samples;
    if (samples > 0) r->step = (target - r->now) / samples;
    else r->now = target;¦(void) samples;⟫
}
/* the value for the next sample */
float ramp_next(Ramp *r)
{
    ⟪if (r->left > 0) {
        r->left--;
        r->now += r->step;
        if (r->left == 0) r->now = r->target;
    }¦r->now = r->target;⟫
    return r->now;
}
`;
const RAMP_TEST = plain(S`    Ramp r = { 0, 0, 0, 0 }; float v = 0, was = 0, big = 0; static float line[600];
    ramp_to(&r, 1, 480);
    for (int i = 0; i < 480; i++) { was = v; v = ramp_next(&r); line[i] = v; if (fabsf(v - was) > big) big = fabsf(v - was); if (i == 239) T(fabsf(v - 0.5f) < 1e-4f, "halfway, after 240 of 480 samples, it is at %.4f", v); }
    T(v == 1, "after 480 samples it is at 1 exactly (off by %g)", v - 1.0);
    T(big < 0.0022f, "the biggest step was %.4f (wanted about 0.0021)", big);
    v = ramp_next(&r); T(v == 1, "and there it stays");
    ramp_to(&r, 0, 1000); for (int i = 0; i < 300; i++) v = ramp_next(&r);
    ramp_to(&r, 0.9f, 100); was = v; v = ramp_next(&r);
    T(fabsf(v - was) < 0.01f, "a new target halfway starts from where it is, without a jump (step: %.4f)", v - was);
    for (int i = 0; i < 99; i++) v = ramp_next(&r);
    T(v == 0.9f, "and lands on the new target: %.4f", v);
    ramp_to(&r, 0.2f, 0); T(ramp_next(&r) == 0.2f, "0 samples: there at once");
    printf("@plot a_ramp/value"); for (int i = 0; i < 480; i += 4) printf(" %g", line[i]); printf("\n");`);

const DENORM = S`
#include <math.h>

typedef struct { float memory[100]; int at; } Ring;

/* a short echo that feeds itself: a ringing tube */
float ring(Ring *r, float in)
{
    float out = in + 0.9f * r->memory[r->at];
    ⟪if (fabsf(out) < 1e-15f) out = 0;
    ¦⟫r->memory[r->at] = out;
    if (++r->at == 100) r->at = 0;
    return out;
}
`;
const DENORM_TEST = plain(S`    static Ring a; static float ref[100]; int slow = 0, off = 0; float last = 0; long first = -1;
    for (long i = 0; i < 200000; i++) {
        float in = i < 100 ? ww_frand() : 0, v = ring(&a, in), w = in + 0.9f * ref[i % 100];
        ref[i % 100] = w;
        if (fabsf(w) > 1e-7f && v != w) off++;
        if (fpclassify(v) == FP_SUBNORMAL) { slow++; if (first < 0) first = i; }
        if (i >= 199900 && fabsf(v) > last) last = fabsf(v);
    }
    T(off == 0, "everything you could possibly hear is unchanged (%d samples differ)", off);
    T(slow == 0, "%d of 200000 samples were denormal%s", slow, slow ? ", and it never gets out of them" : "");
    T(last < 1e-12f, "at the end it is silent");
    if (first >= 0) printf("@val first_denormal_after %.2f seconds\n", first / 48000.0);`);

const STALL = S`
#include <math.h>
#include <stdbool.h>

typedef struct { float now, target, amount; } Smooth;

float smooth_next(Smooth *s)
{
    s->now += s->amount * (s->target - s->now);
    ⟪if (fabsf(s->target - s->now) < 1e-4f)
        s->now = s->target;
    ¦⟫return s->now;
}
/* false: the plug-in may take the cheap road */
bool smooth_moving(const Smooth *s)
{
    return s->now != s->target;
}
`;
const STALL_TEST = plain(S`    float to[4] = { 1, 0.3f, -0.7f, 0 };
    Smooth s = { 0, 0, 0.002f };
    for (int k = 0; k < 4; k++) {
        s.target = to[k]; long n = 0; float was = s.now, big = 0, start = fabsf(s.target - s.now);
        while (n < 48000 && smooth_moving(&s)) { float v = smooth_next(&s); if (fabsf(v - was) > big) big = fabsf(v - was); was = v; n++; }
        if (n < 48000) T(1, "on the way to %g it arrives after %ld samples", to[k], n);
        else T(0, "on the way to %g it is still %g away after a whole second", to[k], fabs((double) s.target - s.now));
        T(n > 1000 && big < start * 0.0021f + 1e-6f, "without a jump: its biggest step is %.5f", big);
    }`);

const smooth = {
  id: 'smooth', title: 'smooth moves and the cost of silence', minutes: 24, bench: 'deep', lang: 'c',
  blurb: 'zipper noise, two ways to glide, and numbers so small that they slow you down',
  steps: [
    step({
      say: `<p>Turn a gain from 1 to 0 between two samples and the wave breaks off: a click. Turn it in many small steps and you
        hear a buzz on top of the sound, called <b>zipper noise</b>. So the sound has to <i>glide</i> to where the knob is.</p>
        <p>The usual way is the one-pole you know from the low-pass: every sample, go a fixed part of the way that is left.
        <code>now += amount * (target - now)</code>. It moves quickly at first and slows down near the end.</p>
        <p>That part depends on the sample rate, or the glide would be twice as fast at 96000. For a time <code>t</code> in seconds it is
        <code>1 - exp(-1 / (t * rate))</code>. After that time 37% of the way is left: that is 1/e, and it is what people call the time of a smoother.</p>`,
      task: 'Smooth the gain with a time of 10 milliseconds, the same at every sample rate.',
      src: ZIP, harness: ZIP_TEST,
      hints: ['In activate: <code>me->amount = (float) (1 - exp(-1 / (0.010 * rate)));</code>', 'In render, once per sample and not once per channel: <code>me->now += me->amount * (me->target - me->now);</code>'],
    }),
    step({
      say: `<p>A one-pole never says when it's done. For a fade or a crossfade you want to be there after an exact number of
        samples: a <b>ramp</b>, a straight line. Work out the step once, add it every sample, and count down.</p>
        <p>One catch. 1/480 can't be written exactly as a <code>float</code>, so 480 of those steps end up beside the target by a hair. On the
        last sample, don't add: set.</p>`,
      task: 'Write the ramp: it lands exactly on its target, a new target halfway starts from where it is now, and 0 samples means at once.',
      src: RAMP, harness: RAMP_TEST,
      hints: ['The step is <code>(target - r->now) / samples</code>. Never divide by 0.', 'In ramp_next: while <code>left > 0</code>, count down, add the step, and at 0 write <code>r->now = r->target</code>.'],
    }),
    step({
      say: `<p>Silence can cost more than sound. A decaying echo gets smaller for ever, and below about 1e-38 a <code>float</code> runs out of
        its normal form. What follows are <b>denormals</b> (or subnormals): tiny numbers with fewer and fewer digits. Many processors handle them on a
        slow path, in some cases a hundred times slower. The meter shows silence and the computer sweats.</p>
        <p>It doesn't pass by itself either. Right at the bottom, 0.9 times the smallest number rounds back to that same number.</p>
        <p>Processors have a switch that makes such numbers 0, "flush to zero", and many plug-ins turn it on during <code>process</code>. It belongs
        to the host's thread, so you put it back as you found it. A line in the filter works everywhere.</p>`,
      task: 'Make the ring end in real silence, without changing anything one could hear.',
      src: DENORM, harness: DENORM_TEST,
      hints: ['What goes into the memory comes round again. Clean it before it goes in.', '<code>if (fabsf(out) &lt; 1e-15f) out = 0;</code> That is 300 dB below full scale.'],
    }),
    step({
      say: `<p>A bug hunt. To save work, this plug-in takes a cheaper road when its smoother has arrived: <code>now == target</code>.
        But the cheap road is never taken. On paper a one-pole only comes closer and closer; in a <code>float</code> it does something else.</p>
        <p>Near 1 the next <code>float</code> below is about 0.00000006 away. When the part you want to add is smaller than half of that, the sum rounds
        back to the old value. The smoother stands still, just short.</p>`,
      task: 'Let the smoother really arrive, without a jump you could hear.',
      src: STALL, harness: STALL_TEST,
      hints: ['When it is close enough, put it on the target yourself.', 'Close enough must be more than the place where it stalls (here about 0.00002) and less than you can hear. 0.0001 is 80 dB down.'],
    }),
    {
      quiz: { q: 'You smooth the cutoff of a filter over 10 ms, and you split blocks at events as well. Someone automates a hard jump exactly on the beat. What do they get?',
        options: ['The jump starts on the exact sample, and takes 10 ms to get there', 'A hard jump on the exact sample', 'With smoothing, splitting the block makes no difference'], answer: 0,
        why: 'Yes. Splitting decides when it starts, smoothing how fast it goes. That is a choice you make per parameter: a filter that must snap wants 1 ms or none, a volume wants more.',
        wrong: { 1: 'The smoother still takes its 10 ms; it only starts at the right moment.', 2: 'Without the split, the glide would start at the edge of a block, a little earlier or later each time.' } },
    },
  ],
  outro: 'Glide to the knob, land on the target, and end in a real zero.',
};

export const DEEP_LESSONS_1 = [clap, params, thread, smooth];
