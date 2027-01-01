//! The rekordbox library, which is also the one rbxport works on. It is only ever read, and from a copy in the app's own
//! folder; what is written goes to a folder or stick the listener chose. Players on the network: watching and serving.
use crate::*;
use base64::Engine;
use rbl_db::{LibraryLocation, OpenMode};
use rbl_export::{ExportOptions, SourcePlaylist, SourceTrack};
use rbl_index::Library;
use rbl_link::{LinkExport, Ports, StaticSource, Watcher};
use std::{collections::HashMap, sync::{atomic::{AtomicBool, Ordering::*}, Arc, Mutex}};

pub struct Dj { pub lib: Arc<Library>, pub at: LibraryLocation, stamp: String }
static OPEN: Mutex<Option<Arc<Dj>>> = Mutex::new(None);
enum Net { Watch(Watcher), Serve(LinkExport, Arc<Dj>) }
static NET: Mutex<Option<Net>> = Mutex::new(None);
static BUSY: AtomicBool = AtomicBool::new(false);
static STOP: AtomicBool = AtomicBool::new(false);

pub async fn op(cx: Ctx, name: &str, a: Value) -> Result<Value> {
    let name = name.to_string();
    heavy(move || match name.as_str() {
        "dj.state" => state(&cx),
        "dj.songs" => Ok(songs(&*open(&cx)?)),
        "dj.playlists" => Ok(playlists(&*open(&cx)?)),
        "dj.lists" => {
            let d = open(&cx)?; let l = lists(&d.lib); let used: std::collections::HashSet<&str> = l.as_array().into_iter().flatten().flat_map(|p| p["paths"].as_array().into_iter().flatten().filter_map(|p| p.as_str())).collect();
            let s: Vec<Value> = songs(&d).as_array().into_iter().flatten().filter(|v| v["miss"] != true && used.contains(text(v, "path")) && is_sound(Path::new(text(v, "path")))).map(folders::from_dj).collect();
            Ok(json!({ "lists": l, "songs": s }))
        }
        "dj.track" => track(&cx, &sound(text(&a, "path"))?),
        "dj.export" => export(cx, a),
        "dj.stop" => { STOP.store(true, SeqCst); Ok(json!(1)) }
        "dj.stick" => { let d = target(&a)?; if !holds(&d) { return Ok(json!({ "empty": true })) } Ok(report(&rbl_export::verify(&d)?)) }
        "dj.link" => link(),
        "dj.watch" => { close(); let p = if cx.test { 0 } else { Ports::REKORDBOX.announce }; *net() = Some(Net::Watch(Watcher::start(p, |_| {}).map_err(taken)?)); link() }
        "dj.serve" => serve(&cx, text(&a, "at")),
        "dj.quiet" => { close(); link() }
        "dj.put" => { let g = net(); let Some(Net::Serve(l, _)) = g.as_ref() else { bail!("start sharing first") }; l.load_track(a["player"].as_u64().unwrap_or(0) as u8, text(&a, "id").parse()?)?; Ok(json!(1)) }
        _ => bail!("unknown: {name}"),
    }).await
}

