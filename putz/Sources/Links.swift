// what a link says about itself, read on this mac only: nothing is opened, looked up or sent.
// the same rules as checkLink in cross/Source/Core.cpp; change both.
import Foundation

enum Links {
    struct Verdict: Equatable { var host: String; var listed: Bool; var notes: [String] }

    static let shorteners: Set<String> = ["bit.ly", "tinyurl.com", "t.co", "goo.gl", "ow.ly", "is.gd", "buff.ly", "cutt.ly", "rb.gy", "t.ly", "shorturl.at", "tiny.cc"]
    static let programs: Set<String> = ["exe", "msi", "scr", "bat", "cmd", "ps1", "vbs", "hta", "lnk", "jar", "apk", "dmg", "pkg", "iso", "command", "sh"]

    /// the scheme, what stands before an @, the site's name, its port and the path
    static func parts(_ raw: String) -> (scheme: String, user: Bool, host: String, port: String, path: String) {
        var s = raw.trimmingCharacters(in: .whitespacesAndNewlines).replacingOccurrences(of: "\\", with: "/")
        var scheme = "https"
        if let r = s.range(of: "://") { scheme = s[..<r.lowerBound].lowercased(); s = String(s[r.upperBound...]) }
        else if let c = s.firstIndex(of: ":"), ["javascript", "data", "vbscript", "file", "mailto"].contains(s[..<c].lowercased()) {
            return (s[..<c].lowercased(), false, "", "", "")
        }
        let end = s.firstIndex { "/?#".contains($0) } ?? s.endIndex
        var host = String(s[..<end])
        let path = String(s[end...].prefix { $0 != "?" && $0 != "#" })
        let at = host.lastIndex(of: "@")
        if let at { host = String(host[host.index(after: at)...]) }
        var port = ""
        if !host.hasSuffix("]"), let c = host.lastIndex(of: ":") { port = String(host[host.index(after: c)...]); host = String(host[..<c]) }
        while host.hasSuffix(".") { host.removeLast() }
        return (scheme, at != nil, host.lowercased(), port, path)
    }

    static func onList(_ host: String, _ list: Set<String>) -> Bool {
        var h = Substring(host)
        while !h.isEmpty {
            if list.contains(String(h)) { return true }
            guard let dot = h.firstIndex(of: ".") else { return false }
            h = h[h.index(after: dot)...]
        }
        return false
    }

    static func check(_ raw: String, list: Set<String> = []) -> Verdict? {
        let p = parts(raw)
        if p.scheme == "javascript" || p.scheme == "data" || p.scheme == "vbscript" {
            return Verdict(host: "", listed: false, notes: ["this is code or a whole page inside the link, not the address of a site"])
        }
        let number = p.host.hasPrefix("[") || !p.host.isEmpty && p.host.allSatisfy { $0.isNumber || $0 == "." } || p.host.hasPrefix("0x")
        guard !p.host.contains(" "), number || p.host.contains(".") else { return nil }
        var n: [String] = []
        let listed = onList(p.host, list)
        if listed { n.append("the site is on your list of bad sites") }
        if p.user { n.append("what stands before the @ is not the site: the link goes to \(p.host)") }
        if number { n.append("a number instead of a name: sites for the public have a name") }
        if p.host.contains("xn--") || !p.host.allSatisfy(\.isASCII) { n.append("letters from another alphabet can imitate a known name") }
        for mark in [".com.", ".com-"] {
            if let r = p.host.range(of: mark), p.host[r.upperBound...].count != 2 {
                n.append("a .com in the middle: the site is the end of the name, \(p.host.split(separator: ".").suffix(2).joined(separator: "."))"); break
            }
        }
        if shorteners.contains(p.host) { n.append("a short link: it hides where it goes") }
        if p.scheme == "http" { n.append("not encrypted: others on the network can read and change it") }
        if !p.port.isEmpty && p.port != "443" && p.port != "80" { n.append("an unusual port, \(p.port)") }
        if programs.contains((p.path as NSString).pathExtension.lowercased()) { n.append("it downloads a program, a script or a disk image") }
        return Verdict(host: p.host, listed: listed, notes: n)
    }

    // MARK: the list of bad sites: a file you choose, kept on this mac

    static var file = H("Library/Application Support/putz/badsites.txt")

    /// one site per line, or the lines of a hosts file ("0.0.0.0 bad.example"); # starts a comment
    static func parse(_ text: String) -> Set<String> {
        var out: Set<String> = []
        for l in text.split(whereSeparator: \.isNewline) {
            let w = (l.split(separator: "#", omittingEmptySubsequences: false).first ?? "").split(whereSeparator: \.isWhitespace)
            guard let last = w.count > 1 ? w[1] : w.first else { continue }
            let h = parts(String(last)).host
            if h.contains("."), h.contains(where: \.isLetter) { out.insert(h) }
        }
        return out
    }
    static func load() -> Set<String> { (try? String(contentsOfFile: file, encoding: .utf8)).map(parse) ?? [] }
    /// how many sites the file holds; 0: not a list, nothing is changed
    static func use(_ url: URL) -> Int {
        guard let text = try? String(contentsOf: url, encoding: .utf8) else { return 0 }
        let n = parse(text).count
        guard n > 0 else { return 0 }
        try? FileManager.default.createDirectory(atPath: (file as NSString).deletingLastPathComponent, withIntermediateDirectories: true)
        return (try? text.write(toFile: file, atomically: true, encoding: .utf8)) == nil ? 0 : n
    }
}
