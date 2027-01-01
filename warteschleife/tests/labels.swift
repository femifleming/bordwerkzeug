// swiftc -swift-version 5 -parse-as-library -wmo app/Sources/Labels.swift tests/labels.swift -o <tmp>/t && <tmp>/t [live]
import Foundation

func check(_ ok: Bool, _ what: String, line: Int = #line) {
    if !ok { print("FAIL line \(line): \(what)"); exit(1) }
}

func bc(_ publisher: String, record: String? = nil) -> String {
    let release = record.map { #", "inAlbum": {"albumRelease": [{"recordLabel": {"name": "\#($0)"}}]}"# } ?? ""
    return #"""
    <html><head><title>x | \#(publisher)</title><script type="application/ld+json">
    {"publisher": {"name": "\#(publisher)"}, "byArtist": {"name": "Ada"},
     "keywords": ["electronic", "Ada", "minimal", "\#(publisher)", "Paris"]\#(release)}
    </script></head></html>
    """#
}

let mbid = "11111111-2222-3333-4444-555555555555"
let fixtures: [(String, String)] = [   // first key contained in the address wins
    ("one.bandcamp.com/track/", bc("Logistic")),
    ("two.bandcamp.com/album/a", bc("Shop", record: "Perlon")),
    ("two.bandcamp.com/album/b", bc("Shop", record: "Cadenza")),
    ("three.bandcamp.com/music", #"<meta property="og:site_name" content="Sweet &amp; Sour">"#),
    ("release/\(mbid)", #"{"label-info":[{"label":{"name":"[no label]"}},{"label":{"name":"Kompakt"}}],"genres":[{"name":"techno"}]}"#),
    ("database/search", #"{"results":[{"title":"Other - Nope","label":["Wrong"]},{"title":"Dee (2) - Missing","label":["Not On Label","Sähkö"],"style":["Minimal"],"genre":["Electronic"]}]}"#),
    ("Missing", #"{"releases":[{"id":"x","score":100,"title":"Something Else","artist-credit":[{"name":"Dee"}],"label-info":[{"label":{"name":"Wrong"}}]}]}"#),
    ("Found", #"{"releases":[{"id":"x","score":95,"title":"Found: It","artist-credit":[{"name":"Éve"}],"label-info":[{"label":{"name":"Raster"}}]}]}"#),
]

final class Net {
    let lock = NSLock()
    var log: [URLRequest] = [], busy = 0, offline = false
    func fetch(_ r: URLRequest) -> (Data?, HTTPURLResponse?) {
        lock.lock(); defer { lock.unlock() }
        log.append(r)
        if offline { return (nil, nil) }
        let s = r.url!.absoluteString.removingPercentEncoding!
        let body = fixtures.first { s.contains($0.0) }?.1
        var code = body == nil ? 404 : 200
        if busy > 0 { busy -= 1; code = 503 }
        return (Data((body ?? "").utf8), HTTPURLResponse(url: r.url!, statusCode: code, httpVersion: nil, headerFields: nil))
    }
    var urls: [String] { log.map { $0.url!.absoluteString.removingPercentEncoding! } }
}

func job(_ id: String, _ artist: String = "", _ album: String = "", url: String? = nil, mbid: String? = nil, genre: Bool = false) -> LabelJob {
    LabelJob(id: id, artist: artist, album: album, title: "t" + id, albumArtist: "", url: url, mbid: mbid, needsGenre: genre)
}

func run(_ labels: Labels, _ jobs: [LabelJob]) -> (last: [String: Any], new: [String: Any]) {
    var last: [String: Any]?, new: [String: Any] = [:]
    labels.start(jobs) { p in
        new.merge(p["new"] as! [String: Any]) { $1 }
        if p["finished"] != nil { last = p }
    }
    let limit = Date().addingTimeInterval(150)
    while last == nil, Date() < limit { RunLoop.main.run(until: Date().addingTimeInterval(0.02)) }
    check(last != nil, "did not finish")
    return (last!, new)
}

@main struct LabelsTest {
    static func main() {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("labels-" + UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: dir) }
        if CommandLine.arguments.contains("live") { live(dir) } else { offlineChecks(dir) }
        print("ok")
    }

    static func offlineChecks(_ dir: URL) {
        for bad in ["http://a.bandcamp.com/track/x", "https://a.bandcamp.com.evil.com/", "https://evil.com/a.bandcamp.com",
                    "https://u@a.bandcamp.com/", "https://a.bandcamp.com:81/", "https://bandcamp.com/x"] {
            check(Labels.bandcampURL(bad) == nil, bad)
        }
        check(Labels.lucene("a:b (c)") == #"a\:b \(c\)"#, "lucene")

        let file = dir.appendingPathComponent("labels.json"), net = Net()
        func make() -> Labels { let l = Labels(file: file); l.fetch = net.fetch; l.pace = 0.01; return l }
        let jobs = [
            job("1", "Ada", "A", url: "https://one.bandcamp.com/track/x", genre: true),
            job("2", "Ada", "B", url: "https://one.bandcamp.com/track/y"),
            job("3", "Ada", "C", url: "https://one.bandcamp.com"),
            job("4", "Bo", "A", url: "https://two.bandcamp.com/album/a"),
            job("5", "Bo", "B", url: "https://two.bandcamp.com/album/b"),
            job("6", "Cy", "Z", url: "https://three.bandcamp.com"),
            job("7", "Mo", "Id", mbid: mbid),
            job("8", "Éve", "Found: It"),
            job("9", "Éve", "Found: It"),
            job("10", "Dee", "Missing"),
            job("11", "Evil", "", url: "https://evil.com/", mbid: "../../x"),
        ]
        net.busy = 1
        let labels = make()
        let (last, new) = run(labels, jobs)
        let known = labels.known()
        func label(_ id: String) -> String { known[id]?["label"] as? String ?? "" }
        check(["1", "2", "3"].allSatisfy { label($0) == "Logistic" }, "publisher shared by host")
        check(known["1"]?["genres"] as? [String] == ["electronic", "minimal"], "keywords cleaned")
        check(known["2"]?["genres"] as? [String] == [], "no genres borrowed from another album")
        check(label("4") == "Perlon" && label("5") == "Cadenza", "recordLabel per album")
        check(label("6") == "Sweet & Sour", "site name")
        check(label("7") == "Kompakt" && known["7"]?["genres"] as? [String] == ["techno"], "mbid")
        check(label("8") == "Raster" && label("9") == "Raster", "search applied to album")
        check(known["10"] == nil && known["11"] == nil, "no match, nothing invented")
        check(new.count == known.count && last["done"] as? Int == 11 && last["found"] as? Int == 9 && last["error"] == nil, "progress \(last)")
        let urls = net.urls
        check(urls.filter { $0.contains("one.bandcamp") }.count <= 2, "one page per host (+1 for the 503)")
        check(urls.filter { $0.contains("release:\"Found\\: It\"") }.count == 1, "one escaped search per album")
        check(!urls.contains { $0.contains("evil") || $0.contains("../") }, "tag input rejected")
        check(net.log.allSatisfy { $0.value(forHTTPHeaderField: "User-Agent")?.hasPrefix("warteschleife/") == true }, "agent")

        net.log = []
        _ = run(make(), jobs)
        check(net.log.isEmpty, "everything remembered, also not found: \(net.urls)")

        let withToken = make()
        withToken.token = "secret"
        _ = run(withToken, jobs)
        check(net.log.contains { $0.value(forHTTPHeaderField: "Authorization") == "Discogs token=secret" }, "token added: retried")
        check(withToken.known()["10"]?["label"] as? String == "Sähkö", "discogs match")
        check(net.log.allSatisfy { $0.url!.host == "api.discogs.com" || $0.value(forHTTPHeaderField: "Authorization") == nil }, "token only to discogs")

        net.offline = true
        net.log = []
        let cut = make()
        let (end, _) = run(cut, (20..<40).map { job("\($0)", "n\($0)", "al\($0)") })
        check(end["error"] != nil && net.log.count <= 25, "offline reported, service left alone")
        check(cut.known()["20"] == nil, "offline records nothing")
        let text = try! String(contentsOf: file, encoding: .utf8)
        check(!text.contains("\"20\"") && !text.contains("secret"), "file has neither failures nor token")

        net.offline = false
        net.log = []
        let stopped = make()
        stopped.pace = 1
        var finished = false
        stopped.start([job("50", "Éve", "Found: It"), job("51", "No", "One")]) { _ in }
        // asked again while it runs: hears the same run, adds nothing to it
        stopped.start([job("52", "x", "y")]) { p in
            check(p["total"] as? Int == 2, "second start joins the run \(p)")
            if p["finished"] != nil { finished = true }
        }
        stopped.stop()
        let limit = Date().addingTimeInterval(10)
        while !finished, Date() < limit { RunLoop.main.run(until: Date().addingTimeInterval(0.02)) }
        check(finished && net.log.count <= 1, "stop is quick")
    }

    // At most 5 real requests; expected 3.
    static func live(_ dir: URL) {
        let labels = Labels(file: dir.appendingPathComponent("labels.json"))
        let real = labels.fetch, lock = NSLock()
        var n = 0
        labels.fetch = { r in
            lock.lock(); n += 1; let count = n; lock.unlock()
            if count > 5 { return (nil, nil) }
            let out = real(r)
            print(out.1?.statusCode ?? 0, r.url!.absoluteString)
            return out
        }
        let (last, new) = run(labels, [
            job("bandcamp", "", "", url: "https://logistic-records.bandcamp.com/track/italium", genre: true),
            job("mb", "Portishead", "Dummy", genre: true),
        ])
        print(new)
        check(new["bandcamp"] != nil, "bandcamp lookup")
        if new["mb"] == nil { print("NOT VERIFIED: no MusicBrainz answer (busy or no match), error: \(last["error"] ?? "none")") }
    }
}
