// Made by Wirewood. Everything around your code is the same for every plug-in:
// a few knobs (parameters), the notes coming in (for a synth), and processBlock,
// which the DAW calls over and over with a short block of sound to fill or change.
#include <juce_audio_utils/juce_audio_utils.h>
#include <cmath>

struct Plugin : juce::AudioProcessor
{
    juce::AudioProcessorValueTreeState state { *this, nullptr, "state", layout() };
    double sampleRate = 48000.0;
    int note = -1;                 // the note held down (-1: none)
    float hz = 0, gate = 0, velocity = 0;
    // ---- your plug-in's own memory
@MEMBERS@
    // ----

    static juce::AudioProcessorValueTreeState::ParameterLayout layout()
    {
        juce::AudioProcessorValueTreeState::ParameterLayout l;
        auto add = [&] (const char* id, const char* name, double lo, double hi, double def)
        { l.add (std::make_unique<juce::AudioParameterFloat> (juce::ParameterID { id, 1 }, name, (float) lo, (float) hi, (float) def)); };
@PARAMS@
        (void) add;
        return l;
    }

    Plugin() : AudioProcessor (JucePlugin_IsSynth ? BusesProperties().withOutput ("Out", juce::AudioChannelSet::stereo(), true)
                                                  : BusesProperties().withInput ("In", juce::AudioChannelSet::stereo(), true)
                                                                     .withOutput ("Out", juce::AudioChannelSet::stereo(), true)) {}

    float p (const char* id) { auto* v = state.getRawParameterValue (id); return v ? v->load() : 0.0f; }

    void prepareToPlay (double sr, int) override { sampleRate = sr; }
    void releaseResources() override {}

    void processBlock (juce::AudioBuffer<float>& buffer, juce::MidiBuffer& midi) override
    {
        for (const auto m : midi)                      // the notes, read once a block
        {
            auto msg = m.getMessage();
            if (msg.isNoteOn()) { note = msg.getNoteNumber(); velocity = msg.getFloatVelocity(); gate = 1; hz = (float) juce::MidiMessage::getMidiNoteInHertz (note); }
            else if (msg.isNoteOff() && msg.getNoteNumber() == note) { gate = 0; }
        }
        const int n = buffer.getNumSamples();
        float* left = buffer.getWritePointer (0);
        float* right = buffer.getNumChannels() > 1 ? buffer.getWritePointer (1) : left;
        const float sr = (float) sampleRate;
        (void) n; (void) left; (void) right; (void) sr;
        // ---- your code
@PROCESS@
        // ----
    }

    juce::AudioProcessorEditor* createEditor() override { return new juce::GenericAudioProcessorEditor (*this); }
    bool hasEditor() const override { return true; }
    const juce::String getName() const override { return JucePlugin_Name; }
    bool acceptsMidi() const override { return JucePlugin_IsSynth; }
    bool producesMidi() const override { return false; }
    double getTailLengthSeconds() const override { return 2.0; }
    int getNumPrograms() override { return 1; }
    int getCurrentProgram() override { return 0; }
    void setCurrentProgram (int) override {}
    const juce::String getProgramName (int) override { return {}; }
    void changeProgramName (int, const juce::String&) override {}
    void getStateInformation (juce::MemoryBlock& d) override { if (auto x = state.copyState().createXml()) copyXmlToBinary (*x, d); }
    void setStateInformation (const void* d, int size) override { if (auto x = getXmlFromBinary (d, size)) state.replaceState (juce::ValueTree::fromXml (*x)); }
};

juce::AudioProcessor* JUCE_CALLTYPE createPluginFilter() { return new Plugin(); }
