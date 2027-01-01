// the watch of sc10: macos tells putz when something new lands in downloads or in the folders things start from.
// it looks and reports while putz is open. it never moves, blocks or changes anything.
import Foundation
import CoreServices
import UserNotifications

final class FolderWatch {
    private var stream: FSEventStreamRef?
    private let found: ([String]) -> Void

    /// `found` gets the changed paths, on the main queue
    init?(_ folders: [String], found: @escaping ([String]) -> Void) {
        self.found = found
        var ctx = FSEventStreamContext(version: 0, info: Unmanaged.passUnretained(self).toOpaque(), retain: nil, release: nil, copyDescription: nil)
        let flags = kFSEventStreamCreateFlagUseCFTypes | kFSEventStreamCreateFlagFileEvents
        stream = FSEventStreamCreate(nil, { _, info, _, paths, _, _ in
            guard let info, let p = Unmanaged<CFArray>.fromOpaque(paths).takeUnretainedValue() as? [String] else { return }
            Unmanaged<FolderWatch>.fromOpaque(info).takeUnretainedValue().found(p)
        }, &ctx, folders as CFArray, FSEventStreamEventId(kFSEventStreamEventIdSinceNow), 1, FSEventStreamCreateFlags(flags))
        guard let stream else { return nil }
        FSEventStreamSetDispatchQueue(stream, .main)
        guard FSEventStreamStart(stream) else { return nil }
    }
    deinit {
        guard let stream else { return }
        FSEventStreamStop(stream); FSEventStreamInvalidate(stream); FSEventStreamRelease(stream)
    }

    /// a file inside an app or installer package → the package itself
    static func outermost(_ path: String) -> String {
        var p = ""
        for c in path.split(separator: "/") {
            p += "/" + c
            if ["app", "pkg", "mpkg"].contains((String(c) as NSString).pathExtension.lowercased()) { break }
        }
        return p
    }

    /// waits until a file (a download, a copy) has stopped changing; false when it is gone again
    static func settled(_ path: String) async -> Bool {
        for _ in 0..<300 {
            guard let m = Files.modified(path) else { return false }
            let a = Files.size(path).bytes
            try? await Task.sleep(nanoseconds: 1_500_000_000)
            if Files.size(path).bytes == a && Files.modified(path) == m { return true }
        }
        return Files.exists(path)
    }
}

/// what the watch saw
struct Seen: Identifiable {
    let id = UUID()
    var date = Date()
    var path: String
    var text: String
    var ok: Bool
}

enum Notify {
    static func allow() { UNUserNotificationCenter.current().requestAuthorization(options: [.alert]) { _, _ in } }
    static func say(_ title: String, _ body: String) {
        let c = UNMutableNotificationContent(); c.title = title; c.body = body
        UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: UUID().uuidString, content: c, trigger: nil))
    }
}
