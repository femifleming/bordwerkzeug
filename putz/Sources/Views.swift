// the pages: a side column of rows on the main field, a board or list on the second field
import SwiftUI
import AppKit
import UniformTypeIdentifiers

// MARK: - shared bits

/// the side column (field A): actions as rows, then figures and options
struct Side<C: View>: View {
    @ViewBuilder var content: C
    @Environment(\.theme) var t
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 0) { content }
                .padding(.top, 8).padding(.bottom, 20)
                .frame(maxWidth: .infinity, alignment: .leading)
        }
        .frame(width: 260)
        .frame(maxHeight: .infinity)
        .background(t.a)
    }
}

extension View {
    /// a label as it sits in a column of rows
    func capPad() -> some View { padding(.horizontal, 12).padding(.top, 14).padding(.bottom, 4) }
}

/// a figure: small label, big mono number, an optional thin meter, a line of detail
struct Stat: View {
    var label: String
    var value: String
    var sub: String = ""
    var meter: Double? = nil
    var size: CGFloat = 24
    var live = false             // a read-out that keeps changing: no flap
    @Environment(\.theme) var t
    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Cap(label: label).padding(.top, 14).padding(.bottom, 2)
            Group { if live { Text(value) } else { Flap(text: value) } }
                .font(.monoLight(size)).lineLimit(1).minimumScaleFactor(0.6)
            if let meter { Meter(value: meter).padding(.top, 6) }
            if !sub.isEmpty {
                Text(sub).font(.mono(10)).foregroundStyle(t.dimInk).lineLimit(2).padding(.top, 6)
            }
        }
        .padding(.horizontal, 12)
    }
}

/// what an empty board says
struct Empty: View {
    var text: String
    @Environment(\.theme) var t
    var body: some View {
        Text(text).font(.mono(18)).lineSpacing(6).foregroundStyle(t.dim).multilineTextAlignment(.center)
            .frame(maxWidth: 560).padding(30)
            .frame(maxWidth: .infinity, maxHeight: .infinity)
    }
}

struct Field: View {
    var placeholder: String
    @Binding var text: String
    @Environment(\.theme) var t
    @FocusState private var focused: Bool
    var body: some View {
        TextField("", text: $text, prompt: Text(placeholder).foregroundColor(t.dim))
            .textFieldStyle(.plain).font(.mono(12)).foregroundStyle(t.ink)
            .focused($focused)
            .onChange(of: focused) { on in      // the window's one text editor: selection and caret in the theme's colour
                guard on else { return }
                DispatchQueue.main.async {
                    guard let e = NSApp.keyWindow?.firstResponder as? NSTextView else { return }
                    e.selectedTextAttributes = [.backgroundColor: NSColor(Theme.orange), .foregroundColor: NSColor(Theme.onOrange)]
                    e.insertionPointColor = NSColor(Theme.orange)
                }
            }
            .padding(.horizontal, 8).frame(height: 26)
            .background(t.c)
            .overlay { if focused { Rectangle().strokeBorder(Theme.orange, lineWidth: 1) } }
    }
}

struct Stepper1: View {
    var label: String
    @Binding var value: Int
    var range: ClosedRange<Int>
    var unit: String
    var zero: String? = nil
    @Environment(\.theme) var t
    var body: some View {
        SetRow(label: label) {
            HStack(spacing: 0) {
                Mini(text: "‹", size: 13) { value = max(range.lowerBound, value - 1) }
                Text(value == 0 && zero != nil ? zero! : "\(value) \(unit)").font(.mono(12)).frame(width: 74)
                Mini(text: "›", size: 13) { value = min(range.upperBound, value + 1) }
            }
        }
    }
}

func pickFolder(_ start: String? = nil) -> String? {
    let p = NSOpenPanel()
    p.canChooseDirectories = true; p.canChooseFiles = false; p.allowsMultipleSelection = false
    if let s = start { p.directoryURL = URL(fileURLWithPath: s) }
    return p.runModal() == .OK ? p.url?.path : nil
}

struct AppIcon: View {
    var path: String
    var body: some View {
        Image(nsImage: NSWorkspace.shared.icon(forFile: path)).resizable().frame(width: 18, height: 18)
    }
}

// MARK: - hc0 health

