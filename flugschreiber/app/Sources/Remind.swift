// Reminders through the Mac's own notifications. The page works out what is due and hands over the whole list; this side
// puts it in the place of the list it handed over before. The Mac is asked for permission only once there is something
// to remind of.
import Cocoa
import UserNotifications

final class Remind: NSObject, UNUserNotificationCenterDelegate {
    private static let mark = "flug.reminder."         // ours; anything else in the queue is left alone
    static let most = 60                                // the Mac keeps 64 at most
    var clicked: (() -> Void)?
    private var last: Task<Void, Never>?

    // only an app bundle has a notification centre: a bare binary would crash on asking for it
    private var center: UNUserNotificationCenter? {
        Bundle.main.bundleIdentifier != nil && Bundle.main.bundlePath.hasSuffix(".app") ? UNUserNotificationCenter.current() : nil
    }

    func start() { center?.delegate = self }

    private static func word(_ s: UNAuthorizationStatus) -> String {
        switch s { case .authorized, .provisional: return "granted"; case .denied: return "denied"; default: return "unknown" }
    }

    // the items that can still be shown, soonest first
    static func clean(_ items: [[String: Any]], now: Date = Date()) -> [(id: String, title: String, body: String, at: Date)] {
        var seen = Set<String>()
        return items.compactMap { i -> (id: String, title: String, body: String, at: Date)? in
            guard let id = i["id"] as? String, !id.isEmpty, let ms = (i["at"] as? NSNumber)?.doubleValue, ms.isFinite else { return nil }
            let at = Date(timeIntervalSince1970: ms / 1000)
            return at > now ? (id, (i["title"] as? String) ?? "", (i["body"] as? String) ?? "", at) : nil
        }.sorted { $0.at < $1.at }.filter { seen.insert($0.id).inserted }.prefix(most).map { $0 }
    }

    func state(_ reply: @escaping ([String: Any]) -> Void) {
        guard let c = center else { reply(["permission": "unknown"]); return }
        c.getNotificationSettings { s in DispatchQueue.main.async { reply(["permission": Remind.word(s.authorizationStatus)]) } }
    }

    // one after the other, so that two lists handed over quickly cannot mix; the last one stays
    func set(_ items: [[String: Any]], _ reply: @escaping ([String: Any]) -> Void) {
        let list = Remind.clean(items), before = last
        guard let c = center else { reply(["ok": false, "scheduled": 0, "permission": "unknown", "error": "no notification centre"]); return }
        last = Task {
            await before?.value
            let r = await Remind.replace(list, in: c)
            DispatchQueue.main.async { reply(r) }
        }
    }

    private static func replace(_ list: [(id: String, title: String, body: String, at: Date)], in c: UNUserNotificationCenter) async -> [String: Any] {
        var status = await c.notificationSettings().authorizationStatus
        if status == .notDetermined && !list.isEmpty {
            _ = try? await c.requestAuthorization(options: [.alert, .sound])
            status = await c.notificationSettings().authorizationStatus
        }
        let old = await c.pendingNotificationRequests().map { $0.identifier }.filter { $0.hasPrefix(mark) }
        c.removePendingNotificationRequests(withIdentifiers: old)
        let permission = word(status)
        if list.isEmpty { return ["ok": true, "scheduled": 0, "permission": permission, "error": ""] }
        guard permission == "granted" else { return ["ok": false, "scheduled": 0, "permission": permission, "error": "notifications are off for Flugschreiber in System Settings"] }
        var n = 0, problem = ""
        for i in list {
            let content = UNMutableNotificationContent()
            content.title = i.title; content.body = i.body
            // by the clock on the wall, so nine o'clock stays nine o'clock on a journey
            let when = Calendar(identifier: .gregorian).dateComponents([.year, .month, .day, .hour, .minute, .second], from: i.at)
            do { try await c.add(UNNotificationRequest(identifier: mark + i.id, content: content, trigger: UNCalendarNotificationTrigger(dateMatching: when, repeats: false))); n += 1 }
            catch { problem = error.localizedDescription }
        }
        return ["ok": n == list.count, "scheduled": n, "permission": permission, "error": problem]
    }

    func userNotificationCenter(_ c: UNUserNotificationCenter, didReceive r: UNNotificationResponse, withCompletionHandler done: @escaping () -> Void) {
        let open = r.actionIdentifier == UNNotificationDefaultActionIdentifier
        DispatchQueue.main.async { if open { self.clicked?() }; done() }
    }
    // shown as well while the app is in front
    func userNotificationCenter(_ c: UNUserNotificationCenter, willPresent n: UNNotification, withCompletionHandler done: @escaping (UNNotificationPresentationOptions) -> Void) { done([.banner, .list]) }
}
