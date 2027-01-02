# Flugschreiber

A notes app for the Mac, Windows and Linux that is built around applying: residencies, grants, open calls, fellowships. It keeps your
notes, your thoughts and every application with its deadline, its documents and the texts you wrote for it, and it
reads over your shoulder for spelling, grammar and the worn phrases every jury has read a thousand times.

Paste the link of an open call and it becomes an application with its deadline in the planner. Plain notes work as in
any notes app. Code and Orca patches are kept exactly as pasted. Everything stays on this computer.

The colours are those of Luftlinie, with five other sets in setup (*mono* is greys only, there the marks differ by the line under the word). Links and selected text take the signal colour of the set or theme you choose. The rest of the look is described in [LOOK.md](LOOK.md); the writing surface owes its calm to
[Left](https://wiki.xxiivv.com/site/left.html) (sections in a side column, a footer of counts), the organisation to
Evernote (notebooks, tags, a search field over everything).

The whole of it, page by page with every key, is in the [manual (PDF)](docs/Flugschreiber%20Manual.pdf). In the app the menu **Help** has
the same in short, with a line to search it.

## Build

    ./build.sh            # build/Flugschreiber.app   (swiftc, no Xcode project)
    ./build.sh install    # and copy it to /Applications

macOS 11 or later, Apple silicon and Intel. Swift shell (`app/`), interface in plain HTML/CSS/JS (`web/`), no dependencies.

Windows and Linux: the same interface in a Tauri shell (`desktop/`, Rust). Ready packages (an installer for Windows, an
AppImage and a deb for Linux) are on the releases page. To build them yourself:

    cd desktop
    npx @tauri-apps/cli@2.13.0 build     # target/release/bundle

On Linux this needs `libwebkit2gtk-4.1-dev` and `librsvg2-dev`. Windows warns before the first start because the installer
is not signed: *More info*, then *Run anyway*.

### What is different on Windows and Linux

Where this manual says ⌘ press ctrl, where it says ⌥ press alt. A few things rest on parts that only a Mac has:

- Checking knows spelling in English, Dutch, French, Spanish, Portuguese, Swedish and Danish. There is no grammar from the
  system; the app's own rules for punctuation, repeated words and worn phrases are the same. The dictionaries are the
  work of others; each one's licence lies beside it in `desktop/dict`.
- Answers in words need a server such as LM Studio. Without one, asking still finds the passages and answers from the planner.
- The calendars of the system (and Google through them) and the Notes app can only be read on a Mac. *calendar file* in the
  planner makes a file that Google Calendar and others can import.
- Reminders come while the app is running, not when it is closed.
- German and Italian spelling is there on Linux when the system has their hunspell dictionaries.
- Finishing words, nearby words and the lens over kinds of words know English only.
- Old `.doc` and `.webarchive` files are named in an import but cannot be read. Pages, Keynote and Numbers files are read
  from the preview inside them, if they have one.
- Sections move with ctrl shift up and ctrl shift down.

## The pages

| | |
|---|---|
| **write** ⌘1 | side column (notebooks, applications, tags, patches), list with search, the note; ⌘I inspector, ⌘\\ focus |
| **planner** ⌘2 | the next deadline and the steps towards it; everything with a date as a timeline, a month, an agenda, and the sky |
| **board** ⌘3 | every application as a row: deadline, countdown, phase, documents, words |
| **dossier** ⌘4 | one application: its facts, its checklist, the note behind each document |
| **review** ⌘5 | the marks of the open note one by one, each with its corrections |
| **setup** ⌘6 | colours, type, reminders, what is checked, your dictionary, the assistant, your data |
| **organise** ⌘7 | your ordinary notes sorted into kinds, with a guess at what the short ones are |
| **ask** ⌘8 | a question in plain words, answered from your own notes and dates |

## Writing

- A line that starts with `#` is a section; sections are listed beside the text and can be moved up and down.
- A line that starts with `--` is a note to yourself: never counted, never copied, never exported.
- `- [ ]` is a box to tick (⌘↩). Lists continue by themselves.
- ⇧⌘F searches every note (words, `tag:name`); ⌘F finds and replaces in the open note; ⌘K goes to any note,
  application, template or command by a few of its letters.
- The footer always says words, characters, lines and reading time; select something and it counts the selection.
- A note can carry the **prompt** it answers and a **limit** (`300 w`, `1500 c`); the meter turns red when you are over.
- **Copy clean text** ⇧⌘C gives what goes into a form: no headings marks, no private lines.
- Versions: one is kept when you start editing after a pause, and whenever you ask (⌘S). Any of them can be put back.
- ⌘Z undoes one step at a time, also the corrections the app made.
- It reopens where you left it: the page, the notebook, the note, the cursor, the scroll position.

## Checking

Marks appear as you write (never on the word you are still typing): spelling and grammar from the Mac's own checker,
plus the app's rules: doubled words, a/an, its/it's, their/there, through/though, sentence capitals, spacing and
quotes, filler and hedging, worn application phrases, a word used three times in fifty, sentences that should be two.

- Rest the mouse on a mark: a menu with the corrections, *learn this word* and *ignore*. It stays while the mouse
  travels to it.
- ⌘. corrects the mark at the cursor from the keyboard. ⌘; checks the whole note. ⇧⌘; reviews one by one.
- In the review `z` undoes the last step and `⇧z` does it again: corrections, words you left, ignored or learned. ⌘Z and ⇧⌘Z do the same.
- **Correct spelling after** (setup) puts a misspelt word right by itself, that many seconds after you typed it. It is off at 0, as it comes.
  It only touches spelling, in words typed since the note was opened, in small letters, with one clearly nearest answer. It never
  changes a sentence.
- ⌘I **marks** ends with the history of corrections: which word became which, on what line, by itself or by you. *take back* reverses
  one of them, and a word you took back is not corrected by itself again.
- ⌘L is the lens: parts of speech in colour. ⇧⌘Y shows nearby words. ⇧⌘R reads the text back to you word by word.
- The words of the field (acousmatic, afrofuturism, multichannel, …) are known; your own are learned from what you
  import, and a slip in one of your own words is corrected to your word.
- The assistant (⌘I, *assist*) can tighten, shorten to the limit, read a text as a panel would, or answer a question about
  it. Who answers is described under [Who answers](#who-answers).

## Asking

Type a question into the line at the top of **ask**.

- *when is my next show?*, *what is due this month?*, *how many shows did i play last year?* are answered from the planner, at
  once and without a model.
- *what have i written about field recordings?* looks through every note. The answer is put together from the passages it
  found, and a number behind each sentence leads to the passage it comes from. When the notes do not say, it says so.
- A day typed there (*studio visit on friday at 3*) goes into the planner, a link is read as an open call.
- **Days in your notes** lists dates you once wrote down that are not in the planner. *add* puts one there, *not this*
  never shows it again.
- **On this day** shows what you wrote on this date in other years. What keeps coming back in your dreams stands there too.

It is a small model and it can misread. The passages under the answer are your own words; trust those.

In a note, ⌘I **related** lists the notes that speak of the same things, with the words they share. *Draft it from your earlier
texts* (in *assist*) writes a first version of an answer to a prompt out of texts you wrote before; names and figures that are
in none of them are listed so you can check them, and what it says about the place you apply to needs your eye. In the
dossier, **You and this call** shows which words of the call your texts already use, and which they never mention.

### Who answers

On a Mac with Apple Intelligence switched on (macOS 26 or later) it is the Mac's own model: nothing leaves the computer.
Setup can choose a server instead, for example a local LM Studio. The ask page and the
organiser never show a model a note with a code, a login or bank details in it. Dreams, work notes and passages about
health stay out of anything that goes to a server elsewhere, and before the first of it goes there the app asks. Without any model the search, the
planner's answers, the related notes and the sorting by rules still work.

## The organiser

**organise** reads your ordinary notes, never the applications, and sorts them into dreams, films, music, books, art, people,
places, things heard, ideas, lists, links, sound and patches, work and private. A note that is a list gets a guess for every line. Beside
each guess stands why, and whether it is sure.

- **Nothing moves by itself.** The sections are a view. *Put them in a notebook* moves the ticked notes, and only sure guesses are
  ticked to begin with. `z` takes it back until the app closes.
- A letter puts the chosen note into another section, and what you decide stays.
- Loose lines can be collected: they are copied into one note per kind (*Films, collected*), the notes they come from stay as
  they were.
- The bare name of a film or a musician says little by itself. The model can be asked about those, or **look names up** asks Wikidata;
  that sends the name to Wikidata and is off until you switch it on.
- Sections can be renamed, hidden and added.

## Applications

- **From a link**: paste the address of an open call into the line at the top of the planner, or press ⇧⌘L. The page is
  fetched and read, and what was found is laid out before anything is written: name, deadline with its time, fee,
  amount, length of the stay, what is asked for and how long it may be. Each field stands beside the sentence it came from and can
  be changed there. Then it is in the dossier, in the planner and in the reminders.
- **The same link again** compares: only what changed is shown, and only what you tick is changed.
- Some sites do not let a program read them. Then copy the text of the page and paste that instead, in the same place.
- Rolling calls have no deadline and are listed as rolling.
- Phases: idea, research, drafting, review, ready, sent, accepted, declined.
- Templates for the parts that keep being asked for: artist statement, bio, project description, project proposal,
  technical support needs, statement of interest, workshop proposal, residency goals, work sample descriptions,
  budget, timeline, cover letter, reference request.
- **Materials** is the notebook for what you reuse; anything in it can be inserted from ⌘K.

## The planner

The line at the top takes a link, a long text, or something like `show at X, 14 mar 8pm, providence`, `every tuesday`
or `12-20 june`. What it understood stands beside it while you type.

- **Left**: the days to the next deadline and the steps towards it (they are made from what the call asks for, counted
  back from the deadline, and can be ticked and moved), then what is late, today, this week, whom you are
  waiting to hear from, and what falls on the same days.
- The timeline goes from eight weeks down to half a day between two lines (`+` and `-`). Close by, the hours are marked and an entry stands at
  its time. A day in the month shows up to eight entries with their times; the month scrolls when its weeks need more height.
- **timeline** `1`, **month** `2`, **agenda** `3`, **sky** `4`. Drag an entry to another day; the arrow keys and ↩ do the rest,
  `n` makes a new one, `u` takes back the last change, `/` goes to the line at the top.
- **Reminders** come from the Mac 14, 7 and 2 days before a deadline and on the day, also when the window is closed. The days are in
  setup. A single event can have its own.
- **calendar file** writes everything as `.ics`; **copy cv lines** gives past shows, residencies and workshops as lines
  for a CV.
- **Shows from a web page** (⌘K, *Bring in shows from a web page*) reads the `<time datetime>` tags of your own page and adds what is
  not there yet. Doing it again adds only new ones. A show without a full date is listed and left out.

### Google Calendar

On the Mac the app uses the calendars the Mac already knows, so there is no key or password in it.

1. System Settings > Internet Accounts: add the Google account and switch Calendars on.
2. In the app, setup > calendar > *Google calendar*, and allow full access when the Mac asks.
3. Choose which calendars to show. Their events stand in the planner beside yours and can be changed or moved there.
4. To send as well, choose a calendar under *Send to* and switch on deadlines, steps or events. *Take back what was sent*
   removes exactly what the app put there.

It reads only until you choose a calendar to send to.

### The sky

When a planet turns retrograde it is in the planner by itself: as a bar in the timeline with its shadow dotted, as a
mark on the day in the month, as a quiet row in the agenda, and on the left what is retrograde now. The page **sky** has
the days to the next turn, a year of the zodiac with every planet as a line that thickens while it runs backwards, the
loop it draws, and which of your own dates fall into it. Point at the year and the row of planets shows that day.

The app works the positions out itself, without the internet, from the mean orbits published by JPL. The turning days
agree with published tables to a day; it is no ephemeris for the minute. Setup chooses the planets or switches
them off. They are never counted as dates of yours.

## Backup

- A copy of everything is made each day the app opens, and before every restore. Setup can also put each day's copy in a second
  folder, for example on another drive.
- **File > Back Up Notes Now** makes one now, versions included. **Save this notebook** in a notebook's menu writes that notebook as one file.
- **File > Restore…** opens a backup or a notebook file and shows what is in it, notebook by notebook, against what you
  have. *Add* brings back what is missing and puts a note that differs beside yours as a copy; *replace* takes the text
  of the backup and keeps yours as a version of its note.
  No restore deletes a note.

## Patches

Paste code or an Orca grid with nothing selected (⌘V), or into an empty note, and it is kept as a **patch**: exact
text, fixed columns, no wrapping, no checking, tabs are tabs. The footer gives characters, lines and the grid size.
⇧⌘P turns any note into a patch and back. Patches have their own list in the side column and export as they are
(`.orca` for a grid).

## Importing

- **File > Import a Folder of Documents…** reads PDF, Pages, Word, RTF, text, Markdown, HTML and code files. Printed
  submission forms (Submittable, SlideRoom) and mailed receipts (Fillout, Google Forms) are taken apart into one note
  per answer, with the question kept as the prompt; a folder of documents becomes one application; loose documents
  go to Materials together with the newest version of each kind of text.
- **File > Import from the Notes App** brings in the notes of the Mac's Notes app, folder by folder (the Mac asks
  once for permission). Locked notes are left alone. The Notes app itself is not changed.
- Importing again adds only what is new.
- `&quot` and the like, left in notes by an older import, are shown as the signs they stand for. ⌘K *Turn leftover codes into
  signs* does it in the note itself, after keeping a version.

## Where things are

`~/Library/Application Support/Flugschreiber` on the Mac, `%APPDATA%\Flugschreiber` on Windows, `~/.local/share/flugschreiber` on
Linux: `library.json` (notebooks, applications, settings, dictionary),
`notes/<id>.json`, `versions/`, and daily copies in `backups/`. Plain JSON; **Export everything** writes Markdown.

## Tests

    tests/run.sh           # node tests of the logic, then the real app on throw-away folders
    KEYS=1 tests/run.sh    # the same with real key presses and the real pointer (takes both for a few minutes)
    node desktop/selftest.mjs <program> <empty folder>   # the same tests in the Windows or Linux app
    tests/own.sh           # uses a copy of your own data folder the way you would (KEYS=1: by hand)

The app tests itself from the inside (`--selftest`): it types, clicks, hovers, restarts, and with `KEYS=1` it moves
the Mac's pointer along the paths a hand takes (across gaps, slowly, overshooting), presses every menu shortcut on the
real keyboard, scrolls with the wheel. `tests/own.sh` never opens your real notes, only a copy, and checks that after
all of it every note is exactly as it was.
