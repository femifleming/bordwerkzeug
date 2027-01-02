// Flugschreiber: the Mac shell. One window with a web view that shows the interface in web/, a bridge that gives
// the page the things only the Mac can do (files, the system spelling and grammar checker, part-of-speech
// tagging, save panels), the menu bar, and a self-test mode that drives the real app and takes pictures of it.
import Cocoa
import UniformTypeIdentifiers
import WebKit

let kVersion = "2.0.0"

struct Launch {
    var selftest: URL?
    var phase = 1
    var importFolder = ""
    var importNotes = ""
    var importShows = ""
    var importing: Bool { !importFolder.isEmpty || !importNotes.isEmpty || !importShows.isEmpty }
    var keys = false
    var dataDir: URL
    var webDir: URL

    /// the suite's shared colour theme; another data folder keeps its own, so a test never sees or changes the real one
    var themeFile: URL {
        if let t = ProcessInfo.processInfo.environment["BORDWERKZEUG_THEME_DIR"], !t.isEmpty { return URL(fileURLWithPath: t, isDirectory: true).appendingPathComponent("theme.svg") }
        let support = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        return dataDir.standardizedFileURL.path == support.appendingPathComponent("Flugschreiber").standardizedFileURL.path
            ? support.appendingPathComponent("bordwerkzeug/theme.svg") : dataDir.appendingPathComponent("theme.svg")
    }
    init() {
        let env = ProcessInfo.processInfo.environment
        let args = CommandLine.arguments
        let support = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("Flugschreiber")
        dataDir = env["FLUGSCHREIBER_DIR"].map { URL(fileURLWithPath: $0) } ?? support
        webDir = env["FLUGSCHREIBER_WEB"].map { URL(fileURLWithPath: $0) }
            ?? (Bundle.main.resourceURL ?? URL(fileURLWithPath: ".")).appendingPathComponent("web")
        var i = 1
        while i < args.count {
            let a = args[i]
            if a == "--selftest", i + 1 < args.count { selftest = URL(fileURLWithPath: args[i + 1]); i += 1 }
            else if a == "--phase", i + 1 < args.count { phase = Int(args[i + 1]) ?? 1; i += 1 }
            else if a == "--import-folder", i + 1 < args.count { importFolder = args[i + 1]; i += 1 }
            else if a == "--import-notes", i + 1 < args.count { importNotes = args[i + 1]; i += 1 }
            else if a == "--import-shows", i + 1 < args.count { importShows = args[i + 1]; i += 1 }
            else if a == "--keys" { keys = true }
            else if a == "--data", i + 1 < args.count { dataDir = URL(fileURLWithPath: args[i + 1]); i += 1 }
            else if a == "--web", i + 1 < args.count { webDir = URL(fileURLWithPath: args[i + 1]); i += 1 }
            i += 1
        }
    }
}

// serves the bundled interface under flug://app/ so that modules and fonts load like on any web origin
final class Files: NSObject, WKURLSchemeHandler {
    let root: URL
    init(root: URL) { self.root = root.standardizedFileURL }
    static let mime: [String: String] = [
        "html": "text/html; charset=utf-8", "js": "text/javascript; charset=utf-8", "mjs": "text/javascript; charset=utf-8",
        "css": "text/css; charset=utf-8", "json": "application/json", "ttf": "font/ttf", "otf": "font/otf",
        "png": "image/png", "svg": "image/svg+xml", "txt": "text/plain; charset=utf-8",
    ]
    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url else { return }
        var path = url.path
        if path.isEmpty || path == "/" { path = "/index.html" }
        let file = root.appendingPathComponent(String(path.dropFirst())).standardizedFileURL
        guard file.path.hasPrefix(root.path + "/"), let data = try? Data(contentsOf: file) else {
            task.didFailWithError(NSError(domain: NSURLErrorDomain, code: NSURLErrorFileDoesNotExist)); return
        }
        let type = Files.mime[file.pathExtension.lowercased()] ?? "application/octet-stream"
        let resp = HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: [
            "Content-Type": type, "Content-Length": "\(data.count)", "Cache-Control": "no-store",
        ])!
        task.didReceive(resp); task.didReceive(data); task.didFinish()
    }
    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}
}

// The window of a self-test: it is in sight, so that pictures of it are right, but it never takes the keyboard or a click.
// What somebody types or presses meanwhile stays in the program they are using.
final class QuietWindow: NSWindow {
    override var canBecomeKey: Bool { false }
    override var canBecomeMain: Bool { false }
}

final class AppDelegate: NSObject, NSApplicationDelegate, WKScriptMessageHandlerWithReply, WKNavigationDelegate, WKUIDelegate, NSWindowDelegate {
    // the page's file field (a colour theme)
    func webView(_ w: WKWebView, runOpenPanelWith p: WKOpenPanelParameters, initiatedByFrame f: WKFrameInfo, completionHandler done: @escaping ([URL]?) -> Void) {
        let o = NSOpenPanel(); o.allowedContentTypes = [.svg, .json]
        done(launch.selftest == nil && o.runModal() == .OK ? o.urls : nil)
    }
    let launch = Launch()
    var window: NSWindow!
    var web: WKWebView!
    var store: Store!
    let linguist = Linguist()
    let assist = Assist()
    let remind = Remind()
    // in a test the calendars are a file in its data folder; the real ones are never opened
    lazy var calendars = Calendars(testFile: launch.selftest == nil ? nil : launch.dataDir.appendingPathComponent("calendars.json"))
    let backupQueue = DispatchQueue(label: "flugschreiber.backup", qos: .userInitiated)   // one copy at a time
    var quitting = false
    var appearanceWatch: NSKeyValueObservation?

