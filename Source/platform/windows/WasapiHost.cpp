// umleitung on Windows — CoreAudioHost's interface on WASAPI (shared mode).
//
//   devices        the active render and capture endpoints (an endpoint is an output or an input, never both)
//   taps           process loopback (Windows 10 2004+): an app = one capture of each of its process trees (Chrome's
//                  helpers are its children: one tree); the whole system = everything but umleitung's own tree.
//                  Older Windows: the default output's loopback (umleitung's own sound included)
//   one clock      Windows has no aggregate device: every stream has its own thread and clock. The engine runs on the
//                  clock device's render thread (or a timer, with no outputs); every other stream meets it through a
//                  DriftFifo (a resampler that follows the fifo's fill: bit for bit while the clocks agree). Each
//                  stream asks WASAPI for float at the engine's rate (AUTOCONVERTPCM), so the fifos only make up drift.
//
// What Windows can't do: silence an app at its source while it is captured (its sound keeps playing where it plays;
// send the app to a virtual cable or a device you don't listen to), leave other apps out of "the whole system"
// (process loopback excludes one process tree: umleitung's), and make virtual devices (a kernel driver; use a cable).
#include "../CoreAudioHost.h"
#include "../common/DriftFifo.h"
#include "WinUtil.h"
#include <juce_events/juce_events.h>

#include <initguid.h>
#include <windows.h>
#include <mmdeviceapi.h>
#include <audioclient.h>
#include <audiopolicy.h>
#include <endpointvolume.h>
#include <functiondiscoverykeys_devpkey.h>
#include <avrt.h>
#include <timeapi.h>
#if __has_include (<audioclientactivationparams.h>)
 #include <audioclientactivationparams.h>
#else
// (older SDKs / MinGW: the process loopback parameters, as in the Windows 10 2004 SDK)
typedef enum AUDIOCLIENT_ACTIVATION_TYPE { AUDIOCLIENT_ACTIVATION_TYPE_DEFAULT = 0, AUDIOCLIENT_ACTIVATION_TYPE_PROCESS_LOOPBACK = 1 } AUDIOCLIENT_ACTIVATION_TYPE;
typedef enum PROCESS_LOOPBACK_MODE { PROCESS_LOOPBACK_MODE_INCLUDE_TARGET_PROCESS_TREE = 0, PROCESS_LOOPBACK_MODE_EXCLUDE_TARGET_PROCESS_TREE = 1 } PROCESS_LOOPBACK_MODE;
typedef struct AUDIOCLIENT_PROCESS_LOOPBACK_PARAMS { DWORD TargetProcessId; PROCESS_LOOPBACK_MODE ProcessLoopbackMode; } AUDIOCLIENT_PROCESS_LOOPBACK_PARAMS;
typedef struct AUDIOCLIENT_ACTIVATION_PARAMS { AUDIOCLIENT_ACTIVATION_TYPE ActivationType; union { AUDIOCLIENT_PROCESS_LOOPBACK_PARAMS ProcessLoopbackParams; }; } AUDIOCLIENT_ACTIVATION_PARAMS;
#endif
#ifndef VIRTUAL_AUDIO_DEVICE_PROCESS_LOOPBACK
 #define VIRTUAL_AUDIO_DEVICE_PROCESS_LOOPBACK L"VAD\\Process_Loopback"
#endif
#ifndef AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM
 #define AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM 0x80000000
#endif
#ifndef AUDCLNT_STREAMFLAGS_SRC_DEFAULT_QUALITY
 #define AUDCLNT_STREAMFLAGS_SRC_DEFAULT_QUALITY 0x08000000
#endif
#include <atomic>
#include <chrono>
#include <map>
#include <set>
#include <thread>

