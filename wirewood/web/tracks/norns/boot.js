// A small model of how systemd brings a machine up, in pure JavaScript (no DOM: node tests import it).
//
// The editor holds several unit files, each under a line "# name.service" (or .target, .socket):
//   parseUnits(text) -> { units: { name: unit }, problems: [[line, message]] }
//   boot(units, { target, ready, needs, builtin }) -> { ok, reached, rows, log, why }
//
// What is modelled (all of it real systemd behaviour):
//   - a unit starts only if something asks for it: the target's Requires= / Wants=, or its own
//     [Install] WantedBy= / RequiredBy= naming a unit that starts (as after `systemctl enable`)
//   - units start in parallel; After= / Before= are the only things that order them
//   - Requires= without After= orders nothing
//   - a Type=simple service counts as "started" the moment its program is launched, long before it
//     is ready, unless an ExecStartPost= command waits for it (norns-jack uses jack_wait for this);
//     Type=notify, forking and oneshot count as started when they are ready / done
//   - a service that starts before something it needs is ready fails; Restart=always or on-failure
//     tries again after RestartSec (100 ms by default), anything else leaves it dead
//   - the start limit: more than 5 starts in 10 seconds (StartLimitBurst, StartLimitIntervalSec) and
//     systemd gives up on the unit ("start request repeated too quickly")
// What is invented: the numbers (how long each program takes to be ready): they come with the exercise.

const SECTIONS = ['Unit', 'Service', 'Install', 'Socket', 'Timer', 'Mount', 'Path'];
const LISTS = ['After', 'Before', 'Requires', 'Wants', 'WantedBy', 'RequiredBy', 'BindsTo', 'PartOf'];