    func applicationDidFinishLaunching(_ note: Notification) {
        store = Store(dir: launch.dataDir)
        if launch.selftest == nil { store.dailyBackup() }
        if let out = launch.selftest { try? FileManager.default.createDirectory(at: out, withIntermediateDirectories: true) }
        buildMenu()
        // before the app has finished starting, so that a click on a reminder that starts the app is not missed
        if launch.selftest == nil {
            remind.clicked = { [weak self] in self?.showPlanner() }
            remind.start()
        }
        calendars.changed = { [weak self] in self?.js("window.fsCommand && window.fsCommand('calchanged')") }

        let cfg = WKWebViewConfiguration()
        cfg.setURLSchemeHandler(Files(root: launch.webDir), forURLScheme: "flug")
        cfg.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "flug")
        cfg.preferences.setValue(true, forKey: "developerExtrasEnabled")
        // the self-test may run behind other windows: its timers must not be slowed down there
        if launch.selftest != nil, #available(macOS 14.0, *) { cfg.preferences.inactiveSchedulingPolicy = .none }
        web = WKWebView(frame: .zero, configuration: cfg)
        // the self-test must also run when its window is hidden behind others or on another Space: keep the page awake there
        if launch.selftest != nil {
            let sel = NSSelectorFromString("_setWindowOcclusionDetectionEnabled:")
            if web.responds(to: sel) { typealias Fn = @convention(c) (AnyObject, Selector, Bool) -> Void; unsafeBitCast(web.method(for: sel), to: Fn.self)(web, sel, false) }
        }
        web.navigationDelegate = self; web.uiDelegate = self
        web.setValue(false, forKey: "drawsBackground")
        if #available(macOS 13.3, *) { web.isInspectable = true }
        web.appearance = NSApp.effectiveAppearance
        appearanceWatch = NSApp.observe(\.effectiveAppearance) { [weak self] _, _ in
            DispatchQueue.main.async { self?.web.appearance = NSApp.effectiveAppearance }
        }

