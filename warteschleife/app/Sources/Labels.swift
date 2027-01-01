// Record labels (and genres) from Bandcamp, MusicBrainz and Discogs, cached in one JSON file.
import Foundation

struct LabelJob { let id, artist, album, title, albumArtist: String; let url, mbid: String?; let needsGenre: Bool }

final class Labels: @unchecked Sendable {
    var token = ""
    // Test seams: the transport, and a factor on every wait.
    var fetch: (URLRequest) -> (Data?, HTTPURLResponse?)
    var pace = 1.0

    private struct Unit {   // the songs of one album
        var jobs: [LabelJob]
        let artist, album: String
        var page: URL?, mbid: String?, needsGenre = false
        var genres: [String] = [], from = "", failed = false
    }

    private final class Lane {   // one service: a serial queue and its pace; `last` is touched only on `q`
        let q: DispatchQueue, gap: Double
        var last = Date.distantPast, fails = 0
        init(_ name: String, _ gap: Double) { q = DispatchQueue(label: "labels." + name); self.gap = gap }
    }

    private final class Run {
        let group = DispatchGroup(), token: String
        var progress: ([String: Any]) -> Void
        var done = 0, total = 0, found = 0, answers = 0, now = "", new: [String: Any] = [:]
        var cancelled = false, ended = false, scheduled = false, badToken = false, answered = false, broke = false
        var error: String?, emitted = Date.distantPast
        init(_ token: String, _ progress: @escaping ([String: Any]) -> Void) { self.token = token; self.progress = progress }
    }

    private enum Reply { case ok(Data), missing, failed }

    private let file: URL, lock = NSLock(), session: URLSession
    private let bandcamp = Lane("bandcamp", 1.2), musicbrainz = Lane("musicbrainz", 1.1), discogs = Lane("discogs", 1.05)
    private var cache: [String: [String: Any]] = [:], run: Run?

    init(file: URL) {
        self.file = file
        let config = URLSessionConfiguration.ephemeral
        config.timeoutIntervalForRequest = 20
        config.timeoutIntervalForResource = 20
        let session = URLSession(configuration: config, delegate: Redirects(), delegateQueue: nil)
        self.session = session
        fetch = { request in
            let wait = DispatchSemaphore(value: 0)
            var out: (Data?, HTTPURLResponse?)
            session.dataTask(with: request) { data, response, _ in out = (data, response as? HTTPURLResponse); wait.signal() }.resume()
            wait.wait()
            return out
        }
        if let d = try? Data(contentsOf: file), let j = try? JSONSerialization.jsonObject(with: d) as? [String: [String: Any]] { cache = j }
    }

    func known() -> [String: [String: Any]] {
        locked { cache.compactMapValues(Self.shown) }
    }

    func start(_ jobs: [LabelJob], progress: @escaping ([String: Any]) -> Void) {
        let started: (Run, [Unit])? = locked {
            // asked again while a run goes on (a second press, a reloaded page): the new asker hears the same run
            if let r = run { r.progress = progress; r.scheduled = false; emitSoon(r); return nil }
            let r = Run(token.trimmingCharacters(in: .whitespacesAndNewlines), progress)
            var units: [String: Unit] = [:], order: [String] = [], seen = Set<String>()
            for j in jobs where seen.insert(j.id).inserted {
                r.total += 1
                if let e = cache[j.id], !stale(e, r.token) {
                    r.done += 1
                    if Self.shown(e) != nil { r.found += 1 }
                    continue
                }
                let who = j.albumArtist.isEmpty ? j.artist : j.albumArtist
                let key = who.isEmpty || j.album.isEmpty ? "\u{1}" + j.id : Self.norm(who) + "\u{1}" + Self.norm(j.album)
                if units[key] == nil { order.append(key); units[key] = Unit(jobs: [], artist: who, album: j.album) }
                units[key]!.jobs.append(j)
                if j.needsGenre { units[key]!.needsGenre = true }
                // A track or album address beats a bare host.
                if let p = Self.bandcampURL(j.url), units[key]!.page == nil || units[key]!.page!.path.isEmpty { units[key]!.page = p }
                if units[key]!.mbid == nil, let m = j.mbid, UUID(uuidString: m) != nil { units[key]!.mbid = m.lowercased() }
            }
            run = r
            bandcamp.fails = 0; musicbrainz.fails = 0; discogs.fails = 0
            return (r, order.map { units[$0]! })
        }
        guard let (r, units) = started else { return }
        var hosts: [String: [Unit]] = [:]
        for u in units {
            if let host = u.page?.host { hosts[host, default: []].append(u) } else { byID(u, r) }
        }
        for list in hosts.values { bandcamp.q.async(group: r.group) { self.host(list, r) } }
        locked { emitSoon(r) }
        r.group.notify(queue: .main) { self.finish(r) }
    }

