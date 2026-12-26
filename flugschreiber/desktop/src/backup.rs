// The copies the app keeps of its own folder: one a day (the newest ten stay), one whenever it is asked for
// (manual-…, those always stay), and a copy of today's in a folder of the person's choice. Nothing here writes to the
// live notes: putting something back is done by the page, note by note, through the normal saves.
use crate::store::*;
use chrono::{DateTime, Local, NaiveDate, NaiveDateTime, TimeZone};
use serde_json::{json, Map, Value};
use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};

pub const MIRROR: &str = "Flugschreiber backups";

pub fn stamp() -> String { Local::now().format("%Y-%m-%d-%H%M%S").to_string() }
fn day(name: &str) -> Option<NaiveDate> { NaiveDate::parse_from_str(name, "%Y-%m-%d").ok() }
pub fn is_daily(n: &str) -> bool { n.len() == 10 && n.bytes().enumerate().all(|(i, b)| if i == 4 || i == 7 { b == b'-' } else { b.is_ascii_digit() }) }
pub fn is_manual(n: &str) -> bool { n.starts_with("manual-") && safe(n) }

// a file that goes away while a folder is being copied (a note put in the trash) is no reason to have no backup
fn copy(from: &Path, to: &Path) -> io::Result<()> {
    if from.is_dir() {
        fs::create_dir_all(to)?;
        for e in fs::read_dir(from)? {
            let p = e?.path();
            if name_of(&p).starts_with(TEMP) { continue; }
            match copy(&p, &to.join(name_of(&p))) { Err(e) if e.kind() == io::ErrorKind::NotFound && !p.exists() => {} r => r? }
        }
        return Ok(());
    }
    let bytes = fs::read(from)?;
    let mut f = fs::File::create(to)?;
    io::Write::write_all(&mut f, &bytes)?;
    f.sync_all()
}

static PART: AtomicU64 = AtomicU64::new(0);

// copy into a hidden folder beside the target and give it its name only when all of it is there:
// a copy that was cut short can never be taken for a backup
fn copy_whole(target: &Path, fill: impl Fn(&Path) -> io::Result<()>) -> io::Result<()> {
    let now = Local::now().timestamp_micros();
    let part = target.parent().unwrap_or(Path::new(".")).join(format!(".part-{}-{now}-{}", std::process::id(), PART.fetch_add(1, Ordering::Relaxed)));
    let r = fs::create_dir_all(&part).and_then(|_| fill(&part)).and_then(|_| if target.exists() { Err(io::ErrorKind::AlreadyExists.into()) } else { rename(&part, target) });
    if r.is_err() { let _ = fs::remove_dir_all(&part); }
    r
}

impl Store {
    // a name in backups/ that nothing has yet
    pub fn free_name(&self, name: &str) -> PathBuf {
        let (mut u, mut n) = (self.backups_dir().join(name), 2);
        while u.exists() { u = self.backups_dir().join(format!("{name}-{n}")); n += 1; }
        u
    }

    // when a backup was made: its name says it, and for a daily one the folder knows the hour
    fn made(&self, name: &str) -> i64 {
        let created = fs::metadata(self.backups_dir().join(name)).and_then(|m| m.created()).ok().map(DateTime::<Local>::from);
        let local = |d: NaiveDateTime| Local.from_local_datetime(&d).earliest().map(|d| d.timestamp_millis());
        if is_manual(name) {
            let t: String = name.chars().skip(7).take(17).collect();
            if let Some(ms) = NaiveDateTime::parse_from_str(&t, "%Y-%m-%d-%H%M%S").ok().and_then(local) { return ms; }
        }
        if let Some(c) = created.filter(|c| c.format("%Y-%m-%d").to_string() == name) { return c.timestamp_millis(); }
        name.get(..10).and_then(day).and_then(|d| local(d.and_hms_opt(0, 0, 0)?)).or(created.map(|c| c.timestamp_millis())).unwrap_or(0)
    }

    // the names of the backups, newest first; copies of damaged files are not backups
    pub fn backup_names(&self) -> Vec<String> {
        let mut all: Vec<(i64, String)> = list(&self.backups_dir()).into_iter().filter(|p| p.is_dir()).map(|p| name_of(&p))
            .filter(|n| is_daily(n) || is_manual(n)).map(|n| (self.made(&n), n)).collect();
        all.sort_by(|a, b| b.cmp(a));
        all.into_iter().map(|x| x.1).collect()
    }

    pub fn backup_list(&self) -> Value {
        self.backup_names().into_iter().map(|name| {
            let folder = self.backups_dir().join(&name);
            let books = read_json(&folder.join("library.json")).and_then(|l| l.get("notebooks")?.as_array().map(|a| a.len())).unwrap_or(0);
            json!({ "name": name, "path": shown(&folder), "at": self.made(&name), "manual": is_manual(&name), "notes": json_files(&folder.join("notes")).len(), "notebooks": books })
        }).collect()
    }

