//! On files made here; nothing outside a temporary folder is touched.
use grund::{json, Cx, Value};
use stamm::*;
use std::{path::Path, process::Command};
fn tone(p: &Path) { let ok = Command::new("ffmpeg").args(["-v", "error", "-y", "-f", "lavfi", "-i", "aevalsrc='0.6*sin(2*PI*60*t)*exp(-12*mod(t,0.5))+0.2*sin(2*PI*880*t)*exp(-30*mod(t,0.5))':d=16:s=44100"]).args(if p.extension().unwrap() == "ogg" { &["-c:a", "vorbis", "-strict", "-2", "-ac", "2"][..] } else { &[] }).arg(p).status().unwrap().success(); assert!(ok, "ffmpeg") }
async fn ask(cx: &grund::Ctx, op: &str, a: Value) -> Value { stamm::op(cx.clone(), op, a).await.unwrap_or_else(|e| panic!("{op}: {e:#}")) }

#[tokio::test]
async fn tags_there_and_back() {
    let (d, m) = (tempfile::tempdir().unwrap(), tempfile::tempdir().unwrap()); let cx = Cx::new(d.path().into(), true);
    let png = { let mut o = std::io::Cursor::new(vec![]); image::RgbImage::from_pixel(900, 900, image::Rgb([200, 90, 10])).write_to(&mut o, image::ImageFormat::Png).unwrap(); let p = m.path().join("c.png"); std::fs::write(&p, o.into_inner()).unwrap(); p };
    for e in ["mp3", "m4a", "flac", "wav", "aiff", "ogg", "opus"] {
        let p = m.path().join(format!("a.{e}")); tone(&p); let r = ask(&cx, "tags.save", json!({ "files": [{ "path": p, "set": { "title": ["one"], "artist": ["x", "y"], "genre": ["techno"], "bpm": ["120"], "track": ["3"], "tracks": ["9"], "date": ["1999"], "label": ["l"], "MYFIELD": ["m"] } }] })).await;
        assert!(r["done"][0]["error"].is_null(), "{e}: {r}");
        let r2 = ask(&cx, "tags.save", json!({ "name": "t", "files": [{ "path": p, "set": { "title": ["two"], "genre": [], "MYFIELD": ["n"] }, "cover": { "file": png, "size": 300 } }] })).await; assert!(r2["done"][0]["error"].is_null(), "{e}: {r2}");
        let v = ask(&cx, "tags.read", json!({ "paths": [p] })).await; let f = &v[0]["f"]; assert_eq!((&f["title"], &f["genre"], &f["MYFIELD"], &f["track"], &v[0]["covers"]), (&json!(["two"]), &Value::Null, &json!(["n"]), &json!(["3"]), &json!(1)), "{e}: {v}");
        assert_eq!(f["artist"], json!(["x", "y"]), "{e}: {f}"); assert_eq!(image::load_from_memory(&tags::cover(&p).unwrap()).unwrap().width(), 300);
        let u = ask(&cx, "tags.undo", json!({ "id": r2["undo"] })).await; assert!(u["done"][0]["error"].is_null(), "{e}: {u}");
        let v = ask(&cx, "tags.read", json!({ "paths": [p] })).await; let f = &v[0]["f"]; assert_eq!((&f["title"], &f["genre"], &f["MYFIELD"], &f["bpm"], &v[0]["covers"]), (&json!(["one"]), &json!(["techno"]), &json!(["m"]), &json!(["120"]), &json!(0)), "{e}: {v}");
    }
    // names: nothing is overwritten, and it can be taken back
    let (a, b) = (m.path().join("a.mp3"), m.path().join("a.flac")); std::fs::copy(&a, m.path().join("taken.mp3")).unwrap();
    let r = ask(&cx, "tags.rename", json!({ "files": [{ "path": a, "to": "taken" }, { "path": b, "to": "x/one" }] })).await; assert!(r["done"][0]["error"].is_string() && m.path().join("x-one.flac").exists(), "{r}");
    ask(&cx, "tags.undo", json!({ "id": r["undo"] })).await; assert!(b.exists());
    assert_eq!(std::fs::read_dir(m.path()).unwrap().flatten().filter(|e| e.file_name().to_string_lossy().starts_with('.')).count(), 0);
    // folders, tempo, the picture
    ask(&cx, "folders.add", json!({ "path": m.path() })).await; for _ in 0..100 { if folders::songs(&cx).as_array().unwrap().len() == 8 { break } tokio::time::sleep(std::time::Duration::from_millis(50)).await; }
    let s = folders::songs(&cx); assert_eq!(s.as_array().unwrap().len(), 8); assert!(s[0]["ms"].as_u64().unwrap() > 15000 && s[0]["src"] == "folder", "{s}");
    let t = ask(&cx, "tempo.of", json!({ "path": b })).await; assert!((t["bpm"].as_f64().unwrap() - 120.0).abs() < 0.5, "{t}"); let v = ask(&cx, "tags.picture", json!({ "path": b })).await; assert_eq!(v["spec"].as_str().unwrap().len(), 64000);
}
#[cfg(feature = "dj")]
#[tokio::test]
async fn a_stick_for_players() {
    let (d, m, s) = (tempfile::tempdir().unwrap(), tempfile::tempdir().unwrap(), tempfile::tempdir().unwrap()); let cx = Cx::new(d.path().into(), true); let p = m.path().join("a.mp3"); tone(&p); let o = m.path().join("b.ogg"); tone(&o);
    let song = |p: &Path, t: &str| json!({ "path": p, "t": t, "a": "me" });
    let v = dj::write(&cx, s.path(), &json!({ "lists": [{ "name": "one", "songs": [song(&p, "a"), song(&o, "b")] }] })).unwrap(); assert!(v["ok"] == true && v["songs"] == 1 && v["lists"] == 1 && v["grids"] == 1 && v["left"][0][0] == json!(o), "{v}");
}
#[test]
fn pairs_and_beats() {
    let f = [json!({ "title": "the second one", "ms": 200000 }), json!({ "title": "First", "track": "1", "ms": 100500 })]; let t = [json!({ "ms": 100000, "f": { "title": "First", "track": "1", "disc": "1" } }), json!({ "ms": 201000, "f": { "title": "The Second One (remix)", "track": "2", "disc": "1" } })];
    let p = web::pair(&f, &t); assert_eq!((&p[0][0], &p[0][1], &p[1][0], &p[1][1]), (&json!(1), &json!(0), &json!(0), &json!(1)), "{p}");
    #[cfg(feature = "dj")]
    { let g = dj::grid(120.0, 1.25, 4.0); assert_eq!((g[0].time_ms, g[2].time_ms, g[2].beat_number, g.len()), (250, 1250, 1, 8)); }
}

