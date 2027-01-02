// node tests/organise.test.mjs : the organiser's judgement on invented notes, and everything it does with a guess.
//   node tests/organise.test.mjs -v     also prints every note it got wrong
// All notes are made up: no real person, title, address, number or password is in here.
import * as O from '../web/js/core/organise.js';

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => { if (cond) pass++; else { fail++; console.log('FAIL', name, extra); } };
const eq = (name, a, b) => ok(name, JSON.stringify(a) === JSON.stringify(b), `\n   got  ${JSON.stringify(a)}\n   want ${JSON.stringify(b)}`);
const loud = process.argv.includes('-v');

// ---- the notes: section, text, title. 'unsorted' is the right answer for a bare name that nothing explains.
const NOTES = [
  // dreams, told in three languages, with and without the word
  ['dreams', 'i was in my old school but the hallways kept getting longer and then we found a pool in the attic. ada was there but she was also my aunt'],
  ['dreams', 'had a dream about a lift that only went sideways'],
  ['dreams', 'we were running through a wet field, suddenly the cows started talking in dutch and then i woke up'],
  ['dreams', 'dreamt i missed the ferry again. everybody on the quay was wearing my coat'],
  ['dreams', 'i am in a big house by the sea. there is a room full of clocks. a man without a face asks me for the time and then the floor turns into water'],
  ['dreams', 'ik was in een zwembad onder de stad, ineens was er geen water meer en toen liep ik naar huis zonder schoenen'],
  ['dreams', 'gedroomd dat ik kon vliegen maar alleen achteruit', '12-3'],
  ['dreams', 'ik heb vannacht gedroomd over een trein vol planten'],
  ['dreams', 'ich war in der alten schule und plötzlich waren alle fenster weg. dann ging ich durch eine tür und stand im wald'],
  ['dreams', 'hab geträumt dass meine zähne aus papier sind'],
  ['dreams', 'big hotel, endless stairs, someone following me. could not scream', 'dream 14 march'],
  ['dreams', 'the lake was purple and grandma was alive. she gave me a key made of bread', 'dream'],
  ['dreams', 'weird dream last night, i was playing a concert and all my cables were snakes'],
  ['dreams', 'i was drving a bus but the steering wheel was a pizza, then we were in lisbon and suddently it was snowing inside the bus'],
  ['dreams', 'nightmare: teeth falling out in the supermarket'],
  ['dreams', 'in my dream there was a second moon and nobody thought it was strange'],
  ['dreams', 'was back at my first apartment. the kitchen had turned into a theatre and my mother was selling the tickets. i knew it was her but she looked like a neighbour'],
  ['dreams', 'recurring dream again. the elevator, the red carpet, the man counting'],
  ['dreams', 'droom: grote vogel op het dak die mijn naam wist'],
  ['dreams', 'we are on a boat that is also a classroom. for some reason i have to give a speech about salt. then the walls start melting'],
  ['dreams', 'i woke up inside the dream and there was another me making coffee'],
  ['dreams', '3 may\ni was walking through a market where they only sold doors. behind each door was my old bedroom. then i could fly for a bit'],
  // not dreams
  ['films', 'the dream seller, dir. by someone from lisbon. watch this movie'],
  ['ideas', 'my dream project would be a choir of lifts, one per floor'],
  ['music', 'dream pop band from a small island, first album is the good one'],
  ['ideas', 'what if a synth could only play while you dream'],
  // films
  ['films', 'movie: the last lighthouse keeper'],
  ['films', 'watch the glass orchard (1974)'],
  ['films', 'documentary about people who collect fog'],
  ['films', 'The Paper Harbour directed by Ada Example'],
  ['films', 'to watch\nthe salt inspector\nseven quiet rooms\nthe goat that stayed'],
  ['films', 'film van die regisseuse uit gent over de zoutmijn'],
  ['films', 'serie: het huis aan de dijk, seizoen 2'],
  ['films', 'doku über die letzten glasbläser'],
  ['films', 'that horror movei with the elevator and the twins'],
  ['films', 'slow velvet, season 1 episode 4'],
  ['films', 'movies ada told me about:\n- a door in the wheat\n- the tin parade'],
  ['films', 'https://letterboxd.com/film/invented-title/'],
  ['films', 'great cinematography in the glass orchard, long shots of rain'],
  ['films', 'the actor from the tin parade is in a new series'],
  ['films', 'filme schauen: der stille aufzug, nordlicht 7'],
  // music
  ['music', 'the wet lamps, new album'],
  ['music', 'listen to the quiet tractors'],
  ['music', 'band that opened for the wet lamps, singer with the red accordion'],
  ['music', 'ada example - night ferry (live)'],
  ['music', 'song from the cafe: "turn the river off"'],
  ['music', 'musicians:\nada example\nthe wet lamps\norla venn'],
  ['music', 'https://invented-artist.bandcamp.com/album/night-ferry'],
  ['music', 'cassette label from a small village, only field recordings and choirs, good records'],
  ['music', 'japanese ambient 1983 lp with the blue cover'],
  ['music', 'muziek van die pianist uit het noorden'],
  ['music', 'liedje dat opa altijd zong over de schipper'],
  ['music', 'neue platte von den wet lamps, musik zum einschlafen'],
  ['music', 'composer who only wrote for three cellos'],
  ['music', 'shazam this: 0:42 of the mix, woman singing about salt'],
  ['music', 'drummer from tuesday, plays in a techno duo'],
  ['music', 'playlist for the train'],
  // books
  ['books', 'book: a short history of lamps'],
  ['books', 'read the salt letters by ada example'],
  ['books', 'novel about a man who repairs echoes'],
  ['books', 'poet from the north, collected poems, green cover'],
  ['books', 'p. 41 "the sea keeps its own minutes"'],
  ['books', 'boek over de geschiedenis van mist'],
  ['books', 'das buch über pilze das ada empfohlen hat'],
  ['books', 'to read:\nthe salt letters\non walking backwards\nthe grammar of rooms'],
  ['books', 'essay on boredom, university press, 2011'],
  ['books', 'https://www.goodreads.com/book/show/000-invented'],
  ['books', 'get from the library: atlas of invisible rivers'],
  ['books', 'author of the salt letters also wrote about bees'],
  ['books', 'chapter 3 is the best one, about silence in kitchens'],
  // art
  ['art', 'painter who only paints the backs of chairs'],
  ['art', 'exhibition at the old gasworks until june'],
  ['art', 'look up this artist, textile sculptures with wind'],
  ['art', 'tentoonstelling over licht in het oude pakhuis'],
  ['art', 'ausstellung in der alten post, skulpturen aus seife'],
  ['art', 'sculptor ada example, works with ice and copper'],
  ['art', 'video art from the 70s, woman counting backwards in a gallery'],
  ['art', 'photographer with the empty swimming pools'],
  ['art', 'artists\nada example\norla venn\nbram tull'],
  // people
  ['people', 'met a woman called ada at the ferry, she builds kites'],
  ['people', "bram, orla's brother, works at the harbour"],
  ['people', 'friend of ada, name is jonne, does lighting'],
  ['people', 'vriend van bram, heet joost, weet alles van kassen'],
  ['people', 'names from the party: ada, bram, orla'],
  ['people', 'reach out to orla venn about the bells'],
  ['people', 'freundin von ada, heisst marle, baut boote'],
  // places
  ['places', 'cafe with the blue door behind the station'],
  ['places', 'good ramen near the canal'],
  ['places', 'want to go to the island with the wooden lighthouse'],
  ['places', 'places to visit:\nnorderby\nthe salt museum\nlake orrin'],
  ['places', 'restaurant met de groene tafels, lekker eten'],
  ['places', 'kleine bäckerei in der nähe vom hafen, gut essen'],
  ['places', 'hot springs two hours north by train'],
  ['places', 'https://maps.app.goo.gl/invented000'],
  ['places', 'bookstore in norderby with a cat, open on sundays'],
  ['places', 'hidden beach past the second lighthouse'],
  // heard
  ['heard', 'you cannot be angry at a river'],
  ['heard', 'man on the bus said "i have never trusted a spoon"'],
  ['heard', 'overheard: if it rains we just call it a concert'],
  ['heard', '"nobody ever drowned in a map"'],
  ['heard', 'she said the moon is just a slow lamp'],
  ['heard', 'iemand zei: de zee is ook maar een kamer'],
  ['heard', 'aufgeschnappt: der regen hat heute frei'],
  ['heard', 'everything is a door if you are late enough'],
  ['heard', 'kid in the tram: why do birds not have elbows'],
  ['heard', 'grandpa always said measure twice, forget once'],
  ['heard', 'softly like a drawer closing'],
  ['heard', "it's not the noise it's the not noise"],
  ['heard', '- are you coming?\n- i was already here'],
  ['heard', 'alles wat zacht is wacht'],
  ['heard', 'the last person to leave takes the weather with them'],
  // ideas
  ['ideas', 'idea: a piece where the audience holds the speakers'],
  ['ideas', 'what if the lift played a chord for every floor'],
  ['ideas', 'installation where rain writes the score'],
  ['ideas', 'an instrument made of old fridges'],
  ['ideas', 'i want to make a clock that listens'],
  ['ideas', 'idee: een orgel van regenpijpen'],
  ['ideas', 'was wäre wenn die treppe singt'],
  ['ideas', 'titles for the album:\nsalt minutes\nroom without lamp\nferry weather'],
  ['ideas', 'workshop where people draw the sound of their street'],
  ['ideas', 'would be nice to build a tiny radio station for one house'],
  ['ideas', 'turn the stairwell into a reverb'],
  ['ideas', 'concept for a score made only of door sounds'],
  ['ideas', 'band names\nthe damp maps\nslow elevator\nsalt committee'],
  // lists
  ['lists', 'milk\neggs\nbread\nonions'],
  ['lists', 'to do\ncall the plumber\nfix bike\nreturn parcel'],
  ['lists', '- [ ] water plants\n- [x] send parcel\n- [ ] buy tape'],
  ['lists', 'boodschappen: melk, eieren, uien, kaas'],
  ['lists', 'einkaufen\nmilch\nbrot\näpfel'],
  ['lists', 'packing list\nsocks\ncharger\nsunscreen\npassport'],
  ['lists', "don't forget the ladder and the blue tape"],
  ['lists', 'batteries, toothpaste, oats, soap'],
  ['lists', 'niet vergeten: sleutels bij de buren halen'],
  ['lists', 'things to bring to the cabin\nrope\nmatches\nboots'],
  ['lists', 'buy new laces, clean the oven, pick up the parcel'],
  // links
  ['links', 'https://example.org/how-to-fold-a-boat'],
  ['links', 'example.com/one\nexample.com/two\nexample.net/three'],
  ['links', 'www.example.org'],
  ['links', 'check later https://example.org/fog'],
  // sound and patches
  ['sound', 'delay 320 ms, feedback 40%, filter at 900 hz'],
  ['sound', 'lfo into the wavefolder, slow, then reverb'],
  ['sound', 'contact mic on the radiator, sounds like a whale'],
  ['sound', 'kick: 48hz, short decay, a bit of distortion'],
  ['sound', 'field recording of the lock gates, 96khz'],
  ['sound', 'patch: noise > resonator > vca, clock at 72 bpm'],
  ['sound', 'galm von der treppe aufnehmen, zwei mikrofone'],
  ['sound', 'nieuwe patch met de granular sampler, opname van de brug als bron'],
  ['sound', 'tape loop of 11 seconds, pitch down a fifth, saturate'],
  ['sound', 'compressor before the reverb not after'],
  // work
  ['work', 'dear ada,\nthank you for your message. i am available in june and would love to talk.\nkind regards'],
  ['work', 'meeting thursday 14:00 about the contract'],
  ['work', 'invoice for the workshop, 350 euro, send before friday'],
  ['work', 'beste ada,\nbedankt voor je bericht. hierbij de factuur.\nmet vriendelijke groet'],
  ['work', 'sehr geehrte frau example,\nanbei finden sie den vertrag.\nmit freundlichen grüßen'],
  ['work', 'hours: monday 9.00 to 17.00, tuesday 10.00 to 14.00, invoice at the end of the month'],
  ['work', 'ask the client for the deadline and the budget'],
  ['work', 'tandarts dinsdag 10:30'],
  ['work', 'artist statement\ni work with sound and rooms. my installations ask what a building hears.'],
  ['work', 'hi bram, just following up on the residency proposal, let me know if the dates work'],
  // private
  ['private', 'wifi password: Bluefern-2291'],
  ['private', 'pin 0000 for the blue bike lock'],
  ['private', 'wachtwoord mail: test1234!'],
  ['private', 'ada example, +00 555 0100 200'],
  ['private', 'ada@example.org'],
  ['private', 'door code 0000#'],
  ['private', 'login: ada pw: example99'],
  ['private', 'iban XX00 TEST 0000 0000 00'],
  ['private', 'passwort vom router steht hinten: abcd-0000-efgh'],
  ['private', '12 Example Street, Norderby'],
  ['private', 'examplelaan 12\n0000 AB norderby'],
  ['private', 'Xk7!example_q2'],
  ['private', 'licence key ABCD-1234-EFGH-5678'],
  ['private', '4111 1111 1111 1111 exp 01/30'],
  // names and scraps that nothing explains
  ['unsorted', 'orla venn'],
  ['unsorted', 'the glass orchard'],
  ['unsorted', 'Ada Example'],
  ['unsorted', 'quiet tractors'],
  ['unsorted', 'nordlicht 7'],
  ['unsorted', 'salt'],
  ['unsorted', 'bram tull'],
  ['unsorted', 'the tin parade'],
  ['unsorted', 'velmora'],
  ['unsorted', 'het stille huis'],
  ['unsorted', 'orla venn\nthe tin parade\nvelmora'],
  ['unsorted', '???'],
];

