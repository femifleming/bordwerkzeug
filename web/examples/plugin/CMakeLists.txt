# Made by Wirewood. Build it yourself in Terminal:  cmake -B build -G Ninja && cmake --build build
cmake_minimum_required(VERSION 3.22)
project(@NAME@ VERSION 0.1.0)
add_subdirectory("@JUCE@" juce)
juce_add_plugin(@NAME@
    PRODUCT_NAME "@NAME@"
    COMPANY_NAME "Wirewood"
    PLUGIN_MANUFACTURER_CODE Wwod
    PLUGIN_CODE @CODE4@
    FORMATS AU VST3
    IS_SYNTH @SYNTH@
    NEEDS_MIDI_INPUT @SYNTH@
    COPY_PLUGIN_AFTER_BUILD TRUE)
target_sources(@NAME@ PRIVATE Plugin.cpp)
target_compile_features(@NAME@ PRIVATE cxx_std_17)
target_compile_definitions(@NAME@ PUBLIC JUCE_WEB_BROWSER=0 JUCE_USE_CURL=0 JUCE_VST3_CAN_REPLACE_VST2=0)
target_link_libraries(@NAME@ PRIVATE juce::juce_audio_utils PUBLIC juce::juce_recommended_config_flags juce::juce_recommended_warning_flags)