    func stop() {
        locked { run?.cancelled = true; run = nil; save() }
        session.getAllTasks { $0.forEach { $0.cancel() } }
    }

    // MARK: stages. Bandcamp address, then MusicBrainz id, then Discogs, then MusicBrainz search.

    private func host(_ units: [Unit], _ r: Run) {
        var pages: [URL: (label: String, own: Bool, genres: [String])] = [:]
        var publisher = "", perAlbum = false
        let rank = { (u: Unit) in (u.needsGenre ? 0 : 2) + (u.page!.path.isEmpty ? 1 : 0) }
        for var u in units.sorted(by: { rank($0) < rank($1) }) {
            if locked({ r.cancelled }) { return }
            // All pages of a host share the publisher, unless the site names record labels per release.
            if !publisher.isEmpty, !perAlbum, !u.needsGenre || u.page!.path.isEmpty {
                resolve(u, publisher, [], "bandcamp", r); continue
            }
            working(u, r)
            let url = u.page!.path.isEmpty ? u.page!.appendingPathComponent("music") : u.page!
            if pages[url] == nil {
                switch get(url, bandcamp, r) {
                case .ok(let d): pages[url] = Self.page(String(decoding: d, as: UTF8.self))
                case .missing: break
                case .failed: u.failed = true
                }
            }
            guard let p = pages[url], !p.label.isEmpty else { byID(u, r); continue }
            if p.own { perAlbum = true } else { publisher = p.label }
            resolve(u, p.label, p.genres, "bandcamp", r)
        }
    }

    private func byID(_ unit: Unit, _ r: Run) {
        guard let id = unit.mbid else { return byDiscogs(unit, r) }
        musicbrainz.q.async(group: r.group) {
            var u = unit
            if self.locked({ r.cancelled }) { return }
            self.working(u, r)
            let (label, genres) = self.release(id, &u, r)
            if !label.isEmpty { return self.resolve(u, label, genres, "musicbrainz", r) }
            if !genres.isEmpty { u.genres = genres; u.from = "musicbrainz" }
            self.byDiscogs(u, r)
        }
    }

    private func byDiscogs(_ unit: Unit, _ r: Run) {
        guard !r.token.isEmpty, !unit.artist.isEmpty, !unit.album.isEmpty else { return bySearch(unit, r) }
        discogs.q.async(group: r.group) {
            var u = unit
            if self.locked({ r.cancelled }) { return }
            if self.locked({ r.badToken }) { return self.bySearch(u, r) }
            self.working(u, r)
            let url = Self.address("https://api.discogs.com/database/search",
                                   [("type", "release"), ("artist", u.artist), ("release_title", u.album), ("per_page", "5")])
            switch self.get(url, self.discogs, r, token: r.token) {
            case .ok(let d):
                let (label, genres) = Self.discogs(d, u.artist, u.album)
                if !label.isEmpty { return self.resolve(u, label, genres, "discogs", r) }
                if !genres.isEmpty, u.genres.isEmpty { u.genres = genres; u.from = "discogs" }
            case .missing: break
            case .failed: u.failed = true
            }
            self.bySearch(u, r)
        }
    }

    private func bySearch(_ unit: Unit, _ r: Run) {
        guard !unit.artist.isEmpty, !unit.album.isEmpty else { return resolve(unit, "", [], "", r) }
        musicbrainz.q.async(group: r.group) {
            var u = unit
            if self.locked({ r.cancelled }) { return }
            self.working(u, r)
            let query = "release:\"\(Self.lucene(u.album))\" AND artist:\"\(Self.lucene(u.artist))\""
            let url = Self.address("https://musicbrainz.org/ws/2/release/", [("query", query), ("fmt", "json"), ("limit", "3")])
            var label = "", genres: [String] = []
            switch self.get(url, self.musicbrainz, r) {
            case .ok(let d):
                if let hit = Self.match(d, u.artist, u.album) {
                    label = hit.label
                    // Search results carry no genres; ask the release itself only when a song has none.
                    if u.needsGenre, u.genres.isEmpty, UUID(uuidString: hit.id) != nil { genres = self.release(hit.id, &u, r).genres }
                }
            case .missing: break
            case .failed: u.failed = true
            }
            self.resolve(u, label, genres, "musicbrainz", r)
        }
    }