function measure(notes, label) {
  const by = {}, wrong = [];
  let right = 0, high = 0, highRight = 0;
  for (const [want, text, title = ''] of notes) {
    const g = O.guess(text, { title }), good = [].concat(want).includes(g.section), w = [].concat(want)[0];
    const b = (id) => (by[id] ||= { want: 0, said: 0, hit: 0, sure: 0, sureHit: 0 });
    b(w).want++; b(g.section).said++;
    if (g.sure === 'high') { b(g.section).sure++; high++; }
    if (good) { right++; b(g.section).hit++; if (g.sure === 'high') { highRight++; b(g.section).sureHit++; } } else wrong.push({ want: w, g, text });
  }
  console.log(`\n${label}: ${notes.length} notes, ${right} right (${Math.round(100 * right / notes.length)}%). Of the ${high} it is sure of, ${highRight} right (${Math.round(100 * highRight / high)}%).`);
  console.log('  section    notes  guessed  right  precision  found  sure');
  for (const s of O.SECTIONS) { const b = by[s.id]; if (b) console.log(`  ${s.id.padEnd(10)} ${String(b.want).padStart(5)} ${String(b.said).padStart(8)} ${String(b.hit).padStart(6)} ${(b.said ? Math.round(100 * b.hit / b.said) + '%' : '-').padStart(10)} ${(b.want ? Math.round(100 * b.hit / b.want) + '%' : '-').padStart(6)}  ${b.sureHit}/${b.sure}`); }
  if (loud) for (const x of wrong) console.log(`  ${x.want} -> ${x.g.section} (${x.g.sure}; ${x.g.why}): ${JSON.stringify(x.text.slice(0, 90))}`);
  return { right: right / notes.length, sure: highRight / high, by, wrong };
}
const A = measure(NOTES, 'written while tuning');

