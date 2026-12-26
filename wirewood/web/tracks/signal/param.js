// A knob that remembers what it was told: the timeline of a Web Audio AudioParam, without any audio.
// The checks hand one to an envelope the learner wrote and read off its curve; the node tests build a small renderer on it.
export class PretendParam {
  constructor(value = 0) { this.base = value; this.events = []; }
  get value() { return this.base; }
  set value(v) { this.base = +v; }
  put(kind, v, t, more) {
    if (![v, t].every(x => Number.isFinite(+x))) throw new TypeError(kind + ' got a value or a time that is not a number');
    if (t < 0) throw new RangeError(kind + ' got a time before 0');
    const e = { kind, v: +v, t: +t, ...more };
    let i = this.events.length;
    while (i > 0 && this.events[i - 1].t > e.t) i--;
    this.events.splice(i, 0, e);
    return this;
  }
  setValueAtTime(v, t) { return this.put('set', v, t); }
  linearRampToValueAtTime(v, t) { return this.put('line', v, t); }
  exponentialRampToValueAtTime(v, t) { if (!+v) throw new RangeError('an exponential ramp can\'t go to 0'); return this.put('curve', v, t); }
  setTargetAtTime(v, t, c) { return this.put('target', v, t, { c: Math.max(1e-6, +c) }); }
  cancelScheduledValues(t) { this.events = this.events.filter(e => e.t < t); return this; }
  /** the value at time t */
  at(t) {
    let v = this.base, from = 0, slope = null;                 // slope: a setTarget still on its way
    const now = x => slope ? slope.v + (v - slope.v) * Math.exp(-(x - from) / slope.c) : v;
    for (let i = 0; i < this.events.length; i++) {
      const e = this.events[i];
      if (e.t > t) {
        if (e.kind !== 'line' && e.kind !== 'curve') break;
        const a = now(from), k = e.t > from ? (t - from) / (e.t - from) : 1;
        if (e.kind === 'line') return a + (e.v - a) * k;
        return a * e.v > 0 ? a * Math.pow(e.v / a, k) : a;
      }
      if (e.kind === 'target') { v = now(e.t); slope = e; } else { v = e.v; slope = null; }
      from = e.t;
    }
    return now(t);
  }
}
