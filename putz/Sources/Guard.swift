// dr8 drives (clutter on external volumes), bk9 backups (time machine, local snapshots, iphone backups), sc10 security.
// Time Machine is only ever changed through Apple's tmutil; putz never touches files inside a backup.
import Foundation
import AppKit

// MARK: - dr8 drives

struct Volume: Identifiable, Hashable {
    var id: String { path }
    var name: String, path: String, format: String
    var total: Int64, free: Int64
    var internalDisk: Bool
    var timeMachine: Bool      // holds time machine backups
}

enum ClutterKind: String, CaseIterable {
    case dsStore, appleDouble, temp, bin, spotlight, fsevents
    var title: String {
        switch self {
        case .dsStore: ".DS_Store files"; case .appleDouble: "._ AppleDouble files"; case .temp: ".TemporaryItems"
        case .bin: "the drive's bin"; case .spotlight: "spotlight index"; case .fsevents: "file-system event log"
        }
    }
    var note: String {
        switch self {
        case .dsStore: "finder's window settings; finder writes new ones when you open a folder"
        case .appleDouble: "mac metadata on drives that can't hold it: tags, custom icons, and the contents of some old fonts and sound designer files. tick only if you have none of those"
        case .temp: "temporary files apps left on the drive"
        case .bin: "what you moved to the bin from this drive (erased for good)"
        case .spotlight: "the search index of this drive; macos builds it again (asks for your password)"
        case .fsevents: "macos's record of changes on this drive; putz leaves it alone"
        }
    }
    var removable: Bool { self != .fsevents }
}

struct ClutterGroup: Identifiable {
    var id: String { kind.rawValue }
    let kind: ClutterKind
    var paths: [String]
    var bytes: Int64
    var picked: Bool
}

@MainActor
final class Drives: ObservableObject {
    @Published var volumes: [Volume] = []
    @Published var selected: String? = nil
    @Published var groups: [ClutterGroup] = []
    @Published var scannedRoot: String? = nil
    @Published var busy = false
    @Published var status = "pick a drive"
    private let flag = Flag()
    func cancel() { flag.set(true) }

    var pickedBytes: Int64 { groups.filter { $0.picked && $0.kind.removable }.reduce(0) { $0 + $1.bytes } }

    func load() {
        let keys: [URLResourceKey] = [.volumeNameKey, .volumeTotalCapacityKey, .volumeAvailableCapacityKey, .volumeIsInternalKey,
                                      .volumeLocalizedFormatDescriptionKey, .volumeIsRootFileSystemKey]
        let urls = FileManager.default.mountedVolumeURLs(includingResourceValuesForKeys: keys, options: [.skipHiddenVolumes]) ?? []
        volumes = urls.compactMap { u in
            guard u.path.hasPrefix("/Volumes/"), let v = try? u.resourceValues(forKeys: Set(keys)), v.volumeIsRootFileSystem != true else { return nil }
            return Volume(name: v.volumeName ?? u.lastPathComponent, path: u.path, format: v.volumeLocalizedFormatDescription ?? "",
                          total: Int64(v.volumeTotalCapacity ?? 0), free: Int64(v.volumeAvailableCapacity ?? 0),
                          internalDisk: v.volumeIsInternal ?? false,
                          timeMachine: Files.exists(u.path + "/Backups.backupdb") || Files.exists(u.path + "/.timemachine"))
        }
        if let s = selected, !volumes.contains(where: { $0.path == s }) { selected = nil; groups = []; scannedRoot = nil }
        if !busy { status = volumes.isEmpty ? "no drives connected" : "\(volumes.count) drives" }
    }

    func scan() async {
        guard let vol = selected, !busy else { return }
        busy = true; flag.set(false); groups = []; status = "looking through \(vol)"
        let flag = self.flag
        let found = await Task.detached(priority: .userInitiated) { Drives.scanClutter(vol, cancel: { flag.value }) }.value
        groups = found; scannedRoot = vol
        status = "\(found.reduce(0) { $0 + $1.paths.count }) clutter items · \(Fmt.bytes(found.reduce(0) { $0 + $1.bytes }))" + (flag.value ? " (stopped)" : "")
        busy = false
    }

    /// folders putz never walks into: time machine, spotlight, the change log, the bins
    nonisolated static func skipDir(_ name: String) -> Bool {
        ["Backups.backupdb", ".timemachine", ".MobileBackups", ".Spotlight-V100", ".fseventsd", ".DocumentRevisions-V100", ".Trashes"].contains(name)
            || name.hasSuffix(".backupbundle") || name.hasSuffix(".sparsebundle")
    }

