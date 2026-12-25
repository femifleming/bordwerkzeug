// Which language model is asked, and one way of asking it. The Mac has a model of its own (macOS 26 and later): it needs
// no server and nothing leaves the computer, so it is the first choice. Setup can pick a server instead (LM Studio, or any
// address that speaks the same language); where the Mac has no model, the server is what there is.
import { S, call, set } from './state.js';
import { uid } from '../core/model.js';
import { confirmBox } from './dialogs.js';
import { isLocal } from '../core/organise.js';

export const macHasOne = () => S.info.apple === '';
// room: how many characters of text a question may carry. The Mac's model reads about 4000 tokens, answer included.
export function brain() {
  if (set().brain !== 'server' && macHasOne()) return { endpoint: 'apple', model: '', local: true, mac: true, name: "this Mac's own model", room: 6500 };
  const endpoint = set().endpoint || '';
  let host = endpoint; try { host = new URL(endpoint).host; } catch (e) { /* as it was typed */ }
  return { endpoint, model: set().model || '', local: isLocal(endpoint), mac: false, name: host || 'no address', room: 14000 };
}
// what to say when nothing answers
export const noAnswer = (b = brain()) => (b.mac ? 'The Mac\'s own model did not answer.' : `No model is answering at ${b.endpoint}. Start the local server in LM Studio (Developer > Start Server) and load a model, or change the address in setup.`);
export async function models(b = brain()) {
  try { const r = await call('assist.models', { endpoint: b.endpoint }); return r && !r.error ? (r.models || []).map((m) => (typeof m === 'string' ? m : m.id || '')) : []; } catch (e) { return []; }
}

// several questions can be under way: each hears only its own answer
const waiting = new Map();
let before = null;
function hear(m) {
  const w = m && waiting.get(m.id);
  if (!w) { if (before) before(m); return; }
  if (m.delta) { w.out += m.delta; w.last = Date.now(); if (w.onDelta) w.onDelta(w.out); }
  if (m.error) w.end(new Error(m.error)); else if (m.done) w.end(null);
}
// messages in, the whole answer out. stopped() is looked at while it runs; silent is how long it may say nothing
export function askBrain(messages, { temperature = 0, onDelta = null, stopped = null, to = brain(), silent = 90000 } = {}) {
  if (window.fsAssist !== hear) { before = window.fsAssist || null; window.fsAssist = hear; }
  const id = 'q' + uid();
  return new Promise((resolve, reject) => {
    const w = { out: '', last: Date.now(), onDelta };
    const timer = setInterval(() => {
      const stop = stopped && stopped();
      if (!stop && Date.now() - w.last < silent) return;
      call('assist.cancel', { id }).catch(() => {});
      w.end(stop ? null : new Error('it took too long'));
    }, 150);
    w.end = (err) => { if (!waiting.delete(id)) return; clearInterval(timer); if (err) reject(err); else resolve(w.out); };
    waiting.set(id, w);
    call('assist.chat', { id, endpoint: to.endpoint, model: to.model, temperature, messages }).catch((e) => w.end(e));
  });
}
// a model on another computer is asked about once per start of the app before anything of the notes goes there
let agreed = '';
export async function mayLeave(what, b = brain(), without = 'Notes that look private, dreams and work notes are left out.') {
  if (b.local || agreed === b.endpoint) return true;
  if (!(await confirmBox('This model is not on this computer', `${what} would be sent to ${b.name}. ${without} Go on?`.replace(/ {2,}/g, ' '), 'send it'))) return false;
  agreed = b.endpoint;
  return true;
}
