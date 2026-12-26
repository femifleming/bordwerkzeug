// Bringing in a folder of documents (PDF, Word, RTF, text). This side only reads; what becomes which note or application
// is decided by the page (web/js/core/importer.js). Left out: the old .doc and .webarchive, which are only listed.
use crate::net::re;
use quick_xml::events::Event;
use serde_json::{json, Value};
use std::fs;
use std::io::{Cursor, Read};
use std::path::Path;

const PLAIN: [&str; 27] = ["txt", "text", "md", "markdown", "orca", "tt", "scd", "lua", "tal", "fs", "fth", "ps", "csv", "json", "yaml", "yml", "pd", "maxpat", "ck", "tidal", "js", "py", "c", "h", "cpp", "swift", "sh"];
const RICH: [&str; 6] = ["rtf", "rtfd", "docx", "odt", "html", "htm"];
const PACKAGES: [&str; 4] = ["pages", "rtfd", "key", "numbers"];
const BIG: u64 = 80_000_000;

fn ext_of(p: &Path) -> String { p.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default() }

fn text_of(p: &Path, ext: &str) -> Option<String> {
    if ext == "pdf" { return pdf(&fs::read(p).ok()?); }
    if PLAIN.contains(&ext) {
        let d = fs::read(p).ok().filter(|d| d.len() < 2_000_000)?;
        return Some(crate::net::decode(&d, None, false).replace("\r\n", "\n"));
    }
    match ext {
        "rtf" => Some(rtf(&fs::read(p).ok()?)),
        "rtfd" => Some(rtf(&fs::read(p.join("TXT.rtf")).ok()?)),
        "docx" => Some(xml(&inside(p, "word/document.xml")?)),
        "odt" => Some(xml(&inside(p, "content.xml")?)),
        "html" | "htm" => Some(html(&crate::net::decode(&fs::read(p).ok()?, None, true))),
        // these keep a preview of themselves inside; newer ones are a zip, older ones a folder
        "pages" | "key" | "numbers" => pdf(&if p.is_dir() { fs::read(p.join("QuickLook/Preview.pdf")).ok()? } else { inside(p, "QuickLook/Preview.pdf")? }),
        _ => None,
    }
}
fn pdf(d: &[u8]) -> Option<String> { crate::pdf::pages(d, true).ok().map(|p| p.join("\n\u{0C}\n")) }

// one file out of a zip, however large it claims to be
fn inside(p: &Path, name: &str) -> Option<Vec<u8>> {
    let mut z = zip::ZipArchive::new(fs::File::open(p).ok()?).ok()?;
    let mut out = vec![];
    z.by_name(name).ok()?.take(BIG).read_to_end(&mut out).ok()?;
    (out.len() > 100).then_some(out)
}

// Word and OpenDocument: paragraphs, tabs, breaks and the letters in between
fn xml(d: &[u8]) -> String {
    let mut r = quick_xml::Reader::from_reader(Cursor::new(d));
    let (mut out, mut buf, mut skip, mut words, mut para) = (String::new(), vec![], 0usize, 0usize, 0usize);
    let hidden = |n: &[u8]| matches!(n, b"mc:Fallback" | b"w:del" | b"w:moveFrom" | b"office:annotation" | b"text:tracked-changes" | b"text:note-citation" | b"office:styles" | b"office:automatic-styles");
    loop {
        buf.clear();
        let ev = match r.read_event_into(&mut buf) { Ok(Event::Eof) | Err(_) => break, Ok(e) => e };
        let mark = |e: &quick_xml::events::BytesStart, out: &mut String| match e.name().as_ref() {
            b"w:tab" | b"text:tab" if para > 0 => out.push('\t'),
            b"w:br" | b"w:cr" | b"text:line-break" => out.push('\n'),
            b"w:noBreakHyphen" => out.push('-'),
            b"w:numPr" => out.push_str("\t•\t"),
            b"text:s" => {
                let n = e.attributes().flatten().find(|a| a.key.as_ref() == b"text:c").and_then(|a| String::from_utf8_lossy(&a.value).parse::<usize>().ok()).unwrap_or(1);
                out.extend(std::iter::repeat(' ').take(n.min(200)));
            }
            _ => {}
        };
        match ev {
            Event::Start(e) => {
                if hidden(e.name().as_ref()) || skip > 0 { skip += 1; continue; }
                match e.name().as_ref() { b"w:t" => words += 1, b"text:p" | b"text:h" => { words += 1; para += 1 } b"w:r" => para += 1, _ => mark(&e, &mut out) }
            }
            Event::Empty(e) if skip == 0 => { if matches!(e.name().as_ref(), b"w:p" | b"text:p") { out.push('\n') } else { mark(&e, &mut out) } }
            Event::End(e) => {
                if skip > 0 { skip -= 1; continue; }
                match e.name().as_ref() {
                    b"w:t" => words = words.saturating_sub(1),
                    b"w:r" => para = para.saturating_sub(1),
                    b"text:p" | b"text:h" => { words = words.saturating_sub(1); para = para.saturating_sub(1); out.push('\n') }
                    b"w:p" => out.push('\n'),
                    _ => {}
                }
            }
            Event::Text(t) if skip == 0 && words > 0 => { let s = String::from_utf8_lossy(&t); out.push_str(&html_escape::decode_html_entities(&s)); }
            _ => {}
        }
    }
    out
}

