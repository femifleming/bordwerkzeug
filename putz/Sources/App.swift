// putz — a cleaner for this mac, in the Luftlinie look: a header strip with the page tabs, the page, a footer strip.
import SwiftUI
import AppKit

enum Page: String, CaseIterable, Identifiable {
    case health, clean, apps, startup, disk, dupes, leftovers, tune, drives, backups, security, settings
    var id: String { rawValue }
    var code: String {
        switch self {
        case .health: "hc0"; case .clean: "cl1"; case .apps: "un2"; case .startup: "st3"; case .disk: "dk4"
        case .dupes: "dp5"; case .leftovers: "or6"; case .tune: "mt7"; case .drives: "dr8"; case .backups: "bk9"
        case .security: "sc10"; case .settings: "se11"
        }
    }
    var title: String {
        switch self {
        case .health: "health"; case .clean: "clean"; case .apps: "uninstall"; case .startup: "startup"; case .disk: "disk"
        case .dupes: "duplicates"; case .leftovers: "leftovers"; case .tune: "tune"; case .drives: "drives"; case .backups: "backups"
        case .security: "security"; case .settings: "settings"
        }
    }
    var subtitle: String {
        switch self {
        case .health: "how this mac is doing, and what to do about it"
        case .clean: "caches, logs, browsers, developer junk — analyse first, then clean"
        case .apps: "remove apps with everything they left in your library"
        case .startup: "what starts when you log in or boot"
        case .disk: "where the space went: folders, largest and forgotten files"
        case .dupes: "the same file, more than once"
        case .leftovers: "files of apps that are gone, and broken preferences"
        case .tune: "maintenance jobs macos hides in the terminal"
        case .drives: "clutter on external drives: .DS_Store, ._ files, the drive's bin, spotlight"
        case .backups: "old time machine backups, local snapshots, iphone backups"
        case .security: "not an antivirus: what starts, where downloads came from, a watch, a link check"
        case .settings: "how putz removes things, and what it never touches"
        }
    }
}

final class Nav: ObservableObject {
    @Published var page: Page
    init(page: Page = .health) { self.page = page }
}

@MainActor
final class Store: ObservableObject {
    let cleaner = Cleaner()
    let uninstaller = Uninstaller()
    let orphans = Orphans()
    let startup = Startup()
    let disk = DiskScan()
    let dupes = Duplicates()
    let tune = Maintenance()
    let drives = Drives()
    let backups = Backups()
    let security = Security()
}

@main
struct PutzApp: App {
    @NSApplicationDelegateAdaptor(Delegate.self) var delegate
    init() { Selftest.runIfAsked(); Fonts.register() }
    var body: some Scene {
        WindowGroup("putz") {
            Root()
                .frame(minWidth: 1040, minHeight: 680)
        }
        .windowStyle(.hiddenTitleBar)
        .defaultSize(width: 1180, height: 760)
        .commands { CommandGroup(replacing: .newItem) {} }
    }
}

/// no title bar and no window buttons: the window floats. the hidden title bar still drags the window by the header,
/// ⌘W closes, ⌃⌘F (view menu) goes full screen
struct Chrome: NSViewRepresentable {
    func makeNSView(context: Context) -> NSView { Probe() }
    func updateNSView(_ v: NSView, context: Context) {}
    final class Probe: NSView {
        override func viewDidMoveToWindow() {
            guard let w = window else { return }
            for b in [NSWindow.ButtonType.closeButton, .miniaturizeButton, .zoomButton] { w.standardWindowButton(b)?.isHidden = true }
            w.titleVisibility = .hidden; w.titlebarAppearsTransparent = true
            w.collectionBehavior.insert(.fullScreenPrimary)
        }
    }
}

final class Delegate: NSObject, NSApplicationDelegate {
    func applicationShouldTerminateAfterLastWindowClosed(_ s: NSApplication) -> Bool { true }
}

struct Root: View {
    @StateObject var nav: Nav
    @StateObject var store: Store
    @ObservedObject var prefs = Prefs.shared
    @ObservedObject var skin = Skin.shared
    @Environment(\.colorScheme) var scheme
    // only set by --shots (offscreen pictures of every page)
    var forceDark: Bool? = nil
    var diskTab = 0
    var openRules: Set<String> = []

