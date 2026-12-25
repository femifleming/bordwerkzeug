// Everything the app remembers lives in one folder as plain JSON: the library (notebooks, applications, settings),
// one file per note, the saved versions of each note, the state of the window (where you were), and a dated backup
// of the lot once a day. Every write is atomic, so a crash in the middle of a save cannot damage a note.
// A file that cannot be read is never written over before a copy of it is in backups/damaged-<date>.
// The backups themselves are in Backup.swift.
import Foundation

final class Store {
    let dir: URL
    let fm = FileManager.default
    var libraryFile: URL { dir.appendingPathComponent("library.json") }
    var notesDir: URL { dir.appendingPathComponent("notes") }
    var versionsDir: URL { dir.appendingPathComponent("versions") }
    var backupsDir: URL { dir.appendingPathComponent("backups") }

    // set while the library on disk cannot be read: the notebooks that a library put in its place has to know
    private var lostNotebooks: Set<String>?
    private var damagedDir: URL?          // where this run puts its copies of damaged files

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

    func readJSON(_ url: URL) -> Any? {
        guard let d = try? Data(contentsOf: url) else { return nil }
        return try? JSONSerialization.jsonObject(with: d, options: [.fragmentsAllowed])
    }

    @discardableResult
    private func writeJSON(_ obj: Any, to url: URL) -> Bool {
        guard JSONSerialization.isValidJSONObject(obj),
              let d = try? JSONSerialization.data(withJSONObject: obj, options: [.prettyPrinted, .sortedKeys]) else { return false }
        do { try d.write(to: url, options: .atomic); return true } catch { return false }
    }

    // a library is only one if it holds a list of notebooks; a note only if it has an id
    static func isLibrary(_ o: Any?) -> Bool { (o as? [String: Any])?["notebooks"] is [Any] }
    static func notebookIds(_ o: Any?) -> Set<String> {
        Set((((o as? [String: Any])?["notebooks"] as? [Any]) ?? []).compactMap { ($0 as? [String: Any])?["id"] as? String })
    }
    private func readNote(_ url: URL) -> [String: Any]? {
        guard let n = readJSON(url) as? [String: Any], let id = n["id"] as? String, !id.isEmpty else { return nil }
        return n
    }

    // every note file in a folder that can be read, and the names of those that cannot
    func readNotes(in folder: URL) -> (notes: [[String: Any]], damaged: [String]) {
        var notes: [[String: Any]] = [], damaged: [String] = []
        for f in (try? fm.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)) ?? [] where f.pathExtension == "json" {
            if let n = readNote(f) { notes.append(n) } else { damaged.append(f.lastPathComponent) }
        }
        return (notes, damaged.sorted())
    }

    func load() -> [String: Any] {
        let read = readNotes(in: notesDir)
        var damaged = read.damaged
        for name in damaged { setAside(notesDir.appendingPathComponent(name)) }
        let there = fm.fileExists(atPath: libraryFile.path)
        let library = readJSON(libraryFile)
        let libraryDamaged = there && !Store.isLibrary(library)
        if libraryDamaged {
            damaged.insert(libraryFile.lastPathComponent, at: 0)
            setAside(libraryFile)
            // what was in it: the notebooks the notes are in, and those of the newest backup that can be read
            var known = Set(read.notes.compactMap { $0["notebookId"] as? String }.filter { !$0.isEmpty })
            for b in backupNames() {
                let old = readJSON(backupsDir.appendingPathComponent(b).appendingPathComponent("library.json"))
                if Store.isLibrary(old) { known.formUnion(Store.notebookIds(old)); break }
            }
            lostNotebooks = known
        } else { lostNotebooks = nil }
        return [
            "library": libraryDamaged ? NSNull() : (library ?? NSNull()),
            "state": readJSON(dir.appendingPathComponent("state.json")) ?? NSNull(),
            "notes": read.notes,
            "dataDir": dir.path,
            "damaged": damaged,
            "libraryDamaged": libraryDamaged,
            "libraryMissing": !there,
        ]
    }

    // a copy of a file that cannot be read, in backups/damaged-<date>; one copy is enough however often the app starts
    @discardableResult
    private func setAside(_ file: URL) -> Bool {
        guard let bytes = try? Data(contentsOf: file) else { return false }
        for d in (try? fm.contentsOfDirectory(at: backupsDir, includingPropertiesForKeys: nil)) ?? [] where d.lastPathComponent.hasPrefix("damaged-") {
            if (try? Data(contentsOf: d.appendingPathComponent(file.lastPathComponent))) == bytes { return true }
        }
        if damagedDir == nil { damagedDir = freeName("damaged-" + Store.stamp()) }
        guard let folder = damagedDir else { return false }
        try? fm.createDirectory(at: folder, withIntermediateDirectories: true)
        var to = folder.appendingPathComponent(file.lastPathComponent), n = 2
        while fm.fileExists(atPath: to.path) { to = folder.appendingPathComponent("\(n)-" + file.lastPathComponent); n += 1 }
        do { try bytes.write(to: to, options: .atomic); return true } catch { return false }
    }

    // before a write: is what is there readable, or at least safely copied?
    private func mayReplace(_ file: URL, readable: (URL) -> Bool) -> Bool {
        !fm.fileExists(atPath: file.path) || readable(file) || setAside(file)
    }

    // refused: anything without a list of notebooks, and, while the library on disk is damaged, one that knows none of the
    // notebooks that were in it (a new, empty one). A library brought back from a backup knows them and is taken.
    // overDamaged is for a person who has been told and wants to begin again.
    func saveLibrary(_ lib: Any, overDamaged: Bool = false) -> Bool {
        guard Store.isLibrary(lib) else { return false }
        if let known = lostNotebooks, !overDamaged, !known.isEmpty, known.isDisjoint(with: Store.notebookIds(lib)) { return false }
        guard mayReplace(libraryFile, readable: { Store.isLibrary(self.readJSON($0)) }) else { return false }
        guard writeJSON(lib, to: libraryFile) else { return false }
        lostNotebooks = nil
        return true
    }
    func saveState(_ st: Any) -> Bool { writeJSON(st, to: dir.appendingPathComponent("state.json")) }

    func saveNote(_ note: [String: Any]) -> Bool {
        guard let id = note["id"] as? String, Store.safe(id) else { return false }
        let file = notesDir.appendingPathComponent(id + ".json")
        guard mayReplace(file, readable: { self.readNote($0) != nil }) else { return false }
        return writeJSON(note, to: file)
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
        return readVersions(in: versionsDir.appendingPathComponent(noteId), withBody: withBody)
    }

    func readVersions(in folder: URL, withBody: Bool) -> [[String: Any]] {
        let files = (try? fm.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)) ?? []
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
}
