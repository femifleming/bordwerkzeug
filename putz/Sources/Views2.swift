// disk, duplicates, leftovers, tune, settings
import SwiftUI
import AppKit

// MARK: - dk4 disk

struct DiskView: View {
    @EnvironmentObject var d: DiskScan
    @Environment(\.theme) var t
    @State var tab = 0
    @State var confirm: Node? = nil

    var body: some View {
        HStack(spacing: 0) {
            Side {
                Cap(label: "folder").capPad()
                Text(Fmt.tilde(d.rootPath)).font(.mono(13)).lineLimit(3).truncationMode(.middle)
                    .padding(.horizontal, 12).padding(.bottom, 8)
                Row(label: "choose", value: "…") { if let p = pickFolder(d.rootPath) { d.rootPath = p } }
                Row(label: "whole disk", value: "/") { d.rootPath = "/" }
                Row(label: d.busy ? "scanning…" : "scan", value: d.busy ? Fmt.count(d.scannedFiles) : "", disabled: d.busy) { Task { await d.scan() } }
                if d.busy { Row(label: "stop", value: "×") { d.cancel() } }
                if let r = d.root, !d.busy {
                    Stat(label: "scanned", value: Fmt.bytes(r.bytes), sub: "\(Fmt.count(r.files)) files", size: 30)
                }
            }
            VStack(alignment: .leading, spacing: 0) {
                HStack {
                    Tabs(items: [(0, "folders"), (1, "largest"), (2, "old & large"), (3, "types")], selection: $tab)
                    Spacer()
                }
                .padding(.horizontal, 10).padding(.top, 10).padding(.bottom, 6)
                if d.busy {
                    Empty(text: "\(Fmt.count(d.scannedFiles)) files so far")
                } else if d.root != nil {
                    Group {
                        switch tab {
                        case 0: folders
                        case 1: fileList(d.largest, note: "files over 50 mb")
                        case 2: fileList(d.oldBig, note: "over 50 mb, not opened for a year")
                        default: types
                        }
                    }
                    .padding(.horizontal, 14)
                } else {
                    Empty(text: "scans with sizes on disk; files under 1 mb are summed per folder. scanning / needs full disk access to see everything.")
                }
            }
        }
        .alert("move \(confirm?.name ?? "") to the bin?", isPresented: Binding(get: { confirm != nil }, set: { if !$0 { confirm = nil } })) {
            Button("move to bin", role: .destructive) { if let n = confirm { d.trash(n) } }
            Button("cancel", role: .cancel) {}
        } message: { Text("\(Fmt.bytes(confirm?.bytes ?? 0)) · \(Fmt.tilde(confirm?.path ?? ""))") }
    }

    var crumbs: [Node] {
        var l: [Node] = [], n = d.current
        while let x = n { l.insert(x, at: 0); n = x.parent }
        return l
    }

