#pragma once
// umleitung --self-test [--require-audio]: the real app, headless, on this computer's real audio system (what CI runs
// on Windows and Linux). It starts a copy of itself that plays a tone (umleitung --self-test-tone <s>: an ordinary app
// to capture), then checks, with the engine's own meters:
//   - the devices, the apps, and the tone app seen playing
//   - app capture: the tone app's sound, captured by its process
//   - the whole system's sound (Linux; Windows leaves umleitung's own process tree out, and the tone is its child)
//   - a virtual device (where umleitung makes them: Linux): a test tone played into it comes out of it
//   - muting at the source (Linux): the tone app goes silent on its output while it is still captured
//   - the recorder: a wav file of the captured app
// Prints every check; the exit code is the number that failed. Without an audio device the audio checks are skipped
// (or fail, with --require-audio).
#include "ui/MainView.h"
#include "platform/Platform.h"
#include <iostream>
#if JUCE_WINDOWS
 #include <process.h>
#else
 #include <unistd.h>
#endif

namespace um
{
/** the tone app: a sine on the default output for a while, then it quits */
/** a line of the report: on stdout, and in the --log file (a Windows GUI app has no console to print to) */
inline juce::File& selfTestLog() { static juce::File f; return f; }
inline void say (const juce::String& line)
{
    std::cout << line << std::endl;
    if (selfTestLog() != juce::File()) selfTestLog().appendText (line + "\n", false, false, "\n");
}

class ToneChild : private juce::AudioIODeviceCallback
{
public:
    ToneChild (double seconds, const juce::File& pidFile) : secs (seconds)
    {
       #if JUCE_WINDOWS
        pidFile.replaceWithText (juce::String ((int) _getpid()));
       #else
        pidFile.replaceWithText (juce::String ((int) getpid()));
       #endif
        const auto err = dm.initialiseWithDefaultDevices (0, 2);
        if (err.isNotEmpty()) say ("tone: " + err);
        dm.addAudioCallback (this);
    }
    ~ToneChild() override { dm.removeAudioCallback (this); dm.closeAudioDevice(); }
    bool finished() const { return done.load(); }
private:
    void audioDeviceAboutToStart (juce::AudioIODevice* d) override { sr = d->getCurrentSampleRate(); }
    void audioDeviceStopped() override {}
    void audioDeviceIOCallbackWithContext (const float* const*, int, float* const* out, int numOut, int n, const juce::AudioIODeviceCallbackContext&) override
    {
        for (int i = 0; i < n; ++i)
        {
            const float v = 0.25f * (float) std::sin (phase); phase += 2.0 * juce::MathConstants<double>::pi * 440.0 / sr;
            for (int c = 0; c < numOut; ++c) if (out[c] != nullptr) out[c][i] = v;
        }
        played += n;
        if (played > (long long) (secs * sr)) done = true;
    }
    juce::AudioDeviceManager dm; double secs, sr = 48000, phase = 0; long long played = 0; std::atomic<bool> done { false };
};

class SelfTest : private juce::Timer
{
public:
    SelfTest (Model& m, Engine& e, bool requireAudio, std::function<void (int)> finish) : model (m), engine (e), require (requireAudio), onFinish (std::move (finish))
    {
        say ("umleitung " + juce::String (JUCE_APPLICATION_VERSION_STRING) + " self-test (" + juce::SystemStats::getOperatingSystemName() + ")");
        auto devs = CoreAudioHost::devices();
        for (auto& d : devs) say ("  device: " + d.name + "  [" + d.uid + "]  in " + juce::String (d.inChannels) + " out " + juce::String (d.outChannels) + "  " + d.transport
                                  + (d.isDefaultOutput ? "  (default output)" : "") + (d.isDefaultInput ? "  (default input)" : ""));
        say ("  apps running: " + juce::String ((int) runningApps().size()) + ", processes with audio: " + juce::String ((int) CoreAudioHost::audioProcesses().size()));
        check (true, "the audio system answers (" + juce::String ((int) devs.size()) + " devices)");
        check (CoreAudioHost::tapsSupported(), "capturing apps is possible here");
        for (auto& d : devs) if (d.outChannels > 0) haveOutput = true;
        if (! haveOutput)
        {
            check (! require, "an audio output to test with" + juce::String (require ? "" : " (none: audio checks skipped)"));
            stage = 99; startTimer (50); return;
        }
        // the tone app
        child = std::make_unique<juce::ChildProcess>();
        const auto exe = juce::File::getSpecialLocation (juce::File::currentExecutableFile).getFullPathName();
        pidFile = juce::File::createTempFile (".pid");
        check (child->start (juce::StringArray { exe, "--self-test-tone", "16", pidFile.getFullPathName() }, 0), "the tone app starts");
        // a virtual device (where umleitung makes them)
        if (os::kOwnVirtualDevices && ! os::kDriverNeedsInstall && DriverControl::installed())
        {
            before = DriverControl::devices();
            auto list = before; VirtualDevice v; v.name = "umleitung self-test"; v.channels = 2; list.push_back (v);
            juce::String err; check (DriverControl::setDevices (list, err), "a virtual device is made " + err);
        }
        startTimer (100);
    }
    ~SelfTest() override { stopTimer(); }

private:
    void check (bool ok, const juce::String& what) { say ((ok ? "  ok   " : "  FAIL ") + what); if (! ok) ++failures; }
    static float db (float x) { return 20.0f * std::log10 (std::max (1.0e-9f, x)); }
    float peakOf (int blockId) { if (auto* rt = engine.runtime (blockId)) return std::max (rt->levels.takePeak (0), rt->levels.takePeak (1)); return 0.0f; }
    void watch (std::initializer_list<int> ids) { for (int id : ids) peaks[id] = 0.0f; }
    void sample() { for (auto& [id, p] : peaks) p = std::max (p, peakOf (id)); }