    // Only on the MusicBrainz queue.
    private func release(_ id: String, _ u: inout Unit, _ r: Run) -> (label: String, genres: [String]) {
        switch get(Self.address("https://musicbrainz.org/ws/2/release/" + id, [("inc", "labels+genres"), ("fmt", "json")]), musicbrainz, r) {
        case .ok(let d):
            let j = Self.object(d)
            return (Self.label(j), (j["genres"] as? [[String: Any]] ?? []).compactMap { $0["name"] as? String })
        case .missing: break
        case .failed: u.failed = true
        }
        return ("", [])
    }

    // MARK: requests and bookkeeping

    private func get(_ url: URL, _ lane: Lane, _ r: Run, token: String? = nil) -> Reply {
        var request = URLRequest(url: url, timeoutInterval: 20)
        request.setValue("warteschleife/1.1", forHTTPHeaderField: "User-Agent")
        if let token { request.setValue("Discogs token=" + token, forHTTPHeaderField: "Authorization") }
        var backoff = [5.0, 15, 45]
        while true {
            // A service that failed five times in a row is left alone for the rest of the run; the others go on.
            if locked({ lane.fails >= 5 }) { return .failed }
            pause(lane.last.addingTimeInterval(lane.gap * pace), r)
            if locked({ r.cancelled }) { return .failed }
            lane.last = Date()
            let (data, http) = fetch(request)
            if locked({ r.cancelled }) { return .failed }
            let code = http?.statusCode ?? 0
            if code == 429 || code == 503, !backoff.isEmpty {
                pause(Date().addingTimeInterval(backoff.removeFirst() * pace), r)
                continue
            }
            if let left = http?.value(forHTTPHeaderField: "X-Discogs-Ratelimit-Remaining").flatMap(Int.init), left < 2 {
                lane.last = Date().addingTimeInterval(60 * pace)
            }
            return locked {
                if code == 200, let data { lane.fails = 0; r.answered = true; return .ok(data) }
                // A redirect we refused (a site that moved away) is an answer too.
                if (300..<400).contains(code) || [400, 404, 410].contains(code) { lane.fails = 0; r.answered = true; return .missing }
                if code == 401, token != nil { r.badToken = true; r.error = "discogs did not accept the token"; return .missing }
                lane.fails += 1
                r.broke = true
                if lane.fails >= 5 { r.error = (url.host ?? "network") + " is not answering" }
                return .failed
            }
        }
    }

    private func pause(_ until: Date, _ r: Run) {
        while until.timeIntervalSinceNow > 0, !locked({ r.cancelled }) { Thread.sleep(forTimeInterval: min(0.1, until.timeIntervalSinceNow)) }
    }

    private func locked<T>(_ f: () -> T) -> T {
        lock.lock(); defer { lock.unlock() }
        return f()
    }

    private func stale(_ e: [String: Any], _ token: String) -> Bool {
        guard (e["label"] as? String ?? "").isEmpty else { return false }
        return Date().timeIntervalSince1970 - (e["at"] as? Double ?? 0) > 30 * 86400 || (!token.isEmpty && e["tok"] as? Bool != true)
    }

    private func working(_ u: Unit, _ r: Run) {
        locked { r.now = u.artist + " - " + (u.album.isEmpty ? u.jobs[0].title : u.album); emitSoon(r) }
    }

    private func resolve(_ u: Unit, _ label: String, _ genres: [String], _ from: String, _ r: Run) {
        locked {
            if r.cancelled { return }
            let g = genres.isEmpty ? u.genres : genres
            let source = !label.isEmpty || !genres.isEmpty ? from : u.from
            r.done += u.jobs.count
            if !label.isEmpty || !u.failed {   // a failed request is never "not found"
                for j in u.jobs {
                    let e: [String: Any] = ["label": label, "genres": g, "from": source, "at": Date().timeIntervalSince1970,
                                            "tok": !r.token.isEmpty && !r.badToken]
                    cache[j.id] = e
                    if let s = Self.shown(e) { r.found += 1; r.new[j.id] = s }
                }
                r.answers += 1
                if r.answers % 20 == 0 { save() }
            }
            emitSoon(r)
        }
    }

