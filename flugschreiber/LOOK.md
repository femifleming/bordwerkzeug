# The look: instrument

One ground, hairlines and one signal colour. The page is a measuring device and the text is what it measures. The
variables and shared classes are at the top of `web/css/app.css`; the motion is in `web/js/ui/fx.js`.

## Colours

`settings.scheme` picks the colours, `settings.theme` dark or light. The body carries both as `data-scheme` and
`data-theme`. A scheme is a block of values and nothing else: layout, type, brackets and motion are the same in all of
them, and no rule asks which one is on.

- **flight**, the default: the warm greys and the orange of the first version, shared with Luftlinie.
- **ink**: black, white and grey hairlines.
- **sand**: beige, black and a strong orange.
- **cobalt**: deep blue with yellow.
- **signal**: near-black with red. Red is the signal here, so late is amber.

A new scheme needs a dark and a light block in `app.css` and a line in `SCHEMES` (`state.js`). The hues of the
proofreading marks fit themselves to its ground.

## Rules

- **Only variables.** No fixed colour outside those blocks.
- **Grounds.** `--a` is the page, `--b` a field on it, `--c` the chosen row or a place to type.
- **Lines.** 1 px: `--line` inside a thing, `--line2` between things. 3 px of ink marks a choice and tops a dialog.
- **Module.** `--mod` is 102 px. The sidebar is two, the list and the inspector three, a tab one.
- **Ticks** only where they measure something, as in the planner's timeline. None in the header or the footer.
- **Type.** Inter for words, IBM Plex Mono for figures and data, bold Arial at 9 to 11 px in lower case for labels.
  Times New Roman is only a choice for the writing itself. Anything to be read is 11 px or more.
- **One huge thing a page.** The days left on the board and in the dossier, the marked word in review.
  The writing page has none: there the text comes first.
- **Corners.** Brackets of ink (`.corner`) go on the one key thing: the open note, the next deadline.
- **Hover inverts.** Ink becomes ground. In a list driven by keys the inverted row is the one return takes, and the
  pointer only tints.
- **One signal.** `--orange` means next, now or here: the playhead, the caret, the coming deadline. As type it is
  `--signal`, which is darker on a light ground. `--red` means late or over the limit.
- **Colour is meaning.** The other hues in `HUES` (`state.js`) stand for kinds of marks and parts of speech.
  A pill always names its colour in words.
- **Contrast.** 4.5 to 1 or better for all type, on its own tint too, in both themes. The hues move in lightness until they
  reach it; the values in a new scheme have to be checked.
- **Square.** No round corners, shadows, slants or decorative gradients. Hatching is in whole pixels.

## Motion

Short and mechanical, and it says what happened. A page is uncovered in blocks and its rows rise one after another;
bars grow; in review the letters of a word move to their new places, hollow while they are wrong. The crosshair
follows the pointer over tables, its lines held to row and column edges, and never over the writing.
The writing page itself arrives without motion.

Everything asks `motion()` first: the setup switch and the system's reduced motion setting turn it off. An inactive
window pauses it, and nothing runs on a page that is not shown.

## The writing surface

`#ta` (the caret and the keys) lies over `#mirror` (the coloured text). Both must inherit the same font, size, line
height and width from `#sheet`, or the marks drift from the words. Never style one without the other.

## Where it comes from

- The first version of this app and Luftlinie: the colours of flight, Inter and Plex.
- Ryoji Ikeda's site: tiny bold lower-case labels, the 102 px module, the 3 px rule.
- The web map: the black of ink, grey hairlines, corner brackets, hover that inverts, dashed wires, bars that grow.
- Three reference videos: words boxed in colour under small tags, letters that morph, a single lit word (the first);
  measuring frames, departure rows, the crosshair, stacked slabs with one orange block, the beige of sand
  (the second);
  narrow mono columns and bars in the margin (the third).
