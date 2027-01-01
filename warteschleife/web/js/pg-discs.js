// Discs: take titles off a DVD, tracks off a CD, and burn. Nothing is burned without a summary and a second click.
import { el, clear, toast, row } from './fx.js';
import { ask, D, S, clock, menu } from './app.js';
import { style } from './ui.js';

const PRESETS = [['copy', 'mkv, as it is'], ['h264', 'h264'], ['h265', 'h265'], ['medium', '720p mp4'], ['small', '480p mp4']];
const KINDS = [['audio', 'audio cd'], ['data', 'data disc'], ['iso', 'disc image'], ['video', 'video dvd']];
let page, left, mid, right, list, drives = { volumes: [], drive: '' }, preset = 'copy', format = 'flac';
let kind = 'audio', files = [], gap = true, plan = null;

const fail = (e) => toast(e.message);
const button = (text, fn) => el('button', { text, onclick: fn });
const pickRow = (label, on, fn) => row(label, on ? '●' : '', fn, { cls: on ? 'on' : '' });
const base = (p) => p.split('/').filter(Boolean).pop();

async function scan() { drives = await ask('disc.drives').catch(() => drives); side(); }
async function choose(k) { const p = await ask('choose', { kind: k, text: 'a dvd folder or image' }); if (p?.length) openDvd(p[0]); }
async function openDvd(path) {
  clear(mid).append(el('div.cap', { text: 'reading the disc' }));
  try {
    const d = await ask('disc.open', { path });
    clear(mid).append(el('div.cap', { text: base(path) }), ...d.titles.map((t) => {
      const audio = new Set(t.audio.map((_, i) => i)), subs = new Set(t.subs.map((_, i) => i));
      const boxes = (names, on, what) => names.map((n, i) => row(`${what} ${i + 1}  ${n}`, 'keep', (e, r) => { on.has(i) ? on.delete(i) : on.add(i); r.classList.toggle('on', on.has(i)); }, { cls: 'on' }));
      return el('div.fl-title', {}, el('div.cap', { text: `title ${t.n}  ${clock(t.seconds)}` }), ...boxes(t.audio, audio, 'sound'), ...boxes(t.subs, subs, 'subtitles'),
        el('div.dl-pick', {}, button('take this title', () => ask('disc.rip', { path: d.dir, n: t.n, seconds: t.seconds, preset, audio: [...audio], subs: [...subs], name: base(path).replace(/\.iso$/i, '') }).then(() => toast('added to the queue'), fail))));
    }));
  } catch (e) { clear(mid).append(el('div.fl-note', { text: e.message })); }
}
async function openCd(path) {
  clear(mid).append(el('div.cap', { text: 'reading the cd' }));
  try {
    const d = await ask('disc.cd', { path }), on = new Set(d.tracks.map((_, i) => i));
    const field = (v, label) => el('input.fl-in', { value: v || '', placeholder: label, 'aria-label': label, onkeydown: (e) => e.stopPropagation() });
    const artist = field(d.artist, 'artist'), album = field(d.album, 'album'), names = d.tracks.map((t) => field(t.name, 'title'));
    clear(mid).append(el('div.cap', { text: d.note }), artist, album, ...d.tracks.map((t, i) => el('div.fl-track', {}, el('input', { type: 'checkbox', checked: '', 'aria-label': 'take', onchange: (e) => (e.target.checked ? on.add(i) : on.delete(i)) }), names[i], el('span', { text: clock(t.seconds) }))),
      el('div.dl-pick', {}, button('take the marked tracks', () => ask('disc.ripcd', { artist: artist.value, album: album.value, format, tracks: d.tracks.map((t, i) => ({ ...t, name: names[i].value })).filter((_, i) => on.has(i)) }).then(() => toast('added to the queue'), fail))));
  } catch (e) { clear(mid).append(el('div.fl-note', { text: e.message })); }
}
async function add() { const p = await ask('choose', { kind: 'file', many: true, text: 'for the disc' }); if (p?.length) { files.push(...p); plan = null; side(); } }
async function look(extra = {}) { try { plan = await ask('disc.plan', { kind, files, gap, ...extra }); side(); } catch (e) { plan = null; side(); toast(e.message); } }
function side() {
  clear(left).append(el('div.cap', { text: 'take from' }),
    ...drives.volumes.map((v) => row(base(v.path), v.kind, () => (v.kind === 'cd' ? openCd(v.path) : openDvd(v.path)))),
    row('a dvd folder', '', () => choose('folder')), row('a disc image', '', () => choose('file')), row('look again', '', scan),
    el('div.cap', { text: 'video as' }), ...PRESETS.map(([k, n]) => pickRow(n, preset === k, () => { preset = k; side(); })),
    el('div.cap', { text: 'cd tracks as' }), ...['flac', 'mp3'].map((k) => pickRow(k, format === k, () => { format = k; side(); })),
    el('div.cap', { text: drives.drive.split('\n')[0] }));
  clear(right).append(el('div.cap', { text: 'burn' }), ...KINDS.filter(([k]) => k !== 'video' || drives.dvdauthor).map(([k, n]) => pickRow(n, kind === k, () => { kind = k; plan = null; side(); })),
    drives.dvdauthor ? null : el('div.cap', { text: 'video dvd: brew install dvdauthor' }),
    row('add files', '', add),
    S.lists?.length && kind === 'audio' ? row('add a playlist', '', () => { const b = right.getBoundingClientRect(); menu({ clientX: b.left - 260, clientY: b.top + 60 }, ['playlist', ...S.lists.map((l) => [l.name, '', () => { files.push(...(l.ids || l.songs || []).map((i) => S.byId.get(i)?.path).filter(Boolean)); plan = null; side(); }])]); }) : '',
    ...files.map((p, i) => row(base(p), '×', () => { files.splice(i, 1); plan = null; side(); })),
    files.length ? row('empty the list', '', () => { files = []; plan = null; side(); }) : '',
    kind === 'audio' ? pickRow('gaps of 2 s', gap, () => { gap = !gap; plan = null; side(); }) : '',
    row('show the summary', '', () => look()),
    plan ? el('div.cap', { text: `${plan.count} files, ${plan.seconds ? clock(plan.seconds) : (plan.bytes / 1e6).toFixed(0) + ' MB'}, needs ${plan.needs}. ${plan.warnings.join('. ')}` }) : '',
    plan ? row('burn now', '', () => ask('disc.burn', { kind, files, gap, go: plan.go }).then(() => { plan = null; side(); }, fail)) : '',
    plan && (kind === 'data' || kind === 'video') ? row('make an image instead', '', () => ask('disc.image', { kind, files }).then(() => toast('added to the queue'), fail)) : '');
}
async function queue() {
  if (S.page !== 'discs') return;
  const jobs = (await ask('load.list').catch(() => [])).filter((j) => ['rip', 'burn', 'image'].includes(j.kind));
  clear(list).append(...jobs.map((j) => row(j.name, j.state === 'running' ? j.note || (j.total ? Math.floor((j.done / j.total) * 100) + ' %' : 'running') : j.state, () => ask('load.remove', { id: j.id }).then(queue, fail), { title: 'click to stop and remove' })));
}
function build(node) {
  style('films'); style('downloads'); page = node;
  left = el('div.side'); right = el('div.side.flip'); mid = el('div.fl-discs', {}, el('div.fl-note', { text: 'choose a disc, a dvd folder or an image on the left' })); list = el('div.fl-queue');
  node.append(left, el('div.fl-mid', {}, mid, list), right);
  setInterval(queue, 1000);
}
export function draw(node) { if (page !== node) build(node); side(); scan(); queue(); }
export const boot = () => {};
