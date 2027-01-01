// drives, backups, security
import SwiftUI
import AppKit

// MARK: - dr8 drives

struct DrivesView: View {
    @EnvironmentObject var d: Drives
    @EnvironmentObject var nav: Nav
    @EnvironmentObject var disk: DiskScan
    @EnvironmentObject var dupes: Duplicates
    @Environment(\.theme) var t
    @State var confirm = false

    var body: some View {
        HStack(spacing: 0) {
            Side {
                Cap(label: "drives").capPad()
                ForEach(d.volumes) { v in
                    Row(label: v.name, value: "\(Fmt.bytes(v.total - v.free)) / \(Fmt.bytes(v.total))", disabled: d.busy, on: d.selected == v.path) {
                        d.selected = v.path; d.groups = []; d.scannedRoot = nil
                    }
                }
                Row(label: "reload", value: "\(d.volumes.count)", disabled: d.busy) { d.load() }
                if let sel = d.selected {
                    Cap(label: "this drive").capPad()
                    Row(label: d.busy ? "looking…" : "find clutter", value: "", disabled: d.busy) { Task { await d.scan() } }
                    if d.busy { Row(label: "stop", value: "×") { d.cancel() } }
                    Row(label: "large and old files", value: "→ disk", disabled: d.busy) { disk.rootPath = sel; nav.page = .disk; Task { await disk.scan() } }
                    Row(label: "duplicates", value: "→", disabled: d.busy) { dupes.folders = [sel]; nav.page = .dupes }
                    if !d.groups.isEmpty {
                        Row(label: "remove ticked", value: Fmt.bytes(d.pickedBytes), disabled: d.busy || d.pickedBytes == 0 && !d.groups.contains { $0.picked && $0.kind.removable }) { confirm = true }
                    }
                }
            }
            VStack(alignment: .leading, spacing: 0) {
                if let sel = d.selected, let v = d.volumes.first(where: { $0.path == sel }) {
                    Head(text: v.name, trailing: [v.format, v.internalDisk ? "internal" : "external", v.timeMachine ? "time machine backups (see backups)" : ""].filter { !$0.isEmpty }.joined(separator: " · "))
                        .padding(.horizontal, 14).padding(.top, 10)
                    if d.groups.isEmpty {
                        Empty(text: d.busy ? "looking through \(v.name)…" : d.scannedRoot == sel ? "no clutter found" :
                              "find clutter lists .DS_Store and ._ files, the drive's bin and spotlight's index. time machine backups are never walked into.")
                    } else {
                        ScrollView {
                            LazyVStack(alignment: .leading, spacing: 0) {
                                ForEach($d.groups) { g in group(g) }
                            }
                            .padding(.horizontal, 14).padding(.bottom, 24)
                        }
                    }
                } else {
                    Empty(text: d.volumes.isEmpty ? "no drives connected. plug one in and press reload." : "pick a drive on the left.")
                }
            }
        }
        .onAppear { d.load() }
        .alert("remove from \((d.scannedRoot ?? "") as NSString).lastPathComponent?", isPresented: $confirm) {
            Button("remove for good", role: .destructive) { Task { await d.removePicked() } }
            Button("cancel", role: .cancel) {}
        } message: {
            Text(d.groups.filter { $0.picked && $0.kind.removable }.map { "\($0.paths.count) × \($0.kind.title) · \(Fmt.bytes($0.bytes))" }.joined(separator: "\n")
                 + "\n\nthese are erased, not moved to the bin. nothing outside this drive is touched.")
        }
    }

    func group(_ g: Binding<ClutterGroup>) -> some View {
        let v = g.wrappedValue
        return VStack(alignment: .leading, spacing: 2) {
            HStack(spacing: 12) {
                if v.kind.removable { Box(on: g.picked).padding(.trailing, -6) } else { Spacer().frame(width: 14) }
                Text(v.kind.title).font(.mono(18)).lineLimit(1)
                Spacer(minLength: 0)
                Text("\(Fmt.count(v.paths.count))").font(.mono(12)).foregroundStyle(t.dimInk).frame(width: 70, alignment: .trailing)
                Text(Fmt.bytes(v.bytes)).font(.mono(18)).frame(width: 100, alignment: .trailing)
                Mini(text: "↗") { if let p = v.paths.first { Files.reveal(p) } }.frame(width: 24)
            }
            Text(v.kind.note).font(.mono(10)).foregroundStyle(t.dimInk).padding(.leading, 26)
        }
        .padding(.vertical, 8)
        .opacity(v.kind.removable ? 1 : 0.6)
        .overlay(alignment: .bottom) { Rectangle().fill(t.rule).frame(height: 1) }
    }
}

