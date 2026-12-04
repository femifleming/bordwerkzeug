// The paper bench: sends your PostScript to Ghostscript and shows the page it drew, big and crisp,
// with a grid of coordinates you can switch on and a readout of where your pointer is (in points).
// Under the page: what was left on the operand stack. A program that writes to (%stdout) is run
// for its bytes instead; if they make a WAV file, you hear it and see its shape.
import { wrapForPage, parseOutput, stdoutError, pageLooker, K, PAGE } from './ps.js';
import { parseWav, b64bytes, drawOverview } from '../stack/wav.js';

export function paperBench(el, ww, ctx) {
  const { h, api, audio } = ww;
  const img = h('img', { class: 'paper-img', alt: 'the page Ghostscript drew' });
  const grid = h('canvas', { class: 'paper-grid' });
  const blank = h('div', { class: 'paper-blank' }, 'run your program to draw the page');
  const sheet = h('div', { class: 'paper-sheet' }, blank, img, grid);
  const where = h('span', { class: 'paper-where' }, '');
  let showGrid = true;
  const gridBtn = h('button', { class: 'btn ghost small on', onclick: () => { showGrid = !showGrid; gridBtn.classList.toggle('on', showGrid); drawGrid(); } }, '# grid');
  const stackRow = h('div', { class: 'paper-stack' });
  const soundBox = h('div', { class: 'paper-sound' });
  const pageBox = h('div', { class: 'paper-pagebox' },
    h('div', { class: 'panel-title paper-head' }, h('span', {}, 'the page'), h('span', { class: 'paper-tools' }, where, gridBtn)),
    sheet);
  const stackBox = h('div', {}, h('div', { class: 'panel-title' }, 'left on the operand stack (bottom → top)'), stackRow);
  el.replaceChildren(h('div', { class: 'paper-bench' }, pageBox, stackBox, soundBox));
  const pageMode = on => { pageBox.style.display = on ? '' : 'none'; stackBox.style.display = on ? '' : 'none'; if (on) setTimeout(drawGrid, 0); };

  let W = PAGE[0], H = PAGE[1], player = null, raf = 0;
  sheet.style.aspectRatio = `${W} / ${H}`;
  drawStack([]);

  function drawGrid() {
    const r = sheet.getBoundingClientRect(), dpr = globalThis.devicePixelRatio || 1;
    grid.width = Math.max(1, Math.round(r.width * dpr)); grid.height = Math.max(1, Math.round(r.height * dpr));
    const g = grid.getContext('2d');
    g.clearRect(0, 0, grid.width, grid.height);
    if (!showGrid || !r.width) return;
    const s = grid.width / W;
    g.save();
    g.font = `${10 * dpr}px Plex, monospace`;
    for (let x = 0; x <= W; x += 25) {
      g.strokeStyle = x % 100 === 0 ? 'rgba(40,120,200,.38)' : x % 50 === 0 ? 'rgba(40,120,200,.2)' : 'rgba(40,120,200,.08)';
      g.beginPath(); g.moveTo(x * s + .5, 0); g.lineTo(x * s + .5, grid.height); g.stroke();
      if (x % 100 === 0 && x) { g.fillStyle = 'rgba(30,90,160,.8)'; g.fillText(String(x), x * s + 3 * dpr, grid.height - 4 * dpr); }
    }
    for (let y = 0; y <= H; y += 25) {
      const py = grid.height - y * s;
      g.strokeStyle = y % 100 === 0 ? 'rgba(40,120,200,.38)' : y % 50 === 0 ? 'rgba(40,120,200,.2)' : 'rgba(40,120,200,.08)';
      g.beginPath(); g.moveTo(0, py + .5); g.lineTo(grid.width, py + .5); g.stroke();
      if (y % 100 === 0 && y) { g.fillStyle = 'rgba(30,90,160,.8)'; g.fillText(String(y), 3 * dpr, py - 3 * dpr); }
    }
    g.fillStyle = 'rgba(200,60,40,.9)'; g.beginPath(); g.arc(0, grid.height, 5 * dpr, 0, Math.PI * 2); g.fill();
    g.fillText('0 0', 7 * dpr, grid.height - 7 * dpr);
    g.restore();
  }
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => drawGrid()) : null;
  ro && ro.observe(sheet);
  setTimeout(drawGrid, 0);

  sheet.addEventListener('mousemove', e => {
    const r = sheet.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width * W, y = H - (e.clientY - r.top) / r.height * H;
    where.textContent = `x ${Math.round(x)}  y ${Math.round(y)}`;
  });
  sheet.addEventListener('mouseleave', () => { where.textContent = ''; });

  function drawStack(items) {
    stackRow.replaceChildren(...(items.length ? items.map((v, i) => h('span', { class: 'paper-cell' + (i === items.length - 1 ? ' top' : '') }, v))
      : [h('span', { class: 'paper-none' }, 'empty (that\'s tidy)')]));
  }

  function stopSound() { cancelAnimationFrame(raf); if (player) player.stop(); player = null; }

  function showSound(wav, info) {
    soundBox.replaceChildren();
    if (!wav) { if (info) soundBox.append(h('div', { class: 'panel-title' }, 'what it printed'), h('div', { class: 'paper-none' }, info)); return; }
    const c = h('canvas', { class: 'paper-wave', width: 840, height: 120 });
    const play = () => {
      stopSound();
      if (audio.muted) return;
      player = audio.play(wav.samples, wav.rate);
      const t0 = audio.now, len = wav.frames / wav.rate;
      const tick = () => { const p = (audio.now - t0) / len; drawOverview(c, wav.samples, { color: '#c9b98f', at: Math.min(1, p) }); if (p < 1 && player) raf = requestAnimationFrame(tick); };
      tick();
    };
    soundBox.append(h('div', { class: 'panel-title' }, 'the WAV it printed'), c,
      h('div', { class: 'paper-row' }, h('button', { class: 'btn small', onclick: play }, '▶ play'), h('button', { class: 'btn ghost small', onclick: stopSound }, '■'),
        h('span', { class: 'paper-none' }, `${(wav.frames / wav.rate).toFixed(1)} s · ${wav.rate} samples a second · ${wav.bits}-bit`)));
    drawOverview(c, wav.samples, { color: '#c9b98f' });
    play();
  }

  async function look(png) {
    const im = new Image();
    im.src = 'data:image/png;base64,' + png;
    try { await im.decode(); } catch (e) { return null; }
    const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight;
    const g = c.getContext('2d'); g.drawImage(im, 0, 0);
    return pageLooker(g.getImageData(0, 0, c.width, c.height), K);
  }

  const self = {
    ownsEditor: false,           // said out loud: the app's layout toggle wants a real false here
    step(s) { if (s && s.code !== undefined) pageMode(!/\(%stdout\)/.test(s.code)); },
    async run(code, step) {
      stopSound();
      const asStdout = (step && step.as === 'stdout') || /\(%stdout\)/.test(code);
      pageMode(!asStdout);
      if (asStdout) {
        const r = await api('ps.run', { code, as: 'stdout' });
        let bytes = b64bytes(r.stdout || '');
        const err = stdoutError(bytes, code);
        if (err) bytes = bytes.subarray(0, Math.max(0, err.at));
        const wav = bytes.length >= 12 && String.fromCharCode(...bytes.subarray(0, 4)) === 'RIFF' ? parseWav(bytes) : null;
        const text = !wav ? Array.from(bytes.subarray(0, 2000), b => b < 32 && b !== 10 ? '·' : String.fromCharCode(b)).join('') : '';
        showSound(wav && wav.ok ? wav : null, !wav ? (text || 'nothing') : (wav.ok ? '' : wav.error));
        drawStack([]);
        const error = err ? err.message : (r.ok === false && !bytes.length ? (r.stderr || r.errors || r.error || 'Ghostscript stopped') : (wav && !wav.ok ? wav.error : undefined));
        return { ok: !error, error, line: err && err.line, output: wav && wav.ok ? `wrote ${bytes.length} bytes: a WAV file, ${(wav.frames / wav.rate).toFixed(1)} seconds` : text,
          bytes, wav: wav && wav.ok ? wav : null, mode: 'stdout', code };
      }
      soundBox.replaceChildren();
      const w = wrapForPage(code);
      const r = await api('ps.run', { code: w.text, as: 'png' });
      if (!r.png && !r.stdout && r.ok === false) return { ok: false, error: r.errors || r.error || r.stderr || 'Ghostscript didn\'t run', code };
      const out = parseOutput(r.stdout || '', code, w.skip);
      drawStack(out.stack);
      let page = null;
      if (r.png) {
        img.src = 'data:image/png;base64,' + r.png;
        blank.style.display = 'none'; img.style.display = 'block';
        page = await look(r.png);
        if (page && (page.W !== W || page.H !== H)) { W = page.W; H = page.H; sheet.style.aspectRatio = `${W} / ${H}`; }
        drawGrid();
      }
      const error = out.error ? out.error.message : undefined;
      return {
        ok: !error, error, line: out.error && out.error.line, errorName: out.error && out.error.name,
        output: out.printed.replace(/\n$/, ''), printed: out.printed, stack: out.stack, png: r.png, page: { w: W, h: H },
        ink: page ? page.ink : () => 0, pixel: page ? page.pixel : () => [255, 255, 255], code,
      };
    },
    stop() { stopSound(); },
    destroy() { stopSound(); ro && ro.disconnect(); },
  };
  autorun(self, ctx);
  return self;
}

/** for screenshots: #/learn/<track>/<lesson>?autorun runs the editor's code as soon as the bench is up */
function autorun(bench, ctx) {
  if (typeof location === 'undefined' || !/[?&]autorun/.test(location.hash) || !ctx || !('code' in ctx)) return;
  setTimeout(() => bench.run(ctx.code, {}), 400);
}
