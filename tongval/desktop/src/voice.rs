// Speaking Dutch, the way mac/main.swift does it: the pre-rendered neural voice cache first
// (<voice dir>/<engine>-<voice>/<sha1>.m4a + .json word times), the system's own Dutch voice for anything else.
//   Windows: Windows.Media.SpeechSynthesis (the Dutch voices from Settings → Speech), with word timings
//   Linux:   espeak-ng (-v nl)
//   macOS:   `say` (only when this shell is run on a Mac; the Mac app itself uses AVSpeechSynthesizer)
// Native code turns the text into a WAV; the page plays it (TVX.play in main.rs), so rate, word highlights
// and the end of a clip work the same everywhere.

use serde_json::{json, Value};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};

pub const ENGINE_RANK: [(&str, i32); 4] = [("voxtral", 40), ("chatterbox", 30), ("xtts", 20), ("piper", 10)];
fn engine_rank(e: &str) -> Option<i32> { ENGINE_RANK.iter().find(|(n, _)| *n == e).map(|(_, r)| *r) }
fn engine_title(e: &str) -> &'static str {
    match e { "voxtral" => "Voxtral TTS (Mistral)", "chatterbox" => "Chatterbox Multilingual", "xtts" => "XTTS-v2", _ => "Piper" }
}

#[derive(Clone)]
pub struct CacheVoice { pub folder: String, pub engine: String, pub voice: String, pub count: usize }
impl CacheVoice {
    fn lang(&self) -> &'static str { if self.voice.starts_with("nl_BE") { "nl-BE" } else { "nl-NL" } }
    fn score(&self) -> i32 { engine_rank(&self.engine).unwrap_or(0) * 10 + if self.lang() == "nl-NL" { 5 } else { 0 } + if self.voice.contains("female") { 1 } else { 0 } }
    fn name(&self) -> String {
        let cap = |s: &str| s.split(['_', ' ']).filter(|w| !w.is_empty()).map(|w| { let mut c = w.chars(); c.next().map(|f| f.to_uppercase().collect::<String>() + c.as_str()).unwrap_or_default() }).collect::<Vec<_>>().join(" ");
        if self.engine == "piper" { let p: Vec<&str> = self.voice.split('-').collect(); if p.len() >= 2 { return cap(p[1]); } return self.voice.clone(); }
        cap(&self.voice)
    }
}

#[derive(Clone)]
pub struct SysVoice { pub id: String, pub name: String, pub lang: String, pub q: i32 }

pub struct Voices { pub cache: Vec<CacheVoice>, pub sys: Vec<SysVoice> }
static VOICES: OnceLock<Mutex<Option<Voices>>> = OnceLock::new();
fn store() -> &'static Mutex<Option<Voices>> { VOICES.get_or_init(|| Mutex::new(None)) }

pub fn scan_cache(dir: &Path) -> Vec<CacheVoice> {
    let mut out = Vec::new();
    for e in std::fs::read_dir(dir).map(|r| r.flatten().collect::<Vec<_>>()).unwrap_or_default() {
        let n = e.file_name().to_string_lossy().into_owned();
        if n.starts_with('.') { continue; }
        let Some((engine, voice)) = n.split_once('-') else { continue };
        if engine_rank(engine).is_none() { continue; }
        let count = std::fs::read_dir(e.path()).map(|r| r.flatten().filter(|f| f.file_name().to_string_lossy().ends_with(".m4a")).count()).unwrap_or(0);
        if count > 0 { out.push(CacheVoice { folder: n.clone(), engine: engine.into(), voice: voice.into(), count }); }
    }
    out.sort_by_key(|v| -v.score());
    out
}

