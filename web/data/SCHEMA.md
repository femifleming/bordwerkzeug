# Tongval content schema

Each data file is plain JS loaded by <script> (no modules). Units push onto window.COURSE.

```js
(window.COURSE = window.COURSE || []).push({
  id: 'u07', n: 7, blok: 2, level: 'A1',
  title: 'Elke dag',                 // Dutch title
  en: 'Every day',                   // English subtitle
  intro: 'One or two sentences, English, framing the unit (fun, on-theme).',
  words: [                           // 14–18 items. Nouns WITH article (de/het). Verbs as infinitive.
    { nl: 'de wekker', en: 'alarm clock' },
    { nl: 'opstaan', en: 'to get up', note: 'separable: ik sta op' },  // note optional, short
  ],
  sentences: [                       // 8–10 items, using mostly this + earlier units' words.
    { nl: 'Ik sta om zeven uur op.', en: 'I get up at seven.' },
    { nl: 'Morgen werk ik thuis.', en: 'Tomorrow I work at home.', alt: ['Ik werk morgen thuis.'] },
  ],                                 // alt = other correct word orders (optional). Keep sentences 3–12 words.
  grammar: {
    title: 'Present tense',
    body: [ 'Paragraph strings. **bold** allowed. Explain clearly for an English speaker.' ],
    table: [ ['ik', 'werk'], ['jij', 'werkt'] ],   // optional, first row is NOT a header
    // cells are Dutch and are spoken when clicked. English inside a cell goes in {braces}: it is shown (grey)
    // but never spoken: ['ik mag', '{I may}'], ['gewerkt {(k in kofschip)}']. A cell that is all braces is not clickable.
  },
  dialog: [                          // 6–10 lines, two speakers A and B (two different TTS voices)
    { s: 'A', nl: 'Hoe laat sta jij op?', en: 'What time do you get up?' },
    { s: 'B', nl: 'Meestal om acht uur.', en: 'Usually at eight.' },
  ],
  culture: 'Optional 1–3 sentence fun fact (Dutch music/design/culture), English.',
});
```

Stories (data/stories.js) push onto window.STORIES:
```js
(window.STORIES = window.STORIES || []).push({
  id: 's01', title: 'De eerste beat', level: 'A1', after: 6,  // unlocked after finishing unit 6
  en: 'The first beat',
  lines: [ { nl: 'Sanne woont in Rotterdam.', en: 'Sanne lives in Rotterdam.' } ],  // 10–20 lines
  gloss: { woont: 'lives', zolder: 'attic' },   // lowercase surface forms -> English, for tap-to-translate
});
```

Sounds (data/sounds.js) push onto window.SOUNDS:
```js
(window.SOUNDS = window.SOUNDS || []).push({
  id: 'ui', sound: 'ui', ipa: 'œy', name: 'the "ui" diphthong',
  desc: 'How to make it (mouth/tongue), English.', tip: 'Common mistake / mnemonic.',
  words: [ { nl: 'huis', en: 'house' } ],             // 5–8
  pairs: [ ['huis', 'hoes'], ['muis', 'mees'] ],       // minimal pairs (real Dutch words), 3–5
});
```

Rules: real, natural, correct standard Netherlands Dutch (not Flemish unless stated). No personal names of the user.
Punctuation: normal sentence punctuation; no quotes inside nl strings; apostrophes OK ('s avonds).
Flavour: learner is an electronic musician / DSP + modular synth + plug-in developer, DJ (microhouse, minimal,
techno), RISD design student (typography, De Stijl, Wim Crouwel), keeps a dream journal, likes esolangs/Orca.
Weave this in naturally (Dekmantel, ADE, De School, Rotterdam gabber, STEIM, Sonology in Den Haag, Philips
Natlab, Dick Raaijmakers, Crouwel, Mondriaan, Rietveld, Escher, cycling in rain, stroopwafels) but keep
everyday-life usefulness first: you must be able to live in NL after finishing.

## Curriculum (42 units, 7 blokken)
Blok 1 Klank (A0): 1 Hallo! (greetings, zijn) · 2 Wie ben jij? (pronouns, komen uit, countries) ·
 3 Getallen (0–20, hebben, age) · 4 Koffie en stroopwafels (ordering, mag ik, een) ·
 5 Mijn studio (objects, de/het, dit/dat/deze/die, plurals) · 6 Kleuren en vormen (colours, adjective -e)
Blok 2 Ritme (A1): 7 Elke dag (present tense regular, spelling open/closed syllables) ·
 8 Tijd en tempo (clock incl. half acht, days, 20–100, BPM) · 9 Familie en vrienden (possessives) ·
 10 De stad (directions, prepositions, er is/zijn) · 11 Op de fiets (kunnen/willen/moeten + inf at end) ·
 12 Eten en markt (food, prices, graag, niet vs geen)
Blok 3 Groove (A1–A2): 13 Muziek maken (V2 inversion) · 14 Het weer (weather, seasons) ·
 15 Uitgaan (clubs/ADE, separable verbs) · 16 Vragen stellen (question words, particles toch/even/maar/eigenlijk) ·
 17 Lichaam en dokter (body, pijn, reflexive zich voelen) · 18 Wonen (house, diminutives)
Blok 4 Modulatie (A2): 19 Gisteren (perfect with hebben, 't kofschip) · 20 Reizen (perfect with zijn, NS/OV) ·
 21 Vroeger (imperfect) · 22 Werk en studie (omdat/want, subordinate verb-final) ·
 23 Vergelijken (comparatives/superlatives) · 24 Dromen (dream vocab, dat-clauses, als)
Blok 5 Feedback (A2–B1): 25 Plannen (gaan + inf, zullen, appointments) · 26 Ontwerp (design/typography, relative die/dat) ·
 27 Gevoelens (emotions, er + preposition: erover/ermee) · 28 Water en wind (polders/dijken, passive worden) ·
 29 Media (phone/internet, the uses of er) · 30 Meningen (ik vind dat, hoewel/terwijl, agreeing/disagreeing)
Blok 6 Resonantie (B1): 31 Geschiedenis van geluid (Natlab/STEIM/Sonology, past perfect) ·
 32 Stel je voor (zou + inf, conditionals) · 33 Regels en advies (imperative, hoeven niet te) ·
 34 Uitdrukkingen (idioms, om te + inf) · 35 Nederland en Vlaanderen (regional/Flemish, gezellig, indirect speech) ·
 36 Het grote gesprek (connectors, telling your story, review)
Blok 7 Live (B1, units_4.js — Amsterdam after dark, added 2026-11-19 for the move): 37 In de kroeg (ordering, rounds, zullen we / laten we / zin hebben in) ·
 38 De scene (line-ups, guest lists, al eens / nog nooit) · 39 Over je muziek (aan het + inf, bezig met, wat voor) ·
 40 Kunst en installatie (waarmee / waarin / waar ... over) · 41 Hoe werkt het? (door te, zodat, als ... dan) ·
 42 Na het feest (goodbyes, spoken shortcuts ff 'k m'n, ervandoor gaan, afspreken)
Spoken text: '/' is read as a pause (Speech.speak), so 'dit / dat' is said as 'dit, dat'.
