// The Music library, read only, and the tags Music does not show: label, Bandcamp address, MusicBrainz id.
import Foundation
import iTunesLibrary

struct Song {
    let id: String, title: String, artist: String, album: String, albumArtist: String, genre: String, path: String
    let year: Int, bpm: Int, ms: Int, added: Int, plays: Int, last: Int, skips: Int
    var json: [String: Any] {
        ["id": id, "t": title, "a": artist, "al": album, "aa": albumArtist, "g": genre, "y": year, "b": bpm, "ms": ms, "ad": added, "p": plays, "lp": last, "sk": skips, "path": path]
    }
}

enum Library {
    static let audio: Set<String> = ["mp3", "m4a", "wav", "aif", "aiff", "flac"]

    /// by persistent id; read and used on the same queue
    private static var held: ITLibrary?   // without it the items answer, but their artwork is nil
    private static var items: [String: ITLibMediaItem] = [:]
    static func artwork(_ id: String) -> Data? { items[id]?.artwork?.imageData }

    /// Music takes 4 s to say where 20,000 songs are. `places` holds what it said last time, used while the file is still there;
    /// `check` asks again afterwards. `told` hears how many songs are read.
    static func read(_ places: [String: String] = [:], _ told: (Int) -> Void = { _ in }) throws -> (songs: [Song], playlists: [[String: Any]]) {
        let lib = try ITLibrary(apiVersion: "1.1"); held = lib
        let hex = { (n: NSNumber) in String(format: "%016llX", n.uint64Value) }
        var songs: [Song] = []; items = [:]
        for m in lib.allMediaItems where m.mediaKind == .kindSong {
            let id = hex(m.persistentID), was = places[id]
            guard let u = was.flatMap({ FileManager.default.fileExists(atPath: $0) ? URL(fileURLWithPath: $0) : nil }) ?? m.location, u.isFileURL, audio.contains(u.pathExtension.lowercased()) else { continue }
            items[id] = m; if songs.count % 500 == 499 { told(songs.count + 1) }
            songs.append(Song(id: id, title: m.title, artist: m.artist?.name ?? "", album: m.album.title ?? "",
                              albumArtist: m.album.albumArtist ?? "", genre: m.genre, path: u.path, year: m.year,
                              bpm: m.beatsPerMinute, ms: m.totalTime, added: Int(m.addedDate?.timeIntervalSince1970 ?? 0), plays: m.playCount,
                              last: Int(m.lastPlayedDate?.timeIntervalSince1970 ?? 0), skips: m.skipCount))
        }
        let known = Set(songs.map(\.id))
        let lists: [[String: Any]] = lib.allPlaylists.compactMap { p in
            guard !p.isPrimary, p.distinguishedKind == .kindNone, p.kind == .regular || p.kind == .smart else { return nil }
            let ids = p.items.map { hex($0.persistentID) }.filter(known.contains)
            return ids.isEmpty ? nil : ["id": hex(p.persistentID), "name": p.name, "ids": ids]
        }
        return (songs, lists)
    }
    /// where Music says these songs are now, for those that are somewhere else than thought
    static func moved(_ songs: ArraySlice<Song>) -> [String: String] {
        songs.reduce(into: [:]) { r, s in if let p = items[s.id]?.location?.path, p != s.path { r[s.id] = p } }
    }
}

// Just enough of ID3v2.3/2.4 to find a few text frames without reading the cover picture.
enum ID3 {
    static func read(_ path: String) -> [String: String] {
        guard let f = FileHandle(forReadingAtPath: path) else { return [:] }
        defer { try? f.close() }
        guard let h = try? f.read(upToCount: 10), h.count == 10, h[0] == 0x49, h[1] == 0x44, h[2] == 0x33, h[3] == 3 || h[3] == 4 else { return [:] }
        let v4 = h[3] == 4
        func syncsafe(_ d: Data) -> Int { d.reduce(0) { $0 << 7 | Int($1 & 0x7f) } }
        func plain(_ d: Data) -> Int { d.reduce(0) { $0 << 8 | Int($1) } }
        let end = 10 + syncsafe(h[6..<10])
        var pos = 10
        if h[5] & 0x40 != 0, let x = try? f.read(upToCount: 4), x.count == 4 { pos += v4 ? syncsafe(x) : 4 + plain(x) }
        var out: [String: String] = [:]
        while pos + 10 < end {
            guard (try? f.seek(toOffset: UInt64(pos))) != nil, let fh = try? f.read(upToCount: 10), fh.count == 10, fh[0] != 0,
                  let name = String(data: fh[0..<4], encoding: .ascii) else { break }
            let size = v4 ? syncsafe(fh[4..<8]) : plain(fh[4..<8])
            pos += 10
            guard size > 0, pos + size <= end else { break }
            if ["TPUB", "TXXX", "COMM", "WOAF", "WOAR"].contains(name), size < 20_000, let d = try? f.read(upToCount: size), d.count > 1 {
                if name.hasPrefix("W") { bandcamp(String(decoding: d, as: UTF8.self), &out) }
                else {
                    let parts = strings(d.dropFirst(name == "COMM" ? 4 : 1), encoding: d[d.startIndex])
                    if name == "TPUB" { out["label"] = parts.first(where: { !$0.isEmpty }) }
                    else if name == "COMM" { bandcamp(parts.joined(separator: " "), &out) }
                    else if parts.count > 1 {
                        switch parts[0].lowercased() {
                        case "purl", "comment": bandcamp(parts[1], &out)
                        case "musicbrainz album id": out["mbid"] = parts[1]
                        case "label", "publisher", "organization": if out["label"] == nil { out["label"] = parts[1] }
                        default: break
                        }
                    }
                }
            }
            pos += size
        }
        return out
    }
    private static func strings(_ d: Data, encoding e: UInt8) -> [String] {
        let s: String
        switch e {
        case 1: s = String(data: Data(d), encoding: .utf16) ?? ""
        case 2: s = String(data: Data(d), encoding: .utf16BigEndian) ?? ""
        case 3: s = String(decoding: d, as: UTF8.self)
        default: s = String(data: Data(d), encoding: .isoLatin1) ?? ""
        }
        return s.split(separator: "\0", omittingEmptySubsequences: false)
            .map { $0.trimmingCharacters(in: CharacterSet(charactersIn: "\u{feff}\u{fffe}").union(.whitespacesAndNewlines)) }
    }
    private static func bandcamp(_ s: String, _ out: inout [String: String]) {
        guard out["url"]?.contains("/") != true || out["url"]!.split(separator: "/").count < 3,
              let r = s.range(of: #"https?://[a-z0-9-]+\.bandcamp\.com(/(track|album)/[A-Za-z0-9_-]+)?"#, options: .regularExpression) else { return }
        out["url"] = String(s[r]).replacingOccurrences(of: "http://", with: "https://")
    }
}
