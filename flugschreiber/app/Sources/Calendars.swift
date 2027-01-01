// Google Calendar, iCloud and every other calendar the Mac knows, through EventKit. A Google account that was added in
// System Settings, Internet Accounts, is read and written by macOS itself: there is no Google key and no password here.
// macOS asks for permission once, and only when the page sends cal.ask, which it does when somebody presses connect.
// Nothing is kept: events are read when they are asked for. Dates go to the page as days and hours of this Mac's time
// zone, `end` being the last day itself.
// In a test (--selftest) none of this touches EventKit: the calendars are one JSON file in the data folder of the test.
import Cocoa
import EventKit

final class Calendars {
    typealias Dict = [String: Any]
    typealias Reply = (Any) -> Void

    // the store changed, by us or by anybody else
    var changed: (() -> Void)?
    private let work = DispatchQueue(label: "calendars", qos: .userInitiated)      // EventKit answers slowly: never on the main queue
    private var mac: MacCalendars?
    private let file: FileCalendars?
    private var pending: DispatchWorkItem?

    init(testFile: URL?) {
        file = testFile.map { FileCalendars(file: $0) }
    }

    private var kind: CalendarStore? {
        if let file { return file }
        guard MacCalendars.permission == "granted" else { return nil }
        if let mac { return mac }
        let m = MacCalendars()
        mac = m
        NotificationCenter.default.addObserver(forName: .EKEventStoreChanged, object: m.store, queue: nil) { [weak self] _ in self?.told() }
        return m
    }

    // many changes come at once while an account is syncing: one word to the page is enough
    private func told() {
        DispatchQueue.main.async { [weak self] in
            guard let self else { return }
            self.pending?.cancel()
            let w = DispatchWorkItem { [weak self] in self?.changed?() }
            self.pending = w
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.4, execute: w)
        }
    }

    // reading the permission never asks for it
    func state(_ reply: @escaping Reply) {
        work.async { let p = self.file?.permission ?? MacCalendars.permission; DispatchQueue.main.async { reply(["permission": p]) } }
    }

    func ask(_ reply: @escaping Reply) {
        if let file { work.async { file.ask(); self.told(); DispatchQueue.main.async { reply(["permission": file.permission]) } }; return }
        let asker = EKEventStore()
        let answered: EKEventStoreRequestAccessCompletionHandler = { _, error in
            self.work.async {
                _ = asker                                  // the store has to live until it has its answer
                _ = self.kind                              // and a fresh one is made now that it may read
                var out: Dict = ["permission": MacCalendars.permission]
                if let error { out["error"] = error.localizedDescription }
                DispatchQueue.main.async { reply(out) }
            }
        }
        if #available(macOS 14, *) { asker.requestFullAccessToEvents(completion: answered) } else { asker.requestAccess(to: .event, completion: answered) }
    }

    func run(_ cmd: String, _ args: Dict, _ reply: @escaping Reply) {
        work.async {
            let out = self.answer(cmd, args)
            DispatchQueue.main.async { reply(out) }
        }
    }

    private func answer(_ cmd: String, _ a: Dict) -> Dict {
        guard let s = kind, s.permission == "granted" else {
            return ["ok": false, "code": "permission", "error": "Flugschreiber may not use the calendar", "calendars": [], "events": [], "items": []]
        }
        let str: (String) -> String = { (a[$0] as? String) ?? "" }
        do {
            switch cmd {
            case "cal.list": return ["ok": true, "calendars": s.list()]
            case "cal.events":
                guard let from = Day.date(str("from")), let to = Day.date(str("to")), from <= to else { return ["ok": false, "events": [], "error": "no days"] }
                let ids = (a["ids"] as? [String]) ?? []
                return ["ok": true, "events": ids.isEmpty ? [] : s.events(from: from, to: Day.last(to), ids: ids)]
            case "cal.find": return ["ok": true, "items": ((a["items"] as? [Dict]) ?? []).map { s.find($0) as Any? ?? NSNull() }]
            case "cal.save": return try s.save((a["event"] as? Dict) ?? [:], future: str("span") == "future")
            case "cal.remove": return ["ok": true, "undo": try s.remove(["id": str("id"), "ext": str("ext"), "calendarId": str("calendarId"), "date": str("date")], future: str("span") == "future")]
            case "cal.restore": return try s.restore(str("undo"))
            default: return ["ok": false, "error": "unknown"]
            }
        } catch let e as CalendarError {
            return ["ok": false, "code": e.code, "error": e.text]
        } catch {
            let n = error as NSError
            return ["ok": false, "code": "failed", "error": n.localizedDescription, "detail": "\(n.domain) \(n.code)"]
        }
    }

    // where an account is added, or where the permission is given back
    static func openSettings(_ what: String) -> Bool {
        let to = what == "privacy" ? "com.apple.settings.PrivacySecurity.extension?Privacy_Calendars" : "com.apple.Internet-Accounts-Settings.extension"
        if let u = URL(string: "x-apple.systempreferences:" + to), NSWorkspace.shared.open(u) { return true }
        guard let app = NSWorkspace.shared.urlForApplication(withBundleIdentifier: "com.apple.systempreferences") else { return false }
        return NSWorkspace.shared.open(app)
    }

    // only for tests: read the file, or put another one in its place as if somebody had changed the calendar elsewhere
    func test(_ store: Dict?) -> Any {
        guard let file else { return NSNull() }
        return work.sync {
            if let store { file.data = store; file.write(); told() }
            return file.data
        }
    }
}