    @ViewBuilder var folders: some View {
        if let cur = d.current {
            HStack(spacing: 0) {
                ForEach(crumbs) { n in
                    if n === cur { Text(n.name.isEmpty ? "/" : n.name).font(.mono(11, medium: true)).padding(.horizontal, 6) }
                    else {
                        Mini(text: n.name.isEmpty ? "/" : n.name) { d.current = n }
                        Text("/").font(.mono(11)).foregroundStyle(t.dim)
                    }
                }
                Spacer()
                Text("\(Fmt.bytes(cur.bytes)) · \(Fmt.count(cur.files)) files").font(.mono(11)).foregroundStyle(t.dimInk)
            }
            .padding(.leading, -6).padding(.top, 4)
            HStack(spacing: 12) {
                Text("name").frame(width: 330, alignment: .leading).padding(.leading, 22)
                Text("share")
                Spacer()
                Text("size").frame(width: 100, alignment: .trailing)
                Text("%").frame(width: 60, alignment: .trailing)
                Spacer().frame(width: 52)
            }
            .font(.mono(10)).foregroundStyle(t.dimInk).padding(.top, 10).padding(.bottom, 2)
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 0) {
                    ForEach(cur.children.prefix(400)) { n in
                        FolderRow(n: n, total: cur.bytes, enter: { if n.isDir && !n.children.isEmpty { d.current = n } },
                                  reveal: { Files.reveal(n.path) }, bin: { confirm = n })
                    }
                }
                .padding(.bottom, 24)
            }
        }
    }

    /// one line of the folder board; a folder that can be opened turns orange under the pointer
    struct FolderRow: View {
        var n: Node
        var total: Int64
        var enter: () -> Void
        var reveal: () -> Void
        var bin: () -> Void
        @Environment(\.theme) var t
        @State private var hover = false
        var body: some View {
            let hot = hover && n.isDir && !n.children.isEmpty
            let share = Double(n.bytes) / Double(max(1, total))
            HStack(spacing: 12) {
                Text(n.isDir ? "+" : " ").font(.mono(14)).frame(width: 10)
                Text(n.name).font(.mono(18)).lineLimit(1).truncationMode(.middle).frame(width: 330, alignment: .leading)
                Meter(value: share, fill: hot ? Theme.onOrange : (n.isDir ? nil : Color(hex: Kind.of((n.name as NSString).pathExtension).hex)))
                Text(Fmt.bytes(n.bytes)).font(.mono(18)).lineLimit(1).frame(width: 100, alignment: .trailing)
                Text(String(format: "%4.1f%%", 100 * share)).font(.mono(12)).foregroundStyle(hot ? Theme.onOrange : t.dimInk).frame(width: 60, alignment: .trailing)
                if !n.path.isEmpty {
                    HStack(spacing: 0) {
                        Mini(text: "↗") { reveal() }
                        Mini(text: "×", size: 12) { bin() }
                    }
                    .frame(width: 52)
                } else { Spacer().frame(width: 52) }
            }
            .foregroundStyle(hot ? Theme.onOrange : t.ink)
            .frame(height: 30)
            .background(hot ? Theme.orange : Color.clear)
            .contentShape(Rectangle())
            .onHover { hover = $0 }
            .onTapGesture { enter() }
        }
    }

    func fileList(_ list: [Node], note: String) -> some View {
        let maxB = list.first?.bytes ?? 1
        return VStack(alignment: .leading, spacing: 0) {
            Cap(label: "\(list.count) \(note)", trailing: Fmt.bytes(list.reduce(0) { $0 + $1.bytes }), rule: true).padding(.top, 6)
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 0) {
                    ForEach(list) { n in
                        HStack(spacing: 12) {
                            Swatch(color: Color(hex: Kind.of((n.name as NSString).pathExtension).hex))
                            VStack(alignment: .leading, spacing: 2) {
                                Text(n.name).font(.mono(14)).lineLimit(1).truncationMode(.middle)
                                Text(Fmt.tilde((n.path as NSString).deletingLastPathComponent)).font(.mono(10)).foregroundStyle(t.dimInk).lineLimit(1).truncationMode(.middle)
                            }.frame(width: 380, alignment: .leading)
                            Meter(value: Double(n.bytes) / Double(max(1, maxB)))
                            Text(Fmt.ago(n.accessed ?? n.modified)).font(.mono(11)).foregroundStyle(t.dimInk).frame(width: 76, alignment: .trailing)
                            Text(Fmt.bytes(n.bytes)).font(.mono(14)).frame(width: 84, alignment: .trailing)
                            HStack(spacing: 0) {
                                Mini(text: "↗") { Files.reveal(n.path) }
                                Mini(text: "×", size: 12) { confirm = n }
                            }
                        }
                        .frame(height: 40)
                        .overlay(alignment: .bottom) { Rectangle().fill(t.rule).frame(height: 1) }
                    }
                }
                .padding(.bottom, 24)
            }
        }
    }

    var types: some View {
        let total = max(1, d.kinds.reduce(0) { $0 + $1.1 })
        return VStack(alignment: .leading, spacing: 0) {
            // one strip, the whole scan
            GeometryReader { g in
                HStack(spacing: 2) {
                    ForEach(d.kinds, id: \.0) { k, b in
                        Rectangle().fill(Color(hex: k.hex)).frame(width: max(2, g.size.width * CGFloat(b) / CGFloat(total) - 2))
                    }
                }
            }
            .frame(height: 26).padding(.top, 8).padding(.bottom, 14)
            ForEach(d.kinds, id: \.0) { k, b in
                HStack(spacing: 14) {
                    Swatch(color: Color(hex: k.hex))
                    Text(k.rawValue).font(.mono(18)).frame(width: 150, alignment: .leading)
                    Meter(value: Double(b) / Double(d.kinds.first?.1 ?? 1), fill: Color(hex: k.hex))
                    Text(Fmt.bytes(b)).font(.mono(18)).frame(width: 110, alignment: .trailing)
                    Text(String(format: "%.1f%%", 100 * Double(b) / Double(total))).font(.mono(12)).foregroundStyle(t.dimInk).frame(width: 60, alignment: .trailing)
                }
                .frame(height: 30)
            }
            Spacer()
        }
    }
}

