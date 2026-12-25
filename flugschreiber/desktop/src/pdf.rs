// The text of a PDF. With columns kept apart (for documents that are brought in): a form printed as "question | answer"
// comes out with the answer starting at the same column on every line, which is what lets the page tell the two apart.
use pdf_extract::{output_doc_page, Document, MediaBox, OutputDev, OutputError, Transform};
use std::panic::{catch_unwind, AssertUnwindSafe};
use std::time::{Duration, Instant};

const PAGES: u32 = 80;

struct Letter { x: f64, end: f64, y: f64, size: f64, text: String }
#[derive(Default)]
struct Page { letters: Vec<Letter> }

impl OutputDev for Page {
    fn begin_page(&mut self, _n: u32, _m: &MediaBox, _a: Option<(f64, f64, f64, f64)>) -> Result<(), OutputError> { Ok(()) }
    fn end_page(&mut self) -> Result<(), OutputError> { Ok(()) }
    fn output_character(&mut self, t: &Transform, width: f64, _s: f64, size: f64, text: &str) -> Result<(), OutputError> {
        let (sx, sy) = ((t.m11 * size).hypot(t.m12 * size), (t.m21 * size).hypot(t.m22 * size));
        if self.letters.len() < 400_000 && t.m31.is_finite() && t.m32.is_finite() {
            self.letters.push(Letter { x: t.m31, end: t.m31 + width * sx, y: t.m32, size: sy.max(1.0), text: text.replace(['\u{0}', '\r', '\n'], "") });
        }
        Ok(())
    }
    fn begin_word(&mut self) -> Result<(), OutputError> { Ok(()) }
    fn end_word(&mut self) -> Result<(), OutputError> { Ok(()) }
    fn end_line(&mut self) -> Result<(), OutputError> { Ok(()) }
}

fn page_text(p: &Page, columns: bool) -> String {
    // letters that stand at the same height are one line; the lines in the order they were first written
    let mut lines: Vec<(f64, f64, Vec<&Letter>)> = vec![];
    for l in &p.letters {
        let near = lines.iter().rposition(|(y, size, _)| (y - l.y).abs() < 0.35 * size.min(l.size)).filter(|i| columns || *i + 1 == lines.len());
        match near { Some(i) => lines[i].2.push(l), None => lines.push((l.y, l.size, vec![l])) }
    }
    if columns { lines.sort_by(|a, b| b.0.total_cmp(&a.0)); }
    let mut widths: Vec<f64> = p.letters.iter().filter(|l| !l.text.trim().is_empty() && l.end - l.x > 0.5).take(3000).map(|l| l.end - l.x).collect();
    widths.sort_by(f64::total_cmp);
    let cw = (widths.get(widths.len() / 2).copied().unwrap_or(6.0) * 0.82).max(2.5);
    let min = p.letters.iter().filter(|l| !l.text.trim().is_empty()).map(|l| l.x).fold(f64::MAX, f64::min);
    let mut out = String::new();
    let mut last: Option<(f64, f64)> = None;
    for (y, size, mut ls) in lines {
        ls.sort_by(|a, b| a.x.total_cmp(&b.x));
        let (mut line, mut end) = (String::new(), f64::MIN);
        for l in ls {
            if l.text.trim().is_empty() { if !line.is_empty() && !line.ends_with(' ') { line.push(' '); } continue; }
            if columns && (end == f64::MIN || l.x - end > cw * 2.6) {
                line.truncate(line.trim_end().len());
                let have = line.chars().count();
                let want = (((l.x - min) / cw).round().max(0.0) as usize).max(if have > 0 { have + 2 } else { 0 });
                line.extend(std::iter::repeat(' ').take(want - have));
            } else if end != f64::MIN && l.x - end > l.size * 0.14 && !line.ends_with(' ') { line.push(' '); }
            line.push_str(&l.text);
            end = l.end;
        }
        if line.trim().is_empty() { continue; }
        // an empty line on the page stays one
        if let Some((ly, ls)) = last { if (ly - y).abs() > 1.9 * size.max(ls) { out.push('\n'); } }
        last = Some((y, size));
        out.push_str(line.trim_end());
        out.push('\n');
    }
    out.trim_end().to_string()
}

// the pages, or why there are none; the reader is strict about broken files, so whatever it trips over is caught here
pub fn pages(bytes: &[u8], columns: bool) -> Result<Vec<String>, &'static str> {
    let bad = "the PDF cannot be read";
    let until = Instant::now() + Duration::from_secs(20);
    catch_unwind(AssertUnwindSafe(|| {
        let mut doc = Document::load_mem(bytes).map_err(|e| if format!("{e:?}").to_lowercase().contains("password") { "the PDF is locked with a password" } else { bad })?;
        if doc.is_encrypted() && doc.decrypt("").is_err() { return Err("the PDF is locked with a password"); }
        let mut out = vec![];
        for n in doc.get_pages().keys().copied().take(PAGES as usize) {
            if Instant::now() > until { break; }
            let mut p = Page::default();
            let _ = catch_unwind(AssertUnwindSafe(|| { let _ = output_doc_page(&doc, &mut p, n); }));
            out.push(page_text(&p, columns));
        }
        Ok(out)
    })).unwrap_or(Err(bad))
}

#[cfg(test)]
pub mod tests {
    use super::*;

    // a small PDF with one page and the given text operators
    pub fn sheet(ops: &str) -> Vec<u8> {
        let parts = [
            "<< /Type /Catalog /Pages 2 0 R >>".to_string(),
            "<< /Type /Pages /Kids [3 0 R] /Count 1 >>".into(),
            "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>".into(),
            format!("<< /Length {} >>\nstream\n{ops}\nendstream", ops.len()),
            "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>".into(),
        ];
        let mut out = String::from("%PDF-1.4\n");
        let mut at = vec![];
        for (i, p) in parts.iter().enumerate() { at.push(out.len()); out += &format!("{} 0 obj\n{p}\nendobj\n", i + 1); }
        let x = out.len();
        out += "xref\n0 6\n0000000000 65535 f \n";
        for a in at { out += &format!("{a:010} 00000 n \n"); }
        out += &format!("trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n{x}\n%%EOF\n");
        out.into_bytes()
    }

    #[test]
    fn columns_stay_apart() {
        let f = sheet("BT /F1 12 Tf 50 700 Td (Name) Tj 200 0 Td (Ada Example) Tj -200 -16 Td (Where) Tj 200 0 Td (A town by the sea) Tj ET");
        let p = pages(&f, true).unwrap();
        let l: Vec<&str> = p[0].lines().collect();
        assert_eq!(l.len(), 2, "{p:?}");
        assert!(l[0].starts_with("Name  ") && l[1].starts_with("Where  "));
        assert_eq!(l[0].find("Ada"), l[1].find("A town"));
        assert!(l[1].ends_with("A town by the sea"));
        assert_eq!(pages(&f, false).unwrap()[0].split_whitespace().collect::<Vec<_>>().join(" "), "Name Ada Example Where A town by the sea");
        assert_eq!(pages(b"%PDF-1.4 nothing", true), Err("the PDF cannot be read"));
    }
}