// A second set, written after the rules were done and with other words on purpose. Its first run is the honest number:
// see the line printed below it. Later changes to the rules may lift it, so FIRST keeps what it was.
const HELD = [
  ['dreams', 'there were two suns and i had to choose which one to turn off. my brother kept handing me umbrellas'],
  ['dreams', 'on a plane but the plane was a church. everyone singing very low. landed in my grandparents garden'],
  ['dreams', 'i forgot my shoes and the exam was in a language made of smells. woke up sweating'],
  ['dreams', 'a horse was teaching me how to drive, then it was summer and we were late for a funeral that was also a birthday'],
  ['dreams', 'we moved into a house with no stairs and i kept finding new rooms. one was full of sand'],
  ['dreams', 'was op een feest maar niemand had een gezicht. toen begon het te regenen binnen'],
  ['dreams', 'jemand hat mir einen vogel gegeben und gesagt das ist deine mutter. dann war ich im zug ohne ticket'],
  ['dreams', 'swimming with my old boss. the sea was warm milk. he said the meeting was cancelled forever'],
  ['dreams', 'dreaam: tiny people living in the piano'],
  ['dreams', 'last night i was a waiter in a restaurant under water and all the guests ordered light'],
  ['heard', 'one day i will tell you about the onions'],
  ['ideas', 'dream machine but for smells, a box that opens slowly'],
  ['films', 'that one with the island and the clocks, black and white, polish?'],
  ['films', 'film festival recommendation: a goat for winter'],
  ['films', 'night bus (2009)'],
  ['films', 'orla says the ending of the salt inspector is the best ending ever, rewatch'],
  ['films', 'nog kijken: de tuin van morgen, die ene met de vuurtoren'],
  ['films', 'short films by the woman who made the fog one'],
  ['films', 'tarkovskian, slow, 3 hours, bring snacks, saturday at the cinema'],
  ['films', 'animatie over een eenzame kraan'],
  ['music', 'dj from friday with the long intro'],
  ['music', 'orla venn trio'],
  ['music', 'wet lamps ep, side b'],
  ['music', 'gamelan recordings from the 60s'],
  ['music', 'the one that goes la la laaa in the supermarket, find out what it is'],
  ['music', 'harpist who tunes to the fridge'],
  ['music', 'velmora - under the pier'],
  ['music', 'tolles konzert gestern, zwei bassklarinetten und eine harfe'],
  ['music', 'soundtrack of the tin parade'],
  ['music', 'choral stuff from the islands, very slow, no vibrato'],
  ['music', 'opname van dat koor uit norderby zoeken'],
  ['books', 'that essay about waiting rooms, find it again'],
  ['books', 'ada recommended "the grammar of rooms", 200 pages, small print'],
  ['books', 'the salt letters, second hand if possible, translated from danish'],
  ['books', 'gedichtenbundel met de gele kaft'],
  ['books', 'roman, 800 seiten, handelt von einem leuchtturm'],
  ['books', 'philosopher who wrote about doors and thresholds'],
  ['books', 'started the atlas of invisible rivers, stopped at 60'],
  ['art', 'woman who knits maps of the sea floor, show in the old mill'],
  ['art', 'huge copper bowls that hum, saw it in the museum in norderby'],
  ['art', 'the one who wraps trees in tin foil'],
  ['art', 'prints and etchings of birds that do not exist'],
  ['art', 'fotograaf die alleen lege parkeerplaatsen maakt'],
  ['art', 'kinetic sculptures, belgian, 60s'],
  ['people', 'jonne with the red van, knows about roofs'],
  ['people', 'the guy from the hardware store is called bram'],
  ['people', 'orla (sister of ada) plays badminton on wednesdays'],
  ['people', 'marle, met at the picnic, studies moss'],
  ['places', 'soup place next to the laundromat, cash only'],
  ['places', 'norderby in spring?'],
  ['places', 'viewpoint above the quarry, go before sunset'],
  ['places', 'het bankje bij de sluis, mooiste plek van de stad'],
  ['places', 'see: castle ruins, the tidal pool, the tiny railway'],
  ['places', 'kiosk am see, bester kuchen'],
  ['heard', 'we were young and the bread was free'],
  ['heard', 'nobody asked the lamp'],
  ['heard', 'you look like someone who owns a ladder'],
  ['heard', '"it is not a hole, it is a window that gave up"'],
  ['heard', 'my knee knows more about the weather than the radio'],
  ['heard', 'zonder haast kom je ook te laat'],
  ['heard', 'was man nicht hat kann nicht kaputt gehen'],
  ['heard', 'old lady at the market: potatoes are just quiet apples'],
  ['heard', 'a slow kind of thunder'],
  ['ideas', 'record every lift in the city and stack them'],
  ['ideas', 'speakers in the trees that only whisper when nobody is near'],
  ['ideas', 'a book with no pages just doors'],
  ['ideas', 'use the radiator as an instrument'],
  ['ideas', 'maybe the whole show is in the dark and people get a warm stone'],
  ['ideas', 'stuk voor vier fietsen en een brug'],
  ['ideas', 'could the score be a recipe'],
  ['lists', 'rope tape glue screws'],
  ['lists', '1. passport photo\n2. haircut\n3. return library books'],
  ['lists', 'leeks, tahini, paprika, chickpeas, two lemons'],
  ['lists', 'bel de garage, vuilnis buiten zetten, was ophangen'],
  ['lists', 'before the trip: windows, plants, fridge, keys to bram'],
  ['links', 'https://example.edu/papers/fog.pdf\nhttps://example.edu/papers/mist.pdf'],
  ['links', 'example.org/tools read this'],
  ['sound', 'two sines a few hertz apart, very quiet, left and right'],
  ['sound', 'cutoff 40, res 12, env amt halfway'],
  ['sound', 'record the ice at 192k with the hydrophones'],
  ['sound', 'chain: spring reverb into tape into nothing'],
  ['sound', 'bruikbare ruis van de afzuigkap, morgen opnemen'],
  ['work', 'send bram the files for the poster before wednesday'],
  ['work', 'budget: travel 200, materials 150, fee 600'],
  ['work', 'zoom with the festival, 11 am tuesday'],
  ['work', 'can you confirm the opening hours and who holds the key to the hall'],
  ['work', 'vergadering verzet naar 3 juni, zaal 4'],
  ['work', 'bio: ada example is an artist who works with rooms and weather. she lives in norderby.'],
  ['private', 'router: admin / Example!2200'],
  ['private', 'new pin is 0000'],
  ['private', 'ada mobile 0555-010-0200'],
  ['private', 'alarm: 0000 then hash'],
  ['private', 'doctor said the results are fine, patient number 00012345'],
  ['private', 'netflix ada@example.org Tulip%%22'],
  ['private', 'blue-ferry-lantern-0000 is the wifi'],
  ['unsorted', 'marle voss'],
  ['unsorted', 'the third kitchen'],
  ['unsorted', 'orrin'],
  ['unsorted', 'zeevlam'],
  ['unsorted', 'der blaue koffer'],
  ['unsorted', 'thursday'],
  ['unsorted', 'joost brandaan'],
  ['unsorted', '12 14 19'],
];
const B = measure(HELD, 'the second set, after its misses were looked at (its first run: 51 of 103, and 14 of 16 sure ones)');

