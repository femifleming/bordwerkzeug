// Where the planets stand in the zodiac as seen from the earth, and when they turn: worked out here, from the mean
// orbits JPL publishes for 1800 to 2050 (E. M. Standish, "Approximate Positions of the Planets"). No network, no table
// to keep up to date. Good to a fraction of a degree, and to about a day for the turning points.

// a, e, i, L, longitude of the perihelion, of the node; then the change of each in a century
const ORBITS = {
  mercury: [0.38709927, 0.20563593, 7.00497902, 252.2503235, 77.45779628, 48.33076593, 0.00000037, 0.00001906, -0.00594749, 149472.67411175, 0.16047689, -0.12534081],
  venus: [0.72333566, 0.00677672, 3.39467605, 181.9790995, 131.60246718, 76.67984255, 0.0000039, -0.00004107, -0.0007889, 58517.81538729, 0.00268329, -0.27769418],
  earth: [1.00000261, 0.01671123, -0.00001531, 100.46457166, 102.93768193, 0, 0.00000562, -0.00004392, -0.01294668, 35999.37244981, 0.32327364, 0],
  mars: [1.52371034, 0.0933941, 1.84969142, -4.55343205, -23.94362959, 49.55953891, 0.00001847, 0.00007882, -0.00813131, 19140.30268499, 0.44441088, -0.29257343],
  jupiter: [5.202887, 0.04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909, -0.00011607, -0.00013253, -0.00183714, 3034.74612775, 0.21252668, 0.20469106],
  saturn: [9.53667594, 0.05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448, -0.0012506, -0.00050991, 0.00193609, 1222.49362201, -0.41897216, -0.28867794],
  uranus: [19.18916464, 0.04725744, 0.77263783, 313.23810451, 170.9542763, 74.01692503, -0.00196176, -0.00004397, -0.00242939, 428.48202785, 0.40805281, 0.04240589],
  neptune: [30.06992276, 0.00859048, 1.77004347, -55.12002969, 44.96476227, 131.78422574, 0.00026291, 0.00005105, 0.00035372, 218.45945325, -0.32241464, -0.00508664],
  pluto: [39.48211675, 0.2488273, 17.14001206, 238.92903833, 224.06891629, 110.30393684, -0.00031596, 0.0000517, 0.00004818, 145.20780515, -0.04062942, -0.01183482],
};
export const PLANETS = ['mercury', 'venus', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto'];
export const GLYPHS = { mercury: '☿', venus: '♀', mars: '♂', jupiter: '♃', saturn: '♄', uranus: '♅', neptune: '♆', pluto: '♇' };
export const SIGNS = ['aries', 'taurus', 'gemini', 'cancer', 'leo', 'virgo', 'libra', 'scorpio', 'sagittarius', 'capricorn', 'aquarius', 'pisces'];

const RAD = Math.PI / 180, DAY = 86400000, J2000 = Date.UTC(2000, 0, 1, 12);
const turn = (x) => ((x % 360) + 360) % 360;
const half = (x) => { const t = turn(x); return t > 180 ? t - 360 : t; };            // -180 to 180

// around the sun, in the plane of the ecliptic of 2000
function helio(name, T) {
  const o = ORBITS[name], at = (k) => o[k] + o[k + 6] * T;
  const a = at(0), e = at(1), i = at(2) * RAD, L = at(3), w = at(4), node = at(5) * RAD;
  const M = half(L - w) * RAD, peri = w * RAD - node;
  let E = M + e * Math.sin(M);
  for (let n = 0; n < 12; n++) { const d = (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E)); E -= d; if (Math.abs(d) < 1e-12) break; }
  const x = a * (Math.cos(E) - e), y = a * Math.sqrt(1 - e * e) * Math.sin(E);
  const cw = Math.cos(peri), sw = Math.sin(peri), cn = Math.cos(node), sn = Math.sin(node), ci = Math.cos(i), si = Math.sin(i);
  return [(cw * cn - sw * sn * ci) * x + (-sw * cn - cw * sn * ci) * y, (cw * sn + sw * cn * ci) * x + (-sw * sn + cw * cn * ci) * y, sw * si * x + cw * si * y];
}

