// Spelling with the bundled dictionaries, and for English a word list with kinds of words and near words. The Mac's own
// tools do more: here there is no grammar and no finding of names, and only English has kinds and near words.
// Positions go to the page as UTF-16 offsets, which is what a JavaScript string index is.
use crate::net::re;
use flate2::read::GzDecoder;
use serde_json::{json, Value};
use spellbook::Dictionary;
use std::collections::HashMap;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};
use whatlang::Lang;

const BUNDLED: [&str; 8] = ["en", "en_GB", "nl", "fr", "es", "pt_BR", "sv", "da"];
// their dictionaries may not be bundled; a Linux computer often has them
const KNOWN: [&str; 4] = ["ctrl", "cmd", "alt", "esc"]; // the names of keys
const SYSTEM: [(&str, &str); 2] = [("de", "de_DE"), ("it", "it_IT")];

struct Word { word: &'static str, kinds: &'static str, senses: u32, near: &'static str }

pub struct Linguist {
    dir: PathBuf,
    open: Mutex<HashMap<String, Option<Arc<Dictionary>>>>,
    fixes: Mutex<HashMap<(String, String), Vec<String>>>,
    words: OnceLock<Vec<Word>>,
}

fn gz(p: &Path) -> Option<Vec<u8>> { let mut v = vec![]; GzDecoder::new(std::fs::File::open(p).ok()?).read_to_end(&mut v).ok()?; Some(v) }
fn system(tag: &str) -> Option<PathBuf> {
    let name = SYSTEM.iter().find(|s| s.0 == tag)?.1;
    if !cfg!(target_os = "linux") { return None; }
    ["/usr/share/hunspell", "/usr/share/myspell", "/usr/share/myspell/dicts"].iter().map(|d| Path::new(d).join(format!("{name}.aff"))).find(|p| p.is_file() && p.with_extension("dic").is_file())
}
// these files say themselves in which letters they are written
fn lettered(d: Vec<u8>, enc: &'static encoding_rs::Encoding) -> String { enc.decode(&d).0.into_owned() }

// the word a form belongs to, as far as English endings show it
fn stems(w: &str) -> Vec<(String, char)> {
    let mut out = vec![];
    let mut cut = |end: &str, adds: &[&str], what: char| if let Some(s) = w.strip_suffix(end).filter(|s| s.len() > 1) {
        for a in adds { out.push((format!("{s}{a}"), what)); }
        let b = s.as_bytes();
        if (what == 'd' || what == 'g') && b.len() > 2 && b[b.len() - 1] == b[b.len() - 2] { if let Some(t) = s.get(..s.len() - 1) { out.push((t.into(), what)); } }
    };
    cut("ies", &["y"], 's'); cut("es", &["", "e"], 's'); cut("s", &[""], 's');
    cut("ied", &["y"], 'd'); cut("ed", &["", "e"], 'd'); cut("ing", &["", "e"], 'g');
    out
}

// byte positions turned into UTF-16 positions, asked for from left to right
struct Units<'a> { text: &'a str, at: usize, n: usize }
impl Units<'_> {
    fn to(&mut self, byte: usize) -> usize { self.n += self.text[self.at..byte].encode_utf16().count(); self.at = byte; self.n }
}

fn code(l: Lang) -> Option<&'static str> {
    Some(match l { Lang::Eng => "en", Lang::Nld => "nl", Lang::Deu => "de", Lang::Fra => "fr", Lang::Spa => "es", Lang::Ita => "it", Lang::Por => "pt_BR", Lang::Swe => "sv", Lang::Dan => "da", _ => return None })
}
// None = too little to tell; Some("") = sure, but no language there is a dictionary for
fn tongue(text: &str) -> Option<&'static str> {
    if text.chars().filter(|c| c.is_alphabetic()).count() < 40 { return None; }
    whatlang::detect(text).filter(|i| i.is_reliable()).map(|i| code(i.lang()).unwrap_or(""))
}

impl Linguist {
    pub fn new(dir: &Path) -> Linguist { Linguist { dir: dir.into(), open: Mutex::default(), fixes: Mutex::default(), words: OnceLock::new() } }

