cmake_minimum_required(VERSION 3.22)
# umleitung — an app for routing, capturing, processing and recording sound: virtual devices (like Loopback),
# app / system capture with effects, plug-ins and a recorder (like Audio Hijack), a system-wide eq (like eqMac),
# in the Bordwerkzeug look. macOS 11 or later (capturing apps needs 14.2: process taps); since 1.2 also Windows 10 2004+ (WASAPI process
# loopback) and Linux (PipeWire). Its own repository (it was part of the faltung suite until 1.1).
project(umleitung VERSION 1.5.0 LANGUAGES C CXX)
if(APPLE)
    enable_language(OBJC)
    enable_language(OBJCXX)
endif()

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_OSX_DEPLOYMENT_TARGET "11.0" CACHE STRING "" FORCE)
# Windows: the C runtime inside the .exe, so it starts on a PC without the Visual C++ Redistributable
set(CMAKE_MSVC_RUNTIME_LIBRARY "MultiThreaded$<$<CONFIG:Debug>:Debug>")
if(NOT CMAKE_OSX_ARCHITECTURES)
    set(CMAKE_OSX_ARCHITECTURES "arm64;x86_64" CACHE STRING "" FORCE)
endif()

# JUCE: the submodule (git submodule update --init), or -DUMLEITUNG_JUCE=path
set(UMLEITUNG_JUCE "${CMAKE_CURRENT_LIST_DIR}/JUCE" CACHE PATH "JUCE")
if(NOT EXISTS "${UMLEITUNG_JUCE}/CMakeLists.txt")
    message(FATAL_ERROR "JUCE not found at ${UMLEITUNG_JUCE}: run  git submodule update --init  (or pass -DUMLEITUNG_JUCE=path)")
endif()
add_subdirectory(${UMLEITUNG_JUCE} JUCE)

# the look's two typefaces (Inter, IBM Plex Mono; both OFL), inside the program
juce_add_binary_data(umleitung_data SOURCES
    Resources/fonts/Inter-Regular.ttf Resources/fonts/Inter-Medium.ttf
    Resources/fonts/IBMPlexMono-Light.ttf Resources/fonts/IBMPlexMono-Regular.ttf Resources/fonts/IBMPlexMono-Medium.ttf)
set_target_properties(umleitung_data PROPERTIES POSITION_INDEPENDENT_CODE ON)

# ---- the platform layer, one per system (an INTERFACE library: its sources are compiled into each program that
#  links it, next to that program's own JUCE modules, so JUCE is never built twice into one binary) ----
#   macOS:   CoreAudio (devices, processes, taps, the aggregate engine) and the driver's control
#   Windows: WASAPI (devices, sessions, process loopback; one clock with drift-compensated fifos)
#   Linux:   PipeWire (nodes, links, null-sink virtual devices; one filter node in the graph)
add_library(umleitung_platform INTERFACE)
target_include_directories(umleitung_platform INTERFACE Source)
target_compile_definitions(umleitung_platform INTERFACE JUCE_USE_CURL=0 JUCE_WEB_BROWSER=0)
if(APPLE)
    file(GLOB UM_PLATFORM_SOURCES CONFIGURE_DEPENDS Source/platform/*.mm Source/platform/*.cpp)
    set_source_files_properties(${UM_PLATFORM_SOURCES} PROPERTIES COMPILE_OPTIONS "-fobjc-arc")
    target_link_libraries(umleitung_platform INTERFACE juce::juce_core juce::juce_events
        "-framework CoreAudio" "-framework AudioToolbox" "-framework AppKit" "-framework Foundation")
elseif(WIN32)
    file(GLOB UM_PLATFORM_SOURCES CONFIGURE_DEPENDS Source/platform/windows/*.cpp)
    target_link_libraries(umleitung_platform INTERFACE juce::juce_core juce::juce_events
        ole32 oleaut32 uuid mmdevapi avrt version propsys user32 winmm)
    target_compile_definitions(umleitung_platform INTERFACE NOMINMAX _WIN32_WINNT=0x0A00)
else()
    find_package(PkgConfig REQUIRED)
    pkg_check_modules(PIPEWIRE REQUIRED IMPORTED_TARGET libpipewire-0.3)
    file(GLOB UM_PLATFORM_SOURCES CONFIGURE_DEPENDS Source/platform/linux/*.cpp)
    target_link_libraries(umleitung_platform INTERFACE juce::juce_core juce::juce_events PkgConfig::PIPEWIRE)
endif()
target_sources(umleitung_platform INTERFACE ${UM_PLATFORM_SOURCES})
if(MSVC)
    target_compile_options(umleitung_platform INTERFACE /utf-8 /bigobj)
endif()

# ---- the virtual device driver (an AudioServerPlugIn bundle; macOS only) ----
if(APPLE)
    option(UM_WITH_DRIVER "build the driver" ON)
    option(UM_WITH_HOST_CHECK "build the platform checks" ON)
else()
    set(UM_WITH_DRIVER OFF)
    set(UM_WITH_HOST_CHECK OFF)
endif()
if(UM_WITH_DRIVER AND EXISTS ${CMAKE_CURRENT_LIST_DIR}/driver/CMakeLists.txt)
    add_subdirectory(driver)
endif()
# ---- the platform layer's own checks ----
if(UM_WITH_HOST_CHECK AND EXISTS ${CMAKE_CURRENT_LIST_DIR}/cmake/host.cmake)
    include(cmake/host.cmake)
endif()
# ---- the engine, the app and their tests ----
if(EXISTS ${CMAKE_CURRENT_LIST_DIR}/cmake/app.cmake)
    include(cmake/app.cmake)
endif()