namespace um
{
namespace
{
// ---- a COM pointer
template <class T> struct Com
{
    T* p = nullptr;
    Com() = default;
    Com (const Com&) = delete; Com& operator= (const Com&) = delete;
    Com (Com&& o) noexcept : p (o.p) { o.p = nullptr; }
    Com& operator= (Com&& o) noexcept { if (this != &o) { reset(); p = o.p; o.p = nullptr; } return *this; }
    ~Com() { reset(); }
    void reset() { if (p != nullptr) { p->Release(); p = nullptr; } }
    T** put() { reset(); return &p; }
    T* operator->() const { return p; }
    explicit operator bool() const { return p != nullptr; }
};

Com<IMMDeviceEnumerator> enumerator()
{
    win::ensureCom();
    Com<IMMDeviceEnumerator> e;
    CoCreateInstance (__uuidof (MMDeviceEnumerator), nullptr, CLSCTX_ALL, __uuidof (IMMDeviceEnumerator), (void**) e.put());
    return e;
}
Com<IMMDevice> deviceFor (const juce::String& uid)
{
    Com<IMMDevice> d;
    if (auto e = enumerator()) e->GetDevice (uid.toWideCharPointer(), d.put());
    return d;
}
juce::String idOf (IMMDevice* d)
{
    LPWSTR w = nullptr; juce::String r;
    if (d != nullptr && SUCCEEDED (d->GetId (&w))) { r = win::fromWide (w); CoTaskMemFree (w); }
    return r;
}
juce::String stringProp (IPropertyStore* ps, const PROPERTYKEY& k)
{
    PROPVARIANT v; PropVariantInit (&v); juce::String r;
    if (ps != nullptr && SUCCEEDED (ps->GetValue (k, &v)) && v.vt == VT_LPWSTR) r = win::fromWide (v.pwszVal);
    PropVariantClear (&v);
    return r;
}
int uintProp (IPropertyStore* ps, const PROPERTYKEY& k, int def)
{
    PROPVARIANT v; PropVariantInit (&v); int r = def;
    if (ps != nullptr && SUCCEEDED (ps->GetValue (k, &v)) && v.vt == VT_UI4) r = (int) v.ulVal;
    PropVariantClear (&v);
    return r;
}
juce::String defaultId (EDataFlow flow, ERole role)
{
    Com<IMMDevice> d;
    if (auto e = enumerator()) e->GetDefaultAudioEndpoint (flow, role, d.put());
    return idOf (d.p);
}
/** a stream's format: 32 bit float at a rate, with a channel count (and the device's speaker mask, if it has one) */
WAVEFORMATEXTENSIBLE floatFormat (int rate, int channels, DWORD mask = 0)
{
    WAVEFORMATEXTENSIBLE f {};
    f.Format.wFormatTag = WAVE_FORMAT_EXTENSIBLE;
    f.Format.nChannels = (WORD) channels;
    f.Format.nSamplesPerSec = (DWORD) rate;
    f.Format.wBitsPerSample = 32;
    f.Format.nBlockAlign = (WORD) (channels * 4);
    f.Format.nAvgBytesPerSec = (DWORD) rate * f.Format.nBlockAlign;
    f.Format.cbSize = sizeof (WAVEFORMATEXTENSIBLE) - sizeof (WAVEFORMATEX);
    f.Samples.wValidBitsPerSample = 32;
    f.dwChannelMask = mask != 0 ? mask : (channels == 1 ? SPEAKER_FRONT_CENTER : channels == 2 ? (SPEAKER_FRONT_LEFT | SPEAKER_FRONT_RIGHT) : 0);
    f.SubFormat = KSDATAFORMAT_SUBTYPE_IEEE_FLOAT;
    return f;
}
juce::String hr (HRESULT h) { return "0x" + juce::String::toHexString ((int) h).paddedLeft ('0', 8); }

// ---- process loopback's activation (completes on a worker thread; the caller waits)
class ActivateHandler : public IActivateAudioInterfaceCompletionHandler, public IAgileObject
{
public:
    ActivateHandler() { done = CreateEventW (nullptr, TRUE, FALSE, nullptr); }
    virtual ~ActivateHandler() { CloseHandle (done); }
    ULONG STDMETHODCALLTYPE AddRef() override { return (ULONG) ++refs; }
    ULONG STDMETHODCALLTYPE Release() override { const long r = --refs; if (r == 0) delete this; return (ULONG) r; }
    HRESULT STDMETHODCALLTYPE QueryInterface (REFIID iid, void** out) override
    {
        if (iid == __uuidof (IUnknown) || iid == __uuidof (IActivateAudioInterfaceCompletionHandler)) *out = static_cast<IActivateAudioInterfaceCompletionHandler*> (this);
        else if (iid == __uuidof (IAgileObject)) *out = static_cast<IAgileObject*> (this);
        else { *out = nullptr; return E_NOINTERFACE; }
        AddRef(); return S_OK;
    }
    HRESULT STDMETHODCALLTYPE ActivateCompleted (IActivateAudioInterfaceAsyncOperation* op) override
    {
        IUnknown* unk = nullptr; HRESULT res = E_FAIL;
        if (SUCCEEDED (op->GetActivateResult (&res, &unk)) && SUCCEEDED (res) && unk != nullptr) unk->QueryInterface (__uuidof (IAudioClient), (void**) &client);
        result = res;
        if (unk != nullptr) unk->Release();
        SetEvent (done);
        return S_OK;
    }
    HANDLE done; IAudioClient* client = nullptr; HRESULT result = E_PENDING;
private:
    std::atomic<long> refs { 1 };
};

/** an IAudioClient on a process tree's sound (include) or everything but it (exclude). Null and why, if it can't */
Com<IAudioClient> processLoopbackClient (DWORD pid, bool include, juce::String& why)
{
    Com<IAudioClient> c;
    // (activated from a thread of its own, in the multithreaded apartment)
    std::thread t ([&]
    {
        CoInitializeEx (nullptr, COINIT_MULTITHREADED);
        AUDIOCLIENT_ACTIVATION_PARAMS ap {};
        ap.ActivationType = AUDIOCLIENT_ACTIVATION_TYPE_PROCESS_LOOPBACK;
        ap.ProcessLoopbackParams.TargetProcessId = pid;
        ap.ProcessLoopbackParams.ProcessLoopbackMode = include ? PROCESS_LOOPBACK_MODE_INCLUDE_TARGET_PROCESS_TREE : PROCESS_LOOPBACK_MODE_EXCLUDE_TARGET_PROCESS_TREE;
        PROPVARIANT pv; PropVariantInit (&pv);
        pv.vt = VT_BLOB; pv.blob.cbSize = sizeof (ap); pv.blob.pBlobData = (BYTE*) &ap;
        auto* h = new ActivateHandler();
        IActivateAudioInterfaceAsyncOperation* op = nullptr;
        const HRESULT e = ActivateAudioInterfaceAsync (VIRTUAL_AUDIO_DEVICE_PROCESS_LOOPBACK, __uuidof (IAudioClient), &pv, h, &op);
        if (FAILED (e)) why = "process loopback isn't there (windows 10 2004 or later is needed): " + hr (e);
        else if (WaitForSingleObject (h->done, 5000) != WAIT_OBJECT_0) why = "process loopback didn't answer";
        else if (h->client == nullptr) why = "process loopback refused: " + hr (h->result);
        else { c.p = h->client; h->client = nullptr; }
        if (op != nullptr) op->Release();
        if (h->client != nullptr) h->client->Release();
        h->Release();
        CoUninitialize();
    });
    t.join();
    return c;
}

// ---- device changes
class DeviceWatcher : public IMMNotificationClient
{
public:
    std::function<void()> changed;
    ULONG STDMETHODCALLTYPE AddRef() override { return (ULONG) ++refs; }
    ULONG STDMETHODCALLTYPE Release() override { const long r = --refs; if (r == 0) delete this; return (ULONG) r; }
    HRESULT STDMETHODCALLTYPE QueryInterface (REFIID iid, void** out) override
    {
        if (iid == __uuidof (IUnknown) || iid == __uuidof (IMMNotificationClient)) { *out = static_cast<IMMNotificationClient*> (this); AddRef(); return S_OK; }
        *out = nullptr; return E_NOINTERFACE;
    }
    HRESULT STDMETHODCALLTYPE OnDeviceStateChanged (LPCWSTR, DWORD) override { post(); return S_OK; }
    HRESULT STDMETHODCALLTYPE OnDeviceAdded (LPCWSTR) override { post(); return S_OK; }
    HRESULT STDMETHODCALLTYPE OnDeviceRemoved (LPCWSTR) override { post(); return S_OK; }
    HRESULT STDMETHODCALLTYPE OnDefaultDeviceChanged (EDataFlow, ERole, LPCWSTR) override { post(); return S_OK; }
    HRESULT STDMETHODCALLTYPE OnPropertyValueChanged (LPCWSTR, const PROPERTYKEY) override { return S_OK; }
    std::shared_ptr<std::atomic<bool>> alive = std::make_shared<std::atomic<bool>> (true);
private:
    void post()
    {
        if (pending.exchange (true)) return;
        juce::MessageManager::callAsync ([this, a = alive] { if (! a->load()) return; pending = false; if (changed) changed(); });
    }
    std::atomic<long> refs { 1 }; std::atomic<bool> pending { false };
};

/** the trees of processes a tap captures: the matching processes whose parent doesn't also match (pids) */
std::vector<DWORD> processRoots (const TapSpec& s)
{
    const DWORD me = GetCurrentProcessId();
    auto snap = win::processSnapshot();
    std::map<DWORD, DWORD> parent; std::set<DWORD> match;
    for (auto& p : snap)
    {
        parent[p.pid] = p.parent;
        if (p.pid == me || p.pid == 0) continue;
        bool take = std::find (s.pids.begin(), s.pids.end(), (pid_t) p.pid) != s.pids.end();
        const auto id = win::appIdFor (p.exeName);
        for (auto& b : s.bundleIds) take = take || b.equalsIgnoreCase (id);
        if (take) match.insert (p.pid);
    }
    std::vector<DWORD> roots;
    for (auto pid : match)
    {
        bool covered = false; DWORD q = pid;
        for (int depth = 0; depth < 64 && ! covered; ++depth)
        {
            auto it = parent.find (q); if (it == parent.end() || it->second == 0 || it->second == q) break;
            q = it->second; covered = match.count (q) > 0;
        }
        if (! covered) roots.push_back (pid);
    }
    return roots;
}
} // namespace

// =====================================================================================================================
struct CoreAudioHost::Impl : private juce::Timer
{
    explicit Impl (CoreAudioHost& o) : owner (o)
    {
        watcher = new DeviceWatcher();
        watcher->changed = [this] { if (owner.onDevicesChanged) owner.onDevicesChanged(); };
        if (auto e = enumerator()) { e->RegisterEndpointNotificationCallback (watcher); watchedBy = std::move (e); }
        startTimer (500);
    }
    ~Impl() override
    {
        stopTimer();
        stopEngine (false);
        watcher->alive->store (false);
        if (watchedBy) watchedBy->UnregisterEndpointNotificationCallback (watcher);
        watcher->Release();
    }
    CoreAudioHost& owner;
    Com<IMMDeviceEnumerator> watchedBy; DeviceWatcher* watcher = nullptr;
    IOConfig cfg; IOLayout layout;
    AudioCallback* callback = nullptr;
    bool isRunning = false;
    std::atomic<float> loadValue { 0 }; std::atomic<int> overloadCount { 0 };
    std::atomic<bool> invalidated { false }; juce::String invalidReason, notice;
    juce::String processSignature; int ticks = 0;
    std::vector<std::vector<DWORD>> tapRoots;   // per tap: the trees it captures now