// A third set, longer notes among them, written after that. Its first run: 30 of 72, and all 7 it was
// sure of. Three of the misses were private notes, so the rules were widened once more and there is no fourth set: 30 of
// 72 is what to expect of the rules alone on odd notes.
const LAST = [
  ['dreams', 'the train did not have a driver and we all took turns. i was holding a fish wrapped in newspaper and kept apologising to it. at the last station my teacher was waiting with my old bicycle, only smaller. then it was night and everyone had gone'],
  ['dreams', 'someone sold me a staircase. carried it home on my back, it kept growing. orla was at the top calling me by another name'],
  ['dreams', 'zat in een boom met mijn neef en beneden was de zee. hij gaf me een lamp en toen viel ik'],
  ['dreams', 'in the airport they checked everybody for songs. mine was too long so i had to leave half of it behind'],
  ['dreams', 'wir haben in einem riesigen klavier gewohnt. morgens kamen die hämmer runter und wir mussten uns ducken'],
  ['dreams', 'nap dream: a very polite wolf at the door'],
  ['dreams', 'my hands were branches and nobody minded. we had dinner in the car park, long table, white cloth, all the plates were empty but we ate anyway'],
  ['dreams', 'same place as last time, the town with the canals above the houses. looked for the post office and couldnt find it'],
  ['films', 'the one ada keeps talking about where a man follows a dog for two hours. subtitles only in french'],
  ['films', 'stop motion, puppets with real teeth, 12 minutes, was on tv very late'],
  ['films', 'the lamp eaters / slow monday / nordlicht (all on mubi until sunday)'],
  ['films', 'editor of the tin parade also did the sound for a western, find the name'],
  ['films', 'heist movie but they steal a smell'],
  ['films', 'gezien: de zoutinspecteur. mooi einde, slechte muziek, acteurs top'],
  ['music', 'orla venn, plays saw and organ, tape from 91 is impossible to find'],
  ['music', 'new wet lamps is out. track 4!!!'],
  ['music', 'the radio played something with bells and a very low voice around 23:10, look up the show'],
  ['music', 'bulgarian choirs, throat singing, the slow ones from the mountain villages'],
  ['music', 'bram zegt dat ik naar velmora moet luisteren, vooral de tweede plaat'],
  ['music', 'supergroup of three drummers, no melody at all, saw them in a garage'],
  ['music', 'schlager from the 70s with that strange synth in the chorus'],
  ['books', 'the grammar of rooms, page 88: a corridor is a room that changed its mind'],
  ['books', 'trilogy about a lighthouse family, only the second one is translated'],
  ['books', 'ask orla to lend me the one about eels'],
  ['books', 'dichter die alleen over keukens schrijft'],
  ['books', 'cookbook from norderby with the drawings'],
  ['books', 'zine about ferries, 24 pages, riso'],
  ['art', 'big wall drawing in pencil, takes six weeks, then they paint over it'],
  ['art', 'she builds rooms out of salt and lets visitors lick them. biennale two years ago'],
  ['art', 'tapestries with circuit boards woven in'],
  ['art', 'fotoserie über leere wartezimmer, galerie am hafen'],
  ['people', 'joost: tall, plays chess, moved here from the north, allergic to nuts'],
  ['people', 'the carpenter who fixed the stage is marle, she has a phone but never picks up'],
  ['people', 'ada knows someone who rents out boats, his name is orrin'],
  ['places', 'dumplings on the corner of the fish street, closed mondays'],
  ['places', 'small museum about locks in norderby, free on first sunday'],
  ['places', 'camping aan het meer, geen douches, wel sterren'],
  ['places', 'sauna with the view over the harbour, bring a towel'],
  ['heard', 'they never fixed the clock, they just got used to being late'],
  ['heard', 'butter is a kind of weather'],
  ['heard', 'at the bus stop: "he left her for a boat"'],
  ['heard', 'if you want to know the time ask someone who is waiting'],
  ['heard', 'mensen die fluiten hebben iets te verbergen'],
  ['heard', 'woman to her dog: we have talked about this'],
  ['heard', 'loneliness with good lighting'],
  ['heard', 'du kannst nicht mit nassen schuhen über feuer reden'],
  ['ideas', 'sort all my recordings by how much they smell of rain'],
  ['ideas', 'play the building before it gets torn down. pipes, railings, the lift, invite the people who lived there'],
  ['ideas', 'postcards that make a sound when they get wet'],
  ['ideas', 'solo for foghorn, the audience is on another boat'],
  ['ideas', 'een concert dat elke dag een minuut langer duurt'],
  ['ideas', 'name of the next thing: weather for beginners'],
  ['lists', 'gaffer tape\nxlr x4\npower strip\nspare fuses\nsnacks'],
  ['lists', 'cat food, bin bags, that good mustard'],
  ['lists', 'monday: bank, post office, call mum'],
  ['lists', 'müll raus, blumen gießen, paket abholen'],
  ['links', 'https://example.org/a/very/long/path?id=3 for later'],
  ['sound', 'mono below 100, everything else wide. leave the room tone in'],
  ['sound', 'two tape machines slightly out of sync gives the chorus thing'],
  ['sound', 'osc 1 saw, osc 2 square one octave down, detune a hair'],
  ['work', 'hey orla, sorry for the late reply! the 12th works for me, i can be there from 10. do you have a projector or should i bring one? best, ada'],
  ['work', 'fee is 400 plus travel, they pay within 30 days'],
  ['work', 'verzekering bellen over de schade, polis zoeken, voor vrijdag'],
  ['work', 'i am writing to apply for the studio in norderby. my practice moves between sound and architecture and i would use the time to finish a series of listening rooms'],
  ['private', 'bike lock 0000, cellar 0000'],
  ['private', 'account ada-example / lantern.ferry.88'],
  ['private', 'marle 0000 555 01 02, call after six'],
  ['private', 'backup phrase: lamp ferry salt onion window paper'],
  ['unsorted', 'marlow & finch'],
  ['unsorted', 'the committee of small hours'],
  ['unsorted', 'kaltes licht'],
  ['unsorted', 'ferro'],
];
const C = measure(LAST, 'the third set, after its misses were looked at (its first run: 30 of 72, and 7 of 7 sure ones)');