    // Lock held.
    private func emitSoon(_ r: Run) {
        if r.scheduled { return }
        r.scheduled = true
        DispatchQueue.main.asyncAfter(deadline: .now() + max(0, 0.25 + r.emitted.timeIntervalSinceNow)) {
            if let p = self.locked({ r.ended || r.cancelled ? nil : self.payload(r) }) { r.progress(p) }
        }
    }

    // Lock held.
    private func payload(_ r: Run) -> [String: Any] {
        let p: [String: Any] = ["done": r.done, "total": r.total, "found": r.found, "now": r.now, "new": r.new]
        r.new = [:]
        r.scheduled = false
        r.emitted = Date()
        return p
    }

    private func finish(_ r: Run) {
        let p: [String: Any]? = locked {
            r.ended = true
            save()
            if run === r { run = nil } else if run != nil { return nil }   // stopped, and a newer run has begun
            var p = payload(r)
            p["finished"] = true
            if let e = r.error ?? (r.broke && !r.answered ? "no connection" : nil) { p["error"] = e }
            return p
        }
        if let p { r.progress(p) }
    }

    // Lock held.
    private func save() {
        try? FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
        do { try JSONSerialization.data(withJSONObject: cache).write(to: file, options: .atomic) }
        catch { NSLog("labels: could not save: %@", error.localizedDescription) }
    }

    // MARK: reading what comes back

    private static func shown(_ e: [String: Any]) -> [String: Any]? {
        let label = e["label"] as? String ?? "", genres = e["genres"] as? [String] ?? []
        return label.isEmpty && genres.isEmpty ? nil : ["label": label, "genres": genres, "from": e["from"] as? String ?? ""]
    }