    pub fn languages(&self) -> Vec<String> {
        BUNDLED.iter().filter(|t| self.dir.join(t).join(format!("{t}.dic.gz")).is_file()).chain(SYSTEM.iter().map(|s| &s.0).filter(|t| system(t).is_some())).map(|t| t.to_string()).collect()
    }

    fn dictionary(&self, tag: &str) -> Option<Arc<Dictionary>> {
        let mut open = self.open.lock().unwrap();
        if let Some(d) = open.get(tag) { return d.clone(); }
        let files = if BUNDLED.contains(&tag) { let f = |e: &str| gz(&self.dir.join(tag).join(format!("{tag}.{e}.gz"))); f("aff").zip(f("dic")) }
            else { system(tag).and_then(|p| Some((std::fs::read(&p).ok()?, std::fs::read(p.with_extension("dic")).ok()?))) };
        let d = files.and_then(|(a, d)| {
            let head: String = a.iter().take(20_000).map(|b| *b as char).collect();
            let enc = re!(r"(?m)^SET\s+(\S+)").captures(&head).and_then(|c| encoding_rs::Encoding::for_label(c[1].to_lowercase().replace("iso8859", "iso-8859").as_bytes())).unwrap_or(encoding_rs::UTF_8);
            // spellbook takes UTF-8 only, so the line that names other letters goes
            let aff = re!(r"(?m)^SET\s+\S+").replace(&lettered(a, enc), "SET UTF-8").into_owned();
            let mut dic = lettered(d, enc);
            // where flags are numbers, a slash before anything else belongs to the word (A/S)
            if re!(r"(?m)^FLAG\s+num").is_match(&aff) { dic = re!(r"(?m)^([^/\n]*)/([^0-9\n])").replace_all(&dic, r"$1\/$2").into_owned(); }
            Dictionary::new(&aff, &dic).map_err(|e| eprintln!("dictionary {tag}: {e:?}")).ok()
        }).map(Arc::new);
        open.insert(tag.into(), d.clone());
        d
    }

    fn words(&self) -> &[Word] {
        self.words.get_or_init(|| {
            let t = gz(&self.dir.join("words/en.tsv.gz")).and_then(|b| String::from_utf8(b).ok()).unwrap_or_default();
            let mut v: Vec<Word> = String::leak(t).lines().filter_map(|l| {
                let mut f = l.split('\t');
                let (word, k, near) = (f.next()?, f.next()?, f.next().unwrap_or(""));
                let n = k.find(|c: char| c.is_ascii_digit()).unwrap_or(k.len());
                Some(Word { word, kinds: &k[..n], senses: k[n..].parse().unwrap_or(0), near })
            }).collect();
            v.sort_by(|a, b| a.word.cmp(b.word));
            v
        })
    }
    fn word(&self, w: &str) -> Option<&Word> { let l = self.words(); l.binary_search_by(|x| x.word.cmp(w)).ok().map(|i| &l[i]) }

