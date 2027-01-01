//! `STAMM_SONGS=<file with one path a line> cargo test -p stamm --test tempo_real -- --ignored --nocapture`: compares the first thirty that have a bpm tag; only reads.
use lofty::{file::TaggedFileExt, probe::Probe, tag::ItemKey};
#[test]
#[ignore]
fn against_tags() {
    let dir = tempfile::tempdir().unwrap();
    let cx = grund::Cx::new(dir.path().into(), true);
    let (mut same, mut octave, mut off) = (0, 0, 0);
    for p in std::fs::read_to_string(std::env::var("STAMM_SONGS").unwrap()).unwrap().lines() {
        if same + octave + off == 30 { break }
        let p = std::path::Path::new(p);
        let Some(f) = Probe::open(p).ok().and_then(|f| f.read().ok()) else { continue };
        let Some(tag) = f.tags().iter().find_map(|t| t.get_string(&ItemKey::Bpm).or(t.get_string(&ItemKey::IntegerBpm)).and_then(|b| b.trim().parse::<f64>().ok()).filter(|b| *b > 30.0)) else { continue };
        let t = std::time::Instant::now();
        let Ok((v, _)) = stamm::tempo::of(&cx, p) else { println!("unreadable"); continue };
        let b = v["bpm"].as_f64().unwrap(); let near = |x: f64| (b - x).abs() <= x * 0.02;
        if near(tag) { same += 1 } else if near(tag * 2.0) || near(tag / 2.0) { octave += 1 } else { off += 1 }
        println!("{} tag {tag:6.1} found {b:7.2} conf {} key {} in {:.1} s", p.extension().unwrap().to_string_lossy(), v["conf"], v["key"], t.elapsed().as_secs_f32());
    }
    println!("same {same}, half or double {octave}, different {off}");
}