    // ---- one WASAPI stream
    struct Stream
    {
        enum class Kind { Render, Capture, Loopback } kind = Kind::Render;
        Com<IAudioClient> client; Com<IAudioRenderClient> render; Com<IAudioCaptureClient> capture;
        HANDLE event = nullptr; UINT32 bufferFrames = 0; int channels = 2, period = 480;
        bool pcm16 = false;                  // (a loopback that only took 16 bit)
        DriftFifo fifo;                      // capture: the stream pushes, the engine pulls; render (not the clock): the other way
        int part = -1, tap = -1;             // which layout part / tap it belongs to
        std::thread thread;
        std::vector<float> scratch;
        ~Stream() { if (event != nullptr) CloseHandle (event); }
    };
    std::vector<std::unique_ptr<Stream>> streams;
    Stream* clock = nullptr;                 // the render stream the engine runs on (null: a timer)
    std::thread timerThread;
    std::atomic<bool> runFlag { false };
    // the engine's flat buffers
    int capacity = 4096;
    std::vector<float> inStore, outStore, tmp;
    std::vector<float*> inPtrs, outPtrs; std::vector<const float*> inConst;

    // ---- threads
    static void mmcss() { DWORD task = 0; AvSetMmThreadCharacteristicsW (L"Pro Audio", &task); }
    void fail (HRESULT h, const char* what)
    {
        if (h == AUDCLNT_E_DEVICE_INVALIDATED || h == AUDCLNT_E_SERVICE_NOT_RUNNING || FAILED (h))
            if (! invalidated.exchange (true)) invalidReason = juce::String (what) + " stopped (" + hr (h) + ")";
    }

    void captureLoop (Stream& s)
    {
        CoInitializeEx (nullptr, COINIT_MULTITHREADED); mmcss();
        while (runFlag.load())
        {
            if (WaitForSingleObject (s.event, 200) != WAIT_OBJECT_0) continue;
            UINT32 packet = 0;
            for (HRESULT h = s.capture->GetNextPacketSize (&packet); runFlag.load(); h = s.capture->GetNextPacketSize (&packet))
            {
                if (FAILED (h)) { fail (h, "a capture"); break; }
                if (packet == 0) break;
                BYTE* data = nullptr; UINT32 frames = 0; DWORD flags = 0;
                h = s.capture->GetBuffer (&data, &frames, &flags, nullptr, nullptr);
                if (FAILED (h)) { fail (h, "a capture"); break; }
                const bool silent = (flags & AUDCLNT_BUFFERFLAGS_SILENT) != 0 || data == nullptr;
                if (s.pcm16 && ! silent)
                {
                    s.scratch.resize ((size_t) frames * (size_t) s.channels);
                    const auto* x = reinterpret_cast<const int16_t*> (data);
                    for (size_t i = 0; i < s.scratch.size(); ++i) s.scratch[i] = x[i] / 32768.0f;
                    s.fifo.pushInterleaved (s.scratch.data(), s.channels, (int) frames);
                }
                else s.fifo.pushInterleaved (silent ? nullptr : reinterpret_cast<const float*> (data), s.channels, (int) frames);
                s.capture->ReleaseBuffer (frames);
            }
        }
        CoUninitialize();
    }

