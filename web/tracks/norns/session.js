// A norns script kept running on the Mac (lua.start / lua.send / lua.stop), read line by line.
// Pure: no DOM, so node tests can drive it with a fake api that spawns luajit itself.
//
//   const s = new Session(api)                 api = ww.api
//   await s.start(code); await s.sync()        init() and redraw() have run
//   await s.send(['enc 2 3', 'tick 500']); await s.sync()
//   s.oled.front (the screen), s.sounds, s.prints, s.errors, s.params
//   await s.stop()
import { Oled } from './oled.js';
import { parseLuaError } from '../lua/proto.js';

export const HARNESS = 'tracks/norns/harness.lua';

export class Session {
  constructor(api, { harness = HARNESS } = {}) {
    this.api = api; this.harness = harness; this.id = null; this.alive = false;
    this.listeners = { frame: [], sound: [], print: [], error: [], param: [] };
    this.clear();
  }
  clear() {
    this.oled = new Oled(); this.sounds = []; this.prints = []; this.errors = []; this.params = {}; this.order = [];
    this.engine = { amp: 0.3, release: 0.5, cutoff: 1000, pw: 0.5, pan: 0, gain: 2 }; this.engineName = null;
    this.synced = 0; this.n = 0; this.ready = false; this.buf = ''; this.lines = 0;
  }
  on(kind, f) { this.listeners[kind].push(f); }
  fire(kind, x) { for (const f of this.listeners[kind]) { try { f(x); } catch (e) {} } }

  async start(code) {
    await this.stop();
    this.clear();
    const r = await this.api('lua.start', { code, harness: this.harness, wait: 60 });
    if (!r || !r.id) return { ok: false, error: (r && (r.errors || r.error)) || 'the Mac couldn\'t start LuaJIT' };
    this.id = r.id; this.alive = r.alive !== false;
    this.feed(r.out || '', r.err || '');
    return { ok: true };
  }
  async send(lines, wait = 15) {
    if (!this.id) return;
    const r = await this.api('lua.send', { id: this.id, lines, wait });
    if (!r || r.ok === false) { this.alive = false; return; }
    this.alive = r.alive !== false;
    this.feed(r.out || '', r.err || '');
  }
  /** wait until the script has handled everything sent so far */
  async sync(timeout = 5000) {
    if (!this.id) return false;
    const n = ++this.n, t0 = Date.now();
    await this.send(['sync ' + n]);
    while (this.synced < n && this.alive && Date.now() - t0 < timeout) await this.send([], 25);
    return this.synced >= n;
  }
  async stop() {
    if (this.id) { const id = this.id; this.id = null; this.alive = false; try { await this.api('lua.stop', { id }); } catch (e) {} }
  }

