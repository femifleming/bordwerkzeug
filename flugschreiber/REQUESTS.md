# Requests

What was asked for, in the words it was typed.

## 2026-12-03 — v1.0.0

> make me a notes app for my computer that helps me apply for residencies, grants and other applications, organizes
> my thoughts etc, and has spelling and grammar check and is smart. make it in the aesthetic of the airplane midi vst
> you made for me, and have the spelling and grammar check be in the aesthetic and visual and motion graphics of this
> video [a screen recording]. make it have a dark and light theme and remember my notes and saves and where i was at.
> take inspiration from evernote and from left: https://wiki.xxiivv.com/site/left.html when you're done test every
> feature and then commit locally but don't push.

> it also needs to have word count and character count

> it needs to be good at pasting code and orca code as well, so i can save patches just by pasting in the app plain
> text.

> have the notes app already be filled with info from recent applications so i can navigate and work from what i
> have already been applying for and writing about, tune it to these types of writing styles and applications, but i
> also want to be able to just use this notes app normally, if you can also import all the notes from the notes app
> on this computer.

> make sure this notes app has an app icon as well.

> the drop down menu goes away before i can scroll my mouse to "learn this word"

> make sure you test all features like that.

> test as if you're me actually using the app

> make sure there is a search tool

> when you're done commit locally and then push when you finish with redesigning the other apps, into the suite

(typing slips corrected; the screen recording was the design reference for the checking; the folder of applications
and the Notes app were read on this computer only, and nothing from them is in this repository)

## 2026-12-25 — v2.0.0

> i want to work on the Flugschreiber app. make sure not to delete any notes or information while you're working on
> it. i want to update the calendar/planner section to be more helpful for helping me remember things and apply to
> residencies and open calls. i want to be able to paste open call links in and have it auto fill correctly for me in
> the calendar and in the dossier so i can edit applications easily and remember deadlines. i want to be able to
> backup and restore notebooks. add features you think will be useful based off of my lifestyle and work that i do.
> for the graphic design / theme, visual and motion graphics, take inspiration from these three videos combined, with
> the addition of the graphic design of ryoji ikeda's website, and the graphic design and motion graphics of
> webmap.html on my website. make sure to test and make sure it's working correctly. when it's done check for bugs and
> build and test it. then make all the builds, update the manual (not the video manual) then commit and push.

> you can redesign the planner/calendar from scratch, don't worry about the current calendar/planner

> add different color themes, i like the color theme that it was before instead of the black. the color theme it was
> before should be the default, and remove the ruler type lines that are in the top section.

> the color theme can have all the new ui stuff that's in the new black mode you made, i just wanted the colors back
> for that mode.

> have a smart auto organizer section as well that reads the contents of the normal notes that aren't residency or
> applications, and categorizes them and places them in folders or sections so i can easily find them. sometimes i
> write random names, sentences and phrases in notes, some are movies or musicians and some are just random things i
> have heard, it would be nice for the auto organizer to guess what these are and place them in a folder or note. also
> sometimes i write my dreams down, so it would be nice if the auto organizer can put these in my dreams. allow the app
> to connect to, control and pull from google calendar if possible as well.

> test and make sure all of that works when complete.

> auto add retrograde astrology information to the calendar and display it in some cool way.

> the shows section of my website has datetime tags, can you add those shows to the calendar as well.

> make the app extremely intelligent, add any features to do so. then test, then build on all platforms, mac, windows and
> linux, then push.

(typing slips corrected; paths and file names left out; the three screen recordings were design references)

## 2027-01-01 — review, spelling, planner, manual

> Add the ability to go backward and redo actions in Review. Keep the faster word animations. Improve the quality and accuracy
> of the correction system. Add delayed automatic correction after a configurable period. Delayed correction must only correct
> spelling. It must never rewrite sentences, restructure wording, or change my writing style. Create a dedicated correction
> history showing exactly which words were corrected and where. Allow individual corrections to be reversed. Ensure editing
> and correction history remain synchronized.

> Add a completely monochrome theme. Add a serif font option. Add a monospace font option. Make the interface slightly more
> technical and detailed. Maintain intuitive navigation. Improve visual hierarchy without unnecessary complexity.

> Increase the resolution of the calendar day grid so individual days can display more detail.

> Create: A complete PDF manual. An integrated Help section. Documentation must reflect actual functionality and controls.

(from a longer list for several apps; the serif and monospace fonts were already in setup under *Writing type*)

> sometimes flugschreiber is still laggy

(measured on a copy of a library of 1147 notes. organise went over every note with the privacy check at each redraw, review kept
a hidden note list that cost a quarter of a second a frame, the timeline from close by animated a sheet of a hundred thousand
pixels, and ask read all notes before it showed anything. `--selftest <folder> --phase 8` measures every step again.)

> the highlight seems to be yellow regardless of the theme, make the highlight color also change based on the theme

(links, signs and selected text now take the signal colour of the theme. *ink* and *cobalt* had the same yellow as *flight*; they
are green and light blue now.)

## 2027-01-02
- "Are green for ink and light blue for cobalt right? yes": kept ink green and cobalt light blue.
- "off by default": delayed spelling correction stays off (0 seconds) until set in Setup > Checking.
