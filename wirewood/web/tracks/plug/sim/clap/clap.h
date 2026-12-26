/* clap/clap.h: the part of the CLAP plug-in format that Wirewood's lessons use, in one file, for C.
 *
 * Same names, same field order and same function signatures as CLAP 1.2.7, so what you write against it
 * also compiles against the real headers: https://github.com/free-audio/clap
 * Left out: the C++ guards, the other events (note expression, modulation, transport, MIDI) and most extensions
 * (the window, audio ports, note ports, tail, log, timers).
 * The words in [square brackets] say which thread may call a function: that is part of the format.
 *
 * CLAP is used under the MIT licence:
 *
 * MIT License
 *
 * Copyright (c) 2021 Alexandre BIQUE
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
#pragma once

#include <stdint.h>
#include <stddef.h>
#include <stdbool.h>

/* ------------------------------------------------------------------ private/macros.h */

#if !defined(CLAP_EXPORT)
#   if defined _WIN32 || defined __CYGWIN__
#      ifdef __GNUC__
#         define CLAP_EXPORT __attribute__((dllexport))
#      else
#         define CLAP_EXPORT __declspec(dllexport)
#      endif
#   else
#      define CLAP_EXPORT __attribute__((visibility("default")))     /* seen from outside the library */
#   endif
#endif
#if !defined(CLAP_ABI)
#   if defined _WIN32 || defined __CYGWIN__
#      define CLAP_ABI __cdecl
#   else
#      define CLAP_ABI                                                /* nothing to add on Mac and Linux */
#   endif
#endif

/* ------------------------------------------------------------------ version.h */

typedef struct clap_version {
   uint32_t major;
   uint32_t minor;
   uint32_t revision;
} clap_version_t;

#define CLAP_VERSION_MAJOR 1
#define CLAP_VERSION_MINOR 2
#define CLAP_VERSION_REVISION 7
#define CLAP_VERSION_INIT                                                                          \
   { (uint32_t)CLAP_VERSION_MAJOR, (uint32_t)CLAP_VERSION_MINOR, (uint32_t)CLAP_VERSION_REVISION }

static const clap_version_t CLAP_VERSION = CLAP_VERSION_INIT;

/* a host and a plug-in can talk if the major number is 1 or more */
static inline bool clap_version_is_compatible(const clap_version_t v) { return v.major >= 1; }

/* ------------------------------------------------------------------ id.h, string-sizes.h */

typedef uint32_t clap_id;
static const clap_id CLAP_INVALID_ID = UINT32_MAX;

enum {
   CLAP_NAME_SIZE = 256,
   CLAP_PATH_SIZE = 1024,
};

/* ------------------------------------------------------------------ host.h: what the DAW hands the plug-in */

typedef struct clap_host {
   clap_version_t clap_version;

   void *host_data;        /* the host's own pointer: not yours */

   const char *name;       /* "Bitwig Studio" */
   const char *vendor;
   const char *url;
   const char *version;

   /* ask the host for one of its extensions. [thread-safe] */
   const void *(CLAP_ABI *get_extension)(const struct clap_host *host, const char *extension_id);

   /* "please deactivate me and activate me again" (the latency changed, say). [thread-safe] */
   void(CLAP_ABI *request_restart)(const struct clap_host *host);

   /* "please start calling process again". [thread-safe] */
   void(CLAP_ABI *request_process)(const struct clap_host *host);

   /* "please call my on_main_thread soon". [thread-safe] */
   void(CLAP_ABI *request_callback)(const struct clap_host *host);
} clap_host_t;

/* ------------------------------------------------------------------ events.h */

/* every event starts with this header; the rest of the struct depends on `type` */
typedef struct clap_event_header {
   uint32_t size;     /* size of the whole event in bytes, header included */
   uint32_t time;     /* which sample of this block the event happens at */
   uint16_t space_id; /* whose event types these are: CLAP_CORE_EVENT_SPACE_ID for the ones below */
   uint16_t type;     /* CLAP_EVENT_NOTE_ON ... */
   uint32_t flags;    /* clap_event_flags */
} clap_event_header_t;

