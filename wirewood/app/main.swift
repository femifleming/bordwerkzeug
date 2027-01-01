// Wirewood: the Mac shell around the lessons.
//
// The lessons are plain web pages (web/), shown in a WKWebView and served from the app's
// Resources through the wirewood:// scheme. Everything a web page can't do is asked of this
// file through one message handler, "api": save your progress, compile your C and C++ with
// clang, run gforth / Ghostscript / uxn, talk to an SP-1 over USB, build a plug-in with JUCE.
//
//   Wirewood                          the app
//   Wirewood --shot out.png [#/page]  open a page, photograph the window, quit
//   Wirewood --selftest               run every track's checks, print them, quit (exit 1 if any fail)
import Cocoa
import WebKit
import UniformTypeIdentifiers

// ------------------------------------------------------------------ places on disk

let fm = FileManager.default
let e2eMode = CommandLine.arguments.contains("--e2e")      // the end-to-end test: its own progress file
let e2ePart = CommandLine.arguments.compactMap { $0.hasPrefix("steps=") ? Int($0.dropFirst(6).prefix(1)) : nil }.first ?? 1      // --e2e steps=2/4: parts run side by side, each with its own files
let quietRun = CommandLine.arguments.contains("--shot") || CommandLine.arguments.contains("--selftest") || (e2eMode && ProcessInfo.processInfo.environment["WIREWOOD_QUIET"] != nil)   // these stay in the background
let home = fm.homeDirectoryForCurrentUser
let support = home.appendingPathComponent("Library/Application Support/Wirewood")
let documents = home.appendingPathComponent("Documents/Wirewood")       // what you make: yours to open and keep
let webRoot: URL = {
    if let env = ProcessInfo.processInfo.environment["WIREWOOD_WEB"] { return URL(fileURLWithPath: env) }   // working on the pages
    return Bundle.main.resourceURL!.appendingPathComponent("web")
}()
for d in [support, documents, documents.appendingPathComponent("plugins")] {
    try? fm.createDirectory(at: d, withIntermediateDirectories: true)
}

// ------------------------------------------------------------------ running tools

struct RunResult { var status: Int32 = -1; var out = Data(); var err = Data(); var timedOut = false }

/// Runs a program with a time limit, collecting what it prints. Never on the main thread.
func run(_ tool: String, _ args: [String], cwd: URL? = nil, stdin: Data? = nil, seconds: Double = 10, extraEnv: [String: String] = [:]) -> RunResult {
    let p = Process()
    p.executableURL = URL(fileURLWithPath: tool)
    p.arguments = args
    if let cwd = cwd { p.currentDirectoryURL = cwd }
    var env = ProcessInfo.processInfo.environment
    for (k, v) in extraEnv { env[k] = v }
    env["PATH"] = "/opt/homebrew/bin:/opt/local/bin:/usr/local/bin:/usr/bin:/bin:" + (env["PATH"] ?? "")
    p.environment = env
    let o = Pipe(), e = Pipe(), i = Pipe()
    p.standardOutput = o; p.standardError = e; p.standardInput = i
    var r = RunResult()
    let lock = NSLock()
    var outData = Data(), errData = Data()
    o.fileHandleForReading.readabilityHandler = { h in let d = h.availableData; lock.lock(); if outData.count < 32_000_000 { outData.append(d) }; lock.unlock() }
    e.fileHandleForReading.readabilityHandler = { h in let d = h.availableData; lock.lock(); if errData.count < 1_000_000 { errData.append(d) }; lock.unlock() }
    do { try p.run() } catch { r.err = Data("could not start \(tool): \(error.localizedDescription)".utf8); return r }
    if let s = stdin { i.fileHandleForWriting.write(s) }
    try? i.fileHandleForWriting.close()
    let deadline = Date().addingTimeInterval(seconds)
    while p.isRunning && Date() < deadline { usleep(5000) }
    if p.isRunning { p.terminate(); usleep(100_000); if p.isRunning { kill(p.processIdentifier, SIGKILL) }; r.timedOut = true }
    p.waitUntilExit()
    o.fileHandleForReading.readabilityHandler = nil; e.fileHandleForReading.readabilityHandler = nil
    lock.lock()
    outData.append(o.fileHandleForReading.readDataToEndOfFile()); errData.append(e.fileHandleForReading.readDataToEndOfFile())
    r.out = outData; r.err = errData
    lock.unlock()
    r.status = p.terminationStatus
    return r
}

func which(_ names: [String]) -> String? {
    for n in names where fm.isExecutableFile(atPath: n) { return n }
    return nil
}
let clang = which(["/usr/bin/clang"]) ?? "/usr/bin/clang"
let clangxx = which(["/usr/bin/clang++"]) ?? "/usr/bin/clang++"
let gforth = which(["/opt/homebrew/bin/gforth", "/usr/local/bin/gforth", "/opt/local/bin/gforth"])
let ghostscript = which(["/opt/local/bin/gs", "/opt/homebrew/bin/gs", "/usr/local/bin/gs"])
let uxnasm = which(["/opt/local/bin/uxnasm", "/opt/homebrew/bin/uxnasm", "/usr/local/bin/uxnasm"])
let uxncli = which(["/opt/local/bin/uxncli", "/opt/homebrew/bin/uxncli", "/usr/local/bin/uxncli"])
let uxnemu = which(["/opt/local/bin/uxnemu", "/opt/homebrew/bin/uxnemu", "/usr/local/bin/uxnemu"])
let luajit = which(["/opt/homebrew/bin/luajit", "/usr/local/bin/luajit", "/opt/local/bin/luajit"])
let luaInclude = ["/opt/homebrew/include/luajit-2.1", "/usr/local/include/luajit-2.1", "/opt/local/include/luajit-2.1"].first { fm.fileExists(atPath: $0 + "/lua.h") }
let avrgcc = which(["/opt/homebrew/bin/avr-gcc", "/usr/local/bin/avr-gcc", "/opt/homebrew/opt/avr-gcc@9/bin/avr-gcc"])   // (Homebrew's avr-gcc@9 is keg-only)
let armgcc = which(["/opt/homebrew/bin/arm-none-eabi-gcc", "/usr/local/bin/arm-none-eabi-gcc"])
let arduinoCLI = which(["/opt/homebrew/bin/arduino-cli", "/usr/local/bin/arduino-cli",
                        "/Applications/Arduino IDE.app/Contents/Resources/app/lib/backend/resources/arduino-cli"])
let juce = ["~/partials/JUCE", "~/JUCE", "~/faltung/JUCE"].map { NSString(string: $0).expandingTildeInPath }
    .first { fm.fileExists(atPath: $0 + "/CMakeLists.txt") }

/// Python and Go: found when a lesson first asks (the names of the packages a Python has are looked up, not imported, so it is quick)
struct Python { let path: String; let version: String; let has: [String] }
enum Found {
    static let pythons: [Python] = {
        var c = [support.appendingPathComponent("venv/bin/python3").path, "/usr/local/bin/python3", "/opt/homebrew/bin/python3", "/opt/local/bin/python3"]
        for v in ["3.15", "3.14", "3.13", "3.12", "3.11", "3.10"] { c.append("/Library/Frameworks/Python.framework/Versions/\(v)/bin/python3") }
        // never /usr/bin/python3 itself: without Apple's tools it opens a window asking to install them
        c += ["/Library/Developer/CommandLineTools/usr/bin/python3", "/Applications/Xcode.app/Contents/Developer/usr/bin/python3"]
        var seen = Set<String>(), out: [Python] = []
        let probe = "import sys,importlib.util as u;print('%d.%d.%d'%sys.version_info[:3],*[m for m in ('numpy','torch','pandas','sklearn','matplotlib') if u.find_spec(m)])"
        for p in c where fm.isExecutableFile(atPath: p) {
            let real = URL(fileURLWithPath: p).resolvingSymlinksInPath().path
            if p.contains("/venv/") == false && !seen.insert(real).inserted { continue }
            let r = run(p, ["-B", "-c", probe], seconds: 10)
            let w = text(r.out).split(whereSeparator: { $0 == " " || $0 == "\n" }).map(String.init)
            if r.status == 0, let v = w.first, let minor = Int(v.split(separator: ".").dropFirst().first ?? "0"), minor >= 9 { out.append(Python(path: p, version: v, has: Array(w.dropFirst()))) }
        }
        return out
    }()
    static func python(_ need: [String]) -> Python? {
        pythons.first { p in need.allSatisfy { p.has.contains($0) } } ?? pythons.max { a, b in need.filter { a.has.contains($0) }.count < need.filter { b.has.contains($0) }.count }
    }
    static let go = which(["/opt/homebrew/bin/go", "/usr/local/go/bin/go", "/usr/local/bin/go", "/opt/local/bin/go"])
}
/// {files: {name: text}} into a folder (names stay inside it)
func putFiles(_ files: Any?, in d: URL) {
    for (name, body) in (files as? [String: String]) ?? [:] where !name.contains("..") && !name.hasPrefix("/") {
        let u = d.appendingPathComponent(name)
        try? fm.createDirectory(at: u.deletingLastPathComponent(), withIntermediateDirectories: true)
        try? body.write(to: u, atomically: true, encoding: .utf8)
    }
}

func tempDir() -> URL {
    let d = fm.temporaryDirectory.appendingPathComponent("wirewood-" + UUID().uuidString.prefix(8))
    try? fm.createDirectory(at: d, withIntermediateDirectories: true)
    return d
}
func text(_ d: Data, limit: Int = 200_000) -> String {
    let s = String(decoding: d.prefix(limit), as: UTF8.self)
    return d.count > limit ? s + "\n… (\(d.count - limit) more bytes)" : s
}

// ------------------------------------------------------------------ the SP-1, over USB serial

