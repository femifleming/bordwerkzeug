// Everything the app remembers lives in one folder as plain JSON: the library (notebooks, applications, settings),
// one file per note, the saved versions of each note, the state of the window (where you were), and a dated backup
// of the lot once a day. The format is the Mac app's (app/Sources/Store.swift), so a folder can move between them.
// Every write is atomic, so a crash in the middle of a save cannot damage a note.
// A file that cannot be read is never written over before a copy of it is in backups/damaged-<date>.
// The backups themselves are in backup.rs.
use serde_json::{json, Map, Value};
use std::collections::HashSet;
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::Mutex;
use std::time::Duration;

pub const TEMP: &str = ".flug-tmp-";

#[derive(Default)]
struct Run {
    // set while the library on disk cannot be read: the notebooks that a library put in its place has to know
    lost: Option<HashSet<String>>,
    damaged_dir: Option<PathBuf>, // where this run puts its copies of damaged files
}

pub struct Store {
    pub dir: PathBuf,
    run: Mutex<Run>,
}

// a path as the page sees it: always with forward slashes
pub fn shown(p: &Path) -> String {
    let s = p.to_string_lossy();
    if cfg!(windows) { s.replace('\\', "/") } else { s.into_owned() }
}

// ids come from the page: letters, digits and dashes only, so an id can never leave its folder
pub fn safe(id: &str) -> bool {
    !id.is_empty() && id.len() <= 64 && id.bytes().all(|b| b.is_ascii_digit() || b.is_ascii_lowercase() || b == b'-') && !(cfg!(windows) && reserved(id))
}
// names that Windows keeps for devices
pub fn reserved(name: &str) -> bool {
    let n = name.split('.').next().unwrap_or("").trim_end().to_ascii_lowercase();
    ["con", "prn", "aux", "nul"].contains(&n.as_str()) || (n.len() == 4 && (n.starts_with("com") || n.starts_with("lpt")) && n.as_bytes()[3].is_ascii_digit())
}

// half of a character (a cut emoji) can be written in JSON but is not text: it becomes the replacement mark,
// so that one such character never stops a save
fn mend(s: &str) -> String {
    let b = s.as_bytes();
    let hex = |i: usize| -> Option<u32> { if i + 6 <= b.len() && b[i] == b'\\' && b[i + 1] == b'u' { std::str::from_utf8(&b[i + 2..i + 6]).ok().and_then(|h| u32::from_str_radix(h, 16).ok()) } else { None } };
    let mut out: Vec<u8> = Vec::with_capacity(b.len());
    let mut i = 0;
    while i < b.len() {
        if b[i] != b'\\' { out.push(b[i]); i += 1; continue; }
        match hex(i) {
            Some(h) if (0xD800..0xDC00).contains(&h) && hex(i + 6).is_some_and(|l| (0xDC00..0xE000).contains(&l)) => { out.extend_from_slice(&b[i..i + 12]); i += 12; }
            Some(h) if (0xD800..0xE000).contains(&h) => { out.extend_from_slice(b"\\ufffd"); i += 6; }
            Some(_) => { out.extend_from_slice(&b[i..i + 6]); i += 6; }
            None => { let n = (i + 2).min(b.len()); out.extend_from_slice(&b[i..n]); i = n; }
        }
    }
    String::from_utf8_lossy(&out).into_owned()
}
pub fn parse(bytes: &[u8]) -> Option<Value> {
    let s = std::str::from_utf8(bytes).ok()?;
    let s = s.strip_prefix('\u{FEFF}').unwrap_or(s);
    serde_json::from_str(s).ok().or_else(|| serde_json::from_str(&mend(s)).ok())
}

pub fn read_json(p: &Path) -> Option<Value> { parse(&fs::read(p).ok()?) }

pub fn pretty(v: &Value) -> Vec<u8> {
    let mut v = v.clone();
    v.sort_all_objects(); // as the Mac writes it: a file that did not change stays the same byte for byte
    serde_json::to_vec_pretty(&v).unwrap_or_default()
}