static const uint16_t CLAP_CORE_EVENT_SPACE_ID = 0;

enum clap_event_flags {
   CLAP_EVENT_IS_LIVE = 1 << 0,       /* played right now by a person, not from the timeline */
   CLAP_EVENT_DONT_RECORD = 1 << 1,
};

enum {
   CLAP_EVENT_NOTE_ON = 0,            /* these four use clap_event_note */
   CLAP_EVENT_NOTE_OFF = 1,
   CLAP_EVENT_NOTE_CHOKE = 2,         /* stop at once, no release (a closed hat chokes an open one) */
   CLAP_EVENT_NOTE_END = 3,           /* plug-in -> host: "that voice has finished sounding" */
   CLAP_EVENT_NOTE_EXPRESSION = 4,
   CLAP_EVENT_PARAM_VALUE = 5,        /* clap_event_param_value */
   CLAP_EVENT_PARAM_MOD = 6,
   CLAP_EVENT_PARAM_GESTURE_BEGIN = 7,
   CLAP_EVENT_PARAM_GESTURE_END = 8,
   CLAP_EVENT_TRANSPORT = 9,
   CLAP_EVENT_MIDI = 10,
   CLAP_EVENT_MIDI_SYSEX = 11,
   CLAP_EVENT_MIDI2 = 12,
};

typedef struct clap_event_note {
   clap_event_header_t header;

   int32_t note_id;    /* the host's own number for this note, or -1 */
   int16_t port_index;
   int16_t channel;    /* 0..15 */
   int16_t key;        /* 0..127, like MIDI */
   double  velocity;   /* 0..1 (not 0..127) */
} clap_event_note_t;

typedef struct clap_event_param_value {
   clap_event_header_t header;

   clap_id param_id;   /* which parameter (its id, not its index) */
   void   *cookie;     /* whatever you put in clap_param_info.cookie, handed back */

   int32_t note_id;    /* -1 everywhere here: "all notes" */
   int16_t port_index;
   int16_t channel;
   int16_t key;

   double value;
} clap_event_param_value_t;

/* the events coming in. The host delivers them sorted by header.time. */
typedef struct clap_input_events {
   void *ctx;          /* the host's own pointer */

   /* how many events */
   uint32_t(CLAP_ABI *size)(const struct clap_input_events *list);

   /* event number `index`; it stays valid until process() returns */
   const clap_event_header_t *(CLAP_ABI *get)(const struct clap_input_events *list, uint32_t index);
} clap_input_events_t;

/* the events going out; push them in time order */
typedef struct clap_output_events {
   void *ctx;

   /* copies the event into the host's list; false if it could not */
   bool(CLAP_ABI *try_push)(const struct clap_output_events *list,
                            const clap_event_header_t       *event);
} clap_output_events_t;

/* the transport event has many fields the lessons don't use; process() gets NULL for it here */
typedef struct clap_event_transport clap_event_transport_t;

/* ------------------------------------------------------------------ audio-buffer.h */

/* one port's audio: an array of channels, each channel an array of samples (not interleaved) */
typedef struct clap_audio_buffer {
   float  **data32;        /* data32[channel][frame]; one of data32 / data64 is set */
   double **data64;
   uint32_t channel_count;
   uint32_t latency;       /* latency from/to the audio interface */
   uint64_t constant_mask; /* bit c set: channel c holds one value for the whole block (often silence) */
} clap_audio_buffer_t;

/* ------------------------------------------------------------------ process.h */

enum {
   CLAP_PROCESS_ERROR = 0,                 /* it failed: the host throws the output away */
   CLAP_PROCESS_CONTINUE = 1,              /* fine, keep calling */
   CLAP_PROCESS_CONTINUE_IF_NOT_QUIET = 2, /* fine, keep calling while the output isn't silent */
   CLAP_PROCESS_TAIL = 3,                  /* use my tail length (clap.tail) to decide */
   CLAP_PROCESS_SLEEP = 4,                 /* fine, and nothing more to do until an event or new input */
};
typedef int32_t clap_process_status;

