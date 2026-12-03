# Flugschreiber

A notes app for the Mac that is built around applying: residencies, grants, open calls, fellowships. It keeps your
notes, your thoughts and every application with its deadline, its documents and the texts you wrote for it, and it
reads over your shoulder for spelling, grammar and the worn phrases every jury has read a thousand times.

Plain notes work as in any notes app. Applications get a board and a dossier. Code and Orca patches are kept exactly
as pasted. Dark and light. Everything stays on this computer.

The look is that of [Luftlinie](https://github.com/femifleming/luftlinie); the writing surface owes its calm to
[Left](https://wiki.xxiivv.com/site/left.html) (sections in a side column, a footer of counts), the organisation to
Evernote (notebooks, tags, a search field over everything).

## Build

    ./build.sh            # build/Flugschreiber.app   (swiftc, no Xcode project)
    ./build.sh install    # and copy it to /Applications

macOS 14 or later. Swift shell (`app/`), interface in plain HTML/CSS/JS (`web/`), no dependencies.

## The pages

| | |
|---|---|
| **write** ⌘1 | side column (notebooks, applications, tags, patches), list with search, the note; ⌘I inspector, ⌘\\ focus |
| **board** ⌘2 | every application as a row: deadline, countdown, phase, documents, words |
| **dossier** ⌘3 | one application: its facts, its checklist, the note behind each document |
| **review** ⇧⌘; | the marks of the open note one by one, each with its corrections |
| **setup** ⌘, | theme, type, what is checked, your dictionary, the assistant, your data |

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
- ⌘L is the lens: parts of speech in colour. ⇧⌘Y shows nearby words. ⇧⌘R reads the text back to you word by word.
- The words of the field (acousmatic, afrofuturism, multichannel, …) are known; your own are learned from what you
  import, and a slip in one of your own words is corrected to your word.
- An optional assistant (any OpenAI-compatible endpoint, for example a local LM Studio) can tighten, shorten to the
  limit, or answer a question about the text. Off until you set it up; nothing leaves the computer otherwise.

## Applications

- **New application from call text**: paste an open call; the name, deadline, fee, amount, link and the list of
  required documents are read out of it. Each document becomes a note with its limit.
- Phases: idea, research, drafting, review, ready, sent, accepted, declined.
- Templates for the parts that keep being asked for: artist statement, bio, project description, project proposal,
  technical support needs, statement of interest, workshop proposal, residency goals, work sample descriptions,
  budget, timeline, cover letter, reference request.
- **Materials** is the notebook for what you reuse; anything in it can be inserted from ⌘K.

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

## Where things are

`~/Library/Application Support/Flugschreiber`: `library.json` (notebooks, applications, settings, dictionary),
`notes/<id>.json`, `versions/`, and a daily copy in `backups/`. Plain JSON; **Export everything** writes Markdown.

## Tests

    tests/run.sh           # unit tests of the text logic, then the real app four times on a throw-away folder
    KEYS=1 tests/run.sh    # the same with real key presses and the real pointer (takes both for a few minutes)
    tests/own.sh           # uses a copy of your own data folder the way you would (KEYS=1: by hand)

The app tests itself from the inside (`--selftest`): it types, clicks, hovers, restarts, and with `KEYS=1` it moves
the Mac's pointer along the paths a hand takes (across gaps, slowly, overshooting), presses every menu shortcut on the
real keyboard, scrolls with the wheel. `tests/own.sh` never opens your real notes, only a copy, and checks that after
all of it every note is exactly as it was.