/// the library as it is now. Read from a copy, so that nothing can happen to the real one.
pub fn open(cx: &Cx) -> Result<Arc<Dj>> { open_at(cx, rbl_db::detect().map_err(|_| anyhow!("no rekordbox library on this computer. rekordbox or rbxport makes one; then come back here"))?) }
pub fn open_at(cx: &Cx, real: LibraryLocation) -> Result<Arc<Dj>> {
    let side = |p: &Path, e: &str| PathBuf::from(format!("{}{e}", p.display()));
    let now = format!("{} {} {}", real.master_db.display(), stamp(&real.master_db), stamp(&side(&real.master_db, "-wal")));
    let mut o = OPEN.lock().unwrap_or_else(|e| e.into_inner());
    if let Some(d) = o.as_ref().filter(|d| d.stamp == now && d.at.master_db.starts_with(&cx.data)) { return Ok(d.clone()) }
    let dir = cx.data.join("rekordbox"); std::fs::create_dir_all(&dir)?;
    let copy = dir.join("master.db");
    // shortcut: the files are copied one after the other; if rekordbox writes in between, opening fails and has to be asked again
    for e in ["", "-wal", "-shm"] { let _ = std::fs::remove_file(side(&copy, e)); if side(&real.master_db, e).exists() { std::fs::copy(side(&real.master_db, e), side(&copy, e))?; } }
    let at = LibraryLocation { master_db: copy, is_real_install: false, ..real };
    let db = rbl_db::Library::open(at.clone(), OpenMode::ReadOnly).map_err(|e| anyhow!("the rekordbox library does not open: {e}"))?;
    let (lib, _) = rbl_index::load(&db).map_err(|e| anyhow!("the rekordbox library cannot be read: {e}"))?;
    let d = Arc::new(Dj { lib: Arc::new(lib), at, stamp: now });
    *o = Some(d.clone()); Ok(d)
}
/// songs with a file on this computer: the row and the path
fn rows(l: &Library) -> impl Iterator<Item = (u32, String)> + '_ { (0..l.len() as u32).map(|r| (r, l.effective_path(r).to_string())).filter(|x| x.1.starts_with('/')) }

fn state(cx: &Cx) -> Result<Value> {
    let home = std::fs::canonicalize("/").ok();
    let sticks: Vec<_> = std::fs::read_dir("/Volumes").into_iter().flatten().flatten().map(|d| d.path()).filter(|p| p.is_dir() && std::fs::canonicalize(p).ok() != home)
        .map(|p| json!({ "path": p, "name": p.file_name().map(|n| n.to_string_lossy().to_string()), "holds": holds(&p) })).collect();
    let mut v = json!({ "sticks": sticks, "running": rbl_db::is_rekordbox_running(), "busy": BUSY.load(SeqCst) });
    match open(cx) { Ok(d) => { v["songs"] = json!(d.lib.len()); v["lists"] = json!(d.lib.playlists().ids.len()); } Err(e) => v["missing"] = json!(e.to_string()) }
    Ok(v)
}
pub fn songs(d: &Dj) -> Value {
    let l = &d.lib;
    rows(l).map(|(r, path)| {
        let i = r as usize; let cues = l.cues_of(r);
        json!({ "i": l.ids[i].to_string(), "path": path, "t": l.title.get(i), "a": l.artist_name(r), "al": l.album_name(r), "g": l.genre_name(r), "lb": l.label_name(r), "key": l.key_name(r), "bpm": l.bpm_x100[i] as f64 / 100.0,
            "ms": l.length_sec[i] as u64 * 1000, "st": l.rating[i], "ad": l.date_added.get(i), "y": l.year[i], "p": l.play_count[i], "kbps": l.bitrate[i], "rate": l.sample_rate[i], "cm": l.comment.get(i),
            "hot": cues.iter().filter_map(|c| c.hot_letter()).collect::<String>(), "mem": cues.iter().filter(|c| c.is_memory()).count(), "done": !l.analysis_path.get(i).is_empty(), "miss": !Path::new(&path).is_file() })
    }).collect::<Vec<_>>().into()
}
/// kind: list, folder or smart; what the rule of a smart one finds is not worked out here
pub fn playlists(d: &Dj) -> Value {
    let p = d.lib.playlists();
    (0..p.ids.len()).map(|i| json!({ "id": p.ids[i].to_string(), "name": p.names.get(i), "up": p.ids.get(p.parent[i] as usize).map(|x| x.to_string()), "seq": p.seq[i],
        "kind": match p.attribute[i] { rbl_index::ATTRIBUTE_FOLDER => "folder", rbl_index::ATTRIBUTE_SMART => "smart", _ => "list" }, "songs": p.members[i].iter().map(|r| d.lib.ids[*r as usize].to_string()).collect::<Vec<_>>() })).collect::<Vec<_>>().into()
}