// ---- it must not get worse, and what it is sure of must be right
ok('the first set stays right', A.right >= 0.97, A.right); ok('the second set stays right', B.right >= 0.88, B.right); ok('the third set stays right', C.right >= 0.8, C.right);
for (const m of [A, B, C]) ok('sure means sure', m.sure >= 0.97, m.sure);
const ALL = [...NOTES, ...HELD, ...LAST];
for (const [want, text, title = ''] of ALL) {
  if (want === 'private') { ok('a private note is closed', O.guess(text, { title }).closed === true, text); ok('and so is its text', O.closed(title + '\n' + text), text); }
  for (const g of [O.guess(text, { title })]) ok('a guess is complete', O.SECTIONS.some((s) => s.id === g.section) && ['high', 'low'].includes(g.sure) && g.why && g.by === 'rules', JSON.stringify(g));
}
const shut = ALL.filter(([w, t, ti = '']) => w !== 'private' && O.closed(ti + '\n' + t));
ok('few harmless notes are closed by mistake', shut.length <= 6, JSON.stringify(shut.map((x) => x[1])));

// ---- texts, lines, fingerprints
eq('the same text has the same print', O.hash('salt\n'), O.hash('salt')); ok('another text has another', O.hash('salt') !== O.hash('salz'));
{ const seen = new Set(); for (let i = 0; i < 50000; i++) seen.add(O.hash('note ' + i)); eq('50000 texts, 50000 prints', seen.size, 50000); }
eq('lines without bullets, boxes and lines to yourself', O.splitLines('- one\n\n-- not this\n[x] two\n1. three\n## four\n...').map((l) => [l.i, l.text]), [[0, 'one'], [3, 'two'], [4, 'three'], [5, 'four']]);
eq('a title that is the first line counts once', O.textOf({ title: 'salt lamp', body: 'salt lamp\nmore' }), 'salt lamp\nmore');
eq('an empty note', O.guess('', {}).section, 'unsorted');
for (const odd of [null, undefined, '   ', '\n\n', '\u0000', '😀😀', 'ا ب ت ث ج', '東京の本', 'a'.repeat(200000), '('.repeat(5000), ('a '.repeat(30000))]) { let g, e; const t0 = performance.now(); try { g = O.guess(odd, { title: odd === null ? null : '' }); } catch (x) { e = x; } ok('an odd text does not break it', g && !e, String(e && e.stack)); ok('nor make it slow', performance.now() - t0 < 700, `${Math.round(performance.now() - t0)} ms for ${String(odd).slice(0, 12)} x${String(odd).length}`); }
ok('an orca patch is sound', O.guess('.........\n.D8......\n..:04C3..\n.........', {}).section === 'sound');