typedef struct clap_process {
   int64_t steady_time;    /* a sample counter that only goes forward; -1 if the host has none */

   uint32_t frames_count;  /* how many samples in this block */

   const clap_event_transport_t *transport;   /* tempo, position... or NULL */

   const clap_audio_buffer_t *audio_inputs;   /* one per input port */
   clap_audio_buffer_t       *audio_outputs;  /* one per output port */
   uint32_t                   audio_inputs_count;
   uint32_t                   audio_outputs_count;

   const clap_input_events_t  *in_events;     /* notes and parameter changes for this block */
   const clap_output_events_t *out_events;    /* what you want to tell the host */
} clap_process_t;

/* ------------------------------------------------------------------ plugin-features.h (some of them) */

#define CLAP_PLUGIN_FEATURE_INSTRUMENT "instrument"
#define CLAP_PLUGIN_FEATURE_AUDIO_EFFECT "audio-effect"
#define CLAP_PLUGIN_FEATURE_NOTE_EFFECT "note-effect"
#define CLAP_PLUGIN_FEATURE_ANALYZER "analyzer"

#define CLAP_PLUGIN_FEATURE_SYNTHESIZER "synthesizer"
#define CLAP_PLUGIN_FEATURE_SAMPLER "sampler"
#define CLAP_PLUGIN_FEATURE_DRUM "drum"
#define CLAP_PLUGIN_FEATURE_FILTER "filter"
#define CLAP_PLUGIN_FEATURE_EQUALIZER "equalizer"
#define CLAP_PLUGIN_FEATURE_DISTORTION "distortion"
#define CLAP_PLUGIN_FEATURE_COMPRESSOR "compressor"
#define CLAP_PLUGIN_FEATURE_LIMITER "limiter"
#define CLAP_PLUGIN_FEATURE_DELAY "delay"
#define CLAP_PLUGIN_FEATURE_REVERB "reverb"
#define CLAP_PLUGIN_FEATURE_TREMOLO "tremolo"
#define CLAP_PLUGIN_FEATURE_GRANULAR "granular"
#define CLAP_PLUGIN_FEATURE_UTILITY "utility"

#define CLAP_PLUGIN_FEATURE_MONO "mono"
#define CLAP_PLUGIN_FEATURE_STEREO "stereo"
#define CLAP_PLUGIN_FEATURE_SURROUND "surround"
#define CLAP_PLUGIN_FEATURE_AMBISONIC "ambisonic"

/* ------------------------------------------------------------------ plugin.h */

/* what a plug-in says about itself before any instance exists */
typedef struct clap_plugin_descriptor {
   clap_version_t clap_version;

   const char *id;          /* yours for ever: "com.you.thing". Sessions find the plug-in by it. */
   const char *name;        /* what the DAW shows */
   const char *vendor;
   const char *url;
   const char *manual_url;
   const char *support_url;
   const char *version;     /* "1.0.2" */
   const char *description;

   const char *const *features;   /* a list of words ending in NULL: "audio-effect", "stereo", NULL */
} clap_plugin_descriptor_t;