    // ---- spelling ----
    pub fn check(&self, text: &str, language: &str) -> Value {
        if text.is_empty() { return json!({ "issues": [], "language": "" }); }
        let auto = language.is_empty() || language == "auto";
        let whole = if auto { tongue(text).unwrap_or("en") } else { language };
        let skip: Vec<(usize, usize)> = re!(r"(?i)(?:https?://|www\.)\S+|\S+@\S+|(?:~|\.{0,2})/[\w./~-]+|\b[\w-]+(?:\.[\w-]+)+\b|[#\\@]\w+").find_iter(text).map(|m| (m.start(), m.end())).collect();
        let mut hop = skip.iter().peekable();
        let until = Instant::now() + Duration::from_secs(5);
        let (mut issues, mut u, mut guessed, mut from) = (vec![], Units { text, at: 0, n: 0 }, 0, 0);
        // paragraph by paragraph: a note may hold more than one language
        for part in text.split_inclusive('\n') {
            // the welcome note has the name of the app as its first section; the Mac takes that line for German
            if part.trim() == "# Flugschreiber" { from += part.len(); continue; }
            let tag = if auto { tongue(part).unwrap_or(whole) } else { whole };
            let dicts: Vec<Arc<Dictionary>> = if auto && tag == "en" { vec!["en", "en_GB"] } else { vec![tag] }.into_iter().filter_map(|t| self.dictionary(t)).collect();
            for m in re!(r"[\p{L}\p{M}\p{N}_]+(?:['’][\p{L}\p{M}]+)*").find_iter(part) {
                let (a, b, w) = (from + m.start(), from + m.end(), m.as_str());
                while hop.next_if(|s| s.1 <= a).is_some() {}
                if KNOWN.contains(&w) || dicts.is_empty() || hop.peek().is_some_and(|s| s.0 < b) || w.chars().any(|c| c.is_numeric() || c == '_') || w.chars().count() < 2 { continue; }
                // names in capitals and words like oscSend are left alone
                if w.chars().skip(1).any(char::is_uppercase) { continue; }
                let plain = w.replace('’', "'");
                let bare = plain.strip_suffix("'s").unwrap_or(&plain);
                if dicts.iter().any(|d| d.check(&plain) || (bare.len() < plain.len() && d.check(bare))) { continue; }
                guessed += 1;
                let mut fixes = vec![];
                if guessed <= 300 && Instant::now() < until {
                    let key = (tag.to_string(), plain.clone());
                    let known = self.fixes.lock().unwrap().get(&key).cloned();
                    fixes = known.unwrap_or_else(|| {
                        let mut f = vec![];
                        dicts[0].suggest(&plain, &mut f);
                        f.truncate(6);
                        let mut all = self.fixes.lock().unwrap();
                        if all.len() > 5000 { all.clear(); }
                        all.insert(key, f.clone());
                        f
                    });
                }
                let start = u.to(a);
                issues.push(json!({ "start": start, "len": w.encode_utf16().count(), "kind": "spelling", "rule": "spelling", "message": "not in the dictionary", "fixes": fixes }));
            }
            from += part.len();
        }
        json!({ "issues": issues, "language": whole })
    }

    // ---- kinds of words, English only ----
    pub fn kinds(&self, text: &str) -> Value {
        if self.words().is_empty() || tongue(text).is_some_and(|t| t != "en") { return json!([]); }
        struct Tok<'a> { a: usize, b: usize, low: String, raw: &'a str, stop: bool, may: String, tag: &'static str }
        let mut toks: Vec<Tok> = vec![];
        let mut end = 0;
        for m in re!(r"[\p{L}\p{M}]+(?:['’][\p{L}\p{M}]+)*|\d+(?:[.,:]\d+)*").find_iter(text) {
            let low = m.as_str().to_lowercase().replace('’', "'");
            // a new sentence or clause begins
            let stop = toks.is_empty() || text[end..m.start()].contains(['.', '!', '?', ';', ':', '\n', ',', '(', ')']);
            end = m.end();
            let mut may = self.word(&low).map(|w| w.kinds.to_string()).unwrap_or_default();
            for (s, how) in stems(&low) {
                let Some(k) = self.word(&s).map(|w| w.kinds) else { continue };
                let form = match how { 's' => ['n', 'v'].iter().filter(|c| k.contains(**c)).collect(), 'd' if k.contains('v') => "va".to_string(), 'g' if k.contains('v') => "vna".to_string(), _ => String::new() };
                for c in form.chars() { if !may.contains(c) { may.push(c); } }
                if !form.is_empty() { break; }
            }
            toks.push(Tok { a: m.start(), b: m.end(), tag: closed(&low), low, raw: m.as_str(), stop, may });
        }
        for i in 0..toks.len() {
            let before = if toks[i].stop || i == 0 { "" } else { toks[i - 1].tag };
            let next = toks.get(i + 1).filter(|t| !t.stop);
            let next_noun = next.is_some_and(|n| n.tag.is_empty() && (n.may.is_empty() || n.may.contains('n') || n.may.contains('a')));
            let t = &toks[i];
            let tag = match t.low.as_str() {
                "her" if !next_noun => "Pronoun",
                "that" if next.is_some_and(|n| ["Verb", "Pronoun", "Determiner"].contains(&n.tag)) => "Pronoun",
                "to" if next.is_some_and(|n| n.tag == "Verb" || (n.tag.is_empty() && n.may.contains('v') && stems(&n.low).iter().all(|s| self.word(&s.0).is_none()))) => "Particle",
                _ if !t.tag.is_empty() => t.tag,
                _ => {
                    let has = |c: char| t.may.contains(c);
                    let form = t.low.ends_with("ed") || t.low.ends_with("ing");
                    if t.may.is_empty() { if t.low.ends_with("ly") && t.low.len() > 4 && !t.raw.starts_with(char::is_uppercase) { "Adverb" } else { "Noun" } }
                    else if t.low.ends_with("ly") && has('r') { "Adverb" }
                    else if matches!(before, "Determiner" | "Number" | "Adjective") {
                        if has('a') && next_noun { "Adjective" } else if has('n') || form { "Noun" } else if has('a') { "Adjective" } else { first(&t.may) }
                    }
                    else if has('v') && (matches!(before, "Pronoun" | "Particle") || (before == "Verb" && form) || (matches!(before, "Noun" | "Adverb") && (t.low.ends_with('s') || t.low.ends_with("ed")))) { "Verb" }
                    else if before == "Verb" && has('a') { "Adjective" }
                    else if matches!(before, "Preposition" | "Noun") && has('n') && !(has('a') && next_noun) { "Noun" }
                    else if has('a') && next_noun && !has('v') { "Adjective" }
                    else { first(&t.may) }
                }
            };
            toks[i].tag = tag;
        }
        let mut u = Units { text, at: 0, n: 0 };
        toks.iter().map(|t| { let a = u.to(t.a); json!([a, u.to(t.b) - a, t.tag]) }).collect()
    }