/// A plain serial port: the SP-1 running Sleepcousonique answers "SCQ ..." lines.
final class Serial {
    let fd: Int32
    init?(_ path: String) {
        fd = open(path, O_RDWR | O_NOCTTY | O_NONBLOCK)
        if fd < 0 { return nil }
        var t = termios()
        tcgetattr(fd, &t); cfmakeraw(&t); cfsetspeed(&t, speed_t(B115200))
        t.c_cflag |= tcflag_t(CLOCAL | CREAD)
        tcsetattr(fd, TCSANOW, &t)
    }
    deinit { close(fd) }
    func write(_ s: String) { write(Data(s.utf8)) }
    func write(_ d: Data) {
        d.withUnsafeBytes { (b: UnsafeRawBufferPointer) in
            var off = 0
            while off < d.count {
                let n = Darwin.write(fd, b.baseAddress! + off, min(256, d.count - off))
                if n > 0 { off += n } else { usleep(2000) }
            }
        }
    }
    private var buf = Data()
    /// The next line, or nil when nothing came for `seconds`.
    func line(_ seconds: Double) -> String? {
        let end = Date().addingTimeInterval(seconds)
        while true {
            if let i = buf.firstIndex(of: 10) {
                let l = buf[buf.startIndex..<i]; buf = Data(buf[(i + 1)...])
                return String(decoding: l, as: UTF8.self).trimmingCharacters(in: .controlCharacters)
            }
            if Date() > end { return nil }
            var tmp = [UInt8](repeating: 0, count: 4096)
            let n = read(fd, &tmp, 4096)
            if n > 0 { buf.append(contentsOf: tmp[0..<n]) } else { usleep(10_000) }
        }
    }
    /// Opening the port makes the SP-1 replay its stored log: wait it out.
    func settle() {
        let end = Date().addingTimeInterval(12)
        while Date() < end, let l = line(1.5) { if l.contains("STORED LOG: end") { usleep(200_000); break } }
        while line(0.05) != nil {}
    }
}
func sp1Ports() -> [String] {
    ((try? fm.contentsOfDirectory(atPath: "/dev")) ?? []).filter { $0.hasPrefix("cu.usbmodem") }.sorted().map { "/dev/" + $0 }
}

// ------------------------------------------------------------------ plug-in builds (they take minutes)

final class Job { var log = ""; var done = false; var ok = false; let lock = NSLock() }

/// A Lua program kept running: the page sends it lines (events: a key, an encoder, a tick) and
/// reads back what it printed (drawing commands, messages). That's how a norns works: matron, in
/// C, owns the hardware and calls into the Lua script with each event.
final class LuaSession {
    let proc = Process(), input = Pipe(), output = Pipe(), errors = Pipe()
    var out = Data(), err = Data(); let lock = NSLock(); let dir: URL; var last = Date()
    init?(code: String, harness: String?) {
        guard let lj = luajit else { return nil }
        dir = tempDir()
        try? code.write(to: dir.appendingPathComponent("script.lua"), atomically: true, encoding: .utf8)
        var args = ["script.lua"]
        if let h = harness, !h.contains(".."), let t = try? String(contentsOf: webRoot.appendingPathComponent(h), encoding: .utf8) {
            try? t.write(to: dir.appendingPathComponent("harness.lua"), atomically: true, encoding: .utf8)
            args = ["harness.lua", "script.lua"]
        }
        proc.executableURL = URL(fileURLWithPath: lj); proc.arguments = args; proc.currentDirectoryURL = dir
        proc.standardInput = input; proc.standardOutput = output; proc.standardError = errors
        output.fileHandleForReading.readabilityHandler = { [weak self] h in let d = h.availableData; guard let s = self else { return }; s.lock.lock(); if s.out.count < 8_000_000 { s.out.append(d) }; s.lock.unlock() }
        errors.fileHandleForReading.readabilityHandler = { [weak self] h in let d = h.availableData; guard let s = self else { return }; s.lock.lock(); if s.err.count < 200_000 { s.err.append(d) }; s.lock.unlock() }
        do { try proc.run() } catch { return nil }
    }
    func send(_ lines: [String]) { last = Date(); if proc.isRunning, !lines.isEmpty { try? input.fileHandleForWriting.write(contentsOf: Data((lines.joined(separator: "\n") + "\n").utf8)) } }
    func take() -> (String, String) { lock.lock(); defer { lock.unlock() }; let o = String(decoding: out, as: UTF8.self), e = String(decoding: err, as: UTF8.self); out = Data(); err = Data(); return (o, e) }
    func stop() {
        output.fileHandleForReading.readabilityHandler = nil; errors.fileHandleForReading.readabilityHandler = nil
        if proc.isRunning { proc.terminate() }
        try? fm.removeItem(at: dir)
    }
}
var luaSessions: [String: LuaSession] = [:]
let luaLock = NSLock()
func stopAllLua() { luaLock.lock(); luaSessions.values.forEach { $0.stop() }; luaSessions = [:]; luaLock.unlock() }

/// A plug-in's four-letter code (AU and VST3 hosts tell plug-ins apart by it): "W" and three
/// letters from a hash of the whole name, so two names that start alike never share one.
func pluginCode(_ name: String) -> String {
    var h: UInt32 = 2166136261
    for b in name.utf8 { h = (h ^ UInt32(b)) &* 16777619 }
    let abc = Array("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz")
    var out = "W"
    for _ in 0..<3 { out.append(abc[Int(h % UInt32(abc.count))]); h /= UInt32(abc.count) }
    return out
}
var jobs: [String: Job] = [:]
let jobsLock = NSLock()

// ------------------------------------------------------------------ the ER-301 (the er301 module)
//
// Your packages are built with the firmware's own trees, read only: the emulator build of the
// stolmine firmware (headers, the emulator, the core package) and a clean clone of the release
// the module runs (headers for the module). Wirewood never writes into them: a package is
// built in Application Support/Wirewood/er301/<name>, its sources are kept in
// ~/Documents/Wirewood/er301/<name>, and the emulator runs in a fresh sandbox every time.
let er301Root = URL(fileURLWithPath: ProcessInfo.processInfo.environment["WIREWOOD_ER301"] ?? NSString(string: "~/chloe/ER301").expandingTildeInPath)
let er301Emu = er301Root.appendingPathComponent("er-301")                 // the emulator build (darwin)
let er301Rel = er301Root.appendingPathComponent("er-301-release")         // v0.7.0-stolmine.9.7.0, for the module
let er301Work = home.appendingPathComponent("Library/Caches/Wirewood/er301")   // (make can't cope with the space in "Application Support")
let er301Docs = documents.appendingPathComponent("er301")
let tiBin = NSString(string: "~/ti/gcc-arm-none-eabi-4_9-2015q3/bin").expandingTildeInPath
let swig421 = NSString(string: "~/.local/swig-4.2.1/bin/swig").expandingTildeInPath

/// the newest Homebrew GCC (the emulator's packages are built with GCC, as the firmware is)
func brewGcc() -> String? {
    let names = ((try? fm.contentsOfDirectory(atPath: "/opt/homebrew/bin")) ?? []) + ((try? fm.contentsOfDirectory(atPath: "/usr/local/bin")) ?? [])
    let vs = names.compactMap { n -> Int? in n.hasPrefix("gcc-") ? Int(n.dropFirst(4)) : nil }
    return vs.max().map { String($0) }
}
func er301EmuBin() -> String? { let p = er301Emu.appendingPathComponent("testing/darwin/emu/emu.elf").path; return fm.isExecutableFile(atPath: p) ? p : nil }
func er301CorePkg() -> URL? {
    let d = er301Emu.appendingPathComponent("testing/darwin/mods")
    return ((try? fm.contentsOfDirectory(atPath: d.path)) ?? []).filter { $0.hasPrefix("core-") && $0.hasSuffix(".pkg") }.sorted().last.map { d.appendingPathComponent($0) }
}
func er301Tools() -> [String: Any] {
    let gcc = brewGcc()
    let swig = which(["/opt/homebrew/bin/swig", "/usr/local/bin/swig"])
    let headers = fm.fileExists(atPath: er301Emu.appendingPathComponent("od/glue/mod.cpp.swig").path)
    let relHeaders = fm.fileExists(atPath: er301Rel.appendingPathComponent("scripts/am335x.mk").path)
    let ti = fm.isExecutableFile(atPath: tiBin + "/arm-none-eabi-g++")
    var why: [String] = []
    if !headers { why.append("the firmware tree isn't at \(er301Emu.path)") }
    if gcc == nil { why.append("Homebrew GCC isn't installed (brew install gcc)") }
    if swig == nil { why.append("SWIG isn't installed (brew install swig)") }
    if er301EmuBin() == nil { why.append("the emulator isn't built (in ER301: tools/fw-make.sh emu core)") }
    var hwWhy: [String] = []
    if !relHeaders { hwWhy.append("the release firmware tree isn't at \(er301Rel.path)") }
    if !ti { hwWhy.append("the module's compiler isn't in ~/ti (gcc-arm-none-eabi-4_9-2015q3)") }
    if !fm.isExecutableFile(atPath: swig421) { hwWhy.append("SWIG 4.2.1 isn't in ~/.local/swig-4.2.1") }
    return ["ok": true, "build": headers && gcc != nil && swig != nil, "emu": er301EmuBin() != nil && er301CorePkg() != nil,
            "hw": relHeaders && ti && fm.isExecutableFile(atPath: swig421), "why": why.joined(separator: "; "), "hwWhy": hwWhy.joined(separator: "; "),
            "firmware": er301Root.path, "gcc": gcc.map { "gcc-" + $0 } ?? "", "asm": ti || armgcc != nil, "folder": er301Docs.path]
}
func er301Name(_ a: [String: Any]) -> (String, String)? {
    let n = (a["name"] as? String ?? "").lowercased()
    let v = a["version"] as? String ?? "0.0.1"
    guard n.range(of: "^[a-z][a-z0-9]{0,23}$", options: .regularExpression) != nil,
          v.range(of: "^[0-9]+\\.[0-9]+\\.[0-9]+$", options: .regularExpression) != nil else { return nil }
    return (n, v)
}
/// writes the package's files into its build folder (and a copy of the sources into Documents)
func er301Prepare(_ name: String, _ files: [String: String]) -> (URL, String?) {
    let dir = er301Work.appendingPathComponent(name)
    try? fm.createDirectory(at: dir, withIntermediateDirectories: true)
    for f in (try? fm.contentsOfDirectory(atPath: dir.path)) ?? [] where !["testing", "release"].contains(f) { try? fm.removeItem(at: dir.appendingPathComponent(f)) }
    let docs = er301Docs.appendingPathComponent(name)
    if !er301TestRun {      // (test runs leave ~/Documents alone)
        try? fm.createDirectory(at: docs, withIntermediateDirectories: true)
        for f in (try? fm.contentsOfDirectory(atPath: docs.path)) ?? [] where f != "for-the-module" { try? fm.removeItem(at: docs.appendingPathComponent(f)) }
    }
    for (path, text) in files {
        guard path.range(of: "^(assets/)?[A-Za-z][A-Za-z0-9_.-]*$", options: .regularExpression) != nil, !path.contains("..") else { return (dir, "\(path) isn't a file name a package can have") }
        for root in (er301TestRun ? [dir] : [dir, docs]) {
            let f = root.appendingPathComponent(path)
            try? fm.createDirectory(at: f.deletingLastPathComponent(), withIntermediateDirectories: true)
            try? text.write(to: f, atomically: true, encoding: .utf8)
        }
    }
    let kit = webRoot.appendingPathComponent("tracks/er301/kit")
    for f in ["Makefile", "swig.sh"] { try? fm.copyItem(at: kit.appendingPathComponent(f), to: dir.appendingPathComponent(f)) }
    chmod(dir.appendingPathComponent("swig.sh").path, 0o755)
    try? fm.createDirectory(at: dir.appendingPathComponent("shim"), withIntermediateDirectories: true)
    let sdk = String(decoding: run("/usr/bin/xcrun", ["--show-sdk-path"], seconds: 20).out, as: UTF8.self).trimmingCharacters(in: .whitespacesAndNewlines)
    // Homebrew GCC ships a "fixed" stdio.h made for an older macOS SDK: go straight to the real one
    try? "#include \"\(sdk)/usr/include/stdio.h\"\n".write(to: dir.appendingPathComponent("shim/stdio.h"), atomically: true, encoding: .utf8)
    return (dir, nil)
}
/// objdump text, keeping only the functions whose name matches `keep`, and what they call
func er301Functions(_ dis: String, keep: String) -> String {
    var blocks: [(String, String)] = []
    var name = "", cur = ""
    for line in dis.split(separator: "\n", omittingEmptySubsequences: false) {
        if line.hasSuffix(">:"), let a = line.firstIndex(of: "<") {
            if !name.isEmpty { blocks.append((name, cur)) }
            name = String(line[line.index(after: a)..<line.index(line.endIndex, offsetBy: -2)]); cur = String(line) + "\n"
        } else if !name.isEmpty { cur += line + "\n" }
    }
    if !name.isEmpty { blocks.append((name, cur)) }
    let wanted = blocks.filter { $0.0.range(of: keep, options: .regularExpression) != nil }
    var names = Set(wanted.map { $0.0 })
    for (_, text) in wanted {           // and one level of what they call
        for m in text.split(separator: "\n") where m.contains("\tbl") || m.contains(" bl ") || m.contains("\tb\t") {
            if let a = m.firstIndex(of: "<"), let b = m.lastIndex(of: ">"), a < b { names.insert(String(m[m.index(after: a)..<b]).components(separatedBy: "+0x")[0]) }
        }
    }
    return blocks.filter { names.contains($0.0) }.map { $0.1 }.joined(separator: "\n")
}