struct HealthView: View {
    @EnvironmentObject var cleaner: Cleaner
    @EnvironmentObject var startup: Startup
    @EnvironmentObject var nav: Nav
    @ObservedObject var history = History.shared
    @Environment(\.theme) var t
    @State var disk = Stats.disk()
    @State var mem = Stats.memory()
    @State var fda = Access.fullDisk
    let timer = Timer.publish(every: 3, on: .main, in: .common).autoconnect()

    var body: some View {
        HStack(spacing: 0) {
            Side {
                Row(label: cleaner.busy ? "checking…" : "run health check",
                    value: "\(cleaner.rules.filter(cleaner.isOn).count) rules", disabled: cleaner.busy) {
                    Task { await cleaner.analyse(); await startup.load() }
                }
                if cleaner.analysed { Row(label: "clean \(Fmt.bytes(cleaner.totalFound))", value: "→ cl1") { nav.page = .clean } }
                Stat(label: "startup disk", value: "\(Fmt.bytes(disk.free)) free",
                     sub: "of \(Fmt.bytes(disk.total)) · \(Fmt.bytes(max(0, disk.important - disk.free))) purgeable",
                     meter: 1 - Double(disk.free) / Double(max(1, disk.total)), live: true)
                Stat(label: "memory", value: "\(Fmt.bytes(mem.used)) in use",
                     sub: "of \(Fmt.bytes(mem.total)) · \(Fmt.bytes(mem.compressed)) compressed",
                     meter: Double(mem.used) / Double(max(1, mem.total)), live: true)
                Stat(label: "up", value: Stats.uptime, sub: "\(Stats.model) · \(Stats.os)", live: true)
                if !fda {
                    Cap(label: "access").capPad()
                    Hint(text: "full disk access is off — putz can't see the bin, safari or mail. turn it on for putz in privacy & security.")
                        .padding(.horizontal, 12).padding(.bottom, 6)
                    Row(label: "open settings", value: "↗") { Access.openSettings() }
                    Row(label: "check again", value: "off") { fda = Access.fullDisk }
                }
            }
            if !cleaner.analysed && history.records.isEmpty {
                Empty(text: cleaner.busy ? cleaner.status : Page.health.subtitle)
            } else {
                ScrollView {
                    VStack(alignment: .leading, spacing: 0) {
                        if cleaner.analysed { findings }
                        past
                    }
                    .padding(.horizontal, 14).padding(.top, 14).padding(.bottom, 24)
                }
            }
        }
        .onReceive(timer) { _ in disk = Stats.disk(); mem = Stats.memory() }
    }

    var findings: some View {
        let groups = RuleGroup.allCases.map { g -> (RuleGroup, Int64) in
            (g, cleaner.rules.filter { $0.group == g && cleaner.isOn($0) }.reduce(0) { $0 + (cleaner.results[$1.id]?.bytes ?? 0) })
        }.filter { $0.1 > 0 }
        let maxB = groups.map(\.1).max() ?? 1
        let skipped = cleaner.rules.compactMap { r in cleaner.results[r.id]?.skipped.map { (r.name, $0) } }
        let missing = startup.items.filter(\.vendorMissing)
        return VStack(alignment: .leading, spacing: 0) {
            Cap(label: "found", trailing: Fmt.bytes(cleaner.totalFound)).padding(.bottom, 6)
            ForEach(groups, id: \.0) { g, b in
                HStack(spacing: 18) {
                    Text(g.rawValue).font(.mono(20)).frame(width: 150, alignment: .leading)
                    Meter(value: Double(b) / Double(maxB))
                    Text(Fmt.bytes(b)).font(.mono(20)).frame(width: 120, alignment: .trailing)
                }
                .frame(height: 32)
            }
            if !skipped.isEmpty || !missing.isEmpty || Double(disk.free) / Double(max(1, disk.total)) < 0.1 {
                Cap(label: "worth a look", rule: true).padding(.top, 22).padding(.bottom, 4)
                if Double(disk.free) / Double(max(1, disk.total)) < 0.1 {
                    note("less than 10% of the disk is free — the disk page shows where it went", go: .disk)
                }
                ForEach(skipped.prefix(6), id: \.0) { n, why in note("\(n): \(why)", go: .clean) }
                if !missing.isEmpty { note("\(missing.count) startup items point at programs that are gone", go: .startup) }
            }
            Spacer().frame(height: 22)
        }
    }

    func note(_ s: String, go: Page) -> some View {
        HStack {
            Text(s).font(.mono(12)).lineLimit(1).truncationMode(.middle)
            Spacer()
            Mini(text: "→ \(go.code)") { nav.page = go }
        }
        .frame(height: 26)
    }