/// The system's Dutch voices, best first.
pub fn scan_sys() -> Vec<SysVoice> {
    #[cfg(target_os = "windows")]
    { return win::voices(); }
    #[cfg(target_os = "macos")]
    {
        // `say -v '?'`: "Xander (Enhanced)   nl_NL    # Hallo..."
        let out = std::process::Command::new("/usr/bin/say").args(["-v", "?"]).output().map(|o| String::from_utf8_lossy(&o.stdout).into_owned()).unwrap_or_default();
        let mut v: Vec<SysVoice> = out.lines().filter_map(|l| {
            let (head, _) = l.split_once('#')?;
            let mut parts: Vec<&str> = head.split_whitespace().collect();
            let lang = parts.pop()?.replace('_', "-");
            if !lang.to_lowercase().starts_with("nl") { return None; }
            let name = parts.join(" ");
            let q = if name.contains("Premium") { 3 } else if name.contains("Enhanced") { 2 } else { 1 };
            Some(SysVoice { id: format!("say:{name}"), name, lang, q })
        }).collect();
        v.sort_by_key(|x| -(x.q * 10 + if x.lang == "nl-NL" { 5 } else { 0 }));
        return v;
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        if espeak().is_some() { return vec![SysVoice { id: "espeak:nl".into(), name: "Nederlands".into(), lang: "nl-NL".into(), q: 1 }]; }
        Vec::new()
    }
}

#[cfg(all(unix, not(target_os = "macos")))]
fn espeak() -> Option<PathBuf> {
    for n in ["espeak-ng", "espeak"] {
        for d in ["/usr/bin", "/usr/local/bin", "/bin"] { let p = Path::new(d).join(n); if p.exists() { return Some(p); } }
    }
    None
}

pub fn rescan(cache_dir: &Path) -> Value {
    let cache = scan_cache(cache_dir);
    let sys = scan_sys();
    let mut list: Vec<Value> = sys.iter().map(|v| json!({"id": v.id, "name": v.name, "lang": v.lang, "q": v.q, "kind": "apple"})).collect();
    list.extend(cache.iter().map(|v| json!({"id": format!("cache:{}", v.folder), "name": v.name(), "lang": v.lang(), "q": 2, "kind": "cache",
        "engine": v.engine, "engineTitle": engine_title(&v.engine), "count": v.count})));
    *store().lock().unwrap() = Some(Voices { cache, sys });
    Value::Array(list)
}
fn with_voices<T>(cache_dir: &Path, f: impl FnOnce(&Voices) -> T) -> T {
    let mut g = store().lock().unwrap();
    if g.is_none() { *g = Some(Voices { cache: scan_cache(cache_dir), sys: scan_sys() }); }
    f(g.as_ref().unwrap())
}

/// cache key = sha1(text trimmed, whitespace collapsed, lower-cased): the same as tools/render_cache.py and the Mac app
pub fn cache_key(text: &str) -> String {
    let norm = text.split_whitespace().collect::<Vec<_>>().join(" ").to_lowercase();
    sha1_smol::Sha1::from(norm.as_bytes()).digest().to_string()
}
fn cached(dir: &Path, folder: &str, text: &str) -> Option<PathBuf> {
    let p = dir.join(folder).join(cache_key(text) + ".m4a");
    if p.exists() { Some(p) } else { None }
}

/// What to play: a WAV, its word timings ([utf16 offset, length, seconds]), and whether to pitch it up (speaker B
/// with only one rendered voice). `source` says where it came from.
pub struct Clip { pub wav: Vec<u8>, pub words: Vec<[f64; 3]>, pub shift: bool, pub source: String }

