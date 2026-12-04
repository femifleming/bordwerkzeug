// The lua bench: sends your Lua to LuaJIT on the Mac (ww.api('lua.run')), then plays and draws
// the note / rest / hit / hz / at lines it printed (see proto.js). Checks read the printed lines.
import { runLua } from './proto.js';

const DRUM = { kick: '#ef9a7b', snare: '#e8d27a', hat: '#9fd6b0' };

export function luaBench(el, ww, ctx) {
  const { h, audio, mtof } = ww;
  const roll = h('canvas', { class: 'lua-roll', width: 900, height: 300 });
  const info = h('div', { class: 'readout' }, 'run your Lua: lines like note 60 0.25 play here');
  let last = null, raf = 0, t0 = 0;
  const again = h('button', { class: 'btn ghost small', disabled: true, onclick: () => last && play(last) }, '▶ play again');
  el.replaceChildren(h('div', { class: 'panel-title' }, 'what your Lua played'), roll, h('div', { class: 'knob-row' }, again), info,
    h('div', { class: 'lua-key' }, h('code', {}, 'note 60 0.25'), h('code', {}, 'rest 0.25'), h('code', {}, 'hit kick 0.25'), h('code', {}, 'hz 440 0.5'), h('code', {}, 'at 1.5')));

  function draw(r, head = -1) {
    const g = roll.getContext('2d'), W = roll.width, H = roll.height;
    g.fillStyle = '#0b0c14'; g.fillRect(0, 0, W, H);
    const ev = (r && r.events || []).filter(e => e.kind !== 'rest').slice(0, 2000);
    if (!ev.length) { g.fillStyle = '#5b6080'; g.font = '16px monospace'; g.fillText('no notes yet', 20, 34); return; }
    const end = Math.max(1, r.end), lanes = 46, top = 10, bottom = H - lanes - 6;
    const pitched = ev.filter(e => e.kind !== 'hit').map(e => e.kind === 'note' ? e.midi : 69 + 12 * Math.log2(e.hz / 440));
    const lo = Math.min(...pitched, 60) - 2, hi = Math.max(...pitched, 72) + 2;
    for (let b = 0; b <= end; b += 0.5) { const x = b / end * W; g.fillStyle = b % 1 ? '#151827' : '#1d2136'; g.fillRect(x, 0, 1, H); }
    g.fillStyle = '#12142a'; g.fillRect(0, H - lanes - 2, W, lanes + 2);
    for (const e of ev) {
      const x = e.at / end * W, w = Math.max(3, e.dur / end * W - 2);
      if (e.kind === 'hit') {
        const lane = { kick: 2, snare: 1, hat: 0 }[e.drum];
        g.fillStyle = DRUM[e.drum]; g.fillRect(x, H - 14 - lane * 14, Math.max(4, Math.min(w, 10)), 10);
      } else {
        const p = e.kind === 'note' ? e.midi : 69 + 12 * Math.log2(e.hz / 440);
        const y = top + (hi - p) / (hi - lo) * (bottom - top);
        g.fillStyle = '#9fb0ff'; g.shadowColor = '#6f84ff'; g.shadowBlur = 8; g.fillRect(x, y - 4, w, 8); g.shadowBlur = 0;
      }
    }
    if (head >= 0) { g.fillStyle = '#eef1ff'; g.fillRect(head / end * W, 0, 2, H); }
  }

  function play(r) {
    audio.stopAll(); cancelAnimationFrame(raf);
    if (audio.muted) return;
    const start = audio.now + 0.06;
    let n = 0;
    for (const e of r.events) {
      if (e.at > 60 || n > 600) break;
      const when = start + e.at;
      if (e.kind === 'note') { audio.tone(mtof(e.midi), Math.max(0.05, e.dur * 0.92), { when, gain: 0.22 }); n++; }
      else if (e.kind === 'hz') { audio.tone(e.hz, Math.max(0.05, e.dur * 0.92), { when, gain: 0.2 }); n++; }
      else if (e.kind === 'hit') { audio.hit(e.drum, { when, gain: 0.45 }); n++; }
    }
    t0 = start;
    const tick = () => { const t = audio.now - t0; draw(r, Math.max(0, t)); if (t < r.end + 0.2) raf = requestAnimationFrame(tick); else draw(r); };
    tick();
  }

  draw(null);
  return {
    async run(code, step) {
      const r = await runLua(ww.api, code, { stdin: step && step.stdin, seconds: (step && step.seconds) || 5 });
      last = r; draw(r);
      again.disabled = !(r.events && r.events.length);
      info.textContent = r.error ? 'LuaJIT stopped with a problem (the console says where)' :
        `${r.sounding || 0} sounds · ${(r.end || 0).toFixed(2)} s · ran in ${r.ms || 0} ms` + ((r.text || []).length ? ` · ${r.text.length} other lines printed` : '');
      if (r.events && r.events.length) play(r);
      return r;
    },
    stop() { cancelAnimationFrame(raf); audio.stopAll(); last && draw(last); },
    destroy() { cancelAnimationFrame(raf); },
  };
}