    var past: some View {
        VStack(alignment: .leading, spacing: 0) {
            Cap(label: "history", trailing: "\(Fmt.bytes(history.total)) freed in \(history.records.count) runs", rule: true)
            HStack(spacing: 14) {
                Text("date").frame(width: 124, alignment: .leading)
                Text("what")
                Spacer()
                Text("items").frame(width: 110, alignment: .trailing)
                Text("freed").frame(width: 110, alignment: .trailing)
            }
            .font(.mono(10)).foregroundStyle(t.dimInk).padding(.top, 8).padding(.bottom, 2)
            ForEach(history.records.prefix(8)) { r in
                HStack(spacing: 14) {
                    Text(Fmt.date(r.date)).foregroundStyle(t.dimInk).frame(width: 124, alignment: .leading)
                    Text(r.what).lineLimit(1).truncationMode(.middle)
                    Spacer()
                    Text("\(Fmt.count(r.items))").foregroundStyle(t.dimInk).frame(width: 110, alignment: .trailing)
                    Text(Fmt.bytes(r.bytes)).frame(width: 110, alignment: .trailing)
                }
                .font(.mono(18)).frame(height: 30)
            }
        }
    }
}

// MARK: - cl1 clean

struct CleanView: View {
    @EnvironmentObject var c: Cleaner
    @ObservedObject var prefs = Prefs.shared
    @Environment(\.theme) var t
    @State var open: Set<String> = []
    @State var confirm = false

    var body: some View {
        HStack(spacing: 0) {
            Side {
                Row(label: "analyse", value: "\(c.rules.filter(c.isOn).count) rules", disabled: c.busy) { Task { await c.analyse() } }
                Row(label: c.analysed ? "clean \(Fmt.bytes(c.totalFound))" : "clean", value: prefs.useTrash ? "→ bin" : "→ erased",
                    disabled: c.busy) { confirm = true }
                if c.busy {
                    Row(label: "stop", value: "×") { c.cancel() }
                    Cells(value: c.progress).padding(.horizontal, 12).padding(.top, 12)
                    Hint(text: c.status).padding(.horizontal, 12).padding(.top, 8)
                }
                if c.analysed { Stat(label: "found", value: Fmt.bytes(c.totalFound), size: 30) }
                if !c.failures.isEmpty && !c.busy {
                    Cap(label: "not removed").capPad()
                    Text(c.failures.prefix(3).joined(separator: "\n")).font(.mono(10)).foregroundStyle(t.dimInk).lineLimit(3)
                        .padding(.horizontal, 12)
                }
            }
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 0, pinnedViews: []) {
                    ForEach(RuleGroup.allCases, id: \.self) { g in
                        let rules = c.rules.filter { $0.group == g }
                        if !rules.isEmpty { groupView(g, rules) }
                    }
                }
                .padding(.horizontal, 14).padding(.bottom, 24)
            }
        }
        .alert(prefs.useTrash ? "move the found items to the bin?" : "erase the found items?", isPresented: $confirm) {
            Button("clean", role: .destructive) { Task { await c.clean() } }
            Button("cancel", role: .cancel) {}
        } message: {
            Text(c.analysed ? "\(Fmt.bytes(c.totalFound)) from the ticked rules. erased files don't go to the bin (settings → removal)."
                            : "putz will analyse the ticked rules, then clean them.")
        }
    }

    func groupView(_ g: RuleGroup, _ rules: [Rule]) -> some View {
        let onCount = rules.filter(c.isOn).count
        let bytes = rules.filter(c.isOn).reduce(0) { $0 + (c.results[$1.id]?.bytes ?? 0) }
        return VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 8) {
                Box(on: Binding(get: { onCount == rules.count }, set: { c.setGroup(g, $0) }), mixed: onCount > 0)
                Text(g.rawValue).font(.sans(17, medium: true))
                Spacer()
                Text(c.analysed ? Fmt.bytes(bytes) : "\(onCount) / \(rules.count)").font(.mono(12)).foregroundStyle(t.dimInk)
            }
            .padding(.top, 14).padding(.bottom, 5)
            Rule1()
            ForEach(rules) { r in ruleRow(r) }
        }
    }

    func ruleRow(_ r: Rule) -> some View {
        let res = c.results[r.id]
        let isOpen = open.contains(r.id)
        let maxB = max(1, c.rules.compactMap { c.results[$0.id]?.bytes }.max() ?? 1)
        return VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 8) {
                Box(on: Binding(get: { c.isOn(r) }, set: { c.set(r, $0) }))
                Text(r.name).font(.sans(14)).lineLimit(1).frame(width: 230, alignment: .leading)
                    .contentShape(Rectangle())
                    .onTapGesture { if res?.items.isEmpty == false { if isOpen { open.remove(r.id) } else { open.insert(r.id) } } }
                Text(r.note + (r.needsFullDisk ? " · full disk access" : "") + (r.how == .trash ? " · to bin" : ""))
                    .font(.sans(12)).foregroundStyle(t.dimInk).lineLimit(1)
                Spacer(minLength: 8)
                if let s = res?.skipped { Text(s).font(.mono(11)).foregroundStyle(t.dimInk).lineLimit(1) }
                else if let res {
                    Meter(value: Double(res.bytes) / Double(maxB)).frame(width: 90)
                    Text(res.items.first?.kind == "sql" ? res.items.first!.label : Fmt.bytes(res.bytes))
                        .font(.mono(12)).lineLimit(1).frame(width: 84, alignment: .trailing)
                    Text(res.items.isEmpty ? "" : (isOpen ? "-" : "+")).font(.mono(12)).frame(width: 16, height: 20)
                        .contentShape(Rectangle())
                        .onTapGesture { if isOpen { open.remove(r.id) } else { open.insert(r.id) } }
                }
            }
            .frame(height: 28)
            .opacity(c.isOn(r) ? 1 : 0.45)
            if isOpen, let res { items(res) }
        }
    }

    func items(_ res: RuleResult) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            ForEach(res.items.prefix(300)) { f in
                HStack(spacing: 6) {
                    Box(on: Binding(get: { !c.unpicked.contains(f.id) },
                                    set: { if $0 { c.unpicked.remove(f.id) } else { c.unpicked.insert(f.id) } }))
                    Text(f.kind == "cmd" ? "runs a command" : Fmt.tilde(f.path)).font(.mono(11)).lineLimit(1).truncationMode(.middle)
                    Spacer()
                    Text(f.kind == "sql" ? f.label : Fmt.bytes(f.bytes)).font(.mono(11)).foregroundStyle(t.dimInk)
                    if f.kind == "path" { Mini(text: "↗") { Files.reveal(f.path) } }
                }
                .frame(height: 22)
            }
            if res.items.count > 300 { Text("… \(res.items.count - 300) more").font(.mono(11)).foregroundStyle(t.dim).padding(.top, 4) }
        }
        .padding(.horizontal, 8).padding(.vertical, 6)
        .frame(maxWidth: .infinity, alignment: .topLeading)
        .background(t.c)
        .padding(.leading, 28).padding(.vertical, 4)
    }
}