pub fn choose(cache_dir: &Path, text: &str, want: &str, alt: bool) -> Result<Clip, String> {
    let (cache, sys) = with_voices(cache_dir, |v| (v.cache.clone(), v.sys.clone()));
    let mut cache_choice: Option<String> = None;
    let mut sys_choice: Option<SysVoice> = None;
    let mut shift = false;
    if let Some(c) = want.strip_prefix("cache:") { cache_choice = Some(c.to_string()); }
    else if let Some(v) = sys.iter().find(|v| v.id == want) { sys_choice = Some(v.clone()); }
    else if let Some(best) = cache.first() {
        let second = cache.iter().skip(1).find(|v| v.engine == best.engine);
        cache_choice = Some(if alt { second.unwrap_or(best).folder.clone() } else { best.folder.clone() });
        shift = alt && second.is_none();
    }
    if let Some(cv) = &cache_choice {
        if let Some(p) = cached(cache_dir, cv, text) { if let Ok(c) = clip_from_cache(&p, shift) { return Ok(c); } }
    }
    // not rendered in that voice: any other cached neural voice beats the system voice (unless one was picked by name)
    if sys_choice.is_none() {
        for v in cache.iter().filter(|v| Some(&v.folder) != cache_choice.as_ref()) {
            if let Some(p) = cached(cache_dir, &v.folder, text) { if let Ok(c) = clip_from_cache(&p, alt) { return Ok(c); } }
        }
    }
    let (voice, shift) = match sys_choice {
        Some(v) => (Some(v), false),
        None => if alt && sys.len() > 1 { (Some(sys[1].clone()), false) } else { (sys.first().cloned(), alt) },
    };
    let Some(voice) = voice else { return Err("no-voice".into()) };
    let (wav, words) = system_tts(text, &voice)?;
    Ok(Clip { wav, words, shift, source: format!("system:{}", voice.name) })
}

fn clip_from_cache(p: &Path, shift: bool) -> Result<Clip, String> {
    let wav = decode_to_wav(p)?;
    let words = std::fs::read(p.with_extension("json")).ok().and_then(|d| serde_json::from_slice::<Value>(&d).ok())
        .and_then(|o| o.get("words").and_then(|w| w.as_array()).cloned()).unwrap_or_default()
        .into_iter().filter_map(|w| { let a = w.as_array()?; if a.len() < 3 { return None; } Some([a[0].as_f64()?, a[1].as_f64()?, a[2].as_f64()?]) }).collect();
    let folder = p.parent().and_then(|x| x.file_name()).map(|x| x.to_string_lossy().into_owned()).unwrap_or_default();
    Ok(Clip { wav, words, shift, source: format!("cache:{folder}{}", if shift { "+pitch" } else { "" }) })
}

/// m4a (AAC) → 16-bit WAV, in Rust (symphonia), so it plays in every web view whatever codecs the system has.
pub fn decode_to_wav(p: &Path) -> Result<Vec<u8>, String> {
    use symphonia::core::{audio::SampleBuffer, codecs::DecoderOptions, formats::FormatOptions, io::MediaSourceStream, meta::MetadataOptions, probe::Hint};
    let f = std::fs::File::open(p).map_err(|e| e.to_string())?;
    let mss = MediaSourceStream::new(Box::new(f), Default::default());
    let mut hint = Hint::new(); hint.with_extension("m4a");
    let probed = symphonia::default::get_probe().format(&hint, mss, &FormatOptions::default(), &MetadataOptions::default()).map_err(|e| e.to_string())?;
    let mut format = probed.format;
    let track = format.default_track().ok_or("no audio track")?.clone();
    let mut dec = symphonia::default::get_codecs().make(&track.codec_params, &DecoderOptions::default()).map_err(|e| e.to_string())?;
    let rate = track.codec_params.sample_rate.unwrap_or(24000);
    let mut chans = track.codec_params.channels.map(|c| c.count()).unwrap_or(1);
    let mut pcm: Vec<i16> = Vec::new();
    while let Ok(packet) = format.next_packet() {
        if packet.track_id() != track.id { continue; }
        let Ok(buf) = dec.decode(&packet) else { continue };
        chans = buf.spec().channels.count();
        let mut sb = SampleBuffer::<i16>::new(buf.capacity() as u64, *buf.spec());
        sb.copy_interleaved_ref(buf);
        pcm.extend_from_slice(sb.samples());
    }
    if pcm.is_empty() { return Err("empty clip".into()); }
    Ok(wav_bytes(&pcm, rate, chans as u16))
}

