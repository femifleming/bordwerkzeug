/* shell.h: the half of a plug-in that is the same every time, as you wrote it in "a plug-in from nothing".
 * Include it at the END of your file. Above it you have written:
 *
 *   typedef struct { ... } Plug;                     what one instance remembers
 *   static void setup(Plug *p)                       starting values, once, before anything else
 *   static bool activate(plugin, rate, min, max)     get ready
 *   static clap_process_status process(plugin, pr)   the sound
 *   static const void *get_extension(plugin, id)     what else you can do
 *
 * and maybe, each with a #define so this file knows:
 *   PLUG_ID, PLUG_NAME, PLUG_KIND      the descriptor
 *   HAS_DEACTIVATE, HAS_RESET          you wrote deactivate(plugin) or reset(plugin) yourself */
#pragma once
#include <clap/clap.h>
#include <stdlib.h>
#include <string.h>

#ifndef PLUG_ID
#define PLUG_ID "org.example.lesson"
#endif
#ifndef PLUG_NAME
#define PLUG_NAME "Lesson"
#endif
#ifndef PLUG_KIND
#define PLUG_KIND CLAP_PLUGIN_FEATURE_AUDIO_EFFECT
#endif

typedef struct {
    clap_plugin_t plugin;       /* what the host sees */
    const clap_host_t *host;
    Plug mine;                  /* what you see: plugin->plugin_data points here */
} Shell;

static const char *const shell_features[] = { PLUG_KIND, CLAP_PLUGIN_FEATURE_STEREO, NULL };
static const clap_plugin_descriptor_t shell_descriptor = {
    CLAP_VERSION_INIT, PLUG_ID, PLUG_NAME, "you", "", "", "", "1.0.0", "", shell_features
};

static bool shell_init(const clap_plugin_t *plugin) { setup(plugin->plugin_data); return true; }
static void shell_destroy(const clap_plugin_t *plugin)
{
    free((char *) plugin->plugin_data - offsetof(Shell, mine));
}
#ifndef HAS_DEACTIVATE
static void deactivate(const clap_plugin_t *plugin) { (void) plugin; }
#endif
#ifndef HAS_RESET
static void reset(const clap_plugin_t *plugin) { (void) plugin; }
#endif
static bool shell_start(const clap_plugin_t *plugin) { (void) plugin; return true; }
static void shell_stop(const clap_plugin_t *plugin) { (void) plugin; }
static void shell_main_thread(const clap_plugin_t *plugin) { (void) plugin; }

static const clap_plugin_t shell_table = {
    &shell_descriptor, NULL,
    shell_init, shell_destroy, activate, deactivate, shell_start, shell_stop, reset,
    process, get_extension, shell_main_thread
};

static uint32_t shell_count(const clap_plugin_factory_t *f) { (void) f; return 1; }
static const clap_plugin_descriptor_t *shell_describe(const clap_plugin_factory_t *f, uint32_t i)
{
    (void) f;
    return i == 0 ? &shell_descriptor : NULL;
}
static const clap_plugin_t *shell_create(const clap_plugin_factory_t *f, const clap_host_t *host, const char *id)
{
    (void) f;
    if (strcmp(id, shell_descriptor.id) != 0) return NULL;
    Shell *s = calloc(1, sizeof *s);
    if (!s) return NULL;
    s->plugin = shell_table;
    s->plugin.plugin_data = &s->mine;
    s->host = host;
    return &s->plugin;
}
static const clap_plugin_factory_t shell_factory = { shell_count, shell_describe, shell_create };

static bool shell_entry_init(const char *path) { (void) path; return true; }
static void shell_entry_deinit(void) { }
static const void *shell_get_factory(const char *id)
{
    return strcmp(id, CLAP_PLUGIN_FACTORY_ID) == 0 ? &shell_factory : NULL;
}

CLAP_EXPORT const clap_plugin_entry_t clap_entry = {
    CLAP_VERSION_INIT, shell_entry_init, shell_entry_deinit, shell_get_factory
};