// MARK: - bk9 backups

struct BackupsView: View {
    @EnvironmentObject var b: Backups
    @Environment(\.theme) var t
    @State var ask: Int? = nil     // 0 time machine, 1 snapshots, 2 iphone

    var body: some View {
        HStack(spacing: 0) {
            Side {
                Row(label: b.busy ? "working…" : "reload", value: "", disabled: b.busy) { Task { await b.load() } }
                Row(label: "measure backups", value: "tmutil", disabled: b.busy || b.backups.isEmpty) { Task { await b.measure() } }
                Cap(label: "remove").capPad()
                Row(label: "time machine backups", value: "\(b.toDelete.count)", disabled: b.busy || b.toDelete.isEmpty) { ask = 0 }
                Row(label: "local snapshots", value: "\(b.snapshots.filter(\.picked).count)", disabled: b.busy || !b.snapshots.contains(where: \.picked)) { ask = 1 }
                Row(label: "iphone backups → bin", value: "\(b.phones.filter(\.picked).count)", disabled: b.busy || !b.phones.contains(where: \.picked)) { ask = 2 }
                Hint(text: "time machine backups are deleted only with apple's tmutil, never by hand. the newest backup of each mac on each drive always stays.")
                    .padding(.horizontal, 12).padding(.top, 12)
                ForEach(b.notes.prefix(6), id: \.self) { n in
                    Text(n).font(.mono(10)).foregroundStyle(t.dimInk).padding(.horizontal, 12).padding(.top, 6)
                }
            }
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 0) {
                    Cap(label: "time machine", trailing: b.dests.map { $0.name + ($0.mount.isEmpty ? " (not connected)" : "") }.joined(separator: ", "), rule: true).padding(.top, 14)
                    if b.backups.isEmpty { line("no backups listed" + (b.dests.isEmpty ? "" : " · connect the backup drive and reload")) }
                    ForEach($b.backups) { x in
                        let v = x.wrappedValue, newest = b.isNewest(v)
                        row(newest ? .constant(false) : x.picked, Fmt.date(Backups.date(v.stamp)) + " " + String(v.stamp.suffix(6)).chunks,
                            v.label + (newest ? " · newest, always kept" : ""), v.bytes, tickable: !newest)
                    }
                    Cap(label: "local snapshots on this mac", trailing: "\(b.snapshots.count)", rule: true).padding(.top, 20)
                    if b.snapshots.isEmpty { line("none") }
                    ForEach($b.snapshots) { x in row(x.picked, x.wrappedValue.stamp, "shows as purgeable space", nil) }
                    Cap(label: "iphone and ipad backups", trailing: "\(b.phones.count)", rule: true).padding(.top, 20)
                    if b.phones.isEmpty { line("none found") }
                    ForEach($b.phones) { x in
                        let v = x.wrappedValue
                        row(x.picked, v.device, [v.model, Fmt.date(v.date)].filter { !$0.isEmpty }.joined(separator: " · "), v.bytes, reveal: v.path)
                    }
                }
                .padding(.horizontal, 14).padding(.bottom, 24)
            }
        }
        .task { if b.dests.isEmpty && b.backups.isEmpty && !b.busy { await b.load() } }
        .alert(["delete these time machine backups?", "delete these local snapshots?", "move these iphone backups to the bin?"][ask ?? 0],
               isPresented: Binding(get: { ask != nil }, set: { if !$0 { ask = nil } })) {
            Button(ask == 2 ? "move to bin" : "delete", role: .destructive) {
                let a = ask
                Task { if a == 0 { await b.deleteBackups() } else if a == 1 { await b.deleteSnapshots() } else { await b.trashPhones() } }
            }
            Button("cancel", role: .cancel) {}
        } message: { Text(confirmText) }
    }

    var confirmText: String {
        switch ask {
        case 0: return b.toDelete.map { "\($0.label) · \($0.stamp)" }.joined(separator: "\n")
            + "\n\nwith tmutil delete (asks for your password). this can't be undone."
        case 1: return b.snapshots.filter(\.picked).map(\.stamp).joined(separator: "\n") + "\n\nwith tmutil deletelocalsnapshots. this can't be undone."
        default: return b.phones.filter(\.picked).map { "\($0.device) · \(Fmt.date($0.date)) · \(Fmt.bytes($0.bytes ?? 0))" }.joined(separator: "\n")
            + "\n\nthey go to the bin; empty it to free the space."
        }
    }

    func line(_ s: String) -> some View { Text(s).font(.mono(12)).foregroundStyle(t.dimInk).padding(.vertical, 8) }

    func row(_ on: Binding<Bool>, _ name: String, _ sub: String, _ bytes: Int64?, tickable: Bool = true, reveal: String? = nil) -> some View {
        HStack(spacing: 12) {
            if tickable { Box(on: on).padding(.trailing, -6) } else { Text("·").font(.mono(14)).frame(width: 14) }
            VStack(alignment: .leading, spacing: 2) {
                Text(name).font(.mono(16)).lineLimit(1)
                Text(sub).font(.mono(10)).foregroundStyle(t.dimInk).lineLimit(1)
            }
            Spacer(minLength: 0)
            Text(bytes.map(Fmt.bytes) ?? "").font(.mono(16)).frame(width: 100, alignment: .trailing)
            if let reveal { Mini(text: "↗") { Files.reveal(reveal) }.frame(width: 24) } else { Spacer().frame(width: 24) }
        }
        .frame(height: 40)
        .opacity(tickable ? 1 : 0.6)
        .overlay(alignment: .bottom) { Rectangle().fill(t.rule).frame(height: 1) }
    }
}