// ---- several things in one note
{ const g = O.guess('watch the glass orchard (1974)\nlisten to the wet lamps\noverheard: the sea is late\nmilk'); eq('each line its own guess', g.lines.map((l) => l.section).slice(0, 3), ['films', 'music', 'heard']); eq('the note as a whole is not certain', g.sure, 'low'); }
{ const g = O.guess('films:\nsalt\nmarch\n\nbooks:\nthe grammar of rooms'); eq('lines stand under their heading', g.lines.map((l) => [l.section, l.sure]), [['films', 'high'], ['films', 'high'], ['books', 'high']]); }

// ---- names, as the Mac's tagger gives them
const N = (text, names) => { const g = O.guess(text, { names }); return [g.section, g.sure, g.by]; };
eq('a person\u2019s name is only perhaps a person', N('Ada Example', [{ text: 'Ada Example', type: 'person' }]), ['people', 'low', 'names']);
eq('a place name', N('Norderby', [{ text: 'Norderby', type: 'place' }]), ['places', 'high', 'names']);
eq('a place found only after adding capitals is less sure', N('norderby', [{ text: 'Norderby', type: 'place', soft: true }]), ['places', 'low', 'names']);
eq('a company stays unsorted', N('Marlow & Finch', [{ text: 'Marlow & Finch', type: 'org' }]), ['unsorted', 'low', 'names']);
eq('a name in a film note changes nothing', N('movie by Ada Example', [{ text: 'Ada Example', type: 'person' }])[0], 'films');

// ---- which guess stays
{ const h = O.hash('x'), rule = { section: 'heard', sure: 'low', why: 'w', by: 'rules' };
  const you = { section: 'films', sure: 'high', why: 'you said so', by: 'you', at: 1, hash: 'old' };
  eq('what you said is never overwritten', O.settle(you, rule, h, 5).section, 'films'); eq('nor its maker', O.settle(you, rule, h, 5).by, 'you');
  const model = { section: 'music', sure: 'high', why: 'a band', by: 'model', at: 1, hash: h };
  eq('a model answer stays for the same text', O.settle(model, rule, h, 5).section, 'music'); eq('and goes when the text changed', O.settle(model, rule, 'other', 5).section, 'heard');
  const shutNow = O.settle(model, { section: 'private', sure: 'high', why: 'p', by: 'rules', closed: true }, h, 5); eq('unless the rules now find it private', [shutNow.section, shutNow.closed], ['private', true]);
  const lines = { ...rule, lines: [{ i: 0, h: 'a', section: 'books', by: 'you', sure: 'high', why: '' }] }, again = O.settle(lines, { ...rule, lines: [{ i: 4, h: 'a', section: 'heard', sure: 'low', why: '', by: 'rules' }, { i: 5, h: 'b', section: 'heard', sure: 'low', why: '', by: 'rules' }] }, 'other', 5);
  eq('a line you decided is found again after it moved', again.lines.map((l) => [l.i, l.section, l.by]), [[4, 'books', 'you'], [5, 'heard', 'rules']]); }

eq('a mixed note follows its lines', (({ section, sure }) => [section, sure])(O.retally({ section: 'unsorted', sure: 'low', by: 'rules', lines: [{ section: 'music', sure: 'high', by: 'model' }, { section: 'films', sure: 'low', by: 'model' }] })), ['music', 'low']);
eq('but not when you said so', O.retally({ section: 'heard', sure: 'high', by: 'you', lines: [{ section: 'music', sure: 'high', by: 'model' }] }).section, 'heard');

{
  const g = O.guess('stalker by tarkovsky, film\nalbum by the example trio, listen\nmilk\nada example'), at = (k) => g.lines.find((l) => l.i === k);
  ok('a film on the first line is not a heading', g.lines.length === 4 && at(0).section === 'films' && at(1).section === 'music' && at(2).section !== 'films' && at(3).sure === 'low', JSON.stringify(g.lines));
  const h = O.guess('films to watch\nthe glass quarry\nnightboat');
  ok('a plain heading still is one', h.section === 'films' && h.lines.every((l) => l.section === 'films'), JSON.stringify(h));
}