struct CalendarError: Error {
    let code: String, text: String
    static let gone = CalendarError(code: "gone", text: "it is not in the calendar any more")
    static let readOnly = CalendarError(code: "readonly", text: "this calendar can only be read")
    static let noCalendar = CalendarError(code: "nocalendar", text: "that calendar is not on this Mac any more")
}

protocol CalendarStore: AnyObject {
    var permission: String { get }
    func list() -> [[String: Any]]
    func events(from: Date, to: Date, ids: [String]) -> [[String: Any]]
    func find(_ ref: [String: Any]) -> [String: Any]?
    func save(_ event: [String: Any], future: Bool) throws -> [String: Any]
    func remove(_ ref: [String: Any], future: Bool) throws -> String
    func restore(_ token: String) throws -> [String: Any]
}

// days and hours of this Mac's time zone
enum Day {
    static var cal: Calendar { var c = Calendar(identifier: .gregorian); c.timeZone = TimeZone.current; return c }
    static func date(_ iso: String, _ time: String = "") -> Date? {
        let d = iso.split(separator: "-").compactMap { Int($0) }, t = time.split(separator: ":").compactMap { Int($0) }
        guard d.count == 3, (1...12).contains(d[1]), (1...31).contains(d[2]), time.isEmpty || t.count == 2 else { return nil }
        return cal.date(from: DateComponents(year: d[0], month: d[1], day: d[2], hour: t.first ?? 0, minute: t.last ?? 0))
    }
    static func iso(_ d: Date) -> String { let c = cal.dateComponents([.year, .month, .day], from: d); return String(format: "%04d-%02d-%02d", c.year ?? 0, c.month ?? 0, c.day ?? 0) }
    static func time(_ d: Date) -> String { let c = cal.dateComponents([.hour, .minute], from: d); return String(format: "%02d:%02d", c.hour ?? 0, c.minute ?? 0) }
    static func add(_ d: Date, _ n: Int) -> Date { cal.date(byAdding: .day, value: n, to: d) ?? d }
    static func last(_ day: Date) -> Date { add(cal.startOfDay(for: day), 1).addingTimeInterval(-1) }        // 23:59:59, also on the days with 23 and 25 hours
    // Apple does not write down whether the end of a whole-day event is its last day or the midnight after it.
    // Both are read as the same last day here, and what is written lies inside the last day.
    static func lastDay(start: Date, end: Date) -> String {
        end > start && end == cal.startOfDay(for: end) ? iso(end.addingTimeInterval(-1)) : iso(max(start, end))
    }