/// the playlists as the app shows them: "folder / name" and the files, in rekordbox's own order. The songs of a smart one are what its rule finds now;
/// a rule with a part that cannot be judged here is left out, rather than shown with the wrong songs
pub fn lists(l: &Library) -> Value {
    let p = l.playlists();
    let mut v: Vec<_> = (0..p.ids.len()).filter(|i| p.attribute[*i] != rbl_index::ATTRIBUTE_FOLDER).filter_map(|i| {
        let found = if p.is_smart(i) { p.smart_rule(i).filter(|r| !r.root.items.is_empty() && r.unsupported() == 0)?.evaluate(l) } else { p.members[i].clone() };
        if found.is_empty() { return None }
        let (mut way, mut name, mut up) = (vec![p.seq[i]], p.names.get(i).to_string(), p.parent[i] as usize);
        while up < p.ids.len() && way.len() < 20 { way.insert(0, p.seq[up]); name = format!("{} / {name}", p.names.get(up)); up = p.parent[up] as usize; }
        Some((way, json!({ "id": p.ids[i].to_string(), "name": name, "paths": found.iter().map(|r| l.effective_path(*r)).filter(|p| p.starts_with('/')).collect::<Vec<_>>() })))
    }).collect();
    v.sort_by(|a, b| a.0.cmp(&b.0)); v.into_iter().map(|x| x.1).collect::<Vec<_>>().into()
}

/// Cues, beats and the three-band wave (150 columns a second, 0..127) of one song: rekordbox's own where it has one, otherwise worked out here.
fn track(cx: &Cx, p: &Path) -> Result<Value> {
    let (mut cues, mut beats, mut wave, mut lists) = (vec![], vec![], vec![], vec![]); let name = p.to_string_lossy();
    if let Some((d, r)) = open(cx).ok().and_then(|d| { let r = rows(&d.lib).find(|x| x.1 == name)?.0; Some((d, r)) }) {
        let l = &d.lib;
        cues = l.cues_of(r).iter().map(|c| json!({ "t": c.position_ms, "to": (c.out_ms > c.position_ms && c.out_ms != u32::MAX).then_some(c.out_ms), "hot": c.hot_letter(), "col": rbl_anlz::cue_colour_drawn(c.colour) })).collect();
        lists = l.playlists_containing(r).iter().map(|i| l.playlists().names.get(*i).to_string()).collect();
        let a = l.analysis_path.get(r as usize);
        if let Some(f) = Some(a).filter(|a| !a.is_empty()).and_then(|a| rbl_anlz::resolve(&d.at.share_root, a).ok()) {
            if let Ok(x) = rbl_anlz::Anlz::read(&f) { beats = x.beat_grid().unwrap_or_default(); }
            if let Some((3, w)) = rbl_anlz::Anlz::read(&rbl_anlz::sibling(&f, "2EX")).ok().as_ref().and_then(|x| x.waveform(b"PWV7")) { wave = w.to_vec(); }
        }
    }
    let own = beats.is_empty() || wave.is_empty();
    if own {
        let s = tempo::decode(p, None)?; let r = rbl_analysis::analyse_with(&s.samples, s.sample_rate, rbl_analysis::AnalysisPreset::Rekordbox.options());
        if beats.is_empty() { beats = grid(r.tempo.bpm, r.tempo.first_beat_secs, s.samples.len() as f64 / s.sample_rate as f64); }
        if wave.is_empty() { wave = r.waveform.columns.iter().flat_map(|c| [c.low >> 1, c.mid >> 1, c.high >> 1]).collect(); }
    }
    Ok(json!({ "cues": cues, "beats": beats.iter().map(|b| json!([b.time_ms, b.beat_number, b.tempo_x100])).collect::<Vec<_>>(), "wave": base64::engine::general_purpose::STANDARD.encode(&wave), "own": own, "lists": lists }))
}
/// an even grid; the first beat counts as one
pub fn grid(bpm: f64, first: f64, long: f64) -> Vec<rbl_anlz::Beat> {
    if !(20.0..=400.0).contains(&bpm) { return vec![] }
    let step = 60.0 / bpm; let start = first.max(0.0) % step; let before = ((first.max(0.0) - start) / step).round() as usize;
    (0usize..).map(|n| (n, start + n as f64 * step)).take_while(|x| x.1 < long).map(|(n, t)| rbl_anlz::Beat { beat_number: ((n + 4 - before % 4) % 4 + 1) as u16, tempo_x100: (bpm * 100.0).round() as u16, time_ms: (t * 1000.0).round() as u32 }).collect()
}