// MARK: - dp5 duplicates

struct DupesView: View {
    @EnvironmentObject var d: Duplicates
    @Environment(\.theme) var t
    @State var minIdx = 1
    @State var confirm = false
    let mins: [Double] = [0.1, 1, 10, 100]

    var body: some View {
        HStack(spacing: 0) {
            Side {
                Row(label: d.busy ? "searching…" : "search", value: "sha-256", disabled: d.busy) { Task { await d.scan() } }
                if d.busy { Row(label: "stop", value: "×") { d.cancel() } }
                if !d.stage.isEmpty { Hint(text: d.stage).padding(.horizontal, 12).padding(.top, 6) }
                Cap(label: "look in").capPad()
                ForEach(d.folders, id: \.self) { f in
                    HStack(spacing: 0) {
                        Text(Fmt.tilde(f)).font(.mono(12)).lineLimit(1).truncationMode(.middle)
                        Spacer(minLength: 4)
                        Mini(text: "×", size: 12) { d.folders.removeAll { $0 == f } }
                    }
                    .padding(.leading, 12).padding(.trailing, 6).frame(height: 26)
                }
                Row(label: "add folder", value: "+") { if let p = pickFolder(), !d.folders.contains(p) { d.folders.append(p) } }
                Cap(label: "smallest file").capPad()
                Tabs(items: [(0, "100 kb"), (1, "1 mb"), (2, "10 mb"), (3, "100 mb")], selection: $minIdx, pad: 8)
                    .padding(.horizontal, 10)
                    .onChange(of: minIdx) { _, v in d.minMB = mins[v] }
                if !d.groups.isEmpty {
                    Cap(label: "tick all but").capPad()
                    Row(label: "the oldest") { d.autoPick(keepOldest: true) }
                    Row(label: "the newest") { d.autoPick(keepOldest: false) }
                    Row(label: "the one in…") { if let f = pickFolder() { d.autoPickKeep(inFolder: f) } }
                    Stat(label: "ticked", value: Fmt.bytes(d.pickedBytes), size: 30).padding(.bottom, 8)
                    Row(label: "move \(Fmt.bytes(d.pickedBytes)) to bin", value: "→ bin", disabled: d.busy || d.pickedBytes == 0) { confirm = true }
                }
            }
            if d.groups.isEmpty {
                Empty(text: d.busy ? (d.stage.isEmpty ? "searching…" : d.stage) : d.status)
            } else {
                ScrollView {
                    LazyVStack(alignment: .leading, spacing: 0) {
                        ForEach($d.groups) { $g in
                            VStack(alignment: .leading, spacing: 0) {
                                Cap(label: "\(g.files.count) × \(Fmt.bytes(g.bytes))", trailing: "\(Fmt.bytes(g.waste)) extra", rule: true)
                                    .padding(.top, 14).padding(.bottom, 2)
                                ForEach($g.files) { $f in
                                    HStack(spacing: 6) {
                                        Box(on: $f.picked)
                                        Text(Fmt.tilde(f.path)).font(.mono(12)).lineLimit(1).truncationMode(.middle)
                                        Spacer()
                                        Text(Fmt.date(f.modified)).font(.mono(11)).foregroundStyle(t.dimInk)
                                        Mini(text: "↗") { Files.reveal(f.path) }
                                    }
                                    .frame(height: 24)
                                }
                            }
                        }
                    }
                    .padding(.horizontal, 14).padding(.bottom, 24)
                }
            }
        }
        .alert("move \(d.groups.flatMap(\.files).filter(\.picked).count) copies to the bin?", isPresented: $confirm) {
            Button("move", role: .destructive) { Task { await d.trashPicked() } }
            Button("cancel", role: .cancel) {}
        } message: { Text("one copy of every file is always kept.") }
    }
}