export function parseUnits(text) {
  const units = {}, problems = [];
  let unit = null, section = null;
  String(text).split('\n').forEach((raw, i) => {
    const line = raw.trim(), n = i + 1;
    if (!line) return;
    const head = line.match(/^#\s*([\w@.-]+\.(service|target|socket|timer|mount|path))\b/);
    if (head) {
      unit = { name: head[1], kind: head[2], line: n, sections: {}, After: [], Before: [], Requires: [], Wants: [], WantedBy: [], RequiredBy: [], BindsTo: [], PartOf: [] };
      if (units[unit.name]) problems.push([n, `${unit.name} is here twice`]);
      units[unit.name] = unit; section = null;
      return;
    }
    if (line[0] === '#' || line[0] === ';') return;
    if (!unit) { problems.push([n, 'start each unit with a line like "# mybox.service"']); return; }
    const sec = line.match(/^\[(\w+)\]$/);
    if (sec) {
      if (!SECTIONS.includes(sec[1])) problems.push([n, `[${sec[1]}] isn't a section systemd knows (it reads [Unit], [Service], [Install]; capitals matter)`]);
      section = sec[1]; unit.sections[section] = unit.sections[section] || {};
      return;
    }
    const kv = line.match(/^([A-Za-z]+)\s*=\s*(.*)$/);
    if (!kv) { problems.push([n, 'a line is Key=Value, a [Section], or a # comment']); return; }
    if (!section) { problems.push([n, `${kv[1]}= comes before any [Section]`]); return; }
    const [, key, value] = kv;
    unit.sections[section][key] = value;
    if (LISTS.includes(key)) {
      const where = key === 'WantedBy' || key === 'RequiredBy' ? 'Install' : 'Unit';
      if (section !== where) problems.push([n, `${key}= belongs in [${where}], not [${section}]: systemd ignores it here`]);
      else unit[key].push(...value.split(/\s+/).filter(Boolean));
    } else if (['ExecStart', 'ExecStartPost', 'Restart', 'RestartSec', 'Type', 'User'].includes(key) && section !== 'Service') {
      problems.push([n, `${key}= belongs in [Service], not [${section}]: systemd ignores it here`]);
    }
  });
  for (const u of Object.values(units)) {
    const s = u.sections.Service || {};
    u.type = s.Type || 'simple'; u.restart = s.Restart || 'no'; u.execStart = s.ExecStart || ''; u.post = s.ExecStartPost || '';
    const rs = String(s.RestartSec || '100ms').trim();
    u.restartSec = /ms$/.test(rs) ? parseFloat(rs) / 1000 : (parseFloat(rs) || 0.1);
    if (u.kind === 'service' && !u.execStart && u.type !== 'oneshot') problems.push([u.line, `${u.name} has no ExecStart= in [Service]: nothing to run`]);
  }
  return { units, problems };
}

/**
 * opts.target   the unit the machine boots to (it stands for "the instrument is up")
 * opts.ready    { 'jack.service': 0.6 }: seconds from launch until that program can be used
 * opts.needs    { 'mybox.service': ['jack.service'] }: what a program really needs when it launches
 * opts.builtin  { 'sound.target': 1.5 }: units the system brings (ready at that time)
 */
export function boot(units, opts = {}) {
  const { target, ready = {}, needs = {}, builtin = {} } = opts;
  const log = [], rows = {};
  const say = (t, unit, what, text) => log.push({ t: Math.round(t * 1000) / 1000, unit, what, text });
  if (!units[target]) return { ok: false, reached: null, rows, log, why: `there's no ${target}: the machine has nothing to boot to` };

  // who gets started at all
  const pulled = new Set([target]);
  for (let grew = true; grew;) {
    grew = false;
    const add = n => { if (units[n] && !pulled.has(n)) { pulled.add(n); grew = true; } };
    for (const n of [...pulled]) { units[n].Requires.forEach(add); units[n].Wants.forEach(add); units[n].BindsTo.forEach(add); }
    for (const u of Object.values(units)) if ([...u.WantedBy, ...u.RequiredBy].some(x => pulled.has(x))) add(u.name);
  }
  const before = {};                                       // name -> units that must have started first
  for (const n of pulled) before[n] = new Set();
  for (const n of pulled) {
    for (const a of units[n].After) if (pulled.has(a) || a in builtin) before[n].add(a);
    for (const b of units[n].Before) if (pulled.has(b)) before[b].add(n);
  }
  // a target is "started" when what it requires has started: order it after its members (systemd does this by default)
  for (const n of pulled) if (units[n].kind === 'target') for (const r of [...units[n].Requires, ...units[n].Wants]) if (pulled.has(r)) before[n].add(r);
  for (const u of Object.values(units)) if (pulled.has(u.name)) for (const w of [...u.WantedBy, ...u.RequiredBy]) if (pulled.has(w) && units[w].kind === 'target') before[w].add(u.name);

  const started = { ...builtin }, usable = { ...builtin }, state = {};
  for (const n of pulled) { state[n] = 'waiting'; rows[n] = { name: n, kind: units[n].kind, start: null, started: null, usable: null, fails: [], state: 'waiting' }; }
  const queue = [];                                        // { t, name, what: 'launch' }
  const tryLaunch = t => {
    for (const n of pulled) {
      if (state[n] !== 'waiting') continue;
      const deps = [...before[n]];
      if (deps.every(d => started[d] !== undefined && started[d] <= t + 1e-9)) { state[n] = 'queued'; queue.push({ t: Math.max(t, ...deps.map(d => started[d]), 0), name: n }); }
    }
  };
  tryLaunch(0);
  let guard = 0;
  while (queue.length && guard++ < 400) {
    queue.sort((a, b) => a.t - b.t);
    const { t, name } = queue.shift(), u = units[name], row = rows[name];
    if (u.kind !== 'service') {                            // targets, sockets: nothing to run
      started[name] = usable[name] = t; row.start = row.started = row.usable = t; row.state = state[name] = 'up';
      say(t, name, 'up', `${name} reached`);
    } else {
      if (row.start === null) row.start = t;
      row.launches = (row.launches || []).concat(t);
      const missing = (needs[name] || []).filter(d => !(usable[d] !== undefined && usable[d] <= t + 1e-9));
      if (missing.length) {
        row.fails.push(t);
        say(t, name, 'fail', `${name} started, but ${missing.join(' and ')} ${missing.length > 1 ? "weren't" : "wasn't"} ready: it exits with an error`);
        if (started[name] === undefined) started[name] = t;  // Type=simple: systemd already counted it as started
        const again = t + Math.max(0.001, u.restartSec);
        if (u.restart !== 'always' && u.restart !== 'on-failure') { row.state = state[name] = 'dead'; say(t, name, 'dead', `${name} is dead (Restart=${u.restart})`); }
        else if (row.launches.filter(x => x > again - 10).length >= 5) { row.state = state[name] = 'dead'; row.limit = true; say(t, name, 'dead', `${name}: start request repeated too quickly (5 starts in 10 s). systemd gives up on it`); }
        else { queue.push({ t: again, name }); say(t, name, 'restart', `Restart=${u.restart}: again in ${Math.round(u.restartSec * 1000)} ms`); }
      } else {
        const takes = ready[name] === undefined ? 0.05 : ready[name];
        const waits = u.type !== 'simple' || !!u.post;       // does systemd wait for it to be ready before going on?
        usable[name] = t + takes; row.usable = t + takes;
        const st = waits ? t + takes : t;
        if (started[name] === undefined || row.fails.length === 0) started[name] = st;
        row.started = st; row.state = state[name] = 'up';
        say(t, name, 'launch', `${name} launched${waits ? '' : ' (Type=simple: counted as started at once)'}`);
        say(t + takes, name, 'ready', `${name} is ready`);
      }
    }
    // anything now free to start? (look at every moment something became "started")
    const times = [...new Set(Object.values(started))].filter(x => x >= t - 1e-9).sort((a, b) => a - b);
    for (const tt of times) tryLaunch(tt);
  }
  const stuck = [...pulled].filter(n => state[n] === 'waiting');
  for (const n of stuck) { rows[n].state = 'stuck'; }
  log.sort((a, b) => a.t - b.t);
  const unstarted = Object.values(units).filter(u => !pulled.has(u.name)).map(u => u.name);
  const dead = [...pulled].filter(n => state[n] === 'dead');
  const tr = rows[target];
  const req = units[target].Requires.filter(r => pulled.has(r));
  const reached = tr.state === 'up' && !dead.some(d => req.includes(d)) ? Math.max(tr.started, ...req.map(r => rows[r].usable || 0)) : null;
  let why = '';
  if (stuck.length) why = `${stuck.join(', ')} never started: an After= loop, or it waits for something that never starts`;
  else if (dead.length) why = `${dead.join(', ')} failed and stayed dead`;
  else if (unstarted.length) why = `${unstarted.join(', ')} never started: nothing asks for it (no WantedBy= in [Install], and the target doesn't require it)`;
  return { ok: reached !== null && !dead.length && !stuck.length, reached, rows, log, why, unstarted, dead, stuck, pulled: [...pulled] };
}
