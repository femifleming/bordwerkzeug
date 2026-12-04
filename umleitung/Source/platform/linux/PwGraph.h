#pragma once
// umleitung on Linux — one connection to PipeWire for the whole app (a thread loop), and a mirror of its graph: nodes
// (devices, app streams, umleitung's own), their ports, the clients, and the "default" / "settings" metadata. Every
// read and write takes the loop's lock; changes are told to the listeners on the message thread.
#include <juce_core/juce_core.h>
#include <juce_events/juce_events.h>
#include <pipewire/pipewire.h>
#include <pipewire/extensions/metadata.h>
#include <functional>
#include <map>
#include <memory>
#include <mutex>
#include <set>
#include <string>
#include <vector>

namespace um::pw
{
struct Port
{
    uint32_t id = 0, nodeId = 0;
    bool output = false, monitor = false;
    int index = 0;                       // port.id: its place among the node's ports of that direction
    std::string name, channel;           // port.name ("playback_FL"), audio.channel ("FL")
};

struct Node
{
    uint32_t id = 0;
    uint64_t serial = 0;
    std::string mediaClass, name, description, nick, appName, binary, deviceApi, bus, factory;
    int pid = 0, channels = 0, rate = 0; uint32_t clientId = 0;
    bool isVirtual = false, hidden = false;
    pw_node_state state = PW_NODE_STATE_SUSPENDED;
    // (the bound proxy, for the full properties and the state)
    pw_proxy* proxy = nullptr; spa_hook hook {}; class Graph* graph = nullptr;
    bool isStreamOut() const { return mediaClass == "Stream/Output/Audio"; }
    bool isStreamIn() const  { return mediaClass == "Stream/Input/Audio"; }
    bool isSink() const      { return mediaClass == "Audio/Sink" || mediaClass == "Audio/Duplex"; }
    bool isSource() const    { return mediaClass == "Audio/Source" || mediaClass == "Audio/Source/Virtual" || mediaClass == "Audio/Duplex"; }
    bool isDevice() const    { return isSink() || isSource(); }
    juce::String label() const { return juce::String::fromUTF8 ((description.empty() ? (nick.empty() ? name : nick) : description).c_str()); }
};

struct Client
{
    uint32_t id = 0; int pid = 0, secPid = 0;
    std::string appName, binary;
    pw_proxy* proxy = nullptr; spa_hook hook {}; class Graph* graph = nullptr;
};

/** a process's app id (umleitung's "bundle id" on Linux): the executable's name, no spaces */
juce::String appIdFor (const juce::String& binaryOrPath);

class Graph
{
public:
    /** the one connection (made on first use; null when PipeWire can't be reached) */
    static Graph* get();
    ~Graph();

    bool connected() const { return core != nullptr && ! broken; }
    juce::String serverVersion() const { return version; }

    /** the loop's lock: hold it for everything below and for any PipeWire call */
    struct Lock { explicit Lock (Graph& g) : gr (g) { pw_thread_loop_lock (gr.loop); } ~Lock() { pw_thread_loop_unlock (gr.loop); } Graph& gr; };

    // ---- the mirror (under the lock)
    std::map<uint32_t, std::unique_ptr<Node>> nodes;
    std::map<uint32_t, Port> ports;
    std::map<uint32_t, std::unique_ptr<Client>> clients;
    std::map<uint32_t, std::pair<uint32_t, uint32_t>> linkGlobals;   // link id → (output port, input port)
    std::string defaultSink, defaultSource;     // node names
    int clockRate = 48000, forceRate = 0; std::vector<int> allowedRates { 48000 };
    const Node* nodeByName (const std::string& name) const;
    /** a node's ports of one direction, in order (output: monitor ports only when it has no other output ports, or when asked) */
    std::vector<const Port*> portsOf (uint32_t nodeId, bool output, bool monitor = false) const;

    // ---- changes (under the lock)
    pw_proxy* link (uint32_t outPort, uint32_t inPort);                 // a link that lives as long as its proxy
    pw_proxy* makeNode (const std::map<std::string, std::string>& props); // an adapter node (null sinks)
    void destroyGlobal (uint32_t id);
    void setTarget (uint32_t streamNode, const std::string& targetName); // empty: back to the default
    void setDefault (bool sink, const std::string& nodeName);
    pw_core* coreHandle() { return core; }
    pw_thread_loop* threadLoop() { return loop; }
    /** wait (message thread, without the lock) until the server has handled everything sent so far */
    bool sync (int timeoutMs = 2000);

    /** called on the pw thread (under the lock) after any change in the graph */
    std::vector<std::pair<int, std::function<void()>>> graphHooks;
    int addGraphHook (std::function<void()> f) { graphHooks.push_back ({ ++hookIds, std::move (f) }); return hookIds; }
    void removeGraphHook (int id) { graphHooks.erase (std::remove_if (graphHooks.begin(), graphHooks.end(), [id] (auto& h) { return h.first == id; }), graphHooks.end()); }
    /** called on the message thread when devices / app streams come and go (any thread may add; under the lock) */
    std::vector<std::pair<int, std::function<void (bool devices, bool streams)>>> listeners;
    int addListener (std::function<void (bool, bool)> f) { listeners.push_back ({ ++hookIds, std::move (f) }); return hookIds; }
    void removeListener (int id) { listeners.erase (std::remove_if (listeners.begin(), listeners.end(), [id] (auto& h) { return h.first == id; }), listeners.end()); }

    // (the pw thread's)
    void onGlobal (uint32_t id, const char* type, const spa_dict* props);
    void onGlobalRemove (uint32_t id);
    void onNodeInfo (Node&, const pw_node_info*);
    void onClientInfo (Client&, const pw_client_info*);
    /** a stream's process: its own properties, else its client's (the app's pid, or the socket's) */
    void fillFromClient (Node&);
    void onMetadata (bool isDefault, uint32_t subject, const char* key, const char* value);
    void changed (bool devices, bool streams);
    void onDone (int seq) { doneSeq = seq; pw_thread_loop_signal (loop, false); }
    void onError (uint32_t id, int res, const char* msg);

private:
    Graph();
    bool open();
    pw_thread_loop* loop = nullptr; pw_context* context = nullptr; pw_core* core = nullptr; pw_registry* registry = nullptr;
    spa_hook coreHook {}, registryHook {};
    pw_metadata* defaultMeta = nullptr; pw_metadata* settingsMeta = nullptr; spa_hook defaultHook {}, settingsHook {};
    int doneSeq = -1, hookIds = 0;
    bool broken = false, notifyPending = false, devPending = false, streamPending = false;
    juce::String version;
};
} // namespace um::pw