// MARK: - or6 leftovers

struct LeftoversView: View {
    @EnvironmentObject var o: Orphans
    @Environment(\.theme) var t
    @State var confirm = false

    var body: some View {
        let ticked = (o.items + o.broken).filter(\.picked).count
        HStack(spacing: 0) {
            Side {
                Row(label: o.busy ? "searching…" : "search", value: o.scanned ? "\(o.items.count + o.broken.count)" : "", disabled: o.busy) { Task { await o.scan() } }
                if o.scanned {
                    Row(label: "tick all") { for i in o.items.indices { o.items[i].picked = true } }
                    Row(label: "tick none") { for i in o.items.indices { o.items[i].picked = false } }
                    Row(label: "move ticked to bin", value: "\(ticked)", disabled: o.busy || ticked == 0) { confirm = true }
                }
                Hint(text: "only folders named like an app id (com.vendor.app) whose app and vendor are both gone are listed. nothing is ticked for you: look before you move.")
                    .padding(.horizontal, 12).padding(.top, 14)
            }
            if o.items.isEmpty && o.broken.isEmpty {
                Empty(text: o.status)
            } else {
                ScrollView {
                    LazyVStack(alignment: .leading, spacing: 0) {
                        if !o.items.isEmpty {
                            Cap(label: "removed apps", trailing: "\(o.items.count)", rule: true).padding(.top, 14)
                            heads
                        }
                        ForEach($o.items) { $it in row($it) }
                        if !o.broken.isEmpty {
                            Cap(label: "broken preference files", trailing: "\(o.broken.count)", rule: true).padding(.top, o.items.isEmpty ? 14 : 22)
                            if o.items.isEmpty { heads }
                        }
                        ForEach($o.broken) { $it in row($it) }
                    }
                    .padding(.horizontal, 14).padding(.bottom, 24)
                }
            }
        }
        .alert("move \((o.items + o.broken).filter(\.picked).count) items to the bin?", isPresented: $confirm) {
            Button("move", role: .destructive) { Task { await o.removePicked() } }
            Button("cancel", role: .cancel) {}
        }
    }

    var heads: some View {
        HStack(spacing: 12) {
            Text("app id").padding(.leading, 26)
            Spacer()
            Text("place").frame(width: 120, alignment: .leading)
            Text("changed").frame(width: 84, alignment: .leading)
            Text("size").frame(width: 96, alignment: .trailing)
            Spacer().frame(width: 24)
        }
        .font(.mono(10)).foregroundStyle(t.dimInk).padding(.top, 8).padding(.bottom, 2)
    }

    func row(_ it: Binding<Orphan>) -> some View {
        let v = it.wrappedValue
        return HStack(spacing: 12) {
            Box(on: it.picked).padding(.trailing, -6)
            Text(v.bundleID).font(.mono(18)).lineLimit(1).truncationMode(.middle)
            Spacer(minLength: 0)
            Text(v.place).font(.mono(12)).foregroundStyle(t.dimInk).lineLimit(1).frame(width: 120, alignment: .leading)
            Text(Fmt.date(v.modified)).font(.mono(12)).foregroundStyle(t.dimInk).frame(width: 84, alignment: .leading)
            Text(v.bytes.map(Fmt.bytes) ?? "?").font(.mono(18)).lineLimit(1).frame(width: 96, alignment: .trailing)
            Mini(text: "↗") { Files.reveal(v.path) }.frame(width: 24)
        }
        .frame(height: 30)
    }
}