    /// a path strictly inside a drive that was scanned (never the drive itself, never outside it)
    nonisolated static func inside(_ path: String, _ root: String) -> Bool {
        let p = path.standardizedPath, r = root.standardizedPath
        return r.hasPrefix("/Volumes/") && r.split(separator: "/").count == 2 && p.hasPrefix(r + "/") && !path.split(separator: "/").contains("..")
    }

    nonisolated static func isAppleDouble(_ path: String) -> Bool {
        guard let h = FileHandle(forReadingAtPath: path) else { return false }
        defer { try? h.close() }
        return (try? h.read(upToCount: 4)) == Data([0x00, 0x05, 0x16, 0x07])
    }

    nonisolated static func scanClutter(_ vol: String, cancel: () -> Bool) -> [ClutterGroup] {
        var paths: [ClutterKind: [String]] = [:], bytes: [ClutterKind: Int64] = [:]
        func add(_ k: ClutterKind, _ p: String, _ b: Int64) { paths[k, default: []].append(p); bytes[k, default: 0] += b }
        for c in Files.children(vol + "/.Trashes/\(getuid())") { add(.bin, c, Files.size(c).bytes) }
        for (name, k) in [(".TemporaryItems", ClutterKind.temp), (".Spotlight-V100", .spotlight), (".fseventsd", .fsevents)] {
            let p = vol + "/" + name
            if Files.exists(p) { add(k, p, Files.size(p).bytes) }
        }
        let keys: [URLResourceKey] = [.isDirectoryKey, .isRegularFileKey, .totalFileAllocatedSizeKey, .fileAllocatedSizeKey]
        guard let e = FileManager.default.enumerator(at: URL(fileURLWithPath: vol), includingPropertiesForKeys: keys,
                                                     options: [.skipsPackageDescendants], errorHandler: { _, _ in true }) else { return [] }
        // FileManager hides ._ files on exfat / fat / smb, so they are read straight from each folder
        func appleDoubles(_ dir: String) {
            guard let d = opendir(dir) else { return }
            defer { closedir(d) }
            while let ent = readdir(d) {
                let name = withUnsafePointer(to: ent.pointee.d_name) { String(cString: UnsafeRawPointer($0).assumingMemoryBound(to: CChar.self)) }
                guard name.hasPrefix("._"), ent.pointee.d_type == DT_REG, !skipDir(String(name.dropFirst(2))) else { continue }
                let p = dir + "/" + name
                var st = stat()
                if isAppleDouble(p), lstat(p, &st) == 0 { add(.appleDouble, p, Int64(st.st_blocks) * 512) }
            }
        }
        appleDoubles(vol)
        var n = 0
        while let u = e.nextObject() as? URL {
            n += 1
            if n % 256 == 0 && cancel() { break }
            let name = u.lastPathComponent
            guard let v = try? u.resourceValues(forKeys: Set(keys)) else { continue }
            if v.isDirectory == true {
                if skipDir(name) || name == ".TemporaryItems" { e.skipDescendants() } else { appleDoubles(u.path) }
                continue
            }
            guard v.isRegularFile == true else { continue }
            let s = Int64(v.totalFileAllocatedSize ?? v.fileAllocatedSize ?? 0)
            if name == ".DS_Store" { add(.dsStore, u.path, s) }
        }
        return ClutterKind.allCases.compactMap { k in
            guard let p = paths[k] else { return nil }
            return ClutterGroup(kind: k, paths: p, bytes: bytes[k] ?? 0, picked: k == .dsStore || k == .temp)
        }
    }

    /// removes every path of the picked groups; each one checked again first
    nonisolated static func erase(_ list: [String], kind: ClutterKind, root: String) -> (bytes: Int64, count: Int, failed: Int) {
        var b: Int64 = 0, k = 0, f = 0
        for p in list {
            var st = stat()
            if kind == .appleDouble && lstat(p, &st) != 0 { continue }     // went with its file (a .DS_Store erased just before)
            guard inside(p, root), kind != .appleDouble || isAppleDouble(p) else { f += 1; continue }
            let s = kind != .appleDouble ? Files.size(p).bytes : Int64(st.st_blocks) * 512
            let gone = kind == .appleDouble ? (Safety.check(p) == nil && unlink(p) == 0) : Files.remove(p, how: .erase) == nil   // FileManager can't see ._ files on exfat
            if gone { b += s; k += 1 } else { f += 1 }
        }
        return (b, k, f)
    }