/// a folder that may be written to: there, whole path, and not one of the system's, of Music or of rekordbox itself
fn target(a: &Value) -> Result<PathBuf> {
    let d = std::fs::canonicalize(text(a, "dest")).map_err(|_| anyhow!("this folder or stick is not there any more: choose it again"))?;
    let home = std::env::var("HOME").map(PathBuf::from).unwrap_or_default();
    if !d.is_dir() || d.components().count() < 3 || d == home || d.starts_with(home.join("Library")) || d.starts_with(home.join("Music")) { bail!("choose a stick, or an empty folder made for this outside Music and Library") }
    Ok(d)
}
fn holds(d: &Path) -> bool { ["PIONEER", ".PIONEER"].iter().any(|n| d.join(n).join("rekordbox/export.pdb").is_file()) }
fn report(r: &rbl_export::VerifyReport) -> Value { json!({ "ok": r.is_ok(), "songs": r.tracks, "lists": r.playlists, "sound": r.audio_present, "grids": r.beat_grids, "waves": r.detail_waveforms, "hot": r.hot_cues, "mem": r.memory_cues, "missing": r.missing_audio, "errors": r.errors }) }

/// {dest, lists: [{name, songs: [{path, t, a, al, g}]}]}: adds these lists and their songs to what the stick holds. Events `dj-export`.
fn export(cx: Ctx, a: Value) -> Result<Value> {
    let dest = target(&a)?;
    if rbl_db::is_rekordbox_app_running() && !cx.test { bail!("close rekordbox first: it writes to sticks by itself") }
    if BUSY.swap(true, SeqCst) { bail!("an export is still running") }
    STOP.store(false, SeqCst);
    std::thread::spawn(move || {
        let r = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| write(&cx, &dest, &a))).unwrap_or_else(|_| Err(anyhow!("the export broke off; look at the stick with 'check' before using it")));
        BUSY.store(false, SeqCst);
        cx.tell(match r { Ok(v) => json!({ "ev": "dj-export", "end": true, "report": v }), Err(e) => json!({ "ev": "dj-export", "end": true, "error": format!("{e:#}") }) });
    });
    Ok(json!(1))
}
pub fn write(cx: &Cx, dest: &Path, a: &Value) -> Result<Value> {
    let d = open(cx).ok(); let tmp = tempfile::tempdir()?;
    let (mut at, mut tracks, mut left) = (HashMap::<String, usize>::new(), vec![], vec![]);
    let given = |l: &Value| l["songs"].as_array().cloned().unwrap_or_default(); let named = a["lists"].as_array().cloned().unwrap_or_default();
    let all: Vec<Value> = named.iter().flat_map(given).collect();
    let rowed: HashMap<String, u32> = d.as_ref().map(|d| rows(&d.lib).map(|(r, p)| (p, r)).collect()).unwrap_or_default();
    let ids: Vec<String> = all.iter().filter_map(|s| rowed.get(text(s, "path"))).map(|r| d.as_ref().unwrap().lib.ids[*r as usize].to_string()).collect();
    let extras = match &d { Some(d) if !ids.is_empty() => rbl_db::export_info::track_extras(rbl_db::Library::open(d.at.clone(), OpenMode::ReadOnly)?.connection(), &ids)?, _ => Default::default() };
    for (n, s) in all.iter().enumerate() {
        if STOP.load(SeqCst) { bail!("stopped; nothing was written") }
        let path = text(s, "path").to_string(); if at.contains_key(&path) { continue }
        cx.tell(json!({ "ev": "dj-export", "stage": "looking at the songs", "done": n, "total": all.len(), "now": s["t"] }));
        let one = sound(&path).and_then(|p| {
            if matches!(p.extension().and_then(|e| e.to_str()).unwrap_or("").to_lowercase().as_str(), "ogg" | "oga" | "opus") { bail!("players do not play this format") }
            match (rowed.get(&path), &d) { (Some(r), Some(d)) => Ok(known(d, *r, &p, extras.get(&d.lib.ids[*r as usize].to_string()))), _ => fresh(tmp.path(), &p, s) }
        });
        match one { Ok(t) => { at.insert(path, tracks.len()); tracks.push(t); } Err(e) => left.push(json!([path, format!("{e:#}")])) }
    }
    if tracks.is_empty() { bail!("none of these songs can go on a stick: {}", left.first().and_then(|x| x[1].as_str()).unwrap_or("the list is empty")) }
    let lists: Vec<_> = named.iter().filter(|l| !text(l, "name").is_empty()).map(|l| SourcePlaylist { id: number(&format!("list {}", text(l, "name"))), name: text(l, "name").into(), track_indices: given(l).iter().filter_map(|s| at.get(text(s, "path")).copied()).collect(), ..Default::default() }).collect();
    let mut last = std::time::Instant::now();
    rbl_export::export_cancellable(dest, &tracks, &lists, &[], &ExportOptions { keep_unlisted: true, ..Default::default() }, &mut |p| if last.elapsed().as_millis() > 200 { last = std::time::Instant::now();
        cx.tell(json!({ "ev": "dj-export", "stage": p.stage, "done": p.done, "total": p.total, "now": p.title })); }, &|| STOP.load(SeqCst))?;
    let mut v = report(&rbl_export::verify(dest)?); v["left"] = json!(left); v["dest"] = json!(dest); Ok(v)
}
/// a number that fits every table of the player's library
fn number(s: &str) -> u64 { (u32::from_le_bytes(blake3::hash(s.as_bytes()).as_bytes()[..4].try_into().unwrap()) as u64 & 0x7fff_ffff) | 1 }
fn known(d: &Dj, r: u32, p: &Path, x: Option<&rbl_db::export_info::TrackExtras>) -> SourceTrack {
    let (l, i) = (&d.lib, r as usize); let share = |s: &str| (!s.is_empty()).then(|| d.at.share_root.join(s.trim_start_matches(['/', '\\'])));
    SourceTrack { cues: x.map(|x| x.cues.clone()), metadata: x.map(|x| x.metadata.clone()).unwrap_or_default(), id: l.ids[i], source_path: p.into(), title: l.title.get(i).into(), artist: l.artist_name(r).into(), album: l.album_name(r).into(), genre: l.genre_name(r).into(),
        label: l.label_name(r).into(), key: l.key_name(r).into(), comment: l.comment.get(i).into(), date_added: l.date_added.get(i).into(), release_date: l.release_date.get(i).into(), bpm_x100: l.bpm_x100[i], duration_sec: l.length_sec[i].min(65535) as u16, rating: l.rating[i], color_id: l.color[i],
        year: l.year[i], bitrate: l.bitrate[i], sample_rate: l.sample_rate[i], file_size: l.file_size[i], analysis_source: share(l.analysis_path.get(i)), artwork: share(l.artwork_path.get(i)), ..Default::default() }
}
/// a song rekordbox does not know: grid, key and waves are worked out here
fn fresh(tmp: &Path, p: &Path, s: &Value) -> Result<SourceTrack> {
    let a = tempo::decode(p, None)?; let long = a.samples.len() as f64 / a.sample_rate as f64;
    let r = rbl_analysis::analyse_with(&a.samples, a.sample_rate, rbl_analysis::AnalysisPreset::Rekordbox.options());
    let cols: Vec<_> = r.waveform.columns.iter().map(|c| rbl_anlz::BandColumn { low: c.low, mid: c.mid, high: c.high, peak: c.peak }).collect();
    let f = rbl_anlz::author(&rbl_anlz::share_tree_ppth(&p.to_string_lossy()), &grid(r.tempo.bpm, r.tempo.first_beat_secs, long), &cols, Default::default());
    let i = tief::info(p)?; let tag = |k: &str| { let v = text(s, k); if v.is_empty() { text(&i, k) } else { v }.to_string() };
    let artwork = tags::cover(p).and_then(|d| { let o = tmp.join(format!("{}.jpg", id(&p.to_string_lossy()))); std::fs::write(&o, tags::small(&d, 500).ok()?).ok()?; Some(o) });
    Ok(SourceTrack { id: number(&p.to_string_lossy()), source_path: p.into(), title: tag("t"), artist: tag("a"), album: tag("al"), genre: tag("g"), key: r.key.map(|k| k.name.to_string()).unwrap_or_default(), bpm_x100: (r.tempo.bpm * 100.0).round() as u32,
        duration_sec: long.min(65535.0) as u16, year: i["y"].as_u64().unwrap_or(0) as u16, bitrate: i["kbps"].as_u64().unwrap_or(0) as u32, sample_rate: i["rate"].as_u64().unwrap_or(0) as u32, file_size: std::fs::metadata(p)?.len(),
        analysis: vec![("DAT".into(), f.dat), ("EXT".into(), f.ext), ("2EX".into(), f.two_ex)], artwork, cues: Some(vec![]), ..Default::default() })
}