static COUNT: AtomicU64 = AtomicU64::new(0);

// Windows refuses a rename for a moment while another program (a virus scanner, a sync client) looks at the file
pub fn rename(from: &Path, to: &Path) -> std::io::Result<()> {
    let mut wait = 10;
    loop {
        match fs::rename(from, to) {
            Err(e) if cfg!(windows) && wait < 1000 && matches!(e.raw_os_error(), Some(5 | 32 | 33)) => { std::thread::sleep(Duration::from_millis(wait)); wait *= 2; }
            r => return r,
        }
    }
}

// written beside the file, then put in its place in one step: there is always a whole file, the old one or the new one
pub fn write_atomic(to: &Path, bytes: &[u8]) -> std::io::Result<()> {
    let folder = to.parent().unwrap_or(Path::new("."));
    let tmp = folder.join(format!("{TEMP}{}-{}", std::process::id(), COUNT.fetch_add(1, Ordering::Relaxed)));
    let r = (|| {
        let mut f = fs::File::create(&tmp)?;
        f.write_all(bytes)?;
        f.sync_all()?;
        drop(f);
        rename(&tmp, to)
    })();
    if r.is_err() { let _ = fs::remove_file(&tmp); }
    #[cfg(unix)]
    if r.is_ok() { if let Ok(d) = fs::File::open(folder) { let _ = d.sync_all(); } }
    r
}

fn write_json(v: &Value, to: &Path) -> bool { (v.is_object() || v.is_array()) && write_atomic(to, &pretty(v)).is_ok() }

// a library is only one if it holds a list of notebooks; a note only if it has an id
pub fn is_library(v: Option<&Value>) -> bool { v.and_then(|v| v.get("notebooks")).is_some_and(|n| n.is_array()) }
pub fn notebook_ids(v: Option<&Value>) -> HashSet<String> {
    v.and_then(|v| v.get("notebooks")).and_then(|n| n.as_array()).map(|a| a.iter().filter_map(|n| n.get("id")?.as_str().map(String::from)).collect()).unwrap_or_default()
}
fn read_note(p: &Path) -> Option<Value> { read_json(p).filter(|n| n.get("id").and_then(|i| i.as_str()).is_some_and(|i| !i.is_empty())) }

pub fn name_of(p: &Path) -> String { p.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default() }
pub fn list(folder: &Path) -> Vec<PathBuf> { fs::read_dir(folder).map(|r| r.flatten().map(|e| e.path()).collect()).unwrap_or_default() }
pub fn json_files(folder: &Path) -> Vec<PathBuf> {
    list(folder).into_iter().filter(|p| p.extension().is_some_and(|e| e == "json") && !name_of(p).starts_with("._")).collect()
}

// every note file in a folder that can be read, and the names of those that cannot
pub fn read_notes(folder: &Path) -> (Vec<Value>, Vec<String>) {
    let (mut notes, mut damaged) = (vec![], vec![]);
    for f in json_files(folder) { match read_note(&f) { Some(n) => notes.push(n), None => damaged.push(name_of(&f)) } }
    damaged.sort();
    (notes, damaged)
}

pub fn ts_of(v: &Value) -> Option<i64> { let t = v.get("ts")?; t.as_i64().or_else(|| t.as_f64().map(|f| f as i64)) }

pub fn read_versions(folder: &Path, body: bool) -> Vec<Value> {
    let mut out: Vec<Value> = json_files(folder).iter().filter_map(|f| read_json(f)).filter(|v| v.is_object()).collect();
    if !body { for v in &mut out { if let Some(o) = v.as_object_mut() { o.shift_remove("body"); } } }
    out.sort_by_key(|v| std::cmp::Reverse(ts_of(v).unwrap_or(0)));
    out
}

