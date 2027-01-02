// warteschleife: the Mac shell. A window with a web view that shows web/, and a bridge for what only the Mac can do:
// reading the Music library, listening for the tempo, looking up labels, sending playlists to Music. The page, its media and
// everything that is the same on every system come from the helper `werk`, which this starts.
import Cocoa
import WebKit

/// held while the visuals page is open: keeps the screensaver and display sleep away
var awake: NSObjectProtocol?

let env = ProcessInfo.processInfo.environment
func option(_ name: String) -> String? { let a = CommandLine.arguments; return a.firstIndex(of: name).flatMap { $0 + 1 < a.count ? a[$0 + 1] : nil } }
// --test <script.js> <picture folder> with --data <folder>: drives the app, writes nothing to Music
let testScript = option("--test"), pictures = option("--pictures")
let dataDir = option("--data").map { URL(fileURLWithPath: $0) }
    ?? FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("warteschleife")
let webDir = Bundle.main.resourceURL!.appendingPathComponent("web").standardizedFileURL

func jsonString(_ x: Any) -> String { (try? JSONSerialization.data(withJSONObject: x)).map { String(decoding: $0, as: UTF8.self) } ?? "null" }
/// the theme shared by all Bordwerkzeug apps; with --data it is a file of that folder, so a test never sees the real one
let themeFile = env["BORDWERKZEUG_THEME_DIR"].map { URL(fileURLWithPath: $0, isDirectory: true).appendingPathComponent("theme.svg") }
    ?? (option("--data") != nil ? dataDir.appendingPathComponent("theme.svg")
        : FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("bordwerkzeug/theme.svg"))
func readJSON(_ name: String) -> Any? { (try? Data(contentsOf: dataDir.appendingPathComponent(name))).flatMap { try? JSONSerialization.jsonObject(with: $0) } }
func writeJSON(_ name: String, _ x: Any) throws {
    let u = dataDir.appendingPathComponent(name)
    try JSONSerialization.data(withJSONObject: x).write(to: u, options: .atomic)
    try? FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: u.path)
}

/// no title bar and no three dots, but still a window that takes keys, moves and goes full screen
final class Window: NSWindow { override var canBecomeKey: Bool { true }; override var canBecomeMain: Bool { true } }

final class App: NSObject, NSApplicationDelegate, WKScriptMessageHandlerWithReply, WKNavigationDelegate, WKUIDelegate {
    var window: NSWindow!, web: WKWebView!
    let werk = Process(), lifeline = Pipe(); var home = ""      // the helper lives as long as the lifeline is open
    var stamp: Date?, told = Date()        // when the Music library last changed, and when the page last heard of it
    let labels = Labels(file: dataDir.appendingPathComponent("labels.json"))
    var songs: [String: Song] = [:], extra: [String: [String: String]] = [:]
    var heard: [String: [String: Double]] = [:]
    let ear = OperationQueue(), musicQueue = DispatchQueue(label: "music"), work = DispatchQueue(label: "work", qos: .userInitiated)
    var listening = 0                      // goes up with every start and stop; older jobs see that they are out of date