// MARK: - un2 apps

struct AppsView: View {
    @EnvironmentObject var u: Uninstaller
    @Environment(\.theme) var t
    @State var confirm = false

    var body: some View {
        HStack(spacing: 0) {
            VStack(alignment: .leading, spacing: 0) {
                VStack(spacing: 8) {
                    Field(placeholder: "filter", text: $u.filter)
                    HStack {
                        Text("\(u.shown.count) apps").font(.mono(10)).foregroundStyle(t.dimInk)
                        Spacer()
                        Tabs(items: [(0, "name"), (1, "size"), (2, "unused")], selection: $u.sort)
                    }
                }
                .padding(.horizontal, 12).padding(.top, 10).padding(.bottom, 6)
                ScrollView {
                    LazyVStack(alignment: .leading, spacing: 0) {
                        ForEach(u.shown) { a in
                            AppRow(a: a, on: u.selected?.path == a.path) { Task { await u.select(a) } }
                        }
                    }
                }
            }
            .frame(width: 430)
            detail
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
                .background(t.a)
        }
        .task { if u.apps.isEmpty { await u.load() } }
        .alert("uninstall \(u.selected?.name ?? "")?", isPresented: $confirm) {
            Button("uninstall", role: .destructive) { Task { await u.uninstall() } }
            Button("cancel", role: .cancel) {}
        } message: {
            Text("the app and \(u.leftovers.filter(\.picked).count) ticked leftovers go to the bin; you can put them back from there.")
        }
    }

