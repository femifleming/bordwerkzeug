// Stations for the hour and the weather, made from the listener's own songs. The place is typed by the listener and
// leaves the machine only as coordinates rounded to one decimal.
// [until this hour, name, vibes, bpm]
export const HOURS = [[5, 'small hours', ['still', 'deep'], 85], [10, 'early', ['still', 'bright'], 95], [14, 'midday', ['bright', 'warm'], 112], [18, 'afternoon', ['warm', 'driving'], 120], [22, 'evening', ['warm', 'deep'], 108], [24, 'night', ['deep', 'dark'], 100]];
export const hourOf = (h) => HOURS.find((x) => h < x[0]) || HOURS[0];
/** WMO weather code to a sky: name, vibes, change of tempo */
export function skyOf(code) {
  if (code >= 95) return ['storm', ['hard', 'dark'], 14];
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return ['snow', ['still', 'bright'], -16];
  if (code >= 51) return ['rain', ['deep', 'still'], -10];
  if (code >= 45) return ['fog', ['deep', 'dark'], -12];
  if (code >= 2) return ['cloud', ['warm', 'deep'], -4];
  return ['clear sky', ['bright', 'warm'], 6];
}
export function pick(songs, vibes, bpm, n = 40, rand = Math.random) {
  return songs.map((s) => [(s.vibe === vibes[0] ? 3 : s.vibe === vibes[1] ? 2 : 0) + (s.bpm ? Math.max(0, 2 - Math.abs(s.bpm - bpm) / 12) : 0) + (s.fav ? 0.5 : 0) + rand() * 1.5, s])
    .sort((a, b) => b[0] - a[0]).slice(0, n).map((x) => x[1].id);
}

let app = null, ui = null, sky = null, at = 0;
export async function boot() {
  [app, ui] = await Promise.all([import('./app.js'), import('./fx.js')]);
  app.hooks.stations.push(stations);
}
async function read(redraw) {
  const p = app.D().set.place; if (!p || Date.now() - at < 9e5) return; at = Date.now();
  try {
    const r = await app.ask('web.get', { url: `https://api.open-meteo.com/v1/forecast?latitude=${p.lat}&longitude=${p.lon}&current=temperature_2m,weather_code` });
    const c = JSON.parse(r.text).current; sky = { code: c.weather_code, c: c.temperature_2m }; redraw?.();
  } catch { sky = null; }
}
export function stations() {
  read(() => app.redraw());
  const [, hour, vibes, bpm] = hourOf(new Date().getHours()), out = [{ name: hour, info: 'for this hour', ids: () => pick(app.S.songs, vibes, bpm) }];
  if (sky) { const [name, v, d] = skyOf(sky.code); out.push({ name: `${name}, ${Math.round(sky.c)}°`, info: `${app.D().set.place.name}, ${hour}`, ids: () => pick(app.S.songs, [v[0], vibes[0]], bpm + d) }); }
  return out;
}
/** the field where the place is typed */
export function form() {
  if (!app) return null;
  return ui.el('input.search', { placeholder: 'your town, for the weather', 'aria-label': 'town for the weather', value: app.D().set.place?.name || '', onchange: async (e) => {
    const q = e.target.value.trim(); e.target.blur();
    if (!q) { delete app.D().set.place; sky = null; app.save(); return app.redraw(); }
    try {
      const g = JSON.parse((await app.ask('web.get', { url: 'https://geocoding-api.open-meteo.com/v1/search?count=1&name=' + encodeURIComponent(q) })).text).results?.[0];
      if (!g) return ui.toast('no such town. try another spelling');
      app.D().set.place = { name: g.name, lat: Math.round(g.latitude * 10) / 10, lon: Math.round(g.longitude * 10) / 10 }; at = 0; app.save(); await read(); app.redraw();
    } catch { ui.toast('the weather service did not answer. try again'); }
  } });
}