pub fn html(s: &str) -> String {
    let mut t = re!(r"(?s)<!--.*?-->").replace_all(s, "").into_owned();
    for r in [re!(r"(?is)<script\b.*?</script\s*>"), re!(r"(?is)<style\b.*?</style\s*>"), re!(r"(?is)<head\b.*?</head\s*>"), re!(r"(?is)<template\b.*?</template\s*>")] { t = r.replace_all(&t, " ").into_owned(); }
    let t = re!(r"\s+").replace_all(&t, " ");
    let t = re!(r"(?i)<br\b[^>]*>").replace_all(&t, "\n");
    let t = re!(r"(?i)<li\b[^>]*>").replace_all(&t, "\n\t•\t");
    let t = re!(r"(?i)<(td|th)\b[^>]*>").replace_all(&t, "\t");
    let t = re!(r"(?i)</?(p|div|h[1-6]|ul|ol|table|tr|section|article|header|footer|blockquote|pre|dl|dt|dd|hr|figure|address)\b[^>]*>").replace_all(&t, "\n");
    let t = re!(r"<[^>]*>").replace_all(&t, "");
    let t = html_escape::decode_html_entities(&t).replace('\u{A0}', " ");
    let t = re!(r" *\n *").replace_all(&t, "\n");
    re!(r"\n{3,}").replace_all(&t, "\n\n").trim().to_string()
}

