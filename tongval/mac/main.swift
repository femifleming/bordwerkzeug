// Tongval — native shell: WKWebView + Dutch speech (pre-rendered neural cache, AVSpeechSynthesizer fallback)
// + listening (SFSpeechRecognizer nl-NL) + progress file in ~/Library/Application Support/Tongval/progress.json
//
// Environment (all optional; used by tests/run.sh, harmless otherwise):
//   TONGVAL_HOME=dir    progress.json + backups live here instead of ~/Library/Application Support/Tongval
//   TONGVAL_VOICE=dir   voice cache folder instead of ~/Library/Application Support/Tongval/voice
//   TONGVAL_PLAYS=file  Spreekbuis play log instead of ~/Library/Application Support/Spreekbuis/plays.json
//   TONGVAL_TEST=file   test mode: run this script in the page once it has loaded. Muted, window invisible,
//                       no permission prompts (the microphone is scripted), alerts answer themselves.
//   TONGVAL_OUT=dir     where test mode writes screenshots, exports and its log
//   TONGVAL_CASE=name   handed to the test script as window.TV_CASE; TONGVAL_TEST_SHOW=1 makes the test window visible (behind the others)
//   TONGVAL_SAY="tekst" speak it at launch and log which voice was used
import Cocoa
import WebKit
import AVFoundation
import Speech
import CryptoKit
import Network
import UniformTypeIdentifiers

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
    static let env = ProcessInfo.processInfo.environment
    static var online = true        // kept current by pathMonitor; decides server vs on-device recognition
    static let pathMonitor: NWPathMonitor = {
        let m = NWPathMonitor(); m.pathUpdateHandler = { p in Bridge.online = p.status == .satisfied }
        m.start(queue: .global(qos: .utility)); return m
    }()
    let selfTest = Bridge.env["TONGVAL_SAY"] != nil   // TONGVAL_SAY="tekst" Tongval → speaks it at launch and logs the source
    let testMode = Bridge.env["TONGVAL_TEST"] != nil
    let outDir = URL(fileURLWithPath: Bridge.env["TONGVAL_OUT"] ?? NSTemporaryDirectory(), isDirectory: true)
    var tapRms: Float = 0            // test mode: loudest block of the clip that is playing (proves audio is decoded and flowing)
    var testAlerts: [String] = []
    var uiEnglish = false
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
        let support = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("Tongval", isDirectory: true)
        if let h = Bridge.env["TONGVAL_HOME"], !h.isEmpty { dir = URL(fileURLWithPath: h, isDirectory: true) } else { dir = support }
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        store = dir.appendingPathComponent("progress.json")
        if let v = Bridge.env["TONGVAL_VOICE"], !v.isEmpty { cacheDir = URL(fileURLWithPath: v, isDirectory: true) }
        else { cacheDir = support.appendingPathComponent("voice", isDirectory: true) }
        super.init()
        _ = Bridge.pathMonitor
        synth.delegate = self
        playEngine.attach(playerNode); playEngine.attach(pitchNode)
        playEngine.connect(playerNode, to: pitchNode, format: nil)
        playEngine.connect(pitchNode, to: playEngine.mainMixerNode, format: nil)
        if testMode {
            try? FileManager.default.createDirectory(at: outDir, withIntermediateDirectories: true)
            playEngine.mainMixerNode.outputVolume = 0   // silent, but the clip still runs through the player
            pitchNode.installTap(onBus: 0, bufferSize: 1024, format: nil) { [weak self] buf, _ in
                guard let ch = buf.floatChannelData?[0] else { return }
                let n = Int(buf.frameLength); var sum: Float = 0
                for i in 0..<n { sum += ch[i] * ch[i] }
                let rms = sqrt(sum / Float(max(n, 1)))
                DispatchQueue.main.async { if let s = self, rms > s.tapRms { s.tapRms = rms } }
            }
        }
        if #available(macOS 14.0, *) {
            NotificationCenter.default.addObserver(forName: AVSpeechSynthesizer.availableVoicesDidChangeNotification, object: nil, queue: .main) { [weak self] _ in self?.sendVoices() }
        }
    }

    // play log written by the Spreekbuis plug-in: words you heard in your own music
    func spreekbuisPlays() -> String {
        var f = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("Spreekbuis/plays.json")
        if let p = Bridge.env["TONGVAL_PLAYS"], !p.isEmpty { f = URL(fileURLWithPath: p) }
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
        // only ever write a real progress object: a broken page must not be able to wipe the file
        guard let d = s.data(using: .utf8), let o = try? JSONSerialization.jsonObject(with: d) as? [String: Any], o["cards"] != nil else { return }
        do { try d.write(to: store, options: .atomic) } catch { NSLog("Tongval: could not save progress: %@", error.localizedDescription); return }
        // one backup per day, in case anything ever goes wrong
        let f = DateFormatter(); f.dateFormat = "yyyy-MM-dd"
        let bdir = dir.appendingPathComponent("backups", isDirectory: true)
        try? FileManager.default.createDirectory(at: bdir, withIntermediateDirectories: true)
        let b = bdir.appendingPathComponent("progress-\(f.string(from: Date())).json")
        try? d.write(to: b, options: .atomic)
    }

    // the suite's shared colour theme (kit/themes/THEMES.md): the page reads it, this only carries the text. A test
    // profile (TONGVAL_HOME) keeps its own, so a test neither sees nor changes the real one.
    lazy var themeFile: URL = {
        if let t = Bridge.env["BORDWERKZEUG_THEME_DIR"], !t.isEmpty { return URL(fileURLWithPath: t, isDirectory: true).appendingPathComponent("theme.svg") }
        if let h = Bridge.env["TONGVAL_HOME"], !h.isEmpty { return dir.appendingPathComponent("theme.svg") }
        return dir.deletingLastPathComponent().appendingPathComponent("bordwerkzeug/theme.svg")
    }()
    func theme() -> String {
        guard let n = (try? FileManager.default.attributesOfItem(atPath: themeFile.path))?[.size] as? Int, n <= 65536, let d = try? Data(contentsOf: themeFile) else { return "" }
        return String(decoding: d, as: UTF8.self)
    }
    func saveTheme(_ s: String) {
        if s.isEmpty { try? FileManager.default.removeItem(at: themeFile); return }
        guard s.utf8.count <= 65536 else { return }
        try? FileManager.default.createDirectory(at: themeFile.deletingLastPathComponent(), withIntermediateDirectories: true)
        try? Data(s.utf8).write(to: themeFile, options: .atomic)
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
        let t0 = CFAbsoluteTimeGetCurrent()
        defer { let dt = CFAbsoluteTimeGetCurrent() - t0; if testMode && dt > 0.15 && cmd != "test" { tlog(String(format: "SLOW  native %@ took %.0f ms", cmd, dt * 1000)) } }
        switch cmd {
        case "speak": speak(b)
        case "stop": stopAll()
        case "listen": listen(b["id"] as? Int ?? 0)
        case "stopListen": finishListening()
        case "save": if let d = b["data"] as? String { save(d) }
        case "theme": if let d = b["data"] as? String { saveTheme(d) }
        case "export": export(b["data"] as? String ?? "", name: b["name"] as? String ?? "tongval.json")
        case "test": if testMode { test(b) }
        case "lang": uiEnglish = b["en"] as? Bool ?? false   // language the page is showing, for the native dialog buttons
        case "voices": sendVoices()
        case "drag": dragWindow(web?.window)
        case "zoom": web?.window?.toggleFullScreen(nil)
        case "openVoices":
            if let u = URL(string: "x-apple.systempreferences:com.apple.preference.universalaccess?SpokenContent") { NSWorkspace.shared.open(u) }
        default: break
        }
    }

    // MARK: export (a WKWebView cannot download a blob: link by itself)
    func export(_ data: String, name: String) {
        guard let d = data.data(using: .utf8) else { return }
        let done: (URL, Bool) -> Void = { u, ok in self.js("TVN.exported(\(ok), \(self.jstr(u.path)))") }
        if testMode { let u = outDir.appendingPathComponent(name); done(u, (try? d.write(to: u, options: .atomic)) != nil); return }
        let p = NSSavePanel()
        p.nameFieldStringValue = name
        p.allowedContentTypes = [.json]
        p.canCreateDirectories = true
        p.begin { r in
            guard r == .OK, let u = p.url else { return }
            done(u, (try? d.write(to: u, options: .atomic)) != nil)
        }
    }

    // MARK: test channel (TONGVAL_TEST only) — every message carries n and is answered with TVT.cb(n, value)
    func tlog(_ m: String) {
        FileHandle.standardOutput.write((m + "\n").data(using: .utf8)!)
        let f = outDir.appendingPathComponent("test.log")
        if let h = try? FileHandle(forWritingTo: f) { h.seekToEndOfFile(); h.write((m + "\n").data(using: .utf8)!); try? h.close() }
        else { try? (m + "\n").data(using: .utf8)!.write(to: f) }
    }
    func test(_ b: [String: Any]) {
        let n = b["n"] as? Int ?? 0
        let reply: (Any) -> Void = { v in
            let d = (try? JSONSerialization.data(withJSONObject: [v])) ?? Data("[null]".utf8)
            self.js("TVT.cb(\(n), \(String(data: d, encoding: .utf8)!)[0])")
        }
        switch b["op"] as? String ?? "" {
        case "log": tlog(b["msg"] as? String ?? ""); reply(true)
        case "shot":
            guard let web = web else { reply(false); return }
            let u = outDir.appendingPathComponent((b["name"] as? String ?? "shot") + ".png")
            web.takeSnapshot(with: nil) { img, _ in
                guard let img = img, let tiff = img.tiffRepresentation, let rep = NSBitmapImageRep(data: tiff),
                      let png = rep.representation(using: .png, properties: [:]) else { reply(false); return }
                reply((try? png.write(to: u)) != nil)
            }
        case "alerts": reply(testAlerts); testAlerts = []
        case "clip":     // which cached voices have this text, and how long each clip is
            var out: [String: Double] = [:]
            for v in cacheVoices() {
                guard let u = cached(v.folder, b["text"] as? String ?? "") else { continue }
                let j = u.deletingPathExtension().appendingPathExtension("json")
                let o = (try? Data(contentsOf: j)).flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: Any] }
                out[v.folder] = o?["dur"] as? Double ?? -1
            }
            reply(out)
        case "quit": reply(true); NSApp.terminate(nil)   // the real quit path (flushes the page's state)
        case "speech":   // what the real microphone path would meet (read-only: never prompts)
            reply(["speech": SFSpeechRecognizer.authorizationStatus().rawValue, "mic": AVCaptureDevice.authorizationStatus(for: .audio).rawValue,
                   "input": AVCaptureDevice.default(for: .audio)?.localizedName ?? "", "recognizer": recognizer != nil,
                   "available": recognizer?.isAvailable ?? false, "onDevice": recognizer?.supportsOnDeviceRecognition ?? false, "online": Bridge.online])
        case "recognize":   // run Apple's nl-NL recogniser over a pre-rendered clip; only when the user has already allowed it
            let text = b["text"] as? String ?? ""
            guard SFSpeechRecognizer.authorizationStatus() == .authorized else { reply(["error": "not-authorized"]); return }
            guard let rec = recognizer, rec.isAvailable else { reply(["error": "unavailable"]); return }
            guard let url = cacheVoices().lazy.compactMap({ self.cached($0.folder, text) }).first else { reply(["error": "no-clip"]); return }
            let req = SFSpeechURLRecognitionRequest(url: url)
            req.shouldReportPartialResults = false
            if rec.supportsOnDeviceRecognition && !Bridge.online { req.requiresOnDeviceRecognition = true }
            var sent = false
            _ = rec.recognitionTask(with: req) { res, err in
                DispatchQueue.main.async {
                    if sent { return }
                    if let res = res, res.isFinal { sent = true; reply(["text": res.bestTranscription.formattedString]) }
                    else if let err = err { sent = true; reply(["error": err.localizedDescription]) }
                }
            }
        case "done":
            let code = Int32(b["code"] as? Int ?? 0)
            tlog("exit \(code)")
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.6) { exit(code) }   // let the last debounced save land
        default: reply(NSNull())
        }
    }

    // MARK: voices
    // Both lists are expensive to build (AVSpeechSynthesisVoice.speechVoices() ≈ 170 ms, listing four folders of
    // 6000 files ≈ 150 ms), and speak() needs them for every word. They are scanned off the main thread by
    // sendVoices() — at launch, whenever the app regains focus and when macOS reports a voice change — and kept.
    // (A clip that is rendered later into a known folder is still found at once: cached() looks at the file itself.)
    var appleList: [AVSpeechSynthesisVoice]? = nil
    var cacheList: [CacheVoice]? = nil
    var scanning = false, scanAgain = false

    // Apple voices, best first: premium > enhanced > default(compact); nl-NL preferred over nl-BE.
    func scanApple() -> [AVSpeechSynthesisVoice] {
        AVSpeechSynthesisVoice.speechVoices().filter { $0.language.lowercased().hasPrefix("nl") }
            .sorted { score($0) > score($1) }
    }
    func dutchVoices() -> [AVSpeechSynthesisVoice] {
        if let a = appleList { return a }
        let a = scanApple(); appleList = a; return a
    }
    func score(_ v: AVSpeechSynthesisVoice) -> Int { v.quality.rawValue * 10 + (v.language == "nl-NL" ? 5 : 0) }

    // Neural voices pre-rendered by tools/render-voice.sh: one folder per <engine>-<voice> in the cache, best first.
    // Engine ranking = the listening-proxy ranking in VOICES.md (higher = better).
    static let engineRank: [String: Int] = ["voxtral": 40, "chatterbox": 30, "xtts": 20, "piper": 10]
    static let engineTitle: [String: String] = ["voxtral": "Voxtral TTS (Mistral)", "chatterbox": "Chatterbox Multilingual", "xtts": "XTTS-v2", "piper": "Piper"]
    struct CacheVoice { let folder: String; let engine: String; let voice: String; let count: Int }
    func scanCache() -> [CacheVoice] {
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
        return out
    }
    func cacheVoices() -> [CacheVoice] {
        if let c = cacheList { return c }
        let c = scanCache(); cacheList = c; return c
    }
    func cacheScore(_ v: CacheVoice) -> Int { (Bridge.engineRank[v.engine] ?? 0) * 10 + (cacheLang(v) == "nl-NL" ? 5 : 0) + (v.voice.contains("female") ? 1 : 0) }
    func cacheLang(_ v: CacheVoice) -> String { v.voice.hasPrefix("nl_BE") ? "nl-BE" : "nl-NL" }
    func cacheName(_ v: CacheVoice) -> String {   // piper nl_NL-pim-medium -> Pim; voxtral nl_female -> Nl Female
        if v.engine == "piper" { let p = v.voice.split(separator: "-"); return p.count >= 2 ? p[1].replacingOccurrences(of: "_", with: " ").capitalized : v.voice }
        return v.voice.replacingOccurrences(of: "_", with: " ").capitalized
    }

    func sendVoices() {
        if scanning { scanAgain = true; return }
        scanning = true
        DispatchQueue.global(qos: .userInitiated).async {
            let apple = self.scanApple(), cache = self.scanCache()
            DispatchQueue.main.async {
                self.appleList = apple; self.cacheList = cache; self.scanning = false
                var list = apple.map { ["id": $0.identifier, "name": $0.name, "lang": $0.language, "q": $0.quality.rawValue, "kind": "apple"] as [String: Any] }
                list += cache.map { ["id": "cache:" + $0.folder, "name": self.cacheName($0), "lang": self.cacheLang($0), "q": 2, "kind": "cache",
                                     "engine": $0.engine, "engineTitle": Bridge.engineTitle[$0.engine] ?? $0.engine, "count": $0.count] as [String: Any] }
                if let d = try? JSONSerialization.data(withJSONObject: list), let s = String(data: d, encoding: .utf8) {
                    self.js("TVN.voices(\(s))")
                }
                if self.scanAgain { self.scanAgain = false; self.sendVoices() }
            }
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
        // — unless an Apple voice was picked by name in Instellingen: then that is the voice you get
        if appleChoice == nil {
            for v in cache where v.folder != cacheChoice {
                if let url = cached(v.folder, text), playCached(url, text: text, id: id, rate: rate, shiftPitch: alt) { return }
            }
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
        if testMode { u.volume = 0; js("TVN.src(\(id), \(jstr("apple:" + (u.voice?.name ?? "none"))), 0)") }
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
        let folder = url.deletingLastPathComponent().lastPathComponent
        tapRms = 0
        playerNode.scheduleFile(file, at: nil, completionCallbackType: .dataPlayedBack) { [weak self] _ in
            DispatchQueue.main.async {
                guard let self = self, self.playId == id else { return }
                self.playId = 0; self.wordTimers.forEach { $0.invalidate() }; self.wordTimers = []
                if self.testMode { self.js("TVN.src(\(id), \(self.jstr("cache:" + folder + (shiftPitch ? "+pitch" : ""))), \(self.tapRms))") }
                self.js("TVN.end(\(id))")
            }
        }
        if testMode { js("TVN.src(\(id), \(jstr("cache:" + folder + (shiftPitch ? "+pitch" : ""))), -1)") }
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
    // Errors go to the page as codes (app.js turns them into Dutch or English):
    //   speech-denied · mic-denied · no-mic · unavailable · mic-start
    func listen(_ id: Int) {
        finishListening(send: false)
        stopAll()
        listenId = id
        if testMode { js("TVT.listen(\(id))"); return }   // the test script plays the microphone; no permission prompt
        SFSpeechRecognizer.requestAuthorization { st in
            DispatchQueue.main.async {
                guard st == .authorized else { self.fail(id, "speech-denied"); return }
                AVCaptureDevice.requestAccess(for: .audio) { ok in
                    DispatchQueue.main.async {
                        if ok { self.start(id) } else { self.fail(id, "mic-denied") }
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
        guard AVCaptureDevice.default(for: .audio) != nil else { fail(id, "no-mic"); return }
        guard let rec = recognizer, rec.isAvailable else { fail(id, "unavailable"); return }
        let req = SFSpeechAudioBufferRecognitionRequest()
        req.shouldReportPartialResults = true
        req.taskHint = .dictation
        // no internet: recognise on this Mac when the Dutch model is installed (otherwise the request would just fail)
        if rec.supportsOnDeviceRecognition && !Bridge.online { req.requiresOnDeviceRecognition = true }
        let input = audio.inputNode
        let fmt = input.outputFormat(forBus: 0)
        // a Mac with no input device reports a 0 Hz / 0 channel format; tapping that raises an exception
        guard fmt.sampleRate > 0, fmt.channelCount > 0 else { fail(id, "no-mic"); return }
        recReq = req
        lastText = ""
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
        do { try audio.start() } catch { input.removeTap(onBus: 0); recReq = nil; fail(id, "mic-start"); return }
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
        if testMode { js("TVN.level(0)"); return }   // tests never touch the input device
        if audio.isRunning { audio.stop() }
        audio.inputNode.removeTap(onBus: 0)
        js("TVN.level(0)")
    }
}

final class AppDelegate: NSObject, NSApplicationDelegate, WKUIDelegate, WKNavigationDelegate {
    var win: NSWindow!
    var web: WKWebView!
    let bridge = Bridge()
    var testRan = false
    var quitting = false
    var res: URL { Bundle.main.resourceURL!.appendingPathComponent("web") }

    func applicationDidFinishLaunching(_ n: Notification) {
        buildMenu()
        let cfg = WKWebViewConfiguration()
        let ucc = WKUserContentController()
        ucc.add(bridge, name: "tv")
        cfg.userContentController = ucc
        if bridge.testMode, #available(macOS 14.0, *) { cfg.preferences.inactiveSchedulingPolicy = .none }   // hidden window: timers must keep running
        web = WKWebView(frame: NSRect(x: 0, y: 0, width: 1200, height: 820), configuration: cfg)
        if #available(macOS 13.3, *) { web.isInspectable = true }
        web.uiDelegate = self
        web.navigationDelegate = self
        bridge.web = web
        loadPage()

        win = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1200, height: 820),
                       styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView],
                       backing: .buffered, defer: false)
        win.title = "Tongval"
        floating(win)
        win.minSize = NSSize(width: 820, height: 600)
        win.contentView = web
        win.center()
        if bridge.testMode {
            // Tests run beside the user's own Tongval: no Dock icon, no focus, nothing to see. The window is fully
            // transparent and sits behind everything, but WebKit must still treat the page as visible, otherwise it
            // slows every timer to one per second and stops animations — so occlusion detection is switched off.
            win.alphaValue = Bridge.env["TONGVAL_TEST_SHOW"] != nil ? 1 : 0
            win.ignoresMouseEvents = true
            if web.responds(to: Selector(("_setWindowOcclusionDetectionEnabled:"))) { web.setValue(false, forKey: "windowOcclusionDetectionEnabled") }
            win.orderBack(nil)
        } else {
            win.setFrameAutosaveName("TongvalMain")
            win.makeKeyAndOrderFront(nil)
            NSApp.activate(ignoringOtherApps: true)
        }
        if let t = Bridge.env["TONGVAL_SAY"] {
            DispatchQueue.main.asyncAfter(deadline: .now() + 2) { self.bridge.speak(["text": t, "id": 1, "rate": 1.0]) }
            DispatchQueue.main.asyncAfter(deadline: .now() + 2.5) { self.bridge.speak(["text": t, "id": 2, "rate": 1.0, "alt": true]) }
        }
    }

    // (Re)load the course with the progress that is on disk right now. The saved state is handed to the page in a
    // user script, so it has to be rebuilt for every load: a reload with the launch-time copy would roll progress back.
    func loadPage() {
        let ucc = web.configuration.userContentController
        ucc.removeAllUserScripts()
        let boot = "window.TV_NATIVE=true;window.TV_TEST=\(bridge.testMode);window.TV_CASE=\(bridge.jstr(Bridge.env["TONGVAL_CASE"] ?? ""));window.TV_STATE=\(bridge.savedState());window.TV_PLAYS=\(bridge.spreekbuisPlays());window.TV_THEME=\(bridge.jstr(bridge.theme()));"
        ucc.addUserScript(WKUserScript(source: boot, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        web.loadFileURL(res.appendingPathComponent("index.html"), allowingReadAccessTo: res)
    }

    // the page is the app: nothing may navigate the window away from it
    func webView(_ webView: WKWebView, decidePolicyFor a: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let u = a.request.url else { decisionHandler(.cancel); return }
        if u.isFileURL, u.standardizedFileURL.path.hasPrefix(res.standardizedFileURL.path) { decisionHandler(.allow); return }
        if u.scheme == "http" || u.scheme == "https" { NSWorkspace.shared.open(u) }
        decisionHandler(.cancel)
    }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        // one NSLog line per (re)load, for whoever starts the binary from a terminal to see what was loaded
        webView.evaluateJavaScript("[COURSE.length, unitsDone(), Object.keys(S.cards).length, S.xp, Speech.voices().length].join(' ')") { v, err in
            let ver = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "?"
            if let v = v as? String { NSLog("Tongval %@ loaded: lessons, done, cards, xp, voices = %@", ver, v) }
            else { NSLog("Tongval %@: the course page did not load (%@)", ver, String(describing: err)) }
        }
        guard bridge.testMode, !testRan, let p = Bridge.env["TONGVAL_TEST"] else { return }
        testRan = true
        guard let src = try? String(contentsOfFile: p, encoding: .utf8) else { bridge.tlog("cannot read \(p)"); exit(2) }
        webView.evaluateJavaScript(src + "\n;0") { _, err in /* ";0": a script that ends in a promise is not an error */ if let err = err { self.bridge.tlog("test script error: \(err)"); exit(2) } }
    }
    // WebKit's content process can be killed (memory pressure, a crash) while the app stays open for days: bring the course back
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        NSLog("Tongval: web content process ended, reloading")
        bridge.stopAll(); bridge.finishListening(send: false)
        loadPage()
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ s: NSApplication) -> Bool { true }
    // re-scan voices whenever the app regains focus (the user may just have downloaded one in System Settings)
    func applicationDidBecomeActive(_ n: Notification) { bridge.sendVoices(); bridge.js("window.BordThemes && BordThemes.got(\(bridge.jstr(bridge.theme())))") }
    // progress is saved a quarter of a second after each change; on quit, fetch the page's state once more so nothing is lost
    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        if quitting { return .terminateNow }
        quitting = true
        bridge.stopAll(); bridge.finishListening(send: false)
        var answered = false
        let finish = { if !answered { answered = true; sender.reply(toApplicationShouldTerminate: true) } }
        web.evaluateJavaScript("window.TVN && TVN.flush ? TVN.flush() : null") { v, _ in
            if let s = v as? String { self.bridge.save(s) }
            finish()
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { finish() }   // a hung page must not block quitting
        return .terminateLater
    }

    // file picker for progress import
    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        let p = NSOpenPanel()
        p.allowsMultipleSelection = false
        p.allowedContentTypes = [.json, .svg]
        p.begin { r in completionHandler(r == .OK ? p.urls : nil) }
    }
    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        if bridge.testMode { bridge.testAlerts.append("confirm: " + message); completionHandler(Bridge.env["TONGVAL_TEST_CONFIRM"] != "no"); return }
        let a = NSAlert(); a.messageText = message
        a.addButton(withTitle: "OK"); a.addButton(withTitle: bridge.uiEnglish ? "Cancel" : "Annuleren")
        completionHandler(a.runModal() == .alertFirstButtonReturn)
    }
    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        if bridge.testMode { bridge.testAlerts.append("alert: " + message); completionHandler(); return }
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
        wm.addItem(withTitle: "Volledig scherm", action: #selector(NSWindow.toggleFullScreen(_:)), keyEquivalent: "f").keyEquivalentModifierMask = [.control, .command]
        winItem.submenu = wm
        NSApp.mainMenu = main
    }
}

// Floating window: no title bar and no window buttons. The window stays .titled so it keeps focus, resizing,
// ⌘M and full screen; the whole title bar view is hidden so the page's top bar has no dead strip under it.
func floating(_ w: NSWindow) {
    w.titleVisibility = .hidden
    w.titlebarAppearsTransparent = true
    let hide = { w.standardWindowButton(.closeButton)?.superview?.superview?.isHidden = true }
    hide()
    _ = NotificationCenter.default.addObserver(forName: NSWindow.didExitFullScreenNotification, object: w, queue: .main) { _ in hide() }   // AppKit shows the bar again after full screen
}

// The page asks for this on a mouse-down in an empty part of its top bar: hand that press to the window server.
func dragWindow(_ w: NSWindow?) {
    guard let w = w, NSEvent.pressedMouseButtons & 1 == 1,
          let e = NSEvent.mouseEvent(with: .leftMouseDown, location: w.mouseLocationOutsideOfEventStream, modifierFlags: [],
                                     timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: w.windowNumber,
                                     context: nil, eventNumber: 0, clickCount: 1, pressure: 1) else { return }
    w.performDrag(with: e)
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(Bridge.env["TONGVAL_TEST"] != nil ? .accessory : .regular)
app.run()