/// the emulator, headless: commands in on stdin, "@..." replies out, one at a time
final class Emu {
    let proc = Process(), input = Pipe(), output = Pipe()
    var buf = Data(), log: [String] = []
    let lock = NSLock()
    init?(bin: String, config: URL, cwd: URL) {
        proc.executableURL = URL(fileURLWithPath: bin)
        proc.arguments = ["--headless", "--seed", "301", "-c", config.path]
        proc.currentDirectoryURL = cwd
        var env = ProcessInfo.processInfo.environment
        env["SDL_AUDIODRIVER"] = "dummy"; env["SDL_VIDEODRIVER"] = "dummy"
        proc.environment = env
        proc.standardInput = input; proc.standardOutput = output; proc.standardError = output
        output.fileHandleForReading.readabilityHandler = { [weak self] h in let d = h.availableData; guard let s = self else { return }; s.lock.lock(); s.buf.append(d); s.lock.unlock() }
        do { try proc.run() } catch { return nil }
    }
    func send(_ line: String) { try? input.fileHandleForWriting.write(contentsOf: Data((line + "\n").utf8)) }
    /// the next reply (without the @), or nil if none came in time or the emulator stopped
    func reply(_ seconds: Double) -> String? {
        let end = Date().addingTimeInterval(seconds)
        while Date() < end {
            lock.lock()
            if let i = buf.firstIndex(of: 10) {
                let l = String(decoding: buf[buf.startIndex..<i], as: UTF8.self).trimmingCharacters(in: .controlCharacters)
                buf = Data(buf[(i + 1)...]); lock.unlock()
                if l.hasPrefix("@") { if l.hasPrefix("@trace") { continue }; return String(l.dropFirst()).trimmingCharacters(in: .whitespaces) }
                log.append(l.replacingOccurrences(of: "\u{1b}\\[[0-9;]*m", with: "", options: .regularExpression)); continue
            }
            lock.unlock()
            if !proc.isRunning { usleep(20_000); lock.lock(); let empty = buf.firstIndex(of: 10) == nil; lock.unlock(); if empty { return nil } }
            usleep(3000)
        }
        return nil
    }
    func stop() {
        send("quit")
        let end = Date().addingTimeInterval(4)
        while proc.isRunning && Date() < end { usleep(20_000) }
        if proc.isRunning { proc.terminate(); usleep(100_000); if proc.isRunning { kill(proc.processIdentifier, SIGKILL) } }
        output.fileHandleForReading.readabilityHandler = nil
    }
}
let er301TestRun = ["--selftest", "--e2e", "--shot"].contains { CommandLine.arguments.contains($0) }   // test runs leave ~/Documents alone
let er301Lock = NSLock()   // one emulator and one build at a time

// ------------------------------------------------------------------ the API

func b64(_ d: Data) -> String { d.base64EncodedString() }

/// Every request from the pages: name + arguments in, a JSON-able dictionary out.
/// the colour theme all Bordwerkzeug apps share (kit/themes/THEMES.md): the page reads it, this only carries the text.
/// A test run has none, unless it is given a folder of its own.
let themeFile: URL? = {
    if let t = ProcessInfo.processInfo.environment["BORDWERKZEUG_THEME_DIR"], !t.isEmpty { return URL(fileURLWithPath: t, isDirectory: true).appendingPathComponent("theme.svg") }
    return quietRun || e2eMode ? nil : home.appendingPathComponent("Library/Application Support/bordwerkzeug/theme.svg")
}()
func themeText() -> String {   // as a JavaScript string
    guard let f = themeFile, let n = (try? FileManager.default.attributesOfItem(atPath: f.path))?[.size] as? Int, n <= 65536, let d = try? Data(contentsOf: f),
          let j = try? JSONSerialization.data(withJSONObject: String(decoding: d, as: UTF8.self), options: .fragmentsAllowed) else { return "''" }
    return String(decoding: j, as: UTF8.self)
}

