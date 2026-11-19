// Tongval — native shell: WKWebView + Dutch speech (AVSpeechSynthesizer) + listening (SFSpeechRecognizer nl-NL)
// + progress file in ~/Library/Application Support/Tongval/progress.json
import Cocoa
import WebKit
import AVFoundation
import Speech
import CryptoKit

final class Bridge: NSObject, WKScriptMessageHandler, AVSpeechSynthesizerDelegate {
    weak var web: WKWebView?
    let synth = AVSpeechSynthesizer()
    var utterIds: [ObjectIdentifier: Int] = [:]
    // pre-rendered neural (Piper) voices: ~/Library/Application Support/Tongval/voice/<voice>/<sha1>.m4a (+ .json word times)
    let cacheDir: URL
    let playEngine = AVAudioEngine()
    let playerNode = AVAudioPlayerNode()
    let pitchNode = AVAudioUnitTimePitch()
    var playId = 0
    var wordTimers: [Timer] = []
    let selfTest = ProcessInfo.processInfo.environment["TONGVAL_SAY"] != nil   // TONGVAL_SAY="tekst" Tongval → speaks it at launch and logs the source
    let audio = AVAudioEngine()
    var recReq: SFSpeechAudioBufferRecognitionRequest?
    var recTask: SFSpeechRecognitionTask?
    let recognizer = SFSpeechRecognizer(locale: Locale(identifier: "nl-NL"))
    var listenId = 0
    var lastText = ""
    var silenceTimer: Timer?
    var maxTimer: Timer?
    var lastLevel = Date.distantPast
    let dir: URL
    let store: URL

    override init() {
        dir = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("Tongval", isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        store = dir.appendingPathComponent("progress.json")
        cacheDir = dir.appendingPathComponent("voice", isDirectory: true)
        super.init()
        synth.delegate = self
        playEngine.attach(playerNode); playEngine.attach(pitchNode)
        playEngine.connect(playerNode, to: pitchNode, format: nil)
        playEngine.connect(pitchNode, to: playEngine.mainMixerNode, format: nil)
        if #available(macOS 14.0, *) {
            NotificationCenter.default.addObserver(forName: AVSpeechSynthesizer.availableVoicesDidChangeNotification, object: nil, queue: .main) { [weak self] _ in self?.sendVoices() }
        }
    }

    // play log written by the Spreekbuis plug-in: words you heard in your own music
    func spreekbuisPlays() -> String {
        let f = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("Spreekbuis/plays.json")
        guard let d = try? Data(contentsOf: f), (try? JSONSerialization.jsonObject(with: d)) != nil,
              let s = String(data: d, encoding: .utf8) else { return "null" }
        return s
    }

    func savedState() -> String {
        guard let d = try? Data(contentsOf: store),
              (try? JSONSerialization.jsonObject(with: d)) != nil,
              let s = String(data: d, encoding: .utf8) else { return "null" }
        return s
    }

    func save(_ s: String) {
        guard let d = s.data(using: .utf8) else { return }
        try? d.write(to: store, options: .atomic)
        // one backup per day, in case anything ever goes wrong
        let f = DateFormatter(); f.dateFormat = "yyyy-MM-dd"
        let bdir = dir.appendingPathComponent("backups", isDirectory: true)
        try? FileManager.default.createDirectory(at: bdir, withIntermediateDirectories: true)
        let b = bdir.appendingPathComponent("progress-\(f.string(from: Date())).json")
        try? d.write(to: b, options: .atomic)
    }