impl Store {
    pub fn new(dir: &Path) -> Store {
        let s = Store { dir: dir.to_path_buf(), run: Mutex::new(Run::default()) };
        for d in [s.dir.clone(), s.notes_dir(), s.versions_dir(), s.backups_dir()] { let _ = fs::create_dir_all(d); }
        s
    }
    pub fn library_file(&self) -> PathBuf { self.dir.join("library.json") }
    pub fn notes_dir(&self) -> PathBuf { self.dir.join("notes") }
    pub fn versions_dir(&self) -> PathBuf { self.dir.join("versions") }
    pub fn backups_dir(&self) -> PathBuf { self.dir.join("backups") }

    // what a save that was cut short left behind; only called while no other copy of the app has this folder
    pub fn sweep(&self) {
        for d in [self.dir.clone(), self.notes_dir()] {
            for f in list(&d) { if name_of(&f).starts_with(TEMP) { let _ = fs::remove_file(f); } }
        }
    }

    pub fn load(&self) -> Value {
        let mut run = self.run.lock().unwrap();
        let (notes, mut damaged) = read_notes(&self.notes_dir());
        for n in &damaged { self.set_aside(&mut run, &self.notes_dir().join(n)); }
        let there = self.library_file().exists();
        let library = read_json(&self.library_file());
        let library_damaged = there && !is_library(library.as_ref());
        run.lost = None;
        if library_damaged {
            damaged.insert(0, "library.json".into());
            self.set_aside(&mut run, &self.library_file());
            // what was in it: the notebooks the notes are in, and those of the newest backup that can be read
            let mut known: HashSet<String> = notes.iter().filter_map(|n| n.get("notebookId")?.as_str()).filter(|s| !s.is_empty()).map(String::from).collect();
            for b in self.backup_names() {
                let old = read_json(&self.backups_dir().join(b).join("library.json"));
                if is_library(old.as_ref()) { known.extend(notebook_ids(old.as_ref())); break; }
            }
            run.lost = Some(known);
        }
        json!({
            "library": if library_damaged { Value::Null } else { library.unwrap_or(Value::Null) },
            "state": read_json(&self.dir.join("state.json")).unwrap_or(Value::Null),
            "notes": notes,
            "dataDir": shown(&self.dir),
            "damaged": damaged,
            "libraryDamaged": library_damaged,
            "libraryMissing": !there,
        })
    }

    // a copy of a file that cannot be read, in backups/damaged-<date>; one copy is enough however often the app starts
    fn set_aside(&self, run: &mut Run, file: &Path) -> bool {
        let Ok(bytes) = fs::read(file) else { return false };
        let name = name_of(file);
        for d in list(&self.backups_dir()) {
            if !name_of(&d).starts_with("damaged-") { continue; }
            // a second one of the same name is there as 2-name
            if list(&d).iter().any(|f| name_of(f).ends_with(&name) && fs::read(f).is_ok_and(|b| b == bytes)) { return true; }
        }
        let folder = run.damaged_dir.get_or_insert_with(|| self.free_name(&format!("damaged-{}", crate::backup::stamp()))).clone();
        let _ = fs::create_dir_all(&folder);
        let (mut to, mut n) = (folder.join(&name), 2);
        while to.exists() { to = folder.join(format!("{n}-{name}")); n += 1; }
        write_atomic(&to, &bytes).is_ok()
    }

    // before a write: is what is there readable, or at least safely copied?
    fn may_replace(&self, run: &mut Run, file: &Path, readable: bool) -> bool { !file.exists() || readable || self.set_aside(run, file) }

    // refused: anything without a list of notebooks, and, while the library on disk is damaged, one that knows none of the
    // notebooks that were in it (a new, empty one). A library brought back from a backup knows them and is taken.
    // over_damaged is for a person who has been told and wants to begin again.
    pub fn save_library(&self, lib: &Value, over_damaged: bool) -> bool {
        if !is_library(Some(lib)) { return false; }
        let mut run = self.run.lock().unwrap();
        if let Some(known) = &run.lost { if !over_damaged && !known.is_empty() && known.is_disjoint(&notebook_ids(Some(lib))) { return false; } }
        let file = self.library_file();
        let readable = is_library(read_json(&file).as_ref());
        if !self.may_replace(&mut run, &file, readable) || !write_json(lib, &file) { return false; }
        run.lost = None;
        true
    }
    pub fn save_state(&self, st: &Value) -> bool { write_json(st, &self.dir.join("state.json")) }

