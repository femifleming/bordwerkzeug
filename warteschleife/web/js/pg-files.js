// Sources: folders outside the Music library whose songs join the collection.
import { ask, load, on, menu, foot, S } from './app.js';
import { $, el, clear, toast, rise, spaced } from './fx.js';
import { style } from './ui.js';
let state = null, note = '';
const tell = (e) => toast(e.message || String(e));
export function boot() {
  on('folders', async (e) => { note = e.end ? (e.error || '') : `reading ${spaced(e.done)} of ${spaced(e.total)}`; if (e.end) { if (e.error) toast(e.error); await load(true, true); } if (S.page === 'files') draw($('#pg-files')); });
  on('tempo', (e) => { note = e.end || e.done >= e.total ? '' : `tempo: ${spaced(e.done)} of ${spaced(e.total)}`; const n = $('#pg-files .note'); if (n) n.textContent = note; });
}
const add = async () => { try { for (const path of await ask('choose', { kind: 'folder', text: 'a folder with music', many: true })) await ask('folders.add', { path }); draw($('#pg-files')); } catch (e) { tell(e); } };
export async function draw(node, fresh) {
  style('workshop'); try { state = await ask('folders.list'); } catch (e) { return tell(e); }
  const none = S.songs.filter((s) => s.path && !s.bpm).map((s) => s.path);
  const list = state.folders.map((f) => el('div.foldrow', {}, el('span', { text: f.path, title: f.path }), el('span', { text: f.gone ? 'not connected' : `${spaced(f.songs)} songs` }), el('span.tab', { text: 'remove', onclick: (e) => menu(e, ['the files stay where they are', ['take this folder out', '', async () => { await ask('folders.remove', { path: f.path }); await load(true, true); draw(node); }]]) })));
  clear(node).append(el('div.mainfield.ws', {}, el('div.top', {}, el('span', { text: String(state.folders.length) }), el('span.name', { text: 'sources' }), el('span.note', { text: note || (state.scanning ? 'reading' : 'the music library is always in') })),
    el('div.acts', {}, el('button.tab', { text: 'add a folder', onclick: add }), el('button.tab', { text: 'read again', onclick: () => ask('folders.scan').catch(tell) }),
      el('button.tab' + (state.rekordbox ? '.on' : ''), { text: 'songs from rekordbox', onclick: async () => { try { await ask('folders.rekordbox', { on: !state.rekordbox }); await load(true, true); draw(node); } catch (e) { tell(e); } } }),
      none.length ? el('button.tab', { text: `find the tempo of ${spaced(none.length)} songs`, onclick: () => ask('tempo.all', { paths: none }).then(() => toast('working on it; you can go on'), tell) }) : null, el('button.tab', { text: 'stop', onclick: () => ask('tempo.stop').catch(tell) })),
    el('div.scrolls', {}, ...(list.length ? list : [el('div.empty', { text: 'add a folder and its songs join your collection' })]))));
  if (fresh) rise(list); foot();
}