    struct AppRow: View {
        var a: AppInfo
        var on: Bool
        var action: () -> Void
        @Environment(\.theme) var t
        @State private var hover = false
        var body: some View {
            HStack(spacing: 8) {
                AppIcon(path: a.path)
                Text(a.name).font(.sans(14, medium: on)).lineLimit(1)
                Spacer()
                Text(Fmt.ago(a.lastUsed)).font(.mono(10)).foregroundStyle(hover ? Theme.onOrange : t.dimInk).frame(width: 74, alignment: .trailing)
                Text(a.size.map(Fmt.bytes) ?? "…").font(.mono(12)).frame(width: 74, alignment: .trailing)
            }
            .foregroundStyle(hover ? Theme.onOrange : t.ink)
            .padding(.horizontal, 12).frame(height: 30)
            .background(hover ? Theme.orange : (on ? t.c : Color.clear))
            .overlay(alignment: .leading) { if on && !hover { Rectangle().fill(Theme.orange).frame(width: 3) } }
            .overlay(alignment: .bottom) { Rectangle().fill(t.rule).frame(height: 1) }
            .contentShape(Rectangle())
            .onHover { hover = $0 }
            .onTapGesture { action() }
        }
    }

    @ViewBuilder var detail: some View {
        if let a = u.selected {
            VStack(alignment: .leading, spacing: 0) {
                HStack(spacing: 14) {
                    Image(nsImage: NSWorkspace.shared.icon(forFile: a.path)).resizable().frame(width: 56, height: 56)
                    VStack(alignment: .leading, spacing: 3) {
                        Text(a.name.lowercased()).font(.sans(27)).tracking(-0.4).lineLimit(1)
                        Text("\(a.version) · \(a.bundleID)").font(.mono(10)).foregroundStyle(t.dimInk).lineLimit(1)
                        Text(Fmt.tilde(a.path)).font(.mono(10)).foregroundStyle(t.dimInk).lineLimit(1).truncationMode(.middle)
                    }
                }
                .padding(.horizontal, 16).padding(.top, 16)
                let lb = u.leftovers.filter(\.picked).reduce(0) { $0 + $1.bytes }
                HStack(alignment: .top, spacing: 8) {
                    Stat(label: "app", value: a.size.map(Fmt.bytes) ?? "…")
                    Stat(label: "leftovers", value: u.findingLeftovers ? "…" : Fmt.bytes(lb))
                    Stat(label: "last used", value: Fmt.ago(a.lastUsed))
                    Spacer(minLength: 0)
                }
                .padding(.horizontal, 4)
                Cap(label: "found with it", trailing: "\(u.leftovers.count)", rule: true)
                    .padding(.horizontal, 16).padding(.top, 20)
                ScrollView {
                    VStack(alignment: .leading, spacing: 0) {
                        ForEach($u.leftovers) { $l in
                            HStack(spacing: 6) {
                                Box(on: $l.picked)
                                Text(l.why).font(.mono(10)).foregroundStyle(t.dimInk).lineLimit(1).frame(width: 150, alignment: .leading)
                                Text(Fmt.tilde(l.path)).font(.mono(11)).lineLimit(1).truncationMode(.middle)
                                Spacer()
                                if l.admin { Tag(text: "admin") }
                                Text(Fmt.bytes(l.bytes)).font(.mono(11)).frame(width: 70, alignment: .trailing)
                                Mini(text: "↗") { Files.reveal(l.path) }
                            }
                            .frame(height: 24)
                        }
                        if !u.findingLeftovers && u.leftovers.isEmpty {
                            Text("nothing else found").font(.mono(11)).foregroundStyle(t.dim).padding(.top, 8).padding(.leading, 4)
                        }
                    }
                    .padding(.horizontal, 12).padding(.top, 4)
                }
                Rule1()
                HStack(spacing: 2) {
                    Row(label: "uninstall", value: "→ bin", disabled: u.findingLeftovers) { confirm = true }.frame(width: 220)
                    Row(label: "show in finder", value: "↗") { Files.reveal(a.path) }.frame(width: 220)
                    Spacer(minLength: 0)
                }
                .padding(.horizontal, 4).padding(.top, 8).padding(.bottom, a.system ? 2 : 10)
                if a.system {
                    Text("installed by a package · asks for your password").font(.mono(10)).foregroundStyle(t.dimInk)
                        .padding(.horizontal, 16).padding(.bottom, 10)
                }
            }
        } else {
            VStack(alignment: .leading, spacing: 0) {
                Text("pick an app").font(.sans(27)).tracking(-0.4).padding(.horizontal, 16).padding(.top, 16)
                Text("putz looks for its caches, preferences, containers, launch agents, helpers and plug-ins of the same name, and moves all of it to the bin together.")
                    .font(.sans(13)).lineSpacing(3).foregroundStyle(t.dimInk).frame(maxWidth: 420, alignment: .leading)
                    .padding(.horizontal, 16).padding(.top, 8).padding(.bottom, 14)
                Row(label: "reload list", value: u.loading ? "…" : "\(u.apps.count)") { Task { await u.load() } }
                    .frame(width: 260).padding(.horizontal, 4)
            }
        }
    }
}