extension String {
    /// "123456" → "12:34"
    var chunks: String { count == 6 ? "\(prefix(2)):\(dropFirst(2).prefix(2))" : self }
}

// MARK: - sc10 security

struct SecurityView: View {
    @EnvironmentObject var s: Security
    @Environment(\.theme) var t
    @State var tab = 0
    @State var hold: StartItem? = nil
    @State var holdFile: Download? = nil
    @State var link = ""
    @ObservedObject var prefs = Prefs.shared

    var body: some View {
        HStack(spacing: 0) {
            Side {
                Row(label: s.busy ? "checking…" : "check again", value: "", disabled: s.busy) { Task { await s.load() } }
                Row(label: "look at downloads", value: "\(s.downloads.count)", disabled: s.busy) { tab = 1; Task { await s.scanDownloads() } }
                Row(label: "watch while putz is open", value: prefs.watch ? "on" : "off") {
                    prefs.watch.toggle(); s.watch(prefs.watch)
                    if prefs.watch { tab = 3; Notify.allow() }
                }
                Cap(label: "this mac").capPad()
                ForEach(s.checks) { c in
                    SetRow(label: c.name, size: 13) {
                        Text(c.ok == nil ? "?" : c.ok! ? "on" : "off").font(.mono(12, medium: true)).foregroundStyle(c.ok == false ? Theme.red : t.ink)
                    }
                    .help(c.text)
                }
                Hint(text: "putz is not an antivirus. it shows what starts with your mac, who signed it and where downloads came from. it doesn't know malware by sight and it doesn't block anything.")
                    .padding(.horizontal, 12).padding(.top, 14)
                ForEach(s.log.prefix(5), id: \.self) { l in
                    Text(l).font(.mono(10)).foregroundStyle(t.dimInk).padding(.horizontal, 12).padding(.top, 6)
                }
            }
            VStack(alignment: .leading, spacing: 0) {
                HStack {
                    Tabs(items: [(0, "startup"), (1, "downloads"), (2, "put aside \(s.held.count)"), (3, "watch \(s.seen.count)"), (4, "check a link")], selection: $tab)
                    Spacer()
                }
                .padding(.horizontal, 10).padding(.top, 10).padding(.bottom, 6)
                ScrollView {
                    LazyVStack(alignment: .leading, spacing: 0) {
                        switch tab {
                        case 0: ForEach(s.starts) { startRow($0) }
                        case 1:
                            if s.downloads.isEmpty { Text(s.busy ? "looking…" : "press look at downloads").font(.mono(12)).foregroundStyle(t.dimInk).padding(.vertical, 10) }
                            ForEach(s.downloads) { downloadRow($0) }
                        case 3:
                            if s.seen.isEmpty { note(prefs.watch ? "watching downloads and the folders things start from. nothing new yet." : "the watch is off. switched on, it tells you when an app, installer or script lands in downloads, or something new wants to start with your mac. it runs while putz is open and only reports.") }
                            ForEach(s.seen) { seenRow($0) }
                        case 4: linkPage
                        default:
                            if s.held.isEmpty { Text("nothing put aside. what you put aside is kept in putz's folder with a note of where it was, so you can restore it.").font(.mono(12)).foregroundStyle(t.dimInk).padding(.vertical, 10) }
                            ForEach(s.held) { h in
                                HStack(spacing: 12) {
                                    VStack(alignment: .leading, spacing: 2) {
                                        Text(h.label).font(.mono(14)).lineLimit(1)
                                        Text(Fmt.tilde(h.original) + " · " + Fmt.date(h.date)).font(.mono(10)).foregroundStyle(t.dimInk).lineLimit(1).truncationMode(.middle)
                                    }
                                    Spacer()
                                    Mini(text: "restore", disabled: s.busy) { Task { await s.restore(h) } }
                                    Mini(text: "↗") { Files.reveal(h.stored) }
                                }
                                .frame(height: 40)
                                .overlay(alignment: .bottom) { Rectangle().fill(t.rule).frame(height: 1) }
                            }
                        }
                    }
                    .padding(.horizontal, 14).padding(.bottom, 24)
                }
            }
        }
        .task { if s.checks.isEmpty && !s.busy { await s.load() } }
        .alert("put \(hold?.item.label ?? "") aside?", isPresented: Binding(get: { hold != nil }, set: { if !$0 { hold = nil } })) {
            Button("put aside") { if let h = hold { Task { await s.hold(h) } } }
            Button("cancel", role: .cancel) {}
        } message: { Text("it's unloaded and its file moved to putz's quarantine folder. nothing is deleted; restore brings it back.") }
        .background(Color.clear.alert("put \((holdFile?.path as NSString?)?.lastPathComponent ?? "") aside?", isPresented: Binding(get: { holdFile != nil }, set: { if !$0 { holdFile = nil } })) {
            Button("put aside") { if let h = holdFile { Task { await s.hold(h) } } }
            Button("cancel", role: .cancel) {}
        } message: { Text("it's moved out of downloads into putz's quarantine folder, under a name that doesn't open. nothing is deleted; restore brings it back.") })
    }