// RTF: groups in braces, words that begin with a backslash, everything else is text
fn rtf(d: &[u8]) -> String {
    #[derive(Clone)]
    struct Group { skip: bool, uc: usize }
    let mut enc = encoding_rs::WINDOWS_1252;
    let (mut out, mut stack, mut g) = (String::new(), vec![], Group { skip: false, uc: 1 });
    let (mut i, mut eat, mut bytes, mut half) = (0usize, 0usize, Vec::<u8>::new(), None::<u16>);
    let hex = |i: usize| d.get(i..i + 2).and_then(|h| std::str::from_utf8(h).ok()).and_then(|h| u8::from_str_radix(h, 16).ok());
    while i < d.len() {
        let c = d[i];
        // letters written as bytes are gathered first: in some code pages two of them make one
        let byte = c == b'\\' && d.get(i + 1) == Some(&b'\'');
        if !byte && !bytes.is_empty() { out.push_str(&enc.decode_without_bom_handling(&bytes).0); bytes.clear(); }
        i += 1;
        match c {
            b'{' => { eat = 0; if stack.len() < 10_000 { stack.push(g.clone()) } }
            b'}' => { eat = 0; if let Some(o) = stack.pop() { g = o } }
            b'\r' | b'\n' => {}
            b'\\' if byte => {
                let v = hex(i + 1);
                i = (i + 3).min(d.len());
                if eat > 0 { eat -= 1 } else if let (false, Some(b)) = (g.skip, v) { bytes.push(b) }
            }
            b'\\' => {
                let from = i;
                while i < d.len() && d[i].is_ascii_alphabetic() { i += 1 }
                if i == from {
                    let s = d.get(i).copied().unwrap_or(b' ');
                    i += 1;
                    if s == b'*' { g.skip = true } else if g.skip { } else if eat > 0 { eat -= 1 }
                    else { match s { b'~' => out.push(' '), b'_' => out.push('-'), b'\n' | b'\r' => out.push('\n'), b'\\' | b'{' | b'}' => out.push(s as char), _ => {} } }
                    continue;
                }
                let word = std::str::from_utf8(&d[from..i]).unwrap_or("");
                let n0 = i;
                if d.get(i) == Some(&b'-') { i += 1 }
                while i < d.len() && d[i].is_ascii_digit() { i += 1 }
                let n: Option<i64> = std::str::from_utf8(&d[n0..i]).ok().and_then(|s| s.parse().ok());
                if d.get(i) == Some(&b' ') { i += 1 }
                match word {
                    "bin" => i = (i + n.unwrap_or(0).max(0) as usize).min(d.len()),
                    "uc" => g.uc = n.unwrap_or(1).clamp(0, 32) as usize,
                    "ansicpg" => if let Some(e) = n.and_then(|n| encoding_rs::Encoding::for_label(format!("windows-{n}").as_bytes())) { enc = e },
                    "fonttbl" | "colortbl" | "stylesheet" | "info" | "pict" | "object" | "header" | "headerl" | "headerr" | "headerf" | "footer" | "footerl" | "footerr" | "footerf" | "listtable" | "listoverridetable" | "revtbl" | "rsidtbl" | "generator" | "fldinst" | "themedata" | "datastore" | "xmlnstbl" | "expandedcolortbl" => g.skip = true,
                    "u" if !g.skip => {
                        let v = n.unwrap_or(0) as i32 as u16;
                        eat = g.uc;
                        match (half.take(), v) {
                            (_, 0xD800..=0xDBFF) => half = Some(v),
                            (Some(h), 0xDC00..=0xDFFF) => out.extend(char::decode_utf16([h, v]).flatten()),
                            _ => out.extend(char::from_u32(v as u32)),
                        }
                    }
                    _ if g.skip => {}
                    "par" | "line" | "row" | "sect" | "page" => out.push('\n'),
                    "tab" | "cell" => out.push('\t'),
                    "emdash" => out.push('—'), "endash" => out.push('–'), "bullet" => out.push('•'),
                    "lquote" => out.push('‘'), "rquote" => out.push('’'), "ldblquote" => out.push('“'), "rdblquote" => out.push('”'),
                    _ => {}
                }
            }
            _ if g.skip => {}
            _ if eat > 0 => eat -= 1,
            _ => if c < 0x80 { out.push(c as char) } else { out.push_str(&enc.decode_without_bom_handling(&[c]).0) },
        }
    }
    if !bytes.is_empty() { out.push_str(&enc.decode_without_bom_handling(&bytes).0) }
    out
}

fn hidden(p: &Path) -> bool {
    #[cfg(windows)]
    { use std::os::windows::fs::MetadataExt; if p.metadata().is_ok_and(|m| m.file_attributes() & 2 != 0) { return true; } }
    crate::store::name_of(p).starts_with('.')
}