func api(_ name: String, _ a: [String: Any]) -> [String: Any] {
    switch name {

    case "progress.load":
        let f = support.appendingPathComponent(e2eMode ? (e2ePart > 1 ? "progress-e2e-\(e2ePart).json" : "progress-e2e.json") : "progress.json")
        if let d = try? Data(contentsOf: f), let o = try? JSONSerialization.jsonObject(with: d) { return ["ok": true, "progress": o] }
        return ["ok": true, "progress": NSNull()]

    case "progress.save":
        let f = support.appendingPathComponent(e2eMode ? (e2ePart > 1 ? "progress-e2e-\(e2ePart).json" : "progress-e2e.json") : "progress.json")
        if let p = a["progress"], let d = try? JSONSerialization.data(withJSONObject: p, options: [.prettyPrinted, .sortedKeys]) {
            try? d.write(to: f, options: .atomic); return ["ok": true]
        }
        return ["ok": false]

    case "theme.save":    // {text}: the shared theme; empty: back to each app's own look
        guard let f = themeFile else { return ["ok": true] }
        let text = a["text"] as? String ?? ""
        do {
            if text.isEmpty { if FileManager.default.fileExists(atPath: f.path) { try FileManager.default.removeItem(at: f) }; return ["ok": true] }
            guard text.utf8.count <= 65536 else { return ["ok": false] }
            try FileManager.default.createDirectory(at: f.deletingLastPathComponent(), withIntermediateDirectories: true)
            try Data(text.utf8).write(to: f, options: .atomic)
            return ["ok": true]
        } catch { return ["ok": false, "error": error.localizedDescription] }

    case "file.save":     // your creations: ~/Documents/Wirewood/<name>
        guard let n = a["name"] as? String, !n.contains(".."), let t = a["text"] as? String else { return ["ok": false] }
        let f = documents.appendingPathComponent(n)
        try? fm.createDirectory(at: f.deletingLastPathComponent(), withIntermediateDirectories: true)
        do { try t.write(to: f, atomically: true, encoding: .utf8); return ["ok": true, "path": f.path] } catch { return ["ok": false, "error": error.localizedDescription] }

    case "file.load":
        guard let n = a["name"] as? String, !n.contains("..") else { return ["ok": false] }
        if let t = try? String(contentsOf: documents.appendingPathComponent(n), encoding: .utf8) { return ["ok": true, "text": t] }
        return ["ok": false]

    case "file.delete":   // a file you saved (the end-to-end test cleans up after itself)
        guard let n = a["name"] as? String, !n.contains(".."), !n.isEmpty else { return ["ok": false] }
        do { try fm.removeItem(at: documents.appendingPathComponent(n)); return ["ok": true] } catch { return ["ok": false, "error": error.localizedDescription] }

    case "proc.running":  // is a program running (the test checks uxnemu opened)
        let r = run("/usr/bin/pgrep", ["-x", a["name"] as? String ?? "-"], seconds: 5)
        return ["ok": true, "running": r.status == 0, "pids": text(r.out)]

    case "proc.stop":
        let n = a["name"] as? String ?? "-"
        guard ["uxnemu"].contains(n) else { return ["ok": false] }
        _ = run("/usr/bin/pkill", ["-x", n], seconds: 5)
        return ["ok": true]

    case "file.list":
        let items = (fm.enumerator(atPath: documents.path)?.allObjects as? [String] ?? []).filter { !$0.hasPrefix("plugins/") && !$0.hasSuffix(".DS_Store") && $0.range(of: "^er301/[^/]+/", options: .regularExpression) == nil && $0.range(of: "^er301/[a-z][a-z0-9]*$", options: .regularExpression) == nil }   // (an ER-301 package's folder is its own)
        return ["ok": true, "files": items.sorted()]

    case "reveal":        // show a file or folder in the Finder
        let p = (a["path"] as? String).map { NSString(string: $0).expandingTildeInPath } ?? documents.path
        DispatchQueue.main.async { NSWorkspace.shared.selectFile(p, inFileViewerRootedAtPath: "") }
        return ["ok": true]

    case "tools":         // what this Mac can run
        return ["ok": true, "clang": fm.isExecutableFile(atPath: clang), "gforth": gforth != nil, "gs": ghostscript != nil,
                "uxn": uxnasm != nil && uxncli != nil, "uxnemu": uxnemu != nil, "juce": juce != nil, "documents": documents.path,
                "avr": avrgcc != nil, "arm": armgcc != nil, "arduino": arduinoCLI != nil, "lua": luajit != nil && luaInclude != nil, "go": Found.go != nil,
                "python": Found.python([])?.version ?? false, "numpy": Found.python(["numpy"])?.has.contains("numpy") ?? false, "torch": Found.python(["torch"])?.has.contains("torch") ?? false, "er301": (er301Tools()["build"] as? Bool) ?? false]

    case "c.run":         // {code, lang: "c"|"cpp", mode: "main"|"audio", seconds, args}
        let code = a["code"] as? String ?? ""
        let cpp = (a["lang"] as? String) == "cpp"
        let audio = (a["mode"] as? String) == "audio"
        let secs = min(30, (a["seconds"] as? Double) ?? 2)
        let d = tempDir(); defer { try? fm.removeItem(at: d) }
        let src = d.appendingPathComponent(cpp ? "main.cpp" : "main.c")
        try? code.write(to: src, atomically: true, encoding: .utf8)
        let inc = webRoot.appendingPathComponent("examples/c")       // wirewood.h lives here
        var args = ["-O2", "-I", inc.path, "-o", d.appendingPathComponent("prog").path, src.path]
        if (a["lua"] as? Bool) == true, let li = luaInclude {         // C that embeds Lua (like norns' matron)
            args += ["-I", li, "-L", URL(fileURLWithPath: li).deletingLastPathComponent().deletingLastPathComponent().appendingPathComponent("lib").path, "-lluajit-5.1"]
        }
        for extra in (a["includes"] as? [String] ?? []) where !extra.contains("..") {   // a track's own headers, e.g. tracks/boards/sim
            args.insert(contentsOf: ["-I", webRoot.appendingPathComponent(extra).path], at: 0)
        }
        args += cpp ? ["-std=c++17"] : ["-std=c11", "-lm"]
        if audio { args.insert("-DWW_AUDIO=1", at: 0); args.insert("-DWW_SECONDS=\(secs)", at: 0) }
        let c = run(cpp ? clangxx : clang, args, cwd: d, seconds: 30)
        if c.status != 0 { return ["ok": false, "stage": "compile", "errors": text(c.err)] }
        let wav = d.appendingPathComponent("out.wav")
        let r = run(d.appendingPathComponent("prog").path, audio ? [wav.path] : (a["args"] as? [String] ?? []),
                    cwd: d, stdin: (a["stdin"] as? String).map { Data($0.utf8) }, seconds: 10)
        var res: [String: Any] = ["ok": r.status == 0 && !r.timedOut, "stage": "run", "stdout": text(r.out), "stderr": text(r.err),
                                  "status": r.status, "timedOut": r.timedOut, "warnings": text(c.err)]
        if let w = try? Data(contentsOf: wav) { res["wav"] = b64(w) }
        return res

    case "forth.run":     // {code}: gforth, with the esolang guide's pebble.fs / wav.fs / midi.fs next to it
        guard let g = gforth else { return ["ok": false, "errors": "gforth isn't installed (brew install gforth)"] }
        let d = tempDir(); defer { try? fm.removeItem(at: d) }
        for f in ["pebble.fs", "wav.fs", "midi.fs", "nib.fs", "arp.nib", "song.fs"] {
            try? fm.copyItem(at: webRoot.appendingPathComponent("examples/" + f), to: d.appendingPathComponent(f))
        }
        try? (a["code"] as? String ?? "").write(to: d.appendingPathComponent("main.fs"), atomically: true, encoding: .utf8)
        let r = run(g, ["main.fs", "-e", "bye"], cwd: d, seconds: (a["seconds"] as? Double) ?? 10)
        var res: [String: Any] = ["ok": r.status == 0 && !r.timedOut, "stdout": text(r.out), "stderr": text(r.err), "timedOut": r.timedOut]
        for (k, f) in [("wav", "out.wav"), ("midi", "out.mid")] { if let w = try? Data(contentsOf: d.appendingPathComponent(f)) { res[k] = b64(w) } }
        return res

    case "ps.run":        // {code, as: "png"|"stdout"}: Ghostscript draws the page, or writes what the program prints
        guard let gs = ghostscript else { return ["ok": false, "errors": "Ghostscript isn't installed"] }
        let d = tempDir(); defer { try? fm.removeItem(at: d) }
        let src = d.appendingPathComponent("main.ps")
        try? (a["code"] as? String ?? "").write(to: src, atomically: true, encoding: .utf8)
        if (a["as"] as? String) == "stdout" {
            let r = run(gs, ["-q", "-dNODISPLAY", "-dBATCH", "-dNOPAUSE", "-dNOSAFER", src.path], cwd: d, seconds: 15)
            return ["ok": r.status == 0, "stdout": b64(r.out), "stderr": text(r.err)]
        }
        let png = d.appendingPathComponent("page.png")
        var gsArgs = ["-q", "-dBATCH", "-dNOPAUSE", "-dSAFER", "-sDEVICE=png16m", "-dTextAlphaBits=4", "-dGraphicsAlphaBits=4"]
        gsArgs += ["-r\((a["dpi"] as? Int) ?? 72)", "-o", png.path, src.path]
        let r = run(gs, gsArgs, cwd: d, seconds: 15)
        var res: [String: Any] = ["ok": r.status == 0, "stdout": text(r.out), "stderr": text(r.err)]
        if let p = try? Data(contentsOf: png) { res["png"] = b64(p) }
        return res

    case "uxn.run":       // {code, emu: bool}: uxnasm, then uxncli (what it prints comes back) or the real uxnemu window
        guard let asm = uxnasm, let cli = uxncli else { return ["ok": false, "errors": "uxn isn't installed (uxnasm / uxncli)"] }
        let d = tempDir()
        try? (a["code"] as? String ?? "").write(to: d.appendingPathComponent("main.tal"), atomically: true, encoding: .utf8)
        let c = run(asm, ["main.tal", "main.rom"], cwd: d, seconds: 10)
        if c.status != 0 { try? fm.removeItem(at: d); return ["ok": false, "stage": "assemble", "errors": text(c.out) + text(c.err)] }
        if (a["emu"] as? Bool) == true, let emu = uxnemu {
            let p = Process(); p.executableURL = URL(fileURLWithPath: emu); p.arguments = [d.appendingPathComponent("main.rom").path]
            try? p.run()
            return ["ok": true, "stage": "emu", "assembler": text(c.out) + text(c.err)]
        }
        defer { try? fm.removeItem(at: d) }
        let rom = (try? Data(contentsOf: d.appendingPathComponent("main.rom"))) ?? Data()
        let r = run(cli, ["main.rom"], cwd: d, seconds: (a["seconds"] as? Double) ?? 5)
        return ["ok": !r.timedOut, "stage": "run", "stdout": b64(r.out), "text": text(r.out), "stderr": text(r.err),
                "assembler": text(c.out) + text(c.err), "rom": b64(rom), "timedOut": r.timedOut]

    case "mcu.size":      // {code, target: "avr" (ATmega328P, an Uno) | "m7" (Cortex-M7: Teensy 4, Daisy) | "m4" (Cortex-M4F: the SP-1)}
        let target = a["target"] as? String ?? "avr"
        let cpp = (a["lang"] as? String) == "cpp"                 // C++ (Teensy, Daisy) as well as C
        let d = tempDir(); defer { try? fm.removeItem(at: d) }
        let src = d.appendingPathComponent(cpp ? "main.cpp" : "main.c")
        try? (a["code"] as? String ?? "").write(to: src, atomically: true, encoding: .utf8)
        if target == "avr" {
            guard let g = avrgcc else { return ["ok": false, "errors": "avr-gcc isn't installed (brew install avr-gcc)"] }
            let c = run(g, ["-mmcu=atmega328p", "-Os", "-DF_CPU=16000000UL"] + (cpp ? ["-x", "c++", "-fno-exceptions", "-fno-rtti"] : []) + ["-o", "main.elf", src.lastPathComponent], cwd: d, seconds: 30)
            if c.status != 0 { return ["ok": false, "stage": "compile", "errors": text(c.err)] }
            let sz = run(which(["/opt/homebrew/bin/avr-size", "/usr/local/bin/avr-size"]) ?? g.replacingOccurrences(of: "bin/avr-gcc", with: "bin/avr-size"), ["-A", "main.elf"], cwd: d)
            let dis = run(which(["/opt/homebrew/bin/avr-objdump", "/usr/local/bin/avr-objdump"]) ?? g.replacingOccurrences(of: "bin/avr-gcc", with: "bin/avr-objdump"), ["-d", "--no-show-raw-insn", "main.elf"], cwd: d)
            return ["ok": true, "size": text(sz.out), "asm": String(text(dis.out, limit: 400_000).split(separator: "\n").drop(while: { !$0.contains("<main>:") }).prefix(160).joined(separator: "\n")), "warnings": text(c.err)]
        }
        guard let g = armgcc else { return ["ok": false, "errors": "arm-none-eabi-gcc isn't installed (brew install --cask gcc-arm-embedded)"] }
        let cpu = target == "m4" ? ["-mcpu=cortex-m4", "-mfpu=fpv4-sp-d16"] : ["-mcpu=cortex-m7", "-mfpu=fpv5-d16"]
        let c = run(g, cpu + ["-mthumb", "-mfloat-abi=hard", "-Os", "-ffunction-sections"] + (cpp ? ["-x", "c++", "-fno-exceptions", "-fno-rtti"] : []) + ["-c", "-o", "main.o", src.lastPathComponent], cwd: d, seconds: 30)
        if c.status != 0 { return ["ok": false, "stage": "compile", "errors": text(c.err)] }
        let sz = run(g.replacingOccurrences(of: "arm-none-eabi-gcc", with: "arm-none-eabi-size"), ["-A", "main.o"], cwd: d)
        let dis = run(g.replacingOccurrences(of: "arm-none-eabi-gcc", with: "arm-none-eabi-objdump"), ["-d", "--no-show-raw-insn", "main.o"], cwd: d)
        return ["ok": true, "size": text(sz.out), "asm": String(text(dis.out, limit: 200_000).split(separator: "\n").prefix(200).joined(separator: "\n")), "warnings": text(c.err)]

    case "arduino.boards":   // what's plugged in, as arduino-cli sees it
        guard let cli = arduinoCLI else { return ["ok": false, "error": "arduino-cli wasn't found (it comes with the Arduino IDE)"] }
        let r = run(cli, ["board", "list", "--format", "json"], seconds: 20)
        return ["ok": r.status == 0, "json": text(r.out), "error": text(r.err)]

    case "arduino.cores":
        guard let cli = arduinoCLI else { return ["ok": false, "error": "arduino-cli wasn't found"] }
        let r = run(cli, ["core", "list"], seconds: 20)
        return ["ok": r.status == 0, "text": text(r.out)]

    case "arduino.build":    // {code (a sketch), fqbn: "arduino:avr:uno", upload: false, port}: compile (and upload) a real sketch
        guard let cli = arduinoCLI else { return ["ok": false, "error": "arduino-cli wasn't found (it comes with the Arduino IDE)"] }
        let d = tempDir(); defer { try? fm.removeItem(at: d) }
        let sk = d.appendingPathComponent("sketch")
        try? fm.createDirectory(at: sk, withIntermediateDirectories: true)
        try? (a["code"] as? String ?? "").write(to: sk.appendingPathComponent("sketch.ino"), atomically: true, encoding: .utf8)
        let fqbn = a["fqbn"] as? String ?? "arduino:avr:uno"
        var args = ["compile", "--fqbn", fqbn, sk.path]
        if (a["upload"] as? Bool) == true, let port = a["port"] as? String { args += ["--upload", "--port", port] }
        let r = run(cli, args, seconds: 300)
        return ["ok": r.status == 0, "output": text(r.out), "errors": text(r.err)]

    case "lua.run":       // {code, seconds, stdin}: LuaJIT runs the program once; what it printed comes back
        guard let lj = luajit else { return ["ok": false, "errors": "LuaJIT isn't installed (brew install luajit)"] }
        let d = tempDir(); defer { try? fm.removeItem(at: d) }
        try? (a["code"] as? String ?? "").write(to: d.appendingPathComponent("main.lua"), atomically: true, encoding: .utf8)
        let r = run(lj, ["main.lua"], cwd: d, stdin: (a["stdin"] as? String).map { Data($0.utf8) }, seconds: (a["seconds"] as? Double) ?? 5)
        return ["ok": r.status == 0 && !r.timedOut, "stdout": text(r.out), "stderr": text(r.err), "timedOut": r.timedOut, "version": "LuaJIT 2.1 (Lua 5.1)"]

    case "py.run":        // {code, files, main, need: ["numpy"], seconds, stdin, args}: Python runs main.py once
        let need = a["need"] as? [String] ?? []
        guard let py = Found.python(need) else { return ["ok": false, "missing": ["python"], "errors": "Python 3 isn't installed (brew install python, or python.org)"] }
        let missing = need.filter { !py.has.contains($0) }
        if !missing.isEmpty { return ["ok": false, "missing": missing, "version": py.version, "errors": "this step needs \(missing.joined(separator: " and ")) for Python (\(py.path) -m pip install \(missing.joined(separator: " ")))"] }
        let d = tempDir(); defer { try? fm.removeItem(at: d) }
        putFiles(a["files"], in: d)
        let mainFile = (a["main"] as? String).flatMap { $0.contains("..") || $0.hasPrefix("/") ? nil : $0 } ?? "main.py"
        if let code = a["code"] as? String { putFiles([mainFile: code], in: d) }
        let r = run(py.path, ["-B", mainFile] + (a["args"] as? [String] ?? []), cwd: d, stdin: Data((a["stdin"] as? String ?? "").utf8), seconds: min(120, (a["seconds"] as? Double) ?? 10),
                    extraEnv: ["PYTHONHASHSEED": "0", "PYTHONIOENCODING": "utf-8", "PYTHONUTF8": "1", "PYTHON_COLORS": "0", "PYTHONPATH": ""])
        let here = [d.path + "/", "/private" + d.path + "/", d.resolvingSymlinksInPath().path + "/"]     // messages name the learner's files, not the folder they ran in
        let clean = { (s: String) in here.reduce(s) { $0.replacingOccurrences(of: $1, with: "") } }
        return ["ok": r.status == 0 && !r.timedOut, "stdout": clean(text(r.out, limit: 2_000_000)), "stderr": clean(text(r.err)), "status": r.status, "timedOut": r.timedOut, "version": py.version]

    case "go.run":        // {files, test: true, seconds}: the real Go, when it is installed
        guard let go = Found.go else { return ["ok": false, "missing": ["go"], "errors": "Go isn't installed (brew install go)"] }
        let d = tempDir(); defer { try? fm.removeItem(at: d) }
        putFiles(a["files"], in: d)
        if !fm.fileExists(atPath: d.appendingPathComponent("go.mod").path) { putFiles(["go.mod": "module wirewood\n\ngo 1.21\n"], in: d) }
        let r = run(go, (a["test"] as? Bool) == true ? ["test", "./..."] : ["run", "."], cwd: d, stdin: Data((a["stdin"] as? String ?? "").utf8), seconds: min(120, (a["seconds"] as? Double) ?? 60),
                    extraEnv: ["GOFLAGS": "-mod=mod", "GOPROXY": "off", "GOTOOLCHAIN": "local", "GOTELEMETRY": "off"])
        return ["ok": r.status == 0 && !r.timedOut, "stdout": text(r.out), "stderr": text(r.err), "timedOut": r.timedOut]

    case "lua.start":     // {code, harness: "tracks/norns/harness.lua"}: a Lua program that keeps running
        guard let ses = LuaSession(code: a["code"] as? String ?? "", harness: a["harness"] as? String) else { return ["ok": false, "errors": "LuaJIT isn't installed (brew install luajit)"] }
        let id = String(UUID().uuidString.prefix(8)).lowercased()
        luaLock.lock()
        for (k, v) in luaSessions where Date().timeIntervalSince(v.last) > 120 { v.stop(); luaSessions[k] = nil }   // forgotten ones
        luaSessions[id] = ses; luaLock.unlock()
        usleep(UInt32(((a["wait"] as? Double) ?? 60) * 1000))
        let (o, e) = ses.take()
        return ["ok": true, "id": id, "out": o, "err": e, "alive": ses.proc.isRunning]

    case "lua.send":      // {id, lines: [...], wait: ms}: events in, what it printed out
        luaLock.lock(); let ses = luaSessions[a["id"] as? String ?? ""]; luaLock.unlock()
        guard let s = ses else { return ["ok": false, "errors": "that Lua session has ended"] }
        s.send(a["lines"] as? [String] ?? [])
        usleep(UInt32(min(500, (a["wait"] as? Double) ?? 15) * 1000))
        let (o, e) = s.take()
        return ["ok": true, "out": o, "err": e, "alive": s.proc.isRunning]

    case "lua.stop":
        luaLock.lock(); let ses = luaSessions.removeValue(forKey: a["id"] as? String ?? ""); luaLock.unlock()
        ses?.stop()
        return ["ok": true]

    case "sp1.ports":
        return ["ok": true, "ports": sp1Ports()]

    case "sp1.hello":     // which SP-1s answer, and with what
        var found: [[String: Any]] = []
        for p in sp1Ports() {
            guard let s = Serial(p) else { continue }
            s.settle(); s.write("SCQ HELLO\n")
            var who = ""
            let end = Date().addingTimeInterval(3)
            while Date() < end, let l = s.line(0.5) { if l.hasPrefix("SLEEPCOUSONIQUE") { who = l; break } }
            found.append(["port": p, "answer": who])
        }
        return ["ok": true, "sp1": found]

    case "sp1.try":       // {text, port?}: play a dream on the SP-1 without keeping it (Sleepcousonique 1.4+)
        let ports = sp1Ports()
        guard let port = (a["port"] as? String) ?? ports.first, let s = Serial(port) else { return ["ok": false, "error": "no SP-1 plugged in (and the Sleepcousonique editor closed: it holds the port)"] }
        let body = Data((a["text"] as? String ?? "").utf8)
        s.settle()
        s.write("SCQ TRY \(body.count)\n"); s.write(body)
        let end = Date().addingTimeInterval(6)
        var lines: [String] = []
        while Date() < end, let l = s.line(0.5) {
            if l.contains("SCQ HANDS") { continue }
            lines.append(l)
            if l.hasPrefix("OK") || l.hasPrefix("ERR") { return ["ok": l.hasPrefix("OK"), "answer": l, "port": port, "log": lines.suffix(8).joined(separator: "\n")] }
        }
        return ["ok": false, "error": "the SP-1 didn't answer: is it on, and running Sleepcousonique 1.4 or later?", "log": lines.suffix(8).joined(separator: "\n")]

    case "plugin.build":  // {name, kind: "effect"|"synth", process: C++ body, params: [[id,name,min,max,def]]}
        guard let jucePath = juce else { return ["ok": false, "error": "JUCE wasn't found (looked in ~/partials/JUCE)"] }
        let raw = (a["name"] as? String ?? "Mine").filter { $0.isLetter || $0.isNumber }
        let name = raw.isEmpty ? "Mine" : String(raw.prefix(24))
        let dir = documents.appendingPathComponent("plugins/" + name)
        try? fm.createDirectory(at: dir, withIntermediateDirectories: true)
        let tmpl = webRoot.appendingPathComponent("examples/plugin")
        func fill(_ f: String) -> String {
            var s = (try? String(contentsOf: tmpl.appendingPathComponent(f), encoding: .utf8)) ?? ""
            s = s.replacingOccurrences(of: "@NAME@", with: name)
            s = s.replacingOccurrences(of: "@JUCE@", with: jucePath)
            s = s.replacingOccurrences(of: "@SYNTH@", with: (a["kind"] as? String) == "synth" ? "TRUE" : "FALSE")
            s = s.replacingOccurrences(of: "@CODE4@", with: pluginCode(name))
            s = s.replacingOccurrences(of: "@PROCESS@", with: a["process"] as? String ?? "")
            s = s.replacingOccurrences(of: "@MEMBERS@", with: a["members"] as? String ?? "")
            var ps = ""
            for p in (a["params"] as? [[Any]] ?? []) where p.count >= 5 {
                ps += "    add (\"\(p[0])\", \"\(p[1])\", \(p[2]), \(p[3]), \(p[4]));\n"
            }
            return s.replacingOccurrences(of: "@PARAMS@", with: ps)
        }
        for f in ["CMakeLists.txt", "Plugin.cpp"] { try? fill(f).write(to: dir.appendingPathComponent(f), atomically: true, encoding: .utf8) }
        let id = UUID().uuidString.prefix(8).lowercased()
        let job = Job(); jobsLock.lock(); jobs[String(id)] = job; jobsLock.unlock()
        DispatchQueue.global().async {
            func say(_ s: String) { job.lock.lock(); job.log += s; job.lock.unlock() }
            say("building \(name) with JUCE (the first build takes a few minutes; later ones seconds)\n")
            let cm = which(["/opt/homebrew/bin/cmake", "/usr/local/bin/cmake"]) ?? "cmake"
            let c1 = run(cm, ["-B", "build", "-G", "Ninja", "-DCMAKE_BUILD_TYPE=Release"], cwd: dir, seconds: 600)
            say(text(c1.out, limit: 4000) + text(c1.err, limit: 8000))
            var ok = c1.status == 0
            if ok {
                let c2 = run(cm, ["--build", "build"], cwd: dir, seconds: 1800)
                say(String(text(c2.out, limit: 400_000).suffix(6000)) + text(c2.err, limit: 20000))
                ok = c2.status == 0
            }
            say(ok ? "\nbuilt: \(name).vst3 and \(name).component are in ~/Library/Audio/Plug-Ins (rescan in your DAW)\n" : "\nthe build stopped: the first error above is the one to fix\n")
            job.lock.lock(); job.ok = ok; job.done = true; job.lock.unlock()
        }
        return ["ok": true, "job": String(id), "folder": dir.path]

    case "plugin.status":
        jobsLock.lock(); let j = jobs[a["job"] as? String ?? ""]; jobsLock.unlock()
        guard let job = j else { return ["ok": false] }
        job.lock.lock(); defer { job.lock.unlock() }
        return ["ok": true, "done": job.done, "built": job.ok, "log": String(job.log.suffix(12000))]

    case "er301.tools":   // what this Mac has for building and running ER-301 packages
        return er301Tools()

    case "er301.build":   // {name, version, files: {path: text}, target: "emu"|"hw"}: make a package
        guard let (name, version) = er301Name(a) else { return ["ok": false, "error": "a package's name is lowercase letters and digits (starting with a letter), its version like 0.0.1"] }
        let hw = (a["target"] as? String) == "hw"
        let t = er301Tools()
        if !(t["build"] as? Bool ?? false) { return ["ok": false, "unavailable": true, "error": "can't build ER-301 packages on this Mac: " + (t["why"] as? String ?? "")] }
        if hw && !(t["hw"] as? Bool ?? false) { return ["ok": false, "unavailable": true, "error": "can't build for the module on this Mac: " + (t["hwWhy"] as? String ?? "")] }
        er301Lock.lock(); defer { er301Lock.unlock() }
        let (dir, bad) = er301Prepare(name, a["files"] as? [String: String] ?? [:])
        // a clean build every time (it takes seconds): Apple's make 3.81 compares times to the second, so an edit
        // made in the same second as the last build would look already built
        try? fm.removeItem(at: dir.appendingPathComponent(hw ? "release" : "testing"))
        if let b = bad { return ["ok": false, "error": b] }
        var args = ["-j4", "PKGNAME=\(name)", "PKGVERSION=\(version)"]
        var env: [String: String] = [:]
        if hw {
            args += ["ARCH=am335x", "PROFILE=release", "SDKPATH=\(er301Rel.path)"]
        } else {
            let g = brewGcc() ?? "15"
            let shim = dir.appendingPathComponent("shim").path
            env["SDKROOT"] = String(decoding: run("/usr/bin/xcrun", ["--show-sdk-path"], seconds: 20).out, as: UTF8.self).trimmingCharacters(in: .whitespacesAndNewlines)
            args += ["ARCH=darwin", "PROFILE=testing", "SDKPATH=\(er301Emu.path)", "GCC_VERSION=\(g)", "SWIG=\(dir.appendingPathComponent("swig.sh").path)",
                     "CC=gcc-\(g) -isystem \(shim) -fmax-errors=8", "CPP=g++-\(g) -isystem \(shim) -fmax-errors=8"]
        }
        let m = run("/usr/bin/make", args, cwd: dir, seconds: 300, extraEnv: env)
        let out = hw ? "release/am335x" : "testing/darwin"
        let pkg = dir.appendingPathComponent("\(out)/\(name)-\(version).pkg")
        let lib = dir.appendingPathComponent("\(out)/lib\(name).so")
        var res: [String: Any] = ["ok": m.status == 0 && fm.fileExists(atPath: pkg.path), "target": hw ? "hw" : "emu",
                                  "log": String(text(m.out, limit: 400_000).suffix(6000)), "errors": String(text(m.err, limit: 400_000).prefix(12000)), "timedOut": m.timedOut]
        if fm.fileExists(atPath: pkg.path) {
            let z = run("/usr/bin/unzip", ["-l", pkg.path], seconds: 10)
            res["contents"] = text(z.out)
            res["size"] = (try? fm.attributesOfItem(atPath: pkg.path)[.size] as? Int) ?? 0
            res["pkg"] = pkg.path
            if hw {
                if !er301TestRun {        // the one to copy to the SD card, next to your sources
                    let keep = er301Docs.appendingPathComponent("\(name)/for-the-module")
                    try? fm.createDirectory(at: keep, withIntermediateDirectories: true)
                    let dest = keep.appendingPathComponent("\(name)-\(version).pkg")
                    try? fm.removeItem(at: dest); try? fm.copyItem(at: pkg, to: dest)
                    res["pkg"] = dest.path
                }
                let nm = run(tiBin + "/arm-none-eabi-nm", ["-u", lib.path], seconds: 60)
                let dis = run(tiBin + "/arm-none-eabi-objdump", ["-d", "-C", lib.path], seconds: 60)
                res["imports"] = text(nm.out)
                res["asm"] = er301Functions(text(dis.out, limit: 20_000_000), keep: "::(process|draw)\\(")
                res["neon"] = text(dis.out, limit: 20_000_000).split(separator: "\n").filter { $0.range(of: "\\bv(ld|st)[0-9]\\.[0-9]+\\s.*\\[[^]]*:(64|128|256)\\]", options: .regularExpression) != nil }.prefix(20).joined(separator: "\n")
            }
        }
        return res

    case "er301.emu":     // {name, version, units: [moduleName], source: "Test Osc", frames, lua: [expressions]}: run it in the emulator
        guard let (name, version) = er301Name(a) else { return ["ok": false, "error": "no such package"] }
        guard let bin = er301EmuBin(), let core = er301CorePkg() else { return ["ok": false, "unavailable": true, "error": "the ER-301 emulator isn't built on this Mac (" + (er301Tools()["why"] as? String ?? "") + ")"] }
        let pkg = er301Work.appendingPathComponent("\(name)/testing/darwin/\(name)-\(version).pkg")
        guard fm.fileExists(atPath: pkg.path) else { return ["ok": false, "error": "build it for the emulator first"] }
        er301Lock.lock(); defer { er301Lock.unlock() }
        let sb = tempDir(); defer { try? fm.removeItem(at: sb) }
        let repo = sb.appendingPathComponent("front/ER-301/packages"), rear = sb.appendingPathComponent("rear")
        try? fm.createDirectory(at: repo, withIntermediateDirectories: true)
        try? fm.createDirectory(at: rear, withIntermediateDirectories: true)
        let fixtures = er301Emu.appendingPathComponent("testing-assets/emu/fixtures/rear")
        for f in (try? fm.contentsOfDirectory(atPath: fixtures.path)) ?? [] { try? fm.copyItem(at: fixtures.appendingPathComponent(f), to: rear.appendingPathComponent(f)) }
        try? fm.copyItem(at: core, to: repo.appendingPathComponent(core.lastPathComponent))
        try? fm.copyItem(at: pkg, to: repo.appendingPathComponent(pkg.lastPathComponent))
        let cfg = sb.appendingPathComponent("emu.config")
        try? "XROOT \(er301Emu.appendingPathComponent("xroot").path)\nFRONT_ROOT \(sb.path)/front\nREAR_ROOT \(rear.path)\nFRONT_PRESENT true\nREAR_PRESENT true\n".write(to: cfg, atomically: true, encoding: .utf8)
        guard let emu = Emu(bin: bin, config: cfg, cwd: er301Emu) else { return ["ok": false, "error": "the emulator didn't start"] }
        var replies: [[String]] = []
        var alive = true
        func cmd(_ c: String, _ secs: Double = 20) -> String {
            guard alive else { return "" }
            emu.send(c)
            guard let r = emu.reply(secs) else { alive = false; replies.append([c, "(no answer: the emulator stopped)"]); return "" }
            replies.append([c, r]); return r
        }
        let ready = emu.reply(40)
        if ready == nil { alive = false }
        _ = cmd("frames 10")
        let installed = cmd("lua (function() local M=require('Package.Manager') for id,p in pairs(M.getPackages()) do if not p.installed then M.install(p) end end local o={} for id,p in pairs(M.getPackages()) do o[#o+1]=id..'='..tostring(p.installed) end table.sort(o) return table.concat(o,' ') end)()")
        _ = cmd("frames 10")
        func q(_ s: String) -> String { "'" + s.replacingOccurrences(of: "\\", with: "").replacingOccurrences(of: "'", with: "") + "'" }
        if let src = a["source"] as? String, !src.isEmpty {
            _ = cmd("lua (function() local F=require('Unit.Factory') local c=require('Channels').getChain(1) for _,u in ipairs(F.getUnitsByLibrary('builtins')) do if (u.title or u.moduleName)==\(q(src)) then c:loadUnit(u, c:length()+1) return 'loaded' end end return 'not found' end)()")
        }
        var loaded: [String] = []
        for u in (a["units"] as? [String] ?? []) {
            let r = cmd("lua (function() local F=require('Unit.Factory') local c=require('Channels').getChain(1) for _,u in ipairs(F.getUnitsByLibrary(\(q(name))) or {}) do if u.moduleName==\(q(u)) then local s,e=pcall(function() return c:loadUnit(u, c:length()+1) end) if not s then return 'ERR '..tostring(e) end if not e then return 'ERR the unit did not load (see the log)' end return 'loaded' end end return 'not found' end)()")
            loaded.append(u + ": " + r.replacingOccurrences(of: "ok ", with: ""))
        }
        _ = cmd("frames \(min(2000, max(1, (a["frames"] as? Int) ?? 150)))", 60)
        let chain = cmd("lua (function() local c=require('Channels').getChain(1) local o={} for i=1,c:length() do local u=c:getUnit(i) if u then local n={} for k in pairs(u.controls or {}) do n[#n+1]=k end table.sort(n) o[#o+1]=tostring(u.title)..' ['..table.concat(n,',')..']' end end return table.concat(o,' | ') end)()")
        var extra: [String] = []
        for l in (a["lua"] as? [String] ?? []) { extra.append(cmd("lua " + l.replacingOccurrences(of: "\n", with: " "))) }
        let shot = sb.appendingPathComponent("shot.png")
        _ = cmd("cap \(shot.path)")
        emu.stop()
        let crashed = !alive || ready == nil
        let errs = emu.log.filter { $0.range(of: "ERROR|error|traceback|Failed|failed|\\.lua:[0-9]+:", options: .regularExpression) != nil && !$0.contains("STOL_") }.suffix(40)
        var res: [String: Any] = ["ok": !crashed && loaded.allSatisfy { $0.hasSuffix(": loaded") }, "installed": installed, "loaded": loaded, "chain": chain,
                                  "extra": extra, "replies": replies, "crashed": crashed, "errors": errs.joined(separator: "\n"),
                                  "log": emu.log.filter { $0.contains(name) }.suffix(30).joined(separator: "\n")]
        if let p = try? Data(contentsOf: shot) { res["png"] = b64(p) }
        return res

    case "er301.asm":     // {code (a header), makes: ["new Gain()"], opt: "Os"|"O3"}: compile it for the module's Cortex-A8 and show process()
        let ti = fm.isExecutableFile(atPath: tiBin + "/arm-none-eabi-g++")
        let gpp = ti ? tiBin + "/arm-none-eabi-g++" : armgcc.map { $0.replacingOccurrences(of: "gcc", with: "g++") }
        guard let cxx = gpp, fm.isExecutableFile(atPath: cxx) else { return ["ok": false, "unavailable": true, "error": "no ARM compiler on this Mac (the module's is gcc-arm-none-eabi-4_9-2015q3 in ~/ti)"] }
        let sdk = fm.fileExists(atPath: er301Rel.appendingPathComponent("od").path) ? er301Rel : er301Emu
        guard fm.fileExists(atPath: sdk.appendingPathComponent("od/objects/Object.h").path) else { return ["ok": false, "unavailable": true, "error": "the firmware headers aren't on this Mac (\(er301Rel.path))"] }
        let d = tempDir(); defer { try? fm.removeItem(at: d) }
        try? (a["code"] as? String ?? "").write(to: d.appendingPathComponent("unit.h"), atomically: true, encoding: .utf8)
        var tu = "#include \"unit.h\"\n"
        for (i, m) in (a["makes"] as? [String] ?? []).enumerated() where m.range(of: "^new [A-Za-z_][A-Za-z0-9_:]*\\([^;{}]*\\)$", options: .regularExpression) != nil { tu += "void *ww_make_\(i)() { return (void *)(\(m)); }\n" }
        try? tu.write(to: d.appendingPathComponent("unit.cpp"), atomically: true, encoding: .utf8)
        let opt = (a["opt"] as? String) == "O3" ? ["-O3", "-ffast-math"] : ["-Os"]
        let c = run(cxx, ["-c", "-std=gnu++11"] + opt + ["-fno-tree-vectorize", "-ffunction-sections", "-mcpu=cortex-a8", "-mfpu=neon", "-mfloat-abi=hard", "-Dfar=", "-D__DYNAMIC_REENT__",
                       "-I", d.path, "-I", sdk.path, "-I", sdk.appendingPathComponent("arch/am335x").path, "-I", sdk.appendingPathComponent("emu").path, "-include", "cstdint", "-Wno-unused", "-o", "unit.o", "unit.cpp"], cwd: d, seconds: 60)
        if c.status != 0 { return ["ok": false, "stage": "compile", "errors": text(c.err), "compiler": ti ? "gcc 4.9 (the module's)" : "Homebrew arm-none-eabi-gcc"] }
        let bin = URL(fileURLWithPath: cxx).deletingLastPathComponent().path
        let dis = run(bin + "/arm-none-eabi-objdump", ["-d", "-C", "unit.o"], cwd: d, seconds: 30)
        let nm = run(bin + "/arm-none-eabi-nm", ["-u", "unit.o"], cwd: d, seconds: 30)
        return ["ok": true, "asm": er301Functions(text(dis.out, limit: 8_000_000), keep: "::(process|draw)\\("), "imports": text(nm.out), "warnings": text(c.err),
                "compiler": ti ? "gcc 4.9 (the module's own)" : "Homebrew arm-none-eabi-gcc (the module's own isn't in ~/ti)"]

    case "er301.card":    // {name, version, send}: an ER-301 SD card in this Mac? (send: copy the package onto it)
        let vols = ((try? fm.contentsOfDirectory(atPath: "/Volumes")) ?? []).map { "/Volumes/" + $0 }.filter { fm.fileExists(atPath: $0 + "/ER-301") }
        var res: [String: Any] = ["ok": true, "cards": vols]
        if (a["send"] as? Bool) == true {
            guard let (name, version) = er301Name(a) else { return ["ok": false, "error": "no such package"] }
            let pkg = er301Docs.appendingPathComponent("\(name)/for-the-module/\(name)-\(version).pkg")
            guard fm.fileExists(atPath: pkg.path) else { return ["ok": false, "error": "build it for the module first", "cards": vols] }
            guard let v = vols.first else { return ["ok": false, "error": "no ER-301 card found: put the front SD card in this Mac (it has an ER-301 folder)", "cards": vols] }
            let dest = URL(fileURLWithPath: v + "/ER-301/packages")
            try? fm.createDirectory(at: dest, withIntermediateDirectories: true)
            let f = dest.appendingPathComponent(pkg.lastPathComponent)
            try? fm.removeItem(at: f)
            do { try fm.copyItem(at: pkg, to: f); res["copied"] = f.path } catch { return ["ok": false, "error": error.localizedDescription, "cards": vols] }
        }
        return res

    case "selftest.done":
        let lines = a["lines"] as? [String] ?? []
        for l in lines { print(l) }
        let failed = (a["failed"] as? Int) ?? 0
        print(failed == 0 ? "selftest: all good" : "selftest: \(failed) failed")
        fflush(stdout)
        DispatchQueue.main.async { stopAllLua(); exit(failed == 0 ? 0 : 1) }
        return ["ok": true]

    case "log":
        print("page:", a["text"] as? String ?? ""); fflush(stdout)
        return ["ok": true]

    default:
        return ["ok": false, "error": "no such request: \(name)"]
    }
}

