#pragma once
// umleitung — ready-made sessions. Each is one line: its blocks (";" between them, "name{key=value,...}" sets a block's
// properties) and its wires ("0-1 1-2", by the blocks' order; none written: one chain). A preset the user saved is the
// same tree, kept in the model's "presets". In a device property @mic is the default input, @virtual our virtual device.
#include "Model.h"

namespace um
{
struct Preset { const char* group; const char* name; const char* blurb; const char* blocks; const char* wires; };

inline const std::vector<Preset>& factoryPresets()
{
    #define UM_MIC "input{device=@mic,count=1,name=microphone}"
    #define UM_VIRT "output{device=@virtual,name=virtual device}"
    #define UM_VOICE "peq{name=voice eq,bands=3 80 0 0.7 1 24|0 250 -3 1 1|0 3500 3 0.9 1|2 10000 1.5 0.7 1}"
    static const std::vector<Preset> p {
        // ---- recording
        { "recording", "record an app", "an app into a file, and to your speakers", "app;volume;recorder;output", "0-1 1-2 1-3" },
        { "recording", "record everything", "all the sound of " UM_MACHINE, "system;recorder", "" },
        { "recording", "microphone, untouched", "one microphone into a file, with meters", UM_MIC ";recorder;meter", "0-1 0-2" },
        { "recording", "podcast voice", "gate, eq, leveler and limiter before the file", UM_MIC ";gate;" UM_VOICE ";leveler;limiter;recorder;meter", "0-1 1-2 2-3 3-4 4-5 4-6" },
        { "recording", "interview, two files", "you and the other side of a call, each in a file of its own", UM_MIC ";app;recorder{name=me,pattern={session} me {date} {time}};recorder{name=them,pattern={session} them {date} {time}}", "0-2 1-3" },
        { "recording", "interview, one file", "you and a call, mixed and levelled", UM_MIC ";app;leveler;limiter;recorder", "0-2 1-2 2-3 3-4" },
        { "recording", "safety copy", "the same microphone twice, the second file 12 db lower", UM_MIC ";volume{db=-12};recorder;recorder{name=safety copy,pattern={session} safety {date} {time}}", "0-1 0-2 1-3" },
        { "recording", "every input, one file", "up to 16 inputs of an interface, all channels in one file", "input{count=16};recorder", "" },
        { "recording", "long recording", "a new file every hour", "system;recorder{splitMin=60}", "" },
        { "recording", "only when there is sound", "the file pauses while it is silent", UM_MIC ";recorder{pauseSilence=1,silenceDb=-50};meter", "0-1 0-2" },
        { "recording", "record player or tape", "two inputs, rumble taken out, into a flac", "input{device=@mic,count=2,name=record player};peq{name=rumble,bands=3 25 0 0.7 1 24};recorder{format=flac};meter", "0-1 1-2 1-3" },
        { "recording", "with and without effects", "the microphone as it is, and through plug-ins, in two files", UM_MIC ";plugin;plugin;recorder{name=with effects,pattern={session} wet {date} {time}};recorder{name=without,pattern={session} dry {date} {time}}", "0-1 1-2 2-3 0-4" },
        // ---- calls and streams
        { "calls and streams", "app into a call", "an app into the virtual device, and you hear it too", "app{dry=mute};volume;" UM_VIRT ";output{name=monitor}", "0-1 1-2 1-3" },
        { "calls and streams", "microphone and app into a call", "both mixed into the virtual device", UM_MIC ";app;volume;" UM_VIRT, "0-2 1-2 2-3" },
        { "calls and streams", "clean microphone", "your voice, tidied up, as a microphone for any app", UM_MIC ";gate;" UM_VOICE ";leveler;limiter;" UM_VIRT, "" },
        { "calls and streams", "sound file into a call", "a file for the others and for you, your voice on top", UM_MIC ";file{loop=0};" UM_VIRT ";output{name=monitor}", "0-2 1-2 1-3" },
        { "calls and streams", "quiet caller", "a call brought up to a steady level", "app;leveler{db=18};limiter;output", "" },
        { "calls and streams", "stream: everything and a voice", "the system's sound and the microphone, limited, into the virtual device", "system;" UM_MIC ";volume{db=-6};limiter;" UM_VIRT, "0-2 2-3 1-3 3-4" },
        { "calls and streams", "stream and keep a copy", "the stream's mix, recorded as it goes out", "app;" UM_MIC ";limiter;" UM_VIRT ";recorder", "0-2 1-2 2-3 2-4" },
        // ---- listening
        { "listening", "late night", "quiet parts up, loud parts and bass down", "system;leveler{target=-26};peq{name=less bass,bands=1 120 -8 0.7 1};limiter{ceiling=-8};output", "" },
        { "listening", "clear speech", "films and talks: voices forward, rumble out", "system;" UM_VOICE ";leveler;limiter;output", "" },
        { "listening", "full sound when quiet", "more bass and treble for low volumes", "system;peq{name=loudness,db=-6,bands=1 90 6 0.7 1|2 9000 4 0.7 1};limiter;output", "" },
        { "listening", "headphones, like speakers", "each ear hears a little of the other side, darker and later", "system;volume{db=-3,name=direct};matrix{name=other side,outs=2,matrix=0:1:1 1:0:1};peq{name=darker,bands=4 700 0 0.7 1 6};delay{ms=0.3};volume{db=-9,name=other side};output", "0-1 1-6 0-2 2-3 3-4 4-5 5-6" },
        { "listening", "warm", "the whole spectrum leaning to the bass", "system;peq{name=warm,db=-3,bands=1 200 2.5 0.7 1|2 4000 -2.5 0.7 1};limiter;output", "" },
        { "listening", "bright", "the whole spectrum leaning to the treble", "system;peq{name=bright,db=-3,bands=1 200 -2 0.7 1|2 4000 3 0.7 1};limiter;output", "" },
        { "listening", "small speakers", "no deep bass they cannot play, more body above it", "system;peq{name=small speakers,db=-3,bands=3 90 0 0.7 1 24|0 180 3 0.9 1|2 9000 2 0.7 1};limiter;output", "" },
        { "listening", "deep bass", "the lowest octave up, kept under the ceiling", "system;peq{name=bass,db=-5,bands=1 70 6 0.8 1|0 300 -1.5 1 1};limiter;output", "" },
        { "listening", "one app quieter", "an app's own volume", "app;volume{db=-10};output", "" },
        // ---- checking a mix
        { "checking a mix", "mono", "left and right as one", "app;matrix{name=mono,outs=2,matrix=0:0:0.5 1:0:0.5 0:1:0.5 1:1:0.5};output", "" },
        { "checking a mix", "the sides only", "what is different between left and right", "app;matrix{name=sides,outs=2,matrix=0:0:0.5 1:0:-0.5 0:1:0.5 1:1:-0.5};output", "" },
        { "checking a mix", "a phone", "mono, without lows or the highest highs", "app;matrix{name=mono,outs=2,matrix=0:0:0.5 1:0:0.5 0:1:0.5 1:1:0.5};peq{name=phone speaker,bands=3 350 0 0.7 1 24|0 2500 4 1 1|4 9000 0 0.7 1 12};output", "" },
        { "checking a mix", "from the next room", "only what comes through the door", "app;peq{name=next room,bands=4 350 0 0.7 1 12|1 100 3 0.7 1};volume{db=-6};output", "" },
        { "checking a mix", "the bass alone", "under 120 hz", "app;peq{name=bass alone,bands=4 120 0 0.7 1 48};output", "" },
        { "checking a mix", "the middle alone", "300 hz to 3 khz, where small speakers live", "app;peq{name=middle alone,bands=3 300 0 0.7 1 24|4 3000 0 0.7 1 24};output", "" },
        { "checking a mix", "levels and loudness", "an app on the meters page", "app;meter;output", "0-1 0-2" },
        // ---- repair
        { "repair", "hum, 50 hz", "the mains and its overtones out (europe)", UM_MIC ";peq{name=hum,bands=5 50 0 20 1|5 100 0 25 1|5 150 0 30 1|5 200 0 30 1|5 250 0 30 1};recorder;meter", "0-1 1-2 1-3" },
        { "repair", "hum, 60 hz", "the mains and its overtones out (america)", UM_MIC ";peq{name=hum,bands=5 60 0 20 1|5 120 0 25 1|5 180 0 30 1|5 240 0 30 1|5 300 0 30 1};recorder;meter", "0-1 1-2 1-3" },
        { "repair", "sharp s", "a file with its hissing consonants turned down", "file{loop=0};peq{name=sharp s,bands=0 6500 -6 2.5 1|0 8500 -4 3 1};output;recorder{armed=0}", "0-1 1-2 1-3" },
        { "repair", "boxy room", "the muddy middle of a small room out of a voice", UM_MIC ";peq{name=boxy,bands=3 90 0 0.7 1 24|0 300 -5 1.2 1|0 550 -3 1.5 1|0 4000 2 0.8 1};recorder", "" },
        { "repair", "noise between words", "a gate that closes when nobody speaks", UM_MIC ";peq{name=rumble,bands=3 90 0 0.7 1 24};gate{threshold=-42,release=250};recorder", "" },
        // ---- speakers and rooms
        { "speakers and rooms", "two pairs at once", "the same sound on two devices, each with its volume", "system;volume{name=first pair};volume{name=second pair};output;output{name=second pair}", "0-1 0-2 1-3 2-4" },
        { "speakers and rooms", "a second room, in step", "the nearer speakers wait for the farther ones", "system;output{name=far};delay{ms=15};output{name=near}", "0-1 0-2 2-3" },
        { "speakers and rooms", "speakers and a subwoofer", "split at 80 hz: outputs 1 and 2, the bass in mono to 3", "system;peq{name=speakers,bands=3 80 0 0.7 1 24 1};matrix{name=to mono,outs=1,matrix=0:0:0.5 1:0:0.5};peq{name=subwoofer,bands=4 80 0 0.7 1 24 1};output;output{name=subwoofer,first=2}", "0-1 1-4 0-2 2-3 3-5" },
        { "speakers and rooms", "four speakers", "stereo in front, and behind it later and softer (outputs 3 and 4)", "system;output{name=front};delay{ms=18};volume{db=-5};output{name=behind,first=2}", "0-1 0-2 2-3 3-4" },
        { "speakers and rooms", "every output the same", "mono to eight outputs of an interface", "system;matrix{name=everywhere,outs=8,matrix=0:0:0.5 1:0:0.5 0:1:0.5 1:1:0.5 0:2:0.5 1:2:0.5 0:3:0.5 1:3:0.5 0:4:0.5 1:4:0.5 0:5:0.5 1:5:0.5 0:6:0.5 1:6:0.5 0:7:0.5 1:7:0.5};output", "" },
        { "speakers and rooms", "left and right swapped", "for speakers that stand the wrong way round", "system;matrix{name=swapped,outs=2,matrix=0:1:1 1:0:1};output", "" },
        { "speakers and rooms", "line up the speakers", "level, delay and polarity per speaker", "system;speakers;output", "" },
        { "speakers and rooms", "sound after the picture", "an app's sound 120 ms later, for a slow screen", "app;delay{ms=120};output", "" },
        // ---- plug-ins
        { "plug-ins", "app through plug-ins", "two empty plug-in places on the way to your speakers", "app;plugin;plugin;output", "" },
        { "plug-ins", "everything through plug-ins", "the system's sound through two places, kept under the ceiling", "system;plugin;plugin;limiter;output", "" },
        { "plug-ins", "beside the dry sound", "the effect on a path of its own, mixed under the sound", "app;plugin;volume{db=-10,name=effect};output", "0-1 1-2 2-3 0-3" },
        { "plug-ins", "two chains to compare", "bypass one of the two to hear the other", "app;plugin{name=chain a};plugin{name=chain b};volume{name=a};volume{name=b,mute=1};output", "0-1 0-2 1-3 2-4 3-5 4-5" },
        { "plug-ins", "play a file through plug-ins", "a looping file to try effects on, and to keep the result", "file;plugin;plugin;limiter;output;recorder{armed=0}", "0-1 1-2 2-3 3-4 3-5" },
        // ---- tests
        { "tests", "1 khz tone", "a quiet sine to check a path", "tone{freq=1000,level=-24};output;meter", "0-1 0-2" },
        { "tests", "pink noise", "to set the level of speakers by ear", "tone{shape=1,level=-30,name=pink noise};output;meter", "0-1 0-2" },
        { "tests", "sweep", "low to high: what rattles, and what is missing", "tone{shape=3,level=-24,name=sweep};output;meter", "0-1 0-2" },
        { "tests", "left only", "is left really left", "tone{shape=1,level=-30,name=pink noise};matrix{name=left only,outs=2,matrix=0:0:1};output", "" },
        { "tests", "right only", "is right really right", "tone{shape=1,level=-30,name=pink noise};matrix{name=right only,outs=2,matrix=0:1:1};output", "" },
        { "tests", "is the microphone alive", "an input on the meters, not on the speakers", UM_MIC ";meter", "" },
    };
    #undef UM_MIC
    #undef UM_VIRT
    #undef UM_VOICE
    return p;
}

/** a factory preset as a tree of blocks (ids 1, 2, ...) and wires, laid out left to right */
inline juce::ValueTree presetTree (const Preset& p)
{
    Model m; auto s = m.addSession (p.name);
    juce::Array<int> ids;
    for (auto& spec : juce::StringArray::fromTokens (p.blocks, ";", ""))
    {
        auto b = m.addBlock (s, typeFromId (spec.upToFirstOccurrenceOf ("{", false, false)), 0, 0);
        ids.add (b[ids::id]);
        // ("{session}" in a file name's pattern: only the first and the last brace are the block's)
        for (auto& kv : juce::StringArray::fromTokens (spec.fromFirstOccurrenceOf ("{", false, false).dropLastCharacters (1), ",", ""))
        {
            const auto k = kv.upToFirstOccurrenceOf ("=", false, false); const auto v = kv.fromFirstOccurrenceOf ("=", false, false);
            if (k.isEmpty()) continue;
            const auto was = b[juce::Identifier (k)];
            b.setProperty (k, was.isBool() ? juce::var (v == "1") : was.isInt() ? juce::var (v.getIntValue()) : was.isDouble() ? juce::var (v.getDoubleValue()) : juce::var (v), nullptr);
        }
    }
    const juce::String wires (p.wires);
    if (wires.isEmpty()) for (int i = 1; i < ids.size(); ++i) m.connect (s, ids[i - 1], ids[i]);
    for (auto& w : juce::StringArray::fromTokens (wires, " ", "")) m.connect (s, ids[w.upToFirstOccurrenceOf ("-", false, false).getIntValue()], ids[w.fromFirstOccurrenceOf ("-", false, false).getIntValue()]);
    Model::arrange (s);
    return s;
}
} // namespace um
