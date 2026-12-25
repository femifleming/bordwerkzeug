// host.h: the tiny host. It does to your plug-in what a DAW does, in the same order, through the
// same structs: look up clap_entry, ask for the factory, read the descriptor, create an instance,
// init, activate, start_processing, process, stop_processing, deactivate, destroy.
//
// A real host opens your .clap file with dlopen and looks up the symbol "clap_entry". Here the
// host and the plug-in are compiled into one program, so the host simply uses the name.
//
//   host::scan()        what a DAW does when it scans its plug-in folders
//   host::lifecycle()   one whole life of an effect, with a sine wave sent through it
//   host::notes()       an instrument: notes in the middle of blocks, and the same song at three block sizes
//   host::params()      the parameter table, as a DAW would list it
//   host::automation()  a parameter event in the middle of a block, then a flush
//   host::state()       save, load into a fresh instance, and two broken states
//   host::checklist()   the seven things a plug-in must get right before anyone else runs it
#pragma once

#include <clap/clap.h>
#include "report.h"
#include <cstring>
#include <string>
#include <algorithm>

namespace host {

// ------------------------------------------------------------------ the host's side

inline int &restart_requests() { static int n = 0; return n; }

inline const clap_host_t *the_host()
{
    static const clap_host_t h = {
        CLAP_VERSION, nullptr, "Wirewood tiny host", "Wirewood", "", "1.0",
        [](const clap_host_t *, const char *) -> const void * { return nullptr; },     // no host extensions
        [](const clap_host_t *) { restart_requests()++; },
        [](const clap_host_t *) {},
        [](const clap_host_t *) {},
    };
    return &h;
}

// one event of either kind the lessons use; the header comes first in both, as in every CLAP event
union AnyEvent {
    clap_event_header_t      header;
    clap_event_note_t        note;
    clap_event_param_value_t param;
};

inline AnyEvent note_event(uint16_t type, int key, double velocity, int32_t note_id)
{
    AnyEvent e; std::memset(&e, 0, sizeof e);
    e.note.header = { (uint32_t) sizeof(clap_event_note_t), 0, CLAP_CORE_EVENT_SPACE_ID, type, 0 };
    e.note.note_id = note_id; e.note.port_index = 0; e.note.channel = 0; e.note.key = (int16_t) key; e.note.velocity = velocity;
    return e;
}
inline AnyEvent param_event(clap_id id, double value)
{
    AnyEvent e; std::memset(&e, 0, sizeof e);
    e.param.header = { (uint32_t) sizeof(clap_event_param_value_t), 0, CLAP_CORE_EVENT_SPACE_ID, CLAP_EVENT_PARAM_VALUE, 0 };
    e.param.param_id = id; e.param.cookie = nullptr; e.param.note_id = -1; e.param.port_index = -1; e.param.channel = -1; e.param.key = -1;
    e.param.value = value;
    return e;
}

// the list handed to process() as in_events: sorted by time, read through two function pointers
struct InEvents {
    std::vector<AnyEvent> list;
    clap_input_events_t   clap;
    InEvents()
    {
        clap.ctx = this;
        clap.size = [](const clap_input_events_t *l) -> uint32_t { return (uint32_t) ((InEvents *) l->ctx)->list.size(); };
        clap.get = [](const clap_input_events_t *l, uint32_t i) -> const clap_event_header_t * {
            auto &v = ((InEvents *) l->ctx)->list;
            return i < v.size() ? &v[i].header : nullptr;
        };
    }
};

// the list handed to process() as out_events: the plug-in pushes, the host keeps copies
struct OutEvents {
    std::vector<AnyEvent> list;
    clap_output_events_t  clap;
    OutEvents()
    {
        list.reserve(256);                                         // so a push never allocates on the audio thread
        clap.ctx = this;
        clap.try_push = [](const clap_output_events_t *l, const clap_event_header_t *e) -> bool {
            auto &v = ((OutEvents *) l->ctx)->list;
            if (!e || e->size > sizeof(AnyEvent) || v.size() >= 256) return false;
            AnyEvent copy; std::memset(&copy, 0, sizeof copy); std::memcpy(&copy, e, e->size);
            v.push_back(copy);
            return true;
        };
    }
};

// an event with a place in the song (a sample number counted from the start)
struct Timed { int64_t at; AnyEvent e; };
typedef std::vector<Timed> Song;

inline bool ext_is(const char *a, const char *b) { return a && b && std::strcmp(a, b) == 0; }

// ------------------------------------------------------------------ loading

struct Loaded {
    const clap_plugin_factory_t    *factory = nullptr;
    const clap_plugin_descriptor_t *desc = nullptr;
    uint32_t count = 0;
    bool unknown_null = true;
};

/* what every DAW does first: entry, factory, descriptors */
inline Loaded load(bool loud)
{
    Loaded L;
    const clap_plugin_entry_t &entry = clap_entry;             // (a real host: dlsym(library, "clap_entry"))
    if (loud) std::printf("host: found clap_entry, made for CLAP %u.%u.%u\n", entry.clap_version.major, entry.clap_version.minor, entry.clap_version.revision);
    ww::num("entry", 1);
    ww::num("version_ok", clap_version_is_compatible(entry.clap_version) ? 1 : 0);
    if (!clap_version_is_compatible(entry.clap_version)) { std::printf("host: that version is no use to me: set clap_version to CLAP_VERSION\n"); return L; }
    if (!entry.init || !entry.deinit || !entry.get_factory) { std::printf("host: clap_entry has an empty function pointer (init, deinit and get_factory must all be set)\n"); return L; }
    ww::call("entry.init");
    bool ok = entry.init("/Library/Audio/Plug-Ins/CLAP/yours.clap");
    if (loud) std::printf("host: clap_entry.init(\"/Library/Audio/Plug-Ins/CLAP/yours.clap\") -> %s\n", ok ? "true" : "false");
    if (!ok) return L;
    ww::call("get_factory");
    L.unknown_null = entry.get_factory("wirewood.no-such-factory") == nullptr;
    L.factory = (const clap_plugin_factory_t *) entry.get_factory(CLAP_PLUGIN_FACTORY_ID);
    ww::num("factory", L.factory ? 1 : 0);
    ww::num("unknown_factory_null", L.unknown_null ? 1 : 0);
    if (loud) std::printf("host: get_factory(\"%s\") -> %s\n", CLAP_PLUGIN_FACTORY_ID, L.factory ? "a factory" : "NULL: nothing in here for me to scan");
    if (loud && !L.unknown_null) std::printf("host: get_factory(\"wirewood.no-such-factory\") gave me something too: answer NULL to ids you don't know\n");
    if (!L.factory) return L;
    if (!L.factory->get_plugin_count || !L.factory->get_plugin_descriptor || !L.factory->create_plugin) { std::printf("host: the factory has an empty function pointer\n"); L.factory = nullptr; return L; }
    L.count = L.factory->get_plugin_count(L.factory);
    ww::num("plugins", L.count);
    if (loud) std::printf("host: the factory holds %u plug-in%s\n", L.count, L.count == 1 ? "" : "s");
    for (uint32_t i = 0; i < L.count && i < 8; i++) {
        const clap_plugin_descriptor_t *d = L.factory->get_plugin_descriptor(L.factory, i);
        if (!d) { if (loud) std::printf("host:   %u: no descriptor (NULL)\n", i); continue; }
        if (i == 0) L.desc = d;
        std::string feats;
        int nf = 0;
        if (d->features) for (; nf < 32 && d->features[nf]; nf++) { feats += nf ? " " : ""; feats += d->features[nf]; }
        if (i == 0) {
            ww::text("id", d->id ? d->id : ""); ww::text("name", d->name ? d->name : ""); ww::text("features", feats.c_str());
            ww::num("feature_count", nf);
        }
        if (loud) std::printf("host:   %u: %s  (%s)  version %s  features: %s\n", i, d->name ? d->name : "(no name)", d->id ? d->id : "(no id)",
            d->version ? d->version : "?", nf ? feats.c_str() : "(none)");
    }
    return L;
}

inline void unload() { ww::call("entry.deinit"); clap_entry.deinit(); }

inline bool complete(const clap_plugin_t *p)
{
    const char *missing = !p->init ? "init" : !p->destroy ? "destroy" : !p->activate ? "activate" : !p->deactivate ? "deactivate"
        : !p->start_processing ? "start_processing" : !p->stop_processing ? "stop_processing" : !p->reset ? "reset" : !p->process ? "process"
        : !p->get_extension ? "get_extension" : !p->on_main_thread ? "on_main_thread" : nullptr;
    if (missing) std::printf("host: your clap_plugin has no %s (the function pointer is NULL): a host would crash calling it\n", missing);
    return !missing;
}

/* create + init, quietly: nullptr if anything is missing */
inline const clap_plugin_t *make(const Loaded &L)
{
    if (!L.factory || !L.desc || !L.desc->id) return nullptr;
    const clap_plugin_t *p = L.factory->create_plugin(L.factory, the_host(), L.desc->id);
    if (!p || !complete(p)) return nullptr;
    if (!p->init(p)) { p->destroy(p); return nullptr; }
    return p;
}

// ------------------------------------------------------------------ playing a song through a plug-in

struct Take {
    std::vector<float> out;                 // the left output channel
    std::vector<AnyEvent> said;             // what the plug-in pushed to out_events
    std::vector<int64_t> said_in;           // ...and the first sample of the block each one was pushed in
    int32_t status = CLAP_PROCESS_CONTINUE;
    bool ok = true;
};

/* activate, play `frames` samples in blocks of `block` with the song's events at their offsets, deactivate.
   `input` may be null (an instrument gets silence in). */
inline Take play(const clap_plugin_t *p, const Song &song, int64_t frames, uint32_t block, double sr = 48000, const std::vector<float> *input = nullptr)
{
    Take t;
    t.out.assign((size_t) frames, 0.0f);
    std::vector<float> inL(block), inR(block), outL(block), outR(block);
    float *ins[2] = { inL.data(), inR.data() }, *outs[2] = { outL.data(), outR.data() };
    InEvents in; OutEvents out;
    in.list.reserve(64);
    int64_t said_at[256]; size_t said_count = 0;
    if (!p->activate(p, sr, 1, block)) { t.ok = false; return t; }
    {
        ww::AudioThread audio;                                  // from here on: the audio thread
        if (!p->start_processing(p)) { t.ok = false; }
        size_t next = 0;
        for (int64_t pos = 0; t.ok && pos < frames; pos += block) {
            uint32_t n = (uint32_t) std::min<int64_t>(block, frames - pos);
            for (uint32_t i = 0; i < n; i++) inL[i] = inR[i] = input && (size_t) (pos + i) < input->size() ? (*input)[(size_t) (pos + i)] : 0.0f;
            std::fill(outL.begin(), outL.end(), 0.0f); std::fill(outR.begin(), outR.end(), 0.0f);
            in.list.clear();
            while (next < song.size() && song[next].at < pos + n) {         // this block's events, with their offsets
                AnyEvent e = song[next].e;
                e.header.time = (uint32_t) std::max<int64_t>(0, song[next].at - pos);
                if (in.list.size() < 64) in.list.push_back(e);
                next++;
            }
            clap_audio_buffer_t ai = { ins, nullptr, 2, 0, 0 }, ao = { outs, nullptr, 2, 0, 0 };
            clap_process_t proc;
            proc.steady_time = pos; proc.frames_count = n; proc.transport = nullptr;
            proc.audio_inputs = &ai; proc.audio_outputs = &ao; proc.audio_inputs_count = 1; proc.audio_outputs_count = 1;
            proc.in_events = &in.clap; proc.out_events = &out.clap;
            size_t had = out.list.size();
            t.status = p->process(p, &proc);
            for (size_t k = had; k < out.list.size(); k++) said_at[said_count < 256 ? said_count++ : 255] = pos;
            if (t.status == CLAP_PROCESS_ERROR) std::fill(outL.begin(), outL.end(), 0.0f);      // the rule: an error's output is thrown away
            for (uint32_t i = 0; i < n; i++) t.out[(size_t) (pos + i)] = outL[i];
        }
        p->stop_processing(p);
    }
    p->deactivate(p);
    t.said = out.list;
    t.said_in.assign(said_at, said_at + said_count);
    return t;
}

inline float peak_of(const std::vector<float> &v, size_t from = 0, size_t to = (size_t) -1)
{
    float m = 0;
    for (size_t i = from; i < v.size() && i < to; i++) { float a = std::fabs(v[i]); if (!(a <= m)) m = a; }      // (a NaN ends up as the peak)
    return m;
}
inline double biggest_difference(const std::vector<float> &a, const std::vector<float> &b)
{
    double m = 0;
    for (size_t i = 0; i < a.size() && i < b.size(); i++) { double d = std::fabs((double) a[i] - b[i]); if (!(d <= m)) m = d; }
    return a.size() == b.size() ? m : 1e9;
}
inline int64_t first_sound(const std::vector<float> &v, size_t from = 0)
{
    for (size_t i = from; i < v.size(); i++) if (std::fabs(v[i]) > 1e-7f) return (int64_t) i;
    return -1;
}
inline bool all_finite(const std::vector<float> &v) { for (float x : v) if (!std::isfinite(x)) return false; return true; }
/* how strong one frequency is in a stretch of sound (1 for a sine of amplitude 1) */
inline double tone(const std::vector<float> &v, double hz, double sr, size_t from, size_t to)
{
    double re = 0, im = 0; to = std::min(to, v.size());
    for (size_t i = from; i < to; i++) { double w = 2 * 3.14159265358979 * hz * i / sr; re += v[i] * std::cos(w); im += v[i] * std::sin(w); }
    return to > from ? 2 * std::sqrt(re * re + im * im) / (to - from) : 0;
}

// ------------------------------------------------------------------ scan

inline int scan()
{
    Loaded L = load(true);
    if (L.factory && L.count == 0) std::printf("host: an empty factory: this file would not show up in any DAW\n");
    if (L.desc) {
        bool ok = clap_version_is_compatible(L.desc->clap_version);
        ww::num("desc_version_ok", ok ? 1 : 0);
        if (!ok) std::printf("host: the descriptor's clap_version is wrong: set it to CLAP_VERSION\n");
    }
    unload();
    std::printf("host: clap_entry.deinit()\n");
    return 0;
}

// ------------------------------------------------------------------ lifecycle (an effect)

inline int lifecycle()
{
    Loaded L = load(false);
    if (!L.factory || !L.desc) { std::printf("host: nothing to load (the scan found no plug-in)\n"); return 0; }
    std::printf("host: scanned: %s (%s)\n", L.desc->name ? L.desc->name : "?", L.desc->id ? L.desc->id : "?");
    long before = ww::live_blocks();

    ww::call("create_plugin");
    const clap_plugin_t *nobody = L.factory->create_plugin(L.factory, the_host(), "com.nobody.nothing");
    ww::num("wrong_id_null", nobody ? 0 : 1);
    std::printf("host: create_plugin(\"com.nobody.nothing\") -> %s\n", nobody ? "a plug-in?! that id isn't yours: answer NULL" : "NULL (good: not yours)");
    if (nobody && nobody->destroy) nobody->destroy(nobody);

    const clap_plugin_t *p = L.factory->create_plugin(L.factory, the_host(), L.desc->id);
    ww::num("created", p ? 1 : 0);
    std::printf("host: create_plugin(\"%s\") -> %s\n", L.desc->id, p ? "a plug-in" : "NULL");
    if (!p) { unload(); return 0; }
    if (!complete(p)) { unload(); return 0; }
    ww::num("desc_set", p->desc == L.desc ? 1 : 0);
    ww::num("data_set", p->plugin_data ? 1 : 0);

    ww::call("init");
    bool ok = p->init(p);
    ww::num("init_ok", ok ? 1 : 0);
    std::printf("host: init -> %s\n", ok ? "true" : "false: I must destroy it and give up");
    if (!ok) { p->destroy(p); unload(); return 0; }

    {
        // one second of a 220 Hz sine goes in
        const int64_t frames = 48000; const uint32_t block = 256;
        std::vector<float> input((size_t) frames);
        for (size_t i = 0; i < input.size(); i++) input[i] = 0.8f * (float) std::sin(2 * 3.14159265358979 * 220.0 * i / 48000.0);
        ww::call("activate"); ww::call("start_processing");
        for (int i = 0; i < 188; i++) ww::call("process");
        Take t = play(p, Song(), frames, block, 48000, &input);
        ww::call("stop_processing"); ww::call("deactivate");
        ww::num("activated", t.ok ? 1 : 0);
        std::printf("host: activate(48000, 1, %u) and start_processing -> %s\n", block, t.ok ? "true" : "false");
        const char *names[5] = { "CLAP_PROCESS_ERROR", "CLAP_PROCESS_CONTINUE", "CLAP_PROCESS_CONTINUE_IF_NOT_QUIET", "CLAP_PROCESS_TAIL", "CLAP_PROCESS_SLEEP" };
        std::printf("host: process x 188 (blocks of %u frames, a 220 Hz sine going in) -> %s\n", block, t.status >= 0 && t.status <= 4 ? names[t.status] : "a number that isn't a status");
        if (t.status == CLAP_PROCESS_ERROR) std::printf("host: CLAP_PROCESS_ERROR means \"it failed\": I threw the output away\n");
        ww::num("status", t.status);
        ww::num("in_peak", peak_of(input)); ww::num("out_peak", peak_of(t.out)); ww::num("finite", all_finite(t.out) ? 1 : 0);
        std::printf("host: loudest sample in 0.80, out %.2f\n", peak_of(t.out));
        std::printf("host: stop_processing, deactivate\n");
        ww::wav(t.out);
    }                                                               // (the host's own buffers are freed here)

    ww::call("destroy");
    p->destroy(p);
    long leak = ww::live_blocks() - before;
    ww::num("leak", (double) leak);
    std::printf("host: destroy. Memory the plug-in still holds: %ld block%s%s\n", leak, leak == 1 ? "" : "s", leak > 0 ? "  <- a leak: every instance ever made stays in the DAW's memory" : "");
    unload();
    return 0;
}

// ------------------------------------------------------------------ notes (an instrument)

inline Song little_song()
{
    return Song {
        { 300, note_event(CLAP_EVENT_NOTE_ON, 69, 0.8, 1) }, { 9000, note_event(CLAP_EVENT_NOTE_OFF, 69, 0, 1) },
        { 12345, note_event(CLAP_EVENT_NOTE_ON, 76, 0.8, 2) }, { 20000, note_event(CLAP_EVENT_NOTE_OFF, 76, 0, 2) },
    };
}

inline int notes()
{
    Loaded L = load(false);
    const clap_plugin_t *p = make(L);
    if (!p) { std::printf("host: I could not make the plug-in\n"); return 0; }
    const int64_t frames = 24000;
    Song song = little_song();
    std::printf("host: the song: key 69 (440 Hz) on at sample 300, off at 9000; key 76 (659 Hz) on at 12345, off at 20000\n");
    Take a = play(p, song, frames, 256);
    int64_t s1 = first_sound(a.out), s2 = first_sound(a.out, 11000);
    ww::num("onset1", (double) s1); ww::num("onset2", (double) s2);
    ww::num("onset_error", s1 < 0 || s2 < 0 ? -1e9 : (double) std::max(std::llabs(s1 - 300), std::llabs(s2 - 12345)));
    ww::num("tone1", tone(a.out, 440.0, 48000, 1200, 8400)); ww::num("tone2", tone(a.out, 659.2551, 48000, 13200, 19200));
    ww::num("finite", all_finite(a.out) ? 1 : 0);
    if (s1 < 0) std::printf("host: blocks of 256: silence. Nothing answered the note-on.\n");
    else {
        std::printf("host: blocks of 256: the first note was asked for at sample 300 and sounds from sample %lld%s\n", (long long) s1,
            s1 == 300 ? " (exact)" : s1 < 300 ? "  <- early: that's the start of its block" : "  <- late");
        if (s2 >= 0) std::printf("host:                 the second was asked for at 12345 and sounds from %lld%s\n", (long long) s2, s2 == 12345 ? " (exact)" : "");
    }
    // the same song at two more block sizes, each on a fresh instance
    double worst = 0;
    for (uint32_t block : { 64u, 1000u }) {
        const clap_plugin_t *q = make(L);
        if (!q) break;
        Take b = play(q, song, frames, block);
        q->destroy(q);
        worst = std::max(worst, biggest_difference(a.out, b.out));
    }
    ww::num("block_diff", worst);
    std::printf("host: the same song in blocks of 64, 256 and 1000: the biggest difference between the three is %.6f%s\n", worst,
        worst < 1e-6 ? " (the same sound: good)" : "  <- the sound depends on the block size");
    p->destroy(p);
    unload();
    ww::wav(a.out);
    return 0;
}

/* does the plug-in tell the host when each voice has finished? */
inline int note_ends()
{
    Loaded L = load(false);
    const clap_plugin_t *p = make(L);
    if (!p) { std::printf("host: I could not make the plug-in\n"); return 0; }
    Song song = little_song();
    Take t = play(p, song, 36000, 256);
    int right = 0, early = 0, strange = 0;
    bool seen[3] = { false, false, false };
    for (size_t i = 0; i < t.said.size(); i++) {
        const AnyEvent &e = t.said[i];
        if (e.header.space_id != CLAP_CORE_EVENT_SPACE_ID || e.header.type != CLAP_EVENT_NOTE_END || e.header.size != sizeof(clap_event_note_t)) { strange++; continue; }
        int64_t when = t.said_in[i] + e.header.time, off = e.note.note_id == 1 ? 9000 : 20000;
        int want = e.note.note_id == 1 ? 69 : e.note.note_id == 2 ? 76 : -1;
        std::printf("host: NOTE_END for note_id %d, key %d, around sample %lld", e.note.note_id, e.note.key, (long long) when);
        if (want < 0 || e.note.key != want || seen[e.note.note_id]) { strange++; std::printf("  <- %s\n", want < 0 ? "no such note" : seen[e.note.note_id] ? "that one already ended" : "the key doesn't match the note-on"); continue; }
        seen[e.note.note_id] = true;
        if (when < off + 256) { early++; std::printf("  <- too soon: the key only came up at %lld and the voice was still fading\n", (long long) off); continue; }
        if (peak_of(t.out, (size_t) when + 256, e.note.note_id == 1 ? 12345 : 36000) > 1e-4f) { early++; std::printf("  <- but it was still sounding after that\n"); continue; }
        right++; std::printf(" (the voice had faded out: right)\n");
    }
    if (t.said.empty()) std::printf("host: two notes came and went, and the plug-in never said a word. I keep both voices' modulation running for ever.\n");
    ww::num("ends", right); ww::num("early", early); ww::num("strange", strange);
    ww::num("tone1", tone(t.out, 440.0, 48000, 1200, 8400)); ww::num("silent_end", peak_of(t.out, 30000) < 1e-4f ? 1 : 0);
    p->destroy(p);
    unload();
    ww::wav(t.out);
    return 0;
}

// ------------------------------------------------------------------ params

struct Param { clap_param_info_t info; double value; std::string shown; };

inline const clap_plugin_params_t *params_of(const clap_plugin_t *p, bool loud)
{
    const clap_plugin_params_t *x = (const clap_plugin_params_t *) p->get_extension(p, CLAP_EXT_PARAMS);
    if (loud) std::printf("host: get_extension(\"%s\") -> %s\n", CLAP_EXT_PARAMS, x ? "yes" : "NULL: this plug-in has no knobs as far as I can tell");
    if (x && (!x->count || !x->get_info || !x->get_value || !x->value_to_text || !x->text_to_value || !x->flush)) {
        std::printf("host: clap_plugin_params has an empty function pointer\n"); return nullptr;
    }
    return x;
}

inline std::vector<Param> list_params(const clap_plugin_t *p, const clap_plugin_params_t *x)
{
    std::vector<Param> v;
    uint32_t n = std::min<uint32_t>(x->count(p), 64);
    for (uint32_t i = 0; i < n; i++) {
        Param q; std::memset(&q.info, 0, sizeof q.info); q.info.id = CLAP_INVALID_ID; q.value = 0;
        if (!x->get_info(p, i, &q.info)) { q.info.id = CLAP_INVALID_ID; v.push_back(q); continue; }
        q.info.name[CLAP_NAME_SIZE - 1] = 0;
        x->get_value(p, q.info.id, &q.value);
        char buf[64] = "";
        if (x->value_to_text(p, q.info.id, q.info.default_value, buf, sizeof buf)) { buf[63] = 0; q.shown = buf; }
        v.push_back(q);
    }
    return v;
}

/* send parameter values the way a host does when no audio is running: a flush */
inline void set_params(const clap_plugin_t *p, const clap_plugin_params_t *x, const std::vector<std::pair<clap_id, double>> &values)
{
    InEvents in; OutEvents out;
    for (auto &kv : values) in.list.push_back(param_event(kv.first, kv.second));
    x->flush(p, &in.clap, &out.clap);
}

inline int params()
{
    Loaded L = load(false);
    const clap_plugin_t *p = make(L);
    if (!p) { std::printf("host: I could not make the plug-in\n"); return 0; }
    const clap_plugin_params_t *x = params_of(p, true);
    const void *junk = p->get_extension(p, "wirewood.no-such-extension");
    ww::num("unknown_ext_null", junk ? 0 : 1);
    if (junk) std::printf("host: get_extension(\"wirewood.no-such-extension\") gave me a pointer: answer NULL to ids you don't know\n");
    ww::num("has_params", x ? 1 : 0);
    if (x) {
        std::vector<Param> v = list_params(p, x);
        ww::num("params", (double) v.size());
        std::printf("host: %zu parameter%s\n", v.size(), v.size() == 1 ? "" : "s");
        bool unique = true;
        for (size_t i = 0; i < v.size(); i++) {
            const clap_param_info_t &f = v[i].info;
            char key[32];
            if (f.id == CLAP_INVALID_ID) { std::printf("host:   index %zu: get_info said no\n", i); std::snprintf(key, sizeof key, "p%zu_id", i); ww::num(key, -1); continue; }
            for (size_t j = 0; j < i; j++) if (v[j].info.id == f.id) unique = false;
            std::printf("host:   index %zu: id %u  \"%s\"  %g .. %g  default %g  shows as \"%s\"%s\n", i, f.id, f.name, f.min_value, f.max_value, f.default_value,
                v[i].shown.c_str(), (f.flags & CLAP_PARAM_IS_AUTOMATABLE) ? "  automatable" : "");
            std::snprintf(key, sizeof key, "p%zu_id", i); ww::num(key, f.id);
            std::snprintf(key, sizeof key, "p%zu_min", i); ww::num(key, f.min_value);
            std::snprintf(key, sizeof key, "p%zu_max", i); ww::num(key, f.max_value);
            std::snprintf(key, sizeof key, "p%zu_def", i); ww::num(key, f.default_value);
            std::snprintf(key, sizeof key, "p%zu_value", i); ww::num(key, v[i].value);
            std::snprintf(key, sizeof key, "p%zu_auto", i); ww::num(key, (f.flags & CLAP_PARAM_IS_AUTOMATABLE) ? 1 : 0);
            std::snprintf(key, sizeof key, "p%zu_name", i); ww::text(key, f.name);
            std::snprintf(key, sizeof key, "p%zu_text", i); ww::text(key, v[i].shown.c_str());
        }
        ww::num("ids_unique", unique ? 1 : 0);
        if (!unique) std::printf("host: two parameters share an id: automation could not tell them apart\n");
        clap_param_info_t past; std::memset(&past, 0, sizeof past);
        bool beyond = x->get_info(p, (uint32_t) v.size(), &past);
        ww::num("past_end_false", beyond ? 0 : 1);
        if (beyond) std::printf("host: get_info(%zu) said true, but count() said there are only %zu: answer false past the end\n", v.size(), v.size());
    }
    p->destroy(p);
    unload();
    return 0;
}

// ------------------------------------------------------------------ automation and flush

inline int automation()
{
    Loaded L = load(false);
    const clap_plugin_t *p = make(L), *q = make(L);
    if (!p || !q) { std::printf("host: I could not make the plug-in\n"); return 0; }
    const clap_plugin_params_t *x = params_of(p, false);
    std::vector<Param> v = x ? list_params(p, x) : std::vector<Param>();
    if (v.empty() || v[0].info.id == CLAP_INVALID_ID) { std::printf("host: no parameters to automate\n"); p->destroy(p); q->destroy(q); unload(); return 0; }
    const clap_param_info_t &f = v[0].info;
    const double target = (f.min_value + f.default_value) / 2;
    const int64_t frames = 12000, when = 5000;
    Song plain { { 0, note_event(CLAP_EVENT_NOTE_ON, 69, 0.8, 1) } };
    Song moved = plain;
    moved.push_back({ when, param_event(f.id, target) });
    moved.push_back({ when + 1000, param_event(0x7fff0000u, 0.5) });      // an id nobody has: a plug-in must shrug it off
    std::printf("host: a held note, twice. The second time \"%s\" is set to %g at sample %lld (in the middle of a block of 256)\n", f.name, target, (long long) when);
    Take a = play(p, plain, frames, 256), b = play(q, moved, frames, 256);
    int64_t at = -1;
    for (size_t i = 0; i < a.out.size(); i++) if (std::fabs(a.out[i] - b.out[i]) > 1e-9f) { at = (int64_t) i; break; }
    ww::num("param_at", (double) at);
    ww::num("param_error", at < 0 ? -1e9 : (double) (at - when));
    ww::num("finite", all_finite(b.out) ? 1 : 0);
    if (at < 0) std::printf("host: the two takes are the same: the parameter event changed nothing\n");
    else std::printf("host: the sound changes from sample %lld%s\n", (long long) at, at == when ? " (exact: sample-accurate automation)" : at < when ? "  <- early: at the start of the block" : "  <- late");
    const clap_plugin_params_t *xq = params_of(q, false);
    double now = 0;
    if (xq) xq->get_value(q, f.id, &now);
    ww::num("value_follows", std::fabs(now - target) < 1e-9 ? 1 : 0);
    std::printf("host: get_value(\"%s\") afterwards -> %g%s\n", f.name, now, std::fabs(now - target) < 1e-9 ? "" : "  <- the DAW's knob and the plug-in now disagree");
    // nothing is playing now: parameter changes come through flush
    const double parked = f.min_value + 0.75 * (f.max_value - f.min_value);
    if (xq) { set_params(q, xq, { { f.id, parked } }); xq->get_value(q, f.id, &now); }
    ww::num("flush_ok", std::fabs(now - parked) < 1e-9 ? 1 : 0);
    std::printf("host: transport stopped. flush with \"%s\" = %g, then get_value -> %g%s\n", f.name, parked, now, std::fabs(now - parked) < 1e-9 ? "" : "  <- flush didn't take it");
    p->destroy(p); q->destroy(q);
    unload();
    ww::wav(b.out);
    return 0;
}

// ------------------------------------------------------------------ state

// streams that only take or give a few bytes at a time, as a host is allowed to
struct Sink { std::vector<uint8_t> bytes; };
struct Source { std::vector<uint8_t> bytes; size_t at = 0; };

inline clap_ostream_t ostream_of(Sink *s)
{
    clap_ostream_t o;
    o.ctx = s;
    o.write = [](const clap_ostream_t *st, const void *buf, uint64_t size) -> int64_t {
        Sink *k = (Sink *) st->ctx;
        uint64_t n = std::min<uint64_t>(size, 5);                      // at most 5 bytes a call
        k->bytes.insert(k->bytes.end(), (const uint8_t *) buf, (const uint8_t *) buf + n);
        return (int64_t) n;
    };
    return o;
}
inline clap_istream_t istream_of(Source *s)
{
    clap_istream_t i;
    i.ctx = s;
    i.read = [](const clap_istream_t *st, void *buf, uint64_t size) -> int64_t {
        Source *k = (Source *) st->ctx;
        uint64_t n = std::min<uint64_t>(std::min<uint64_t>(size, 3), k->bytes.size() - k->at);     // at most 3 bytes a call; 0 at the end
        std::memcpy(buf, k->bytes.data() + k->at, n);
        k->at += n;
        return (int64_t) n;
    };
    return i;
}

struct StateTest { bool has = false, saved = false, loaded = false, same = false, short_no = false, future_no = false, half = false; size_t bytes = 0; };

inline StateTest state_test(const Loaded &L, bool loud)
{
    StateTest r;
    const clap_plugin_t *p = make(L), *q = make(L), *s = make(L), *u = make(L);
    if (!p || !q || !s || !u) return r;
    const clap_plugin_state_t *st = (const clap_plugin_state_t *) p->get_extension(p, CLAP_EXT_STATE);
    const clap_plugin_params_t *x = params_of(p, false);
    if (loud) std::printf("host: get_extension(\"%s\") -> %s\n", CLAP_EXT_STATE, st ? "yes" : "NULL: this plug-in forgets everything when the session closes");
    r.has = st && st->save && st->load && x;
    if (r.has) {
        std::vector<Param> v = list_params(p, x);
        std::vector<std::pair<clap_id, double>> want;
        for (size_t i = 0; i < v.size(); i++) {                         // somewhere that isn't the default
            const clap_param_info_t &f = v[i].info;
            double t = f.min_value + (f.max_value - f.min_value) * (i % 2 ? 0.375 : 0.75);
            if (std::fabs(t - f.default_value) < 1e-9) t = f.min_value + (f.max_value - f.min_value) * 0.5;
            want.push_back({ f.id, t });
        }
        set_params(p, x, want);
        Sink sink; clap_ostream_t os = ostream_of(&sink);
        r.saved = st->save(p, &os); r.bytes = sink.bytes.size();
        if (loud) std::printf("host: I set every parameter away from its default, then save -> %s, %zu bytes (my stream takes 5 bytes a call at most)\n", r.saved ? "true" : "false", r.bytes);

        const clap_plugin_state_t *sq = (const clap_plugin_state_t *) q->get_extension(q, CLAP_EXT_STATE);
        const clap_plugin_params_t *xq = params_of(q, false);
        Source src; src.bytes = sink.bytes; clap_istream_t is = istream_of(&src);
        r.loaded = sq && sq->load(q, &is);
        if (loud) std::printf("host: a fresh instance, load -> %s\n", r.loaded ? "true" : "false");
        r.same = r.loaded && xq != nullptr;
        for (size_t i = 0; r.loaded && xq && i < v.size(); i++) {
            double got = 0; xq->get_value(q, v[i].info.id, &got);
            if (std::fabs(got - want[i].second) > 1e-9) r.same = false;
            if (loud) std::printf("host:   \"%s\": saved %g, came back %g\n", v[i].info.name, want[i].second, got);
        }
        // a state cut short: the file was damaged, or a write failed half way
        const clap_plugin_state_t *ss = (const clap_plugin_state_t *) s->get_extension(s, CLAP_EXT_STATE);
        const clap_plugin_params_t *xs = params_of(s, false);
        Source cut; cut.bytes.assign(sink.bytes.begin(), sink.bytes.begin() + (sink.bytes.size() > 5 ? sink.bytes.size() - 5 : 0)); clap_istream_t ic = istream_of(&cut);
        r.short_no = ss && !ss->load(s, &ic);
        for (size_t i = 0; xs && i < v.size(); i++) { double got = 0; xs->get_value(s, v[i].info.id, &got); if (std::fabs(got - v[i].info.default_value) > 1e-9) r.half = true; }
        if (loud) std::printf("host: load of the same state with its last 5 bytes missing -> %s%s\n", r.short_no ? "false (good)" : "true  <- it should refuse",
            r.half ? ", but some parameters changed anyway: read into temporary variables, and only keep them once everything was read" : "");
        // a state from the future: version 99 in the first four bytes
        const clap_plugin_state_t *su = (const clap_plugin_state_t *) u->get_extension(u, CLAP_EXT_STATE);
        Source fut; fut.bytes = sink.bytes;
        if (fut.bytes.size() >= 4) { uint32_t ninety_nine = 99; std::memcpy(fut.bytes.data(), &ninety_nine, 4); }
        clap_istream_t iu = istream_of(&fut);
        r.future_no = su && !su->load(u, &iu);
        if (loud) std::printf("host: load of a state whose first four bytes say version 99 -> %s\n", r.future_no ? "false (good: it doesn't guess)" : "true  <- it read a format it has never seen");
    }
    p->destroy(p); q->destroy(q); s->destroy(s); u->destroy(u);
    return r;
}

inline int state()
{
    Loaded L = load(false);
    if (!L.factory || !L.desc) { std::printf("host: I could not make the plug-in\n"); return 0; }
    StateTest r = state_test(L, true);
    ww::num("has_state", r.has ? 1 : 0); ww::num("save_ok", r.saved ? 1 : 0); ww::num("saved_bytes", (double) r.bytes);
    ww::num("load_ok", r.loaded ? 1 : 0); ww::num("roundtrip", r.same ? 1 : 0);
    ww::num("short_rejected", r.short_no ? 1 : 0); ww::num("future_rejected", r.future_no ? 1 : 0); ww::num("half_loaded", r.half ? 1 : 0);
    unload();
    return 0;
}

// ------------------------------------------------------------------ the checklist

inline double pitch_of(const std::vector<float> &v, double sr, size_t from, size_t to)
{
    long ups = 0; long first = -1, last = -1;
    for (size_t i = from + 1; i < to && i < v.size(); i++)
        if (v[i - 1] < 0 && v[i] >= 0) { ups++; if (first < 0) first = (long) i; last = (long) i; }
    return ups > 1 ? (ups - 1) * sr / (double) (last - first) : 0;
}

inline int checklist()
{
    Loaded L = load(false);
    const clap_plugin_t *probe = make(L);
    if (!probe) { std::printf("host: I could not make the plug-in\n"); return 0; }
    probe->destroy(probe);
    int passed = 0, total = 0;
    auto line = [&](const char *key, bool ok, const char *what, const std::string &detail) {
        total++; if (ok) passed++;
        ww::num(key, ok ? 1 : 0);
        std::printf("%s %d. %s%s%s\n", ok ? "pass" : "FAIL", total, what, detail.empty() ? "" : ": ", detail.c_str());
    };
    char buf[200];
    // a chord, a note in the middle of a block, and everything released before the end
    Song song {
        { 0, note_event(CLAP_EVENT_NOTE_ON, 57, 0.8, 1) }, { 0, note_event(CLAP_EVENT_NOTE_ON, 64, 0.7, 2) },
        { 3333, note_event(CLAP_EVENT_NOTE_ON, 69, 0.9, 3) }, { 9001, note_event(CLAP_EVENT_NOTE_OFF, 57, 0, 1) },
        { 9001, note_event(CLAP_EVENT_NOTE_OFF, 64, 0, 2) }, { 14000, note_event(CLAP_EVENT_NOTE_OFF, 69, 0, 3) },
    };
    const int64_t frames = 48000;

    {   // 1. silence in, silence out
        const clap_plugin_t *p = make(L);
        Take t = play(p, Song(), 9600, 256);
        float pk = peak_of(t.out);
        std::snprintf(buf, sizeof buf, "no notes for 0.2 s, loudest sample out %g", pk);
        line("silence", pk == 0 && t.status != CLAP_PROCESS_ERROR, "silence in gives silence out", pk == 0 ? "" : buf);
        p->destroy(p);
    }
    std::vector<float> ref;
    {   // 2. any block size
        double worst = 0;
        for (uint32_t block : { 256u, 1u, 64u, 1000u }) {
            const clap_plugin_t *p = make(L);
            Take t = play(p, song, block == 1 ? 12000 : frames, block);
            if (block == 256) ref = t.out;
            else { std::vector<float> a(ref.begin(), ref.begin() + t.out.size()); worst = std::max(worst, biggest_difference(a, t.out)); }
            p->destroy(p);
        }
        std::snprintf(buf, sizeof buf, "blocks of 1, 64, 256 and 1000 differ by up to %.4f", worst);
        line("blocks", worst < 1e-5 && peak_of(ref) > 0.01f, "any block size gives the same sound", peak_of(ref) <= 0.01f ? "it stayed silent" : worst < 1e-5 ? "" : buf);
    }
    {   // 3. any sample rate
        Song one { { 0, note_event(CLAP_EVENT_NOTE_ON, 69, 0.8, 1) } };
        std::string bad;
        for (double sr : { 44100.0, 48000.0, 96000.0 }) {
            const clap_plugin_t *p = make(L);
            Take t = play(p, one, (int64_t) (sr / 2), 256, sr);
            double hz = pitch_of(t.out, sr, (size_t) (sr * 0.1), (size_t) (sr * 0.45));
            if (std::fabs(hz - 440.0) > 1.0) { std::snprintf(buf, sizeof buf, "%s%.0f Hz at %g", bad.empty() ? "key 69 should be 440 Hz, but it plays " : ", ", hz, sr); bad += buf; }
            p->destroy(p);
        }
        line("rates", bad.empty(), "any sample rate gives the same pitch", bad);
    }
    {   // 4. state round-trips
        StateTest r = state_test(L, false);
        line("state", r.has && r.saved && r.loaded && r.same && r.short_no && r.future_no && !r.half, "state survives save and load, and broken states are refused",
            !r.has ? "no clap.state extension" : !r.same ? "the values came back different" : !(r.short_no && r.future_no) ? "it accepted a broken state" : r.half ? "a refused state still changed parameters" : "");
    }
    {   // 5. no NaN, whatever the knobs say
        const clap_plugin_t *p = make(L);
        const clap_plugin_params_t *x = params_of(p, false);
        bool fine = true; float pk = 0; std::string which;
        if (x) {
            std::vector<Param> v = list_params(p, x);
            for (int round = 0; round < 3 && fine; round++) {
                const clap_plugin_t *q = make(L);
                Song s2;
                for (auto &pm : v) s2.push_back({ 0, param_event(pm.info.id, round == 0 ? pm.info.min_value : round == 1 ? pm.info.max_value : -1e9) });
                for (auto &e : song) s2.push_back(e);
                if (round == 2) s2.insert(s2.begin() + (long) v.size() + 3, { 3333, param_event(v[0].info.id, 1e9) });
                Take t = play(q, s2, 24000, 256);
                pk = std::max(pk, peak_of(t.out));
                if (!all_finite(t.out) || !(peak_of(t.out) <= 8.0f)) { fine = false; which = round == 0 ? "every parameter at its minimum" : round == 1 ? "every parameter at its maximum" : "parameter values far outside their range (a host bug, a bad preset: it happens)"; }
                q->destroy(q);
            }
        }
        line("finite", fine, "no NaN, no infinity, nothing absurdly loud", fine ? "" : "with " + which + ", the output has NaN, infinity or a peak above 8");
        p->destroy(p);
    }
    {   // 6. nothing allocated on the audio thread
        const clap_plugin_t *p = make(L);
        long before = ww::audio_allocs();
        play(p, song, frames, 256);
        long n = ww::audio_allocs() - before;
        std::snprintf(buf, sizeof buf, "%ld allocation%s between start_processing and stop_processing", n, n == 1 ? "" : "s");
        line("no_alloc", n == 0, "no allocation on the audio thread", n ? buf : "");
        p->destroy(p);
    }
    {   // 7. every note ends
        const clap_plugin_t *p = make(L);
        Take t = play(p, song, frames, 256);
        float tail = peak_of(t.out, 38400);
        int ends = 0;
        for (auto &e : t.said) if (e.header.type == CLAP_EVENT_NOTE_END && e.header.space_id == CLAP_CORE_EVENT_SPACE_ID) ends++;
        std::snprintf(buf, sizeof buf, "%s%d of 3 notes were reported with CLAP_EVENT_NOTE_END", tail > 1e-4f ? "still sounding 0.5 s after the last note-off; " : "", ends);
        line("ends", tail <= 1e-4f && ends == 3, "every note ends, and the host is told", tail <= 1e-4f && ends == 3 ? "" : buf);
        p->destroy(p);
    }
    ww::num("passed", passed); ww::num("total", total);
    std::printf("\n%d of %d\n", passed, total);
    unload();
    ww::wav(ref);
    return 0;
}

}  // namespace host