// ------------------------------------------------------------------ serving the pages

final class Pages: NSObject, WKURLSchemeHandler {
    static let types = ["html": "text/html", "js": "text/javascript", "mjs": "text/javascript", "css": "text/css", "json": "application/json",
                        "ttf": "font/ttf", "png": "image/png", "svg": "image/svg+xml", "wav": "audio/wav", "txt": "text/plain",
                        "fs": "text/plain", "ps": "text/plain", "tal": "text/plain", "nib": "text/plain", "h": "text/plain", "c": "text/plain", "cpp": "text/plain"]
    func webView(_ w: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url else { return }
        var path = url.path.isEmpty || url.path == "/" ? "/index.html" : url.path
        path = path.removingPercentEncoding ?? path
        let file = webRoot.appendingPathComponent(String(path.dropFirst())).standardizedFileURL
        guard file.path.hasPrefix(webRoot.standardizedFileURL.path), let data = try? Data(contentsOf: file) else {
            task.didReceive(HTTPURLResponse(url: url, statusCode: 404, httpVersion: "HTTP/1.1", headerFields: [:])!)
            task.didReceive(Data("not found".utf8)); task.didFinish(); return
        }
        let type = Pages.types[file.pathExtension.lowercased()] ?? "application/octet-stream"
        task.didReceive(HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1",
                                        headerFields: ["Content-Type": type, "Content-Length": "\(data.count)", "Cache-Control": "no-store"])!)
        task.didReceive(data)
        task.didFinish()
    }
    func webView(_ w: WKWebView, stop task: WKURLSchemeTask) {}
}