    func removePicked() async {
        guard let root = scannedRoot, !busy else { return }
        busy = true
        var freed: Int64 = 0, n = 0, failed = 0
        for g in groups where g.picked && g.kind.removable {
            if g.kind == .spotlight {
                let r = await Task.detached { Shell.admin("/usr/bin/mdutil -X \(Shell.quote(root))", prompt: "putz needs your password to remove the spotlight index of this drive.") }.value
                if r.status == 0 { freed += g.bytes; n += 1 } else { failed += 1 }
                continue
            }
            let list = g.paths, kind = g.kind
            let out = await Task.detached { Drives.erase(list, kind: kind, root: root) }.value
            freed += out.bytes; n += out.count; failed += out.failed
        }
        History.shared.add("drive · \((root as NSString).lastPathComponent)", bytes: freed, items: n)
        busy = false
        await scan()
        status = "removed \(n) items · \(Fmt.bytes(freed))" + (failed > 0 ? " · \(failed) couldn't be removed" : "")
    }
}

// MARK: - bk9 backups

struct TMDest: Identifiable, Hashable { var id: String; var name: String; var kind: String; var mount: String }
struct TMBackup: Identifiable, Hashable {
    var id: String { mount + "|" + path }
    var mount: String, path: String, stamp: String
    /// older (hfs) drives: a real folder, Backups.backupdb/<mac>/<stamp>
    var onHFS: Bool { path.hasPrefix(mount + "/Backups.backupdb/") && (path as NSString).lastPathComponent == stamp && !path.split(separator: "/").contains("..") }
    /// one mac's backups on one drive: the newest of each group stays
    var group: String { onHFS ? (path as NSString).deletingLastPathComponent : mount }
    var label: String { (mount as NSString).lastPathComponent + (onHFS ? " · " + (group as NSString).lastPathComponent : "") }
    var deleteCommand: String {
        "/usr/bin/tmutil delete " + (onHFS ? "-p \(Shell.quote(path))" : "-d \(Shell.quote(mount)) -t \(Shell.quote(stamp))")
    }
    var bytes: Int64? = nil
    var picked = false
}
struct Snapshot: Identifiable, Hashable { var id: String { stamp }; var name: String; var stamp: String; var picked = false }
struct PhoneBackup: Identifiable, Hashable {
    var id: String { path }
    var path: String, device: String, model: String
    var date: Date?
    var bytes: Int64? = nil
    var picked = false
}

@MainActor
final class Backups: ObservableObject {
    @Published var dests: [TMDest] = []
    @Published var backups: [TMBackup] = []
    @Published var snapshots: [Snapshot] = []
    @Published var phones: [PhoneBackup] = []
    @Published var busy = false
    @Published var status = "time machine, local snapshots and iphone backups"
    @Published var notes: [String] = []

    nonisolated static let phoneDir = H("Library/Application Support/MobileSync/Backup")