    func js(_ s: String) {
        DispatchQueue.main.async { self.web?.evaluateJavaScript(s, completionHandler: nil) }
    }
    func jstr(_ s: String) -> String {
        let d = try! JSONSerialization.data(withJSONObject: [s])
        let a = String(data: d, encoding: .utf8)!
        return String(a.dropFirst().dropLast())
    }

    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage) {
        guard let b = m.body as? [String: Any], let cmd = b["cmd"] as? String else { return }
        switch cmd {
        case "speak": speak(b)
        case "stop": stopAll()
        case "listen": listen(b["id"] as? Int ?? 0)
        case "stopListen": finishListening()
        case "save": if let d = b["data"] as? String { save(d) }
        case "voices": sendVoices()
        case "openVoices":
            if let u = URL(string: "x-apple.systempreferences:com.apple.preference.universalaccess?SpokenContent") { NSWorkspace.shared.open(u) }
        default: break
        }
    }

    // MARK: voices
    // Apple voices, best first: premium > enhanced > default(compact); nl-NL preferred over nl-BE.
    func dutchVoices() -> [AVSpeechSynthesisVoice] {
        AVSpeechSynthesisVoice.speechVoices().filter { $0.language.lowercased().hasPrefix("nl") }
            .sorted { score($0) > score($1) }
    }
    func score(_ v: AVSpeechSynthesisVoice) -> Int { v.quality.rawValue * 10 + (v.language == "nl-NL" ? 5 : 0) }

    // Neural voices pre-rendered by tools/render-voice.sh: one folder per <engine>-<voice> in the cache, best first.
    // Engine ranking = the listening-proxy ranking in VOICES.md (higher = better).
    static let engineRank: [String: Int] = ["voxtral": 40, "chatterbox": 30, "xtts": 20, "piper": 10]
    static let engineTitle: [String: String] = ["voxtral": "Voxtral TTS (Mistral)", "chatterbox": "Chatterbox Multilingual", "xtts": "XTTS-v2", "piper": "Piper"]
    struct CacheVoice { let folder: String; let engine: String; let voice: String; let count: Int }
    var cacheMemo: (Date, [CacheVoice])? = nil
    func cacheVoices() -> [CacheVoice] {
        if let m = cacheMemo, Date().timeIntervalSince(m.0) < 2 { return m.1 }   // speak() calls this often
        let fm = FileManager.default
        var out: [CacheVoice] = []
        for n in (try? fm.contentsOfDirectory(atPath: cacheDir.path)) ?? [] where !n.hasPrefix(".") {
            guard let dash = n.firstIndex(of: "-") else { continue }
            let engine = String(n[..<dash]), voice = String(n[n.index(after: dash)...])
            guard Bridge.engineRank[engine] != nil else { continue }
            let count = ((try? fm.contentsOfDirectory(atPath: cacheDir.appendingPathComponent(n).path)) ?? []).filter { $0.hasSuffix(".m4a") }.count
            if count > 0 { out.append(CacheVoice(folder: n, engine: engine, voice: voice, count: count)) }
        }
        out.sort { cacheScore($0) > cacheScore($1) }
        cacheMemo = (Date(), out)
        return out
    }
    func cacheScore(_ v: CacheVoice) -> Int { (Bridge.engineRank[v.engine] ?? 0) * 10 + (cacheLang(v) == "nl-NL" ? 5 : 0) + (v.voice.contains("female") ? 1 : 0) }
    func cacheLang(_ v: CacheVoice) -> String { v.voice.hasPrefix("nl_BE") ? "nl-BE" : "nl-NL" }
    func cacheName(_ v: CacheVoice) -> String {   // piper nl_NL-pim-medium -> Pim; voxtral nl_female -> Nl Female
        if v.engine == "piper" { let p = v.voice.split(separator: "-"); return p.count >= 2 ? p[1].replacingOccurrences(of: "_", with: " ").capitalized : v.voice }
        return v.voice.replacingOccurrences(of: "_", with: " ").capitalized
    }

    func sendVoices() {
        cacheMemo = nil
        var list = dutchVoices().map { ["id": $0.identifier, "name": $0.name, "lang": $0.language, "q": $0.quality.rawValue, "kind": "apple"] as [String: Any] }
        list += cacheVoices().map { ["id": "cache:" + $0.folder, "name": cacheName($0), "lang": cacheLang($0), "q": 2, "kind": "cache",
                                     "engine": $0.engine, "engineTitle": Bridge.engineTitle[$0.engine] ?? $0.engine, "count": $0.count] as [String: Any] }
        if let d = try? JSONSerialization.data(withJSONObject: list), let s = String(data: d, encoding: .utf8) {
            js("TVN.voices(\(s))")
        }
    }

    // cache key = sha1(text trimmed, whitespace collapsed, lower-cased) — same as tools/render_voice.py
    func cacheKey(_ text: String) -> String {
        let norm = text.split(whereSeparator: { $0.isWhitespace }).joined(separator: " ").lowercased()
        return Insecure.SHA1.hash(data: Data(norm.utf8)).map { String(format: "%02x", $0) }.joined()
    }
    func cached(_ voice: String, _ text: String) -> URL? {
        let u = cacheDir.appendingPathComponent(voice).appendingPathComponent(cacheKey(text) + ".m4a")
        return FileManager.default.fileExists(atPath: u.path) ? u : nil
    }

    func stopAll() { synth.stopSpeaking(at: .immediate); stopPlayer() }
    func stopPlayer() {
        wordTimers.forEach { $0.invalidate() }; wordTimers = []
        let id = playId; playId = 0
        if playerNode.isPlaying { playerNode.stop() }
        if id != 0 { js("TVN.end(\(id))") }
    }

    func speak(_ b: [String: Any]) {
        let text = b["text"] as? String ?? ""
        let id = b["id"] as? Int ?? 0
        stopAll()
        let rate = b["rate"] as? Double ?? 1
        let alt = b["alt"] as? Bool ?? false
        let want = b["voice"] as? String ?? ""
        let apple = dutchVoices()
        let cache = cacheVoices()
        // choice: explicit voice > automatic (best pre-rendered neural engine > Apple premium/enhanced/compact).
        // The Apple voice is always the fallback for text that is not in the cache.
        var cacheChoice: String? = nil
        var appleChoice: AVSpeechSynthesisVoice? = nil
        var shiftPitch = false
        if want.hasPrefix("cache:") { cacheChoice = String(want.dropFirst(6)) }
        else if let v = apple.first(where: { $0.identifier == want }) { appleChoice = v }
        else if !cache.isEmpty {
            // speaker B: the second voice of the same (best) engine if rendered, else the best voice pitched up
            let best = cache[0]
            let second = cache.dropFirst().first { $0.engine == best.engine }
            cacheChoice = alt ? (second?.folder ?? best.folder) : best.folder
            shiftPitch = alt && second == nil
        }
        if let cv = cacheChoice, let url = cached(cv, text), playCached(url, text: text, id: id, rate: rate, shiftPitch: shiftPitch) { return }
        // not rendered in that voice yet: any other cached neural voice (best first, pitched up for speaker B) beats the Apple voice
        for v in cache where v.folder != cacheChoice {
            if let url = cached(v.folder, text), playCached(url, text: text, id: id, rate: rate, shiftPitch: alt) { return }
        }
        // Apple voice (also the fallback for anything not pre-rendered)
        let u = AVSpeechUtterance(string: text)
        var v = appleChoice
        if v == nil {
            if alt, apple.count > 1 { v = apple[1] } else { v = apple.first }
            if alt && apple.count <= 1 { u.pitchMultiplier = 1.25 }
        }
        u.voice = v ?? AVSpeechSynthesisVoice(language: "nl-NL")
        if selfTest { NSLog("Tongval voice: apple %@ (%@)", u.voice?.name ?? "?", u.voice?.identifier ?? "?") }
        u.rate = min(AVSpeechUtteranceMaximumSpeechRate, max(AVSpeechUtteranceMinimumSpeechRate, AVSpeechUtteranceDefaultSpeechRate * Float(rate)))
        u.postUtteranceDelay = 0.05
        utterIds[ObjectIdentifier(u)] = id
        synth.speak(u)
    }

    // play a pre-rendered clip (rate without pitch change; +300 cents for the second speaker when only one voice is rendered)
    func playCached(_ url: URL, text: String, id: Int, rate: Double, shiftPitch: Bool) -> Bool {
        guard let file = try? AVAudioFile(forReading: url) else { return false }
        if !playEngine.isRunning { do { try playEngine.start() } catch { return false } }
        if selfTest { NSLog("Tongval voice: cache %@ (%@)", url.deletingLastPathComponent().lastPathComponent, url.lastPathComponent) }
        let r = Float(min(2.0, max(0.5, rate)))
        pitchNode.rate = r
        pitchNode.pitch = shiftPitch ? 300 : 0
        playId = id
        playerNode.scheduleFile(file, at: nil, completionCallbackType: .dataPlayedBack) { [weak self] _ in
            DispatchQueue.main.async {
                guard let self = self, self.playId == id else { return }
                self.playId = 0; self.wordTimers.forEach { $0.invalidate() }; self.wordTimers = []
                self.js("TVN.end(\(id))")
            }
        }
        playerNode.play()
        // word timings from the sidecar json -> same TVN.word events the Apple voice sends
        let j = url.deletingPathExtension().appendingPathExtension("json")
        if let d = try? Data(contentsOf: j), let o = try? JSONSerialization.jsonObject(with: d) as? [String: Any],
           let words = o["words"] as? [[Double]] {
            let chars = Array(text.utf16)
            for w in words where w.count >= 3 {
                let loc = Int(w[0]), len = Int(w[1]), t = w[2] / Double(r)
                guard loc + len <= chars.count else { continue }
                wordTimers.append(Timer.scheduledTimer(withTimeInterval: max(0.001, t), repeats: false) { [weak self] _ in
                    guard let self = self, self.playId == id else { return }
                    self.js("TVN.word(\(id),\(loc),\(len))")
                })
            }
        }
        return true
    }

    func speechSynthesizer(_ s: AVSpeechSynthesizer, willSpeakRangeOfSpeechString r: NSRange, utterance u: AVSpeechUtterance) {
        if let id = utterIds[ObjectIdentifier(u)] { js("TVN.word(\(id),\(r.location),\(r.length))") }
    }
    func speechSynthesizer(_ s: AVSpeechSynthesizer, didFinish u: AVSpeechUtterance) { ended(u) }
    func speechSynthesizer(_ s: AVSpeechSynthesizer, didCancel u: AVSpeechUtterance) { ended(u) }
    func ended(_ u: AVSpeechUtterance) {
        if let id = utterIds.removeValue(forKey: ObjectIdentifier(u)) { js("TVN.end(\(id))") }
    }

    // MARK: listening
    func listen(_ id: Int) {
        finishListening(send: false)
        stopAll()
        listenId = id
        SFSpeechRecognizer.requestAuthorization { st in
            DispatchQueue.main.async {
                guard st == .authorized else {
                    self.fail(id, "Speech recognition is off. Allow Tongval in System Settings → Privacy & Security → Speech Recognition (and Microphone).")
                    return
                }
                AVCaptureDevice.requestAccess(for: .audio) { ok in
                    DispatchQueue.main.async {
                        if ok { self.start(id) } else { self.fail(id, "No microphone access. Allow Tongval in System Settings → Privacy & Security → Microphone.") }
                    }
                }
            }
        }
    }

    func fail(_ id: Int, _ msg: String) {
        if listenId == id { listenId = 0 }
        js("TVN.listenErr(\(id), \(jstr(msg)))")
    }

    func start(_ id: Int) {
        guard listenId == id else { return }
        guard let rec = recognizer, rec.isAvailable else { fail(id, "Dutch speech recognition is not available right now (check your internet connection)."); return }
        let req = SFSpeechAudioBufferRecognitionRequest()
        req.shouldReportPartialResults = true
        req.taskHint = .dictation
        recReq = req
        lastText = ""
        let input = audio.inputNode
        let fmt = input.outputFormat(forBus: 0)
        input.removeTap(onBus: 0)
        input.installTap(onBus: 0, bufferSize: 1024, format: fmt) { [weak self] buf, _ in
            guard let self = self else { return }
            self.recReq?.append(buf)
            guard let ch = buf.floatChannelData?[0] else { return }
            let n = Int(buf.frameLength)
            var sum: Float = 0
            for i in 0..<n { sum += ch[i] * ch[i] }
            let rms = sqrt(sum / Float(max(n, 1)))
            DispatchQueue.main.async {
                if Date().timeIntervalSince(self.lastLevel) > 0.03 {
                    self.lastLevel = Date()
                    self.js("TVN.level(\(rms))")
                }
            }
        }
        audio.prepare()
        do { try audio.start() } catch { fail(id, "The microphone could not start."); return }
        js("TVN.listening(\(id))")
        recTask = rec.recognitionTask(with: req) { [weak self] res, error in
            DispatchQueue.main.async {
                guard let self = self, self.listenId == id else { return }
                if let res = res {
                    self.lastText = res.bestTranscription.formattedString
                    self.js("TVN.heard(\(id), \(self.jstr(self.lastText)), \(res.isFinal))")
                    if res.isFinal { self.done(id) } else { self.armSilence(1.3) }
                } else if error != nil {
                    self.js("TVN.heard(\(id), \(self.jstr(self.lastText)), true)")
                    self.done(id)
                }
            }
        }
        maxTimer?.invalidate()
        maxTimer = Timer.scheduledTimer(withTimeInterval: 12, repeats: false) { [weak self] _ in self?.finishListening() }
        armSilence(6)
    }

    func armSilence(_ t: TimeInterval) {
        silenceTimer?.invalidate()
        silenceTimer = Timer.scheduledTimer(withTimeInterval: t, repeats: false) { [weak self] _ in self?.finishListening() }
    }

    func done(_ id: Int) {
        silenceTimer?.invalidate(); maxTimer?.invalidate()
        stopAudio()
        if listenId == id { listenId = 0 }
        recTask = nil; recReq = nil
    }

    func finishListening(send: Bool = true) {
        silenceTimer?.invalidate(); maxTimer?.invalidate()
        guard listenId != 0 else { stopAudio(); return }
        let id = listenId
        stopAudio()
        if !send { recTask?.cancel(); listenId = 0; return }
        recReq?.endAudio()
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) {
            if self.listenId == id {
                self.js("TVN.heard(\(id), \(self.jstr(self.lastText)), true)")
                self.recTask?.cancel()
                self.done(id)
            }
        }
    }

    func stopAudio() {
        if audio.isRunning { audio.stop() }
        audio.inputNode.removeTap(onBus: 0)
        js("TVN.level(0)")
    }
}