pub fn wav_bytes(pcm: &[i16], rate: u32, chans: u16) -> Vec<u8> {
    let data_len = (pcm.len() * 2) as u32;
    let mut w = Vec::with_capacity(44 + data_len as usize);
    w.extend_from_slice(b"RIFF"); w.extend_from_slice(&(36 + data_len).to_le_bytes()); w.extend_from_slice(b"WAVEfmt ");
    w.extend_from_slice(&16u32.to_le_bytes()); w.extend_from_slice(&1u16.to_le_bytes()); w.extend_from_slice(&chans.to_le_bytes());
    w.extend_from_slice(&rate.to_le_bytes()); w.extend_from_slice(&(rate * chans as u32 * 2).to_le_bytes());
    w.extend_from_slice(&(chans * 2).to_le_bytes()); w.extend_from_slice(&16u16.to_le_bytes());
    w.extend_from_slice(b"data"); w.extend_from_slice(&data_len.to_le_bytes());
    for s in pcm { w.extend_from_slice(&s.to_le_bytes()); }
    w
}

/// The system voice: WAV bytes + word timings.
pub fn system_tts(text: &str, voice: &SysVoice) -> Result<(Vec<u8>, Vec<[f64; 3]>), String> {
    #[cfg(target_os = "windows")]
    { return win::speak(text, &voice.id); }
    #[cfg(target_os = "macos")]
    {
        let tmp = std::env::temp_dir().join(format!("tongval-say-{}.wav", std::process::id()));
        let name = voice.id.trim_start_matches("say:");
        let ok = std::process::Command::new("/usr/bin/say").args(["-v", name, "--file-format=WAVE", "--data-format=LEI16@22050", "-o"]).arg(&tmp).arg(text).status().map(|s| s.success()).unwrap_or(false);
        let d = std::fs::read(&tmp).map_err(|e| e.to_string()); let _ = std::fs::remove_file(&tmp);
        if !ok { return Err("say failed".into()); }
        return d.map(|d| (d, Vec::new()));
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        let _ = voice;
        let es = espeak().ok_or("no-espeak")?;
        let o = std::process::Command::new(es).args(["-v", "nl", "--stdout", text]).output().map_err(|e| e.to_string())?;
        if !o.status.success() || o.stdout.len() < 44 { return Err(String::from_utf8_lossy(&o.stderr).into_owned()); }
        let mut wav = o.stdout;
        fix_stream_wav(&mut wav);
        return Ok((wav, Vec::new()));
    }
}

/// espeak-ng --stdout writes 0xFFFFFFFF sizes (it doesn't know the length in advance): put the real ones in.
#[allow(dead_code)]
fn fix_stream_wav(w: &mut Vec<u8>) {
    if w.len() < 44 || &w[0..4] != b"RIFF" { return; }
    let total = (w.len() - 8) as u32;
    w[4..8].copy_from_slice(&total.to_le_bytes());
    let mut i = 12;
    while i + 8 <= w.len() {
        let id = &w[i..i + 4];
        if id == b"data" { let n = (w.len() - i - 8) as u32; w[i + 4..i + 8].copy_from_slice(&n.to_le_bytes()); break; }
        let n = u32::from_le_bytes([w[i + 4], w[i + 5], w[i + 6], w[i + 7]]) as usize;
        i += 8 + n + (n & 1);
    }
}

// ------------------------------------------------------------------ audio handed to the page: GET /__audio/<n>.wav

static AUDIO: OnceLock<Mutex<(u64, HashMap<u64, Vec<u8>>)>> = OnceLock::new();
fn audio() -> &'static Mutex<(u64, HashMap<u64, Vec<u8>>)> { AUDIO.get_or_init(|| Mutex::new((0, HashMap::new()))) }
pub fn put_audio(wav: Vec<u8>) -> u64 {
    let mut g = audio().lock().unwrap();
    g.0 += 1; let n = g.0;
    g.1.insert(n, wav);
    g.1.retain(|k, _| *k + 6 > n);   // the last few only
    n
}
pub fn get_audio(n: u64) -> Option<Vec<u8>> { audio().lock().unwrap().1.get(&n).cloned() }