fn net() -> std::sync::MutexGuard<'static, Option<Net>> { NET.lock().unwrap_or_else(|e| e.into_inner()) }
fn close() { match net().take() { Some(Net::Watch(w)) => w.stop(), Some(Net::Serve(l, _)) => l.stop(), None => {} } }
fn taken(e: impl std::fmt::Display) -> anyhow::Error { anyhow!("cannot listen to the players: {e}. close rekordbox and rbxport, only one program can do this") }
fn serve(cx: &Cx, at: &str) -> Result<Value> {
    if rbl_db::is_rekordbox_running() && !cx.test { bail!("close rekordbox first (its helper too): only one program can be on the link") }
    let d = open(cx)?; let on = if cx.test { vec![rbl_link::Interface::loopback()] } else { rbl_link::interfaces() };
    let i = on.iter().find(|i| i.name == at).or(on.first()).cloned().ok_or_else(|| anyhow!("no network: connect the cable of the players"))?;
    close();
    let l = LinkExport::start(Arc::new(StaticSource { library: d.lib.clone(), share_root: d.at.share_root.clone() }), i, if cx.test { Ports::EPHEMERAL } else { Ports::REKORDBOX }).map_err(taken)?;
    *net() = Some(Net::Serve(l, d)); link()
}
fn link() -> Result<Value> {
    let nets: Vec<_> = rbl_link::interfaces().iter().map(|i| json!({ "name": i.name, "address": i.address })).collect();
    let one = |p: &rbl_link::Player, d: Option<&Dj>| { let s = d.and_then(|d| { let r = d.lib.row_of_id(p.loaded? as u64)?; Some(format!("{} - {}", d.lib.artist_name(r), d.lib.title.get(r as usize))) });
        json!({ "n": p.number, "name": p.name, "address": p.address, "kind": format!("{:?}", p.kind).to_lowercase(), "playing": p.playing, "master": p.master, "sync": p.sync, "bpm": p.bpm_x100 as f64 / 100.0, "song": s }) };
    Ok(match net().as_ref() {
        None => json!({ "on": "off", "nets": nets, "players": [] }),
        Some(Net::Watch(w)) => json!({ "on": "watch", "nets": nets, "players": w.peers().iter().map(|p| one(p, None)).collect::<Vec<_>>() }),
        Some(Net::Serve(l, d)) => { let s = l.snapshot(); json!({ "on": "serve", "nets": nets, "at": s.interface.name, "players": s.players.iter().map(|p| one(p, Some(d))).collect::<Vec<_>>(), "state": format!("{:?}", s.link).to_lowercase() }) }
    })
}