    juce::ValueTree session (const juce::String& name) { auto s = model.addSession (name); return s; }
    juce::ValueTree block (juce::ValueTree s, BlockType t) { return model.addBlock (s, t, 40.0f + 200.0f * (float) s.getNumChildren(), 60.0f); }

    void timerCallback() override
    {
        ++ticks;
        sample();
        switch (stage)
        {
            case 0:
            {
                // wait for the tone app to play (and the virtual device to appear)
                juce::String vd; for (auto& d : CoreAudioHost::devices()) if (d.isOurs && d.name == "umleitung self-test") vd = d.uid;
                if (tonePid == 0) tonePid = pidFile.loadFileAsString().trim().getIntValue();
                bool playing = false;
                for (auto& p : CoreAudioHost::audioProcesses()) if (tonePid != 0 && (int) p.pid == tonePid && p.playing) playing = true;
                const bool vdReady = ! (os::kOwnVirtualDevices && ! os::kDriverNeedsInstall && DriverControl::installed()) || vd.isNotEmpty();
                if ((playing && vdReady) || ticks > 80)
                {
                    check (playing, "the tone app is seen playing (pid " + juce::String (tonePid) + ")");
                    if (os::kOwnVirtualDevices && ! os::kDriverNeedsInstall && DriverControl::installed()) check (vd.isNotEmpty(), "the virtual device is there");
                    vdUid = vd; vdInUid = vd;
                    if (os::kWindows)
                    {
                        // a virtual cable (VB-CABLE: its inputs are outputs, "CABLE Output" the input they all feed)
                        // (the default output, when it is the cable: the tone app plays there too)
                        for (auto& d : CoreAudioHost::devices())
                        {
                            if (d.transport != "virtual") continue;
                            if (d.outChannels > 0 && (vdUid.isEmpty() || d.isDefaultOutput)) vdUid = d.uid;
                            if (d.inChannels > 0 && (vdInUid.isEmpty() || d.name.startsWithIgnoreCase ("CABLE Output"))) vdInUid = d.uid;
                        }
                        if (vdUid.isEmpty() || vdInUid.isEmpty()) vdUid = vdInUid = {};
                    }
                    build(); next();
                }
                break;
            }
            case 1:
                if (ticks < 30) break;   // (3 s of sound)
                report();
                // mute the tone app at its source while it is captured
                if (os::kCanMuteSources && os::kLinux) { app.setProperty (ids::dry, "mute", nullptr); watch ({ (int) appMeter[ids::id], (int) monMeter[ids::id] }); }
                next();
                break;
            case 2:
                if (ticks == 10) watch ({ (int) appMeter[ids::id], (int) monMeter[ids::id] });   // (after the move)
                if (ticks < 30) break;
                if (os::kCanMuteSources && os::kLinux)
                {
                    check (peaks[(int) appMeter[ids::id]] > 0.1f, "muted at its source, the app is still captured (" + juce::String (db (peaks[(int) appMeter[ids::id]]), 1) + " dB)");
                    check (peaks[(int) monMeter[ids::id]] < 0.003f, "muted at its source, the app is silent on its output (" + juce::String (db (peaks[(int) monMeter[ids::id]]), 1) + " dB)");
                    app.setProperty (ids::dry, "play", nullptr);
                }
                engine.stopRecording (rec[ids::id]);
                next();
                break;
            case 3:
            {
                if (ticks < 10) break;
                auto files = recFolder.findChildFiles (juce::File::findFiles, false, "*.wav");
                bool good = false; juce::String what = "none";
                juce::AudioFormatManager fm; fm.registerBasicFormats();
                for (auto& f : files)
                    if (std::unique_ptr<juce::AudioFormatReader> r { fm.createReaderFor (f) })
                    {
                        juce::AudioBuffer<float> b ((int) r->numChannels, (int) r->lengthInSamples); r->read (&b, 0, (int) r->lengthInSamples, 0, true, true);
                        const double secs = (double) r->lengthInSamples / r->sampleRate; const float rms = b.getNumSamples() > 0 ? b.getRMSLevel (0, 0, b.getNumSamples()) : 0.0f;
                        what = f.getFileName() + ", " + juce::String (secs, 1) + " s, " + juce::String (db (rms), 1) + " dB rms";
                        good = good || (secs > 1.0 && rms > 0.05f);
                    }
                check (good, "the recorder wrote the captured app (" + what + ")");
                recFolder.deleteRecursively();
                for (auto s : sessions) s.setProperty (ids::on, false, nullptr);
                next();
                break;
            }
            default:
                // done: the virtual device goes, the tone app goes
                if (stage == 99 || ticks > 5)
                {
                    stopTimer();
                    if (os::kOwnVirtualDevices && ! os::kDriverNeedsInstall && DriverControl::installed() && vdUid.isNotEmpty()) { juce::String err; DriverControl::setDevices (before, err); }
                    if (child) child->kill();
                    pidFile.deleteFile();
                    say (failures == 0 ? "all ok" : juce::String (failures) + " failed");
                    onFinish (failures);
                }
                break;
        }
    }
    void next() { ++stage; ticks = 0; }