final class Bridge: NSObject, WKScriptMessageHandlerWithReply {
    func userContentController(_ c: WKUserContentController, didReceive m: WKScriptMessage, replyHandler: @escaping (Any?, String?) -> Void) {
        guard let o = m.body as? [String: Any], let name = o["name"] as? String else { replyHandler(nil, "bad request"); return }
        let args = o["args"] as? [String: Any] ?? [:]
        // floating window: the page's top bar moves it (one press) or toggles full screen (double press)
        if name == "window.drag" { dragWindow(m.webView?.window); replyHandler(["ok": true], nil); return }
        if name == "window.zoom" { m.webView?.window?.toggleFullScreen(nil); replyHandler(["ok": true], nil); return }
        DispatchQueue.global(qos: .userInitiated).async {
            let r = api(name, args)
            DispatchQueue.main.async { replyHandler(r, nil) }
        }
    }
}

// ------------------------------------------------------------------ the window

final class App: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate {
    var window: NSWindow!
    var web: WKWebView!
    let pages = Pages(), bridge = Bridge()
    var shot: String?
    var startPage = ""
    var selftest = false
    var awake: NSObjectProtocol?

    func applicationDidFinishLaunching(_ n: Notification) {
        let args = CommandLine.arguments
        if let i = args.firstIndex(of: "--shot"), i + 1 < args.count {
            shot = args[i + 1]
            if i + 2 < args.count, args[i + 2].hasPrefix("#") { startPage = args[i + 2] }
        }
        selftest = args.contains("--selftest")
        if e2eMode { startPage = "#/e2e" + ((args.firstIndex(of: "--e2e").map { $0 + 1 < args.count && !args[$0 + 1].hasPrefix("-") ? "?" + args[$0 + 1] : "" }) ?? "") }
        if selftest {   // --selftest [track]
            startPage = "#/selftest"
            if let i = args.firstIndex(of: "--selftest"), i + 1 < args.count, !args[i + 1].hasPrefix("-") { startPage += "?track=" + args[i + 1] }
        }

        let cfg = WKWebViewConfiguration()
        cfg.setURLSchemeHandler(pages, forURLScheme: "wirewood")
        // the end-to-end test keeps its own web storage (it must outlive a restart), so a run that is stopped halfway can't touch your editor text
        if e2eMode, #available(macOS 14, *) { cfg.websiteDataStore = WKWebsiteDataStore(forIdentifier: UUID(uuidString: "E2E00000-0000-4000-8000-00000000000\(e2ePart)")!) }
        cfg.userContentController.addScriptMessageHandler(bridge, contentWorld: .page, name: "api")
        cfg.mediaTypesRequiringUserActionForPlayback = []
        let version = (Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "").filter { $0.isNumber || $0 == "." }
        cfg.userContentController.addUserScript(WKUserScript(source: "window.WIREWOOD_VERSION = '\(version)';", injectionTime: .atDocumentStart, forMainFrameOnly: true))   // shown in the strip along the bottom
        cfg.userContentController.addUserScript(WKUserScript(source: "window.WIREWOOD_THEME = \(themeText());", injectionTime: .atDocumentStart, forMainFrameOnly: true))
        if e2eMode { cfg.userContentController.addUserScript(WKUserScript(source: "window.WIREWOOD_E2E = true;", injectionTime: .atDocumentStart, forMainFrameOnly: true)) }
        if shot != nil {                 // a screenshot is silent: the page turns its own volume to nothing (see core/app.js)
            cfg.userContentController.addUserScript(WKUserScript(source: "window.WIREWOOD_SHOT = true;", injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
        if shot != nil || selftest {     // test runs never touch your progress
            cfg.userContentController.addUserScript(WKUserScript(source: "window.WIREWOOD_TEST = true;", injectionTime: .atDocumentStart, forMainFrameOnly: true))
        }
        cfg.preferences.setValue(true, forKey: "developerExtrasEnabled")   // right-click > Inspect Element: see how any page is made
        web = WKWebView(frame: .zero, configuration: cfg)
        web.navigationDelegate = self
        web.uiDelegate = self
        if #available(macOS 13.3, *) { web.isInspectable = true }

        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1440, height: 900),
                          styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView], backing: .buffered, defer: false)
        window.title = "Wirewood"
        floating(window)
        window.minSize = NSSize(width: 1000, height: 680)
        window.contentView = web
        window.backgroundColor = NSColor(red: 0.02, green: 0.02, blue: 0.02, alpha: 1)
        window.center()
        window.setFrameAutosaveName("Wirewood")
        if shot != nil || selftest || e2eMode { window.setFrame(NSRect(x: 0, y: 0, width: 1440, height: 900), display: true) }
        if quietRun {
            // a screenshot or the self-test stays behind whatever you are doing: the window goes to the back, takes no
            // keys and no focus, and the page keeps running at full speed although nobody can see it
            window.orderBack(nil)
            let keepDrawing = Selector(("_setWindowOcclusionDetectionEnabled:"))
            if web.responds(to: keepDrawing) { web.perform(keepDrawing, with: nil) }
            awake = ProcessInfo.processInfo.beginActivity(options: [.userInitiated, .latencyCritical], reason: "a test run")
        } else { window.makeKeyAndOrderFront(nil) }
        makeMenu()
        web.load(URLRequest(url: URL(string: "wirewood://app/index.html" + startPage)!))
        if !quietRun { NSApp.activate(ignoringOtherApps: true) }
    }