    void renderLoop (Stream& s)
    {
        CoInitializeEx (nullptr, COINIT_MULTITHREADED); mmcss();
        std::vector<float> planar;
        while (runFlag.load())
        {
            if (WaitForSingleObject (s.event, 200) != WAIT_OBJECT_0) continue;
            UINT32 pad = 0;
            HRESULT h = s.client->GetCurrentPadding (&pad);
            if (FAILED (h)) { fail (h, "an output"); continue; }
            const UINT32 avail = s.bufferFrames - pad;
            if (avail == 0) continue;
            BYTE* data = nullptr;
            h = s.render->GetBuffer (avail, &data);
            if (FAILED (h)) { fail (h, "an output"); continue; }
            auto* out = reinterpret_cast<float*> (data);
            if (&s == clock) engineCycle (out, (int) avail, s.channels);
            else
            {
                planar.resize ((size_t) avail * (size_t) s.channels);
                std::vector<float*> ptrs; for (int c = 0; c < s.channels; ++c) ptrs.push_back (planar.data() + (size_t) c * avail);
                s.fifo.pull (ptrs.data(), s.channels, (int) avail);
                for (UINT32 i = 0; i < avail; ++i) for (int c = 0; c < s.channels; ++c) out[(size_t) i * (size_t) s.channels + (size_t) c] = ptrs[(size_t) c][i];
            }
            s.render->ReleaseBuffer (avail, 0);
        }
        CoUninitialize();
    }

    /** no outputs: the engine runs on a timer at the period's pace */
    void timerLoop()
    {
        CoInitializeEx (nullptr, COINIT_MULTITHREADED); mmcss();
        timeBeginPeriod (1);
        const int period = std::max (64, layout.bufferSize);
        const double sr = layout.sampleRate;
        const auto start = std::chrono::steady_clock::now();
        long long done = 0;
        while (runFlag.load())
        {
            const double t = std::chrono::duration<double> (std::chrono::steady_clock::now() - start).count();
            const long long due = (long long) (t * sr);
            if (due - done >= period) { engineCycle (nullptr, period, 0); done += period; if (due - done > 8 * period) done = due; }
            else Sleep (1);
        }
        timeEndPeriod (1);
        CoUninitialize();
    }

    /** one period of the engine: the inputs from their fifos, the callback, the clock device's channels into its buffer
        (interleaved, clockChannels of them), the other outputs into their fifos */
    void engineCycle (float* clockOut, int frames, int clockChannels)
    {
        const auto t0 = std::chrono::steady_clock::now();
        const int totalIn = layout.totalIn, totalOut = layout.totalOut;
        for (int done = 0; done < frames;)
        {
            const int n = std::min (capacity, frames - done);
            for (int c = 0; c < totalIn; ++c) std::memset (inPtrs[(size_t) c], 0, sizeof (float) * (size_t) n);
            for (int c = 0; c < totalOut; ++c) std::memset (outPtrs[(size_t) c], 0, sizeof (float) * (size_t) n);
            // inputs: taps (each the sum of its streams, folded to mono if asked), input devices
            for (auto& sp : streams)
            {
                auto& s = *sp;
                if (s.kind == Stream::Kind::Render || s.part < 0) continue;
                const auto& part = layout.inputs[(size_t) s.part];
                if (s.kind == Stream::Kind::Loopback)
                {
                    float* t[2] = { tmp.data(), tmp.data() + capacity };
                    if (! s.fifo.pull (t, 2, n)) continue;
                    if (part.numChannels == 1) { auto* d = inPtrs[(size_t) part.firstChannel]; for (int i = 0; i < n; ++i) d[i] += 0.5f * (t[0][i] + t[1][i]); }
                    else for (int c = 0; c < 2 && c < part.numChannels; ++c) { auto* d = inPtrs[(size_t) (part.firstChannel + c)]; for (int i = 0; i < n; ++i) d[i] += t[c][i]; }
                }
                else s.fifo.pull (inPtrs.data() + part.firstChannel, part.numChannels, n);
            }
            if (callback != nullptr) callback->process (inConst.data(), totalIn, outPtrs.data(), totalOut, n);
            // outputs
            for (auto& sp : streams)
            {
                auto& s = *sp;
                if (s.kind != Stream::Kind::Render || s.part < 0) continue;
                const auto& part = layout.outputs[(size_t) s.part];
                if (&s == clock)
                {
                    for (int c = 0; c < clockChannels; ++c)
                    {
                        const float* src = c < part.numChannels ? outPtrs[(size_t) (part.firstChannel + c)] : nullptr;
                        for (int i = 0; i < n; ++i) clockOut[(size_t) (done + i) * (size_t) clockChannels + (size_t) c] = src != nullptr ? src[i] : 0.0f;
                    }
                }
                else s.fifo.push (outPtrs.data() + part.firstChannel, part.numChannels, n);
            }
            done += n;
        }
        const double used = std::chrono::duration<double> (std::chrono::steady_clock::now() - t0).count();
        const float l = (float) (used / ((double) frames / layout.sampleRate));
        const float old = loadValue.load (std::memory_order_relaxed);
        loadValue.store (l > old ? l : old + 0.05f * (l - old), std::memory_order_relaxed);
        if (l > 1.0f) overloadCount.fetch_add (1, std::memory_order_relaxed);
    }

    // ---- the message thread: a device gone, an app's process trees changed, processes playing or not
    void timerCallback() override
    {
        if (isRunning && invalidated.load())
        {
            const auto why = invalidReason;
            stopEngine (true);
            if (owner.onStoppedUnexpectedly) owner.onStoppedUnexpectedly (why);
            return;
        }
        if (++ticks % 4 != 0) return;   // (every two seconds)
        if (isRunning)
        {
            // a captured app started a new process tree (or one ended): capture again
            bool changed = false;
            for (size_t t = 0; t < cfg.taps.size() && t < tapRoots.size(); ++t)
                if (cfg.taps[t].kind == TapSpec::Kind::Processes) { auto r = processRoots (cfg.taps[t]); std::sort (r.begin(), r.end()); if (r != tapRoots[t]) changed = true; }
            if (changed)
            {
                auto c = cfg; auto* cb = callback;
                stopEngine (false);
                juce::String err;
                if (! startEngine (c, cb, err)) { if (cb) cb->stopped(); if (owner.onStoppedUnexpectedly) owner.onStoppedUnexpectedly ("capturing again failed: " + err); }
            }
        }
        juce::String sig;
        for (auto& p : CoreAudioHost::audioProcesses()) sig << (int) p.pid << (p.playing ? "p" : "") << (p.recording ? "r" : "") << ";";
        if (sig != processSignature) { processSignature = sig; if (owner.onProcessesChanged) owner.onProcessesChanged(); }
    }

