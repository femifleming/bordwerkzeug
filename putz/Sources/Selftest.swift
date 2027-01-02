// putz --analyse / --orphans / --startup / --apps: read-only checks from the terminal; nothing is removed.
// putz --shots <dir>: every page as a png, dark and light, drawn offscreen (read-only as well).
import Foundation
import AppKit
import SwiftUI

enum Selftest {
    static func runIfAsked() {
        let a = CommandLine.arguments
        guard a.count > 1, a[1].hasPrefix("--") else { return }
        switch a[1] {
        case "--analyse":
            let rules = Rules.all(), claimed = Rules.claimedCaches(rules)
            var total: Int64 = 0
            for r in rules {
                let items = Cleaner.scan(r, claimed: claimed)
                let b = items.reduce(0) { $0 + $1.bytes }
                total += b
                print(String(format: "%-26@ %-10@ %5d items  %@", r.id as NSString, Fmt.bytes(b) as NSString, items.count,
                             (items.first.map { Fmt.tilde($0.path) } ?? "") as NSString))
                for i in items where Safety.check(i.path) != nil && i.kind == "path" { print("   !! unsafe item listed: \(i.path)") }
            }
            print("total \(Fmt.bytes(total))")
        case "--orphans":
            let installed = AppScan.installedIDs()
            print("installed ids: \(installed.count)")
            let sem = DispatchSemaphore(value: 0)
            Task { @MainActor in
                let o = Orphans(); await o.scan()
                for i in o.items.prefix(60) { print("\(i.place)\t\(i.bundleID)\t\(i.bytes.map(Fmt.bytes) ?? "?")") }
                print("broken:", o.broken.map { $0.bundleID })
                print(o.status); sem.signal()
            }
            while sem.wait(timeout: .now()) == .timedOut { RunLoop.main.run(until: Date().addingTimeInterval(0.05)) }
        case "--startup":
            for i in Startup.collect() { print("\(i.domain.rawValue)\t\(i.label)\tloaded=\(i.loaded) off=\(i.disabled) missing=\(i.vendorMissing)") }
        case "--apps":
            let ps = AppScan.appPaths()
            print("\(ps.count) apps")
            if let p = ps.first(where: { $0.contains(a.count > 2 ? a[2] : "Discord") }), let info = AppScan.info(p) {
                print(info.name, info.bundleID, info.version, Fmt.date(info.lastUsed), "system=\(info.system)")
                for l in AppScan.leftovers(for: info) { print("  \(l.why)\t\(Fmt.tilde(l.path))\t\(Fmt.bytes(l.bytes))\tpicked=\(l.picked)") }
            }
        case "--shots":
            // pictures of every page, dark and light, drawn offscreen: no window is shown, nothing takes the keyboard
            Fonts.register()
            let dir = a.count > 2 ? a[2] : "."
            let sem = DispatchSemaphore(value: 0)
            Task { @MainActor in await Shots.run(dir); sem.signal() }
            while sem.wait(timeout: .now()) == .timedOut { RunLoop.main.run(until: Date().addingTimeInterval(0.05)) }
        case "--guardtest":
            // the rules of drives / backups / security; with a folder argument it also erases clutter, but only inside it
            var bad = 0
            func ok(_ c: Bool, _ what: String) { print(c ? "ok  " : "FAIL", what); if !c { bad += 1 } }
            let s = ["2026-01-01-101010", "2026-03-01-101010", "2026-02-01-101010"]
            ok(Backups.deletable(s, picked: Set(s)) == ["2026-01-01-101010", "2026-02-01-101010"], "newest backup never deletable, even when all are picked")
            func tm(_ mac: String, _ st: String) -> TMBackup { TMBackup(mount: "/Volumes/X", path: mac.isEmpty ? st + ".backup" : "/Volumes/X/Backups.backupdb/\(mac)/\(st)", stamp: st, picked: true) }
            let two = Backups.goes([tm("old", s[0]), tm("old", s[1]), tm("new", s[2]), tm("new", s[0])])
            ok(Set(two.map(\.path)).count == 2 && !two.contains { $0.stamp == s[2] } && two.allSatisfy { $0.deleteCommand.contains(" -p '/Volumes/X/Backups.backupdb/") }, "two macs on one drive: each keeps its newest")
            ok(tm("", s[0]).deleteCommand == "/usr/bin/tmutil delete -d '/Volumes/X' -t '\(s[0])'" && !tm("../../x", s[0]).onHFS, "the right tmutil call, and no .. paths")
            ok(Backups.deletable(["2026-03-01-101010"], picked: ["2026-03-01-101010"]).isEmpty, "a single backup is never deletable")
            ok(Backups.deletable(s, picked: ["x; rm -rf /", "2025-01-01-000000"]).isEmpty, "only listed, well-formed stamps")
            ok(Backups.stamp(in: "/Volumes/.timemachine/ABC/2026-02-01-101010.backup/2026-02-01-101010.backup") == "2026-02-01-101010", "stamp from a backup path")
            let d = Backups.parseDestinations("====\nName          : TM\nKind          : Local\nMount Point   : /Volumes/TM\nID            : X1\n====\nName : net\nID : X2\n")
            ok(d.count == 2 && d[0].mount == "/Volumes/TM" && d[1].mount.isEmpty, "destinationinfo parsed")
            ok(Drives.inside("/Volumes/ext/a/.DS_Store", "/Volumes/ext"), "inside the drive")
            ok(!Drives.inside("/Volumes/ext", "/Volumes/ext") && !Drives.inside("/Volumes/ext2/x", "/Volumes/ext")
               && !Drives.inside("/Volumes/ext/../other/x", "/Volumes/ext") && !Drives.inside(H("x"), home), "never the drive itself or outside it")
            ok(Safety.check("/Volumes/ext") != nil && Safety.check("/Volumes/ext/Backups.backupdb/mac/2026/x") != nil
               && Safety.check("/Volumes/ext/x.backupbundle/y") != nil && Safety.check("/Volumes/ext/.Spotlight-V100") != nil, "guard rails: drive roots and time machine")
            ok(Safety.check("/Volumes/ext/photos/.DS_Store") == nil, "guard rails let clutter through")
            ok(Backups.isPhoneBackup(Backups.phoneDir + "/00008030-ABC") && !Backups.isPhoneBackup(Backups.phoneDir)
               && !Backups.isPhoneBackup(Backups.phoneDir + "/a/b") && !Backups.isPhoneBackup(Backups.phoneDir + "/../x"), "iphone backup paths")
            ok(Safety.check(Backups.phoneDir) != nil, "iphone backup folder itself protected")
            ok(Signed.parse("Authority=Developer ID Application: Foo (AB12)\nTeamIdentifier=AB12").signer == "Foo (AB12)"
               && Signed.parse("x: code object is not signed at all").signer == "unsigned"
               && Signed.parse("Signature=adhoc\nTeamIdentifier=not set").signer == "ad-hoc"
               && Signed.parse("Authority=Software Signing\nAuthority=Apple Root CA").signer == "apple", "codesign output")
            func says(_ l: String, _ w: String) -> Bool { Links.check(l)?.notes.contains { $0.contains(w) } ?? false }
            ok(Links.check("https://www.google.com.au/a?b=http://x")?.notes == [] && Links.check("example.org")?.notes == [], "ordinary links: nothing to say")
            ok(says("https://paypal.com@evil.example/x", "goes to evil.example") && says("http://10.0.0.1/", "number") && says("http://a.example", "not encrypted")
               && says("https://paypal.com.login.example.ru", "the end of the name, example.ru") && says("https://xn--pple-43d.com", "alphabet") && says("https://аpple.com", "alphabet")
               && says("https://bit.ly/x", "short link") && says("https://a.example:8081", "port, 8081") && says("https://a.example/get/Tool.EXE?x=1", "program")
               && says("https:\\\\good.com@bad.example", "goes to bad.example") && says("javascript:alert(1)", "code"), "odd links are named")
            ok(Links.check("hello there") == nil && Links.check("mailto:a@b.example") == nil, "not a link to a site")
            let bl = Links.parse("# c\n0.0.0.0 bad.example # x\nworse.example\n127.0.0.1 localhost\nhttps://third.example/p\n")
            ok(bl == ["bad.example", "worse.example", "third.example"] && Links.check("https://www.bad.example/", list: bl)?.listed == true
               && Links.check("https://notbad.example/", list: bl)?.listed == false, "the list of bad sites, with their subdomains")
            ok(FolderWatch.outermost("/a/b.app/Contents/x.app/y") == "/a/b.app" && FolderWatch.outermost("/a/b/c.sh") == "/a/b/c.sh", "a file in an app counts as the app")
            shelfAndWatch(ok)
            ok(Security.quarantineAgent("0083;5f1c2d3e;Safari;UUID") == "Safari", "quarantine agent")
            if a.count > 2 {
                let vol = a[2]
                let found = Drives.scanClutter(vol, cancel: { false })
                for g in found { print("    \(g.kind.rawValue) \(g.paths.count) \(Fmt.bytes(g.bytes))") }
                ok(!found.contains { $0.paths.contains { $0.contains("Backups.backupdb") } }, "backup folder never walked")
                let scratch = NSTemporaryDirectory() + "putz-outside"
                let r = Drives.erase([scratch], kind: .dsStore, root: vol)
                ok(r.count == 0, "erase refuses a path outside the drive")
                for g in found where g.kind == .dsStore || g.kind == .appleDouble {
                    let out = Drives.erase(g.paths, kind: g.kind, root: vol)
                    print("    erased \(out.count) \(g.kind.rawValue), \(out.failed) refused")
                }
                let again = Drives.scanClutter(vol, cancel: { false })
                ok(!vol.hasPrefix("/Volumes/") || !again.contains { $0.kind == .dsStore || $0.kind == .appleDouble }, "no clutter left after erase")
                ok(!Files.exists(vol + "/Backups.backupdb") || Files.exists(vol + "/Backups.backupdb/mac/.DS_Store"),
                   "the .DS_Store inside Backups.backupdb is still there")
            }
            MainActor.assumeIsolated {
                let k = Skin.shared, was = k.text
                ok(k.names.count > 40 && k.names.allSatisfy { k.choose($0); return k.name == $0 && Theme.shared?["ink"] != nil }, "every shared theme can be worn")
                ok(!k.wear("<svg><script/></svg>") && Theme.shared == nil && k.name.isEmpty, "a broken theme file: putz's own look")
                k.wear(was)
            }
            print(bad == 0 ? "all passed" : "\(bad) failed")
            exit(bad == 0 ? 0 : 1)
        case "--fixture":
            // deletes only inside the given throwaway folder
            let dir = a[2]
            let r = Rule(id: "t", group: .custom, name: "t", note: "", targets: [.children(dir, age: nil)])
            let found = Cleaner.scan(r, claimed: [])
            print("found", found.count, Fmt.bytes(found.reduce(0) { $0 + $1.bytes }))
            let out = Cleaner.apply(r, found, how: .erase)
            print("freed", Fmt.bytes(out.bytes), "items", out.count, "failed", out.failed)
            print("left:", Files.children(dir))
            print("guard home:", Safety.check(home) ?? "nil", "· guard docs:", Safety.check(H("Documents")) ?? "nil", "· guard /:", Safety.check("/") ?? "nil")
        default: return
        }
        exit(0)
    }
}