    // the times of an event as the page sends them; nil when the event says nothing about them
    static func times(_ e: [String: Any]) throws -> (start: Date, end: Date, allDay: Bool)? {
        guard let day = e["date"] as? String else { return nil }
        let time = (e["time"] as? String) ?? "", allDay = (e["allDay"] as? Bool) ?? time.isEmpty
        let endDay = (e["end"] as? String).flatMap { $0.isEmpty ? nil : $0 } ?? day, endTime = (e["endTime"] as? String) ?? ""
        let bad = CalendarError(code: "date", text: "the dates cannot be read")
        guard let s = date(day, allDay ? "" : time), let last = date(endDay) else { throw bad }
        if allDay { guard last >= s else { throw bad }; return (s, self.last(last), true) }
        guard let t = endTime.isEmpty ? s.addingTimeInterval(3600) : date(endDay, endTime), t >= s else { throw bad }
        return (s, t, false)
    }
}

// ---- the real one ------------------------------------------------------------------------------------------------
final class MacCalendars: CalendarStore {
    let store = EKEventStore()
    private var kept: [String: Kept] = [:]          // what was deleted since the app started, so that it can be made again

    static var permission: String {
        switch EKEventStore.authorizationStatus(for: .event) {
        case .fullAccess: return "granted"
        case .writeOnly: return "writeonly"
        case .notDetermined: return "unknown"
        default: return "denied"
        }
    }
    var permission: String { Self.permission }

    func list() -> [[String: Any]] {
        store.calendars(for: .event).map { c in
            let account = c.source?.title ?? "", t = account.lowercased()
            // EventKit does not say who runs an account; Google ones come over CalDAV under their address or the name Google
            let google = c.source?.sourceType == .calDAV && (t.contains("google") || t.contains("gmail"))
            let type = switch c.type { case .local: "local"; case .calDAV: "caldav"; case .exchange: "exchange"; case .subscription: "subscribed"; case .birthday: "birthday"; @unknown default: "other" }
            var color = ""
            if let k = c.color?.usingColorSpace(.sRGB) { color = String(format: "#%02x%02x%02x", Int(k.redComponent * 255), Int(k.greenComponent * 255), Int(k.blueComponent * 255)) }
            return ["id": c.calendarIdentifier, "name": c.title, "account": account, "type": c.isSubscribed ? "subscribed" : type, "color": color, "writable": c.allowsContentModifications, "google": google]
        }
    }

    private func dict(_ e: EKEvent) -> [String: Any] {
        let s = e.startDate ?? Date(), t = e.endDate ?? s
        var d: [String: Any] = [
            "id": e.eventIdentifier ?? "", "ext": e.calendarItemExternalIdentifier ?? "", "calendarId": e.calendar?.calendarIdentifier ?? "",
            "title": e.title ?? "", "date": Day.iso(s), "end": e.isAllDay ? Day.lastDay(start: s, end: t) : Day.iso(t),
            "time": e.isAllDay ? "" : Day.time(s), "endTime": e.isAllDay ? "" : Day.time(t), "allDay": e.isAllDay,
            "place": e.location ?? "", "url": e.url?.absoluteString ?? "", "note": e.notes ?? "",
            "repeats": e.hasRecurrenceRules || e.isDetached, "people": e.hasAttendees, "modified": Int((e.lastModifiedDate ?? .distantPast).timeIntervalSince1970)]
        if !e.isAllDay { d["at"] = Int(s.timeIntervalSince1970); d["till"] = Int(t.timeIntervalSince1970) }        // the same moment in every time zone
        return d
    }

    func events(from: Date, to: Date, ids: [String]) -> [[String: Any]] {
        // an empty list of calendars must never become "all of them"
        let cals = store.calendars(for: .event).filter { ids.contains($0.calendarIdentifier) }
        guard !cals.isEmpty else { return [] }
        return store.events(matching: store.predicateForEvents(withStart: from, end: to, calendars: cals)).filter { $0.status != .canceled }.map(dict)
    }