    bool openEndpoint (Stream& s, const juce::String& uid, bool render, int rate, juce::String& error)
    {
        auto dev = deviceFor (uid);
        if (! dev) { error = "device not found: " + uid; return false; }
        HRESULT h = dev->Activate (__uuidof (IAudioClient), CLSCTX_ALL, nullptr, (void**) s.client.put());
        if (FAILED (h)) { error = "could not open " + uid + " (" + hr (h) + ")"; return false; }
        WAVEFORMATEX* mix = nullptr;
        if (FAILED (s.client->GetMixFormat (&mix)) || mix == nullptr) { error = "no format for " + uid; return false; }
        s.channels = mix->nChannels;
        DWORD mask = mix->wFormatTag == WAVE_FORMAT_EXTENSIBLE ? reinterpret_cast<WAVEFORMATEXTENSIBLE*> (mix)->dwChannelMask : 0;
        CoTaskMemFree (mix);
        REFERENCE_TIME def = 0, minimum = 0; s.client->GetDevicePeriod (&def, &minimum);
        auto fmt = floatFormat (rate, s.channels, mask);
        h = s.client->Initialize (AUDCLNT_SHAREMODE_SHARED, AUDCLNT_STREAMFLAGS_EVENTCALLBACK | AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM | AUDCLNT_STREAMFLAGS_SRC_DEFAULT_QUALITY,
                                  std::max<REFERENCE_TIME> (def, (REFERENCE_TIME) (10000000.0 * cfg.bufferSize / rate)), 0, &fmt.Format, nullptr);
        if (FAILED (h)) { error = "could not start " + uid + " (" + hr (h) + ")"; return false; }
        s.event = CreateEventW (nullptr, FALSE, FALSE, nullptr);
        s.client->SetEventHandle (s.event);
        s.client->GetBufferSize (&s.bufferFrames);
        s.period = std::max (32, (int) (def * rate / 10000000));
        if (render) { s.kind = Stream::Kind::Render; h = s.client->GetService (__uuidof (IAudioRenderClient), (void**) s.render.put()); }
        else { s.kind = Stream::Kind::Capture; h = s.client->GetService (__uuidof (IAudioCaptureClient), (void**) s.capture.put()); }
        if (FAILED (h)) { error = "could not use " + uid + " (" + hr (h) + ")"; return false; }
        return true;
    }

    bool openLoopback (Stream& s, DWORD pid, bool include, int rate, juce::String& error)
    {
        s.kind = Stream::Kind::Loopback; s.channels = 2;
        juce::String why;
        s.client = processLoopbackClient (pid, include, why);
        const DWORD flags = AUDCLNT_STREAMFLAGS_LOOPBACK | AUDCLNT_STREAMFLAGS_EVENTCALLBACK | AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM;
        HRESULT h = E_FAIL;
        if (s.client)
        {
            auto fmt = floatFormat (rate, 2);
            h = s.client->Initialize (AUDCLNT_SHAREMODE_SHARED, flags, 2000000, 0, &fmt.Format, nullptr);
            if (FAILED (h))
            {
                // (some builds only take 16 bit pcm here)
                s.client = processLoopbackClient (pid, include, why);
                WAVEFORMATEX f {}; f.wFormatTag = WAVE_FORMAT_PCM; f.nChannels = 2; f.nSamplesPerSec = (DWORD) rate; f.wBitsPerSample = 16;
                f.nBlockAlign = 4; f.nAvgBytesPerSec = (DWORD) rate * 4;
                if (s.client) { h = s.client->Initialize (AUDCLNT_SHAREMODE_SHARED, flags, 2000000, 0, &f, nullptr); s.pcm16 = SUCCEEDED (h); }
            }
        }
        if (! s.client || FAILED (h))
        {
            if (include) { error = "could not capture the app (" + (why.isNotEmpty() ? why : hr (h)) + ")"; return false; }
            // the whole system without process loopback (before Windows 10 2004): the default output's loopback
            s.client.reset(); s.pcm16 = false;
            auto dev = deviceFor (defaultId (eRender, eConsole));
            if (! dev || FAILED (dev->Activate (__uuidof (IAudioClient), CLSCTX_ALL, nullptr, (void**) s.client.put()))) { error = "could not capture the system's sound (" + why + ")"; return false; }
            WAVEFORMATEX* mix = nullptr; s.client->GetMixFormat (&mix);
            DWORD mask = mix != nullptr && mix->wFormatTag == WAVE_FORMAT_EXTENSIBLE ? reinterpret_cast<WAVEFORMATEXTENSIBLE*> (mix)->dwChannelMask : 0;
            s.channels = mix != nullptr ? mix->nChannels : 2; if (mix) CoTaskMemFree (mix);
            auto fmt = floatFormat (rate, s.channels, mask);
            h = s.client->Initialize (AUDCLNT_SHAREMODE_SHARED, flags | AUDCLNT_STREAMFLAGS_SRC_DEFAULT_QUALITY, 2000000, 0, &fmt.Format, nullptr);
            if (FAILED (h)) { error = "could not capture the system's sound (" + hr (h) + ")"; return false; }
        }
        s.event = CreateEventW (nullptr, FALSE, FALSE, nullptr);
        s.client->SetEventHandle (s.event);
        s.client->GetBufferSize (&s.bufferFrames);
        s.period = rate / 100;
        h = s.client->GetService (__uuidof (IAudioCaptureClient), (void**) s.capture.put());
        if (FAILED (h)) { error = "could not capture (" + hr (h) + ")"; return false; }
        return true;
    }