    /// back from another app, or the page loaded again: the shared theme may have been changed there
    func readTheme() { if themeFile != nil && !quietRun { web?.evaluateJavaScript("window.BordThemes && BordThemes.got && BordThemes.got(\(themeText()))") } }
    func applicationDidBecomeActive(_ n: Notification) { readTheme() }
    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        let p = NSOpenPanel(); p.allowedContentTypes = [.svg]   // (a theme file: the only thing a page asks for)
        p.begin { completionHandler($0 == .OK ? p.urls : nil) }
    }

    func webView(_ w: WKWebView, didFinish nav: WKNavigation!) {
        guard let out = shot else { readTheme(); return }
        DispatchQueue.main.asyncAfter(deadline: .now() + 2.5) {
            let c = WKSnapshotConfiguration()
            w.takeSnapshot(with: c) { img, _ in
                if let img = img, let tiff = img.tiffRepresentation, let rep = NSBitmapImageRep(data: tiff),
                   let png = rep.representation(using: .png, properties: [:]) {
                    try? png.write(to: URL(fileURLWithPath: out))
                }
                exit(0)
            }
        }
    }
    func webView(_ w: WKWebView, runJavaScriptAlertPanelWithMessage m: String, initiatedByFrame f: WKFrameInfo, completionHandler: @escaping () -> Void) {
        if e2eMode || selftest { completionHandler(); return }
        let a = NSAlert(); a.messageText = m; a.runModal(); completionHandler()
    }
    func webView(_ w: WKWebView, runJavaScriptConfirmPanelWithMessage m: String, initiatedByFrame f: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        if e2eMode || selftest { completionHandler(true); return }
        let a = NSAlert(); a.messageText = m; a.addButton(withTitle: "OK"); a.addButton(withTitle: "Cancel")
        completionHandler(a.runModal() == .alertFirstButtonReturn)
    }
    func webView(_ w: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if let u = action.request.url, ["http", "https"].contains(u.scheme ?? "") { NSWorkspace.shared.open(u); decisionHandler(.cancel); return }
        decisionHandler(.allow)
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ s: NSApplication) -> Bool { true }
    func applicationWillTerminate(_ n: Notification) { stopAllLua() }

    func makeMenu() {
        let main = NSMenu()
        let appItem = NSMenuItem(); main.addItem(appItem)
        let appMenu = NSMenu()
        appMenu.addItem(withTitle: "About Wirewood", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
        appMenu.addItem(.separator())
        appMenu.addItem(withTitle: "Quit Wirewood", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        appItem.submenu = appMenu
        let editItem = NSMenuItem(); main.addItem(editItem)
        let edit = NSMenu(title: "Edit")
        edit.addItem(withTitle: "Undo", action: Selector(("undo:")), keyEquivalent: "z")
        edit.addItem(withTitle: "Redo", action: Selector(("redo:")), keyEquivalent: "Z")
        edit.addItem(.separator())
        edit.addItem(withTitle: "Cut", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
        edit.addItem(withTitle: "Copy", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        edit.addItem(withTitle: "Paste", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
        edit.addItem(withTitle: "Select All", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
        editItem.submenu = edit
        let viewItem = NSMenuItem(); main.addItem(viewItem)
        let view = NSMenu(title: "View")
        view.addItem(withTitle: "The Rack", action: #selector(goHome), keyEquivalent: "1")
        view.addItem(withTitle: "Reload", action: #selector(reload), keyEquivalent: "r")
        view.addItem(withTitle: "Show My Files", action: #selector(showFiles), keyEquivalent: "")
        viewItem.submenu = view
        let winItem = NSMenuItem(); main.addItem(winItem)
        let wm = NSMenu(title: "Window")
        wm.addItem(withTitle: "Minimize", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
        wm.addItem(withTitle: "Close", action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")
        wm.addItem(withTitle: "Full Screen", action: #selector(NSWindow.toggleFullScreen(_:)), keyEquivalent: "f").keyEquivalentModifierMask = [.control, .command]
        winItem.submenu = wm
        NSApp.windowsMenu = wm
        NSApp.mainMenu = main
    }
    @objc func goHome() { web.evaluateJavaScript("location.hash = '#/'") }
    @objc func reload() { web.reload() }
    @objc func showFiles() { NSWorkspace.shared.open(documents) }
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
let delegate = App()
app.delegate = delegate
app.setActivationPolicy(quietRun ? .accessory : .regular)   // no Dock icon and no menu bar for a screenshot or the self-test
app.run()
