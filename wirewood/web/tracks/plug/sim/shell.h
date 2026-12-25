// shell.h: the entry point, the factory, the descriptor and the lifecycle from the lesson
// "CLAP from the ground", written once and wrapped around YOUR struct, so the page can be about
// what is new. (Real projects do the same: the CLAP project's own clap-helpers wraps these C
// structs in a C++ class, and clap-juce-extensions wraps a whole JUCE plug-in.)
//
// Your struct needs four functions:
//
//   void activate(double sample_rate, uint32_t max_frames);      // [main-thread] get ready; allocate here
//   void reset();                                                // [audio-thread] clear voices, filters, delay lines
//   clap_process_status process(const clap_process_t *p);        // [audio-thread] the callback
//   const void *extension(const char *id);                       // [thread-safe] "clap.params" -> &your_params, else nullptr
//
// and one line at the bottom of the file:
//
//   CLAP_SHELL(Pip, "com.wirewood.pip", "Pip", CLAP_PLUGIN_FEATURE_INSTRUMENT, CLAP_PLUGIN_FEATURE_SYNTHESIZER)
//
// Inside the extension functions you write, get from the clap_plugin to your struct the usual way:
//   Pip *self = (Pip *) plugin->plugin_data;
#pragma once

#include <clap/clap.h>
#include <cstring>

namespace shell {

// one instance: your struct with the clap_plugin the host holds on to
template <class T> struct Instance : T { clap_plugin_t plugin; };

template <class T> T *self_of(const clap_plugin_t *p) { return (T *) p->plugin_data; }

template <class T> const clap_plugin_t *create(const clap_plugin_descriptor_t *desc)
{
    Instance<T> *in = new Instance<T>();
    clap_plugin_t &p = in->plugin;
    p.desc = desc;
    p.plugin_data = static_cast<T *>(in);
    p.init = [](const clap_plugin_t *) { return true; };
    p.destroy = [](const clap_plugin_t *p) { delete static_cast<Instance<T> *>(self_of<T>(p)); };
    p.activate = [](const clap_plugin_t *p, double sr, uint32_t, uint32_t max_frames) { self_of<T>(p)->activate(sr, max_frames); return true; };
    p.deactivate = [](const clap_plugin_t *) {};
    p.start_processing = [](const clap_plugin_t *) { return true; };
    p.stop_processing = [](const clap_plugin_t *) {};
    p.reset = [](const clap_plugin_t *p) { self_of<T>(p)->reset(); };
    p.process = [](const clap_plugin_t *p, const clap_process_t *process) -> clap_process_status { return self_of<T>(p)->process(process); };
    p.get_extension = [](const clap_plugin_t *p, const char *id) -> const void * { return self_of<T>(p)->extension(id); };
    p.on_main_thread = [](const clap_plugin_t *) {};
    return &p;
}

}  // namespace shell

#define CLAP_SHELL(T, ID, NAME, ...)                                                                                   \
    static const char *const shell_features[] = { __VA_ARGS__, nullptr };                                              \
    static const clap_plugin_descriptor_t shell_desc = { CLAP_VERSION, ID, NAME, "Wirewood", "", "", "", "1.0.0", "",   \
                                                         shell_features };                                             \
    static const clap_plugin_factory_t shell_factory = {                                                               \
        [](const clap_plugin_factory_t *) -> uint32_t { return 1; },                                                   \
        [](const clap_plugin_factory_t *, uint32_t i) -> const clap_plugin_descriptor_t * {                            \
            return i == 0 ? &shell_desc : nullptr;                                                                     \
        },                                                                                                             \
        [](const clap_plugin_factory_t *, const clap_host_t *, const char *id) -> const clap_plugin_t * {              \
            return id && !std::strcmp(id, shell_desc.id) ? shell::create<T>(&shell_desc) : nullptr;                    \
        },                                                                                                             \
    };                                                                                                                 \
    const clap_plugin_entry_t clap_entry = {                                                                           \
        CLAP_VERSION,                                                                                                  \
        [](const char *) { return true; },                                                                             \
        []() {},                                                                                                       \
        [](const char *id) -> const void * {                                                                           \
            return id && !std::strcmp(id, CLAP_PLUGIN_FACTORY_ID) ? &shell_factory : nullptr;                          \
        },                                                                                                             \
    };