final class AppDelegate: NSObject, NSApplicationDelegate, WKUIDelegate {
    var win: NSWindow!
    var web: WKWebView!
    let bridge = Bridge()

    func applicationDidFinishLaunching(_ n: Notification) {
        buildMenu()
        let cfg = WKWebViewConfiguration()
        let ucc = WKUserContentController()
        ucc.add(bridge, name: "tv")
        let boot = "window.TV_NATIVE=true;window.TV_STATE=\(bridge.savedState());window.TV_PLAYS=\(bridge.spreekbuisPlays());"
        ucc.addUserScript(WKUserScript(source: boot, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        cfg.userContentController = ucc
        web = WKWebView(frame: .zero, configuration: cfg)
        if #available(macOS 13.3, *) { web.isInspectable = true }
        web.uiDelegate = self
        bridge.web = web
        let res = Bundle.main.resourceURL!.appendingPathComponent("web")
        web.loadFileURL(res.appendingPathComponent("index.html"), allowingReadAccessTo: res)

        win = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1200, height: 820),
                       styleMask: [.titled, .closable, .miniaturizable, .resizable],
                       backing: .buffered, defer: false)
        win.title = "Tongval"
        win.minSize = NSSize(width: 820, height: 600)
        win.contentView = web
        win.center()
        win.setFrameAutosaveName("TongvalMain")
        win.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        if let t = ProcessInfo.processInfo.environment["TONGVAL_SAY"] {
            DispatchQueue.main.asyncAfter(deadline: .now() + 2) { self.bridge.speak(["text": t, "id": 1, "rate": 1.0]) }
            DispatchQueue.main.asyncAfter(deadline: .now() + 2.5) { self.bridge.speak(["text": t, "id": 2, "rate": 1.0, "alt": true]) }
        }
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ s: NSApplication) -> Bool { true }
    // re-scan voices whenever the app regains focus (the user may just have downloaded one in System Settings)
    func applicationDidBecomeActive(_ n: Notification) { bridge.sendVoices() }