    // one copy of the library and every note per day, the newest ten days kept. Only folders named after a day are ever
    // cleared away, and none of them while something in the live folder cannot be read: the good copy may be the oldest.
    pub fn daily_backup(&self) -> Option<PathBuf> {
        let today = self.backups_dir().join(Local::now().format("%Y-%m-%d").to_string());
        if today.exists() { return Some(today); }
        if !is_library(read_json(&self.library_file()).as_ref()) { return None; }
        copy_whole(&today, |part| { copy(&self.library_file(), &part.join("library.json"))?; copy(&self.notes_dir(), &part.join("notes")) }).ok()?;
        if read_notes(&self.notes_dir()).1.is_empty() {
            let mut days: Vec<String> = self.backup_names().into_iter().filter(|n| is_daily(n)).collect();
            days.sort_by(|a, b| b.cmp(a));
            for old in days.iter().skip(10) { let _ = fs::remove_dir_all(self.backups_dir().join(old)); }
        }
        Some(today)
    }

    // everything in the data folder except the backups themselves, versions included
    pub fn backup_now(&self) -> Value {
        let fail = |e: String| json!({ "ok": false, "path": "", "name": "", "error": e });
        if !self.library_file().exists() { return fail("there is no library to back up yet".into()); }
        let items: Vec<PathBuf> = list(&self.dir).into_iter().filter(|p| !name_of(p).starts_with('.') && name_of(p) != "backups" && !p.join(MIRROR).exists()).collect();
        let target = self.free_name(&format!("manual-{}", stamp()));
        match copy_whole(&target, |part| items.iter().try_for_each(|i| copy(i, &part.join(name_of(i))))) {
            Ok(()) => json!({ "ok": true, "path": shown(&target), "name": name_of(&target), "error": "" }),
            Err(e) => fail(e.to_string()),
        }
    }

    // the whole of one backup, with the versions by note when it holds them
    pub fn backup_read(&self, name: &str) -> Value {
        let folder = self.backups_dir().join(name);
        if !(safe(name) && (is_daily(name) || is_manual(name)) && folder.exists()) {
            return json!({ "ok": false, "library": null, "notes": [], "error": "there is no backup with this name" });
        }
        let library = read_json(&folder.join("library.json"));
        let (notes, damaged) = read_notes(&folder.join("notes"));
        let ok = is_library(library.as_ref());
        let mut out = json!({ "ok": ok, "library": if ok { library.unwrap() } else { Value::Null }, "notes": notes, "damaged": damaged,
                              "error": if ok { "" } else { "the library in this backup cannot be read" } });
        let versions = folder.join("versions");
        if versions.exists() {
            let mut all = Map::new();
            for d in list(&versions) {
                let id = name_of(&d);
                if !safe(&id) { continue; }
                let v = read_versions(&d, true);
                if !v.is_empty() { all.insert(id, Value::Array(v)); }
            }
            out["versions"] = Value::Object(all);
        }
        out
    }