    init(start: Page? = nil, forceDark: Bool? = nil, store: Store? = nil, diskTab: Int = 0, openRules: Set<String> = [], nav: Nav? = nil) {
        let env = ProcessInfo.processInfo.environment["PUTZ_PAGE"]
        let first = start ?? Page.allCases.first(where: { $0.code == env }) ?? .health
        _nav = StateObject(wrappedValue: nav ?? Nav(page: first))
        _store = StateObject(wrappedValue: store ?? Store())
        self.forceDark = forceDark; self.diskTab = diskTab; self.openRules = openRules
    }

    var dark: Bool { forceDark ?? (prefs.appearance == 0 ? scheme == .dark : prefs.appearance == 2) }

    var body: some View {
        let theme = Theme.of(dark: dark)
        VStack(spacing: 0) {
            HeaderStrip()
            page
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
                .background(theme.b)
                .foregroundStyle(theme.ink)
                .environment(\.theme, theme)
            FooterStrip()
        }
        .id(skin.text)        // another theme: draw everything again
        .onDrop(of: ["public.file-url"], isTargeted: nil) { got in     // dropDestination needs macOS 13
            guard let p = got.first else { return false }
            _ = p.loadObject(ofClass: URL.self) { u, _ in
                if let u, u.pathExtension.lowercased() == "svg" { DispatchQueue.main.async { skin.open(u) } }
            }
            return true
        }
        .onReceive(NotificationCenter.default.publisher(for: NSApplication.didBecomeActiveNotification)) { _ in skin.reload() }
        .environmentObject(nav)
        .environmentObject(store)
        .environmentObject(store.cleaner)
        .environmentObject(store.uninstaller)
        .environmentObject(store.orphans)
        .environmentObject(store.startup)
        .environmentObject(store.disk)
        .environmentObject(store.dupes)
        .environmentObject(store.tune)
        .environmentObject(store.drives)
        .environmentObject(store.backups)
        .environmentObject(store.security)
        .ignoresSafeArea()
        .background(Chrome())
        .onAppear {
            if prefs.watch && forceDark == nil { store.security.watch(true) }
            // read-only: analyse on launch (for screenshots / checking)
            if ProcessInfo.processInfo.environment["PUTZ_ANALYSE"] != nil { Task { await store.cleaner.analyse() } }
        }
    }

    @ViewBuilder var page: some View {
        switch nav.page {
        case .health: HealthView()
        case .clean: CleanView(open: openRules)
        case .apps: AppsView()
        case .startup: StartupView()
        case .disk: DiskView(tab: diskTab)
        case .dupes: DupesView()
        case .leftovers: LeftoversView()
        case .tune: TuneView()
        case .drives: DrivesView()
        case .backups: BackupsView()
        case .security: SecurityView()
        case .settings: SettingsView()
        }
    }
}

/// what the strips need to know of the page that is showing
struct Pulse {
    var busy: Bool
    var status: String
    @MainActor static func of(_ page: Page, _ s: Store) -> Pulse {
        switch page {
        case .health, .clean: Pulse(busy: s.cleaner.busy, status: s.cleaner.status)
        case .apps: Pulse(busy: s.uninstaller.loading || s.uninstaller.findingLeftovers, status: s.uninstaller.status)
        case .startup: Pulse(busy: s.startup.busy, status: s.startup.log.first ?? s.startup.status)
        case .disk: Pulse(busy: s.disk.busy, status: s.disk.status)
        case .dupes: Pulse(busy: s.dupes.busy, status: s.dupes.status)
        case .leftovers: Pulse(busy: s.orphans.busy, status: s.orphans.status)
        case .tune: Pulse(busy: s.tune.running != nil, status: "")
        case .drives: Pulse(busy: s.drives.busy, status: s.drives.status)
        case .backups: Pulse(busy: s.backups.busy, status: s.backups.notes.first ?? s.backups.status)
        case .security: Pulse(busy: s.security.busy, status: s.security.log.first ?? s.security.status)
        case .settings: Pulse(busy: false, status: "")
        }
    }
}

