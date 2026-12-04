// Everything the app remembers lives in one folder as plain JSON: the library (notebooks, applications, settings),
// one file per note, the saved versions of each note, the state of the window (where you were), and a dated backup
// of the lot once a day. Every write is atomic, so a crash in the middle of a save cannot damage a note.
import Foundation

final class Store {
    let dir: URL
    private let fm = FileManager.default
    private var notesDir: URL { dir.appendingPathComponent("notes") }
    private var versionsDir: URL { dir.appendingPathComponent("versions") }
    private var backupsDir: URL { dir.appendingPathComponent("backups") }

    init(dir: URL) {
        self.dir = dir
        for d in [dir, dir.appendingPathComponent("notes"), dir.appendingPathComponent("versions"), dir.appendingPathComponent("backups")] {
            try? fm.createDirectory(at: d, withIntermediateDirectories: true)
        }
    }

    // ids come from the page: letters, digits and dashes only, so an id can never leave its folder
    static func safe(_ id: String) -> Bool {
        !id.isEmpty && id.count <= 64 && id.unicodeScalars.allSatisfy { ($0.value >= 48 && $0.value <= 57) || ($0.value >= 97 && $0.value <= 122) || $0 == "-" }
    }

    private func readJSON(_ url: URL) -> Any? {
        guard let d = try? Data(contentsOf: url) else { return nil }
        return try? JSONSerialization.jsonObject(with: d, options: [.fragmentsAllowed])
    }

    @discardableResult
    private func writeJSON(_ obj: Any, to url: URL) -> Bool {
        guard JSONSerialization.isValidJSONObject(obj),
              let d = try? JSONSerialization.data(withJSONObject: obj, options: [.prettyPrinted, .sortedKeys]) else { return false }
        do { try d.write(to: url, options: .atomic); return true } catch { return false }
    }

    func load() -> [String: Any] {
        var notes: [Any] = []
        let files = (try? fm.contentsOfDirectory(at: notesDir, includingPropertiesForKeys: nil)) ?? []
        for f in files where f.pathExtension == "json" {
            if let n = readJSON(f) as? [String: Any] { notes.append(n) }
        }
        return [
            "library": readJSON(dir.appendingPathComponent("library.json")) ?? NSNull(),
            "state": readJSON(dir.appendingPathComponent("state.json")) ?? NSNull(),
            "notes": notes,
            "dataDir": dir.path,
        ]
    }

    func saveLibrary(_ lib: Any) -> Bool { writeJSON(lib, to: dir.appendingPathComponent("library.json")) }
    func saveState(_ st: Any) -> Bool { writeJSON(st, to: dir.appendingPathComponent("state.json")) }

    func saveNote(_ note: [String: Any]) -> Bool {
        guard let id = note["id"] as? String, Store.safe(id) else { return false }
        return writeJSON(note, to: notesDir.appendingPathComponent(id + ".json"))
    }

    func deleteNote(_ id: String) -> Bool {
        guard Store.safe(id) else { return false }
        try? fm.removeItem(at: notesDir.appendingPathComponent(id + ".json"))
        try? fm.removeItem(at: versionsDir.appendingPathComponent(id))
        return true
    }

    // versions: the "saves" of a note. Kept: every named one, and the newest 40 automatic ones.
    func saveVersion(noteId: String, version: [String: Any]) -> Bool {
        guard Store.safe(noteId), let ts = version["ts"] as? NSNumber else { return false }
        let d = versionsDir.appendingPathComponent(noteId)
        try? fm.createDirectory(at: d, withIntermediateDirectories: true)
        let ok = writeJSON(version, to: d.appendingPathComponent("\(ts.int64Value).json"))
        let all = versions(noteId: noteId, withBody: false)
        let autos = all.filter { ($0["auto"] as? Bool) == true }
        if autos.count > 40 {
            for v in autos.suffix(from: 40) {
                if let t = v["ts"] as? NSNumber { try? fm.removeItem(at: d.appendingPathComponent("\(t.int64Value).json")) }
            }
        }
        return ok
    }

    func versions(noteId: String, withBody: Bool) -> [[String: Any]] {
        guard Store.safe(noteId) else { return [] }
        let d = versionsDir.appendingPathComponent(noteId)
        let files = (try? fm.contentsOfDirectory(at: d, includingPropertiesForKeys: nil)) ?? []
        var out: [[String: Any]] = []
        for f in files where f.pathExtension == "json" {
            guard var v = readJSON(f) as? [String: Any] else { continue }
            if !withBody { v.removeValue(forKey: "body") }
            out.append(v)
        }
        out.sort { (($0["ts"] as? NSNumber)?.int64Value ?? 0) > (($1["ts"] as? NSNumber)?.int64Value ?? 0) }
        return out
    }

    func version(noteId: String, ts: Int64) -> [String: Any]? {
        guard Store.safe(noteId) else { return nil }
        return readJSON(versionsDir.appendingPathComponent(noteId).appendingPathComponent("\(ts).json")) as? [String: Any]
    }

    func deleteVersion(noteId: String, ts: Int64) -> Bool {
        guard Store.safe(noteId) else { return false }
        try? fm.removeItem(at: versionsDir.appendingPathComponent(noteId).appendingPathComponent("\(ts).json"))
        return true
    }

    // one copy of the library and every note per day, the newest ten days kept
    func dailyBackup() {
        let f = DateFormatter(); f.dateFormat = "yyyy-MM-dd"; f.locale = Locale(identifier: "en_US_POSIX")
        let today = backupsDir.appendingPathComponent(f.string(from: Date()))
        if fm.fileExists(atPath: today.path) { return }
        let lib = dir.appendingPathComponent("library.json")
        guard fm.fileExists(atPath: lib.path) else { return }
        try? fm.createDirectory(at: today, withIntermediateDirectories: true)
        try? fm.copyItem(at: lib, to: today.appendingPathComponent("library.json"))
        try? fm.copyItem(at: notesDir, to: today.appendingPathComponent("notes"))
        let days = ((try? fm.contentsOfDirectory(at: backupsDir, includingPropertiesForKeys: nil)) ?? [])
            .filter { $0.hasDirectoryPath }.sorted { $0.lastPathComponent > $1.lastPathComponent }
        for old in days.dropFirst(10) { try? fm.removeItem(at: old) }
    }

    func backupCount() -> Int {
        ((try? fm.contentsOfDirectory(at: backupsDir, includingPropertiesForKeys: nil)) ?? []).filter { $0.hasDirectoryPath }.count
    }
}