// MARK: - st3 startup

struct StartupView: View {
    @EnvironmentObject var s: Startup
    @Environment(\.theme) var t
    @State var confirmRemove: LaunchItem? = nil

    var body: some View {
        HStack(spacing: 0) {
            Side {
                Row(label: "reload", value: s.busy ? "…" : "\(s.items.count)", disabled: s.busy) { Task { await s.load() } }
                Row(label: "login items in settings", value: "↗") {
                    NSWorkspace.shared.open(URL(string: "x-apple.systempreferences:com.apple.LoginItems-Settings.extension")!)
                }
                if !s.items.isEmpty {
                    Stat(label: "start with this mac", value: "\(s.items.filter { !$0.disabled }.count)", size: 30)
                    Stat(label: "disabled", value: "\(s.items.filter(\.disabled).count)", size: 30)
                    Stat(label: "program missing", value: "\(s.items.filter(\.vendorMissing).count)", size: 30)
                }
            }
            ScrollView {
                LazyVStack(alignment: .leading, spacing: 0) {
                    ForEach([LaunchItem.Domain.login, .agent, .globalAgent, .daemon], id: \.self) { d in
                        let list = s.items.filter { $0.domain == d }
                        if !list.isEmpty {
                            Cap(label: ["login items", "agents", "agents · all users", "daemons · system"][[LaunchItem.Domain.login, .agent, .globalAgent, .daemon].firstIndex(of: d)!], trailing: "\(list.count)", rule: true).padding(.top, 14)
                            ForEach(list) { row($0) }
                        }
                    }
                }
                .padding(.horizontal, 14).padding(.bottom, 24)
            }
        }
        .task { if s.items.isEmpty { await s.load() } }
        .alert("move \(confirmRemove?.label ?? "") to the bin?", isPresented: Binding(get: { confirmRemove != nil }, set: { if !$0 { confirmRemove = nil } })) {
            Button("remove", role: .destructive) { if let it = confirmRemove { Task { await s.remove(it) } } }
            Button("cancel", role: .cancel) {}
        } message: { Text("it's unloaded first. the app that installed it may put it back.") }
    }

    func row(_ it: LaunchItem) -> some View {
        let flags = [it.loaded ? "running" : nil, it.runAtLoad ? "at load" : nil, it.keepAlive ? "keep alive" : nil,
                     it.disabled ? "disabled" : nil].compactMap { $0 }.joined(separator: " · ")
        return HStack(spacing: 10) {
            ZStack {
                Rectangle().strokeBorder(t.ink, lineWidth: 1)
                if !it.disabled { Rectangle().fill(t.ink) }
            }
            .frame(width: 10, height: 10)
            VStack(alignment: .leading, spacing: 2) {
                Text(it.label).font(.mono(13)).lineLimit(1)
                Text(Fmt.tilde(it.program)).font(.mono(10)).foregroundStyle(t.dimInk).lineLimit(1).truncationMode(.middle)
            }
            Spacer()
            if it.vendorMissing { Text("program missing").font(.mono(10)).foregroundStyle(Theme.red).lineLimit(1).fixedSize() }
            Text(flags).font(.mono(10)).foregroundStyle(t.dimInk).lineLimit(1).fixedSize()
            HStack(spacing: 0) {
                if it.domain != .login { Mini(text: it.disabled ? "enable" : "disable", disabled: s.busy) { Task { await s.toggle(it) } } }
                Mini(text: "remove", disabled: s.busy) { confirmRemove = it }
                if !it.path.isEmpty { Mini(text: "↗") { Files.reveal(it.path) } }
            }
        }
        .frame(height: 40)
        .opacity(it.disabled ? 0.6 : 1)
        .overlay(alignment: .bottom) { Rectangle().fill(t.rule).frame(height: 1) }
    }
}
