# warteschleife: how the parts fit

Mac music player + playlist maker over the Music library (about 20 000 songs). Swift shell (`app/Sources`), plain
HTML/CSS/JS interface (`web`), no dependencies. No Xcode project. Never write to audio files. Never write to Music in a test.
App data: `~/Library/Application Support/warteschleife` (tests use their own folder).

Song (JS), as sent by Library.swift: `{id,t,a,al,aa,g,y,b,ms,ad,p}` = id, title, artist, album, album artist, raw genre
tag, year (0 = none), bpm tag (0 = none), length ms, added (unix s), play count.

## web/js/core.js: pure ES module, no DOM, runs in node and WebKit

- `FAMILIES`: array of names, lower case: techno, house, electro, ambient, experimental, drum & bass, bass, idm, breaks,
  trance, hardcore, disco, hip hop, jazz, classical, rock, pop, soul, world, dub, soundtrack, spoken, electronic, no genre
- `prepare(songs, heard, labels, favs, own)` -> songs, each extended in place with
  `fam` (one family), `tags` (clean lower-case genre words, no places, no artist names where recognisable), `bpm` (number, 1 decimal, 0 unknown),
  `label` ('' unknown), `vibe`, `fav` (bool), `hay` (lower-case, accent-free search text).
  - heard: `{id:{b,s,e,c}}` bpm, sureness 0..1, loudness dB, brightness Hz. labels: `{id:{label,genres:[...]}}`. favs: Set of ids.
    own: `{id:{bpm,fam,label,vibe}}` the user's corrections, always win.
  - Raw tags are messy: "electronic, Pakaa", "hip hop, trap, London", "Jazz\0Avant-Garde", "Électronique", "Electronic / House",
    "Drum & Bass", "Darkstep", "Paris" (only a place), "Other", "Genre". The most specific family wins over plain electronic.
    Empty tag: use labels[id].genres, else 'no genre'.
  - bpm: own, then tag, then heard when s >= 0.12. Octaves of a HEARD bpm are folded into the family's usual range (drum & bass 155-185,
    house 112-135, hip hop 70-115 ...) only if x2 or /2 lands inside it. Ambient/classical/spoken with s < 0.25: 0.
- `VIBES`: ['still','deep','warm','driving','bright','dark','hard'], from loudness/brightness percentiles over the heard songs, bpm, s and
  family. Not heard: ''.
- Rule object (a smart playlist or the current filter), every key optional:
  `{q, fams:[], vibes:[], labels:[], tags:[], artists:[], bpm:[lo,hi], years:[lo,hi], fav:true, days:30 (added within), unplayed:true, limit:100, order}`
  Same key = or, between keys = and. `match(song, rule, now)`; `select(songs, rule, seed, now)` filters, orders, limits (fast: 20 000 songs under 30 ms).
  `labels: ['']` means unknown label.
- `order`: 'artist' | 'title' | 'album' | 'label' | 'added' | 'plays' | 'bpm up' | 'bpm down' | 'arc' (bpm rises to about 2/3, then falls) | 'mixed' (seeded, artists spread)
  Songs without bpm go last in bpm orders. With a limit, choose which songs by seeded 'mixed' first, then order them,
  except order 'added'/'plays', where the top ones are taken.
- `facets(songs, rule, now)` -> `{fams:[[name,n]..], vibes:[[name,n]..], labels:[[name,n]..] (most first, '' excluded), hist:[n x 65] (60..190 bpm, 2 wide), nobpm:n, favs:n}`;
  the counts of a facet ignore that facet's own key.
- `shuffled(ids, byId, mode, seed, firstId)` -> ids in play order beginning with firstId if given. mode 'all' = random with artists spread;
  mode 'tempo' = each next song close in bpm (within about 4 % where possible, x2 and /2 count as close) and a related family, no artist twice in a row where possible. 2 000 ids under 200 ms.
- `suggest(songs)` -> up to 40 `{name, rule, n}`: ready-made playlists from what is really there: family x tempo band, family x vibe, strong labels, favourites, unplayed, newly added.
  Each has 15 songs or more. Names lower case like `techno 126-132`, `house, deep`, `label: perlon`.
- `nameFor(rule)` -> short lower-case name. `normLabel(s)` -> key to group spellings of one label ("Perlon Records" = "PERLON").
  `prepare` shows the most frequent spelling for all.

## app/Sources/Labels.swift

- `final class Labels { init(file: URL); var token: String; func known() -> [String:[String:Any]]; func start(_ jobs:[LabelJob], progress: @escaping ([String:Any]) -> Void); func stop() }`
  `struct LabelJob { let id, artist, album, title, albumArtist: String; let url, mbid: String?; let needsGenre: Bool }`
- `known()` = `{songId:{label:String,genres:[String],from:String}}`, kept in `file` (JSON, atomic, saved every 20 answers and at stop), resumes where it stopped;
  "nothing found" is remembered too (retry after 30 days, or if a Discogs token was added since).
- `progress(["done":n,"total":n,"found":n,"now":"artist - album","new":{songId:{label,genres}}])` on the main queue, at most 4 a second; last call has `"finished":true`.
- Order: Bandcamp url -> MusicBrainz id -> Discogs search (only with token) -> MusicBrainz search.

## app/Sources/Tempo.swift

- `Tempo.listen(path) -> Heard?`, safe on many threads. `tests/bench.swift` compares with tempos already in the library.
