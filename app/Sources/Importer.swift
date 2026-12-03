// Bringing in what already exists: a folder of documents (PDF, Word, RTF, text) and the notes of the Notes app.
// This side only reads; what becomes which note or application is decided by the page (web/js/core/importer.js).
import Cocoa
import PDFKit

final class Importer {
    static let richTypes: Set<String> = ["rtf", "rtfd", "doc", "docx", "odt", "html", "htm", "webarchive"]
    static let plainTypes: Set<String> = ["txt", "text", "md", "markdown", "orca", "tt", "scd", "lua", "tal", "fs", "fth", "ps", "csv", "json", "yaml", "yml", "pd", "maxpat", "ck", "tidal", "js", "py", "c", "h", "cpp", "swift", "sh"]

    // The text of a PDF page with its columns kept apart: a form printed as "question | answer" comes out with the
    // answer starting at the same column on every line, which is what lets the page tell the two apart.
    static func layout(_ page: PDFPage) -> String {
        guard let s = page.string, !s.isEmpty else { return "" }
        let ns = s as NSString
        // PDFKit counts characters for characterBounds(at:) without the line breaks it puts into page.string
        var widths: [CGFloat] = []
        var minX = CGFloat.greatestFiniteMagnitude
        var i = 0, nl = 0
        while i < ns.length {
            let c = ns.character(at: i)
            if c == 10 || c == 13 { nl += 1 }
            else if c != 32 && c != 9 {
                let b = page.characterBounds(at: i - nl)
                if b.width > 0.5 { if widths.count < 3000 { widths.append(b.width) }; if b.minX < minX { minX = b.minX } }
            }
            i += 1
        }
        if widths.isEmpty { return s }
        widths.sort()
        let cw = max(2.5, widths[widths.count / 2] * 0.82)
        var out = ""
        var line = ""
        var prevMax: CGFloat = -1
        i = 0; nl = 0
        while i < ns.length {
            let c = ns.character(at: i)
            if c == 10 || c == 13 {
                nl += 1
                out += line.replacingOccurrences(of: "\\s+$", with: "", options: .regularExpression) + "\n"; line = ""; prevMax = -1
            } else if c == 32 || c == 9 {
                line.append(" ")
            } else {
                let b = page.characterBounds(at: i - nl)
                if b.width > 0.5 {
                    let col = Int(((b.minX - minX) / cw).rounded())
                    if prevMax < 0 || b.minX - prevMax > cw * 2.6 {
                        let stripped = line.replacingOccurrences(of: "\\s+$", with: "", options: .regularExpression)
                        line = stripped
                        let want = max(col, stripped.isEmpty ? 0 : stripped.count + 2)
                        if want > line.count { line += String(repeating: " ", count: want - line.count) }
                    }
                    prevMax = b.maxX
                }
                line += ns.substring(with: NSRange(location: i, length: 1))
            }
            i += 1
        }
        out += line
        return out
    }

    static func pdfText(_ doc: PDFDocument) -> String {
        var parts: [String] = []
        for p in 0..<min(doc.pageCount, 80) { if let page = doc.page(at: p) { parts.append(layout(page)) } }
        return parts.joined(separator: "\n\u{0C}\n")
    }

    static func text(of url: URL) -> String? {
        let ext = url.pathExtension.lowercased()
        if ext == "pdf" { return PDFDocument(url: url).map(pdfText) }
        if plainTypes.contains(ext) {
            guard let d = try? Data(contentsOf: url), d.count < 2_000_000 else { return nil }
            return String(data: d, encoding: .utf8) ?? String(data: d, encoding: .isoLatin1)
        }
        if richTypes.contains(ext) {
            return (try? NSAttributedString(url: url, options: [:], documentAttributes: nil))?.string
        }
        if ext == "pages" || ext == "key" || ext == "numbers" {
            // these keep a preview of themselves inside; newer ones are a zip, older ones a folder
            var isDir: ObjCBool = false
            FileManager.default.fileExists(atPath: url.path, isDirectory: &isDir)
            if isDir.boolValue { return PDFDocument(url: url.appendingPathComponent("QuickLook/Preview.pdf")).map(pdfText) }
            let p = Process(); p.executableURL = URL(fileURLWithPath: "/usr/bin/unzip"); p.arguments = ["-p", url.path, "QuickLook/Preview.pdf"]
            let pipe = Pipe(); p.standardOutput = pipe; p.standardError = Pipe()
            guard (try? p.run()) != nil else { return nil }
            let d = pipe.fileHandleForReading.readDataToEndOfFile(); p.waitUntilExit()
            return d.count > 100 ? PDFDocument(data: d).map(pdfText) : nil
        }
        return nil
    }

    // every document under a folder, with its text; everything else is only listed
    static func scan(_ root: URL) -> [String: Any] {
        var docs: [[String: Any]] = [], files: [[String: Any]] = []
        let fm = FileManager.default
        let keys: [URLResourceKey] = [.isDirectoryKey, .contentModificationDateKey, .fileSizeKey, .isPackageKey]
        guard let en = fm.enumerator(at: root, includingPropertiesForKeys: keys, options: [.skipsHiddenFiles]) else { return ["error": "cannot read the folder"] }
        let base = root.standardizedFileURL.path
        for case let u as URL in en {
            let v = try? u.resourceValues(forKeys: Set(keys))
            let ext = u.pathExtension.lowercased()
            let isPackage = (v?.isPackage ?? false) || ["pages", "rtfd", "key", "numbers"].contains(ext)
            if v?.isDirectory == true && !isPackage { continue }
            if isPackage { en.skipDescendants() }
            var rel = u.standardizedFileURL.path
            if rel.hasPrefix(base) { rel = String(rel.dropFirst(base.count)).trimmingCharacters(in: CharacterSet(charactersIn: "/")) }
            let modified = (v?.contentModificationDate ?? Date()).timeIntervalSince1970 * 1000
            let size = v?.fileSize ?? 0
            let known = ext == "pdf" || plainTypes.contains(ext) || richTypes.contains(ext) || ext == "pages"
            if known, docs.count < 600, size < 80_000_000, let t = text(of: u), !t.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                docs.append(["rel": rel, "ext": ext, "modified": modified, "size": size, "text": String(t.prefix(400_000))])
            } else if files.count < 5000 {
                files.append(["rel": rel, "ext": ext, "modified": modified, "size": size])
            }
        }
        return ["root": root.lastPathComponent, "path": root.path, "docs": docs, "files": files]
    }

    // the Notes app, through the script in Resources; the first time, macOS asks whether Flugschreiber may read Notes
    static func appleNotes(script: URL) -> [String: Any] {
        let p = Process(); p.executableURL = URL(fileURLWithPath: "/usr/bin/osascript"); p.arguments = ["-l", "JavaScript", script.path]
        let out = Pipe(), err = Pipe(); p.standardOutput = out; p.standardError = err
        guard (try? p.run()) != nil else { return ["error": "could not start the script"] }
        let d = out.fileHandleForReading.readDataToEndOfFile()
        let e = String(data: err.fileHandleForReading.readDataToEndOfFile(), encoding: .utf8) ?? ""
        p.waitUntilExit()
        if let o = try? JSONSerialization.jsonObject(with: d) as? [String: Any] { return o }
        return ["error": e.isEmpty ? "the Notes app did not answer" : e.trimmingCharacters(in: .whitespacesAndNewlines)]
    }
}
