// The copies the app keeps of its own folder: one a day (the newest ten stay), one whenever it is asked for
// (manual-…, those always stay), and a copy of today's in a folder of the person's choice. Nothing here writes to the
// live notes: putting something back is done by the page, note by note, through the normal saves.
import Foundation

extension Store {
    static func stamp(_ format: String = "yyyy-MM-dd-HHmmss", _ date: Date = Date()) -> String {
        let f = DateFormatter(); f.dateFormat = format; f.locale = Locale(identifier: "en_US_POSIX")
        return f.string(from: date)
    }
    private static func date(_ text: String, _ format: String) -> Date? {
        let f = DateFormatter(); f.dateFormat = format; f.locale = Locale(identifier: "en_US_POSIX"); f.isLenient = false
        return f.date(from: text)
    }
    static func isDaily(_ name: String) -> Bool { name.range(of: "^[0-9]{4}-[0-9]{2}-[0-9]{2}$", options: .regularExpression) != nil }
    static func isManual(_ name: String) -> Bool { name.hasPrefix("manual-") && safe(name) }

    // a name in backups/ that nothing has yet
    func freeName(_ name: String) -> URL {
        var u = backupsDir.appendingPathComponent(name), n = 2
        while fm.fileExists(atPath: u.path) { u = backupsDir.appendingPathComponent("\(name)-\(n)"); n += 1 }
        return u
    }

    // when a backup was made: its name says it, and for a daily one the folder knows the hour
    private func made(_ name: String) -> Date {
        let folder = backupsDir.appendingPathComponent(name)
        let created = (try? folder.resourceValues(forKeys: [.creationDateKey]))?.creationDate
        if Store.isManual(name), let d = Store.date(String(name.dropFirst(7).prefix(17)), "yyyy-MM-dd-HHmmss") { return d }
        if let c = created, Store.stamp("yyyy-MM-dd", c) == name { return c }
        return Store.date(String(name.prefix(10)), "yyyy-MM-dd") ?? created ?? Date(timeIntervalSince1970: 0)
    }

    // the names of the backups, newest first; copies of damaged files are not backups
    func backupNames() -> [String] {
        // in small steps with their types: older compilers give up on this as one expression
        let all: [URL] = (try? fm.contentsOfDirectory(at: backupsDir, includingPropertiesForKeys: [.isDirectoryKey])) ?? []
        var found: [(name: String, at: Date)] = []
        for u in all {
            let name: String = u.lastPathComponent
            guard (try? u.resourceValues(forKeys: [.isDirectoryKey]))?.isDirectory == true else { continue }
            if Store.isDaily(name) || Store.isManual(name) { found.append((name: name, at: made(name))) }
        }
        found.sort { (a, b) -> Bool in
            if a.at != b.at { return a.at > b.at }
            return a.name > b.name
        }
        return found.map { $0.name }
    }
    func backupCount() -> Int { backupNames().count }

    func backupList() -> [[String: Any]] {
        backupNames().map { name in
            let folder = backupsDir.appendingPathComponent(name)
            let notes = ((try? fm.contentsOfDirectory(at: folder.appendingPathComponent("notes"), includingPropertiesForKeys: nil)) ?? []).filter { $0.pathExtension == "json" }.count
            let library = readJSON(folder.appendingPathComponent("library.json")) as? [String: Any]
            return ["name": name, "path": folder.path, "at": Int64(made(name).timeIntervalSince1970 * 1000), "manual": Store.isManual(name),
                    "notes": notes, "notebooks": (library?["notebooks"] as? [Any])?.count ?? 0]
        }
    }

    // copy into a hidden folder beside the target and give it its name only when all of it is there:
    // a copy that was cut short can never be taken for a backup
    private func copyWhole(to target: URL, _ fill: (URL) throws -> Void) throws {
        let part = target.deletingLastPathComponent().appendingPathComponent(".part-" + UUID().uuidString)
        do {
            try fm.createDirectory(at: part, withIntermediateDirectories: true)
            try fill(part)
            try fm.moveItem(at: part, to: target)
        } catch { try? fm.removeItem(at: part); throw error }
    }