/* one instance of a plug-in: a struct of function pointers plus your own pointer */
typedef struct clap_plugin {
   const clap_plugin_descriptor_t *desc;

   void *plugin_data;      /* yours: point it at your own struct */

   /* the first call after create_plugin. From here you may talk to the host. [main-thread] */
   bool(CLAP_ABI *init)(const struct clap_plugin *plugin);

   /* free everything. The host deactivates first. [main-thread & !active] */
   void(CLAP_ABI *destroy)(const struct clap_plugin *plugin);

   /* "get ready": the sample rate, and the smallest and largest block you will be given.
      Allocate here. [main-thread & !active] */
   bool(CLAP_ABI *activate)(const struct clap_plugin *plugin,
                            double                    sample_rate,
                            uint32_t                  min_frames_count,
                            uint32_t                  max_frames_count);
   /* [main-thread & active] */
   void(CLAP_ABI *deactivate)(const struct clap_plugin *plugin);

   /* [audio-thread & active & !processing] */
   bool(CLAP_ABI *start_processing)(const struct clap_plugin *plugin);

   /* [audio-thread & active & processing] */
   void(CLAP_ABI *stop_processing)(const struct clap_plugin *plugin);

   /* clear delay lines, filters, envelopes; kill all voices; parameters keep their values.
      [audio-thread & active] */
   void(CLAP_ABI *reset)(const struct clap_plugin *plugin);

   /* the audio callback. Everything `process` points at is valid until you return.
      [audio-thread & active & processing] */
   clap_process_status(CLAP_ABI *process)(const struct clap_plugin *plugin,
                                          const clap_process_t     *process);

   /* "do you speak clap.params?": give back a pointer to that extension's struct, or NULL.
      [thread-safe] */
   const void *(CLAP_ABI *get_extension)(const struct clap_plugin *plugin, const char *id);

   /* the answer to host->request_callback(host). [main-thread] */
   void(CLAP_ABI *on_main_thread)(const struct clap_plugin *plugin);
} clap_plugin_t;

/* ------------------------------------------------------------------ factory/plugin-factory.h */

static const char CLAP_PLUGIN_FACTORY_ID[] = "clap.plugin-factory";

/* the list of plug-ins inside this file, and the way to make one. Every function: [thread-safe] */
typedef struct clap_plugin_factory {
   uint32_t(CLAP_ABI *get_plugin_count)(const struct clap_plugin_factory *factory);

   /* the descriptor at `index`, or NULL */
   const clap_plugin_descriptor_t *(CLAP_ABI *get_plugin_descriptor)(
      const struct clap_plugin_factory *factory, uint32_t index);

   /* make an instance by its id, or NULL. The host frees it with plugin->destroy(plugin).
      Don't call the host from in here: wait for init. */
   const clap_plugin_t *(CLAP_ABI *create_plugin)(const struct clap_plugin_factory *factory,
                                                  const clap_host_t                *host,
                                                  const char                       *plugin_id);
} clap_plugin_factory_t;

/* ------------------------------------------------------------------ entry.h */

/* the one thing a .clap file exports */
typedef struct clap_plugin_entry {
   clap_version_t clap_version;   /* set it to CLAP_VERSION */

   /* called first, with the path of the .clap file. Keep it quick: hosts scan every plug-in. */
   bool(CLAP_ABI *init)(const char *plugin_path);

   /* called last */
   void(CLAP_ABI *deinit)(void);

   /* "do you have a clap.plugin-factory?": a pointer to it, or NULL for an id you don't know.
      [thread-safe] */
   const void *(CLAP_ABI *get_factory)(const char *factory_id);
} clap_plugin_entry_t;

/* the host looks this name up in the library */
CLAP_EXPORT extern const clap_plugin_entry_t clap_entry;

/* ------------------------------------------------------------------ stream.h */

typedef struct clap_istream {
   void *ctx;

   /* how many bytes were read (maybe fewer than you asked for); 0 at the end; -1 on an error */
   int64_t(CLAP_ABI *read)(const struct clap_istream *stream, void *buffer, uint64_t size);
} clap_istream_t;

typedef struct clap_ostream {
   void *ctx;

   /* how many bytes were written (maybe fewer than you asked for); -1 on an error */
   int64_t(CLAP_ABI *write)(const struct clap_ostream *stream, const void *buffer, uint64_t size);
} clap_ostream_t;

/* ------------------------------------------------------------------ ext/params.h */

static const char CLAP_EXT_PARAMS[] = "clap.params";