    void build()
    {
        // the tone app → a meter, and → a recorder
        auto s1 = session ("self-test: app"); sessions.push_back (s1);
        app = block (s1, BlockType::App);
        app.setProperty (ids::pids, juce::String (tonePid), nullptr); app.setProperty (ids::dry, "play", nullptr);
        appMeter = block (s1, BlockType::Meter); model.connect (s1, app[ids::id], appMeter[ids::id]);
        rec = block (s1, BlockType::Recorder);
        recFolder = juce::File::getSpecialLocation (juce::File::tempDirectory).getChildFile ("umleitung-self-test-" + juce::String (juce::Random::getSystemRandom().nextInt (1 << 30)));
        rec.setProperty (ids::folder, recFolder.getFullPathName(), nullptr); rec.setProperty (ids::format, "wav", nullptr); rec.setProperty (ids::bits, 24, nullptr);
        model.connect (s1, app[ids::id], rec[ids::id]);
        // the whole system → a meter
        auto s2 = session ("self-test: system"); sessions.push_back (s2);
        auto sys = block (s2, BlockType::System); sys.setProperty (ids::dry, "play", nullptr);
        sysMeter = block (s2, BlockType::Meter); model.connect (s2, sys[ids::id], sysMeter[ids::id]);
        // a test tone → the default output (and, where umleitung makes virtual devices, → the virtual device → a meter)
        auto s3 = session ("self-test: tone"); sessions.push_back (s3);
        // (Windows: -6 dB, so it stands out of the cable's mix with the tone app, which plays into the same cable)
        auto tone = block (s3, BlockType::Tone); tone.setProperty (ids::shape, 0, nullptr); tone.setProperty (ids::freq, 1000.0f, nullptr); tone.setProperty (ids::level, os::kWindows ? -6.0f : -20.0f, nullptr);
        auto out = block (s3, BlockType::Output); out.setProperty (ids::device, vdUid, nullptr);   // (none: the default output)
        model.connect (s3, tone[ids::id], out[ids::id]);
        if (vdUid.isNotEmpty())
        {
            auto in = block (s3, BlockType::Input); in.setProperty (ids::device, vdInUid, nullptr); in.setProperty (ids::count, 2, nullptr);
            vdMeter = block (s3, BlockType::Meter); model.connect (s3, in[ids::id], vdMeter[ids::id]);
        }
        // the default output's own sound (Linux: a sink taken as an input is its monitor): the app's original
        if (os::kLinux)
        {
            auto s4 = session ("self-test: output monitor"); sessions.push_back (s4);
            auto in = block (s4, BlockType::Input); in.setProperty (ids::device, CoreAudioHost::defaultOutputUid(), nullptr); in.setProperty (ids::count, 2, nullptr);
            monMeter = block (s4, BlockType::Meter); model.connect (s4, in[ids::id], monMeter[ids::id]);
        }
        for (auto s : sessions) s.setProperty (ids::on, true, nullptr);
        rec.setProperty (ids::armed, true, nullptr);
        watch ({ (int) appMeter[ids::id], (int) sysMeter[ids::id], (int) vdMeter[ids::id], (int) monMeter[ids::id] });
    }