    // By its own number first, then by the one from the server, which outlives a new sync. With a date it is that
    // occurrence of a repeating event, without one the first. The same server number may stand in two calendars.
    private func event(_ r: [String: Any]) -> EKEvent? {
        let id = (r["id"] as? String) ?? "", ext = (r["ext"] as? String) ?? "", cal = (r["calendarId"] as? String) ?? "", day = (r["date"] as? String) ?? ""
        if !day.isEmpty, let from = Day.date(day) {
            let cals = store.calendars(for: .event).filter { cal.isEmpty || $0.calendarIdentifier == cal }
            if !cals.isEmpty {
                let there = store.events(matching: store.predicateForEvents(withStart: from, end: Day.last(from), calendars: cals)).filter { Day.iso($0.startDate) == day }
                if let e = there.first(where: { !id.isEmpty && $0.eventIdentifier == id }) { return e }
                let same = there.filter { !ext.isEmpty && $0.calendarItemExternalIdentifier == ext }
                if same.count == 1 { return same[0] }
            }
        }
        if !id.isEmpty, let e = store.event(withIdentifier: id), day.isEmpty || !e.hasRecurrenceRules { return e }
        guard !ext.isEmpty, day.isEmpty else { return nil }
        let l = store.calendarItems(withExternalIdentifier: ext).compactMap { $0 as? EKEvent }.sorted { ($0.startDate ?? .distantFuture) < ($1.startDate ?? .distantFuture) }
        if let e = l.first(where: { $0.calendar?.calendarIdentifier == cal }) { return e }
        return Set(l.map { $0.calendar?.calendarIdentifier ?? "" }).count == 1 ? l.first : nil
    }

    func find(_ ref: [String: Any]) -> [String: Any]? {
        guard let e = event(ref), e.status != .canceled else { return nil }
        return dict(e)
    }

    func save(_ v: [String: Any], future: Bool) throws -> [String: Any] {
        let id = (v["id"] as? String) ?? "", cal = (v["calendarId"] as? String) ?? "", fresh = id.isEmpty
        let e: EKEvent
        if fresh {
            guard let c = store.calendar(withIdentifier: cal) else { throw CalendarError.noCalendar }
            e = EKEvent(eventStore: store)
            e.calendar = c
        } else {
            // looked up now, never from memory: saving an event that is gone would make a second one
            guard let old = event(["id": id, "ext": v["ext"] ?? "", "calendarId": cal, "date": v["was"] ?? ""]) else { throw CalendarError.gone }
            e = old
        }
        guard e.calendar?.allowsContentModifications == true else { throw CalendarError.readOnly }
        if let t = try Day.times(v) {
            let wasAllDay = e.isAllDay
            e.isAllDay = t.allDay
            e.startDate = t.start
            e.endDate = t.end
            if t.allDay { e.timeZone = nil } else if fresh || wasAllDay { e.timeZone = TimeZone.current }
        } else if fresh { throw CalendarError(code: "date", text: "it needs a date") }
        if let s = v["title"] as? String { e.title = s }
        if let s = v["place"] as? String { e.location = s.isEmpty ? nil : s }
        if let s = v["note"] as? String { e.notes = s.isEmpty ? nil : s }
        if let s = v["url"] as? String { e.url = s.isEmpty ? nil : URL(string: s) }
        if let r = v["repeat"] as? String {
            let f: EKRecurrenceFrequency? = ["weekly": .weekly, "monthly": .monthly, "yearly": .yearly][r]
            e.recurrenceRules = f.map { [EKRecurrenceRule(recurrenceWith: $0, interval: 1, end: nil)] }
        }
        return try put(e, future ? .futureEvents : .thisEvent)
    }

    // NO without an error means that there was nothing to write; that is not a failure
    private func put(_ e: EKEvent, _ span: EKSpan) throws -> [String: Any] {
        if e.isNew || e.hasChanges {
            do { try store.save(e, span: span, commit: true) } catch { e.rollback(); throw error }
        }
        let d = dict(e)
        return ["ok": true, "id": d["id"] ?? "", "ext": d["ext"] ?? "", "event": d]
    }