    bool startEngine (const IOConfig& c, AudioCallback* cb, juce::String& error);
    void stopEngine (bool notify);
};

bool CoreAudioHost::Impl::startEngine (const IOConfig& c, AudioCallback* cb, juce::String& error)
{
    win::ensureCom();
    cfg = c; layout = {}; loadValue = 0; invalidated = false; invalidReason.clear(); notice.clear(); tapRoots.clear();
    auto failWith = [&] (const juce::String& e) { error = e; streams.clear(); clock = nullptr; return false; };
    if (c.inputDevices.empty() && c.outputDevices.empty() && c.taps.empty()) return failWith ("nothing to run");

    // ---- the clock and the rate
    juce::String clockUid = c.clockDevice;
    if (clockUid.isNotEmpty() && std::find (c.outputDevices.begin(), c.outputDevices.end(), clockUid) == c.outputDevices.end()) clockUid.clear();   // (only an output can be the clock)
    if (clockUid.isEmpty() && ! c.outputDevices.empty()) clockUid = c.outputDevices.front();
    int rate = (int) c.sampleRate;
    if (rate <= 0)
    {
        const auto probe = clockUid.isNotEmpty() ? clockUid : (! c.inputDevices.empty() ? c.inputDevices.front() : defaultId (eRender, eConsole));
        rate = 48000;
        if (auto d = deviceFor (probe))
        {
            Com<IAudioClient> ac;
            if (SUCCEEDED (d->Activate (__uuidof (IAudioClient), CLSCTX_ALL, nullptr, (void**) ac.put())))
            { WAVEFORMATEX* mix = nullptr; if (SUCCEEDED (ac->GetMixFormat (&mix)) && mix) { rate = (int) mix->nSamplesPerSec; CoTaskMemFree (mix); } }
        }
    }
    layout.sampleRate = rate;

    // ---- the streams, and the layout (taps first, then input devices; output devices)
    int flat = 0;
    for (size_t t = 0; t < c.taps.size(); ++t)
    {
        const auto& spec = c.taps[t];
        IOLayout::Part p; p.kind = IOLayout::Part::Kind::Tap; p.index = (int) t;
        p.uid = "tap" + juce::String ((int) t); p.name = spec.name.isNotEmpty() ? spec.name : "tap " + juce::String ((int) t + 1);
        p.firstChannel = flat; p.numChannels = spec.mono ? 1 : 2; flat += p.numChannels;
        const int partIndex = (int) layout.inputs.size();
        layout.inputs.push_back (p);
        std::vector<DWORD> roots;
        if (spec.kind == TapSpec::Kind::Processes) { roots = processRoots (spec); std::sort (roots.begin(), roots.end()); }
        tapRoots.push_back (roots);
        if (spec.kind != TapSpec::Kind::Processes)
        {
            auto s = std::make_unique<Stream>(); s->part = partIndex; s->tap = (int) t;
            if (! openLoopback (*s, GetCurrentProcessId(), false, rate, error)) return failWith (error);
            streams.push_back (std::move (s));
        }
        else
            for (auto pid : roots)
            {
                auto s = std::make_unique<Stream>(); s->part = partIndex; s->tap = (int) t;
                juce::String e;
                if (! openLoopback (*s, pid, true, rate, e)) { if (roots.size() == 1) return failWith (e); continue; }   // (one tree of several may have ended)
                streams.push_back (std::move (s));
            }
    }
    std::map<juce::String, int> inAt, outAt;
    for (size_t i = 0; i < c.inputDevices.size(); ++i)
    {
        IOLayout::Part p; p.kind = IOLayout::Part::Kind::InputDevice; p.index = (int) i; p.uid = c.inputDevices[i];
        if (auto it = inAt.find (p.uid); it != inAt.end())
        {
            const auto& first = layout.inputs[(size_t) it->second];
            p.firstChannel = first.firstChannel; p.numChannels = first.numChannels; p.name = first.name;
            layout.inputs.push_back (p); continue;
        }
        auto s = std::make_unique<Stream>();
        if (auto d = deviceFor (p.uid)) { Com<IPropertyStore> ps; if (SUCCEEDED (d->OpenPropertyStore (STGM_READ, ps.put()))) p.name = stringProp (ps.p, PKEY_Device_FriendlyName); }
        juce::String why;
        if (! openEndpoint (*s, p.uid, false, rate, why))
        {
            // an input that can't open (refused by the microphone privacy setting, in use exclusively ...) doesn't stop the
            // rest: its blocks say the device is not there
            notice = why + (why.contains ("0x80070005") ? " (windows settings > privacy & security > microphone: let desktop apps use it)" : juce::String());
            p.firstChannel = flat; p.numChannels = 0; inAt[p.uid] = (int) layout.inputs.size();
            layout.inputs.push_back (p);
            continue;
        }
        p.firstChannel = flat; p.numChannels = s->channels; flat += p.numChannels;
        s->part = (int) layout.inputs.size(); inAt[p.uid] = s->part;
        layout.inputs.push_back (p);
        streams.push_back (std::move (s));
    }
    layout.totalIn = flat; flat = 0;
    for (size_t i = 0; i < c.outputDevices.size(); ++i)
    {
        IOLayout::Part p; p.kind = IOLayout::Part::Kind::OutputDevice; p.index = (int) i; p.uid = c.outputDevices[i];
        if (auto it = outAt.find (p.uid); it != outAt.end())
        {
            const auto& first = layout.outputs[(size_t) it->second];
            p.firstChannel = first.firstChannel; p.numChannels = first.numChannels; p.name = first.name;
            layout.outputs.push_back (p); continue;
        }
        auto s = std::make_unique<Stream>();
        if (auto d = deviceFor (p.uid)) { Com<IPropertyStore> ps; if (SUCCEEDED (d->OpenPropertyStore (STGM_READ, ps.put()))) p.name = stringProp (ps.p, PKEY_Device_FriendlyName); }
        juce::String why;
        if (! openEndpoint (*s, p.uid, true, rate, why))
        {
            // an output that can't open (in use exclusively by another app ...) doesn't stop the rest either
            notice = why + (why.contains ("0x8889000a") ? " (another app uses it exclusively)" : juce::String());
            p.firstChannel = flat; p.numChannels = 0; outAt[p.uid] = (int) layout.outputs.size();
            layout.outputs.push_back (p);
            continue;
        }
        p.firstChannel = flat; p.numChannels = s->channels; flat += p.numChannels;
        s->part = (int) layout.outputs.size(); outAt[p.uid] = s->part;
        if (p.uid == clockUid) clock = s.get();
        layout.outputs.push_back (p);
        streams.push_back (std::move (s));
    }
    layout.totalOut = flat;
    if (clock == nullptr) for (auto& s : streams) if (s->kind == Stream::Kind::Render) { clock = s.get(); break; }   // (the clock device didn't open: the next output)
    if (streams.empty()) return failWith (notice.isNotEmpty() ? notice : juce::String ("nothing could start"));
    layout.bufferSize = clock != nullptr ? std::max (32, clock->period) : std::max (64, c.bufferSize);

    // ---- fifos: each about two of the larger period deep
    const int enginePeriod = layout.bufferSize;
    for (auto& s : streams)
    {
        if (s.get() == clock) continue;
        const int target = 2 * std::max (enginePeriod, s->period) + 64;
        s->fifo.prepare (s->kind == Stream::Kind::Loopback ? 2 : s->channels, 16 * target, target, rate);
    }
    capacity = 4096;
    inStore.assign ((size_t) std::max (1, layout.totalIn) * (size_t) capacity, 0.0f);
    outStore.assign ((size_t) std::max (1, layout.totalOut) * (size_t) capacity, 0.0f);
    tmp.assign ((size_t) capacity * 2, 0.0f);
    inPtrs.clear(); outPtrs.clear(); inConst.clear();
    for (int ch = 0; ch < layout.totalIn; ++ch) { inPtrs.push_back (inStore.data() + (size_t) ch * (size_t) capacity); inConst.push_back (inPtrs.back()); }
    for (int ch = 0; ch < layout.totalOut; ++ch) outPtrs.push_back (outStore.data() + (size_t) ch * (size_t) capacity);
    if (inConst.empty()) { inConst.push_back (nullptr); inPtrs.push_back (nullptr); }
    if (outPtrs.empty()) outPtrs.push_back (nullptr);

    // ---- run
    callback = cb;
    if (callback != nullptr) callback->prepare (layout);
    for (auto& s : streams)
        if (s->kind == Stream::Kind::Render)
        {
            // (a buffer of silence first, so the device doesn't start dry)
            BYTE* data = nullptr;
            if (SUCCEEDED (s->render->GetBuffer (s->bufferFrames, &data))) s->render->ReleaseBuffer (s->bufferFrames, AUDCLNT_BUFFERFLAGS_SILENT);
        }
    runFlag = true;
    for (auto& s : streams)
    {
        const HRESULT h = s->client->Start();
        if (FAILED (h)) { runFlag = false; for (auto& x : streams) if (x->thread.joinable()) x->thread.join(); callback = nullptr; return failWith ("could not start a stream (" + hr (h) + ")"); }
        auto* sp = s.get();
        s->thread = std::thread ([this, sp] { if (sp->kind == Stream::Kind::Render) renderLoop (*sp); else captureLoop (*sp); });
    }
    if (clock == nullptr) timerThread = std::thread ([this] { timerLoop(); });
    isRunning = true;
    return true;
}

void CoreAudioHost::Impl::stopEngine (bool notify)
{
    const bool was = isRunning;
    isRunning = false;
    runFlag = false;
    for (auto& s : streams) { if (s->event != nullptr) SetEvent (s->event); if (s->thread.joinable()) s->thread.join(); if (s->client) s->client->Stop(); }
    if (timerThread.joinable()) timerThread.join();
    streams.clear(); clock = nullptr;
    auto* cb = callback; callback = nullptr;
    if (was && notify && cb != nullptr) cb->stopped();
}

// =====================================================================================================================
CoreAudioHost::CoreAudioHost() : impl (std::make_unique<Impl> (*this)) {}
CoreAudioHost::~CoreAudioHost() = default;

std::vector<DeviceInfo> CoreAudioHost::devices()
{
    std::vector<DeviceInfo> v;
    auto e = enumerator();
    if (! e) return v;
    const auto defOut = defaultId (eRender, eConsole), defIn = defaultId (eCapture, eConsole), defSys = defaultId (eRender, eMultimedia);
    Com<IMMDeviceCollection> all;
    if (FAILED (e->EnumAudioEndpoints (eAll, DEVICE_STATE_ACTIVE, all.put()))) return v;
    UINT n = 0; all->GetCount (&n);
    for (UINT i = 0; i < n; ++i)
    {
        Com<IMMDevice> d; if (FAILED (all->Item (i, d.put()))) continue;
        Com<IMMEndpoint> ep; if (FAILED (d->QueryInterface (__uuidof (IMMEndpoint), (void**) ep.put()))) continue;
        EDataFlow flow = eRender; ep->GetDataFlow (&flow);
        Com<IPropertyStore> ps; d->OpenPropertyStore (STGM_READ, ps.put());
        DeviceInfo x;
        x.uid = idOf (d.p);
        x.name = stringProp (ps.p, PKEY_Device_FriendlyName);
        x.manufacturer = stringProp (ps.p, PKEY_DeviceInterface_FriendlyName);
        int channels = 2;
        PROPVARIANT fv; PropVariantInit (&fv);
        if (ps && SUCCEEDED (ps->GetValue (PKEY_AudioEngine_DeviceFormat, &fv)) && fv.vt == VT_BLOB && fv.blob.cbSize >= sizeof (WAVEFORMATEX))
        {
            auto* wf = reinterpret_cast<const WAVEFORMATEX*> (fv.blob.pBlobData);
            channels = wf->nChannels; x.sampleRate = wf->nSamplesPerSec;
        }
        PropVariantClear (&fv);
        x.sampleRates = { x.sampleRate };
        (flow == eRender ? x.outChannels : x.inChannels) = channels;
        const auto lower = (x.name + " " + x.manufacturer).toLowerCase();
        const int form = uintProp (ps.p, PKEY_AudioEndpoint_FormFactor, -1);
        if (lower.contains ("cable") || lower.contains ("vb-audio") || lower.contains ("voicemeeter") || lower.contains ("virtual")) x.transport = "virtual";
        else if (lower.contains ("bluetooth") || lower.contains ("hands-free")) x.transport = "bluetooth";
        else if (form == DigitalAudioDisplayDevice) x.transport = "hdmi";
        else if (lower.contains ("usb")) x.transport = "usb";
        else x.transport = "built-in";
        x.isDefaultOutput = flow == eRender && x.uid == defOut;
        x.isDefaultSystemOutput = flow == eRender && x.uid == defSys;
        x.isDefaultInput = flow == eCapture && x.uid == defIn;
        Com<IAudioEndpointVolume> vol;
        x.hasVolume = flow == eRender && SUCCEEDED (d->Activate (__uuidof (IAudioEndpointVolume), CLSCTX_ALL, nullptr, (void**) vol.put()));
        v.push_back (x);
    }
    std::sort (v.begin(), v.end(), [] (const DeviceInfo& a, const DeviceInfo& b) { return a.name.compareIgnoreCase (b.name) < 0; });
    return v;
}

std::vector<ProcessInfo> CoreAudioHost::audioProcesses()
{
    std::vector<ProcessInfo> v;
    auto e = enumerator();
    if (! e) return v;
    std::map<DWORD, size_t> at;
    const DWORD me = GetCurrentProcessId();
    Com<IMMDeviceCollection> all;
    if (FAILED (e->EnumAudioEndpoints (eAll, DEVICE_STATE_ACTIVE, all.put()))) return v;
    UINT n = 0; all->GetCount (&n);
    for (UINT i = 0; i < n; ++i)
    {
        Com<IMMDevice> d; if (FAILED (all->Item (i, d.put()))) continue;
        Com<IMMEndpoint> ep; EDataFlow flow = eRender;
        if (SUCCEEDED (d->QueryInterface (__uuidof (IMMEndpoint), (void**) ep.put()))) ep->GetDataFlow (&flow);
        Com<IAudioSessionManager2> mgr;
        if (FAILED (d->Activate (__uuidof (IAudioSessionManager2), CLSCTX_ALL, nullptr, (void**) mgr.put()))) continue;
        Com<IAudioSessionEnumerator> se; if (FAILED (mgr->GetSessionEnumerator (se.put()))) continue;
        int count = 0; se->GetCount (&count);
        for (int k = 0; k < count; ++k)
        {
            Com<IAudioSessionControl> ctl; if (FAILED (se->GetSession (k, ctl.put()))) continue;
            Com<IAudioSessionControl2> c2; if (FAILED (ctl->QueryInterface (__uuidof (IAudioSessionControl2), (void**) c2.put()))) continue;
            if (c2->IsSystemSoundsSession() == S_OK) continue;
            DWORD pid = 0; c2->GetProcessId (&pid);
            if (pid == 0 || pid == me) continue;
            AudioSessionState st = AudioSessionStateInactive; ctl->GetState (&st);
            const bool active = st == AudioSessionStateActive;
            if (auto it = at.find (pid); it != at.end())
            {
                auto& p = v[it->second];
                (flow == eRender ? p.playing : p.recording) = (flow == eRender ? p.playing : p.recording) || active;
                continue;
            }
            ProcessInfo p; p.pid = (pid_t) pid; p.objectId = pid;
            p.path = win::exePathOf (pid);
            p.bundleId = win::appIdFor (p.path);
            p.name = p.path.isNotEmpty() ? win::appNameFor (p.path) : juce::String ((int) pid);
            (flow == eRender ? p.playing : p.recording) = active;
            at[pid] = v.size(); v.push_back (p);
        }
    }
    return v;
}

juce::String CoreAudioHost::defaultOutputUid()       { return defaultId (eRender, eConsole); }
juce::String CoreAudioHost::defaultInputUid()        { return defaultId (eCapture, eConsole); }
juce::String CoreAudioHost::defaultSystemOutputUid() { return defaultId (eRender, eMultimedia); }
// (Windows has no public way to choose the default device: its sound settings do that)
bool CoreAudioHost::setDefaultOutput (const juce::String&)       { return false; }
bool CoreAudioHost::setDefaultInput (const juce::String&)        { return false; }
bool CoreAudioHost::setDefaultSystemOutput (const juce::String&) { return false; }

float CoreAudioHost::deviceVolume (const juce::String& uid)
{
    float v = 1.0f;
    if (auto d = deviceFor (uid)) { Com<IAudioEndpointVolume> vol; if (SUCCEEDED (d->Activate (__uuidof (IAudioEndpointVolume), CLSCTX_ALL, nullptr, (void**) vol.put()))) vol->GetMasterVolumeLevelScalar (&v); }
    return v;
}
bool CoreAudioHost::setDeviceVolume (const juce::String& uid, float v01)
{
    if (auto d = deviceFor (uid)) { Com<IAudioEndpointVolume> vol; if (SUCCEEDED (d->Activate (__uuidof (IAudioEndpointVolume), CLSCTX_ALL, nullptr, (void**) vol.put()))) return SUCCEEDED (vol->SetMasterVolumeLevelScalar (juce::jlimit (0.0f, 1.0f, v01), nullptr)); }
    return false;
}
bool CoreAudioHost::deviceMuted (const juce::String& uid)
{
    BOOL m = FALSE;
    if (auto d = deviceFor (uid)) { Com<IAudioEndpointVolume> vol; if (SUCCEEDED (d->Activate (__uuidof (IAudioEndpointVolume), CLSCTX_ALL, nullptr, (void**) vol.put()))) vol->GetMute (&m); }
    return m != FALSE;
}
bool CoreAudioHost::setDeviceMuted (const juce::String& uid, bool muted)
{
    if (auto d = deviceFor (uid)) { Com<IAudioEndpointVolume> vol; if (SUCCEEDED (d->Activate (__uuidof (IAudioEndpointVolume), CLSCTX_ALL, nullptr, (void**) vol.put()))) return SUCCEEDED (vol->SetMute (muted ? TRUE : FALSE, nullptr)); }
    return false;
}

bool CoreAudioHost::tapsSupported()
{
    // process loopback: Windows 10 2004 (build 19041) or later
    using RtlGetVersionFn = LONG (WINAPI*) (OSVERSIONINFOW*);
    static const bool ok = []
    {
        OSVERSIONINFOW vi {}; vi.dwOSVersionInfoSize = sizeof (vi);
        if (auto* fn = (RtlGetVersionFn) (void*) GetProcAddress (GetModuleHandleW (L"ntdll.dll"), "RtlGetVersion")) fn (&vi);
        return vi.dwMajorVersion > 10 || (vi.dwMajorVersion == 10 && vi.dwBuildNumber >= 19041);
    }();
    return ok;
}
CoreAudioHost::Permission CoreAudioHost::capturePermission() { return Permission::Granted; }

bool CoreAudioHost::start (const IOConfig& c, AudioCallback* cb, juce::String& error)
{
    impl->stopEngine (false);
    if (! impl->startEngine (c, cb, error)) { impl->callback = nullptr; return false; }
    return true;
}
void CoreAudioHost::stop()                       { impl->stopEngine (true); }
bool CoreAudioHost::running() const              { return impl->isRunning; }
const IOLayout& CoreAudioHost::layout() const    { return impl->layout; }
const IOConfig& CoreAudioHost::config() const    { return impl->cfg; }
float CoreAudioHost::load() const                { return impl->loadValue.load(); }
int CoreAudioHost::overloads() const             { return impl->overloadCount.load(); }
} // namespace um
