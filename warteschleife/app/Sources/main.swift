// warteschleife: the Mac shell. A window with a web view that shows web/, and a bridge for what only the Mac can do:
// reading the Music library, playing files, listening for the tempo, looking up labels, sending playlists to Music.
import AVFoundation
import Cocoa
import WebKit

let env = ProcessInfo.processInfo.environment
func option(_ name: String) -> String? { let a = CommandLine.arguments; return a.firstIndex(of: name).flatMap { $0 + 1 < a.count ? a[$0 + 1] : nil } }
// --test <script.js> <picture folder> with --data <folder>: drives the app, writes nothing to Music
let testScript = option("--test"), pictures = option("--pictures")
let dataDir = option("--data").map { URL(fileURLWithPath: $0) }
    ?? FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("warteschleife")
let webDir = Bundle.main.resourceURL!.appendingPathComponent("web").standardizedFileURL

func jsonString(_ x: Any) -> String { (try? JSONSerialization.data(withJSONObject: x)).map { String(decoding: $0, as: UTF8.self) } ?? "null" }
func readJSON(_ name: String) -> Any? { (try? Data(contentsOf: dataDir.appendingPathComponent(name))).flatMap { try? JSONSerialization.jsonObject(with: $0) } }
func writeJSON(_ name: String, _ x: Any) throws {
    let u = dataDir.appendingPathComponent(name)
    try JSONSerialization.data(withJSONObject: x).write(to: u, options: .atomic)
    try? FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: u.path)
}

final class App: NSObject, NSApplicationDelegate, WKScriptMessageHandlerWithReply, WKNavigationDelegate, WKURLSchemeHandler {
    var window: NSWindow!, web: WKWebView!
    let player = Player()
    let labels = Labels(file: dataDir.appendingPathComponent("labels.json"))
    var songs: [String: Song] = [:], extra: [String: [String: String]] = [:]
    var heard: [String: [String: Double]] = [:]
    let ear = OperationQueue(), musicQueue = DispatchQueue(label: "music"), work = DispatchQueue(label: "work", qos: .userInitiated)
    var listening = 0                      // goes up with every start and stop; older jobs see that they are out of date
    var dead = Set<ObjectIdentifier>()     // picture requests the page no longer waits for

