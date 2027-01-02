# Requests

What was asked for, in the asker's words.

## 2026-11-27 — umleitung

> can you make me a program for my mac that is like loopback, audio hijack and eqmac with all the features that all those apps have https://rogueamoeba.com/loopback/ https://rogueamoeba.com/audiohijack/ https://eqmac.app/ do it in faltung style, i want to be able to lead vsts in the audio path too just like audio hijack, and i want there to be a wav recorder like aduio hijack, just mae sure all the featuees work, and make it easy for routing mutlichannel audio, and include lots of vu meters and ways to visualize the sound im rerouting.

> when youre done test and make sure it works

> i dont think its seeing all the apps, i dont think it sees google chrome

> all the plugins didnt scan in it said there was a problem

> the system eq needs to be extremely hifi and have more modes, becuase i use it to eq hifi speakers so i need to be able to extremly percice, also the slanted level control for thr eq is confusing, dont do that

> when its all tested and done push to github under faltung squite qnd make homebrew cask of it.

> install the driver, have iit be dark themed not light, and forget the arturia plugins. then push

> i think in umleitung when i route chrome to a vst and then to the main out, the dry from chrome still plays on my computer, fix that then push it.

## 2026-11-29 — umleitung 1.1

> in umleitung, the eq curvs are weird and dont respond to adding curvs, the eq section is kind of broken, fix that

> also take notes from this ui, i like being able to drag in units from the side. *(a screenshot of Audio Hijack's block library)*

> vito the faltung aesthetic for this app, make it more like spreekbuit

> update manual, take this out of the faltung suite and give its own repo and readme and push

## 2026-11-29 — window and crash fix

> sometimes umelteng will close its window and i cant reopen the window.

## 2026-12-03 — Windows and Linux versions

> port both  *(Windows and Linux versions of umleitung, as much of the same feature set as each system allows, the same UI)*

## 2026-12-03 — umleitung 1.3: the Luftlinie look

> redesing buth putz and umeiltung to also be in the aesthetic of luftlinie ... make sure these changes dont change the funtionality of the apps and plugins. make sure they all still work.

## 2027-01-01

> Allow cables to be loose rather than grid-constrained. Alternatively, provide a switch between loose and grid-based connections.

> Add configurable spectrogram settings.

(Both on the settings page: cables on the grid or loose; the spectrogram's quietest level, pitch scale and speed. Found on the way: every change on the settings page, the look too, started the audio engine again; now only the clock, the sample rate and the buffer do.)

## 2027-01-01: one session at a time

> i shoulnt be able to run two sessions at the same time in umleitung also, it breaks that. i think i may have mentioned that before so if you alreadty fixed it ignore

- 2027-01-01 — "theres a bug in umleitung where when i install the driver or update the audio driver the app freezes. it works and is installed after i force quit and opened the app again. but every time i hit update it freezes." → installing, updating and removing the driver now run off the main thread (the main thread waited on Core Audio while Core Audio waited on it).

(2027-01-02) 1.5.0 released: loose cables, spectrogram settings, 59 presets, one session at a time, the driver installs without a freeze.