    func note(_ text: String) -> some View {
        Text(text).font(.mono(12)).foregroundStyle(t.dimInk).fixedSize(horizontal: false, vertical: true).padding(.vertical, 10)
    }

    @ViewBuilder var linkPage: some View {
        note("paste a link. putz reads how it is written, on this mac: it doesn't open it, look it up or send it anywhere.")
        Field(placeholder: "https://", text: $link)
        if !link.trimmingCharacters(in: .whitespaces).isEmpty {
            if let v = Links.check(link, list: s.badSites) {
                if !v.host.isEmpty { Text(v.host).font(.mono(18)).lineLimit(1).truncationMode(.head).padding(.top, 14).padding(.bottom, 4) }
                ForEach(v.notes, id: \.self) { n in
                    HStack(spacing: 10) {
                        Rectangle().fill(v.listed && n == v.notes.first ? Theme.red : Theme.orange).frame(width: 3, height: 18)
                        Text(n).font(.mono(12))
                    }
                    .padding(.vertical, 5)
                }
                if v.notes.isEmpty { note("nothing odd in how it is written. that doesn't prove the site is safe.") }
            } else { note("that isn't a link to a site") }
        }
        Cap(label: "bad sites", trailing: "\(s.badSites.count)", rule: true).padding(.top, 24)
        note("optional: a list of sites to warn about, one per line or in the form of a hosts file, as block lists are published. downloads that came from a site on it are marked too.")
        Row(label: "open a list", value: "…") {
            let o = NSOpenPanel(); o.allowedContentTypes = [.text, .data]
            o.begin {
                guard $0 == .OK, let u = o.url else { return }
                let n = Links.use(u)
                if n > 0 { s.badSites = Links.load() }
                s.log.insert(n > 0 ? "\(n) sites on the list" : "no sites found in that file", at: 0)
            }
        }
    }