    nonisolated static func stamp(in s: String) -> String? {
        guard let r = s.range(of: #"\d{4}-\d{2}-\d{2}-\d{6}"#, options: [.regularExpression, .backwards]) else { return nil }
        return String(s[r])
    }
    nonisolated static func date(_ stamp: String) -> Date? {
        let f = DateFormatter(); f.locale = Locale(identifier: "en_US_POSIX"); f.dateFormat = "yyyy-MM-dd-HHmmss"
        return f.date(from: stamp)
    }

    /// `tmutil destinationinfo` → destinations
    nonisolated static func parseDestinations(_ out: String) -> [TMDest] {
        out.components(separatedBy: "====").compactMap { block in
            var f: [String: String] = [:]
            for line in block.split(separator: "\n") {
                guard let c = line.firstIndex(of: ":") else { continue }
                f[line[..<c].trimmingCharacters(in: .whitespaces)] = line[line.index(after: c)...].trimmingCharacters(in: .whitespaces)
            }
            guard let id = f["ID"] else { return nil }
            return TMDest(id: id, name: f["Name"] ?? "", kind: f["Kind"] ?? "", mount: f["Mount Point"] ?? "")
        }
    }

    /// what may really go: only picked backups of that list, never its newest one
    nonisolated static func deletable(_ all: [String], picked: Set<String>) -> [String] {
        guard let newest = all.max() else { return [] }
        return picked.filter { $0 != newest && all.contains($0) && stamp(in: $0) == $0 }.sorted()
    }

    /// backups on an older drive, other macs' too (tmutil only lists this mac's)
    nonisolated static func hfsBackups(_ mount: String) -> [TMBackup] {
        Files.children(mount + "/Backups.backupdb").filter { Files.isDir($0) }.flatMap { Files.children($0) }.compactMap {
            let b = TMBackup(mount: mount, path: $0, stamp: ($0 as NSString).lastPathComponent)
            return stamp(in: b.stamp) == b.stamp ? b : nil
        }
    }

    func load() async {
        busy = true; status = "asking time machine"
        let r = await Task.detached { () -> ([TMDest], [TMBackup], [Snapshot], [PhoneBackup], [String]) in
            var notes: [String] = []
            let dests = Backups.parseDestinations(Shell.run("/usr/bin/tmutil", ["destinationinfo"], timeout: 30).out)
            var list: [TMBackup] = []
            // every connected drive, not only the one time machine uses now: old backup drives count too
            let set = Set(dests.map(\.mount).filter { $0.hasPrefix("/Volumes/") })
            let other = (FileManager.default.mountedVolumeURLs(includingResourceValuesForKeys: [.volumeIsRootFileSystemKey], options: [.skipHiddenVolumes]) ?? [])
                .filter { (try? $0.resourceValues(forKeys: [.volumeIsRootFileSystemKey]))?.volumeIsRootFileSystem != true }.map(\.path).filter { $0.hasPrefix("/Volumes/") }
            for m in set.union(other).sorted() {
                var here = Backups.hfsBackups(m)
                let b = Shell.run("/usr/bin/tmutil", ["listbackups", "-d", m], timeout: 60)
                if b.status != 0 && here.isEmpty && set.contains(m) { notes.append("\((m as NSString).lastPathComponent): \(b.out.trimmingCharacters(in: .whitespacesAndNewlines).prefix(200))") }
                if b.status == 0 {
                    for line in b.out.split(separator: "\n").map(String.init) where !here.contains(where: { $0.path == line }) {
                        if let s = Backups.stamp(in: line) { here.append(TMBackup(mount: m, path: line, stamp: s)) }
                    }
                }
                list += here
            }
            if dests.isEmpty { notes.append("no time machine destination is set up") }
            else if !dests.contains(where: { $0.mount.hasPrefix("/Volumes/") }) { notes.append("no time machine drive is connected") }
            let snaps = Shell.run("/usr/bin/tmutil", ["listlocalsnapshots", "/"], timeout: 30).out.split(separator: "\n").compactMap { l -> Snapshot? in
                guard l.contains("com.apple"), let s = Backups.stamp(in: String(l)) else { return nil }
                return Snapshot(name: String(l), stamp: s)
            }
            var phones: [PhoneBackup] = []
            if Files.exists(Backups.phoneDir) && (try? FileManager.default.contentsOfDirectory(atPath: Backups.phoneDir)) == nil {
                notes.append("iphone backups need full disk access for putz (settings page)")
            }
            for c in Files.children(Backups.phoneDir) where Files.isDir(c) {
                let pl = FileManager.default.contents(atPath: c + "/Info.plist")
                    .flatMap { try? PropertyListSerialization.propertyList(from: $0, format: nil) as? [String: Any] } ?? [:]
                phones.append(PhoneBackup(path: c, device: pl["Device Name"] as? String ?? (c as NSString).lastPathComponent,
                                          model: pl["Product Name"] as? String ?? pl["Product Type"] as? String ?? "",
                                          date: pl["Last Backup Date"] as? Date ?? Files.modified(c), bytes: Files.size(c).bytes))
            }
            return (dests, list.sorted { $0.stamp > $1.stamp }, snaps.sorted { $0.stamp > $1.stamp },
                    phones.sorted { ($0.date ?? .distantPast) > ($1.date ?? .distantPast) }, notes)
        }.value
        dests = r.0; backups = r.1; snapshots = r.2; phones = r.3; notes = r.4
        status = "\(backups.count) time machine backups · \(snapshots.count) local snapshots · \(phones.count) iphone backups"
        busy = false
    }

    func isNewest(_ b: TMBackup) -> Bool { backups.filter { $0.group == b.group }.map(\.stamp).max() == b.stamp }

    /// the exact list that will go, for the confirm and for the run (the newest backup of each drive is never in it)
    var toDelete: [TMBackup] { Backups.goes(backups) }
    nonisolated static func goes(_ all: [TMBackup]) -> [TMBackup] {
        Dictionary(grouping: all, by: \.group).flatMap { _, list in
            let ok = Set(Backups.deletable(list.map(\.stamp), picked: Set(list.filter(\.picked).map(\.stamp))))
            return list.filter { ok.contains($0.stamp) }
        }.sorted { $0.stamp < $1.stamp }
    }

    func measure() async {
        busy = true; status = "measuring (tmutil uniquesize)"
        for i in backups.indices {
            let p = backups[i].path
            let r = await Task.detached { Shell.run("/usr/bin/tmutil", ["uniquesize", p], timeout: 120) }.value
            // "   12.3G   /path": the first number with a unit
            if r.status == 0, let m = r.out.range(of: #"[\d.]+[KMGT]"#, options: .regularExpression) {
                let s = r.out[m]; let mult: Double = ["K": 1e3, "M": 1e6, "G": 1e9, "T": 1e12][String(s.last!)] ?? 1
                backups[i].bytes = Int64((Double(s.dropLast()) ?? 0) * mult)
            }
        }
        status = backups.contains { $0.bytes != nil } ? "sizes are what only that backup holds" : "tmutil can't size these backups"
        busy = false
    }

    func deleteBackups() async {
        let list = toDelete
        guard !list.isEmpty else { return }
        busy = true; status = "deleting \(list.count) backups (tmutil)"
        let cmd = list.map(\.deleteCommand).joined(separator: " && ")
        let r = await Task.detached { Shell.admin(cmd, prompt: "putz needs your password to delete \(list.count) old time machine backups.", timeout: 86400) }.value
        busy = false
        await load()
        notes.insert(r.status == 0 ? "deleted \(list.count) backups" : "tmutil: \(r.out.trimmingCharacters(in: .whitespacesAndNewlines).prefix(200))", at: 0)
    }

    func deleteSnapshots() async {
        let list = snapshots.filter(\.picked).map(\.stamp).filter { Backups.stamp(in: $0) == $0 }
        guard !list.isEmpty else { return }
        busy = true
        let cmd = list.map { "/usr/bin/tmutil deletelocalsnapshots \(Shell.quote($0))" }.joined(separator: " && ")
        let r = await Task.detached { Shell.admin(cmd, prompt: "putz needs your password to delete \(list.count) local snapshots.", timeout: 86400) }.value
        busy = false
        await load()
        notes.insert(r.status == 0 ? "deleted \(list.count) local snapshots" : "tmutil: \(r.out.prefix(200))", at: 0)
    }

    /// an iphone backup folder is only ever moved to the bin, and only a direct child of the backup folder
    nonisolated static func isPhoneBackup(_ p: String, dir: String = phoneDir) -> Bool {
        (p.standardizedPath as NSString).deletingLastPathComponent == dir.standardizedPath && !p.split(separator: "/").contains("..")
    }

    func trashPhones() async {
        let list = phones.filter(\.picked)
        guard !list.isEmpty else { return }
        busy = true
        var freed: Int64 = 0, n = 0, failed = 0
        for b in list {
            let r = await Task.detached { Backups.isPhoneBackup(b.path) ? Files.remove(b.path, how: .trash) : "not an iphone backup" }.value
            if r == nil { freed += b.bytes ?? 0; n += 1 } else { failed += 1 }
        }
        History.shared.add("iphone backups", bytes: freed, items: n)
        busy = false
        await load()
        notes.insert("moved \(n) iphone backups to the bin · \(Fmt.bytes(freed))" + (failed > 0 ? " · \(failed) failed" : ""), at: 0)
    }
}

// MARK: - sc10 security

struct Check: Identifiable { var id: String { name }; var name: String; var ok: Bool?; var text: String }

struct Signed: Hashable {
    var signer: String         // "apple", a developer name, "ad-hoc", "unsigned", "" (nothing to check)
    var team: String
    static func of(_ path: String) -> Signed {
        guard !path.isEmpty, Files.exists(path) else { return Signed(signer: "", team: "") }
        return parse(Shell.run("/usr/bin/codesign", ["-dv", "--verbose=2", path], timeout: 20).out)
    }
    static func parse(_ out: String) -> Signed {
        if out.contains("not signed at all") { return Signed(signer: "unsigned", team: "") }
        var auth = "", team = ""
        for l in out.split(separator: "\n") {
            if auth.isEmpty, l.hasPrefix("Authority=") { auth = String(l.dropFirst(10)) }
            if l.hasPrefix("TeamIdentifier=") { team = String(l.dropFirst(15)) }
        }
        if auth.isEmpty { return Signed(signer: out.contains("Signature=adhoc") ? "ad-hoc" : "unsigned", team: "") }
        if auth == "Software Signing" || auth.hasPrefix("Apple ") { return Signed(signer: "apple", team: team) }
        return Signed(signer: auth.replacingOccurrences(of: "Developer ID Application: ", with: ""), team: team)
    }
    var trusted: Bool { !signer.isEmpty && signer != "unsigned" && signer != "ad-hoc" }
}

struct StartItem: Identifiable {
    var id: String { item.id }
    var item: LaunchItem
    var sign: Signed
    var added: Date?
    var script: Bool           // runs a shell or script interpreter: its signature says nothing about what it runs
    var flags: [String] {
        var f: [String] = []
        if item.vendorMissing { f.append("program missing") }
        else if !sign.trusted && !item.program.isEmpty { f.append(sign.signer.isEmpty ? "can't check" : sign.signer) }
        if script { f.append("runs a script") }
        if let a = added, a > Date().addingTimeInterval(-30 * 86400) { f.append("new") }
        return f
    }
}

struct Download: Identifiable {
    var id: String { path }
    var path: String
    var from: [String]         // where it came from (kMDItemWhereFroms)
    var agent: String          // the app that downloaded it (quarantine flag)
    var quarantined: Bool
    var verdict: String        // gatekeeper (spctl)
    var ok: Bool
}

struct Quarantined: Codable, Identifiable, Hashable {
    var id: String { stored }
    var original: String, stored: String, label: String, admin: Bool, date: Date
    var file: Bool? = nil      // a download, not a startup item (missing in the records of 1.6)
}

/// putz's quarantine folder and its record of where everything came from
enum Shelf {
    static var dir = H("Library/Application Support/putz/quarantine")
    static var index: URL { URL(fileURLWithPath: dir + "/index.json") }

