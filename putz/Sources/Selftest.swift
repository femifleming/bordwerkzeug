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