    // today's backup, copied to a folder elsewhere (another disk, a synced folder). Only ever adds.
    pub fn backup_mirror(&self, path: &str) -> Value {
        let fail = |e: String| json!({ "ok": false, "path": "", "error": e });
        let chosen = PathBuf::from(path);
        // a disk that is not plugged in must not be made up as a folder
        if !chosen.is_absolute() || !chosen.is_dir() { return fail(format!("the folder is not there: {path}")); }
        let real = |p: &Path| fs::canonicalize(p).unwrap_or_else(|_| p.to_path_buf());
        if real(&chosen).starts_with(real(&self.backups_dir())) { return fail("this is where the backups already are; choose another folder".into()); }
        let Some(today) = self.daily_backup() else { return fail("today's backup could not be made".into()) };
        let root = chosen.join(MIRROR);
        let target = root.join(name_of(&today));
        if target.exists() { return json!({ "ok": true, "path": shown(&target), "error": "" }); }
        match fs::create_dir_all(&root).and_then(|_| copy_whole(&target, |part| copy(&today, part))) {
            Ok(()) => json!({ "ok": true, "path": shown(&target), "error": "" }),
            Err(e) => fail(e.to_string()),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::store::tests::{library, Folder};

    #[test]
    fn backup_and_restore() {
        let t = Folder::new();
        let s = Store::new(&t.0);
        assert_eq!(s.backup_now()["error"], "there is no library to back up yet");
        s.save_library(&library(&["a"]), false);
        s.save_note(&json!({ "id": "n1", "notebookId": "a", "body": "before", "odd": { "k": [1] } }));
        s.save_version("n1", &json!({ "ts": 5, "body": "older", "name": "draft" }));
        fs::write(s.dir.join(".lock"), b"").unwrap();
        let one = s.backup_now();
        assert_eq!(one["ok"], true);
        let two = s.backup_now();
        assert_ne!(one["name"], two["name"]);
        s.save_note(&json!({ "id": "n1", "body": "after" }));
        let got = s.backup_read(one["name"].as_str().unwrap());
        assert_eq!(got["notes"], json!([{ "id": "n1", "notebookId": "a", "body": "before", "odd": { "k": [1] } }]));
        assert_eq!(got["versions"]["n1"][0]["body"], "older");
        assert_eq!(got["library"], library(&["a"]));
        // put back as the page does it: through the normal save
        assert!(s.save_note(&got["notes"][0]));
        assert_eq!(s.load()["notes"][0]["body"], "before");
        let l = s.backup_list();
        assert_eq!(l.as_array().unwrap().len(), 2);
        assert_eq!((l[0]["manual"].clone(), l[0]["notes"].clone(), l[0]["notebooks"].clone()), (json!(true), json!(1), json!(1)));
        assert!((l[0]["at"].as_i64().unwrap() - Local::now().timestamp_millis()).abs() < 20_000);
        assert!(!s.backups_dir().join(one["name"].as_str().unwrap()).join(".lock").exists());
        assert!(list(&s.backups_dir()).iter().all(|p| !name_of(p).starts_with(".part-")));
    }

    #[test]
    fn a_day_has_one_backup_and_ten_stay() {
        let t = Folder::new();
        let s = Store::new(&t.0);
        assert!(s.daily_backup().is_none());
        s.save_library(&library(&["a"]), false);
        for d in 1..=12 { fs::create_dir_all(s.backups_dir().join(format!("2001-01-{d:02}/notes"))).unwrap(); }
        fs::create_dir_all(s.backups_dir().join("manual-2001-01-01-101010")).unwrap();
        // while a note cannot be read nothing is cleared away
        fs::write(s.notes_dir().join("bad.json"), b"x").unwrap();
        let today = s.daily_backup().unwrap();
        assert_eq!(s.backup_names().len(), 14);
        fs::remove_dir_all(&today).unwrap();
        fs::remove_file(s.notes_dir().join("bad.json")).unwrap();
        assert_eq!(s.daily_backup().unwrap(), today);
        let names = s.backup_names();
        assert_eq!((names.len(), names[0].clone()), (11, name_of(&today)));
        assert!(names.contains(&"manual-2001-01-01-101010".to_string()) && !names.contains(&"2001-01-03".to_string()));
        s.save_note(&json!({ "id": "later" }));
        s.daily_backup();
        assert!(!today.join("notes/later.json").exists(), "today's copy is made once");
    }

    #[test]
    fn mirror_only_adds() {
        let t = Folder::new();
        let s = Store::new(&t.0.join("data"));
        s.save_library(&library(&["a"]), false);
        s.save_note(&json!({ "id": "n1", "body": "x" }));
        assert_eq!(s.backup_mirror("nowhere")["ok"], false);
        assert_eq!(s.backup_mirror(&shown(&t.0.join("gone")))["ok"], false);
        assert!(!t.0.join("gone").exists());
        assert!(s.backup_mirror(&shown(&s.backups_dir()))["error"].as_str().unwrap().starts_with("this is where"));
        let disk = t.0.join("disk");
        fs::create_dir_all(&disk).unwrap();
        fs::write(disk.join("own.txt"), b"mine").unwrap();
        let r = s.backup_mirror(&shown(&disk));
        assert_eq!(r["ok"], true);
        let there = PathBuf::from(r["path"].as_str().unwrap());
        assert!(there.join("notes/n1.json").exists() && disk.join("own.txt").exists());
        fs::write(there.join("mark"), b"").unwrap();
        assert_eq!(s.backup_mirror(&shown(&disk))["ok"], true);
        assert!(there.join("mark").exists());
    }

    #[test]
    fn a_damaged_backup_says_so() {
        let t = Folder::new();
        let s = Store::new(&t.0);
        let b = s.backups_dir().join("2001-01-01");
        fs::create_dir_all(b.join("notes")).unwrap();
        fs::write(b.join("library.json"), b"{").unwrap();
        fs::write(b.join("notes/n1.json"), b"{\"id\":\"n1\"}").unwrap();
        fs::write(b.join("notes/n2.json"), b"{").unwrap();
        let r = s.backup_read("2001-01-01");
        assert_eq!((r["ok"].clone(), r["library"].clone(), r["damaged"].clone()), (json!(false), Value::Null, json!(["n2.json"])));
        assert_eq!(r["notes"].as_array().unwrap().len(), 1);
        assert!(is_daily("2001-01-01") && !is_daily("2001-01-1x") && !is_daily("20010-1-01"));
    }
}