    pub fn save_note(&self, note: &Value) -> bool {
        let Some(id) = note.get("id").and_then(|i| i.as_str()).filter(|i| safe(i)) else { return false };
        let file = self.notes_dir().join(format!("{id}.json"));
        let mut run = self.run.lock().unwrap();
        let readable = read_note(&file).is_some();
        self.may_replace(&mut run, &file, readable) && write_json(note, &file)
    }
    pub fn delete_note(&self, id: &str) -> bool {
        if !safe(id) { return false; }
        let _ = fs::remove_file(self.notes_dir().join(format!("{id}.json")));
        let _ = fs::remove_dir_all(self.versions_dir().join(id));
        true
    }

    // versions: the "saves" of a note. Kept: every named one, and the newest 40 automatic ones.
    pub fn save_version(&self, note: &str, version: &Value) -> bool {
        let Some(ts) = ts_of(version).filter(|_| safe(note)) else { return false };
        let d = self.versions_dir().join(note);
        let _ = fs::create_dir_all(&d);
        let ok = write_json(version, &d.join(format!("{ts}.json")));
        for v in self.versions(note).iter().filter(|v| v.get("auto") == Some(&Value::Bool(true))).skip(40) {
            if let Some(t) = ts_of(v) { let _ = fs::remove_file(d.join(format!("{t}.json"))); }
        }
        ok
    }
    pub fn versions(&self, note: &str) -> Vec<Value> { if safe(note) { read_versions(&self.versions_dir().join(note), false) } else { vec![] } }
    pub fn version(&self, note: &str, ts: i64) -> Value {
        if !safe(note) { return Value::Null; }
        read_json(&self.versions_dir().join(note).join(format!("{ts}.json"))).filter(|v| v.is_object()).unwrap_or(Value::Null)
    }
    pub fn delete_version(&self, note: &str, ts: i64) -> bool {
        if !safe(note) { return false; }
        let _ = fs::remove_file(self.versions_dir().join(note).join(format!("{ts}.json")));
        true
    }

    // the store.* commands of the page
    pub fn run(&self, cmd: &str, a: &Map<String, Value>) -> Option<Value> {
        let str = |k: &str| a.get(k).and_then(|v| v.as_str()).unwrap_or("");
        let ts = || a.get("ts").and_then(|t| t.as_i64().or_else(|| t.as_f64().map(|f| f as i64))).unwrap_or(0);
        let part = |k: &str| a.get(k).cloned().unwrap_or_else(|| json!({}));
        Some(match cmd {
            "store.load" => self.load(),
            "store.saveLibrary" => json!(self.save_library(&part("library"), a.get("overDamaged") == Some(&Value::Bool(true)))),
            "store.saveState" => json!(self.save_state(&part("state"))),
            "store.saveNote" => json!(self.save_note(&part("note"))),
            "store.deleteNote" => json!(self.delete_note(str("id"))),
            "store.saveVersion" => json!(self.save_version(str("noteId"), &part("version"))),
            "store.versions" => json!(self.versions(str("noteId"))),
            "store.version" => self.version(str("noteId"), ts()),
            "store.deleteVersion" => json!(self.delete_version(str("noteId"), ts())),
            _ => return None,
        })
    }
}

#[cfg(test)]
pub mod tests {
    use super::*;

    pub struct Folder(pub PathBuf);
    impl Folder {
        pub fn new() -> Folder {
            let p = std::env::temp_dir().join(format!("flug-test-{}-{}", std::process::id(), COUNT.fetch_add(1, Ordering::Relaxed)));
            fs::create_dir_all(&p).unwrap();
            Folder(p)
        }
    }
    impl Drop for Folder { fn drop(&mut self) { let _ = fs::remove_dir_all(&self.0); } }

