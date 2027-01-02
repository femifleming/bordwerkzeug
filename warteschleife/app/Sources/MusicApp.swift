// Talks to the Music app: favourites, and playlists put in a folder "warteschleife". Songs are never removed from the library.
import Foundation

enum MusicApp {
    static let folder = "warteschleife"
    struct Failure: Error { let text: String }

    static func osa(_ script: String) throws -> String {
        let p = Process(), i = Pipe(), o = Pipe(), e = Pipe()
        p.executableURL = URL(fileURLWithPath: "/usr/bin/osascript"); p.arguments = ["-"]
        p.standardInput = i; p.standardOutput = o; p.standardError = e
        try p.run()
        i.fileHandleForWriting.write(Data(script.utf8)); try? i.fileHandleForWriting.close()
        let out = o.fileHandleForReading.readDataToEndOfFile(), err = String(decoding: e.fileHandleForReading.readDataToEndOfFile(), as: UTF8.self)
        p.waitUntilExit()
        if p.terminationStatus != 0 {
            throw Failure(text: err.contains("-1743") ? "not allowed yet: system settings, privacy & security, automation, warteschleife, Music" : err.trimmingCharacters(in: .whitespacesAndNewlines))
        }
        return String(decoding: out, as: UTF8.self).trimmingCharacters(in: .whitespacesAndNewlines)
    }
    static func isID(_ s: String) -> Bool { s.count == 16 && s.allSatisfy { $0.isHexDigit } }
    static func quote(_ s: String) -> String {
        "\"" + s.replacingOccurrences(of: "\\", with: "\\\\").replacingOccurrences(of: "\"", with: "\\\"").components(separatedBy: .newlines).joined(separator: " ") + "\""
    }
    static func favourites() throws -> [String] {
        try osa("""
        tell application "Music" to set x to persistent ID of (every track of library playlist 1 whose favorited is true)
        set AppleScript's text item delimiters to ","
        return x as text
        """).split(separator: ",").map { $0.trimmingCharacters(in: .whitespaces) }.filter(isID)
    }
    static func favourite(_ id: String, _ on: Bool) throws {
        guard isID(id) else { return }
        _ = try osa("tell application \"Music\" to set favorited of (first track of library playlist 1 whose persistent ID is \"\(id)\") to \(on)")
    }
    /// Makes the playlist, or fills the one made earlier anew, so that a phone set to sync it keeps doing so.
    static func send(name: String, ids: [String], lone: [String] = [], known: String) throws -> (id: String, count: Int, was: [String]) {
        // a Music persistent ID, or the path of a file Music does not have yet (from rekordbox): that one is added to the library
        let list = ids.filter { isID($0) || $0.hasPrefix("/") }.map(quote).joined(separator: ",")
        let old = isID(known) ? known : "", few = lone.filter { $0.hasPrefix("/") }.map(quote).joined(separator: ",")
        let album = quote(name + " (singles)")
        let r = try osa("""
        with timeout of 1800 seconds
        tell application "Music"
          set f to missing value
          repeat with x in (every playlist whose name is \(quote(folder)))
            if class of x is folder playlist then
              set f to contents of x
              exit repeat
            end if
          end repeat
          if f is missing value then set f to make new folder playlist with properties {name:\(quote(folder))}
          set p to missing value
          if \(quote(old)) is not "" then
            try
              set c to (first user playlist whose persistent ID is \(quote(old)))
              if (class of c is user playlist) and (smart of c is false) and (special kind of c is none) and (persistent ID of parent of c is persistent ID of f) then set p to c
            end try
          end if
          if p is missing value then
            set p to make new user playlist at f with properties {name:\(quote(name))}
          else
            if name of p is not \(quote(name)) then set name of p to \(quote(name))
            if (count of tracks of p) > 0 then delete every track of p
          end if
          set was to ""
          set few to {\(few)}
          repeat with i in {\(list)}
            try
              if (contents of i) starts with "/" then
                set t to add (POSIX file (contents of i)) to p
                -- an album of fewer than three songs goes into one compilation; only a track Music took in just now, its old album kept in the log
                if (few contains (contents of i)) and ((date added of t) > ((current date) - 900)) then
                  set was to was & (persistent ID of t) & tab & (album of t) & tab & (album artist of t) & tab & (compilation of t) & linefeed
                  set album of t to \(album)
                  set album artist of t to "various"
                  set compilation of t to true
                end if
              else
                duplicate (first track of library playlist 1 whose persistent ID is (contents of i)) to p
              end if
            end try
          end repeat
          return (persistent ID of p) & "," & (count of tracks of p) & "," & was
        end tell
        end timeout
        """).split(separator: ",", maxSplits: 2, omittingEmptySubsequences: false)
        guard r.count >= 2, let n = Int(r[1]) else { throw Failure(text: "Music gave no answer") }
        return (String(r[0]), n, r.count > 2 ? r[2].split(separator: "\n").map(String.init) : [])
    }
}