/// the header strip: name, page tabs, state, what was freed so far, the page counter
struct HeaderStrip: View {
    @EnvironmentObject var nav: Nav
    @EnvironmentObject var store: Store
    @EnvironmentObject var cleaner: Cleaner
    @EnvironmentObject var uninstaller: Uninstaller
    @EnvironmentObject var orphans: Orphans
    @EnvironmentObject var startup: Startup
    @EnvironmentObject var disk: DiskScan
    @EnvironmentObject var dupes: Duplicates
    @EnvironmentObject var tune: Maintenance
    @EnvironmentObject var drives: Drives
    @EnvironmentObject var backups: Backups
    @EnvironmentObject var security: Security
    @ObservedObject var history = History.shared
    @Environment(\.accessibilityReduceMotion) var still

    var body: some View {
        let busy = Pulse.of(nav.page, store).busy
        let idx = Page.allCases.firstIndex(of: nav.page) ?? 0
        HStack(spacing: 0) {
            Text("putz").font(.sans(19, medium: true)).tracking(-0.2).foregroundStyle(Theme.headInk)
                .frame(width: 76, alignment: .leading)
            HStack(spacing: 2) {
                ForEach(Page.allCases) { p in
                    Tab(text: p.title, on: nav.page == p, strip: true) { nav.page = p }
                        .frame(maxHeight: .infinity)
                        .overlay(alignment: .bottom) { if nav.page == p { Rectangle().fill(Theme.orange).frame(height: 2) } }
                }
            }
            Spacer(minLength: 10)
            HStack(spacing: 14) {
                Text("freed so far \(Fmt.bytes(history.total))").foregroundStyle(Theme.headDim)
                Flap(text: busy ? "working" : "ready").foregroundStyle(busy ? Theme.orange : Theme.headInk)
                Flap(text: "\(idx + 1)/\(Page.allCases.count)").font(.mono(10.5, medium: true))
                    .padding(.horizontal, 14).padding(.vertical, 3)
                    .background(Capsule().fill(Theme.headHover))
            }
            .font(.mono(10.5)).foregroundStyle(Theme.headInk).lineLimit(1).fixedSize()
        }
        .padding(.leading, 20).padding(.trailing, 20)      // no window buttons: the window floats
        .frame(height: 44)
        .background(Theme.head)
        .overlay(alignment: .bottom) { if busy && !still { BusyLine() } }
    }
}

/// while something runs, a short orange block steps along the bottom of the header
struct BusyLine: View {
    var body: some View {
        TimelineView(.periodic(from: .now, by: 0.09)) { tl in
            GeometryReader { g in
                let n = 24, i = Int(tl.date.timeIntervalSinceReferenceDate / 0.09) % n
                let w = (g.size.width / CGFloat(n)).rounded()
                Rectangle().fill(Theme.orange).frame(width: w, height: 2).offset(x: CGFloat(i) * w)
            }
        }
        .frame(height: 2)
        .allowsHitTesting(false)
    }
}

/// the footer strip: the page and what it is for, its status, the version
struct FooterStrip: View {
    @EnvironmentObject var nav: Nav
    @EnvironmentObject var store: Store
    @EnvironmentObject var cleaner: Cleaner
    @EnvironmentObject var uninstaller: Uninstaller
    @EnvironmentObject var orphans: Orphans
    @EnvironmentObject var startup: Startup
    @EnvironmentObject var disk: DiskScan
    @EnvironmentObject var dupes: Duplicates
    @EnvironmentObject var tune: Maintenance
    @EnvironmentObject var drives: Drives
    @EnvironmentObject var backups: Backups
    @EnvironmentObject var security: Security

    static let version = (Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String) ?? "1.0.0"

    var body: some View {
        let status = Pulse.of(nav.page, store).status
        HStack(spacing: 16) {
            Text("\(nav.page.code)  \(nav.page.subtitle)").lineLimit(1).layoutPriority(1)
            Spacer(minLength: 0)
            Flap(text: status).lineLimit(1).truncationMode(.middle)
            Spacer(minLength: 0)
            Text("putz \(FooterStrip.version)").lineLimit(1).layoutPriority(1)
        }
        .font(.mono(9.5)).foregroundStyle(Theme.headInk)
        .padding(.leading, 12).padding(.trailing, 20)
        .frame(height: 24)
        .background(Theme.head)
    }
}