    /// nil: there is a record but it can't be read. nothing may be put aside then, or what is there would be forgotten
    static func read() -> [Quarantined]? {
        guard Files.exists(index.path) else { return [] }
        let d = JSONDecoder(); d.dateDecodingStrategy = .iso8601
        return (try? Data(contentsOf: index)).flatMap { try? d.decode([Quarantined].self, from: $0) }
    }
    static func write(_ held: [Quarantined]) -> Bool {
        let e = JSONEncoder(); e.dateEncodingStrategy = .iso8601
        try? FileManager.default.createDirectory(atPath: dir, withIntermediateDirectories: true)
        guard let data = try? e.encode(held) else { return false }
        return (try? data.write(to: index, options: .atomic)) != nil
    }
    /// writes down where it came from first, then moves; when the move fails the record goes again
    static func put(_ q: Quarantined, move: () async -> Bool) async -> Bool {
        guard let held = read(), write([q] + held) else { return false }
        if await move() { return true }
        if !Files.exists(q.stored) { _ = write(held) }
        return false
    }
    /// a file or app from the downloads folder. the added ending keeps it from opening by a double click
    static func put(file path: String, root: String) async -> Bool {
        guard Safety.check(path) == nil, path.standardizedPath.hasPrefix(root.standardizedPath + "/"), !Files.isSymlink(path), Files.exists(path) else { return false }
        let name = (path as NSString).lastPathComponent
        let q = Quarantined(original: path, stored: dir + "/\(UUID().uuidString)-\(name).putaside", label: name, admin: false, date: Date(), file: true)
        return await put(q) { (try? FileManager.default.moveItem(atPath: path, toPath: q.stored)) != nil }
    }
    static func restore(file h: Quarantined) -> Bool {
        guard h.file == true, h.stored.hasPrefix(dir + "/"), Files.exists(h.stored), !Files.exists(h.original), !Files.isSymlink(h.original) else { return false }
        try? FileManager.default.createDirectory(atPath: (h.original as NSString).deletingLastPathComponent, withIntermediateDirectories: true)
        guard (try? FileManager.default.moveItem(atPath: h.stored, toPath: h.original)) != nil else { return false }
        if let held = read() { _ = write(held.filter { $0.stored != h.stored }) }
        return true
    }
}

@MainActor
final class Security: ObservableObject {
    @Published var checks: [Check] = []
    @Published var starts: [StartItem] = []
    @Published var downloads: [Download] = []
    @Published var held: [Quarantined] = []
    @Published var busy = false
    @Published var status = "not an antivirus: what starts, who signed it, where downloads came from"
    @Published var log: [String] = []