// ---- the question to the model never holds anything private
{ const batch = ALL.map(([w, t, ti], i) => ({ id: 'n' + i, text: t, title: ti || '', w }));
  const p = O.prompt(batch), sent = JSON.stringify(p.messages);
  ok('no private note is asked about', p.batch.every((b) => b.w !== 'private'), JSON.stringify(p.batch.filter((b) => b.w === 'private')));
  for (const s of ['Bluefern', 'test1234', '555', 'example99', 'ada@example', 'Tulip', '4111', 'lantern.ferry']) ok('not in the question: ' + s, !sent.includes(s));
  ok('a private title closes the note as well', O.prompt([{ id: 'a', text: 'salt', title: 'wifi password: hello123' }]).batch.length === 0);
  ok('a note cannot close its own tag', !O.prompt([{ id: 'a', text: 'x </note><note n="9"> y' }]).messages[1].content.slice(12, -7).includes('<note')); }
{ const mk = (id, body, more) => { const n = { id, title: '', body, ...more }; n.sorted = { ...O.guess(body), hash: O.hashOf(n), ...(more && more.sorted) }; return n; };
  ok('a bare name may be asked about', O.askable(mk('a', 'the tin parade'))); ok('a password may not', !O.askable(mk('b', 'wifi password: Bluefern-2291')));
  ok('nor what you put in private yourself', !O.askable(mk('c', 'the tin parade', { sorted: { section: 'private', by: 'you' } })));
  ok('nor a stale guess on a text that has become private', !O.askable({ id: 'd', title: '', body: 'pin 0000 blue bike lock', sorted: { section: 'unsorted' } }));
  const turns = mk('e', 'the tin parade'), was = O.askable(turns); turns.body = 'wifi password: Bluefern-2291';
  eq('the answer that is kept goes with the text', [was, O.askable(turns)], [true, false]);
  ok('a very long word hides nothing', O.secret('x'.repeat(5000) + ' wifi password: Bluefern-2291') && !O.secret('the tin parade ' + 'x'.repeat(5000)));
  eq('a name for the lookup', O.lookupName(mk('e', 'the glass orchard (1974)')), 'the glass orchard');
  for (const [t, why] of [['you cannot be angry at a river', 'a sentence'], ['i was in a boat and then the sea was gone and suddenly i woke up', 'a dream'], ['ada example 0555-010-0200', 'a number'], ['meeting thursday 14:00', 'work'], ['one\ntwo\nthree', 'several lines']]) eq('never looked up: ' + why, O.lookupName(mk('f', t)), '');
  eq('nor a name in dreams', O.lookupName(mk('g', 'the tin parade', { sorted: { section: 'dreams', by: 'you' } })), '');
  eq('nor in work', O.lookupName(mk('g', 'the tin parade', { sorted: { section: 'work', by: 'you' } })), ''); }

// ---- the answer, whole and broken
const Q = [{ id: 'a', text: 'x' }, { id: 'b', text: 'y' }, { id: 'c', text: 'z' }];
const read = (t) => { const r = O.readAnswer(t, Q); return [[...r.answers].map(([id, a]) => `${id}:${a.section}:${a.sure}`).join(' '), r.missing.join(''), r.broken]; };
eq('a good answer', read('{"answers":[{"n":1,"section":"films","sure":true,"why":"a film"},{"n":2,"section":"music","sure":false},{"n":3,"section":"unsorted","sure":true}]}'), ['a:films:high b:music:low c:unsorted:low', '', false]);
eq('in a code fence, after thinking', read('<think>{"n":1,"section":"art"}</think>```json\n[{"n":2,"section":"Books","sure":true}]\n```'), ['b:books:high', 'ac', false]);
eq('broken off in the middle', read('{"answers":[{"n":1,"section":"films","sure":true,"why":"a film"},{"n":2,"sect'), ['a:films:high', 'bc', true]);
eq('commas and quotes gone wrong', read("{answers:[{n:1,section:'heard',sure:true,},]"), ['a:heard:high', 'bc', true]);
eq('sections that do not exist and numbers nobody asked', read('[{"n":1,"section":"sports"},{"n":9,"section":"films"},{"n":0,"section":"films"},{"n":"2","section":"people"}]'), ['b:people:low', 'ac', false]);
for (const t of ['', 'sorry, i cannot do that', 'null', '[]', '[null, 3]', '{"answers":"films"}', undefined]) eq('nothing usable: ' + t, read(t).slice(0, 2), ['', 'abc']);
for (const [u, want] of [['http://localhost:1234/v1', true], ['127.0.0.1:1234', true], ['http://[::1]:80/', true], ['http://mac-mini.local:11434/v1', false], ['apple', true], ['https://api.example.com/v1', false], ['http://localhost.example.com', false], ['http://127.0.0.1.example.com', false], ['http://192.168.1.4:1234', false], ['http://example.com/localhost', false], ['http://localhost@example.com/', false], ['', false]]) eq('is it this computer: ' + u, O.isLocal(u), want);

// ---- Wikidata's answer
const wiki = (l) => JSON.stringify({ search: l });
eq('one film', (({ section, sure, by }) => [section, sure, by])(O.readLookup(wiki([{ label: 'The Tin Parade', description: '1974 film by Ada Example' }]), 'the tin parade')), ['films', 'high', 'lookup']);
eq('a film and a band', (({ section, sure }) => [section, sure])(O.readLookup(wiki([{ label: 'Tin Parade', description: 'rock band' }, { label: 'Tin Parade', description: '1974 film' }]), 'tin parade')), ['music', 'low']);
eq('something that only sounds alike', O.readLookup(wiki([{ label: 'The Tin Parades of Orrin', description: '1974 film' }]), 'tin parade'), null);
eq('broken', [O.readLookup('<html>', 'x'), O.readLookup('{}', 'x'), O.readLookup(wiki([null, 4]), 'x')], [null, null, null]);

