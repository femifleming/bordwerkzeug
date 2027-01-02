// Help: what every page does and how to use it. Plain text, one section a page; the button in a section opens that page.
import { go, foot } from './app.js';
import { $, el, clear, rise } from './fx.js';
import { style } from './ui.js';
/** [heading, page to open, [paragraphs or [what, how]]] */
export const HELP = [
  ['first steps', 'setup', ['The songs of the Music app are there when the app opens. Most of the sorting needs a bpm, a label and a country, and not every file says them.',
    ['find tempo and vibe', 'setup, app: listen to the songs. It listens to a minute of each, on this computer.'], ['find labels', 'setup, app: look up labels. Stop whenever you like; it goes on where it was.'], ['find countries', 'setup, app: look up countries. The map needs them.'], ['songs from elsewhere', 'library, sources: add a folder, or songs from rekordbox.'],
    'Your music files are never changed, except by the tags page, and there only when you press save.']],
  ['library', 'library', ['Choose genre, vibe, label and the rest at the sides; the list shows what fits. Double click plays a song and the list goes on from there.',
    ['sort', 'click a heading, click again to turn it round'], ['choose several songs', '⇧ click or ⌘ click'], ['keep what you chose', 'smart playlist, at the side. New songs that fit come in by themselves.'], ['everything else', 'right click a song: play next, put in a playlist, favourite, more like this, a radio from it'], ['a wrong bpm, genre or vibe', 'right click, then correct. Only the app remembers it, the file stays.']]],
  ['albums and vinyl', 'covers', ['Albums shows covers; open one to see its songs and play it. Vinyl is your Discogs collection as a crate to flip through. It needs your Discogs token, and what you change there changes at Discogs too.',
    ['flip through the crate', '← →, page up and down'], ['pull a record out', 'enter, or click it. If you have the album, it plays from there.'], ['add a record', 'type artist, title, number or barcode']]],
  ['playlists', 'playlists', ['A smart playlist follows its rules and fills itself. A fixed one holds the songs you put in it. Suggestions on the right are made from your library; press keep to make one yours.',
    ['to the iPhone', 'send to Music. The list appears there in the folder "warteschleife"; tick that folder when you sync the phone in Finder.'], ['to rekordbox', 'your playlists are written to a file called rekordbox.xml by themselves; choose it in rekordbox, preferences, advanced, database, rekordbox xml'], ['from words', 'write how it is outside or in your head, and hear what fits. Say which songs did and it learns your words.']]],
  ['the map', 'map', ['Every artist with a known country has a place. Drag to move, scroll to come closer. The map goes along with the song that plays.', ['fly to a song', 'type its name in the search field of the map'], ['a part of the world', '⇧ drag round it, then play it or keep it as a playlist']]],
  ['discover and downloads', 'discover', ['Finds looks for new music near what you play. Downloads takes torrents, web addresses and pages with video or sound. Only fetch what you may.']],
  ['radio', 'radio', ['Stations made from your own library, a neural one that learns from what you skip, shortwave receivers of people all over the world, and internet radio.',
    ['record', 'the record button, on the shortwave and world pages'], ['what is this song', 'world: find this song looks for it in the shops and on the web'], ['tune shortwave', '← →, with ⇧ ten steps at once']]],
  ['the playing song', 'playing', ['Now shows the song and what comes next. Deep shows all there is to know about one song. About tells of artist, label and album, with the sources.',
    ['lyrics', 'click a line to play from there. Words that come too early or late: words sooner, words later.'], ['own words', 'paste them, or drop a .lrc file on the page']]],
  ['pictures', 'visuals', ['The pictures move with the sound. The buttons go when the mouse rests and come back when it moves. In the colour button are the palettes.',
    ['next, last picture', '→ ←'], ['another group', '↓ ↑'], ['two pictures as one', 'm'], ['only the picture', 'f, or double click; esc brings everything back'], ['favourite', 'right click a picture, or the heart'], ['change by themselves', 'change by itself: within the group, favourites or all'],
    'The music video comes from the web and has no sound of its own. Some have an intro or another cut, and then the picture runs beside the song. Set it once and it stays right for that song:',
    ['the video is late', 'video is late, or the key . moves it a quarter of a second ahead'], ['the video is early', 'video is early, or the key , moves it back'], ['a long intro', 'the button between them moves it by 1 to 30 seconds']]],
  ['films', 'films', ['Open a film, or drop it on the page. Subtitles can be dropped on a film that is open.', ['play, pause', 'space'], ['ten seconds', '← →, with ⇧ three, with control sixty'], ['speed', '[ and ], = for normal'], ['subtitles, sound track', 'v and b'], ['sound against picture', 'j and k'], ['full screen', 'f'], ['the collection', 'films, library: give it a folder with films. Title and year come from the file name.'], ['discs', 'take titles off a DVD or tracks off a CD, and burn. Nothing burns without a summary and a second click.']]],
  ['tags', 'tags', ['Change the tags of many files at once. Nothing happens to the files until you press save, and undo puts them back.', ['look up', 'finds an album by its name, or a song by its sound']]],
  ['sound and transitions', 'eq', ['Sound is the equaliser, with a profile for every pair of speakers and every room. Transitions are how one song goes into the next; draw your own curves, and hear them with try it now.']],
  ['look', 'setup', ['Colours, light or dark, and the Windows Vista skin are in setup, app. A theme for all Bordwerkzeug apps is worn by every one of them.', ['order of the tabs', 'drag them']]],
  ['keys', null, [['play, pause', 'space'], ['next, previous song', '⌘→ ⌘←'], ['search', '⌘K or /'], ['favourite', '⌘L'], ['shuffle, repeat', '⇧⌘S, ⇧⌘R'], ['pages', '⌘1 to ⌘0'], ['full screen', '⌘F, out with esc']]],
  ['when something is wrong', null, [['no songs', 'system settings, privacy and security, media and Apple Music: switch warteschleife on. Then setup, app: read the library again.'], ['a song does not play', 'it may not be on this computer. Load it in Music first.'], ['pictures do not hear the microphone', 'system settings, privacy and security, microphone: switch warteschleife on'], ['no music video', 'not every song has one. Your last picture plays instead.'],
    'What the app learns is in Library, Application Support, warteschleife, in your home folder. Copy that folder and you have a backup.']],
];
export function draw(node, fresh) {
  style('help');
  const parts = HELP.map(([name, page, lines]) => el('section', {}, el('h2', { text: name }), ...lines.map((l) => Array.isArray(l) ? el('dl', {}, el('dt', { text: l[0] }), el('dd', { text: l[1] })) : el('p', { text: l })), page ? el('button.tab', { text: 'open this page', onclick: () => go(page) }) : null));
  clear(node).append(el('nav.hp-list', { 'aria-label': 'help' }, ...HELP.map(([name], i) => el('button.row.act', { onclick: () => parts[i].scrollIntoView({ block: 'start' }) }, el('span.l', { text: name })))), el('div.mainfield.hp', {}, ...parts));
  if (fresh) rise($('.hp-list', node)?.children || []); foot();
}