    @Published var seen: [Seen] = []
    @Published var badSites: Set<String> = Links.load()
    private var watching: FolderWatch?
    private var pending: Set<String> = []

    func load() async {
        busy = true; status = "checking"
        let r = await Task.detached { (Security.systemChecks(), Security.startItems()) }.value
        checks = r.0; starts = r.1; held = Shelf.read() ?? []
        if Shelf.read() == nil { log.insert("the record of what was put aside can't be read: see \(Fmt.tilde(Shelf.index.path))", at: 0) }
        status = "\(starts.filter { !$0.flags.isEmpty }.count) of \(starts.count) startup items worth a look"
        busy = false
    }

    nonisolated static func systemChecks() -> [Check] {
        func c(_ name: String, _ exe: String, _ args: [String], good: String) -> Check {
            let out = Shell.run(exe, args, timeout: 20).out.trimmingCharacters(in: .whitespacesAndNewlines)
            let line = out.split(separator: "\n").first.map(String.init) ?? ""
            return Check(name: name, ok: line.isEmpty ? nil : line.lowercased().contains(good), text: line.isEmpty ? "unknown" : line.lowercased())
        }
        return [
            c("gatekeeper", "/usr/sbin/spctl", ["--status"], good: "enabled"),
            c("system integrity protection", "/usr/bin/csrutil", ["status"], good: "enabled"),
            c("firewall", "/usr/libexec/ApplicationFirewall/socketfilterfw", ["--getglobalstate"], good: "enabled"),
            c("filevault", "/usr/bin/fdesetup", ["status"], good: "is on"),
        ]
    }