    func applicationDidFinishLaunching(_ n: Notification) {
        try? FileManager.default.createDirectory(at: dataDir, withIntermediateDirectories: true)
        heard = readJSON("heard.json") as? [String: [String: Double]] ?? [:]
        ear.maxConcurrentOperationCount = max(2, ProcessInfo.processInfo.activeProcessorCount / 2); ear.qualityOfService = .utility
        let c = WKWebViewConfiguration()
        c.mediaTypesRequiringUserActionForPlayback = []
        c.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "warte")
        c.preferences.inactiveSchedulingPolicy = .none                    // the music goes on behind other windows
        c.preferences.isElementFullscreenEnabled = true
        web = WKWebView(frame: .zero, configuration: c); web.navigationDelegate = self; web.uiDelegate = self
        web.setValue(false, forKey: "drawsBackground")
        window = Window(contentRect: NSRect(x: 0, y: 0, width: 1240, height: 780), styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView], backing: .buffered, defer: false)
        window.title = "warteschleife"; window.minSize = NSSize(width: 940, height: 560)
        window.titlebarAppearsTransparent = true; window.titleVisibility = .hidden; window.collectionBehavior = [.fullScreenPrimary]
        for b in [NSWindow.ButtonType.closeButton, .miniaturizeButton, .zoomButton] { window.standardWindowButton(b)?.isHidden = true }
        window.backgroundColor = NSColor(srgbRed: 13 / 255, green: 13 / 255, blue: 12 / 255, alpha: 1); window.appearance = NSAppearance(named: .darkAqua)
        window.isReleasedWhenClosed = false; window.contentView = web; window.center()
        if testScript == nil { window.setFrameAutosaveName("main") }
        menu(); follow()
        start()
        if testScript == nil { window.makeKeyAndOrderFront(nil); NSApp.activate(ignoringOtherApps: true) } else if ProcessInfo.processInfo.environment["WARTE_FRONT"] != nil { window.orderFrontRegardless() } else { window.orderBack(nil) }
    }
    func start() {
        werk.executableURL = Bundle.main.bundleURL.appendingPathComponent("Contents/MacOS/werk")
        werk.arguments = ["--web", webDir.path, "--data", dataDir.path] + (testScript == nil ? [] : ["--test"])
        var e = env; e["PATH"] = "/opt/homebrew/bin:/usr/local/bin:" + (env["PATH"] ?? "/usr/bin:/bin:/usr/sbin:/sbin"); werk.environment = e
        let out = Pipe(); werk.standardInput = lifeline; werk.standardOutput = out; var got = Data()
        out.fileHandleForReading.readabilityHandler = { h in
            got += h.availableData; guard let end = got.firstIndex(of: 10) else { return }; h.readabilityHandler = nil
            guard let j = try? JSONSerialization.jsonObject(with: got[..<end]) as? [String: String], let s = j["url"], let u = URL(string: s + (env["WARTE_MUTE"] == nil ? "" : "&mute")) else { return }
            DispatchQueue.main.async { self.home = "http://127.0.0.1:\(u.port!)"; self.web.load(URLRequest(url: u)) }
        }
        do { try werk.run() } catch { let a = NSAlert(error: error); a.runModal(); NSApp.terminate(nil) }
    }
    // closing the window keeps the music on; the dock icon brings it back
    /// a magnet link from a browser (or another app), or a film from the Finder: open it on the downloads page, where its files are chosen before anything is fetched
    func application(_ application: NSApplication, open urls: [URL]) {
        for u in urls where u.scheme == "magnet" || (u.scheme == "warteschleife" && u.host == "magnet") {
            let m = u.scheme == "magnet" ? u.absoluteString : "magnet:" + (u.query ?? "")
            if testScript == nil { tellSoon(["ev": "magnet", "url": m]) }
        }
        let films = urls.filter { $0.isFileURL && ["mov", "mp4", "m4v", "mkv", "webm", "avi"].contains($0.pathExtension.lowercased()) }.map(\.path)
        if !films.isEmpty { tellSoon(["ev": "films", "paths": films]) } // a film opened from the Finder plays on the films page
        window.makeKeyAndOrderFront(nil); if testScript == nil { NSApp.activate(ignoringOtherApps: true) }
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ s: NSApplication) -> Bool { false }
    func applicationShouldHandleReopen(_ s: NSApplication, hasVisibleWindows v: Bool) -> Bool { window.makeKeyAndOrderFront(nil); return true }
    func applicationWillTerminate(_ n: Notification) { labels.stop(); try? writeJSON("heard.json", heard) }

    // ---- the Music library changes while this app is open: songs come in, plays are counted, Music is started
    static var musicRuns: Bool { !NSRunningApplication.runningApplications(withBundleIdentifier: "com.apple.Music").isEmpty }
    func follow() {
        let file = FileManager.default.urls(for: .musicDirectory, in: .userDomainMask)[0].appendingPathComponent("Music/Music Library.musiclibrary/Library.musicdb").path
        let now = { (try? FileManager.default.attributesOfItem(atPath: file))?[.modificationDate] as? Date }
        stamp = now()
        // Music writes often while it works, so wait until it has been quiet for a moment, and ask at most once a minute
        Timer.scheduledTimer(withTimeInterval: 5, repeats: true) { [weak self] _ in
            guard let self, let t = now(), t != self.stamp, -t.timeIntervalSinceNow > 8, -self.told.timeIntervalSinceNow > 60 else { return }
            self.stamp = t; self.told = Date(); self.tell(["ev": "library"])
        }
        NSWorkspace.shared.notificationCenter.addObserver(forName: NSWorkspace.didLaunchApplicationNotification, object: nil, queue: .main) { [weak self] n in
            guard (n.userInfo?[NSWorkspace.applicationUserInfoKey] as? NSRunningApplication)?.bundleIdentifier == "com.apple.Music" else { return }
            DispatchQueue.main.asyncAfter(deadline: .now() + 6) { self?.tell(["ev": "music"]) }   // it needs a moment before it answers
        }
    }

    /// a few hundred songs at a time, so covers and new readings get their turn in between
    func checkPlaces(_ rest: ArraySlice<Song>, _ found: Bool = false) {
        if rest.isEmpty { if found { DispatchQueue.main.async { self.tell(["ev": "library"]) } }; return }
        work.async { let some = rest.prefix(200), m = Library.moved(some); self.checkPlaces(rest.dropFirst(200), found || !m.isEmpty) }
    }
    func tell(_ x: [String: Any]) { web.evaluateJavaScript("window.warte&&window.warte(\(jsonString(x)))") }
    /// for what arrives while the page may still be loading (a film or magnet link that started the app): tries again until the page takes it
    func tellSoon(_ x: [String: Any], _ tries: Int = 60) {
        web.evaluateJavaScript("window.warte && window.warte.ready ? (window.warte(\(jsonString(x))), true) : false") { r, _ in
            if (r as? Bool) != true, tries > 0 { DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { self.tellSoon(x, tries - 1) } }
        }
    }

    // ---- the bridge
    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage, replyHandler reply: @escaping (Any?, String?) -> Void) {
        guard m.frameInfo.isMainFrame, m.frameInfo.securityOrigin.host == "127.0.0.1", let a = m.body as? [String: Any], let op = a["op"] as? String else { reply(nil, "?"); return }
        let id = a["id"] as? String ?? ""
        func later(_ q: DispatchQueue, _ job: @escaping () throws -> Any) {
            q.async {
                let r: Any
                do { r = try job() } catch let e as MusicApp.Failure { r = ["error": e.text] } catch { r = ["error": error.localizedDescription] }
                let s = jsonString(r); DispatchQueue.main.async { reply(s, nil) }
            }
        }
        switch op {
        case "load":
            let store: [String: Any] = ["heard": heard, "labels": labels.known(), "state": readJSON("state.json") ?? [:], "net": readJSON("net.json") ?? [:], "music": App.musicRuns]
            work.async {
                do {
                    let first = a["again"] as? Bool != true
                    let places = first ? readJSON("places.json") as? [String: String] ?? [:] : [:]
                    let r = try Library.read(places) { n in if first { DispatchQueue.main.async { self.tell(["ev": "read", "n": n, "of": places.count]) } } }
                    try? writeJSON("places.json", Dictionary(r.songs.map { ($0.id, $0.path) }, uniquingKeysWith: { x, _ in x }))
                    if first { self.checkPlaces(r.songs[...]) }
                    var ex = readJSON("tags.json") as? [String: [String: String]] ?? [:]
                    let fresh = r.songs.filter { ex[$0.id] == nil && $0.path.lowercased().hasSuffix(".mp3") }
                    let lock = NSLock()
                    DispatchQueue.concurrentPerform(iterations: fresh.count) { i in let t = ID3.read(fresh[i].path); lock.lock(); ex[fresh[i].id] = t; lock.unlock() }
                    if !fresh.isEmpty { try? writeJSON("tags.json", ex) }
                    var out = store; out["songs"] = r.songs.map(\.json); out["lists"] = r.playlists; out["tagLabels"] = ex.compactMapValues { $0["label"] }
                    out["hosts"] = ex.compactMapValues { Labels.bandcampURL($0["url"])?.host }
                    let s = jsonString(out)
                    DispatchQueue.main.async {
                        self.songs = Dictionary(r.songs.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a }); self.extra = ex
                        reply(s, nil)
                    }
                } catch { let s = jsonString(["error": error.localizedDescription]); DispatchQueue.main.async { reply(s, nil) } }
            }
        case "open": if let u = URL(string: a["url"] as? String ?? ""), u.scheme == "https", testScript == nil { NSWorkspace.shared.open(u) }; reply("1", nil)
        case "drag": if let e = NSEvent.mouseEvent(with: .leftMouseDown, location: window.mouseLocationOutsideOfEventStream, modifierFlags: [], timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber, context: nil, eventNumber: 0, clickCount: 1, pressure: 1), NSEvent.pressedMouseButtons & 1 == 1 { window.performDrag(with: e) }; reply("1", nil)
        case "awake":
            if a["on"] as? Bool ?? false { if awake == nil { awake = ProcessInfo.processInfo.beginActivity(options: [.idleDisplaySleepDisabled, .userInitiated], reason: "visuals are playing") } }
            else if let t = awake { ProcessInfo.processInfo.endActivity(t); awake = nil }
            reply("1", nil)
        case "zoom": window.performZoom(nil); reply("1", nil)
        case "full": let on = a["on"] as? Bool ?? true; if on != window.styleMask.contains(.fullScreen), testScript == nil { window.toggleFullScreen(nil) }; reply("1", nil)
        case "theme":
            let size = (try? FileManager.default.attributesOfItem(atPath: themeFile.path))?[.size] as? Int ?? 0
            reply(jsonString(["text": size > 0 && size <= 65536 ? (try? String(contentsOf: themeFile, encoding: .utf8)) ?? "" : ""]), nil)
        case "themeSave":
            let s = a["text"] as? String ?? ""
            if s.isEmpty { try? FileManager.default.removeItem(at: themeFile) } else if s.utf8.count <= 65536 {
                try? FileManager.default.createDirectory(at: themeFile.deletingLastPathComponent(), withIntermediateDirectories: true)
                try? Data(s.utf8).write(to: themeFile, options: .atomic)
            }
            reply("1", nil)
        case "choose": choose(a, reply)
        case "listen": listen(a["songs"] as? [[String]] ?? []); reply("1", nil)
        case "listenStop": listening += 1; ear.cancelAllOperations(); try? writeJSON("heard.json", heard); reply("1", nil)
        case "labels":
            labels.token = a["token"] as? String ?? ""
            let bare = Set(a["bare"] as? [String] ?? [])
            let jobs = (a["ids"] as? [String] ?? []).compactMap { songs[$0] }.map { s in
                LabelJob(id: s.id, artist: s.artist, album: s.album, title: s.title, albumArtist: s.albumArtist, url: extra[s.id]?["url"], mbid: extra[s.id]?["mbid"], needsGenre: bare.contains(s.id)) }
            labels.start(jobs) { [weak self] p in self?.tell(p.merging(["ev": "labels"]) { a, _ in a }) }
            reply("1", nil)
        case "labelsStop": labels.stop(); reply("1", nil)
        case "artwork":   // the cover Music keeps, written where the helper's /art looks when the file has none
            later(work) {
                let dir = dataDir.appendingPathComponent("covers"), to = dir.appendingPathComponent(id + ".jpg")
                guard MusicApp.isID(id) else { return ["ok": false] }
                guard let d = Library.artwork(id) else { return ["ok": FileManager.default.fileExists(atPath: to.path)] }
                try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true); try d.write(to: to, options: .atomic); return ["ok": true]
            }
        case "favs": later(musicQueue) { try MusicApp.favourites() }
        case "fav":
            let on = a["on"] as? Bool ?? true
            later(musicQueue) { if testScript == nil { try MusicApp.favourite(id, on) }; return ["ok": true] }
        case "send":
            let name = a["name"] as? String ?? "", ids = a["ids"] as? [String] ?? [], lone = a["lone"] as? [String] ?? [], known = a["musicId"] as? String ?? ""
            later(musicQueue) {
                if testScript != nil { return ["id": "0123456789ABCDEF", "count": ids.count] }
                let r = try MusicApp.send(name: name, ids: ids, lone: lone, known: known)
                if !r.was.isEmpty { // what those tracks were called before they went into the compilation: persistent id, album, album artist, compilation
                    let u = dataDir.appendingPathComponent("compiled.tsv"), line = Data((r.was.joined(separator: "\n") + "\n").utf8)
                    if let h = try? FileHandle(forWritingTo: u) { h.seekToEndOfFile(); h.write(line); try? h.close() } else { try? line.write(to: u) }
                }
                return ["id": r.id, "count": r.count, "compiled": r.was.count]
            }
        case "reveal": if let p = songs[id]?.path ?? a["path"] as? String { NSWorkspace.shared.activateFileViewerSelecting([URL(fileURLWithPath: p)]) }; reply("1", nil)
        case "picture" where testScript != nil:
            web.takeSnapshot(with: nil) { img, _ in
                if let t = img?.tiffRepresentation, let p = NSBitmapImageRep(data: t)?.representation(using: .png, properties: [:]), let dir = pictures {
                    try? p.write(to: URL(fileURLWithPath: dir).appendingPathComponent((a["name"] as? String ?? "x") + ".png")) }
                reply("1", nil)
            }
        default: reply(nil, "unknown: \(op)")
        }
    }

    /// a folder or file of the listener's choice: kind "folder", "file" or "save"
    func choose(_ a: [String: Any], _ reply: @escaping (Any?, String?) -> Void) {
        let kind = a["kind"] as? String ?? "file", p = kind == "save" ? NSSavePanel() : NSOpenPanel()
        p.message = a["text"] as? String ?? ""; if let n = a["name"] as? String { p.nameFieldStringValue = n }
        if let o = p as? NSOpenPanel { o.canChooseDirectories = kind == "folder"; o.canChooseFiles = kind == "file"; o.allowsMultipleSelection = a["many"] as? Bool ?? false }
        p.beginSheetModal(for: window) { r in reply(jsonString(r == .OK ? ((p as? NSOpenPanel)?.urls ?? [p.url!]).map(\.path) : []), nil) }
    }

    /// each song is its id, path and name; the page also knows songs that are not in Music
    func listen(_ asked: [[String]]) {
        listening += 1; let mine = listening; ear.cancelAllOperations()
        let list = asked.filter { $0.count == 3 && heard[$0[0]] == nil }
        var done = 0, new: [String: [String: Double]] = [:], last = Date()
        if list.isEmpty { tell(["ev": "listen", "done": 0, "total": 0, "new": [:], "finished": true]); return }
        for s in list {
            ear.addOperation {
                let h = autoreleasepool { Tempo.listen(s[1]) }
                DispatchQueue.main.async {
                    guard mine == self.listening else { return }
                    let v: [String: Double] = h.map { ["b": $0.bpm, "s": $0.sure, "e": $0.energy, "c": $0.bright] } ?? ["b": 0, "s": 0]   // unreadable: not tried again
                    self.heard[s[0]] = v; new[s[0]] = v; done += 1
                    let end = done == list.count
                    if end || Date().timeIntervalSince(last) > 1 {
                        self.tell(["ev": "listen", "done": done, "total": list.count, "new": new, "now": s[2], "finished": end]); new = [:]; last = Date()
                    }
                    if end || done % 500 == 0 { try? writeJSON("heard.json", self.heard) }
                }
            }
        }
    }

    // the page may only go to itself; frames inside it may show other sites
    func webView(_ w: WKWebView, decidePolicyFor a: WKNavigationAction, decisionHandler d: @escaping (WKNavigationActionPolicy) -> Void) {
        d(a.targetFrame?.isMainFrame == false || (!home.isEmpty && a.request.url?.absoluteString.hasPrefix(home + "/") == true) ? .allow : .cancel) }
    func webView(_ w: WKWebView, runOpenPanelWith p: WKOpenPanelParameters, initiatedByFrame f: WKFrameInfo, completionHandler done: @escaping @MainActor ([URL]?) -> Void) {
        let o = NSOpenPanel(); o.allowsMultipleSelection = p.allowsMultipleSelection; o.canChooseDirectories = p.allowsDirectories; done(o.runModal() == .OK ? o.urls : nil)
    }
    func webView(_ w: WKWebView, requestMediaCapturePermissionFor o: WKSecurityOrigin, initiatedByFrame f: WKFrameInfo, type: WKMediaCaptureType, decisionHandler d: @escaping (WKPermissionDecision) -> Void) {
        d(o.host == "127.0.0.1" && type == .microphone ? .grant : .prompt) }
    func webView(_ w: WKWebView, didFinish n: WKNavigation!) {
        guard let f = testScript, let code = try? String(contentsOfFile: f, encoding: .utf8) else { return }
        web.callAsyncJavaScript(code, arguments: [:], in: nil, in: .page) { r in
            switch r { case .success(let v): print(v ?? "ok"); exit(0); case .failure(let e): print("FAILED", (e as NSError).userInfo); exit(1) }
        }
    }

    // ---- menus
    @objc func command(_ i: NSMenuItem) { tell(["ev": "cmd", "name": i.representedObject as! String]) }
    func menu() {
        let bar = NSMenu()
        func add(_ title: String, _ items: [NSMenuItem]) { let m = NSMenu(title: title); items.forEach(m.addItem); let i = NSMenuItem(); i.submenu = m; bar.addItem(i) }
        func own(_ t: String, _ c: String, _ k: String, _ mods: NSEvent.ModifierFlags = .command) -> NSMenuItem {
            let i = NSMenuItem(title: t, action: #selector(command), keyEquivalent: k); i.target = self; i.representedObject = c; i.keyEquivalentModifierMask = mods; return i }
        func std(_ t: String, _ s: String, _ k: String) -> NSMenuItem { NSMenuItem(title: t, action: Selector((s)), keyEquivalent: k) }
        let arrow = { (c: Int) in String(UnicodeScalar(c)!) }
        add("warteschleife", [std("About warteschleife", "orderFrontStandardAboutPanel:", ""), .separator(), std("Hide", "hide:", "h"), std("Quit", "terminate:", "q")])
        add("Edit", [std("Undo", "undo:", "z"), std("Cut", "cut:", "x"), std("Copy", "copy:", "c"), std("Paste", "paste:", "v"), std("Select All", "selectAll:", "a"), .separator(), own("Search", "search", "k")])
        add("Play", [own("Next", "next", arrow(NSRightArrowFunctionKey)), own("Previous", "prev", arrow(NSLeftArrowFunctionKey)), own("Shuffle Mode", "shuffle", "s", [.command, .shift]), own("Repeat Mode", "repeat", "r", [.command, .shift]), own("Favourite", "fav", "l")])
        add("View", [std("Full Screen", "toggleFullScreen:", "f"), .separator()] + (0..<10).map { own("Page \($0 + 1)", "page:\($0)", "\(($0 + 1) % 10)") })
        add("Window", [std("Minimize", "performMiniaturize:", "m"), std("Close", "performClose:", "w")])
        NSApp.mainMenu = bar
    }
}

let app = App()
NSApplication.shared.setActivationPolicy(testScript == nil ? .regular : .accessory)
NSApplication.shared.delegate = app
NSApplication.shared.run()
