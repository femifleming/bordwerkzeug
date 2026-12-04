// Lesson 0 — how Dutch spelling maps to sound. For absolute beginners, before lesson 1.
window.LESSON0 = {
  title: 'Klanken en spelling',
  en: 'Sounds and spelling',
  intro: 'Dutch spelling is very regular: once you know which letters make which sound, you can read any word aloud — and write most words you hear. Three short parts, about 10 minutes each.',
  parts: [
    {
      id: 'klinkers', title: 'Klinkers', en: 'Vowels',
      intro: 'Dutch vowels come in short/long pairs. One letter is usually short, two letters are long.',
      cards: [
        { spell: 'a', ipa: 'ɑ', how: 'Short and dark, at the back of the mouth — like the **o** in American *hot*.', words: [['man', 'man'], ['kat', 'cat'], ['bal', 'ball']] },
        { spell: 'aa', ipa: 'aː', how: 'Long and bright, mouth wide open — like **a** in *father*, but further forward.', words: [['maan', 'moon'], ['naam', 'name'], ['kaas', 'cheese']] },
        { spell: 'e', ipa: 'ɛ', how: 'Short, like **e** in *bed*.', words: [['bed', 'bed'], ['pen', 'pen'], ['wet', 'law']] },
        { spell: 'ee', ipa: 'eː', how: 'Long, like **ay** in *day*, but tighter and with less glide.', words: [['been', 'leg'], ['twee', 'two'], ['zee', 'sea']] },
        { spell: 'i', ipa: 'ɪ', how: 'Short, like **i** in *bit*.', words: [['vis', 'fish'], ['kip', 'chicken'], ['dit', 'this']] },
        { spell: 'ie', ipa: 'i', how: 'Like **ee** in *see*, but short and tense. (Longer before r: *bier*.)', words: [['niet', 'not'], ['drie', 'three'], ['bier', 'beer']] },
        { spell: 'o', ipa: 'ɔ', how: 'Short and rounded, like **o** in British *pot*.', words: [['pot', 'pot'], ['bos', 'forest'], ['zon', 'sun']] },
        { spell: 'oo', ipa: 'oː', how: 'Long, like **o** in *go*, but with less glide at the end.', words: [['boot', 'boat'], ['rood', 'red'], ['zoon', 'son']] },
        { spell: 'u', ipa: 'ʏ', how: 'Short. No English twin: say **i** as in *bit*, then round your lips.', words: [['bus', 'bus'], ['dun', 'thin'], ['kus', 'kiss']] },
        { spell: 'uu', ipa: 'y', how: 'Say **ee** and round your lips tightly, as if whistling — like French *tu*.', words: [['muur', 'wall'], ['vuur', 'fire'], ['uur', 'hour']] },
        { spell: 'e', ipa: 'ə', label: 'e (zwak)', how: 'The weak **uh** of *about* (the schwa). Most unstressed e’s sound like this — *de* is “duh”.', words: [['de', 'the'], ['lopen', 'to walk'], ['maken', 'to make']] },
      ],
      rule: {
        title: 'The one-or-two-letters rule',
        body: [
          'In a **closed** syllable (it ends in a consonant) one vowel letter is short and two are long: **man** vs **maan**, **bos** vs **boos**.',
          'In an **open** syllable (it ends in the vowel) one letter is already long. So the plural of *maan* is **ma-nen**, and of *boot* it is **bo-ten**: only one a or o needed.',
          'To keep a short vowel short in the plural, Dutch **doubles the consonant**: *man* → **man-nen**, *bus* → **bus-sen**. You will see this everywhere — now you know why.',
        ],
        examples: [['maan', 'manen'], ['man', 'mannen'], ['boot', 'boten'], ['bus', 'bussen']],
      },
      pairs: [['man', 'maan'], ['bal', 'baal'], ['pen', 'peen'], ['wet', 'weet'], ['vis', 'vies'], ['pot', 'poot'], ['bos', 'boos'], ['zon', 'zoon'], ['dun', 'duun'], ['buur', 'boer'], ['vuur', 'voer']],
    },
    {
      id: 'tweeklanken', title: 'Tweeklanken', en: 'Diphthongs and special vowels',
      intro: 'These are the sounds that make Dutch sound Dutch. Several of them have no English equivalent — take your time.',
      cards: [
        { spell: 'ij / ei', ipa: 'ɛi', how: 'Start at **e** of *bed*, glide towards **ee**. Close to *ay* in *day*, not to *eye*. **ij** and **ei** sound exactly the same.', words: [['ijs', 'ice cream'], ['wijn', 'wine'], ['klein', 'small'], ['trein', 'train']] },
        { spell: 'ui', ipa: 'œy', how: 'No English twin. Round your lips, say **uh**, and glide to a rounded **ee**. Not *ow*, not *oy*.', words: [['huis', 'house'], ['uit', 'out'], ['tuin', 'garden']] },
        { spell: 'ou / au', ipa: 'ʌu', how: 'Like **ow** in *how*, starting with rounder lips. **ou** and **au** sound the same.', words: [['oud', 'old'], ['koud', 'cold'], ['blauw', 'blue']] },
        { spell: 'eu', ipa: 'øː', how: 'Say **ay** (as in *day*) and round your lips — like French *peu*. No r in it.', words: [['neus', 'nose'], ['deur', 'door'], ['leuk', 'fun, nice']] },
        { spell: 'oe', ipa: 'u', how: 'Like **oo** in *food*, a bit shorter. It is one sound, not “o-e”.', words: [['boek', 'book'], ['goed', 'good'], ['moe', 'tired']] },
      ],
      rule: {
        title: 'Same sound, two spellings',
        body: [
          '**ij** and **ei** are pronounced identically; so are **ou** and **au**. The spelling is history, so you simply learn it per word (*wijn*, *klein*; *koud*, *blauw*).',
          'Dutch people call **ij** the *lange ij* (long ij) and **ei** the *korte ei* (short ei) when they spell a word out loud — even though they sound the same.',
          'Watch out for false friends from English: **oe** is never “oh”, **eu** is never “you”, and **ui** is never “we”.',
        ],
        examples: [['wijn', 'klein'], ['koud', 'blauw'], ['boek', 'beuk'], ['huis', 'hijs']],
      },
      pairs: [['huis', 'hijs'], ['ruim', 'rijm'], ['kous', 'kuis'], ['zout', 'zoet'], ['beuk', 'boek'], ['boer', 'boor'], ['mijn', 'meen'], ['lijn', 'leen']],
    },
    {
      id: 'medeklinkers', title: 'Medeklinkers en klemtoon', en: 'Consonants and stress',
      intro: 'Most consonants are like English. These are the ones that are not — plus where to put the stress.',
      cards: [
        { spell: 'g / ch', ipa: 'x', how: 'A rasp at the back of the throat, like **ch** in Scottish *loch*. In the Netherlands **g** and **ch** sound the same. Never the *g* of *go*.', words: [['goed', 'good'], ['gaan', 'to go'], ['acht', 'eight'], ['lachen', 'to laugh']] },
        { spell: 'sch', ipa: 'sx', how: '**s** followed by that throaty **ch**: *school* is s-chool. (At the end of a word, -isch is just “ies”: *logisch*.)', words: [['school', 'school'], ['schrijven', 'to write'], ['schip', 'ship']] },
        { spell: 'w', ipa: 'ʋ', how: 'Rest your top teeth lightly on your lower lip, as for *v*, but softer. No lip rounding like English *w*.', words: [['wat', 'what'], ['water', 'water'], ['wit', 'white']] },
        { spell: 'v', ipa: 'v', how: 'Like English **v**, but in the Netherlands often so soft it sounds almost like **f**.', words: [['vis', 'fish'], ['vijf', 'five'], ['vader', 'father']] },
        { spell: 'j', ipa: 'j', how: 'Like English **y** in *yes*. Never the *j* of *jam*.', words: [['ja', 'yes'], ['jij', 'you'], ['jaar', 'year']] },
        { spell: 'r', ipa: 'r', how: 'Rolled with the tongue tip, or in the throat (like French). At the end of a word many Dutch people use an English-like r. Any of these is fine.', words: [['rood', 'red'], ['groot', 'big'], ['maar', 'but']] },
        { spell: '-d / -b', label: '-d  -b', ipa: 't / p', how: 'At the end of a word **d** sounds like **t** and **b** like **p**: *hond* is “hont”. In the plural the d comes back: *honden*.', words: [['hond', 'dog'], ['bed', 'bed'], ['web', 'web']] },
        { spell: '-en', ipa: 'ə', how: 'The ending **-en** is usually just **uh**; the n is dropped in normal speech: *maken* is “mah-kuh”.', words: [['lopen', 'to walk'], ['maken', 'to make'], ['eten', 'to eat']] },
      ],
      rule: {
        title: 'Where the stress goes',
        body: [
          'Most Dutch words are stressed on the **first syllable**: **MA**-ken, **WO**-nen, **WA**-ter.',
          'But the prefixes **be-, ge-, ver-, her-, ont-** are never stressed; the stress jumps to the next syllable: be-**TA**-len (to pay), ge-**ZOND** (healthy), ver-**GE**-ten (to forget).',
          'That’s it — you can now read Dutch out loud. Lesson 1 is waiting.',
        ],
        examples: [['maken', 'betalen'], ['wonen', 'gezond'], ['water', 'vergeten']],
      },
      pairs: [['goud', 'koud'], ['gast', 'kast'], ['wol', 'vol'], ['wind', 'vind'], ['wee', 'vee'], ['hond', 'honden']],
    },
  ],
};