    pub fn library(ids: &[&str]) -> Value { json!({ "notebooks": ids.iter().map(|i| json!({ "id": i, "name": i })).collect::<Vec<_>>(), "settings": {} }) }
    fn damaged_copies(s: &Store) -> Vec<PathBuf> {
        list(&s.backups_dir()).into_iter().filter(|d| name_of(d).starts_with("damaged-")).flat_map(|d| list(&d)).collect()
    }

    #[test]
    fn unknown_keys_survive() {
        let t = Folder::new();
        let s = Store::new(&t.0);
        let lib = json!({ "notebooks": [{ "id": "a", "later": { "deep": [1, 2.5, null, true, 0.1, 1735123456789i64] } }], "fromTheFuture": { "z": 1, "a": "é\u{1F600}" } });
        let note = json!({ "id": "n1", "body": "Ada Example\n\ttab \"quoted\" \\ \u{2028}", "unknown": [[], {}, ""], "modified": 1735123456789.25 });
        assert!(s.save_library(&lib, false) && s.save_note(&note) && s.save_state(&json!({ "page": "write", "odd": { "x": 1 } })));
        let got = Store::new(&t.0).load();
        assert_eq!(got["library"], lib);
        assert_eq!(got["notes"], json!([note]));
        assert_eq!(got["state"]["odd"]["x"], 1);
        assert_eq!(got["damaged"], json!([]));
        assert_eq!((got["libraryDamaged"].clone(), got["libraryMissing"].clone()), (json!(false), json!(false)));
    }