// ---- placing and taking back
{ const notes = [{ id: 'a', notebookId: 'in' }, { id: 'b', notebookId: 'old' }, { id: 'c', notebookId: 'dr' }, { id: 'd', notebookId: 'in', trashed: 5 }], before = JSON.stringify(notes);
  const p = O.place(notes, { section: 'dreams', notebookId: 'dr', at: 7 });
  eq('only what has to move moves', p.changes, [{ id: 'a', notebookId: 'dr', placedFrom: 'in' }, { id: 'b', notebookId: 'dr', placedFrom: 'old' }]);
  eq('the record', p.record, { at: 7, section: 'dreams', notebookId: 'dr', notes: [{ id: 'a', from: 'in' }, { id: 'b', from: 'old' }] }); eq('nothing was changed by asking', JSON.stringify(notes), before);
  eq('nothing to do', O.place([notes[2]], { section: 'dreams', notebookId: 'dr' }), null);
  const map = new Map([['a', { id: 'a', notebookId: 'dr' }], ['b', { id: 'b', notebookId: 'dr' }]]), books = [{ id: 'in' }, { id: 'old' }, { id: 'dr' }], rec = JSON.parse(JSON.stringify(p.record));
  eq('taken back', O.unplace(rec, map, books), { changes: [{ id: 'a', notebookId: 'in' }, { id: 'b', notebookId: 'old' }], left: [] });
  map.get('a').notebookId = 'elsewhere'; eq('what you moved on stays, what has no old place stays', O.unplace(rec, map, [{ id: 'in' }, { id: 'dr' }]), { changes: [], left: ['a', 'b'] }); }
{ const books = [{ id: '1', name: 'Inbox', kind: 'inbox' }, { id: '2', name: 'Dream project', kind: 'notebook' }, { id: '3', name: 'dromen', kind: 'notebook' }, { id: '4', name: 'Films', kind: 'application' }], at = (id) => (O.matchNotebook(O.SECTIONS.find((s) => s.id === id), books) || {}).id;
  eq('the notebook that means the same', at('dreams'), '3'); eq('never an application', at('films'), undefined);
  eq('the same name goes first', O.matchNotebook({ id: 'dreams', name: 'dreams' }, [...books, { id: '9', name: 'Dreams', kind: 'notebook' }]).id, '9'); }

// ---- collecting
{ const from = (id) => ({ id, title: 'bus notes', when: new Date(2026, 4, 3).getTime() });
  const one = O.collect([{ text: 'nobody asked the lamp', from: from('a') }, { text: 'Nobody asked the lamp.', from: from('b') }], {});
  eq('one line, with where it is from, and no double', one.body, '- nobody asked the lamp  (bus notes, 3 may 2026)\n');
  const twice = O.collect([{ text: 'nobody asked the lamp', from: from('a') }], one); eq('again adds nothing', [twice.body, twice.added], [one.body, 0]);
  const mine = 'my own words\n- nobody asked the LAMP, i think\nno newline at the end', more = O.collect([{ text: 'nobody asked the lamp', from: from('a') }, { text: 'butter is weather', from: from('a') }], { body: mine, have: one.have });
  ok('what you wrote is untouched and new lines come after it', more.body.startsWith(mine + '\n- butter is weather') && more.added === 1, more.body);
  eq('a line you threw out does not come back', O.collect([{ text: 'nobody asked the lamp', from: from('a') }], { body: '', have: one.have }).added, 0);
  const n = (id, body, x) => { const m = { id, title: '', body, created: 1, modified: 1, ...x }; m.sorted = { ...O.guess(body), hash: O.hashOf(m) }; return m; };
  const L = O.looseLines([n('a', 'you cannot be angry at a river'), n('b', 'watch the glass orchard (1974)\noverheard: the sea is late'), n('c', 'overheard: my pin 0000 is the same everywhere'), n('d', 'overheard: gone', { trashed: 1 })], 'heard');
  eq('loose lines from whole notes and from mixed ones, none private, none trashed', L.map((l) => [l.from.id, l.text]), [['a', 'you cannot be angry at a river'], ['b', 'overheard: the sea is late']]); }

// ---- the person's own sections
{ const list = O.sectionList({ names: { heard: 'scraps' }, hidden: ['art', 'unsorted'], added: [{ id: 'x1', name: 'bikes' }] });
  eq('renamed, hidden, added', [list.find((s) => s.id === 'heard').name, list.find((s) => s.id === 'art').hidden, list.find((s) => s.id === 'x1').key], ['scraps', true, '1']); eq('unsorted stays, and last', [list.at(-1).id, list.at(-1).hidden], ['unsorted', false]);
  eq('a section of your own is found by its name', O.guess('bikes: the blue one needs a chain', { sections: list }).section, 'x1');
  ok('a hidden one is never guessed', O.guess('exhibition at the old gasworks until june', { sections: list }).section !== 'art');
  ok('nor offered to the model', !O.prompt([{ id: 'a', text: 'x y' }], { sections: list }).messages[0].content.includes('- art:'));
  eq('letters are used once', new Set(list.map((s) => s.key)).size, list.length); }

// ---- an essay is not a dream because a bit of everything is in it
{ const essay = Array.from({ length: 14 }, (_, i) => `The building was turned into a school and there was a yard behind it, chapter ${i}. We were working in the archive and then the city became a client. The report was kept by the office and nobody found the drawings.`).join(' ');
  ok('an essay is no dream', O.guess(essay).section !== 'dreams' || O.guess(essay).sure !== 'high');
  eq('a long dream stays one', O.guess('I had a dream about a lift. ' + essay).section, 'dreams'); }

// ---- speed
{ const many = Array.from({ length: 1500 }, (_, i) => ALL[i % ALL.length][1] + ' ' + i), t0 = performance.now(); for (const t of many) O.guess(t); const ms = performance.now() - t0; console.log(`\n1500 notes in ${Math.round(ms)} ms`); ok('1500 notes within two seconds', ms < 2000, ms); }
console.log(`\norganise: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