    private struct Kept { let calendarId: String, title: String?, place: String?, note: String?, url: URL?, start: Date, end: Date, allDay: Bool, zone: TimeZone?, rules: [EKRecurrenceRule], alarms: [EKAlarm], availability: EKEventAvailability }

    func remove(_ ref: [String: Any], future: Bool) throws -> String {
        guard let e = event(ref) else { throw CalendarError.gone }
        guard let c = e.calendar, c.allowsContentModifications else { throw CalendarError.readOnly }
        var rules: [EKRecurrenceRule] = []
        if future { rules = (e.recurrenceRules ?? []).map { remaining($0, of: e, in: c) } }
        let alarms = (e.alarms ?? []).map { a in a.absoluteDate.map { EKAlarm(absoluteDate: $0) } ?? EKAlarm(relativeOffset: a.relativeOffset) }
        let k = Kept(calendarId: c.calendarIdentifier, title: e.title, place: e.location, note: e.notes, url: e.url, start: e.startDate, end: e.endDate, allDay: e.isAllDay, zone: e.timeZone, rules: rules, alarms: alarms, availability: e.availability)
        do { try store.remove(e, span: future ? .futureEvents : .thisEvent, commit: true) } catch { e.rollback(); throw error }
        let token = UUID().uuidString
        kept[token] = k
        return token
    }

    // a series of ten that loses its last four has four to come back, not ten
    private func remaining(_ r: EKRecurrenceRule, of e: EKEvent, in c: EKCalendar) -> EKRecurrenceRule {
        guard let n = r.recurrenceEnd?.occurrenceCount, n > 0, let from = e.startDate else { return r }
        let ext = e.calendarItemExternalIdentifier
        let left = store.events(matching: store.predicateForEvents(withStart: from, end: Day.add(from, 1460), calendars: [c])).filter { $0.calendarItemExternalIdentifier == ext && $0.startDate >= from }.count
        return EKRecurrenceRule(recurrenceWith: r.frequency, interval: r.interval, daysOfTheWeek: r.daysOfTheWeek, daysOfTheMonth: r.daysOfTheMonth, monthsOfTheYear: r.monthsOfTheYear,
                                weeksOfTheYear: r.weeksOfTheYear, daysOfTheYear: r.daysOfTheYear, setPositions: r.setPositions, end: EKRecurrenceEnd(occurrenceCount: max(1, min(n, left))))
    }

    func restore(_ token: String) throws -> [String: Any] {
        guard let k = kept[token] else { throw CalendarError(code: "undo", text: "there is nothing left to bring back") }
        guard let c = store.calendar(withIdentifier: k.calendarId) else { throw CalendarError.noCalendar }
        let e = EKEvent(eventStore: store)
        e.calendar = c
        e.title = k.title; e.location = k.place; e.notes = k.note; e.url = k.url
        e.isAllDay = k.allDay; e.startDate = k.start; e.endDate = k.end; e.timeZone = k.zone
        e.availability = k.availability
        if !k.rules.isEmpty { e.recurrenceRules = k.rules }
        if !k.alarms.isEmpty { e.alarms = k.alarms }
        let out = try put(e, k.rules.isEmpty ? .thisEvent : .futureEvents)
        kept[token] = nil
        return out
    }
}

// ---- the one for tests ---------------------------------------------------------------------------------------------
// {permission, answer, fail, calendars: [...], events: [{id, ext, calendarId, title, date, end, time, endTime, allDay, place, url, note, repeat, until, skip}]}
final class FileCalendars: CalendarStore {
    private let file: URL
    var data: [String: Any]
    private var kept: [String: [String: Any]] = [:]