    #[test]
    fn half_a_character_does_not_stop_a_save() {
        let v = parse(br#"{"id":"n1","body":"a\ud83d b\udc00 \ud83d\ude00 \\ud83d \n"}"#).unwrap();
        assert_eq!(v["body"], "a\u{fffd} b\u{fffd} \u{1F600} \\ud83d \n");
        assert_eq!(parse(b"\xEF\xBB\xBF{\"a\":1}").unwrap()["a"], 1);
        assert!(parse(b"{\"a\":").is_none());
    }

    #[test]
    fn interrupted_write_leaves_the_old_note() {
        let t = Folder::new();
        let s = Store::new(&t.0);
        assert!(s.save_note(&json!({ "id": "n1", "body": "whole" })));
        // the app was stopped while it wrote the next save: half a file beside the note
        let half = s.notes_dir().join(format!("{TEMP}9-9"));
        fs::write(&half, b"{ \"id\": \"n1\", \"bo").unwrap();
        let s = Store::new(&t.0);
        let got = s.load();
        assert_eq!(got["notes"][0]["body"], "whole");
        assert_eq!(got["damaged"], json!([]));
        s.sweep();
        assert!(!half.exists() && s.notes_dir().join("n1.json").exists());
        // a write that cannot be finished says so and leaves nothing behind
        assert!(write_atomic(&s.notes_dir(), b"x").is_err());
        assert!(list(&s.dir).iter().all(|f| !name_of(f).starts_with(TEMP)));
        assert_eq!(s.load()["notes"][0]["body"], "whole");
    }

    #[test]
    fn damaged_library_is_kept_and_not_wiped() {
        let t = Folder::new();
        let s = Store::new(&t.0);
        s.save_library(&library(&["a", "b"]), false);
        s.save_note(&json!({ "id": "n1", "notebookId": "a" }));
        s.daily_backup().unwrap();
        fs::write(s.library_file(), b"{ \"notebooks\": [ { \"id\": \"a\"").unwrap();
        let s = Store::new(&t.0);
        let got = s.load();
        assert_eq!((got["library"].clone(), got["libraryDamaged"].clone(), got["damaged"].clone()), (Value::Null, json!(true), json!(["library.json"])));
        assert_eq!(damaged_copies(&s).len(), 1);
        s.load();
        Store::new(&t.0).load();
        assert_eq!(damaged_copies(&s).len(), 1, "one copy is enough");
        assert!(!s.save_library(&library(&["new"]), false), "a new library may not take its place");
        assert!(fs::read(s.library_file()).unwrap().ends_with(b"\"a\""));
        assert!(!s.save_library(&json!({ "settings": {} }), true), "not a library");
        assert!(s.save_library(&library(&["b"]), false), "one that knows a notebook is taken");
        assert!(s.save_library(&library(&["new"]), false), "and then all is as usual");
        fs::write(s.library_file(), b"[]").unwrap();
        s.load();
        assert!(!s.save_library(&library(&["other"]), false));
        assert!(s.save_library(&library(&["other"]), true), "the person wants to begin again");
        assert_eq!(damaged_copies(&s).len(), 2);
    }

    #[test]
    fn damaged_note_is_copied_before_a_save() {
        let t = Folder::new();
        let s = Store::new(&t.0);
        s.save_note(&json!({ "id": "good", "body": "x" }));
        let bad = s.notes_dir().join("bad.json");
        fs::write(&bad, b"\x00\x01half").unwrap();
        fs::write(s.notes_dir().join("noid.json"), b"{\"body\":\"text\"}").unwrap();
        let got = s.load();
        assert_eq!(got["damaged"], json!(["bad.json", "noid.json"]));
        assert_eq!(got["notes"].as_array().unwrap().len(), 1);
        assert!(bad.exists(), "the file itself stays");
        // damaged later, while the app runs: the save makes the copy
        fs::write(&bad, b"other damage").unwrap();
        assert!(s.save_note(&json!({ "id": "bad", "body": "new" })));
        let copies: Vec<Vec<u8>> = damaged_copies(&s).iter().map(|f| fs::read(f).unwrap()).collect();
        assert!(copies.contains(&b"\x00\x01half".to_vec()) && copies.contains(&b"other damage".to_vec()));
        assert_eq!(read_json(&bad).unwrap()["body"], "new");
    }

    #[test]
    fn ids_never_leave_their_folder() {
        let t = Folder::new();
        let s = Store::new(&t.0.join("data"));
        fs::write(t.0.join("outside.json"), b"{\"id\":\"x\",\"ts\":1}").unwrap();
        for id in ["../outside", "..", ".", "", "a/b", "a\\b", "C:x", "A", "a.b", "a\0", "é", &"a".repeat(65)] {
            assert!(!safe(id), "{id}");
            assert!(!s.save_note(&json!({ "id": id })) && !s.delete_note(id) && !s.save_version(id, &json!({ "ts": 1 })) && !s.delete_version(id, 1));
            assert!(s.versions(id).is_empty() && s.version(id, 1).is_null());
            assert_eq!(s.backup_read(id)["ok"], false);
        }
        assert!(t.0.join("outside.json").exists());
        assert!(safe("m4x-9") && safe(&"a".repeat(64)));
        assert!(reserved("con") && reserved("NUL.txt") && reserved("com1") && !reserved("contact") && !reserved("com"));
    }

    #[test]
    fn versions_keep_named_and_newest_forty() {
        let t = Folder::new();
        let s = Store::new(&t.0);
        assert!(s.save_version("n1", &json!({ "ts": 1, "auto": false, "name": "first", "body": "one" })));
        for i in 0..45 { assert!(s.save_version("n1", &json!({ "ts": 100 + i, "auto": true, "body": "b" }))); }
        assert!(!s.save_version("n1", &json!({ "auto": true })));
        let v = s.versions("n1");
        assert_eq!((v.len(), v[0]["ts"].clone(), v[40]["ts"].clone()), (41, json!(144), json!(1)));
        assert!(v[0].get("body").is_none());
        assert_eq!(s.version("n1", 1)["body"], "one");
        assert!(s.delete_version("n1", 1) && s.version("n1", 1).is_null());
        assert!(s.delete_note("n1") && s.versions("n1").is_empty());
    }
}