    // ---- near words and endings ----
    pub fn neighbors(&self, word: &str, language: &str) -> Vec<String> {
        if !(language.is_empty() || language == "auto" || language.starts_with("en")) { return vec![]; }
        let w = word.trim().to_lowercase();
        if w.is_empty() { return vec![]; }
        let e = self.word(&w).filter(|x| !x.near.is_empty()).or_else(|| stems(&w).into_iter().find_map(|(s, _)| self.word(&s).filter(|x| !x.near.is_empty())));
        // its own inflections are not alternatives
        e.map(|e| e.near.split(',').filter(|n| !n.is_empty() && !n.starts_with(w.as_str()) && !w.starts_with(n)).take(14).map(String::from).collect()).unwrap_or_default()
    }
    pub fn complete(&self, prefix: &str) -> Vec<String> {
        let p = prefix.to_lowercase();
        if p.chars().count() < 2 { return vec![]; }
        let l = self.words();
        let from = l.partition_point(|x| x.word < p.as_str());
        let mut hit: Vec<&Word> = l[from..].iter().take_while(|x| x.word.starts_with(&p)).filter(|x| x.word.len() > p.len() && !x.word.contains(' ')).collect();
        hit.sort_by_key(|x| (std::cmp::Reverse(x.senses), x.word.len()));
        hit.iter().take(8).map(|x| format!("{prefix}{}", &x.word[p.len()..])).collect()
    }
}

fn first(may: &str) -> &'static str { match may.chars().next() { Some('v') => "Verb", Some('a') => "Adjective", Some('r') => "Adverb", _ => "Noun" } }