// ------------------------------------------------------------------ Windows: Windows.Media.SpeechSynthesis

#[cfg(target_os = "windows")]
mod win {
    use super::SysVoice;
    use windows::core::{Interface, HSTRING};
    use windows::Media::Core::SpeechCue;
    use windows::Media::SpeechSynthesis::SpeechSynthesizer;
    use windows::Storage::Streams::DataReader;

    fn com() { unsafe { let _ = windows::Win32::System::Com::CoInitializeEx(None, windows::Win32::System::Com::COINIT_MULTITHREADED); } }

    pub fn voices() -> Vec<SysVoice> {
        com();
        let any = std::env::var_os("TONGVAL_TTS_ANY").is_some();   // CI: runners have no Dutch voice
        let mut v: Vec<SysVoice> = Vec::new();
        if let Ok(all) = SpeechSynthesizer::AllVoices() {
            for x in all {
                let (Ok(id), Ok(name), Ok(lang)) = (x.Id(), x.DisplayName(), x.Language()) else { continue };
                let lang = lang.to_string();
                if !any && !lang.to_lowercase().starts_with("nl") { continue; }
                let name = name.to_string().replace("Microsoft ", "");
                let q = if name.contains("Natural") || name.contains("Online") { 3 } else { 2 };
                v.push(SysVoice { id: format!("win:{}", id), name, lang, q });
            }
        }
        v.sort_by_key(|x| -(x.q * 10 + if x.lang == "nl-NL" { 5 } else { 0 }));
        v
    }

    pub fn speak(text: &str, id: &str) -> Result<(Vec<u8>, Vec<[f64; 3]>), String> {
        com();
        let e = |x: windows::core::Error| x.message().to_string();
        let synth = SpeechSynthesizer::new().map_err(e)?;
        let want = id.trim_start_matches("win:");
        if let Ok(all) = SpeechSynthesizer::AllVoices() {
            for x in all { if x.Id().map(|i| i.to_string() == want).unwrap_or(false) { synth.SetVoice(&x).map_err(e)?; break; } }
        }
        if let Ok(o) = synth.Options() { let _ = o.SetIncludeWordBoundaryMetadata(true); }
        let stream = synth.SynthesizeTextToStreamAsync(&HSTRING::from(text)).map_err(e)?.get().map_err(e)?;
        let size = stream.Size().map_err(e)? as u32;
        let reader = DataReader::CreateDataReader(&stream.GetInputStreamAt(0).map_err(e)?).map_err(e)?;
        reader.LoadAsync(size).map_err(e)?.get().map_err(e)?;
        let mut buf = vec![0u8; size as usize];
        reader.ReadBytes(&mut buf).map_err(e)?;
        let mut words = Vec::new();
        if let Ok(tracks) = stream.TimedMetadataTracks() {
            for tr in tracks {
                let id = tr.Id().map(|x| x.to_string()).unwrap_or_default();
                if !id.to_lowercase().contains("word") { continue; }
                let Ok(cues) = tr.Cues() else { continue };
                for c in cues {
                    let Ok(sc) = c.cast::<SpeechCue>() else { continue };
                    let st = sc.StartPositionInInput().ok().and_then(|r| r.Value().ok());
                    let en = sc.EndPositionInInput().ok().and_then(|r| r.Value().ok());
                    let t = sc.StartTime().map(|t| t.Duration as f64 / 1e7).unwrap_or(0.0);
                    if let (Some(st), Some(en)) = (st, en) { words.push([st as f64, (en - st + 1).max(0) as f64, t]); }
                }
            }
        }
        Ok((buf, words))
    }
}
