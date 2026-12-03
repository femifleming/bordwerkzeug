# The look (Luftlinie)

Every app in this suite wears the look of Luftlinie. This page is the brief; `reference/` holds the proof:
screenshots of Luftlinie (the plug-in) and Flugschreiber (the notes app), the JUCE source of the look
(`reference/luftlinie-Theme.h`, `reference/luftlinie-Controls.h`) and its web source (`reference/flugschreiber-app.css`).
Fonts are in `fonts/` (Inter, IBM Plex Mono; both OFL).

## Ten rules

1. **Three flat fields and one orange.** Dark is the default.

   | | dark | light |
   |---|---|---|
   | field A (main: side columns, panels) | `#252321` | `#b5aea9` |
   | field B (second: lists, boards) | `#1a1917` | `#d3cec6` |
   | field C (deepest: header, footer, where the work happens) | `#0d0d0c` | `#edeae2` |
   | ink (type) | `#e9e5dc` | `#131311` |
   | dim (secondary type) | `#716c66` | `#7a746f` |
   | dim ink (column heads, labels) | `#8e8982` | `#5c5854` |
   | hairline | ink at 13 % | ink at 16 % |
   | orange (the one accent) | `#f2a71d` | `#f2a71d` |
   | type on orange | `#131311` | `#131311` |

   The header and footer strips stay near-black (`#0d0d0c`, type `#e9e5dc`) in both themes.
2. **No borders, no shadows, no gradients, no rounded panels.** Areas are told apart by their field colour and by
   hairlines (1 px, ink at 13 %). The only rounded things are small tags/pills (radius 3 px) and the page counter.
3. **Nothing slanted or rotated.** Everything is rectangular and sits on the pixel grid.
4. **Two typefaces.** Inter (regular, medium) for names, headlines and sentences. IBM Plex Mono (light, regular,
   medium) for every number, unit, code, column head, label, shortcut and status. Labels and column heads are small
   (9 to 11 px), lower case, in dim ink, letter-spaced a little. Big numbers are Plex Mono Light.
5. **Orange means "this one".** The selected tab is a solid orange block with dark type; the selected row has a 3 px
   orange bar on its left; a hovered action row turns orange. Orange is never decoration. A second colour appears
   only where data needs it (a warning red `#e5484d`, kinds of things in a legend).
6. **Rows, not buttons.** An action is a row: name left (Inter), value or shortcut right (Plex Mono, dim).
   No button chrome. Toggles are a word that changes (`on` / `off`) or a small filled/empty square.
7. **A header strip** (app name in Inter 20 px on the left, page tabs in Plex Mono, status and a `2/5` page counter
   on the right) **and a footer strip** (path or context left, counts in the middle, version or position right).
8. **Tables are boards.** Departure-board rows in Plex Mono, big (18 to 22 px), with small lower-case column heads.
   Progress is a row of small squares, not a bar with rounded ends; meters are thin flat bars.
9. **Motion is mechanical and short.** Values that change flap through glyphs and settle left to right (about
   300 ms); headlines can type themselves in with a block cursor; a dotted orange measuring frame with a small tag
   glides to what the pointer is on. No bounces, no fades longer than 150 ms. Respect "reduce motion".
10. **Words are plain and lower case** in the interface chrome (`write  board  setup`, `new note`, `saved 18:00`).
    Sentences in content keep normal capitals.

## What a restyle may and may not touch

A restyle changes **only how the app looks and moves**. It must not change what the app does: no feature added or
removed, no control dropped, the same pages and the same order of things, the same keyboard shortcuts, the same files
on disk and the same formats, the same parameter ids and plug-in codes, the same command-line flags and tests.
Every existing test of the project must still pass afterwards.