    // The address comes from a file tag: https on a *.bandcamp.com host, or nothing.
    static func bandcampURL(_ s: String?) -> URL? {
        guard let s, let c = URLComponents(string: s), c.scheme == "https", c.user == nil, c.password == nil, c.port == nil,
              let host = c.host?.lowercased(),
              host.range(of: #"^[a-z0-9-]+\.bandcamp\.com$"#, options: .regularExpression) != nil else { return nil }
        let path = c.path.range(of: #"^/(track|album)/[A-Za-z0-9_-]+"#, options: .regularExpression).map { String(c.path[$0]) } ?? ""
        return URL(string: "https://" + host + path)
    }

    // `own` = the release names its record label itself.
    static func page(_ html: String) -> (label: String, own: Bool, genres: [String]) {
        let ld = object(Data((capture(html, #"<script[^>]*type="application/ld\+json"[^>]*>([\s\S]*?)</script>"#) ?? "").utf8))
        func name(_ x: Any?) -> String? { ((x as? [String: Any])?["name"] ?? x) as? String }
        let publisher = name(ld["publisher"]) ?? ""
        let releases = ((ld["inAlbum"] as? [String: Any])?["albumRelease"] as? [[String: Any]] ?? []) + (ld["albumRelease"] as? [[String: Any]] ?? [])
        let record = releases.compactMap { name($0["recordLabel"]) }.first { !$0.isEmpty }
        var label = record ?? publisher
        if label.isEmpty {
            label = plain(capture(html, #"<meta\s+property="og:site_name"\s+content="([^"]*)""#)
                          ?? capture(html, #"<title>([^<]*)</title>"#)?.components(separatedBy: "|").last ?? "")
        }
        if label.lowercased() == "bandcamp" { label = "" }
        let words = ld["keywords"] as? [String] ?? (ld["keywords"] as? String)?.components(separatedBy: ", ") ?? []
        // "A / B" names two labels, and each shows up among the keywords on its own.
        let drop = Set(([name(ld["byArtist"]) ?? "", publisher, label] + label.components(separatedBy: " / ")).map { $0.lowercased() })
        // The last keyword is usually the place.
        return (label, record != nil, words.dropLast().filter { !drop.contains($0.lowercased()) })
    }

    private static func label(_ release: [String: Any]) -> String {
        (release["label-info"] as? [[String: Any]] ?? []).compactMap { ($0["label"] as? [String: Any])?["name"] as? String }
            .first { !$0.isEmpty && $0 != "[no label]" } ?? ""
    }

    static func match(_ data: Data, _ artist: String, _ album: String) -> (id: String, label: String)? {
        let hits = (object(data)["releases"] as? [[String: Any]] ?? []).filter { h in
            let score = h["score"] as? Int ?? Int(h["score"] as? String ?? "") ?? 0
            let credit = h["artist-credit"] as? [[String: Any]] ?? []
            let names = credit.compactMap { $0["name"] as? String }
            let joined = credit.map { ($0["name"] as? String ?? "") + ($0["joinphrase"] as? String ?? "") }.joined()
            return score >= 90 && norm(h["title"] as? String ?? "") == norm(album) && (names + [joined]).contains { norm($0) == norm(artist) }
        }
        // Of several pressings, the first that says who put it out.
        guard let h = hits.first(where: { !label($0).isEmpty }) ?? hits.first else { return nil }
        return (h["id"] as? String ?? "", label(h))
    }

    static func discogs(_ data: Data, _ artist: String, _ album: String) -> (label: String, genres: [String]) {
        for h in object(data)["results"] as? [[String: Any]] ?? [] {
            let parts = (h["title"] as? String ?? "").components(separatedBy: " - ")
            guard parts.count > 1 else { continue }
            // Discogs writes "Name (2)" and "Name*" to tell artists apart.
            let who = parts[0].replacingOccurrences(of: #"(\s*\(\d+\))?\*?$"#, with: "", options: .regularExpression)
            guard norm(who) == norm(artist), norm(parts.dropFirst().joined(separator: " - ")) == norm(album) else { continue }
            let label = (h["label"] as? [String] ?? []).first { !$0.hasPrefix("Not On Label") } ?? ""
            return (label, (h["style"] as? [String] ?? []) + (h["genre"] as? [String] ?? []))
        }
        return ("", [])
    }

    static func norm(_ s: String) -> String {
        let folded = s.folding(options: [.caseInsensitive, .diacriticInsensitive], locale: nil)
        let bare = folded.filter { $0.isLetter || $0.isNumber }
        return bare.isEmpty ? folded.trimmingCharacters(in: .whitespaces) : bare   // bands called "!!!"
    }

    static func lucene(_ s: String) -> String {
        s.reduce(into: "") { if "+-&|!(){}[]^\"~*?:\\/".contains($1) { $0.append("\\") }; $0.append($1) }
    }

    private static func address(_ base: String, _ query: [(String, String)]) -> URL {
        var c = URLComponents(string: base)!
        c.queryItems = query.map { URLQueryItem(name: $0.0, value: $0.1) }
        c.percentEncodedQuery = c.percentEncodedQuery?.replacingOccurrences(of: "+", with: "%2B")   // else read as a space
        return c.url!
    }

    private static func object(_ d: Data) -> [String: Any] {
        (try? JSONSerialization.jsonObject(with: d)) as? [String: Any] ?? [:]
    }

    private static func capture(_ s: String, _ pattern: String) -> String? {
        guard let re = try? NSRegularExpression(pattern: pattern), let m = re.firstMatch(in: s, range: NSRange(s.startIndex..., in: s)),
              let r = Range(m.range(at: 1), in: s) else { return nil }
        return String(s[r])
    }

    private static func plain(_ s: String) -> String {
        [("&quot;", "\""), ("&#39;", "'"), ("&#x27;", "'"), ("&lt;", "<"), ("&gt;", ">"), ("&amp;", "&")]
            .reduce(s) { $0.replacingOccurrences(of: $1.0, with: $1.1) }.trimmingCharacters(in: .whitespacesAndNewlines)
    }
}

// Follow redirects only within the same host, or from one bandcamp site to another, always https.
private final class Redirects: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        let from = task.originalRequest?.url?.host ?? "", to = request.url?.host ?? ""
        let fine = request.url?.scheme == "https" && (from == to || (from.hasSuffix(".bandcamp.com") && to.hasSuffix(".bandcamp.com")))
        completionHandler(fine ? request : nil)
    }
}