    // file picker for progress import
    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        let p = NSOpenPanel()
        p.allowsMultipleSelection = false
        p.begin { r in completionHandler(r == .OK ? p.urls : nil) }
    }
    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let a = NSAlert(); a.messageText = message
        a.addButton(withTitle: "OK"); a.addButton(withTitle: "Annuleren")
        completionHandler(a.runModal() == .alertFirstButtonReturn)
    }
    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let a = NSAlert(); a.messageText = message; a.runModal(); completionHandler()
    }

    func buildMenu() {
        let main = NSMenu()
        let appItem = NSMenuItem(); main.addItem(appItem)
        let app = NSMenu()
        app.addItem(withTitle: "Over Tongval", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
        app.addItem(.separator())
        app.addItem(withTitle: "Verberg Tongval", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        app.addItem(withTitle: "Stop Tongval", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        appItem.submenu = app
        let editItem = NSMenuItem(); main.addItem(editItem)
        let edit = NSMenu(title: "Wijzig")
        edit.addItem(withTitle: "Herstel", action: Selector(("undo:")), keyEquivalent: "z")
        edit.addItem(withTitle: "Knip", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
        edit.addItem(withTitle: "Kopieer", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        edit.addItem(withTitle: "Plak", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
        edit.addItem(withTitle: "Selecteer alles", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
        editItem.submenu = edit
        let winItem = NSMenuItem(); main.addItem(winItem)
        let wm = NSMenu(title: "Venster")
        wm.addItem(withTitle: "Minimaliseer", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
        wm.addItem(withTitle: "Sluit", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        winItem.submenu = wm
        NSApp.mainMenu = main
    }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