    init(file: URL) {
        self.file = file
        data = (try? JSONSerialization.jsonObject(with: Data(contentsOf: file))) as? [String: Any] ?? ["permission": "unknown", "answer": "granted", "calendars": [], "events": []]
    }
    func write() { try? JSONSerialization.data(withJSONObject: data, options: [.prettyPrinted, .sortedKeys]).write(to: file, options: .atomic) }

    var permission: String { (data["permission"] as? String) ?? "unknown" }
    func ask() { if permission == "unknown" { data["permission"] = (data["answer"] as? String) ?? "granted"; data["asked"] = ((data["asked"] as? Int) ?? 0) + 1; write() } }

    private typealias Row = [String: Any]
    private var rows: [Row] { get { (data["events"] as? [Row]) ?? [] } set { data["events"] = newValue } }
    private func s(_ r: Row, _ k: String) -> String { (r[k] as? String) ?? "" }
    func list() -> [[String: Any]] { (data["calendars"] as? [Row]) ?? [] }
    private func writable(_ id: String) throws {
        guard let c = list().first(where: { s($0, "id") == id }) else { throw CalendarError.noCalendar }
        guard (c["writable"] as? Bool) == true else { throw CalendarError.readOnly }
        if let f = data["fail"] as? String, !f.isEmpty { throw CalendarError(code: "failed", text: f) }
    }

    // one row on one of its days
    private func dict(_ r: Row, on day: Date) -> Row {
        var d = r
        let first = Day.date(s(r, "date")) ?? day, end = s(r, "end").isEmpty ? first : Day.date(s(r, "end")) ?? first
        let len = Day.cal.dateComponents([.day], from: first, to: end).day ?? 0, allDay = (r["allDay"] as? Bool) ?? s(r, "time").isEmpty
        d["date"] = Day.iso(day); d["end"] = Day.iso(Day.add(day, len)); d["allDay"] = allDay
        for k in ["title", "place", "url", "note", "time", "endTime", "ext"] { d[k] = s(r, k) }
        d["repeats"] = !s(r, "repeat").isEmpty || s(r, "id").contains("/RID="); d["people"] = (r["people"] as? Bool) ?? false
        for k in ["repeat", "until", "skip"] { d[k] = nil }
        if !allDay, let t = try? Day.times(d) { d["at"] = Int(t.start.timeIntervalSince1970); d["till"] = Int(t.end.timeIntervalSince1970); d["end"] = Day.iso(t.end); d["endTime"] = Day.time(t.end) }
        return d
    }
    private func days(_ r: Row, from: Date, to: Date) -> [Date] {
        guard let first = Day.date(s(r, "date")) else { return [] }
        let len = Day.cal.dateComponents([.day], from: first, to: Day.date(s(r, "end")) ?? first).day ?? 0
        let rep = s(r, "repeat"), until = s(r, "until"), skip = (r["skip"] as? [String]) ?? []
        var out: [Date] = []
        for k in 0..<1500 {
            let d = rep == "weekly" ? Day.add(first, 7 * k) : rep == "monthly" ? Day.cal.date(byAdding: .month, value: k, to: first)! : rep == "yearly" ? Day.cal.date(byAdding: .year, value: k, to: first)! : first
            if d > to || (!until.isEmpty && Day.iso(d) > until) { break }
            if Day.add(d, len + 1) > from, !skip.contains(Day.iso(d)) { out.append(d) }
            if rep.isEmpty { break }
        }
        return out
    }
    func events(from: Date, to: Date, ids: [String]) -> [[String: Any]] {
        rows.filter { ids.contains(s($0, "calendarId")) }.flatMap { r in days(r, from: from, to: to).map { dict(r, on: $0) } }
    }
    private func index(_ ref: Row) -> Int? {
        let id = s(ref, "id"), ext = s(ref, "ext"), cal = s(ref, "calendarId")
        if let k = rows.firstIndex(where: { !id.isEmpty && s($0, "id") == id }) { return k }
        let l = rows.indices.filter { !ext.isEmpty && s(rows[$0], "ext") == ext && !s(rows[$0], "id").contains("/RID=") }
        return l.first { s(rows[$0], "calendarId") == cal } ?? (l.count == 1 ? l[0] : nil)
    }
    func find(_ ref: [String: Any]) -> [String: Any]? {
        guard let k = index(ref), let first = days(rows[k], from: .distantPast, to: .distantFuture).first else { return nil }
        return dict(rows[k], on: first)
    }