extension Selftest {
    /// putting aside, restoring and the watch, only with files made here in a throw-away folder
    static func shelfAndWatch(_ ok: @escaping (Bool, String) -> Void) {
        let box = (NSTemporaryDirectory() as NSString).resolvingSymlinksInPath + "/putz-guardtest-\(UUID().uuidString)", dl = box + "/downloads"
        let was = Shelf.dir; Shelf.dir = box + "/quarantine"
        defer { Shelf.dir = was; try? FileManager.default.removeItem(atPath: box) }
        try? FileManager.default.createDirectory(atPath: dl, withIntermediateDirectories: true)
        func make(_ p: String, _ text: String = "#!/bin/sh\necho test\n") { FileManager.default.createFile(atPath: p, contents: Data(text.utf8), attributes: [.posixPermissions: 0o755]) }
        func wait(_ t: @escaping () async -> Void) {
            let sem = DispatchSemaphore(value: 0)
            Task { await t(); sem.signal() }
            while sem.wait(timeout: .now()) == .timedOut { RunLoop.main.run(until: Date().addingTimeInterval(0.05)) }
        }
        let f = dl + "/tool.sh", outside = box + "/outside.sh"
        make(f); make(outside)
        try? FileManager.default.createSymbolicLink(atPath: dl + "/link", withDestinationPath: outside)
        wait {
            let first = await Shelf.put(file: f, root: dl)
            let h = Shelf.read()?.first
            ok(first && !Files.exists(f) && h?.original == f && h.map { Files.exists($0.stored) && $0.stored.hasSuffix(".putaside") } == true, "a download put aside, its place written down")
            guard let h else { return }
            make(f, "another")
            ok(!Shelf.restore(file: h) && (try? String(contentsOfFile: f, encoding: .utf8)) == "another", "restore never replaces a file that is there")
            try? FileManager.default.removeItem(atPath: f)
            ok(Shelf.restore(file: h) && (try? String(contentsOfFile: f, encoding: .utf8))?.contains("echo test") == true
               && FileManager.default.isExecutableFile(atPath: f) && Shelf.read() == [], "restored as it was, the record gone")
            let a = await Shelf.put(file: outside, root: dl), b = await Shelf.put(file: dl + "/../outside.sh", root: dl)
            let c = await Shelf.put(file: dl, root: dl), l = await Shelf.put(file: dl + "/link", root: dl)
            ok(!a && !b && !c && !l && Files.exists(outside) && Shelf.read() == [], "nothing outside downloads, not the folder itself, no links")
            let failed = await Shelf.put(Quarantined(original: f, stored: Shelf.dir + "/x", label: "x", admin: false, date: Date())) { false }
            ok(!failed && Shelf.read() == [], "a move that fails leaves no record")
            try? Data("broken".utf8).write(to: Shelf.index)
            let d = await Shelf.put(file: f, root: dl)
            ok(!d && Files.exists(f) && (try? String(contentsOf: Shelf.index, encoding: .utf8)) == "broken", "an unreadable record: nothing moves, the record stays")
        }
        let old = try? JSONDecoder().decode(Quarantined.self, from: Data(#"{"original":"/a","stored":"/b","label":"l","admin":false,"date":0}"#.utf8))
        ok(old != nil && old?.file == nil, "records of 1.6 still read")
        var got: [String] = []
        let w = FolderWatch([dl]) { got += $0 }
        RunLoop.main.run(until: Date().addingTimeInterval(0.5))
        make(dl + "/new.sh")
        let end = Date().addingTimeInterval(10)
        while !got.contains(where: { $0.hasSuffix("/downloads/new.sh") }) && Date() < end { RunLoop.main.run(until: Date().addingTimeInterval(0.1)) }
        ok(w != nil && got.contains { $0.hasSuffix("/downloads/new.sh") }, "the watch sees a new file")
        wait {
            let still = await FolderWatch.settled(dl + "/new.sh"), gone = await FolderWatch.settled(dl + "/nothing.sh")
            let s = Security.look(dl + "/new.sh", badSites: [])
            ok(still && !gone && s?.ok == false, "a new unsigned script is worth a look (\(s?.text ?? "nothing"))")
            make(dl + "/note.txt", "hi"); try? FileManager.default.setAttributes([.posixPermissions: 0o644], ofItemAtPath: dl + "/note.txt")
            ok(Security.look(dl + "/note.txt", badSites: []) == nil, "a text file is not")
        }
    }
}

// MARK: - offscreen pictures (putz --shots <dir>)

@MainActor
enum Shots {
    static func run(_ dir: String) async {
        NSApplication.shared.setActivationPolicy(.prohibited)      // never in the dock, never in front
        try? FileManager.default.createDirectory(atPath: dir, withIntermediateDirectories: true)
        let store = Store()
        // the same read-only looks the terminal checks take
        await store.cleaner.analyse()
        await store.startup.load()
        await store.orphans.scan()
        let u = store.uninstaller
        u.apps = AppScan.appPaths().compactMap(AppScan.info)
        u.status = "\(u.apps.count) apps"
        for a in u.shown.prefix(24) {
            if let i = u.apps.firstIndex(where: { $0.path == a.path }) { u.apps[i].size = Files.size(a.path).bytes }
        }
        let want = CommandLine.arguments.count > 3 ? CommandLine.arguments[3] : "Discord"
        if let i = u.apps.firstIndex(where: { $0.name.contains(want) }) ?? u.apps.indices.first {
            u.apps[i].size = Files.size(u.apps[i].path).bytes
            await u.select(u.apps[i])
        }
        sample(store)
        let c = store.cleaner
        let inOrder = RuleGroup.allCases.flatMap { g in c.rules.filter { $0.group == g } }
        let open = inOrder.first { r in c.isOn(r) && (1...12).contains(c.results[r.id]?.items.count ?? 0) }.map { Set([$0.id]) } ?? []
        // a clean in mid-analysis, to see the squares: only the flags are set, nothing runs
        let mid = Store()
        mid.cleaner.busy = true; mid.cleaner.progress = 0.42; mid.cleaner.status = "analysing user caches"

        for dark in [true, false] {
            let tone = dark ? "dark" : "light"
            for pg in Page.allCases {
                await shoot(Root(start: pg, forceDark: dark, store: store, openRules: open), "\(dir)/\(pg.code)-\(tone).png", dark: dark)
            }
            for (tab, name) in [(1, "largest"), (3, "types")] {
                await shoot(Root(start: .disk, forceDark: dark, store: store, diskTab: tab), "\(dir)/dk4-\(name)-\(tone).png", dark: dark)
            }
            await shoot(Root(start: .apps, forceDark: dark, store: Store()), "\(dir)/un2-empty-\(tone).png", dark: dark, settle: 0.1)
            await shoot(Root(start: .clean, forceDark: dark, store: mid), "\(dir)/cl1-busy-\(tone).png", dark: dark)
            await shoot(Specimen().environment(\.theme, Theme.of(dark: dark)), "\(dir)/specimen-\(tone).png", dark: dark,
                        size: CGSize(width: 1040, height: 712))
        }
        await motion(store, dir)
        // the smallest window the app allows (1040 × 680 below the title bar)
        for pg in Page.allCases {
            await shoot(Root(start: pg, forceDark: true, store: store, openRules: open), "\(dir)/small-\(pg.code)-dark.png", dark: true,
                        size: CGSize(width: 1040, height: 712))
        }
    }

    /// one view in a window that is never put on screen, drawn into a bitmap (with the window's three buttons)
    static func shoot<V: View>(_ view: V, _ path: String, dark: Bool, settle: Double = 0.7,
                               size: CGSize = CGSize(width: 1180, height: 760)) async {
        let win = mount(view, dark: dark, size: size)
        try? await Task.sleep(nanoseconds: UInt64(settle * 1_000_000_000))
        snap(win, path)
        win.contentView = nil
        win.close()
    }

    static func mount<V: View>(_ view: V, dark: Bool, size: CGSize) -> NSWindow {
        let host = NSHostingView(rootView: view.frame(minWidth: 1040, maxWidth: .infinity, minHeight: 680, maxHeight: .infinity))
        if #available(macOS 13, *) { host.sizingOptions = [] }
        host.frame = NSRect(origin: .zero, size: size)
        let win = NSWindow(contentRect: host.frame, styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView],
                           backing: .buffered, defer: false)
        win.isReleasedWhenClosed = false
        win.titleVisibility = .hidden; win.titlebarAppearsTransparent = true
        win.appearance = NSAppearance(named: dark ? .darkAqua : .aqua)
        win.contentView = host
        win.setFrame(NSRect(origin: .zero, size: size), display: false)      // the page runs under the title bar
        host.layoutSubtreeIfNeeded()
        return win
    }

    static func snap(_ win: NSWindow, _ path: String) {
        guard let host = win.contentView else { return }
        host.layoutSubtreeIfNeeded()
        let target: NSView = host.superview ?? host
        if let rep = target.bitmapImageRepForCachingDisplay(in: target.bounds) {
            target.cacheDisplay(in: target.bounds, to: rep)
            try? rep.representation(using: .png, properties: [:])?.write(to: URL(fileURLWithPath: path))
        }
    }

    /// the flap: a page is switched while the window is up, one picture in the middle of the motion, one after it
    static func motion(_ store: Store, _ dir: String) async {
        let nav = Nav(page: .clean)
        let win = mount(Root(forceDark: true, store: store, nav: nav), dark: true, size: CGSize(width: 1180, height: 760))
        try? await Task.sleep(nanoseconds: 900_000_000)
        nav.page = .disk
        try? await Task.sleep(nanoseconds: 140_000_000)
        snap(win, "\(dir)/flap-1-during.png")
        try? await Task.sleep(nanoseconds: 900_000_000)
        snap(win, "\(dir)/flap-2-after.png")
        // the theme changes while the window is open: two files of one's own, so the name stays the same
        let was = Skin.shared.text
        for (i, accent) in ["12ab34", "c04080"].enumerated() {
            Skin.shared.wear(##"{"background":"#101010","f_high":"#ffffff","f_med":"#bbbbbb","f_low":"#888888","f_inv":"#000000","b_high":"#333333","b_med":"#282828","b_low":"#202020","b_inv":"#\##(accent)"}"##)
            try? await Task.sleep(nanoseconds: 700_000_000)
            snap(win, "\(dir)/theme-live-\(i + 1).png")
        }
        Skin.shared.wear(was)
        win.contentView = nil
        win.close()
    }

    /// disk, duplicates and tune need a scan or a job to show anything: for the pictures they get made-up figures.
    /// nothing on disk is read or touched for these, and the paths are not real.
    static func sample(_ store: Store) {
        let day = 86400.0
        func file(_ name: String, _ mb: Double, days: Double, in folder: String) -> Node {
            let n = Node(name: name, path: H(folder + "/" + name), isDir: false)
            n.bytes = Int64(mb * 1_000_000); n.files = 1
            n.modified = Date().addingTimeInterval(-days * day); n.accessed = n.modified
            return n
        }
        func small(_ count: Int, _ mb: Double) -> Node {
            let n = Node(name: "\(Fmt.count(count)) small files", path: "", isDir: false)
            n.bytes = Int64(mb * 1_000_000); n.files = count
            return n
        }
        func dir(_ name: String, in folder: String, _ kids: [Node]) -> Node {
            let n = Node(name: name, path: H(folder.isEmpty ? name : folder + "/" + name), isDir: true)
            n.children = kids
            for k in kids { k.parent = n }
            return n
        }
        let root = Node(name: "home", path: home, isDir: true)
        root.children = [
            dir("Music", in: "", [file("live set 2024.wav", 2140, days: 420, in: "Music"), file("field recordings.zip", 880, days: 35, in: "Music"),
                                  file("stems.aif", 512, days: 610, in: "Music"), small(4210, 318)]),
            dir("Movies", in: "", [file("rehearsal.mov", 3920, days: 12, in: "Movies"), file("screen recording.mp4", 640, days: 500, in: "Movies")]),
            dir("Library", in: "", [file("model.gguf", 4400, days: 60, in: "Library/Application Support"), small(88213, 2260)]),
            dir("Downloads", in: "", [file("installer.dmg", 1250, days: 380, in: "Downloads"), file("manual.pdf", 96, days: 90, in: "Downloads"),
                                      file("photos.zip", 420, days: 800, in: "Downloads"), small(312, 44)]),
            dir("Pictures", in: "", [file("scans.tif", 760, days: 200, in: "Pictures"), small(1904, 610)]),
            dir("Documents", in: "", [file("thesis.pages", 58, days: 30, in: "Documents"), small(2240, 190)]),
            file("backup.tar", 1800, days: 720, in: ""),
            small(64, 12),
        ]
        for k in root.children { k.parent = root }
        DiskScan.sum(root)
        var all: [Node] = []
        func walk(_ n: Node) { if n.isDir { n.children.forEach(walk) } else if !n.path.isEmpty { all.append(n) } }
        walk(root)
        var kinds: [Kind: Int64] = [:]
        for f in all { kinds[Kind.of((f.name as NSString).pathExtension), default: 0] += f.bytes }
        let d = store.disk
        d.root = root; d.current = root
        d.kinds = Kind.allCases.map { ($0, kinds[$0] ?? 0) }.filter { $0.1 > 0 }.sorted { $0.1 > $1.1 }
        d.largest = all.filter { $0.bytes >= 50_000_000 }.sorted { $0.bytes > $1.bytes }
        d.oldBig = d.largest.filter { ($0.accessed ?? .distantFuture) < Date().addingTimeInterval(-365 * day) }
        d.status = "\(Fmt.bytes(root.bytes)) in \(Fmt.count(root.files)) files"

        func dup(_ p: String, _ mb: Double, _ days: Double) -> DupFile {
            DupFile(path: H(p), bytes: Int64(mb * 1_000_000), modified: Date().addingTimeInterval(-days * day))
        }
        let dp = store.dupes
        dp.groups = [
            DupGroup(id: "a", files: [dup("Documents/scores/part one.pdf", 48, 900), dup("Downloads/part one.pdf", 48, 300), dup("Desktop/part one copy.pdf", 48, 20)]),
            DupGroup(id: "b", files: [dup("Documents/samples/kick 01.wav", 12.4, 700), dup("Downloads/pack/kick 01.wav", 12.4, 40)]),
            DupGroup(id: "c", files: [dup("Desktop/poster final.psd", 9.1, 400), dup("Documents/print/poster final.psd", 9.1, 399)]),
        ]
        dp.autoPick(keepOldest: true)
        dp.status = "\(dp.groups.count) sets of duplicates · \(Fmt.bytes(dp.waste)) could be freed"

        store.tune.log = [
            (Date(), "verify startup disk", "Started file system verification on disk3s1 (Macintosh HD)\nVerifying file system\nThe volume /dev/rdisk3s1 appears to be OK\nFinished file system verification on disk3s1 (Macintosh HD)"),
            (Date().addingTimeInterval(-day), "reset quick look", "qlmanage: resetting quicklookd"),
        ]
    }
}

/// the parts of the look on one sheet, with the states a still picture cannot reach (under the pointer, chosen, off)
struct Specimen: View {
    @Environment(\.theme) var t
    var body: some View {
        HStack(alignment: .top, spacing: 0) {
            VStack(alignment: .leading, spacing: 0) {
                Cap(label: "rows").capPad()
                Row(label: "a row", value: "value") {}
                Row(label: "under the pointer", value: "value", action: {}, hover: true)
                Row(label: "the chosen one", value: "3", on: true) {}
                Row(label: "not now", value: "off", disabled: true) {}
                Stat(label: "found", value: "4.99 gb", sub: "in 467 items", meter: 0.42, size: 30)
                Cap(label: "progress").capPad()
                Cells(value: 0.42).padding(.horizontal, 12)
            }
            .frame(width: 260).frame(maxHeight: .infinity, alignment: .top).background(t.a)
            VStack(alignment: .leading, spacing: 14) {
                Cap(label: "tabs, words, boxes, tags", trailing: "specimen", rule: true)
                Tabs(items: [(0, "folders"), (1, "largest"), (2, "types")], selection: .constant(1))
                HStack(spacing: 4) {
                    Mini(text: "run") {}
                    Mini(text: "remove", action: {}, hover: true)
                    Mini(text: "not now", disabled: true) {}
                    Box(on: .constant(true)); Box(on: .constant(false)); Box(on: .constant(false), mixed: true)
                    Tag(text: "password")
                    Swatch(color: Color(hex: Kind.audio.hex)); Swatch(color: Color(hex: Kind.video.hex))
                    Text("program missing").font(.mono(10)).foregroundStyle(Theme.red)
                }
                Cap(label: "board", rule: true)
                ForEach(0..<3, id: \.self) { i in
                    HStack(spacing: 18) {
                        Text(["system", "developer", "apps"][i]).font(.mono(20)).frame(width: 150, alignment: .leading)
                        Meter(value: [0.2, 1, 0.05][i])
                        Text(["797 mb", "4.02 gb", "170 mb"][i]).font(.mono(20)).frame(width: 120, alignment: .trailing)
                    }
                }
                Hint(text: "a sentence of explanation, in the small mono of labels.")
                Text("a headline").font(.sans(27)).tracking(-0.4)
                Text("12.4 gb").font(.monoLight(44))
                Text(Flap.frame("found 4.99 gb in 467 items", age: 0.3)).font(.mono(12)).foregroundStyle(t.dimInk)
                Spacer()
            }
            .padding(14)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading).background(t.b)
            VStack(alignment: .leading, spacing: 8) {
                Cap(label: "deepest field")
                Field(placeholder: "filter", text: .constant(""))
                Text("where the work happens").font(.mono(12))
            }
            .padding(14)
            .frame(width: 260).frame(maxHeight: .infinity, alignment: .top).background(t.c)
        }
        .foregroundStyle(t.ink)
        .padding(.top, 28)
        .background(Theme.head)
    }
}
