// The Teletype faceplate, drawn from YOUR interpreter's state: four TR lamps and four CV meters read
// your `outputs`, the eight trigger inputs call your `handle`, and (once you have a main loop) the
// bench calls your `tick()` every millisecond, the way the module's timer interrupt would.
// Each TR n with CV n plays a little voice: 0 V is C3 (130.8 Hz), and every volt is an octave.
import { labBench } from './lab.js';

const TYPES = ['triangle', 'square', 'sawtooth', 'sine'];
const GAIN = { triangle: 0.26, square: 0.07, sawtooth: 0.08, sine: 0.3 };
export const hz = v => Math.min(12000, 130.8128 * Math.pow(2, v));
const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export const noteOf = v => { const s = Math.round(v * 12) + 48; return NAMES[((s % 12) + 12) % 12] + (Math.floor(s / 12) - 1); };

/** the faceplate, as the lab's extra view */
export function faceplate(el, ww, { always = false } = {}) {
  const { h, audio } = ww;
  let fns = null, timer = 0, last = 0, seenPulses = 0, lit = [0, 0, 0, 0];
  const screen = h('pre', { class: 'tt-screen' });
  const inputs = [1, 2, 3, 4, 5, 6, 7, 8].map(n => h('button', { class: 'tt-jack in', title: 'trigger input ' + n + ': an event for script ' + n, onclick: () => trigger(n) }, h('i'), h('span', {}, n)));
  const lamps = [0, 1, 2, 3].map(() => h('span', { class: 'tt-led' }));
  const fill = [0, 1, 2, 3].map(() => h('i')), volt = [0, 1, 2, 3].map(() => h('b', {}, '0.00 V')), note = [0, 1, 2, 3].map(() => h('small', {}, 'C3'));
  const plate = h('div', { class: 'tt-plate' },
    h('div', { class: 'tt-brand' }, h('span', {}, 'teletype'), h('span', { class: 'tt-metro' }, 'drawn from your code')),
    screen,
    h('div', { class: 'tt-label' }, 'trigger inputs'),
    h('div', { class: 'tt-inputs' }, inputs),
    h('div', { class: 'tt-label' }, 'outputs'),
    h('div', { class: 'tt-trs' }, [0, 1, 2, 3].map(i => h('div', { class: 'tt-out' }, lamps[i], h('div', { class: 'tt-jack' }, h('i')), h('span', {}, 'TR ' + (i + 1))))),
    h('div', { class: 'tt-cvs' }, [0, 1, 2, 3].map(i => h('div', { class: 'tt-out cv' }, h('div', { class: 'tt-meter' }, fill[i]), volt[i], note[i], h('div', { class: 'tt-jack' }, h('i')), h('span', {}, 'CV ' + (i + 1))))),
    h('div', { class: 'tt-foot' }, 'TR n + CV n play voice n · 1 V per octave · 0 V = C3'));
  el.replaceChildren(plate);
  plate.style.display = 'none';

  function voice(ch, v) {
    if (audio.muted) return;
    const type = TYPES[(ch - 1) % 4];
    audio.tone(hz(v), 0.14, { type, gain: GAIN[type], when: audio.now + 0.01 });
  }
  function draw() {
    if (!fns) return;
    const o = fns.outputs;
    const cv = o && Array.isArray(o.cv) ? o.cv : [0, 0, 0, 0];
    const pulses = o && Array.isArray(o.pulses) ? o.pulses : [];
    for (; seenPulses < pulses.length; seenPulses++) {
      const p = pulses[seenPulses], ch = +(p && p.ch !== undefined ? p.ch : p);
      if (ch >= 1 && ch <= 4) { lit[ch - 1] = performance.now() + 90; voice(ch, (+cv[ch - 1] || 0) / 1638.4); }
    }
    for (let i = 0; i < 4; i++) {
      const v = Math.max(0, (+cv[i] || 0) / 1638.4);
      fill[i].style.height = Math.min(100, v * 10) + '%'; volt[i].textContent = v.toFixed(2) + ' V'; note[i].textContent = noteOf(v);
      lamps[i].classList.toggle('on', lit[i] > performance.now());
    }
    const vars = fns.vars || {};
    screen.textContent = [
      fns.now !== undefined ? 'TIME ' + fns.now + ' MS' : 'NO CLOCK YET',
      fns.metro ? 'M ' + fns.metro.ms + ' MS' : '',
      '',
      'X ' + (vars.X ?? '-') + '  Y ' + (vars.Y ?? '-') + '  Z ' + (vars.Z ?? '-') + '  T ' + (vars.T ?? '-'),
      'A ' + (vars.A ?? '-') + '  B ' + (vars.B ?? '-') + '  C ' + (vars.C ?? '-') + '  D ' + (vars.D ?? '-'),
    ].join('\n');
  }
  function trigger(n) {
    if (!fns) return;
    for (const j of [inputs[n - 1]]) { j.classList.remove('hit'); void j.offsetWidth; j.classList.add('hit'); }
    audio.ctx;
    try {
      if (Array.isArray(fns.queue) && fns.tick && timer) fns.queue.push({ t: fns.now, type: 'trigger', n });
      else if (fns.handle) fns.handle({ type: 'trigger', n });
      else if (fns.runScript) fns.runScript(String(n));
    } catch (e) { screen.textContent = 'ERROR\n' + e.message; }
    draw();
  }
  return {
    reset() { plate.style.display = 'none'; },
    stop() { clearInterval(timer); timer = 0; },
    /** after a run: show the plate if their code has outputs, and keep time if it has a main loop */
    attach(f, step, failing) {
      clearInterval(timer); timer = 0;
      fns = f; seenPulses = 0;
      const show = always || step.plate || step.live;
      plate.style.display = show && fns.outputs ? '' : 'none';
      if (!show || !fns.outputs) return;
      seenPulses = Array.isArray(fns.outputs.pulses) ? fns.outputs.pulses.length : 0;
      try {
        if (step.live && step.live.scene && fns.loadScene && !failing) { fns.loadScene(step.live.scene); fns.runScript && fns.runScript('I'); seenPulses = 0; }
      } catch (e) { screen.textContent = 'ERROR\n' + e.message; return; }
      draw();
      if (fns.tick && (step.live || always) && !failing) {
        last = performance.now();
        timer = setInterval(() => {
          const t = performance.now(), n = Math.min(200, Math.floor(t - last));
          last += n;
          try { for (let k = 0; k < n; k++) fns.tick(); } catch (e) { clearInterval(timer); screen.textContent = 'ERROR\n' + e.message; return; }
          draw();
        }, 10);
      } else timer = setInterval(draw, 50);
    },
  };
}

export function ttLab(names, opts = {}) {
  return (el, ww, ctx) => labBench(el, ww, ctx, { names, title: opts.title, extra: (x, w) => faceplate(x, w, opts), screenAlways: false });
}