    private var next: Int { let n = ((data["next"] as? Int) ?? 0) + 1; data["next"] = n; return n }
    func save(_ v: [String: Any], future: Bool) throws -> [String: Any] {
        let times = try Day.times(v)
        var r: Row
        let was = s(v, "was")
        var at: Int?
        if s(v, "id").isEmpty {
            try writable(s(v, "calendarId"))
            guard times != nil else { throw CalendarError(code: "date", text: "it needs a date") }
            let n = next
            r = ["id": "new-\(n)", "ext": "ext-new-\(n)", "calendarId": s(v, "calendarId")]
        } else {
            guard let k = index(v) else { throw CalendarError.gone }
            r = rows[k]
            try writable(s(r, "calendarId"))
            if !s(r, "repeat").isEmpty, !was.isEmpty, was != s(r, "date") || !future {
                guard days(r, from: Day.date(was) ?? .distantPast, to: Day.last(Day.date(was) ?? .distantPast)).contains(where: { Day.iso($0) == was }) else { throw CalendarError.gone }
                var one = dict(r, on: Day.date(was)!)
                if future { one["repeat"] = r["repeat"]; one["id"] = "new-\(next)"; rows[k]["until"] = Day.iso(Day.add(Day.date(was)!, -1)) }
                else { one["id"] = s(r, "id") + "/RID=" + was; rows[k]["skip"] = ((r["skip"] as? [String]) ?? []) + [was] }
                r = one
            } else { at = k }
        }
        for k in ["title", "place", "note", "url", "repeat"] { if let x = v[k] as? String { r[k] = x } }
        if let t = times {
            r["date"] = Day.iso(t.start); r["allDay"] = t.allDay; r["end"] = t.allDay ? Day.lastDay(start: t.start, end: t.end) : Day.iso(t.end)
            r["time"] = t.allDay ? "" : Day.time(t.start); r["endTime"] = t.allDay ? "" : Day.time(t.end)
        }
        for k in ["at", "till", "repeats"] { r[k] = nil }
        if let at { rows[at] = r } else { rows.append(r) }
        write()
        let d = dict(r, on: Day.date(s(r, "date"))!)
        return ["ok": true, "id": s(r, "id"), "ext": s(r, "ext"), "event": d]
    }
    func remove(_ ref: [String: Any], future: Bool) throws -> String {
        guard let k = index(ref) else { throw CalendarError.gone }
        let r = rows[k], day = s(ref, "date"), token = "undo-\(next)"
        try writable(s(r, "calendarId"))
        if s(r, "repeat").isEmpty { kept[token] = r; rows.remove(at: k) }
        else if day.isEmpty || (future && day == s(r, "date")) { kept[token] = r; rows.remove(at: k) }
        else {
            var one = dict(r, on: Day.date(day)!)
            for x in ["at", "till", "repeats"] { one[x] = nil }
            if future { one["repeat"] = r["repeat"]; rows[k]["until"] = Day.iso(Day.add(Day.date(day)!, -1)) } else { rows[k]["skip"] = ((r["skip"] as? [String]) ?? []) + [day] }
            kept[token] = one
        }
        write()
        return token
    }
    func restore(_ token: String) throws -> [String: Any] {
        guard var r = kept[token] else { throw CalendarError(code: "undo", text: "there is nothing left to bring back") }
        try writable(s(r, "calendarId"))
        let n = next
        r["id"] = "new-\(n)"; r["ext"] = "ext-new-\(n)"
        rows.append(r); kept[token] = nil; write()
        return ["ok": true, "id": s(r, "id"), "ext": s(r, "ext"), "event": dict(r, on: Day.date(s(r, "date"))!)]
    }
}