    void report()
    {
        check (engine.running(), "the engine runs (" + juce::String (engine.sampleRate(), 0) + " Hz, " + juce::String (engine.currentLayout().bufferSize) + " frames, "
               + juce::String (engine.currentLayout().totalIn) + " in, " + juce::String (engine.currentLayout().totalOut) + " out" + (engine.lastError().isNotEmpty() ? ", " + engine.lastError() : juce::String()) + ")");
        const float a = peaks[(int) appMeter[ids::id]];
        check (a > 0.15f && a < 0.4f, "app capture: the tone app's sound (" + juce::String (db (a), 1) + " dB, expected -12)");
        const float s = peaks[(int) sysMeter[ids::id]];
        if (os::kWindows) check (engine.runtime (sysMeter[ids::id]) != nullptr, "the whole system is captured (" + juce::String (db (s), 1) + " dB; the tone app is umleitung's child: left out)");
        else check (s > 0.15f, "the whole system: the tone app in it (" + juce::String (db (s), 1) + " dB)");
        if (vdMeter.isValid())
        {
            const float v = peaks[(int) vdMeter[ids::id]];
            if (os::kWindows) check (v > 0.42f && v < 0.85f, "a virtual cable: the test tone played into it comes out of it, with the tone app (" + juce::String (db (v), 1) + " dB, expected -6 to -2)");
            else check (v > 0.085f && v < 0.115f, "a virtual device: the test tone played into it comes out of it (" + juce::String (db (v), 1) + " dB, expected -20)");
        }
        if (monMeter.isValid())
        {
            const float m = peaks[(int) monMeter[ids::id]];
            check (m > 0.15f, "the default output plays the app's original (" + juce::String (db (m), 1) + " dB)");
        }
    }

    Model& model; Engine& engine; bool require; std::function<void (int)> onFinish;
    std::unique_ptr<juce::ChildProcess> child; juce::File pidFile; int tonePid = 0;
    std::vector<VirtualDevice> before; juce::String vdUid, vdInUid;
    std::vector<juce::ValueTree> sessions; juce::ValueTree app, appMeter, sysMeter, vdMeter, monMeter, rec; juce::File recFolder;
    std::map<int, float> peaks;
    int stage = 0, ticks = 0, failures = 0; bool haveOutput = false;
};
} // namespace um