// every document under a folder, with its text; everything else is only listed
pub fn scan(root: &Path) -> Value {
    if fs::read_dir(root).is_err() { return json!({ "error": "cannot read the folder" }); }
    let (mut docs, mut files) = (vec![], vec![]);
    let mut todo = vec![root.to_path_buf()];
    while let Some(folder) = todo.pop() {
        let mut inside = crate::store::list(&folder);
        inside.sort();
        for p in inside {
            if hidden(&p) { continue; }
            // links are not followed: they may lead round in circles
            let Ok(m) = p.symlink_metadata() else { continue };
            let ext = ext_of(&p);
            if m.is_dir() && !PACKAGES.contains(&ext.as_str()) { todo.push(p); continue; }
            let rel: Vec<String> = p.strip_prefix(root).unwrap_or(&p).components().map(|c| c.as_os_str().to_string_lossy().into_owned()).collect();
            let modified = m.modified().ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map(|d| d.as_millis() as i64).unwrap_or(0);
            let mut one = json!({ "rel": rel.join("/"), "ext": ext, "modified": modified, "size": m.len() });
            let known = ext == "pdf" || ext == "pages" || PLAIN.contains(&ext.as_str()) || RICH.contains(&ext.as_str());
            if known && !m.is_symlink() && docs.len() < 600 && m.len() < BIG {
                if let Some(t) = text_of(&p, &ext).filter(|t| !t.trim().is_empty()) {
                    one["text"] = json!(t.chars().take(400_000).collect::<String>());
                    docs.push(one);
                    continue;
                }
            }
            if files.len() < 5000 { files.push(one); }
        }
    }
    json!({ "root": crate::store::name_of(root), "path": crate::store::shown(root), "docs": docs, "files": files })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    #[test]
    fn rich_text() {
        let t = rtf(b"{\\rtf1\\ansi\\ansicpg1252{\\fonttbl{\\f0 Helvetica;}}{\\*\\generator x;}\\f0 caf\\'e9 \\u8220?quoted\\u8221? \\u-10179?\\u-8704?\\par two\\tab {\\b bold} \\{x\\}\\\nend}");
        assert_eq!(t, "café “quoted” 😀\ntwo\tbold {x}\nend");
        assert_eq!(html("<html><head><title>no</title></head><body><h1>Title</h1><p>one &amp; two<br>three</p><ul><li>a</li><li>b</li></ul><script>x()</script></body></html>"), "Title\n\none & two\nthree\n\n\t•\ta\n\t•\tb");
    }

    #[test]
    fn a_folder() {
        let t = crate::store::tests::Folder::new();
        let r = t.0.join("in");
        fs::create_dir_all(r.join("a/deep")).unwrap();
        fs::write(r.join("a/deep/one.txt"), "Ada Example\r\ntwo").unwrap();
        fs::write(r.join("sound.wav"), "").unwrap();
        fs::write(r.join(".hidden.txt"), "no").unwrap();
        fs::write(r.join("form.pdf"), crate::pdf::tests::sheet("BT /F1 12 Tf 50 700 Td (Hello page) Tj ET")).unwrap();
        fs::write(r.join("broken.docx"), "not a zip").unwrap();
        let mut z = zip::ZipWriter::new(fs::File::create(r.join("letter.docx")).unwrap());
        z.start_file("word/document.xml", zip::write::SimpleFileOptions::default()).unwrap();
        z.write_all("<?xml version=\"1.0\"?><w:document><w:body><w:p><w:pPr><w:tabs><w:tab w:val=\"left\"/></w:tabs></w:pPr><w:r><w:t>Dear &amp; Ada</w:t></w:r><w:r><w:tab/><w:t xml:space=\"preserve\"> hi</w:t></w:r><w:del><w:r><w:delText>gone</w:delText></w:r></w:del></w:p><w:p><w:r><w:t>second</w:t><w:br/><w:t>line</w:t></w:r></w:p></w:body></w:document>".as_bytes()).unwrap();
        z.finish().unwrap();
        let s = scan(&r);
        let doc = |rel: &str| s["docs"].as_array().unwrap().iter().find(|d| d["rel"] == rel).map(|d| d["text"].as_str().unwrap().to_string());
        assert_eq!(doc("a/deep/one.txt").unwrap(), "Ada Example\ntwo");
        assert_eq!(doc("form.pdf").unwrap(), "Hello page");
        assert_eq!(doc("letter.docx").unwrap(), "Dear & Ada\t hi\nsecond\nline\n");
        let mut f: Vec<_> = s["files"].as_array().unwrap().iter().map(|f| f["rel"].as_str().unwrap()).collect();
        f.sort();
        assert_eq!(f, ["broken.docx", "sound.wav"]);
        assert_eq!(scan(&r.join("nowhere"))["error"], "cannot read the folder");
    }
}