  feed(out, err) {
    if (err) for (const l of String(err).split('\n')) if (l.trim()) this.addError(l);
    this.buf += out;
    let i;
    while ((i = this.buf.indexOf('\n')) >= 0) { const l = this.buf.slice(0, i); this.buf = this.buf.slice(i + 1); this.line(l); }
  }
  addError(msg) {
    const e = parseLuaError(msg, 'script.lua');
    const item = { raw: msg, line: e.line, friendly: e.friendly };
    this.errors.push(item); this.fire('error', item);
  }
  line(l) {
    this.lines++;
    if (l.startsWith('print ')) { const t = l.slice(6); this.prints.push(t); this.fire('print', t); return; }
    if (l.startsWith('error ')) return this.addError(l.slice(6));
    if (l.startsWith('sync ')) { this.synced = Math.max(this.synced, +l.slice(5)); return; }
    if (l === 'ready') { this.ready = true; return; }
    if (l.startsWith('engine_name ')) { this.engineName = l.slice(12); return; }
    if (l.startsWith('engine ')) {
      const [, cmd, v] = l.split(' ');
      if (cmd === 'hz') { const s = { hz: +v, ...this.engine }; this.sounds.push(s); this.fire('sound', s); }
      else if (cmd in this.engine || /^\w+$/.test(cmd)) this.engine[cmd] = +v;
      return;
    }
    if (l.startsWith('midi note_on ')) { const [, , n, v] = l.split(' '); const s = { hz: 440 * Math.pow(2, (+n - 69) / 12), midi: +n, ...this.engine }; this.sounds.push(s); this.fire('sound', s); return; }
    if (l.startsWith('pdef\t')) { const [, id, name, kind] = l.split('\t'); if (!this.params[id]) this.order.push(id); this.params[id] = { id, name, kind, text: '' }; this.fire('param', this.params[id]); return; }
    if (l.startsWith('pval\t')) { const [, id, text] = l.split('\t'); if (this.params[id]) { this.params[id].text = text; this.fire('param', this.params[id]); } return; }
    if (this.oled.cmd(l)) this.fire('frame', this.oled);
  }
  /** what a check sees right now */
  snap(prev) {
    const p = prev || { sounds: 0, prints: 0, errors: 0 };
    return {
      screen: this.oled.front.slice(), texts: this.oled.shown.texts.map(t => t.s), textAt: this.oled.shown.texts.slice(),
      rects: this.oled.shown.rects, frames: this.oled.frames,
      sounds: this.sounds.slice(p.sounds.length !== undefined ? p.sounds.length : p.sounds), prints: this.prints.slice(p.printsN || 0),
      params: JSON.parse(JSON.stringify(this.params)), soundsN: this.sounds.length, printsN: this.prints.length,
    };
  }
}

/**
 * Start a script, send each group of step.events (a list of lists of lines), and snapshot the
 * screen, sounds and prints after the start and after each group. Leaves the session running.
 */
export async function runScript(session, code, step = {}) {
  const st = await session.start(code);
  if (!st.ok) return { ok: false, error: st.error, code, snaps: [] };
  await session.sync();
  const snaps = [];
  const take = () => { const prev = snaps[snaps.length - 1]; const s = session.snap(prev && { sounds: prev.soundsN, printsN: prev.printsN }); snaps.push(s); };
  take();
  for (const group of step.events || []) { await session.send(group); await session.sync(); take(); }
  const err = session.errors[0];
  const last = snaps[snaps.length - 1];
  return {
    ok: !err && session.ready, code, snaps, last, screen: last.screen, texts: last.texts,
    sounds: session.sounds.slice(), prints: session.prints.slice(), params: last.params, engine: session.engineName, engineState: { ...session.engine },
    error: err ? err.friendly : session.ready ? undefined : 'the script didn\'t start (no answer from LuaJIT)',
    line: err && err.line,
    output: session.prints.join('\n') + (err ? (session.prints.length ? '\n' : '') + err.raw : ''),
  };
}

/** C that embeds Lua (c.run with lua: true): what it printed, and every frame it dumped */
export async function runMatron(api, code) {
  const r = await api('c.run', { code, lang: 'c', mode: 'main', lua: true, seconds: 5 });
  if (!r || r.ok === undefined) return { ok: false, error: 'the Mac didn\'t answer', code, frames: [] };
  if (r.stage === 'compile') return { ok: false, stage: 'compile', errors: r.errors, code, frames: [] };
  const frames = [], text = [];
  const lines = String(r.stdout || '').split('\n');
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].trim() === 'frame') { frames.push(Oled.fromHex(lines.slice(i + 1, i + 65))); i += 64; }
    else if (lines[i].trim()) text.push(lines[i]);
  }
  const res = { ok: !!r.ok, stage: 'run', code, frames, text, stdout: r.stdout || '', stderr: r.stderr || '', output: text.join('\n').slice(0, 4000) };
  if (r.stderr) res.output += (res.output ? '\n' : '') + r.stderr.slice(0, 1000);
  if (r.timedOut) res.error = 'It ran for 10 seconds: is the event loop waiting for events that never come?';
  else if (!r.ok) res.error = 'The program stopped with a problem (status ' + r.status + ').';
  if (frames.length) res.output += (res.output ? '\n' : '') + `(${frames.length} frame${frames.length === 1 ? '' : 's'} drawn on the screen)`;
  return res;
}
