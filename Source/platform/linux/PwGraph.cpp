// umleitung on Linux — the PipeWire connection and the graph's mirror (see PwGraph.h).
#include "PwGraph.h"
#include <unistd.h>
#include <cstring>

namespace um::pw
{
namespace
{
const char* prop (const spa_dict* d, const char* key) { const char* v = d != nullptr ? spa_dict_lookup (d, key) : nullptr; return v != nullptr ? v : ""; }
int getInt (const spa_dict* d, const char* key, int def = 0) { const char* v = prop (d, key); return *v ? atoi (v) : def; }

/** {"name":"alsa_output.x"} → alsa_output.x */
std::string jsonName (const char* value)
{
    if (value == nullptr) return {};
    auto v = juce::JSON::parse (juce::String::fromUTF8 (value));
    if (auto* o = v.getDynamicObject()) return o->getProperty ("name").toString().toStdString();
    return {};
}
std::vector<int> jsonInts (const char* value)
{
    std::vector<int> r;
    for (auto& t : juce::StringArray::fromTokens (juce::String::fromUTF8 (value != nullptr ? value : ""), "[], ", "")) if (t.getIntValue() > 0) r.push_back (t.getIntValue());
    return r;
}

// ---- the C callbacks
void coreDone (void* data, uint32_t id, int seq) { if (id == PW_ID_CORE) static_cast<Graph*> (data)->onDone (seq); }
void coreError (void* data, uint32_t id, int seq, int res, const char* msg) { (void) seq; static_cast<Graph*> (data)->onError (id, res, msg); }
void coreInfo (void* data, const pw_core_info* info);
const pw_core_events kCoreEvents = [] { pw_core_events e {}; e.version = PW_VERSION_CORE_EVENTS; e.info = coreInfo; e.done = coreDone; e.error = coreError; return e; }();

void regGlobal (void* data, uint32_t id, uint32_t, const char* type, uint32_t, const spa_dict* props) { static_cast<Graph*> (data)->onGlobal (id, type, props); }
void regRemove (void* data, uint32_t id) { static_cast<Graph*> (data)->onGlobalRemove (id); }
const pw_registry_events kRegistryEvents = [] { pw_registry_events e {}; e.version = PW_VERSION_REGISTRY_EVENTS; e.global = regGlobal; e.global_remove = regRemove; return e; }();

void nodeInfo (void* data, const pw_node_info* info) { auto* n = static_cast<Node*> (data); n->graph->onNodeInfo (*n, info); }
const pw_node_events kNodeEvents = [] { pw_node_events e {}; e.version = PW_VERSION_NODE_EVENTS; e.info = nodeInfo; return e; }();
void clientInfo (void* data, const pw_client_info* info) { auto* c = static_cast<Client*> (data); c->graph->onClientInfo (*c, info); }
const pw_client_events kClientEvents = [] { pw_client_events e {}; e.version = PW_VERSION_CLIENT_EVENTS; e.info = clientInfo; return e; }();

int metaDefault (void* data, uint32_t subject, const char* key, const char*, const char* value) { static_cast<Graph*> (data)->onMetadata (true, subject, key, value); return 0; }
int metaSettings (void* data, uint32_t subject, const char* key, const char*, const char* value) { static_cast<Graph*> (data)->onMetadata (false, subject, key, value); return 0; }
const pw_metadata_events kDefaultEvents = [] { pw_metadata_events e {}; e.version = PW_VERSION_METADATA_EVENTS; e.property = metaDefault; return e; }();
const pw_metadata_events kSettingsEvents = [] { pw_metadata_events e {}; e.version = PW_VERSION_METADATA_EVENTS; e.property = metaSettings; return e; }();

Graph*& instance() { static Graph* g = nullptr; return g; }
std::once_flag& onceFlag() { static std::once_flag f; return f; }
juce::String& versionStore() { static juce::String v; return v; }
void coreInfo (void*, const pw_core_info* info) { if (info != nullptr && info->version != nullptr) versionStore() = juce::String::fromUTF8 (info->version); }
} // namespace

juce::String appIdFor (const juce::String& binaryOrPath)
{
    auto s = binaryOrPath.fromLastOccurrenceOf ("/", false, false).trim();
    return s.replaceCharacters (" ,\t", "___");
}

Graph* Graph::get()
{
    std::call_once (onceFlag(), []
    {
        // (UMLEITUNG_NO_PIPEWIRE: as if PipeWire weren't there, for tests)
        if (getenv ("UMLEITUNG_NO_PIPEWIRE") != nullptr) return;
        auto* g = new Graph();
        if (g->open()) instance() = g;
        else delete g;
    });
    return instance();
}

Graph::Graph() {}
Graph::~Graph()
{
    if (loop != nullptr) pw_thread_loop_stop (loop);
    if (core != nullptr) pw_core_disconnect (core);
    if (context != nullptr) pw_context_destroy (context);
    if (loop != nullptr) pw_thread_loop_destroy (loop);
}

bool Graph::open()
{
    pw_init (nullptr, nullptr);
    loop = pw_thread_loop_new ("umleitung pipewire", nullptr);
    if (loop == nullptr) return false;
    context = pw_context_new (pw_thread_loop_get_loop (loop), pw_properties_new (PW_KEY_APP_NAME, "umleitung", nullptr), 0);
    if (context == nullptr) return false;
    if (pw_thread_loop_start (loop) != 0) return false;
    {
        Lock l (*this);
        core = pw_context_connect (context, pw_properties_new (PW_KEY_APP_NAME, "umleitung", PW_KEY_APP_ID, "umleitung", nullptr), 0);
        if (core == nullptr) return false;
        pw_core_add_listener (core, &coreHook, &kCoreEvents, this);
        registry = pw_core_get_registry (core, PW_VERSION_REGISTRY, 0);
        pw_registry_add_listener (registry, &registryHook, &kRegistryEvents, this);
    }
    // everything there now, then the bound objects' info
    if (! sync (3000)) return false;
    sync (2000);
    version = versionStore();
    return ! broken;
}

bool Graph::sync (int timeoutMs)
{
    if (core == nullptr) return false;
    Lock l (*this);
    const int seq = pw_core_sync (core, PW_ID_CORE, 0);
    const auto until = juce::Time::getMillisecondCounter() + (juce::uint32) timeoutMs;
    while (doneSeq < seq && ! broken)
    {
        if (juce::Time::getMillisecondCounter() > until) return false;
        pw_thread_loop_timed_wait (loop, 1);
    }
    return ! broken;
}

void Graph::onError (uint32_t id, int res, const char* msg)
{
    DBG ("pipewire error on " << (int) id << ": " << res << " " << (msg ? msg : ""));
    if (id == PW_ID_CORE && res == -EPIPE) { broken = true; pw_thread_loop_signal (loop, false); }
}

void Graph::onGlobal (uint32_t id, const char* type, const spa_dict* props)
{
    if (strcmp (type, PW_TYPE_INTERFACE_Node) == 0)
    {
        auto n = std::make_unique<Node>();
        n->id = id; n->graph = this;
        n->mediaClass = prop (props, PW_KEY_MEDIA_CLASS);
        n->name = prop (props, PW_KEY_NODE_NAME);
        n->description = prop (props, PW_KEY_NODE_DESCRIPTION);
        n->nick = prop (props, PW_KEY_NODE_NICK);
        n->appName = prop (props, PW_KEY_APP_NAME);
        n->serial = (uint64_t) std::atoll (prop (props, PW_KEY_OBJECT_SERIAL));
        n->clientId = (uint32_t) getInt (props, PW_KEY_CLIENT_ID);
        // the full properties (pid, binary, channels) and the state come with the node's info
        n->proxy = (pw_proxy*) pw_registry_bind (registry, id, PW_TYPE_INTERFACE_Node, PW_VERSION_NODE, 0);
        if (n->proxy != nullptr) pw_node_add_listener ((pw_node*) n->proxy, &n->hook, &kNodeEvents, n.get());
        const bool dev = n->isDevice(), str = n->isStreamOut() || n->isStreamIn();
        nodes[id] = std::move (n);
        changed (dev, str);
    }
    else if (strcmp (type, PW_TYPE_INTERFACE_Port) == 0)
    {
        Port p;
        p.id = id;
        p.nodeId = (uint32_t) getInt (props, PW_KEY_NODE_ID);
        p.output = strcmp (prop (props, PW_KEY_PORT_DIRECTION), "out") == 0;
        p.monitor = strcmp (prop (props, PW_KEY_PORT_MONITOR), "true") == 0;
        p.index = getInt (props, PW_KEY_PORT_ID);
        p.name = prop (props, PW_KEY_PORT_NAME);
        p.channel = prop (props, PW_KEY_AUDIO_CHANNEL);
        if (p.name.rfind ("monitor_", 0) == 0) p.monitor = true;
        ports[id] = p;
        auto it = nodes.find (p.nodeId);
        changed (it != nodes.end() && it->second->isDevice(), it != nodes.end() && ! it->second->isDevice());
    }
    else if (strcmp (type, PW_TYPE_INTERFACE_Link) == 0)
    {
        linkGlobals[id] = { (uint32_t) getInt (props, PW_KEY_LINK_OUTPUT_PORT), (uint32_t) getInt (props, PW_KEY_LINK_INPUT_PORT) };
    }
    else if (strcmp (type, PW_TYPE_INTERFACE_Client) == 0)
    {
        auto c = std::make_unique<Client>();
        c->id = id; c->graph = this;
        c->secPid = getInt (props, PW_KEY_SEC_PID);
        c->proxy = (pw_proxy*) pw_registry_bind (registry, id, PW_TYPE_INTERFACE_Client, PW_VERSION_CLIENT, 0);
        if (c->proxy != nullptr) pw_client_add_listener ((pw_client*) c->proxy, &c->hook, &kClientEvents, c.get());
        clients[id] = std::move (c);
    }
    else if (strcmp (type, PW_TYPE_INTERFACE_Metadata) == 0)
    {
        const std::string name = prop (props, PW_KEY_METADATA_NAME);
        if (name == "default" && defaultMeta == nullptr)
        {
            defaultMeta = (pw_metadata*) pw_registry_bind (registry, id, PW_TYPE_INTERFACE_Metadata, PW_VERSION_METADATA, 0);
            if (defaultMeta != nullptr) pw_metadata_add_listener (defaultMeta, &defaultHook, &kDefaultEvents, this);
        }
        else if (name == "settings" && settingsMeta == nullptr)
        {
            settingsMeta = (pw_metadata*) pw_registry_bind (registry, id, PW_TYPE_INTERFACE_Metadata, PW_VERSION_METADATA, 0);
            if (settingsMeta != nullptr) pw_metadata_add_listener (settingsMeta, &settingsHook, &kSettingsEvents, this);
        }
    }
}

void Graph::onGlobalRemove (uint32_t id)
{
    if (auto it = nodes.find (id); it != nodes.end())
    {
        const bool dev = it->second->isDevice(), str = ! dev;
        if (it->second->proxy != nullptr) { spa_hook_remove (&it->second->hook); pw_proxy_destroy (it->second->proxy); }
        nodes.erase (it);
        changed (dev, str);
    }
    else if (auto p = ports.find (id); p != ports.end()) { ports.erase (p); changed (false, false); }
    else if (auto l = linkGlobals.find (id); l != linkGlobals.end()) { linkGlobals.erase (l); changed (false, false); }
    else if (auto c = clients.find (id); c != clients.end())
    {
        if (c->second->proxy != nullptr) { spa_hook_remove (&c->second->hook); pw_proxy_destroy (c->second->proxy); }
        clients.erase (c);
    }
}

void Graph::onNodeInfo (Node& n, const pw_node_info* info)
{
    if (info == nullptr) return;
    const auto oldState = n.state;
    n.state = info->state;
    if (info->props != nullptr)
    {
        const spa_dict* p = info->props;
        if (*prop (p, PW_KEY_MEDIA_CLASS)) n.mediaClass = prop (p, PW_KEY_MEDIA_CLASS);
        n.pid = getInt (p, PW_KEY_APP_PROCESS_ID, n.pid);
        if (*prop (p, PW_KEY_APP_PROCESS_BINARY)) n.binary = prop (p, PW_KEY_APP_PROCESS_BINARY);
        if (*prop (p, PW_KEY_APP_NAME)) n.appName = prop (p, PW_KEY_APP_NAME);
        if (*prop (p, PW_KEY_NODE_DESCRIPTION)) n.description = prop (p, PW_KEY_NODE_DESCRIPTION);
        n.channels = getInt (p, PW_KEY_AUDIO_CHANNELS, n.channels);
        n.rate = getInt (p, PW_KEY_AUDIO_RATE, n.rate);
        n.deviceApi = prop (p, PW_KEY_DEVICE_API);
        n.bus = prop (p, PW_KEY_DEVICE_BUS);
        n.factory = prop (p, PW_KEY_FACTORY_NAME);
        n.isVirtual = strcmp (prop (p, PW_KEY_NODE_VIRTUAL), "true") == 0 || n.factory == "support.null-audio-sink";
        n.hidden = strcmp (prop (p, "umleitung.hidden"), "true") == 0;
        if (n.clientId == 0) n.clientId = (uint32_t) getInt (p, PW_KEY_CLIENT_ID);
    }
    fillFromClient (n);
    changed (n.isDevice(), ! n.isDevice() && oldState != n.state);
}

void Graph::onClientInfo (Client& c, const pw_client_info* info)
{
    if (info == nullptr || info->props == nullptr) return;
    c.pid = getInt (info->props, PW_KEY_APP_PROCESS_ID, c.pid);
    if (*prop (info->props, PW_KEY_APP_PROCESS_BINARY)) c.binary = prop (info->props, PW_KEY_APP_PROCESS_BINARY);
    if (*prop (info->props, PW_KEY_APP_NAME)) c.appName = prop (info->props, PW_KEY_APP_NAME);
    if (c.secPid == 0) c.secPid = getInt (info->props, PW_KEY_SEC_PID);
    for (auto& [id, n] : nodes) if (n->clientId == c.id) { const int before = n->pid; fillFromClient (*n); if (n->pid != before) changed (false, true); }
}

void Graph::fillFromClient (Node& n)
{
    if (! (n.isStreamOut() || n.isStreamIn())) return;
    auto it = clients.find (n.clientId);
    if (it != clients.end())
    {
        if (n.pid <= 0) n.pid = it->second->pid > 0 ? it->second->pid : it->second->secPid;
        if (n.binary.empty()) n.binary = it->second->binary;
    }
    if (n.binary.empty() && n.pid > 0)
    {
        const auto exe = juce::File ("/proc/" + juce::String (n.pid) + "/exe").getLinkedTarget().getFullPathName();
        if (! exe.startsWith ("/proc/")) n.binary = exe.fromLastOccurrenceOf ("/", false, false).toStdString();
    }
}

void Graph::onMetadata (bool isDefault, uint32_t subject, const char* key, const char* value)
{
    if (subject != PW_ID_CORE) return;
    if (key == nullptr) { if (isDefault) { defaultSink.clear(); defaultSource.clear(); changed (true, false); } return; }
    if (isDefault)
    {
        if (strcmp (key, "default.audio.sink") == 0) { defaultSink = jsonName (value); changed (true, false); }
        else if (strcmp (key, "default.audio.source") == 0) { defaultSource = jsonName (value); changed (true, false); }
    }
    else
    {
        if (strcmp (key, "clock.rate") == 0 && value != nullptr) clockRate = std::max (8000, atoi (value));
        else if (strcmp (key, "clock.force-rate") == 0) forceRate = value != nullptr ? atoi (value) : 0;
        else if (strcmp (key, "clock.allowed-rates") == 0) { auto v = jsonInts (value); if (! v.empty()) allowedRates = v; }
    }
}

void Graph::changed (bool devices, bool streams)
{
    for (auto& [id, f] : graphHooks) f();
    devPending = devPending || devices; streamPending = streamPending || streams;
    if (notifyPending || (! devPending && ! streamPending)) return;
    notifyPending = true;
    // (on the message thread, after the burst of changes that came with it)
    juce::MessageManager::callAsync ([this]
    {
        std::vector<std::function<void (bool, bool)>> fs; bool d, s;
        { Lock l (*this); notifyPending = false; d = devPending; s = streamPending; devPending = streamPending = false; for (auto& [id, f] : listeners) fs.push_back (f); }
        for (auto& f : fs) f (d, s);
    });
}

const Node* Graph::nodeByName (const std::string& name) const
{
    for (auto& [id, n] : nodes) if (n->name == name) return n.get();
    return nullptr;
}

std::vector<const Port*> Graph::portsOf (uint32_t nodeId, bool output, bool monitor) const
{
    std::vector<const Port*> plain, mon;
    for (auto& [id, p] : ports)
        if (p.nodeId == nodeId && p.output == output) (p.monitor ? mon : plain).push_back (&p);
    auto byIndex = [] (const Port* a, const Port* b) { return a->index != b->index ? a->index < b->index : a->id < b->id; };
    std::sort (plain.begin(), plain.end(), byIndex); std::sort (mon.begin(), mon.end(), byIndex);
    if (! output) return plain;
    if (monitor) return mon;
    return plain;
}

pw_proxy* Graph::link (uint32_t outPort, uint32_t inPort)
{
    auto it = ports.find (outPort), in = ports.find (inPort);
    if (it == ports.end() || in == ports.end()) return nullptr;
    pw_properties* p = pw_properties_new (nullptr, nullptr);
    pw_properties_setf (p, PW_KEY_LINK_OUTPUT_NODE, "%u", it->second.nodeId);
    pw_properties_setf (p, PW_KEY_LINK_OUTPUT_PORT, "%u", outPort);
    pw_properties_setf (p, PW_KEY_LINK_INPUT_NODE, "%u", in->second.nodeId);
    pw_properties_setf (p, PW_KEY_LINK_INPUT_PORT, "%u", inPort);
    pw_properties_set (p, PW_KEY_OBJECT_LINGER, "false");
    auto* proxy = (pw_proxy*) pw_core_create_object (core, "link-factory", PW_TYPE_INTERFACE_Link, PW_VERSION_LINK, &p->dict, 0);
    pw_properties_free (p);
    return proxy;
}

pw_proxy* Graph::makeNode (const std::map<std::string, std::string>& props)
{
    pw_properties* p = pw_properties_new (nullptr, nullptr);
    for (auto& [k, v] : props) pw_properties_set (p, k.c_str(), v.c_str());
    auto* proxy = (pw_proxy*) pw_core_create_object (core, "adapter", PW_TYPE_INTERFACE_Node, PW_VERSION_NODE, &p->dict, 0);
    pw_properties_free (p);
    return proxy;
}

void Graph::destroyGlobal (uint32_t id) { if (registry != nullptr) pw_registry_destroy (registry, id); }

void Graph::setTarget (uint32_t streamNode, const std::string& targetName)
{
    if (defaultMeta == nullptr) return;
    if (targetName.empty()) { pw_metadata_set_property (defaultMeta, streamNode, "target.object", nullptr, nullptr); pw_metadata_set_property (defaultMeta, streamNode, "target.node", nullptr, nullptr); return; }
    const Node* t = nodeByName (targetName);
    pw_metadata_set_property (defaultMeta, streamNode, "target.object", "Spa:Id", t != nullptr ? std::to_string (t->serial).c_str() : targetName.c_str());
}

void Graph::setDefault (bool sink, const std::string& nodeName)
{
    if (defaultMeta == nullptr) return;
    const std::string v = "{ \"name\": \"" + nodeName + "\" }";
    pw_metadata_set_property (defaultMeta, PW_ID_CORE, sink ? "default.configured.audio.sink" : "default.configured.audio.source", "Spa:String:JSON", v.c_str());
}
} // namespace um::pw