    // one copy of the library and every note per day, the newest ten days kept. Only folders named after a day are ever
    // cleared away, and none of them while something in the live folder cannot be read: the good copy may be the oldest.
    @discardableResult
    func dailyBackup() -> URL? {
        let today = backupsDir.appendingPathComponent(Store.stamp("yyyy-MM-dd"))
        if fm.fileExists(atPath: today.path) { return today }
        guard Store.isLibrary(readJSON(libraryFile)) else { return nil }
        do {
            try copyWhole(to: today) { part in
                try fm.copyItem(at: libraryFile, to: part.appendingPathComponent("library.json"))
                try fm.copyItem(at: notesDir, to: part.appendingPathComponent("notes"))
            }
        } catch { return nil }
        if readNotes(in: notesDir).damaged.isEmpty {
            for old in backupNames().filter({ Store.isDaily($0) }).sorted(by: >).dropFirst(10) { try? fm.removeItem(at: backupsDir.appendingPathComponent(old)) }
        }
        return today
    }

    // everything in the data folder except the backups themselves, versions included
    func backupNow() -> [String: Any] {
        let items = ((try? fm.contentsOfDirectory(at: dir, includingPropertiesForKeys: nil, options: [.skipsHiddenFiles])) ?? [])
            .filter { $0.lastPathComponent != "backups" && !fm.fileExists(atPath: $0.appendingPathComponent(Store.mirrorName).path) }
        guard fm.fileExists(atPath: libraryFile.path) else { return ["ok": false, "path": "", "name": "", "error": "there is no library to back up yet"] }
        let target = freeName("manual-" + Store.stamp())
        do {
            try copyWhole(to: target) { part in for i in items { try fm.copyItem(at: i, to: part.appendingPathComponent(i.lastPathComponent)) } }
            return ["ok": true, "path": target.path, "name": target.lastPathComponent, "error": ""]
        } catch { return ["ok": false, "path": "", "name": "", "error": error.localizedDescription] }
    }

    // the whole of one backup, with the versions by note when it holds them
    func backupRead(_ name: String) -> [String: Any] {
        let folder = backupsDir.appendingPathComponent(name)
        guard Store.safe(name), Store.isDaily(name) || Store.isManual(name), fm.fileExists(atPath: folder.path) else {
            return ["ok": false, "library": NSNull(), "notes": [Any](), "error": "there is no backup with this name"]
        }
        let library = readJSON(folder.appendingPathComponent("library.json"))
        let read = readNotes(in: folder.appendingPathComponent("notes"))
        let ok = Store.isLibrary(library)
        var out: [String: Any] = ["ok": ok, "library": ok ? library! : NSNull(), "notes": read.notes, "damaged": read.damaged,
                                  "error": ok ? "" : "the library in this backup cannot be read"]
        let versions = folder.appendingPathComponent("versions")
        if fm.fileExists(atPath: versions.path) {
            var all: [String: Any] = [:]
            for d in (try? fm.contentsOfDirectory(at: versions, includingPropertiesForKeys: nil)) ?? [] where Store.safe(d.lastPathComponent) {
                let list = readVersions(in: d, withBody: true)
                if !list.isEmpty { all[d.lastPathComponent] = list }
            }
            out["versions"] = all
        }
        return out
    }

    static let mirrorName = "Flugschreiber backups"

    // today's backup, copied to a folder elsewhere (another disk, a synced folder). Only ever adds.
    func backupMirror(_ path: String) -> [String: Any] {
        let fail: (String) -> [String: Any] = { ["ok": false, "path": "", "error": $0] }
        var isDir: ObjCBool = false
        // a disk that is not plugged in must not be made up as a folder
        guard path.hasPrefix("/"), fm.fileExists(atPath: path, isDirectory: &isDir), isDir.boolValue else { return fail("the folder is not there: " + path) }
        let chosen = URL(fileURLWithPath: path), real = chosen.resolvingSymlinksInPath().path, own = backupsDir.resolvingSymlinksInPath().path
        if real == own || real.hasPrefix(own + "/") { return fail("this is where the backups already are; choose another folder") }
        guard let today = dailyBackup() else { return fail("today's backup could not be made") }
        let root = chosen.appendingPathComponent(Store.mirrorName), target = root.appendingPathComponent(today.lastPathComponent)
        if fm.fileExists(atPath: target.path) { return ["ok": true, "path": target.path, "error": ""] }
        do {
            try fm.createDirectory(at: root, withIntermediateDirectories: true)
            try copyWhole(to: target) { part in
                for i in try fm.contentsOfDirectory(at: today, includingPropertiesForKeys: nil) { try fm.copyItem(at: i, to: part.appendingPathComponent(i.lastPathComponent)) }
            }
            return ["ok": true, "path": target.path, "error": ""]
        } catch { return fail(error.localizedDescription) }
    }
}