fn closed(w: &str) -> &'static str {
    if w.starts_with(|c: char| c.is_ascii_digit()) { return "Number"; }
    let in_ = |l: &str| l.split(' ').any(|x| x == w);
    if in_("i you he she it we they me him us them mine yours hers ours theirs myself yourself himself herself itself ourselves yourselves themselves who whom what someone somebody something anyone anybody anything everyone everybody everything nobody nothing none i'm you're he's she's it's we're they're i've you've we've they've i'd you'd he'd she'd we'd they'd i'll you'll he'll she'll we'll they'll") { "Pronoun" }
    else if in_("the a an this that these those my your his her its our their whose which each every some any no all both few many much several another either neither") { "Determiner" }
    else if in_("one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty thirty forty fifty sixty seventy eighty ninety hundred thousand million billion") { "Number" }
    else if in_("of in on at by with from to into onto over under above below between among through during before after against about around across along behind beside beyond near off out up down without within toward towards until since for upon inside outside per via despite as like than") { "Preposition" }
    else if in_("and or but nor so yet because although though while whereas if unless whether when where") { "Conjunction" }
    else if in_("is are was were be been being am has have had do does did will would can could shall should may might must isn't aren't wasn't weren't don't doesn't didn't won't wouldn't can't couldn't shouldn't haven't hasn't hadn't cannot") { "Verb" }
    else if in_("not very too also never always often here there now then still just again already only even quite rather almost perhaps maybe soon once twice ever how why") { "Adverb" }
    else if in_("oh ah hello hey yes please thanks") { "Interjection" }
    else { "" }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn l() -> Linguist { Linguist::new(&Path::new(env!("CARGO_MANIFEST_DIR")).join("dict")) }
    fn bad(l: &Linguist, t: &str, lang: &str) -> Vec<(String, String)> {
        let u: Vec<u16> = t.encode_utf16().collect();
        l.check(t, lang)["issues"].as_array().unwrap().iter().map(|i| { let (s, n) = (i["start"].as_u64().unwrap() as usize, i["len"].as_u64().unwrap() as usize); (String::from_utf16(&u[s..s + n]).unwrap(), i["fixes"][0].as_str().unwrap_or("").to_string()) }).collect()
    }

    #[test]
    fn spelling() {
        let l = l();
        assert_eq!(l.languages()[..8], BUNDLED.map(String::from));
        for t in BUNDLED { assert!(l.dictionary(t).is_some(), "{t}"); }
        assert_eq!(bad(&l, "😀 We recieve it. It’s definately Ada's harbor colour, see https://exmple.org/abcd, tset@exmple.org and HTML oscSend x9y.", "auto"), [("recieve".into(), "receive".into()), ("definately".into(), "definitely".into())]);
        assert_eq!(bad(&l, "colour", "en").len(), 1);
        assert_eq!(bad(&l, "color", "en_GB").len(), 1);
        assert_eq!(bad(&l, "De regen klinkt vandaag zachter dan gisteren op het dak van het oude huiz.", "auto").iter().map(|x| x.0.as_str()).collect::<Vec<_>>(), ["huiz"]);
        assert_eq!(bad(&l, "La lluvia suena hoy mas suave que ayer sobre el techo de la casa viejja.", "es").iter().map(|x| x.0.as_str()).collect::<Vec<_>>(), ["viejja"]);
        assert_eq!(l.check("", "auto"), json!({ "issues": [], "language": "" }));
    }

    #[test]
    fn kinds_and_near() {
        let l = l();
        let t = "The quiet harbor slowly disappears before every winter storm.\nShe records it with two small microphones.";
        let k = l.kinds(t);
        let of = |w: &str| { let at = t.find(w).unwrap(); k.as_array().unwrap().iter().find(|x| x[0] == at && x[1] == w.len()).unwrap()[2].as_str().unwrap().to_string() };
        for (w, tag) in [("quiet", "Adjective"), ("harbor", "Noun"), ("slowly", "Adverb"), ("disappears", "Verb"), ("before", "Preposition"), ("every", "Determiner"), ("winter", "Noun"), ("storm", "Noun"), ("She", "Pronoun"), ("records", "Verb"), ("with", "Preposition"), ("two", "Number"), ("small", "Adjective"), ("microphones", "Noun")] { assert_eq!(of(w), tag, "{w}"); }
        assert!(l.neighbors("quiet", "en").len() >= 5 && l.neighbors("Light", "auto").len() > 2 && l.neighbors("regen", "nl").is_empty());
        assert!(l.complete("appli").iter().any(|w| w == "application"), "{:?}", l.complete("appli"));
        assert!(l.complete("a").is_empty());
    }
}
