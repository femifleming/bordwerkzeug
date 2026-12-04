// Tongval Klanklab — Dutch sounds for English speakers. IPA follows standard Netherlands Dutch.
(function () {
const S = (window.SOUNDS = window.SOUNDS || []);

S.push({ id: 'g', sound: 'g / ch', ipa: 'ɣ ~ x (NL often χ)', name: 'the Dutch g and ch',
  desc: 'Not the g of "go". Raise the back of your tongue toward the soft palate (as for k) but do not close it: push air through the narrow gap so it rasps, like the ch in Scottish "loch". In the Netherlands g and ch sound the same and are usually voiceless and quite scratchy, even made further back at the uvula [χ]. In Belgium and the south (Limburg, Brabant) the "zachte g" is softer, voiced and further forward, more like a gentle hiss [ɣ˖].',
  tip: 'Say "k", then hold it open and let the air hiss. Never turn Dutch g into English g: "goed" is [χut], not "good". The only hard [g] is in loanwords (goal, gate) and in "zakdoek"-type clusters.',
  words: [ { nl: 'goed', en: 'good' }, { nl: 'gaan', en: 'to go' }, { nl: 'lachen', en: 'to laugh' }, { nl: 'acht', en: 'eight' },
    { nl: 'gezellig', en: 'cosy, convivial' }, { nl: 'Groningen', en: 'Groningen' }, { nl: 'nacht', en: 'night' }, { nl: 'graag', en: 'gladly' } ],
  pairs: [ ['goed', 'hoed'], ['graag', 'kraag'], ['lachen', 'laken'], ['gras', 'kras'] ],
});

S.push({ id: 'sch', sound: 'sch', ipa: 'sx', name: 's + ch',
  desc: 'sch is two sounds: an s immediately followed by the rasping ch [x]. It is never "sh" and never "sk". Glide straight from the s hiss into the throat hiss.',
  tip: 'Say "s" + "loch": s-ch-ool. Scheveningen is [ˈsxeːvənɪŋə]. Exception: at the end of a word (-isch) sch is just [s]: logisch [ˈloːɣis].',
  words: [ { nl: 'school', en: 'school' }, { nl: 'schip', en: 'ship' }, { nl: 'schoen', en: 'shoe' }, { nl: 'schaar', en: 'scissors' },
    { nl: 'schrijven', en: 'to write' }, { nl: 'Scheveningen', en: 'Scheveningen' }, { nl: 'logisch', en: 'logical' } ],
  pairs: [ ['schuur', 'zuur'], ['schaal', 'zaal'], ['schoon', 'zoon'], ['schat', 'zat'] ],
});

S.push({ id: 'r', sound: 'r', ipa: 'r ~ ʀ ~ ʁ ~ ɹ', name: 'the Dutch r (several flavours)',
  desc: 'Dutch has many r sounds and all are "correct". At the start of a syllable use a tap or trill with the tongue tip [r] (traditional, Flemish, rural) or a uvular r at the back [ʀ/ʁ] (Randstad, Rotterdam, many young speakers). After a vowel, many Netherlanders use the "Gooise r", a soft English-like [ɹ] — so "beter" can sound almost American.',
  tip: 'Pick one style for word-initial r (a quick tongue-tip tap is easiest for English speakers) and do not swallow it. Never drop a final r completely like British English: "bier" still has an r.',
  words: [ { nl: 'rood', en: 'red' }, { nl: 'radio', en: 'radio' }, { nl: 'regen', en: 'rain' }, { nl: 'Rotterdam', en: 'Rotterdam' },
    { nl: 'warm', en: 'warm' }, { nl: 'beter', en: 'better' }, { nl: 'kerk', en: 'church' } ],
  pairs: [ ['rood', 'lood'], ['rat', 'lat'], ['regen', 'legen'], ['bar', 'bal'] ],
});

S.push({ id: 'w', sound: 'w / v / f', ipa: 'ʋ / v~f / f', name: 'w, v and f',
  desc: 'Dutch w [ʋ] is not English w: there is no lip rounding. Touch your top teeth lightly to your lower lip and voice it softly, halfway between English v and w. After a vowel (nieuw, blauw) it softens to [w]. The v at the start of a word is often half-devoiced in the Netherlands, close to f; f is plain [f].',
  tip: 'For w: teeth on lip, no friction, no rounding — think "v" without the buzz. Keep v slightly softer and shorter than f.',
  words: [ { nl: 'water', en: 'water' }, { nl: 'wat', en: 'what' }, { nl: 'wij', en: 'we' }, { nl: 'zwart', en: 'black' },
    { nl: 'vier', en: 'four' }, { nl: 'vogel', en: 'bird' }, { nl: 'fiets', en: 'bicycle' } ],
  pairs: [ ['wet', 'vet'], ['wal', 'val'], ['vel', 'fel'], ['vee', 'fee'] ],
});

S.push({ id: 'aa', sound: 'aa vs a', ipa: 'aː / ɑ', name: 'long aa, short a',
  desc: 'aa [aː] is a long, open, bright "ah" with the mouth wide (like "father" but further forward). a [ɑ] is short and darker, from the back of the mouth, a bit like British "hot". Spelling: aa in closed syllables, single a in open syllables (maan → manen).',
  tip: 'Length and colour both matter: "man" (man) vs "maan" (moon). Make aa clearly longer and lighter.',
  words: [ { nl: 'maan', en: 'moon' }, { nl: 'straat', en: 'street' }, { nl: 'jaar', en: 'year' }, { nl: 'kat', en: 'cat' },
    { nl: 'stad', en: 'city' }, { nl: 'water', en: 'water' }, { nl: 'bas', en: 'bass' } ],
  pairs: [ ['man', 'maan'], ['tak', 'taak'], ['bal', 'baal'], ['rat', 'raat'] ],
});

S.push({ id: 'ee', sound: 'ee vs e', ipa: 'eː / ɛ', name: 'long ee, short e',
  desc: 'ee [eː] is a long, closed "ay", slightly gliding in the Netherlands (like English "say" but tenser and less of a glide). e [ɛ] is short like English "bed". Before r, ee opens up: "meer" is [meːr], almost "mare".',
  tip: 'Smile a bit for ee. "Ik ben" (I am) vs "been" (leg) — a classic pair.',
  words: [ { nl: 'twee', en: 'two' }, { nl: 'zee', en: 'sea' }, { nl: 'heet', en: 'hot; is called' }, { nl: 'met', en: 'with' },
    { nl: 'bed', en: 'bed' }, { nl: 'snel', en: 'fast' }, { nl: 'meer', en: 'more; lake' } ],
  pairs: [ ['ben', 'been'], ['wet', 'weet'], ['vel', 'veel'], ['men', 'meen'] ],
});

S.push({ id: 'oo', sound: 'oo vs o', ipa: 'oː / ɔ', name: 'long oo, short o',
  desc: 'oo [oː] is a long, rounded "oh" with a slight glide in NL (like English "go" but rounder and steadier). o [ɔ] is short and open, like British "lot". Before r, oo opens up: "door".',
  tip: 'Round your lips more than you think for oo. "Zon" (sun) vs "zoon" (son) — opposite of English spelling!',
  words: [ { nl: 'rood', en: 'red' }, { nl: 'boom', en: 'tree' }, { nl: 'school', en: 'school' }, { nl: 'pot', en: 'pot' },
    { nl: 'zon', en: 'sun' }, { nl: 'bos', en: 'forest' }, { nl: 'door', en: 'through' } ],
  pairs: [ ['bom', 'boom'], ['pot', 'poot'], ['zon', 'zoon'], ['kok', 'kook'] ],
});

S.push({ id: 'uu', sound: 'uu / u', ipa: 'y / ʏ', name: 'uu and u — the front rounded vowels',
  desc: 'uu [y] is "ee" with tightly rounded lips: say "ee", keep the tongue still, and push your lips into a small round "oo" shape (French "tu", German "ü"). It is short, but long before r (muur). Short u [ʏ] is more relaxed and lower: like the vowel in "put" said with rounded lips, slightly toward "uh".',
  tip: 'The big trap is confusing uu with oe [u]. uu = tongue FORWARD, oe = tongue BACK. Practise muur/moer until they feel different in your mouth.',
  words: [ { nl: 'uur', en: 'hour' }, { nl: 'muur', en: 'wall' }, { nl: 'nu', en: 'now' }, { nl: 'minuut', en: 'minute' },
    { nl: 'bus', en: 'bus' }, { nl: 'stuk', en: 'piece' }, { nl: 'kunnen', en: 'can' } ],
  pairs: [ ['muur', 'moer'], ['vuur', 'voer'], ['buur', 'boer'], ['duur', 'doer'] ],
});

S.push({ id: 'eu', sound: 'eu', ipa: 'øː', name: 'the eu vowel',
  desc: 'eu [øː] is ee with rounded lips: say "ay" (ee), freeze the tongue, round the lips into a loose "o". It does not exist in English; it sounds a bit like the "ur" in British "nurse" said with pouted lips and no r. Before r it is longer and more open (deur).',
  tip: 'Think French "deux". Do not say "you": "leuk" is not "luke". Contrast with oo: deur vs door.',
  words: [ { nl: 'leuk', en: 'fun, nice' }, { nl: 'neus', en: 'nose' }, { nl: 'deur', en: 'door' }, { nl: 'keuken', en: 'kitchen' },
    { nl: 'sleutel', en: 'key' }, { nl: 'kleur', en: 'colour' }, { nl: 'reus', en: 'giant' } ],
  pairs: [ ['deur', 'door'], ['heup', 'hoop'], ['beuk', 'boek'], ['keuken', 'koken'] ],
});

S.push({ id: 'ui', sound: 'ui', ipa: 'œy', name: 'the famous ui',
  desc: 'ui [œy] is a diphthong that starts with an open rounded vowel (like the "u" in "cup" said with rounded lips) and glides toward uu [y]. Mouth starts half-open and rounded, then closes and stays rounded. It is not "oy", "ow" or "wee".',
  tip: 'Say "uh" with pouted lips, then slide to "uu". Mnemonic: Amsterdammers say "huis" like a Cockney "house" through a pout. "Ui" on its own means onion.',
  words: [ { nl: 'huis', en: 'house' }, { nl: 'uit', en: 'out' }, { nl: 'muis', en: 'mouse' }, { nl: 'buiten', en: 'outside' },
    { nl: 'tuin', en: 'garden' }, { nl: 'fluiten', en: 'to whistle' }, { nl: 'ui', en: 'onion' } ],
  pairs: [ ['huis', 'hoes'], ['ruim', 'rijm'], ['buik', 'boek'], ['muis', 'mees'] ],
});

S.push({ id: 'ij', sound: 'ij / ei', ipa: 'ɛi', name: 'ij and ei (same sound)',
  desc: 'ij and ei are spelled differently but pronounced the same: [ɛi], starting from the e of "bed" and gliding to "ee". In standard NL it is closer to English "eh-ee" than to "eye"; in Amsterdam and in the Polder Dutch of many younger speakers it opens toward [ai] ("eye"). Spell it ij or ei only by memory (lange ij vs korte ei).',
  tip: 'Start from "e" in "bed", not "a" in "father". "Mijn" ≈ "mehn-ee" squeezed into one beat. In unstressed words (mijn, zijn, wij) it often weakens to [ə]: "m\'n", "z\'n".',
  words: [ { nl: 'mijn', en: 'my' }, { nl: 'wijn', en: 'wine' }, { nl: 'klein', en: 'small' }, { nl: 'trein', en: 'train' },
    { nl: 'ijs', en: 'ice; ice cream' }, { nl: 'rijden', en: 'to ride, drive' }, { nl: 'tijd', en: 'time' } ],
  pairs: [ ['mijn', 'meen'], ['lijk', 'leek'], ['rijm', 'ruim'], ['bijt', 'buit'] ],
});

S.push({ id: 'ou', sound: 'ou / au', ipa: 'ʌu', name: 'ou and au (same sound)',
  desc: 'ou and au are both [ʌu]: start with an open, slightly rounded "aw/uh" and glide to "oo". Close to English "out" but starting further back and rounder. Spelling is by memory: oud, koud, hout vs blauw, saus, gauw.',
  tip: 'Do not confuse with ui: "oud" (old) vs "uit" (out). ou opens toward the back, ui stays forward and rounded.',
  words: [ { nl: 'oud', en: 'old' }, { nl: 'koud', en: 'cold' }, { nl: 'hout', en: 'wood' }, { nl: 'blauw', en: 'blue' },
    { nl: 'vrouw', en: 'woman' }, { nl: 'saus', en: 'sauce' }, { nl: 'gauw', en: 'soon, quickly' } ],
  pairs: [ ['oud', 'uit'], ['koud', 'kuit'], ['hout', 'huid'], ['zout', 'zuid'] ],
});

S.push({ id: 'oe', sound: 'oe', ipa: 'u', name: 'oe = "oo"',
  desc: 'oe is a pure [u] like English "food", but shorter and with tighter lip rounding and no glide toward "w". Before r it becomes long: boer [buːr].',
  tip: 'Spelling trap: Dutch oo is "oh", Dutch oe is "oo". "Boek" (book) sounds like English "book" with a "food" vowel.',
  words: [ { nl: 'goed', en: 'good' }, { nl: 'boek', en: 'book' }, { nl: 'moe', en: 'tired' }, { nl: 'zoet', en: 'sweet' },
    { nl: 'voet', en: 'foot' }, { nl: 'roepen', en: 'to call, shout' }, { nl: 'boer', en: 'farmer' } ],
  pairs: [ ['moet', 'moot'], ['boer', 'boor'], ['koel', 'kool'], ['voer', 'voor'] ],
});

S.push({ id: 'ie', sound: 'ie vs i', ipa: 'i / ɪ', name: 'ie and short i',
  desc: 'ie [i] is English "ee" but short and tense, no glide; long only before r (bier). Short i [ɪ] is like English "bit". Dutch keeps ie short even though it is spelled with two letters.',
  tip: 'Smile hard for ie, relax for i. "Vis" (fish) vs "vies" (dirty) — you want to get this one right in a restaurant.',
  words: [ { nl: 'niet', en: 'not' }, { nl: 'fiets', en: 'bicycle' }, { nl: 'bier', en: 'beer' }, { nl: 'lief', en: 'sweet, kind' },
    { nl: 'wit', en: 'white' }, { nl: 'vis', en: 'fish' }, { nl: 'ik', en: 'I' } ],
  pairs: [ ['vis', 'vies'], ['lid', 'lied'], ['wit', 'wiet'], ['zit', 'ziet'] ],
});

S.push({ id: 'schwa', sound: 'e (unstressed), -en', ipa: 'ə', name: 'the schwa and the vanishing -n',
  desc: 'Unstressed e is a relaxed "uh" [ə], like the a in "about". This includes de [də], het [ət], je, me, te, the ge- of participles and the -e of adjectives. Plural and infinitive endings -en are pronounced [ə] by most Netherlanders: maken = "maakuh", lopen = "lopuh". The n only comes back in careful speech, in the north-east, and in Flanders. The ij in unstressed "mijn/zijn" and the e in "een" also reduce to schwa.',
  tip: 'Do not pronounce every written vowel fully — reducing is what makes you sound fluent. "Het is een" ≈ "uh-tis-un".',
  words: [ { nl: 'de', en: 'the' }, { nl: 'maken', en: 'to make' }, { nl: 'lopen', en: 'to walk' }, { nl: 'gelukkig', en: 'happy; luckily' },
    { nl: 'mensen', en: 'people' }, { nl: 'een', en: 'a, an' }, { nl: 'goede', en: 'good (adj.)' } ],
  pairs: [ ['de', 'die'], ['me', 'mee'], ['te', 'thee'], ['je', 'jij'] ],
});

S.push({ id: 'devoice', sound: 'final -d / -b', ipa: 'd→t, b→p', name: 'final devoicing',
  desc: 'At the end of a word, Dutch b, d, v, z and g are always pronounced voiceless: hond [ɦɔnt], web [ʋɛp], goed [χut]. The spelling keeps the d or b because it comes back when a vowel follows: honden [ˈɦɔndə], webben. So "hard" (hard) and "hart" (heart) sound identical.',
  tip: 'English speakers buzz final d; Dutch does not. End "goed", "bed", "hond" with a crisp t. Listen for the voiced d returning in the plural.',
  words: [ { nl: 'hond', en: 'dog' }, { nl: 'goed', en: 'good' }, { nl: 'bed', en: 'bed' }, { nl: 'web', en: 'web' },
    { nl: 'stad', en: 'city' }, { nl: 'tijd', en: 'time' }, { nl: 'held', en: 'hero' } ],
  pairs: [ ['hond', 'honden'], ['bad', 'baden'], ['web', 'webben'], ['goed', 'goede'] ],
});

S.push({ id: 'tje', sound: '-tje / -sje', ipa: 'cə / ʃə', name: 'diminutives: -tje, -je, -sje',
  desc: 'The diminutive ending -tje is pronounced [cə] — a t and j fused into one sound, like "ch" in "church" but lighter and made with the middle of the tongue ("tyuh"). -je after most consonants is [jə] ("yuh"). After s, -je fuses to [ʃə]: meisje = "maysh-uh", huisje = "hoysh-uh". The same sj sound appears in loanwords like "sjaal" (scarf).',
  tip: 'Diminutives are everywhere: een biertje, een momentje, even een rondje. Get -tje soft, not a hard English "ch".',
  words: [ { nl: 'meisje', en: 'girl' }, { nl: 'biertje', en: 'a (small) beer' }, { nl: 'huisje', en: 'little house' },
    { nl: 'katje', en: 'kitten' }, { nl: 'tasje', en: 'little bag' }, { nl: 'sjaal', en: 'scarf' }, { nl: 'broodje', en: 'bread roll' } ],
  pairs: [ ['kat', 'katje'], ['huis', 'huisje'], ['tas', 'tasje'], ['bier', 'biertje'] ],
});

})();