// seen from the earth at a moment (milliseconds): longitude in the zodiac of that date, latitude, both in degrees
export function place(name, ms) {
  const T = (ms - J2000) / DAY / 36525, e = helio('earth', T);
  let p = helio(name, T), d = 0;
  for (let n = 0; n < 2; n++) {                       // the light left the planet some time ago
    d = Math.hypot(p[0] - e[0], p[1] - e[1], p[2] - e[2]);
    p = helio(name, T - (d * 0.0057755183) / 36525);
  }
  const x = p[0] - e[0], y = p[1] - e[1], z = p[2] - e[2];
  return { lon: turn(Math.atan2(y, x) / RAD + 1.39697 * T), lat: Math.atan2(z, Math.hypot(x, y)) / RAD };
}
// degrees a day; below zero the planet runs backwards
export const speed = (name, ms) => half(place(name, ms + DAY / 4).lon - place(name, ms - DAY / 4).lon) * 2;
export const signOf = (lon) => ({ sign: SIGNS[Math.floor(turn(lon) / 30)], deg: Math.floor(turn(lon) % 30) });
export const inSign = (lon) => { const s = signOf(lon); return `${s.deg}° ${s.sign}`; };

const pad = (n) => String(n).padStart(2, '0');
export const dayOf = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
export const noon = (iso) => new Date(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10), 12).getTime();

function root(f, lo, hi) {
  const up = f(lo) < 0;
  while (hi - lo > 60000) { const mid = (lo + hi) / 2; if ((f(mid) < 0) === up) lo = mid; else hi = mid; }
  return (lo + hi) / 2;
}

// every backward run that has begun by the end of a year: worked out once for each planet and year
const known = new Map();
function runs(name, year) {
  const key = name + year;
  if (known.has(key)) return known.get(key);
  const f = (t) => speed(name, t), step = name === 'mercury' ? 2 * DAY : 4 * DAY, out = [];
  const a = Date.UTC(year, 0, 1), b = Date.UTC(year + 1, 0, 1);
  for (let t = a, s = f(t); t < b; t += step) {
    const u = Math.min(t + step, b), n = f(u);
    if (s >= 0 && n < 0) {
      const from = root(f, t, u);
      let e = from + step; while (f(e) < 0) e += step;
      const to = root(f, e - step, e), A = place(name, from).lon, B = place(name, to).lon;
      // the shadow: from where it will turn back to, until it is again where it turned
      const off = (lon) => (x) => half(place(name, x).lon - lon);
      let q = from - step; while (off(B)(q) > 0) q -= step;
      let r = to + step; while (off(A)(r) < 0) r += step;
      out.push({ id: `${name}-${dayOf(from)}`, planet: name, start: from, end: to, from: dayOf(from), to: dayOf(to), fromLon: A, toLon: B,
        shadowFrom: dayOf(root(off(B), q, q + step)), shadowTo: dayOf(root(off(A), r - step, r)) });
    }
    s = n;
  }
  known.set(key, out);
  return out;
}

// the backward runs that touch these days, earliest first
export function retrogrades(from, to, planets = PLANETS) {
  const out = [];
  for (const p of planets) for (let y = +from.slice(0, 4) - 1; y <= +to.slice(0, 4); y++) for (const r of runs(p, y)) if (r.from <= to && r.to >= from) out.push(r);
  return out.sort((a, b) => a.start - b.start);
}
// the turning points in these days: { date, planet, turns: 'retrograde' | 'direct', lon, run }
export function stations(from, to, planets = PLANETS) {
  const out = [];
  for (const r of retrogrades(from, to, planets)) {
    if (r.from >= from && r.from <= to) out.push({ date: r.from, at: r.start, planet: r.planet, turns: 'retrograde', lon: r.fromLon, run: r });
    if (r.to >= from && r.to <= to) out.push({ date: r.to, at: r.end, planet: r.planet, turns: 'direct', lon: r.toLon, run: r });
  }
  return out.sort((a, b) => a.at - b.at);
}
export const backwards = (iso, planets = PLANETS) => retrogrades(iso, iso, planets);

// the path over some days, one point a day (or every `step` days): [{ iso, lon, lat, back }]
export function path(name, from, to, step = 1) {
  const out = [], end = noon(to);
  for (let d = new Date(noon(from)); d.getTime() <= end; d.setDate(d.getDate() + step)) { const t = d.getTime(), p = place(name, t); out.push({ iso: dayOf(t), lon: p.lon, lat: p.lat, back: speed(name, t) < 0 }); }
  return out;
}