    nonisolated static func startItems() -> [StartItem] {
        let shells: Set<String> = ["sh", "bash", "zsh", "csh", "tcsh", "osascript", "python", "python3", "perl", "ruby", "node", "env", "open"]
        return Startup.collect().map { it in
            let attrs = it.path.isEmpty ? nil : try? FileManager.default.attributesOfItem(atPath: it.path)
            return StartItem(item: it, sign: Signed.of(it.program), added: attrs?[.creationDate] as? Date,
                             script: shells.contains((it.program as NSString).lastPathComponent))
        }.sorted { ($0.flags.isEmpty ? 1 : 0, $0.item.label.lowercased()) < ($1.flags.isEmpty ? 1 : 0, $1.item.label.lowercased()) }
    }

    nonisolated static func xattr(_ path: String, _ name: String) -> Data? {
        let n = getxattr(path, name, nil, 0, 0, XATTR_NOFOLLOW)
        guard n > 0 else { return nil }
        var d = Data(count: n)
        let got = d.withUnsafeMutableBytes { getxattr(path, name, $0.baseAddress, n, 0, XATTR_NOFOLLOW) }
        return got > 0 ? d.prefix(got) : nil
    }

    /// "0083;5f1c2d3e;Safari;UUID" → the app that downloaded it
    nonisolated static func quarantineAgent(_ s: String) -> String {
        let f = s.split(separator: ";", omittingEmptySubsequences: false)
        return f.count > 2 ? String(f[2]) : ""
    }

    /// an app, installer or script: where it came from and what gatekeeper says of it. nil: another kind of file
    nonisolated static func inspect(_ u: URL, badSites: Set<String> = []) -> Download? {
        let v = try? u.resourceValues(forKeys: [.isExecutableKey, .isRegularFileKey])
        let type: String?
        switch u.pathExtension.lowercased() {
        case "app": type = "execute"
        case "pkg", "mpkg": type = "install"
        case "dmg", "command", "sh", "tool": type = "open"
        default: type = (v?.isRegularFile == true && v?.isExecutable == true) ? "open" : nil
        }
        guard let type else { return nil }
        let q = Security.xattr(u.path, "com.apple.quarantine").map { String(decoding: $0, as: UTF8.self) }
        let from = Security.xattr(u.path, "com.apple.metadata:kMDItemWhereFroms")
            .flatMap { try? PropertyListSerialization.propertyList(from: $0, format: nil) as? [String] } ?? []
        var args = ["-a", "-vv", "-t", type]
        if type == "open" { args += ["--context", "context:primary-signature"] }
        let r = Shell.run("/usr/sbin/spctl", args + [u.path], timeout: 30)
        let lines = r.out.split(separator: "\n").map { $0.replacingOccurrences(of: u.path + ": ", with: "") }
        let verdict = (lines.first ?? "") + (lines.first(where: { $0.hasPrefix("source=") }).map { " · " + $0.dropFirst(7) } ?? "")
        let bad = badSites.isEmpty ? nil : from.map { Links.parts($0).host }.first { Links.onList($0, badSites) }
        return Download(path: u.path, from: from, agent: q.map(Security.quarantineAgent) ?? "", quarantined: q != nil,
                        verdict: bad.map { "from \($0), on your list of bad sites" } ?? (verdict.isEmpty ? "unknown" : verdict), ok: r.status == 0 && bad == nil && !verdict.contains("no usable signature"))
    }

    func scanDownloads() async {
        busy = true; status = "looking at downloads"
        let bad = badSites
        downloads = await Task.detached { () -> [Download] in
            guard let e = FileManager.default.enumerator(at: URL(fileURLWithPath: H("Downloads")), includingPropertiesForKeys: [.isExecutableKey, .isRegularFileKey],
                                                         options: [.skipsPackageDescendants, .skipsHiddenFiles], errorHandler: { _, _ in true }) else { return [] }
            var out: [Download] = []
            while let u = e.nextObject() as? URL, out.count < 200 {
                if e.level > 3 { e.skipDescendants(); continue }
                if let d = Security.inspect(u, badSites: bad) { out.append(d) }
            }
            return out.sorted { ($0.ok ? 1 : 0, $0.path) < ($1.ok ? 1 : 0, $1.path) }
        }.value
        status = "\(downloads.count) apps, installers and scripts in downloads · \(downloads.filter { !$0.ok }.count) not accepted by gatekeeper"
        busy = false
    }