    func applicationDidFinishLaunching(_ n: Notification) {
        try? FileManager.default.createDirectory(at: dataDir, withIntermediateDirectories: true)
        heard = readJSON("heard.json") as? [String: [String: Double]] ?? [:]
        ear.maxConcurrentOperationCount = max(2, ProcessInfo.processInfo.activeProcessorCount / 2); ear.qualityOfService = .utility
        player.find = { [weak self] in self?.songs[$0] }
        player.emit = { [weak self] in self?.tell($0) }
        let c = WKWebViewConfiguration()
        c.setURLSchemeHandler(self, forURLScheme: "warte")
        c.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "warte")
        if testScript != nil { c.preferences.inactiveSchedulingPolicy = .none }
        web = WKWebView(frame: .zero, configuration: c); web.navigationDelegate = self
        web.setValue(false, forKey: "drawsBackground")
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1240, height: 780), styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        window.title = "warteschleife"; window.minSize = NSSize(width: 940, height: 560)
        window.titlebarAppearsTransparent = true; window.titleVisibility = .hidden
        window.backgroundColor = NSColor(srgbRed: 13 / 255, green: 13 / 255, blue: 12 / 255, alpha: 1); window.appearance = NSAppearance(named: .darkAqua)
        window.isReleasedWhenClosed = false; window.contentView = web; window.center()
        if testScript == nil { window.setFrameAutosaveName("main") }
        menu()
        web.load(URLRequest(url: URL(string: "warte://app/index.html")!))
        if testScript == nil { window.makeKeyAndOrderFront(nil); NSApp.activate(ignoringOtherApps: true) } else { window.orderBack(nil) }
    }
    // closing the window keeps the music on; the dock icon brings it back
    func applicationShouldTerminateAfterLastWindowClosed(_ s: NSApplication) -> Bool { false }
    func applicationShouldHandleReopen(_ s: NSApplication, hasVisibleWindows v: Bool) -> Bool { window.makeKeyAndOrderFront(nil); return true }
    func applicationWillTerminate(_ n: Notification) { labels.stop(); try? writeJSON("heard.json", heard) }

    func tell(_ x: [String: Any]) { web.evaluateJavaScript("window.warte&&window.warte(\(jsonString(x)))") }

    // ---- the bridge
    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage, replyHandler reply: @escaping (Any?, String?) -> Void) {
        guard m.frameInfo.isMainFrame, let a = m.body as? [String: Any], let op = a["op"] as? String else { reply(nil, "?"); return }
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
            let store: [String: Any] = ["heard": heard, "labels": labels.known(), "state": readJSON("state.json") ?? [:]]
            work.async {
                do {
                    let r = try Library.read()
                    var ex = readJSON("tags.json") as? [String: [String: String]] ?? [:]
                    let fresh = r.songs.filter { ex[$0.id] == nil && $0.path.lowercased().hasSuffix(".mp3") }
                    let lock = NSLock()
                    DispatchQueue.concurrentPerform(iterations: fresh.count) { i in let t = ID3.read(fresh[i].path); lock.lock(); ex[fresh[i].id] = t; lock.unlock() }
                    if !fresh.isEmpty { try? writeJSON("tags.json", ex) }
                    var out = store; out["songs"] = r.songs.map(\.json); out["lists"] = r.playlists; out["tagLabels"] = ex.compactMapValues { $0["label"] }
                    let s = jsonString(out)
                    DispatchQueue.main.async {
                        self.songs = Dictionary(r.songs.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a }); self.extra = ex
                        reply(s, nil)
                    }
                } catch { let s = jsonString(["error": error.localizedDescription]); DispatchQueue.main.async { reply(s, nil) } }
            }
        case "save":
            do { try writeJSON("state.json", a["state"] ?? [:]); reply("1", nil) } catch { reply(jsonString(["error": error.localizedDescription]), nil) }
        case "play": reply(player.play(id, at: a["t"] as? Double ?? 0, paused: a["paused"] as? Bool ?? false) ? "1" : "0", nil)
        case "next": player.next(id); reply("1", nil)
        case "pause": player.pause(); reply("1", nil)
        case "resume": player.resume(); reply("1", nil)
        case "stop": player.stop(); reply("1", nil)
        case "seek": player.seek(a["t"] as? Double ?? 0); reply("1", nil)
        case "volume": player.volume(a["v"] as? Double ?? 1); reply("1", nil)
        case "watch": player.watch(a["on"] as? Bool ?? false); reply("1", nil)
        case "listen": listen(a["ids"] as? [String] ?? []); reply("1", nil)
        case "listenStop": listening += 1; ear.cancelAllOperations(); try? writeJSON("heard.json", heard); reply("1", nil)
        case "labels":
            labels.token = a["token"] as? String ?? ""
            let bare = Set(a["bare"] as? [String] ?? [])
            let jobs = (a["ids"] as? [String] ?? []).compactMap { songs[$0] }.map { s in
                LabelJob(id: s.id, artist: s.artist, album: s.album, title: s.title, albumArtist: s.albumArtist, url: extra[s.id]?["url"], mbid: extra[s.id]?["mbid"], needsGenre: bare.contains(s.id)) }
            labels.start(jobs) { [weak self] p in self?.tell(p.merging(["ev": "labels"]) { a, _ in a }) }
            reply("1", nil)
        case "labelsStop": labels.stop(); reply("1", nil)
        case "favs": later(musicQueue) { try MusicApp.favourites() }
        case "fav":
            let on = a["on"] as? Bool ?? true
            later(musicQueue) { if testScript == nil { try MusicApp.favourite(id, on) }; return ["ok": true] }
        case "send":
            let name = a["name"] as? String ?? "", ids = a["ids"] as? [String] ?? [], known = a["musicId"] as? String ?? ""
            later(musicQueue) {
                if testScript != nil { return ["id": "0123456789ABCDEF", "count": ids.count] }
                let r = try MusicApp.send(name: name, ids: ids, known: known); return ["id": r.id, "count": r.count]
            }
        case "reveal": if let s = songs[id] { NSWorkspace.shared.activateFileViewerSelecting([URL(fileURLWithPath: s.path)]) }; reply("1", nil)
        case "picture" where testScript != nil:
            web.takeSnapshot(with: nil) { img, _ in
                if let t = img?.tiffRepresentation, let p = NSBitmapImageRep(data: t)?.representation(using: .png, properties: [:]), let dir = pictures {
                    try? p.write(to: URL(fileURLWithPath: dir).appendingPathComponent((a["name"] as? String ?? "x") + ".png")) }
                reply("1", nil)
            }
        default: reply(nil, "unknown: \(op)")
        }
    }

    func listen(_ ids: [String]) {
        listening += 1; let mine = listening; ear.cancelAllOperations()
        let list = ids.compactMap { songs[$0] }.filter { heard[$0.id] == nil }
        var done = 0, new: [String: [String: Double]] = [:], last = Date()
        if list.isEmpty { tell(["ev": "listen", "done": 0, "total": 0, "new": [:], "finished": true]); return }
        for s in list {
            ear.addOperation {
                let h = autoreleasepool { Tempo.listen(s.path) }
                DispatchQueue.main.async {
                    guard mine == self.listening else { return }
                    let v: [String: Double] = h.map { ["b": $0.bpm, "s": $0.sure, "e": $0.energy, "c": $0.bright] } ?? ["b": 0, "s": 0]   // unreadable: not tried again
                    self.heard[s.id] = v; new[s.id] = v; done += 1
                    let end = done == list.count
                    if end || Date().timeIntervalSince(last) > 1 {
                        self.tell(["ev": "listen", "done": done, "total": list.count, "new": new, "now": s.artist + " - " + s.title, "finished": end]); new = [:]; last = Date()
                    }
                    if end || done % 500 == 0 { try? writeJSON("heard.json", self.heard) }
                }
            }
        }
    }

    // ---- files of the interface, and covers under /art/<id>
    static let mime = ["html": "text/html; charset=utf-8", "js": "text/javascript; charset=utf-8", "css": "text/css; charset=utf-8", "ttf": "font/ttf"]
    func webView(_ w: WKWebView, start t: WKURLSchemeTask) {
        guard let url = t.request.url else { return }
        dead.remove(ObjectIdentifier(t))
        let give = { [weak self] (d: Data?, type: String) in
            guard let self, self.dead.remove(ObjectIdentifier(t)) == nil else { return }
            guard let d else { t.didFailWithError(URLError(.fileDoesNotExist)); return }
            t.didReceive(HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: ["Content-Type": type, "Content-Length": "\(d.count)", "Cache-Control": "no-store"])!)
            t.didReceive(d); t.didFinish()
        }
        if url.path.hasPrefix("/art/") {
            guard let s = songs[url.lastPathComponent] else { give(nil, ""); return }
            Task {
                let asset = AVURLAsset(url: URL(fileURLWithPath: s.path))
                let meta = (try? await asset.load(.commonMetadata)) ?? []
                let d = try? await AVMetadataItem.metadataItems(from: meta, filteredByIdentifier: .commonIdentifierArtwork).first?.load(.dataValue)
                await MainActor.run { give(d ?? nil, "image/jpeg") }
            }
            return
        }
        let f = webDir.appendingPathComponent(url.path).standardizedFileURL
        give(f.path.hasPrefix(webDir.path + "/") ? try? Data(contentsOf: f) : nil, App.mime[f.pathExtension] ?? "application/octet-stream")
    }
    func webView(_ w: WKWebView, stop t: WKURLSchemeTask) { dead.insert(ObjectIdentifier(t)) }
    func webView(_ w: WKWebView, decidePolicyFor a: WKNavigationAction, decisionHandler d: @escaping (WKNavigationActionPolicy) -> Void) { d(a.request.url?.scheme == "warte" ? .allow : .cancel) }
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
        add("Edit", [std("Undo", "undo:", "z"), std("Cut", "cut:", "x"), std("Copy", "copy:", "c"), std("Paste", "paste:", "v"), std("Select All", "selectAll:", "a"), .separator(), own("Search", "search", "f")])
        add("Play", [own("Next", "next", arrow(NSRightArrowFunctionKey)), own("Previous", "prev", arrow(NSLeftArrowFunctionKey)), own("Shuffle Mode", "shuffle", "s", [.command, .shift]), own("Repeat Mode", "repeat", "r", [.command, .shift]), own("Favourite", "fav", "l")])
        add("View", [own("Library", "page:library", "1"), own("Favourites", "page:favourites", "2"), own("Playlists", "page:playlists", "3"), own("Playing", "page:playing", "4"), own("Visuals", "page:visuals", "5"), own("Setup", "page:setup", "6")])
        add("Window", [std("Minimize", "performMiniaturize:", "m"), std("Close", "performClose:", "w")])
        NSApp.mainMenu = bar
    }
}

let app = App()
NSApplication.shared.setActivationPolicy(testScript == nil ? .regular : .accessory)
NSApplication.shared.delegate = app
NSApplication.shared.run()
