cmake_minimum_required(VERSION 3.22)
# putz for Windows and Linux: the same idea as the Mac putz (putz/Sources, Swift, macOS only, built by putz/build.sh),
# made with JUCE, in the same look (kit/LOOK.md: Source/Theme.h and Source/Controls.h, the fonts of kit/fonts). Each
# system gets its own rules (Source/Core.cpp): what is worth cleaning differs per system. It also builds on macOS, for
# working on the shared engine; there the Mac putz is the one that ships.
#   cmake -S putz/cross -B build -DCMAKE_BUILD_TYPE=Release
#   cmake --build build --config Release --target putz_cross      then  putz --selftest / putz --scan / putz
set(CMAKE_OSX_DEPLOYMENT_TARGET "11.0" CACHE STRING "Minimum macOS (development builds only)")
if(NOT CMAKE_BUILD_TYPE AND NOT CMAKE_CONFIGURATION_TYPES)
    set(CMAKE_BUILD_TYPE Release CACHE STRING "" FORCE)
endif()
set(PUTZ_VERSION 1.7.0)
project(Putz VERSION ${PUTZ_VERSION} LANGUAGES C CXX)
set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_POSITION_INDEPENDENT_CODE ON)
# Windows: the C runtime inside the .exe, so it starts on a PC without the Visual C++ Redistributable
set(CMAKE_MSVC_RUNTIME_LIBRARY "MultiThreaded$<$<CONFIG:Debug>:Debug>")
if(MSVC)
    add_compile_options(/utf-8)   # sources contain UTF-8 text (· …)
endif()

# JUCE 9.0.5: -DJUCE_DIR=/path/to/JUCE (or -DJUCE_PATH=...), else a checkout in or next to this repo or in the faltung
# checkout when there is one, else fetched
set(JUCE_DIR "" CACHE PATH "a JUCE checkout (leave empty to look for one, then to fetch JUCE 9.0.5)")
set(JUCE_PATH "" CACHE PATH "the same as JUCE_DIR")
if(NOT JUCE_DIR AND JUCE_PATH)
    set(JUCE_DIR "${JUCE_PATH}")
endif()
if(NOT JUCE_DIR)
    set(PUTZ_JUCE_PLACES "${CMAKE_CURRENT_SOURCE_DIR}/../../JUCE" "${CMAKE_CURRENT_SOURCE_DIR}/../../../JUCE")
    if(DEFINED ENV{HOME})
        list(APPEND PUTZ_JUCE_PLACES "$ENV{HOME}/faltung/JUCE")
    endif()
    foreach(PLACE IN LISTS PUTZ_JUCE_PLACES)
        if(NOT JUCE_DIR AND EXISTS "${PLACE}/CMakeLists.txt")
            get_filename_component(JUCE_DIR "${PLACE}" ABSOLUTE)
        endif()
    endforeach()
endif()
if(JUCE_DIR)
    if(NOT EXISTS "${JUCE_DIR}/CMakeLists.txt")
        message(FATAL_ERROR "no JUCE in ${JUCE_DIR}")
    endif()
    message(STATUS "putz: JUCE from ${JUCE_DIR}")
    add_subdirectory("${JUCE_DIR}" "${CMAKE_BINARY_DIR}/JUCE")
else()
    message(STATUS "putz: fetching JUCE 9.0.5")
    include(FetchContent)
    FetchContent_Declare(JUCE GIT_REPOSITORY https://github.com/juce-framework/JUCE.git GIT_TAG 9.0.5 GIT_SHALLOW TRUE)
    FetchContent_MakeAvailable(JUCE)
endif()

# the two typefaces of the look, from the suite's kit
set(PUTZ_FONTS "${CMAKE_CURRENT_SOURCE_DIR}/../../kit/fonts")
juce_add_binary_data(PutzData SOURCES
    ${PUTZ_FONTS}/Inter-Regular.ttf ${PUTZ_FONTS}/Inter-Medium.ttf
    ${PUTZ_FONTS}/IBMPlexMono-Light.ttf ${PUTZ_FONTS}/IBMPlexMono-Regular.ttf ${PUTZ_FONTS}/IBMPlexMono-Medium.ttf)

juce_add_gui_app(putz_cross
    PRODUCT_NAME "putz"
    VERSION ${PUTZ_VERSION}
    COMPANY_NAME "faltung"
    BUNDLE_ID com.faltung.putz.cross
    ICON_BIG "${CMAKE_CURRENT_SOURCE_DIR}/../Resources/icon.png")
target_sources(putz_cross PRIVATE Source/Main.cpp Source/Core.cpp)
target_include_directories(putz_cross PRIVATE Source)
target_compile_definitions(putz_cross PRIVATE JUCE_WEB_BROWSER=0 JUCE_USE_CURL=0 JUCE_DISPLAY_SPLASH_SCREEN=0
    JUCE_APPLICATION_NAME_STRING="putz" JUCE_APPLICATION_VERSION_STRING="${PUTZ_VERSION}" PUTZ_VERSION="${PUTZ_VERSION}")
target_link_libraries(putz_cross PRIVATE PutzData juce::juce_gui_extra
    PUBLIC juce::juce_recommended_config_flags juce::juce_recommended_warning_flags)
if(WIN32)
    target_link_libraries(putz_cross PRIVATE shell32 advapi32 wintrust)
endif()