enum {
   CLAP_PARAM_IS_STEPPED = 1 << 0,       /* whole numbers only */
   CLAP_PARAM_IS_PERIODIC = 1 << 1,
   CLAP_PARAM_IS_HIDDEN = 1 << 2,
   CLAP_PARAM_IS_READONLY = 1 << 3,
   CLAP_PARAM_IS_BYPASS = 1 << 4,
   CLAP_PARAM_IS_AUTOMATABLE = 1 << 5,   /* the host may draw automation for it */
   CLAP_PARAM_IS_AUTOMATABLE_PER_NOTE_ID = 1 << 6,
   CLAP_PARAM_IS_AUTOMATABLE_PER_KEY = 1 << 7,
   CLAP_PARAM_IS_AUTOMATABLE_PER_CHANNEL = 1 << 8,
   CLAP_PARAM_IS_AUTOMATABLE_PER_PORT = 1 << 9,
   CLAP_PARAM_IS_MODULATABLE = 1 << 10,  /* the host may add to it without changing its value */
   CLAP_PARAM_IS_MODULATABLE_PER_NOTE_ID = 1 << 11,
   CLAP_PARAM_IS_MODULATABLE_PER_KEY = 1 << 12,
   CLAP_PARAM_IS_MODULATABLE_PER_CHANNEL = 1 << 13,
   CLAP_PARAM_IS_MODULATABLE_PER_PORT = 1 << 14,
   CLAP_PARAM_REQUIRES_PROCESS = 1 << 15,
   CLAP_PARAM_IS_ENUM = 1 << 16,
};
typedef uint32_t clap_param_info_flags;

typedef struct clap_param_info {
   clap_id id;                    /* never changes, even when you reorder or add parameters */

   clap_param_info_flags flags;

   void *cookie;                  /* handed back in every event for this parameter */

   char name[CLAP_NAME_SIZE];     /* "Level" */
   char module[CLAP_PATH_SIZE];   /* a path for grouping: "" or "filter/env" */

   double min_value;
   double max_value;
   double default_value;
} clap_param_info_t;

typedef struct clap_plugin_params {
   /* how many parameters. [main-thread] */
   uint32_t(CLAP_ABI *count)(const clap_plugin_t *plugin);

   /* fill in the info for parameter number `param_index` (0 .. count-1). [main-thread] */
   bool(CLAP_ABI *get_info)(const clap_plugin_t *plugin,
                            uint32_t             param_index,
                            clap_param_info_t   *param_info);

   /* the value now. [main-thread] */
   bool(CLAP_ABI *get_value)(const clap_plugin_t *plugin, clap_id param_id, double *out_value);

   /* a value as the text the DAW shows: "-6.0 dB". [main-thread] */
   bool(CLAP_ABI *value_to_text)(const clap_plugin_t *plugin,
                                 clap_id              param_id,
                                 double               value,
                                 char                *out_buffer,
                                 uint32_t             out_buffer_capacity);

   /* what a person typed, as a value. [main-thread] */
   bool(CLAP_ABI *text_to_value)(const clap_plugin_t *plugin,
                                 clap_id              param_id,
                                 const char          *param_value_text,
                                 double              *out_value);

   /* parameter events with no audio. Never at the same time as process.
      [active ? audio-thread : main-thread] */
   void(CLAP_ABI *flush)(const clap_plugin_t        *plugin,
                         const clap_input_events_t  *in,
                         const clap_output_events_t *out);
} clap_plugin_params_t;

/* ------------------------------------------------------------------ ext/state.h */

static const char CLAP_EXT_STATE[] = "clap.state";

typedef struct clap_plugin_state {
   /* write everything a session must remember; true if it all went out. [main-thread] */
   bool(CLAP_ABI *save)(const clap_plugin_t *plugin, const clap_ostream_t *stream);

   /* read it back; true if the state was restored. [main-thread] */
   bool(CLAP_ABI *load)(const clap_plugin_t *plugin, const clap_istream_t *stream);
} clap_plugin_state_t;

/* ------------------------------------------------------------------ ext/latency.h */

static const char CLAP_EXT_LATENCY[] = "clap.latency";

typedef struct clap_plugin_latency {
   /* how many samples late the output is. [main-thread & (being-activated | active)] */
   uint32_t(CLAP_ABI *get)(const clap_plugin_t *plugin);
} clap_plugin_latency_t;

typedef struct clap_host_latency {
   /* "my latency changed". Only allowed while being activated; if you are already active,
      call host->request_restart(host) instead. [main-thread & being-activated] */
   void(CLAP_ABI *changed)(const clap_host_t *host);
} clap_host_latency_t;