/// rekordbox's playlists: a smart one holds what its rule finds, one with a part that cannot be judged stays away, and so do empty ones
#[cfg(feature = "dj")]
#[test]
fn rekordbox_lists() {
    use rbl_index::testing::*;
    let t = |id, path, genre, bpm_x100| TestTrack { id, path, genre, bpm_x100, ..Default::default() };
    let mut l = library_from(&[t(1, "/m/a.mp3", "House", 12400), t(2, "/m/b.mp3", "Dub", 12500), t(3, "/m/c.mp3", "House", 9000)]);
    let rule = |c: &str| format!(r#"<NODE Id="1" LogicalOperator="1" AutomaticUpdate="1">{c}</NODE>"#);
    let (house, fast) = (r#"<CONDITION PropertyName="genre" Operator="1" ValueUnit="" ValueLeft="House" ValueRight=""/>"#, r#"<CONDITION PropertyName="bpm" Operator="5" ValueUnit="" ValueLeft="12000" ValueRight="13000"/>"#);
    add_playlist(&mut l, "plain", &[2, 0]); add_playlist(&mut l, "empty", &[]);
    add_smart_playlist(&mut l, "house", &rule(house)); add_smart_playlist(&mut l, "fast house", &rule(&format!("{house}{fast}")));
    add_smart_playlist(&mut l, "odd", &rule(&format!(r#"{house}<CONDITION PropertyName="moonphase" Operator="1" ValueUnit="" ValueLeft="1" ValueRight=""/>"#)));
    add_smart_playlist(&mut l, "no rule", &rule("")); add_smart_playlist(&mut l, "broken", "<NODE");
    let v = dj::lists(&l); let mut got: Vec<_> = v.as_array().unwrap().iter().map(|p| (p["name"].as_str().unwrap().to_string(), p["paths"].to_string())).collect(); got.sort();
    let want = [("fast house", r#"["/m/a.mp3"]"#), ("house", r#"["/m/a.mp3","/m/c.mp3"]"#), ("plain", r#"["/m/c.mp3","/m/a.mp3"]"#)].map(|(a, b)| (a.to_string(), b.to_string()));
    assert_eq!(got, want);
}
