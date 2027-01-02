//! Everything about one file: what is in its tags, how its sound is stored, and a picture of the whole song.
use crate::*;
use base64::{engine::general_purpose::STANDARD as B64, Engine};
use lofty::{file::{AudioFile, TaggedFile, TaggedFileExt}, probe::Probe};

pub fn open(p: &Path) -> Result<TaggedFile> { Probe::open(p).map_err(|e| anyhow!("{e}"))?.guess_file_type()?.read().map_err(|e| anyhow!("the tags of this file cannot be read: {e}")) }
/// the song in the app's words, with its stream
pub fn info(p: &Path) -> Result<Value> {
    let f = open(p)?; let x = f.properties(); let m = std::fs::metadata(p)?; let all = tags::fields(&f);
    let one = |k: &str| all.get(k).map(|v| v.join("; ")).unwrap_or_default(); let n = |s: String| s.trim().replace(',', ".").parse::<f64>().unwrap_or(0.0);
    let t = one("title"); let t = if t.is_empty() { p.file_stem().map(|s| s.to_string_lossy().to_string()).unwrap_or_default() } else { t };
    Ok(json!({ "t": t, "a": one("artist"), "al": one("album"), "aa": one("albumartist"), "g": one("genre"), "y": one("date").chars().take(4).collect::<String>().parse::<u64>().unwrap_or(0), "b": n(one("bpm")), "ms": x.duration().as_millis() as u64,
        "kbps": x.audio_bitrate().or(x.overall_bitrate()), "rate": x.sample_rate(), "bits": x.bit_depth(), "ch": x.channels(), "kind": format!("{:?}", f.file_type()).to_lowercase(), "size": m.len(), "at": stamp(p).rsplit('-').next().and_then(|s| s.parse::<u64>().ok()),
        "tagged": f.tags().iter().map(|t| format!("{:?}", t.tag_type()).to_lowercase()).collect::<Vec<_>>() }))
}
pub fn deep(p: &Path) -> Result<Value> {
    let f = open(p)?; let mut v = info(p)?;
    v["raw"] = f.tags().iter().flat_map(|t| t.items().map(move |i| json!([i.key().map_key(t.tag_type(), true).unwrap_or("?"), match i.value() { lofty::tag::ItemValue::Text(s) | lofty::tag::ItemValue::Locator(s) => s.chars().take(4000).collect::<String>(), lofty::tag::ItemValue::Binary(b) => format!("{} bytes", b.len()) }, format!("{:?}", t.tag_type()).to_lowercase()]))).collect::<Vec<_>>().into();
    v["covers"] = f.tags().iter().flat_map(|t| t.pictures()).map(|c| { let s = image::ImageReader::new(std::io::Cursor::new(c.data())).with_guessed_format().ok().and_then(|r| r.into_dimensions().ok()); json!({ "what": format!("{:?}", c.pic_type()).to_lowercase(), "size": c.data().len(), "w": s.map(|s| s.0), "h": s.map(|s| s.1) }) }).collect::<Vec<_>>().into();
    Ok(v)
}

const WIDE: usize = 2000; const BANDS: usize = 160; const ACROSS: usize = 1600;
/// {wave: 2000 columns of low, mid, high; spec: 1600 columns of 160 bands from 30 Hz to 16 kHz; peak and loudness in dB}, kept with the file's stamp
pub fn picture(cx: &Cx, p: &Path) -> Result<Value> {
    let (name, at) = (format!("deep-{}", id(&p.to_string_lossy())), stamp(p));
    if let Some(v) = cx.read(&name).filter(|v| v["at"] == at.as_str() && v["across"] == ACROSS) { return Ok(v) }
    let s = tempo::decode(p, None)?; let x = &s.samples; if x.len() < 8192 { bail!("too short for a picture") }
    let w = rbl_analysis::analyse_with(x, s.sample_rate, rbl_analysis::AnalysisPreset::Rekordbox.options()).waveform.columns;
    let wave: Vec<u8> = (0..WIDE).flat_map(|i| { let c = &w[(i * w.len() / WIDE).min(w.len() - 1)..((i + 1) * w.len() / WIDE).max(i * w.len() / WIDE + 1).min(w.len())]; let m = |f: fn(&rbl_analysis::waveform::WaveformColumn) -> u8| c.iter().map(f).max().unwrap_or(0); [m(|c| c.low), m(|c| c.mid), m(|c| c.high)] }).collect();
    let (peak, sum) = x.iter().fold((0f32, 0f64), |(m, s), v| (m.max(v.abs()), s + (*v as f64).powi(2))); let db = |v: f64| (20.0 * v.max(1e-6).log10() * 10.0).round() / 10.0;
    let v = json!({ "at": at, "wave": B64.encode(wave), "spec": B64.encode(spectrum(x, s.sample_rate as f32)), "wide": WIDE, "across": ACROSS, "bands": BANDS, "peak": db(peak as f64), "rms": db((sum / x.len() as f64).sqrt()) });
    cx.write(&name, &v)?; prune(cx); Ok(v)
}
/// the newest 200 pictures stay
fn prune(cx: &Cx) {
    let mut l: Vec<_> = std::fs::read_dir(&cx.data).into_iter().flatten().flatten().filter(|e| e.file_name().to_string_lossy().starts_with("deep-f")).filter_map(|e| Some((e.metadata().ok()?.modified().ok()?, e.path()))).collect();
    l.sort(); for (_, p) in l.iter().rev().skip(200) { let _ = std::fs::remove_file(p); }
}
pub fn spectrum(x: &[f32], rate: f32) -> Vec<u8> {
    const N: usize = 4096; let fft = realfft::RealFftPlanner::<f32>::new().plan_fft_forward(N); let (mut i, mut o) = (fft.make_input_vec(), fft.make_output_vec()); let mut out = vec![0u8; ACROSS * BANDS];
    let edge = |b: usize| ((30.0 * (16000f32 / 30.0).powf(b as f32 / BANDS as f32)) * N as f32 / rate) as usize; let room = x.len() - N;
    for c in 0..ACROSS {
        let mut sum = [0f32; BANDS];
        for k in 0..2 {
            let at = room * (c * 2 + k) / (ACROSS * 2); for (n, v) in i.iter_mut().enumerate() { *v = x[at + n] * (0.5 - 0.5 * (std::f32::consts::TAU * n as f32 / N as f32).cos()); }
            if fft.process(&mut i, &mut o).is_err() { continue }
            for (b, s) in sum.iter_mut().enumerate() { let a = edge(b).min(N / 2); let z = edge(b + 1).max(a + 1).min(N / 2 + 1); *s += o[a..z].iter().map(|v| v.norm_sqr()).fold(0.0, f32::max); }
        }
        for (b, s) in sum.iter().enumerate() { let db = 10.0 * (s / 2.0 / (N as f32 / 4.0).powi(2) + 1e-12).log10() + 3.0 * 9.06 * b as f32 / BANDS as f32; out[c * BANDS + b] = ((db + 72.0) / 66.0 * 255.0).clamp(0.0, 255.0) as u8; }
    }
    out
}