// MARK: - mt7 tune

struct TuneView: View {
    @EnvironmentObject var m: Maintenance
    @Environment(\.theme) var t

    var body: some View {
        HStack(spacing: 0) {
            ScrollView {
                VStack(alignment: .leading, spacing: 0) {
                    ForEach(m.tasks) { task in
                        HStack(spacing: 10) {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(task.name).font(.sans(15))
                                Text(task.note).font(.sans(12)).foregroundStyle(t.dimInk).lineLimit(2)
                            }
                            Spacer()
                            if task.admin { Tag(text: "password") }
                            Mini(text: m.running == task.id ? "running…" : "run", disabled: m.running != nil, size: 12) { Task { await m.run(task) } }
                        }
                        .padding(.vertical, 8)
                        Rule1()
                    }
                    if !m.snapshots.isEmpty {
                        Cap(label: "local snapshots", trailing: "\(m.snapshots.count)", rule: true).padding(.top, 18).padding(.bottom, 4)
                        ForEach(m.snapshots, id: \.self) { Text($0).font(.mono(11)).frame(height: 18) }
                    }
                }
                .padding(.horizontal, 14).padding(.top, 6).padding(.bottom, 24)
            }
            .frame(maxWidth: 560)
            VStack(alignment: .leading, spacing: 0) {
                Cap(label: "output", trailing: m.log.isEmpty ? "" : "\(m.log.count)").padding(.horizontal, 14).padding(.top, 14).padding(.bottom, 8)
                ScrollView {
                    VStack(alignment: .leading, spacing: 12) {
                        ForEach(Array(m.log.enumerated()), id: \.offset) { _, e in
                            VStack(alignment: .leading, spacing: 3) {
                                Text("\(Fmt.date(e.0)) · \(e.1)").font(.mono(11, medium: true))
                                Text(e.2).font(.mono(11)).lineSpacing(2).textSelection(.enabled)
                            }
                        }
                    }
                    .padding(.horizontal, 14).padding(.bottom, 20)
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            .background(t.c)
        }
        .task { await m.loadSnapshots() }
    }
}

// MARK: - se8 settings

struct SettingsView: View {
    @ObservedObject var skin = Skin.shared
    @ObservedObject var p = Prefs.shared
    @ObservedObject var history = History.shared
    @EnvironmentObject var cleaner: Cleaner
    @Environment(\.theme) var t
    @State var fda = Access.fullDisk