    /// unloads a launch agent / daemon and moves its plist into putz's quarantine folder; restore puts it back
    func hold(_ s: StartItem) async {
        let it = s.item
        guard it.domain != .login, it.path.hasSuffix(".plist"), Files.exists(it.path) else { return }
        busy = true
        let dest = Shelf.dir + "/\(Int(Date().timeIntervalSince1970))-" + (it.path as NSString).lastPathComponent
        let uid = Startup.uid, q = Shell.quote
        let ok = await Shelf.put(Quarantined(original: it.path, stored: dest, label: it.label, admin: it.domain != .agent, date: Date())) {
            if it.domain == .agent {
                Shell.run("/bin/launchctl", ["bootout", "gui/\(uid)/\(it.label)"])
                return (try? FileManager.default.moveItem(atPath: it.path, toPath: dest)) != nil
            }
            let dom = it.domain == .daemon ? "system" : "gui/\(uid)"
            let cmd = "/bin/launchctl bootout \(dom)/\(q(it.label)) 2>/dev/null; /bin/mv \(q(it.path)) \(q(dest))"
            return await Task.detached { Shell.admin(cmd, prompt: "putz needs your password to put \(it.label) aside.") }.value.status == 0
        }
        log.insert(ok ? "put \(it.label) aside · it won't start until you restore it" : "couldn't put \(it.label) aside", at: 0)
        busy = false
        await load()
    }

    func restore(_ h: Quarantined) async {
        guard h.stored.hasPrefix(Shelf.dir + "/"), Files.exists(h.stored), !Files.exists(h.original) else {
            log.insert("can't restore \(h.label): \(Files.exists(h.original) ? "something is already in its place" : "the file is gone")", at: 0); return
        }
        busy = true
        var ok = false
        if h.file == true {
            ok = Shelf.restore(file: h)
        } else if h.admin {
            ok = await Task.detached { Shell.admin("/bin/mv \(Shell.quote(h.stored)) \(Shell.quote(h.original))", prompt: "putz needs your password to restore \(h.label).") }.value.status == 0
        } else {
            ok = (try? FileManager.default.moveItem(atPath: h.stored, toPath: h.original)) != nil
            if ok { Shell.run("/bin/launchctl", ["bootstrap", "gui/\(Startup.uid)", h.original]) }
        }
        if ok, h.file != true, let all = Shelf.read() { _ = Shelf.write(all.filter { $0.stored != h.stored }) }
        log.insert(ok ? "restored \(h.label)" + (h.admin ? " · it starts at the next restart" : "") : "couldn't restore \(h.label)", at: 0)
        busy = false
        await load()
    }

    /// moves a download into putz's quarantine folder; restore puts it back
    func hold(_ d: Download) async {
        busy = true
        let ok = await Shelf.put(file: d.path, root: H("Downloads"))
        if ok { downloads.removeAll { $0.path == d.path }; held = Shelf.read() ?? [] }
        log.insert((ok ? "put aside " : "couldn't put aside ") + (d.path as NSString).lastPathComponent, at: 0)
        busy = false
    }

    // MARK: the watch

    nonisolated static let startFolders = [H("Library/LaunchAgents"), "/Library/LaunchAgents", "/Library/LaunchDaemons"]

    func watch(_ on: Bool) {
        watching = on ? FolderWatch([H("Downloads")] + Security.startFolders) { [weak self] paths in
            MainActor.assumeIsolated { self?.changed(paths) }
        } : nil
        if on && watching == nil { log.insert("macos didn't let putz watch", at: 0) }
    }

    func changed(_ paths: [String]) {
        for p in Set(paths.map(FolderWatch.outermost)) where pending.insert(p).inserted {
            Task {
                defer { pending.remove(p) }
                // events also come for files that are only read or renamed away: once per version of a file is enough
                guard await FolderWatch.settled(p), let m = Files.modified(p), !seen.contains(where: { $0.path == p && m <= $0.date }) else { return }
                let bad = badSites
                guard let s = await Task.detached(operation: { Security.look(p, badSites: bad) }).value else { return }
                seen.insert(s, at: 0)
                if seen.count > 200 { seen.removeLast() }
                Notify.say(s.ok ? "putz saw something new" : "putz: worth a look", (p as NSString).lastPathComponent + " · " + s.text)
            }
        }
    }

    /// what the watch says of a new path; nil: nothing that runs
    nonisolated static func look(_ p: String, badSites: Set<String>) -> Seen? {
        if startFolders.contains((p as NSString).deletingLastPathComponent) {
            guard let i = startItems().first(where: { $0.item.path == p }) else { return nil }
            let odd = i.flags.filter { $0 != "new" }
            return Seen(path: p, text: "starts with this mac · " + (odd.isEmpty ? i.sign.signer : odd.joined(separator: " · ")), ok: odd.isEmpty)
        }
        return inspect(URL(fileURLWithPath: p), badSites: badSites).map { Seen(path: p, text: $0.verdict, ok: $0.ok) }
    }
}