        var frame = NSRect(x: 120, y: 120, width: 1280, height: 820)
        if launch.selftest != nil, let size = ProcessInfo.processInfo.environment["FLUG_TEST_SIZE"]?.split(separator: "x").compactMap({ Double($0) }), size.count == 2 {
            frame.size = NSSize(width: size[0], height: size[1])       // the self-test looks at a narrow window as well
        }
        let quiet = launch.selftest != nil && !launch.keys
        window = (quiet ? QuietWindow.self : NSWindow.self).init(contentRect: frame, styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView], backing: .buffered, defer: false)
        window.ignoresMouseEvents = quiet
        window.title = "Flugschreiber"
        window.titleVisibility = .hidden
        window.titlebarAppearsTransparent = true
        // no title bar: the page fills the whole window and its own header moves it (sys.drag, sys.fullscreen)
        for b in [NSWindow.ButtonType.closeButton, .miniaturizeButton, .zoomButton] { window.standardWindowButton(b)?.isHidden = true }
        window.collectionBehavior.insert(.fullScreenPrimary)
        window.backgroundColor = NSColor(srgbRed: 0x0d / 255, green: 0x0d / 255, blue: 0x0c / 255, alpha: 1)
        window.appearance = NSAppearance(named: .darkAqua)   // the header is ink in both themes
        window.minSize = NSSize(width: 860, height: 520)
        window.contentView = web
        window.delegate = self
        window.isReleasedWhenClosed = false
        if launch.selftest == nil {
            window.center()
            window.setFrameAutosaveName("FlugschreiberMain")
        }
        assist.send = { [weak self] m in self?.js("window.fsAssist && window.fsAssist(\(Self.json(m)))") }
        web.load(URLRequest(url: URL(string: "flug://app/index.html")!))
        if launch.selftest != nil {
            // only the run that sends real key presses takes the keyboard; the others stay out of the way
            if launch.keys { window.makeKeyAndOrderFront(nil); NSApp.activate(ignoringOtherApps: true) } else { window.orderBack(nil) }   // behind every other window: it keeps drawing there
            DispatchQueue.main.asyncAfter(deadline: .now() + 300) { print("SELFTEST timed out"); exit(2) }
        } else if launch.importing {
            window.orderFrontRegardless()          // an import run from the command line: do the work, do not take the keyboard
        } else {
            window.makeKeyAndOrderFront(nil)
            NSApp.activate(ignoringOtherApps: true)
        }
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
    func applicationSupportsSecureRestorableState(_ app: NSApplication) -> Bool { true }

    // let the page write whatever is still waiting before the app goes
    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        if quitting || web == nil { return .terminateNow }
        quitting = true
        var replied = false
        let done = { if !replied { replied = true; NSApp.reply(toApplicationShouldTerminate: true) } }
        web.callAsyncJavaScript("if (window.fsFlush) await window.fsFlush();", arguments: [:], in: nil, in: .page) { _ in done() }
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { done() }
        return .terminateLater
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { print("load failed: \(error)") }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { print("load failed: \(error)") }
    // the page never leaves the app: links open in the browser
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if let u = action.request.url, u.scheme == "flug" || u.scheme == "about" { decisionHandler(.allow); return }
        if let u = action.request.url, ["http", "https", "mailto"].contains(u.scheme ?? ""), launch.selftest == nil { NSWorkspace.shared.open(u) }
        decisionHandler(.cancel)
    }

    func js(_ code: String) { web.evaluateJavaScript(code, completionHandler: nil) }
    // from a reminder: the app comes forward on the planner, as soon as the page has built itself
    func showPlanner() {
        NSApp.activate(ignoringOtherApps: true)
        window?.deminiaturize(nil); window?.makeKeyAndOrderFront(nil)
        web?.callAsyncJavaScript("""
            for (let i = 0; i < 100 && !(window.fsCommand && document.querySelector('#tabs *') && document.querySelector('.page.on')); i++) await new Promise((r) => setTimeout(r, 100));
            if (window.fsCommand) window.fsCommand('planner');
            """, arguments: [:], in: nil, in: .page, completionHandler: nil)
    }

    // an answer that is given once: the real one, or this one if the real one does not come in time
    static func once(_ reply: @escaping (Any) -> Void, within seconds: TimeInterval, else late: Any) -> (Any) -> Void {
        var open = true
        let one: (Any) -> Void = { if open { open = false; reply($0) } }
        DispatchQueue.main.asyncAfter(deadline: .now() + seconds) { one(late) }
        return one
    }
    // work off the main thread, answer on it; the answer is written out as JSON over there too, a whole backup can be large
    private func work(_ queue: DispatchQueue, _ seconds: TimeInterval, _ reply: @escaping (Any?, String?) -> Void, else late: [String: Any], _ job: @escaping () -> Any) {
        let one = Self.once({ reply($0, nil) }, within: seconds, else: Self.json(late))
        queue.async { let r = Self.json(job()); DispatchQueue.main.async { one(r) } }
    }
    // a file name that stays in its folder
    static func fileName(_ s: String) -> String {
        let n = s.components(separatedBy: CharacterSet(charactersIn: "/:\\").union(.controlCharacters)).joined(separator: "-").trimmingCharacters(in: CharacterSet(charactersIn: ". "))
        return n.isEmpty ? "Flugschreiber" : String(n.prefix(120))
    }
    // one file where the person chooses; in the self-test into exports/ in the test folder
    private func saveFile(_ name: String, _ data: Data?, _ ok: @escaping (Any) -> Void) {
        let write: (URL) -> Void = { u in
            do { guard let d = data else { throw CocoaError(.fileWriteUnknown) }; try d.write(to: u, options: .atomic); ok(["ok": true, "path": u.path, "cancelled": false, "error": ""]) }
            catch { ok(["ok": false, "path": "", "cancelled": false, "error": error.localizedDescription]) }
        }
        if let out = launch.selftest {
            let folder = out.appendingPathComponent("exports")
            try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            write(folder.appendingPathComponent(name)); return
        }
        let p = NSSavePanel(); p.nameFieldStringValue = name; p.canCreateDirectories = true
        p.beginSheetModal(for: window) { r in
            if r == .OK, let u = p.url { write(u) } else { ok(["ok": false, "path": "", "cancelled": true, "error": ""]) }
        }
    }
    private static func readArchive(_ u: URL) -> [String: Any] {
        let fail: (String) -> [String: Any] = { ["ok": false, "archive": NSNull(), "path": u.path, "cancelled": false, "error": $0] }
        guard let size = (try? u.resourceValues(forKeys: [.fileSizeKey]))?.fileSize else { return fail("the file cannot be read") }
        guard size < 500_000_000, let d = try? Data(contentsOf: u) else { return fail("the file cannot be read") }
        guard let o = try? JSONSerialization.jsonObject(with: d) as? [String: Any] else { return fail("this is not a Flugschreiber file") }
        return ["ok": true, "archive": o, "path": u.path, "cancelled": false, "error": ""]
    }

    static func json(_ obj: Any) -> String {
        guard let d = try? JSONSerialization.data(withJSONObject: obj, options: [.fragmentsAllowed]), let s = String(data: d, encoding: .utf8) else { return "null" }
        return s
    }

    // MARK: bridge. The page sends { cmd, json } and gets a JSON string back.
    func userContentController(_ c: WKUserContentController, didReceive message: WKScriptMessage, replyHandler: @escaping (Any?, String?) -> Void) {
        guard let body = message.body as? [String: Any], let cmd = body["cmd"] as? String else { replyHandler(nil, "bad message"); return }
        var args: [String: Any] = [:]
        if let j = body["json"] as? String, let d = j.data(using: .utf8), let o = try? JSONSerialization.jsonObject(with: d) as? [String: Any] { args = o }
        let ok: (Any) -> Void = { replyHandler(Self.json($0), nil) }
        let str: (String) -> String = { (args[$0] as? String) ?? "" }
        let test = launch.selftest

        switch cmd {
        case "sys.info":
            ok(["version": kVersion, "selftest": test != nil, "phase": launch.phase, "dataDir": store.dir.path,
                "backups": store.backupCount(), "languages": linguist.languages(),
                "apple": Assist.appleTrouble(), "testEndpoint": ProcessInfo.processInfo.environment["FLUG_TEST_ENDPOINT"] ?? "",
                "keys": launch.keys, "importFolder": launch.importFolder, "importNotes": launch.importNotes, "importShows": launch.importShows])
        case "import.pick":
            // choose a folder (or a single document) to bring in
            let p = NSOpenPanel(); p.canChooseDirectories = true; p.canChooseFiles = false; p.allowsMultipleSelection = false
            p.message = "Choose a folder of applications or documents"; p.prompt = "Import"
            p.beginSheetModal(for: window) { r in ok(r == .OK ? (p.url?.path ?? "") : "") }
        case "import.scan":
            let u = URL(fileURLWithPath: str("path"))
            DispatchQueue.global(qos: .userInitiated).async {
                let r = Importer.scan(u)
                DispatchQueue.main.async { ok(r) }
            }
        case "import.appleNotes":
            // a file that already holds the export (given at launch), or ask the Notes app now
            let file = str("file")
            DispatchQueue.global(qos: .userInitiated).async {
                var r: [String: Any] = ["error": "no export script"]
                if !file.isEmpty {
                    if let d = try? Data(contentsOf: URL(fileURLWithPath: file)), let o = try? JSONSerialization.jsonObject(with: d) as? [String: Any] { r = o } else { r = ["error": "cannot read " + file] }
                } else if let s = Bundle.main.url(forResource: "notes-export", withExtension: "js") { r = Importer.appleNotes(script: s) }
                DispatchQueue.main.async { ok(r) }
            }
        case "sys.quit":
            if launch.importing || test != nil { ok(true); DispatchQueue.main.asyncAfter(deadline: .now() + 0.3) { NSApp.terminate(nil) } } else { ok(false) }
        case "sys.key":
            // self-test only: a real key press, sent through the app the way the keyboard would send it
            guard launch.selftest != nil, let chars = args["chars"] as? String else { ok(false); return }
            var flags: NSEvent.ModifierFlags = []
            for m in (args["mods"] as? [String] ?? []) { if m == "cmd" { flags.insert(.command) }; if m == "shift" { flags.insert(.shift) }; if m == "alt" { flags.insert(.option) } }
            let code = UInt16(args["code"] as? Int ?? 0)
            for type in [NSEvent.EventType.keyDown, .keyUp] {
                if let ev = NSEvent.keyEvent(with: type, location: .zero, modifierFlags: flags, timestamp: ProcessInfo.processInfo.systemUptime,
                                             windowNumber: window.windowNumber, context: nil, characters: chars,
                                             charactersIgnoringModifiers: (args["plain"] as? String) ?? chars.lowercased(), isARepeat: false, keyCode: code) { NSApp.sendEvent(ev) }
            }
            ok(window.isKeyWindow)
        case "sys.mouse":
            // self-test with --keys only: the Mac's own pointer, moved and pressed at a place in the page (x, y from its top left).
            // Nothing is sent unless this window is in front and is the top window at that point, so a click can never land elsewhere.
            guard launch.selftest != nil, launch.keys, window.isKeyWindow, NSApp.isActive else { ok(false); return }
            let kind = str("type")
            if kind == "where" { let m = NSEvent.mouseLocation; ok(["x": m.x, "y": m.y]); return }
            let primaryH = NSScreen.screens.first?.frame.height ?? 0
            if kind == "back" {      // put the pointer back where the person left it
                let bx = CGFloat((args["x"] as? NSNumber)?.doubleValue ?? 0), by = CGFloat((args["y"] as? NSNumber)?.doubleValue ?? 0)
                CGEvent(mouseEventSource: nil, mouseType: .mouseMoved, mouseCursorPosition: CGPoint(x: bx, y: primaryH - by), mouseButton: .left)?.post(tap: .cghidEventTap)
                ok(true); return
            }
            let x = CGFloat((args["x"] as? NSNumber)?.doubleValue ?? 0), y = CGFloat((args["y"] as? NSNumber)?.doubleValue ?? 0)
            let inWindow = web.convert(NSPoint(x: x, y: web.isFlipped ? y : web.bounds.height - y), to: nil)
            let onScreen = window.convertPoint(toScreen: inWindow)
            guard NSWindow.windowNumber(at: onScreen, belowWindowWithWindowNumber: 0) == window.windowNumber else { ok(false); return }
            let cg = CGPoint(x: onScreen.x, y: primaryH - onScreen.y)
            if kind == "scroll" {
                CGEvent(scrollWheelEvent2Source: nil, units: .pixel, wheelCount: 1, wheel1: Int32((args["dy"] as? NSNumber)?.intValue ?? 0), wheel2: 0, wheel3: 0)?.post(tap: .cghidEventTap)
                ok(true); return
            }
            let types: [String: (CGEventType, CGMouseButton)] = ["move": (.mouseMoved, .left), "down": (.leftMouseDown, .left), "up": (.leftMouseUp, .left), "drag": (.leftMouseDragged, .left),
                                                                 "rdown": (.rightMouseDown, .right), "rup": (.rightMouseUp, .right)]
            guard let t = types[kind], let ev = CGEvent(mouseEventSource: nil, mouseType: t.0, mouseCursorPosition: cg, mouseButton: t.1) else { ok(false); return }
            if kind != "move" { ev.setIntegerValueField(.mouseEventClickState, value: Int64((args["clicks"] as? Int) ?? 1)) }
            ev.post(tap: .cghidEventTap)
            ok(true)
        case "sys.press":
            // self-test with --keys only: a key of the real keyboard (by its key code), with modifiers, through the whole system
            guard launch.selftest != nil, launch.keys, window.isKeyWindow, NSApp.isActive else { ok(false); return }
            let code = CGKeyCode((args["code"] as? NSNumber)?.intValue ?? 0)
            var flags: CGEventFlags = []
            for m in (args["mods"] as? [String] ?? []) { if m == "cmd" { flags.insert(.maskCommand) }; if m == "shift" { flags.insert(.maskShift) }; if m == "alt" { flags.insert(.maskAlternate) }; if m == "ctrl" { flags.insert(.maskControl) } }
            for down in [true, false] { if let ev = CGEvent(keyboardEventSource: nil, virtualKey: code, keyDown: down) { ev.flags = flags; ev.post(tap: .cghidEventTap) } }
            ok(true)
        case "sys.menuKeys":
            // every menu item that has a shortcut: its command, its key and its modifiers
            var out: [[String: Any]] = []
            func walkKeys(_ m: NSMenu) {
                for i in m.items {
                    if let c = i.representedObject as? String, !i.keyEquivalent.isEmpty {
                        var mods: [String] = []
                        if i.keyEquivalentModifierMask.contains(.command) { mods.append("cmd") }
                        if i.keyEquivalentModifierMask.contains(.shift) { mods.append("shift") }
                        if i.keyEquivalentModifierMask.contains(.option) { mods.append("alt") }
                        if i.keyEquivalentModifierMask.contains(.control) { mods.append("ctrl") }
                        out.append(["cmd": c, "key": i.keyEquivalent, "mods": mods, "title": i.title])
                    }
                    if let sub = i.submenu { walkKeys(sub) }
                }
            }
            if let m = NSApp.mainMenu { walkKeys(m) }
            ok(out)
        case "sys.menuCommands":
            // every command name the menu bar can send, so the self-test can check the page knows them all
            var names: [String] = []
            func walk(_ m: NSMenu) { for i in m.items { if let c = i.representedObject as? String { names.append(c) }; if let sub = i.submenu { walk(sub) } } }
            if let m = NSApp.mainMenu { walk(m) }
            ok(names)
        case "sys.log":
            print("[page] " + str("msg")); ok(true)
        case "store.load": ok(store.load())
        case "store.saveLibrary": ok(store.saveLibrary(args["library"] ?? [:], overDamaged: (args["overDamaged"] as? Bool) ?? false))
        case "store.saveState": ok(store.saveState(args["state"] ?? [:]))
        case "store.saveNote": ok(store.saveNote((args["note"] as? [String: Any]) ?? [:]))
        case "store.deleteNote": ok(store.deleteNote(str("id")))
        case "store.saveVersion": ok(store.saveVersion(noteId: str("noteId"), version: (args["version"] as? [String: Any]) ?? [:]))
        case "store.versions": ok(store.versions(noteId: str("noteId"), withBody: false))
        case "store.version": ok(store.version(noteId: str("noteId"), ts: (args["ts"] as? NSNumber)?.int64Value ?? 0) ?? NSNull())
        case "store.deleteVersion": ok(store.deleteVersion(noteId: str("noteId"), ts: (args["ts"] as? NSNumber)?.int64Value ?? 0))

        case "net.read": PageRead.read(str("url")) { ok($0) }

        case "backup.now":
            work(backupQueue, 300, replyHandler, else: ["ok": false, "path": "", "name": "", "error": "the copy is taking too long"]) { [store] in store!.backupNow() }
        case "backup.list": ok(store.backupList())
        case "backup.read":
            let name = str("name")
            work(.global(qos: .userInitiated), 60, replyHandler, else: ["ok": false, "library": NSNull(), "notes": [Any](), "error": "the backup is taking too long to read"]) { [store] in store!.backupRead(name) }
        case "backup.mirror":
            // the folder may be on a disk or a server that has stopped answering; that must not hold up the other copies
            let to = str("dir")
            work(.global(qos: .utility), 120, replyHandler, else: ["ok": false, "path": "", "error": "the folder does not answer"]) { [store] in store!.backupMirror(to) }
        case "backup.save":
            let archive = args["archive"] as? [String: Any]
            let data = archive.flatMap { try? JSONSerialization.data(withJSONObject: $0, options: [.prettyPrinted, .sortedKeys]) }
            if data == nil { ok(["ok": false, "path": "", "cancelled": false, "error": "there is nothing to save"]) }
            else { saveFile(Self.fileName(str("name")) + ".flugschreiber.json", data, ok) }
        case "backup.open":
            let none: [String: Any] = ["ok": false, "archive": NSNull(), "path": "", "cancelled": true, "error": ""]
            let late: [String: Any] = ["ok": false, "archive": NSNull(), "path": "", "cancelled": false, "error": "the file is taking too long to read"]
            if test != nil {
                let path = str("path")
                if path.isEmpty { ok(none) } else { work(.global(), 60, replyHandler, else: late) { Self.readArchive(URL(fileURLWithPath: path)) } }
            } else {
                let p = NSOpenPanel(); p.canChooseDirectories = false; p.canChooseFiles = true; p.allowsMultipleSelection = false
                p.allowedContentTypes = [.json]; p.message = "Choose a saved notebook or backup (.flugschreiber.json)"; p.prompt = "Open"
                p.beginSheetModal(for: window) { r in
                    if r == .OK, let u = p.url { self.work(.global(qos: .userInitiated), 60, replyHandler, else: late) { Self.readArchive(u) } } else { ok(none) }
                }
            }
        case "sys.pickFolder":
            if test != nil {
                let u = store.dir.appendingPathComponent("picked")
                try? FileManager.default.createDirectory(at: u, withIntermediateDirectories: true)
                ok(["path": u.path])
            } else {
                let p = NSOpenPanel(); p.canChooseDirectories = true; p.canChooseFiles = false; p.canCreateDirectories = true; p.allowsMultipleSelection = false
                p.prompt = "Choose"
                p.beginSheetModal(for: window) { r in ok(["path": r == .OK ? (p.url?.path ?? "") : ""]) }
            }
        case "sys.saveText": saveFile(Self.fileName(str("name")), str("text").data(using: .utf8), ok)

        case "remind.set":
            let items = (args["items"] as? [[String: Any]]) ?? []
            if let out = test {
                let list = Remind.clean(items).map { ["id": $0.id, "title": $0.title, "body": $0.body, "at": Int64($0.at.timeIntervalSince1970 * 1000)] as [String: Any] }
                let done = (try? Self.json(list).write(to: out.appendingPathComponent("reminders.json"), atomically: true, encoding: .utf8)) != nil
                ok(["ok": done, "scheduled": list.count, "permission": "granted", "error": ""])
            } else {
                // the Mac may be waiting for the person to answer its question: the list is put in place when they do
                remind.set(items, Self.once(ok, within: 20, else: ["ok": false, "scheduled": 0, "permission": "unknown", "error": "the Mac has not been told yet whether Flugschreiber may send notifications"]))
            }
        // the calendars of this Mac, Google's among them (Calendars.swift). Only cal.ask can bring up the question of macOS.
        case "cal.state": calendars.state(Self.once(ok, within: 5, else: ["permission": "unknown"]))
        case "cal.ask": calendars.ask(ok)
        case "cal.list", "cal.events", "cal.find", "cal.save", "cal.remove", "cal.restore": calendars.run(cmd, args, ok)
        case "cal.settings": ok(["ok": test != nil ? true : Calendars.openSettings(str("what"))])
        case "cal.test": ok(test == nil ? NSNull() : calendars.test(args["store"] as? [String: Any]))

        case "remind.state":
            if test != nil { ok(["permission": "granted"]) } else { remind.state(Self.once(ok, within: 5, else: ["permission": "unknown"])) }

        case "ling.check":
            linguist.check(text: str("text"), language: str("language"), grammar: (args["grammar"] as? Bool) ?? true) { ok($0) }
        case "ling.pos": ok(linguist.partsOfSpeech(text: str("text")))
        case "ling.neighbors": ok(linguist.neighbors(word: str("word"), language: str("language")))
        case "ling.complete": ok(linguist.complete(prefix: str("prefix")))
        case "ling.names":
            let texts = args["texts"] as? [String] ?? []
            DispatchQueue.global(qos: .userInitiated).async {
                let found = Linguist.names(texts: texts)
                DispatchQueue.main.async { ok(found) }
            }

        case "assist.models": assist.models(endpoint: str("endpoint")) { ok($0) }
        case "assist.chat":
            assist.chat(id: str("id"), endpoint: str("endpoint"), model: str("model"),
                        messages: (args["messages"] as? [[String: Any]]) ?? [], temperature: (args["temperature"] as? Double) ?? 0.4)
            ok(true)
        case "assist.cancel": assist.cancel(id: str("id")); ok(true)

        case "sys.copy":
            NSPasteboard.general.clearContents(); NSPasteboard.general.setString(str("text"), forType: .string); ok(true)
        case "sys.drag":
            // the mouse-down that asked for this is still the current event: AppKit moves the window with the pointer
            if test == nil, let e = NSApp.currentEvent, e.type == .leftMouseDown || e.type == .leftMouseDragged { window.performDrag(with: e) }
            ok(true)
        case "sys.fullscreen": if test == nil { window.toggleFullScreen(nil) }; ok(true)
        case "sys.frame": ok(["window": window.frame.height, "web": web.frame.height, "buttons": window.standardWindowButton(.closeButton)?.isHidden ?? true])
        case "sys.clipboard": ok(NSPasteboard.general.string(forType: .string) ?? "")
        case "sys.theme":
            let size = (try? FileManager.default.attributesOfItem(atPath: launch.themeFile.path))?[.size] as? Int ?? 0
            ok(size > 0 && size <= 65536 ? (try? String(contentsOf: launch.themeFile, encoding: .utf8)) ?? "" : "")
        case "sys.themeSave":
            let f = launch.themeFile, s = str("text")
            if s.isEmpty { try? FileManager.default.removeItem(at: f) } else if s.utf8.count <= 65536 {
                try? FileManager.default.createDirectory(at: f.deletingLastPathComponent(), withIntermediateDirectories: true)
                try? Data(s.utf8).write(to: f, options: .atomic)
            }
            ok(true)
        case "sys.open":
            if test == nil, let u = URL(string: str("url")), ["http", "https", "mailto"].contains(u.scheme ?? "") { NSWorkspace.shared.open(u) }
            ok(true)
        case "sys.reveal":
            let path = str("path")
            let target = path.isEmpty ? store.dir : URL(fileURLWithPath: path)
            let there = FileManager.default.fileExists(atPath: target.path)
            if test == nil && there { NSWorkspace.shared.activateFileViewerSelecting([target]) }
            ok(there)
        case "sys.export":
            // one text file, where the person chooses (in the self-test: into the test folder)
            let name = str("name").replacingOccurrences(of: "/", with: "-")
            if let out = test {
                let u = out.appendingPathComponent("export-" + name)
                ok((try? str("text").write(to: u, atomically: true, encoding: .utf8)) != nil ? u.path : "")
            } else {
                let p = NSSavePanel(); p.nameFieldStringValue = name; p.canCreateDirectories = true
                p.beginSheetModal(for: window) { r in
                    if r == .OK, let u = p.url, (try? self.str2(args, "text").write(to: u, atomically: true, encoding: .utf8)) != nil { ok(u.path) } else { ok("") }
                }
            }
        case "sys.exportAll":
            let files = (args["files"] as? [[String: Any]]) ?? []
            let write: (URL) -> Int = { root in
                var n = 0
                for f in files {
                    guard let rel = f["path"] as? String, let text = f["text"] as? String else { continue }
                    let parts = rel.split(separator: "/").map { $0.replacingOccurrences(of: "..", with: "-") }
                    var u = root; for p in parts { u.appendPathComponent(p) }
                    try? FileManager.default.createDirectory(at: u.deletingLastPathComponent(), withIntermediateDirectories: true)
                    if (try? text.write(to: u, atomically: true, encoding: .utf8)) != nil { n += 1 }
                }
                return n
            }
            if let out = test { ok(write(out.appendingPathComponent("export-all"))) }
            else {
                let p = NSOpenPanel(); p.canChooseDirectories = true; p.canChooseFiles = false; p.canCreateDirectories = true
                p.prompt = "Export here"
                p.beginSheetModal(for: window) { r in
                    if r == .OK, let u = p.url { ok(write(u.appendingPathComponent("Flugschreiber export"))) } else { ok(0) }
                }
            }
        case "sys.snapshot":
            guard let out = test else { ok(false); return }
            let name = str("name").replacingOccurrences(of: "/", with: "-")
            web.takeSnapshot(with: nil) { image, _ in
                if let image = image, let tiff = image.tiffRepresentation, let rep = NSBitmapImageRep(data: tiff),
                   let png = rep.representation(using: .png, properties: [:]) {
                    try? png.write(to: out.appendingPathComponent(name + ".png"))
                    ok(true)
                } else { ok(false) }
            }
        case "sys.testDone":
            let failed = (args["failed"] as? Int) ?? 1
            let passed = (args["passed"] as? Int) ?? 0
            if let out = test, let log = args["log"] as? String {
                try? log.write(to: out.appendingPathComponent("phase\(launch.phase).log"), atomically: true, encoding: .utf8)
            }
            print("SELFTEST phase \(launch.phase): \(passed) passed, \(failed) failed")
            ok(true)
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) { exit(failed == 0 ? 0 : 1) }
        default:
            replyHandler(nil, "unknown command " + cmd)
        }
    }
    private func str2(_ a: [String: Any], _ k: String) -> String { (a[k] as? String) ?? "" }

    // MARK: menu. Every item hands a command name to the page, so the menu and the interface cannot disagree.
    @objc func command(_ sender: NSMenuItem) {
        guard let name = sender.representedObject as? String else { return }
        js("window.fsCommand && window.fsCommand(\(Self.json(name)))")
    }

    private func item(_ title: String, _ cmd: String, _ key: String = "", _ mods: NSEvent.ModifierFlags = [.command]) -> NSMenuItem {
        let i = NSMenuItem(title: title, action: #selector(command(_:)), keyEquivalent: key)
        i.keyEquivalentModifierMask = mods; i.representedObject = cmd; i.target = self
        return i
    }

    private func buildMenu() {
        let main = NSMenu()
        func add(_ title: String, _ items: [NSMenuItem]) {
            let m = NSMenu(title: title); for i in items { m.addItem(i) }
            let top = NSMenuItem(); top.submenu = m; main.addItem(top)
        }
        let sep = { NSMenuItem.separator() }
        add("Flugschreiber", [
            NSMenuItem(title: "About Flugschreiber", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: ""),
            sep(), item("Setup…", "page:setup", ","), sep(),
            NSMenuItem(title: "Hide Flugschreiber", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h"),
            NSMenuItem(title: "Quit Flugschreiber", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q"),
        ])
        add("File", [
            item("New Note", "newNote", "n"), item("Quick Thought", "quickThought", "n", [.command, .shift]),
            item("New Notebook", "newNotebook"), item("New Application", "newApplication", "n", [.command, .option]),
            item("New Application from Call Text…", "fromCall"), item("Read an Open Call Link…", "readlink", "l", [.command, .shift]),
            item("New Event", "newevent", "e", [.command, .shift]), item("New from Template…", "templates", "t", [.command, .shift]), sep(),
            item("Save Version", "saveVersion", "s"), sep(),
            item("Copy Clean Text", "copyClean", "c", [.command, .shift]),
            item("Keep as a Patch (exact text)", "patch", "p", [.command, .shift]),
            item("Export Note…", "exportNote", "e"), item("Export Everything…", "exportAll"), sep(),
            item("Import a Folder of Documents…", "importFolder"), item("Import from the Notes App", "importAppleNotes"), item("Bring in Shows from a Web Page…", "shows"),
            item("Paste as a New Note", "pasteNew", "v", [.command, .shift]), sep(),
            item("Back Up Notes Now", "backup"), item("Restore…", "restore"), sep(),
            item("Move Note to Trash", "trashNote"),
        ])
        add("Edit", [
            item("Undo", "undo", "z"),
            item("Redo", "redo", "z", [.command, .shift]),
            sep(),
            NSMenuItem(title: "Cut", action: #selector(NSText.cut(_:)), keyEquivalent: "x"),
            NSMenuItem(title: "Copy", action: #selector(NSText.copy(_:)), keyEquivalent: "c"),
            NSMenuItem(title: "Paste", action: #selector(NSText.paste(_:)), keyEquivalent: "v"),
            NSMenuItem(title: "Select All", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a"),
            sep(), item("Find in Note", "find", "f"), item("Search All Notes", "search", "f", [.command, .shift]),
            item("Go to Anything…", "palette", "k"),
        ])
        add("Write", [
            item("Check Spelling and Grammar", "check", ";"), item("Review One by One", "review", ";", [.command, .shift]),
            item("Fix at Cursor", "fixHere", "."), item("Lens", "lens", "l"), sep(),
            item("Nearby Words", "nearby", "y", [.command, .shift]), item("Read Back", "reader", "r", [.command, .shift]), sep(),
            item("Previous Section", "prevMarker", String(UnicodeScalar(NSUpArrowFunctionKey)!), [.command, .option]),
            item("Next Section", "nextMarker", String(UnicodeScalar(NSDownArrowFunctionKey)!), [.command, .option]),
            item("Move Section Up", "sectionUp", String(UnicodeScalar(NSUpArrowFunctionKey)!), [.command, .control]),
            item("Move Section Down", "sectionDown", String(UnicodeScalar(NSDownArrowFunctionKey)!), [.command, .control]),
        ])
        add("View", [
            item("Write", "page:write", "1"), item("Planner", "page:planner", "2"), item("Board", "page:board", "3"), item("Dossier", "page:dossier", "4"),
            item("Review", "page:review", "5"), item("Setup", "page:setup", "6"), item("Organise", "page:organise", "7"), item("Ask", "page:ask", "8"), sep(),
            item("Focus", "focus", "\\"), item("Inspector", "inspector", "i"), item("Sections", "markers", "m", [.command, .shift]), sep(),
            item("Dark / Light", "theme", "d", [.command, .shift]),
            item("Next Colours", "colours", "c", [.command, .option]),
            item("Bigger Text", "bigger", "+"), item("Smaller Text", "smaller", "-"),
        ])
        add("Window", [
            NSMenuItem(title: "Close", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w"),
            NSMenuItem(title: "Minimize", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m"),
            { let f = NSMenuItem(title: "Enter Full Screen", action: #selector(NSWindow.toggleFullScreen(_:)), keyEquivalent: "f"); f.keyEquivalentModifierMask = [.command, .control]; return f }(),
            NSMenuItem(title: "Zoom", action: #selector(NSWindow.performZoom(_:)), keyEquivalent: ""),
        ])
        add("Help", [item("Flugschreiber Help", "help", "")])
        NSApp.mainMenu = main
    }
}

// Flugschreiber --scan <folder> <out.json>: only read a folder the way the importer would, and write what was read
if let i = CommandLine.arguments.firstIndex(of: "--scan"), i + 2 < CommandLine.arguments.count {
    let r = Importer.scan(URL(fileURLWithPath: CommandLine.arguments[i + 1]))
    if let d = try? JSONSerialization.data(withJSONObject: r, options: [.prettyPrinted]) { try? d.write(to: URL(fileURLWithPath: CommandLine.arguments[i + 2])) }
    exit(0)
}
let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
// a self-test runs beside somebody's work: it must not take their keyboard (what they type would land in the test)
app.setActivationPolicy(delegate.launch.selftest != nil && !delegate.launch.keys ? .accessory : .regular)
app.run()
