// Every page of the app. The five on the left and the five on the right are the tabs; what is inside them opens under them.
// A page with `from` lives in its own module: export draw(node, fresh), and leave() if something has to stop when it closes.
export const TOP = [
  { id: 'library', subs: [{ id: 'library', name: 'songs' }, { id: 'favourites' }, { id: 'covers', name: 'albums', from: './pg-covers.js' }, { id: 'vinyl', from: './pg-vinyl.js' }, { id: 'files', name: 'sources', from: './pg-files.js' }] },
  { id: 'playlists', subs: [{ id: 'playlists', name: 'playlists' }, { id: 'words', name: 'from words', from: './pg-words.js' }] },
  { id: 'map', subs: [{ id: 'map', from: './pg-map.js' }] },
  { id: 'discover', subs: [{ id: 'discover', name: 'finds' }, { id: 'downloads', from: './pg-downloads.js' }] },
  { id: 'radio', subs: [{ id: 'radio', name: 'stations' }, { id: 'neural', from: './pg-neural.js' }, { id: 'shortwave', from: './pg-shortwave.js' }, { id: 'world', from: './pg-world.js' }] },
  { id: 'playing', subs: [{ id: 'playing', name: 'now' }, { id: 'song', name: 'deep', from: './pg-song.js' }, { id: 'lyrics', from: './pg-lyrics.js' }, { id: 'about', from: './pg-about.js' }] },
  { id: 'visuals', subs: [{ id: 'visuals', name: 'pictures', from: './pg-visuals.js' }, { id: 'hydra', from: './pg-hydra.js' }] },
  { id: 'films', subs: [{ id: 'films', name: 'player', from: './pg-films.js' }, { id: 'filmlib', name: 'library', from: './pg-filmlib.js' }, { id: 'discs', from: './pg-discs.js' }] },
  { id: 'workshop', subs: [{ id: 'tags', from: './pg-tags.js' }] },
  { id: 'setup', subs: [{ id: 'setup', name: 'app' }, { id: 'eq', name: 'sound', from: './pg-eq.js' }, { id: 'mix', name: 'transitions', from: './pg-mix.js' }, { id: 'help', from: './pg-help.js' }] },
];
export const SUBS = Object.fromEntries(TOP.flatMap((t) => t.subs.map((s) => [s.id, { ...s, top: t.id }])));
/** modules that take part from the start; each may export boot() */
export const BOOT = ['./eq.js', './mix.js', './pg-files.js', './pg-song.js', './pg-tags.js', './pg-lyrics.js', './pg-about.js', './pg-shortwave.js', './pg-world.js', './skies.js', './pg-words.js', './clip.js', './pg-films.js', './pg-downloads.js'];
/** places where modules add to the app: songMenu (songs) => [menu items]; song (song) a new one started; setup () => [nodes] for the app page; stations () => [{name, info, ids()}] */
export const hooks = { songMenu: [], song: [], setup: [], stations: [] };