    func seenRow(_ x: Seen) -> some View {
        HStack(spacing: 10) {
            Rectangle().fill(x.ok ? t.rule : Theme.orange).frame(width: 3, height: 26)
            VStack(alignment: .leading, spacing: 2) {
                Text((x.path as NSString).lastPathComponent).font(.mono(13)).lineLimit(1)
                Text(Fmt.tilde(x.path)).font(.mono(10)).foregroundStyle(t.dimInk).lineLimit(1).truncationMode(.middle)
            }
            Spacer()
            Text(x.text).font(.mono(10)).foregroundStyle(x.ok ? t.ink : Theme.red).lineLimit(1).frame(maxWidth: 320, alignment: .trailing)
            Text(x.date, style: .time).font(.mono(10)).foregroundStyle(t.dimInk)
            Mini(text: "↗") { Files.reveal(x.path) }
        }
        .frame(height: 40)
        .overlay(alignment: .bottom) { Rectangle().fill(t.rule).frame(height: 1) }
    }

    func startRow(_ x: StartItem) -> some View {
        let warn = !x.flags.isEmpty
        return HStack(spacing: 10) {
            Rectangle().fill(warn ? Theme.orange : t.rule).frame(width: 3, height: 26)
            VStack(alignment: .leading, spacing: 2) {
                Text(x.item.label).font(.mono(13)).lineLimit(1)
                Text(Fmt.tilde(x.item.program)).font(.mono(10)).foregroundStyle(t.dimInk).lineLimit(1).truncationMode(.middle)
            }
            Spacer()
            Text(x.item.domain.rawValue).font(.mono(10)).foregroundStyle(t.dimInk).lineLimit(1).fixedSize()
            Text(x.sign.trusted ? x.sign.signer : "").font(.mono(10)).lineLimit(1).frame(maxWidth: 200, alignment: .trailing)
            if warn { Text(x.flags.joined(separator: " · ")).font(.mono(10)).foregroundStyle(Theme.red).lineLimit(1).fixedSize() }
            HStack(spacing: 0) {
                if x.item.domain != .login { Mini(text: "put aside", disabled: s.busy) { hold = x } }
                if !x.item.path.isEmpty { Mini(text: "↗") { Files.reveal(x.item.path) } }
            }
        }
        .frame(height: 40)
        .overlay(alignment: .bottom) { Rectangle().fill(t.rule).frame(height: 1) }
    }

    func downloadRow(_ x: Download) -> some View {
        HStack(spacing: 10) {
            Rectangle().fill(x.ok ? t.rule : Theme.orange).frame(width: 3, height: 26)
            VStack(alignment: .leading, spacing: 2) {
                Text((x.path as NSString).lastPathComponent).font(.mono(13)).lineLimit(1)
                Text(([x.agent.isEmpty ? nil : "via \(x.agent)"] + x.from.prefix(1).map { Optional($0) }).compactMap { $0 }.joined(separator: " · ")
                     .ifEmpty(x.quarantined ? "quarantined, origin unknown" : "no quarantine flag"))
                    .font(.mono(10)).foregroundStyle(t.dimInk).lineLimit(1).truncationMode(.middle)
            }
            Spacer()
            Text(x.verdict).font(.mono(10)).foregroundStyle(x.ok ? t.ink : Theme.red).lineLimit(1).frame(maxWidth: 320, alignment: .trailing)
            Mini(text: "put aside", disabled: s.busy) { holdFile = x }
            Mini(text: "↗") { Files.reveal(x.path) }
        }
        .frame(height: 40)
        .overlay(alignment: .bottom) { Rectangle().fill(t.rule).frame(height: 1) }
    }
}

extension String { func ifEmpty(_ s: String) -> String { isEmpty ? s : self } }