    var body: some View {
        ScrollView {
            HStack(alignment: .top, spacing: 10) {
                VStack(alignment: .leading, spacing: 0) {
                    Head(text: "removal")
                    SetRow(label: "cleaned files") {
                        Tabs(items: [(false, "erase"), (true, "move to bin")], selection: $p.useTrash)
                    }
                    Hint(text: "caches are safe to erase. uninstalls, duplicates, leftovers and disk always go to the bin.")
                        .padding(.horizontal, 12).padding(.top, 4).padding(.bottom, 8)
                    Stepper1(label: "temp files older than", value: $p.tempAgeDays, range: 1...60, unit: "days")
                    Stepper1(label: "logs older than", value: $p.logAgeDays, range: 0...365, unit: "days", zero: "all")
                    Stepper1(label: "installers older than", value: $p.downloadsAgeDays, range: 0...365, unit: "days", zero: "all")
                    Row(label: "skip apps that are open", value: p.skipRunning ? "on" : "off") { p.skipRunning.toggle() }

                    Head(text: "look").padding(.top, 8)
                    SetRow(label: "appearance") {
                        Tabs(items: [(0, "follow mac"), (1, "light"), (2, "dark")], selection: $p.appearance)
                    }
                    SetRow(label: "theme in all apps") {
                        Picker("", selection: Binding(get: { skin.name }, set: { if $0 != "your own" { skin.choose($0) } })) {
                            Text("putz's own").tag("")
                            ForEach(skin.names, id: \.self) { Text($0).tag($0) }
                            if skin.name == "your own" { Text("your own").tag("your own") }
                        }
                        .labelsHidden().font(.mono(12)).fixedSize()
                    }
                    Row(label: "open a theme file", value: skin.problem) {
                        let o = NSOpenPanel(); o.allowedContentTypes = [.svg]
                        o.begin { if $0 == .OK, let u = o.url { skin.open(u) } }
                    }

                    Head(text: "access").padding(.top, 8)
                    SetRow(label: "full disk access") { Text(fda ? "on" : "off").font(.mono(12)) }
                    Row(label: "open settings", value: "↗") { Access.openSettings() }
                    Row(label: "check") { fda = Access.fullDisk }

                    Head(text: "rules").padding(.top, 8)
                    Row(label: "reset ticks to defaults") { p.ruleState = [:]; cleaner.reloadRules() }
                }
                .frame(maxWidth: .infinity, alignment: .topLeading)

                VStack(alignment: .leading, spacing: 0) {
                    Head(text: "never touch", trailing: "\(p.exclusions.count)")
                    pathList($p.exclusions)
                    Head(text: "include", trailing: "\(p.includes.count)").padding(.top, 8)
                    Hint(text: "cleaned under custom → your folders").padding(.horizontal, 12).padding(.bottom, 4)
                    pathList($p.includes)
                }
                .frame(maxWidth: .infinity, alignment: .topLeading)

                VStack(alignment: .leading, spacing: 0) {
                    Head(text: "help")
                    ForEach(Page.allCases.filter { $0 != .settings }) { Hint(text: "\($0.title): \($0.subtitle)").padding(.horizontal, 12).padding(.bottom, 4) }
                    Hint(text: "looking never removes anything. before anything goes, putz asks.").padding(.horizontal, 12).padding(.vertical, 4)
                    Row(label: "the manual", value: "↗") { NSWorkspace.shared.open(URL(string: "https://github.com/femifleming/bordwerkzeug/blob/main/putz/README.md")!) }
                    Head(text: "history", trailing: Fmt.bytes(history.total)).padding(.top, 8)
                    ForEach(history.records.prefix(40)) { r in
                        HStack(spacing: 10) {
                            Text(Fmt.date(r.date)).font(.mono(11)).foregroundStyle(t.dimInk)
                            Text(r.what).font(.sans(14)).lineLimit(1).truncationMode(.middle)
                            Spacer(minLength: 6)
                            Text(Fmt.bytes(r.bytes)).font(.mono(12))
                        }
                        .padding(.horizontal, 12).frame(height: 28)
                    }
                    Text("putz · local build · \(Stats.os)").font(.mono(10)).foregroundStyle(t.dimInk)
                        .padding(.horizontal, 12).padding(.top, 14)
                }
                .frame(maxWidth: .infinity, alignment: .topLeading)
            }
            .padding(.horizontal, 10).padding(.top, 8).padding(.bottom, 30)
        }
        .background(t.a)
    }

    func pathList(_ list: Binding<[String]>) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            ForEach(list.wrappedValue, id: \.self) { f in
                HStack(spacing: 0) {
                    Text(Fmt.tilde(f)).font(.mono(12)).lineLimit(1).truncationMode(.middle)
                    Spacer(minLength: 4)
                    Mini(text: "×", size: 12) { list.wrappedValue.removeAll { $0 == f } }
                }
                .padding(.leading, 12).padding(.trailing, 6).frame(height: 28)
            }
            Row(label: "add folder", value: "+") {
                if let f = pickFolder(), !list.wrappedValue.contains(f) {
                    if Safety.protectedRoots.contains(f.standardizedPath) && list.wrappedValue != p.exclusions { return }
                    list.wrappedValue.append(f)
                }
            }
        }
    }
}
