// putz — the Luftlinie look in SwiftUI: three flat fields, ink type and one orange; Inter for names and
// sentences, IBM Plex Mono for every number, label and status. Hairlines instead of borders, rows instead of
// buttons, nothing slanted, nothing rounded but tags and the page counter. The brief is ../kit/LOOK.md.
import SwiftUI
import AppKit
import CoreText

// MARK: - colour

extension Color {
    init(hex: UInt32) {
        self.init(.sRGB,
                  red: Double((hex >> 16) & 0xff) / 255,
                  green: Double((hex >> 8) & 0xff) / 255,
                  blue: Double(hex & 0xff) / 255, opacity: 1)
    }
}

/// the three fields, the ink and the dims of one theme; the orange and the strips are the same in both
struct Theme {
    var a: Color        // main field: side columns, panels
    var b: Color        // second field: lists, boards
    var c: Color        // deepest: where the work happens
    var ink: Color
    var dim: Color      // secondary type
    var dimInk: Color   // column heads, labels
    var rule: Color     // hairline
    var dark: Bool

    static let orange = Color(hex: 0xf2a71d)
    static let onOrange = Color(hex: 0x131311)
    static let red = Color(hex: 0xe5484d)
    // header and footer strips stay near-black in both themes
    static let head = Color(hex: 0x0d0d0c)
    static let headInk = Color(hex: 0xe9e5dc)
    static let headDim = Color(hex: 0x8e8982)
    static let headHover = Color(hex: 0x2a2826)

    static let night = Theme(a: Color(hex: 0x252321), b: Color(hex: 0x1a1917), c: Color(hex: 0x0d0d0c),
                             ink: Color(hex: 0xe9e5dc), dim: Color(hex: 0x716c66), dimInk: Color(hex: 0x8e8982),
                             rule: Color(hex: 0xe9e5dc).opacity(0.13), dark: true)
    static let day = Theme(a: Color(hex: 0xb5aea9), b: Color(hex: 0xd3cec6), c: Color(hex: 0xedeae2),
                           ink: Color(hex: 0x131311), dim: Color(hex: 0x7a746f), dimInk: Color(hex: 0x5c5854),
                           rule: Color(hex: 0x131311).opacity(0.16), dark: false)
    static func of(dark: Bool) -> Theme { dark ? night : day }
}

private struct ThemeKey: EnvironmentKey { static let defaultValue = Theme.night }
extension EnvironmentValues {
    var theme: Theme { get { self[ThemeKey.self] } set { self[ThemeKey.self] = newValue } }
}

// MARK: - type

enum Fonts {
    static func register() {
        guard let dir = Bundle.main.resourceURL?.appendingPathComponent("fonts"),
              let files = try? FileManager.default.contentsOfDirectory(at: dir, includingPropertiesForKeys: nil) else { return }
        for f in files where f.pathExtension == "ttf" {
            CTFontManagerRegisterFontsForURL(f as CFURL, .process, nil)
        }
    }
}

extension Font {
    static func sans(_ size: CGFloat, medium: Bool = false) -> Font {
        .custom(medium ? "Inter-Medium" : "Inter-Regular", fixedSize: size)
    }
    static func mono(_ size: CGFloat, medium: Bool = false) -> Font {
        .custom(medium ? "IBMPlexMono-Medium" : "IBMPlexMono-Regular", fixedSize: size)
    }
    /// big numbers
    static func monoLight(_ size: CGFloat) -> Font { .custom("IBMPlexMono-Light", fixedSize: size) }
}

// MARK: - motion

/// a value that changed flaps through glyphs and settles left to right (about 300 ms); a read-out that changes
/// all the time does not flap, and nothing flaps when the mac is set to reduce motion. mono type only.
struct Flap: View {
    var text: String
    @Environment(\.accessibilityReduceMotion) private var still
    @State private var t0 = Date.distantPast       // when this flap began
    @State private var last = Date.distantPast     // when the value last changed
    @State private var run = false

    static let pool = Array("ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#%&*+-/")
    static func length(_ s: String) -> Double { 0.12 + 0.025 * Double(s.count) + 0.1 }
    static func frame(_ target: String, age: Double) -> String {
        var out = ""
        for (i, ch) in target.enumerated() {
            out.append(ch == " " || age >= 0.12 + 0.025 * Double(i) ? ch : pool.randomElement()!)
        }
        return out
    }

    var body: some View {
        Group {
            if run {
                TimelineView(.periodic(from: t0, by: 1.0 / 30)) { tl in
                    Text(Flap.frame(text, age: tl.date.timeIntervalSince(t0)))
                }
            } else {
                Text(text)
            }
        }
        .onChange(of: text) { _, new in
            let now = Date(), live = now.timeIntervalSince(last) < 0.8
            last = now
            guard !still, !live, new.count <= 40 else { run = false; return }
            t0 = now; run = true
            let d = Flap.length(new)
            DispatchQueue.main.asyncAfter(deadline: .now() + d) { if Date().timeIntervalSince(t0) >= d - 0.02 { run = false } }
        }
    }
}

// MARK: - rows, not buttons

/// an action: name left, value right, orange under the pointer. `on` marks the selected one (orange bar).
struct Row: View {
    var label: String
    var value: String = ""
    var disabled = false
    var on = false
    var size: CGFloat = 14
    var action: () -> Void
    @Environment(\.theme) var t
    @State var hover = false
    var body: some View {
        let hot = hover && !disabled
        HStack(spacing: 10) {
            Text(label).font(.sans(size)).lineLimit(1)
            Spacer(minLength: 6)
            Flap(text: value).font(.mono(size - 2)).lineLimit(1).truncationMode(.middle)
        }
        .foregroundStyle(hot ? Theme.onOrange : t.ink)
        .padding(.horizontal, 12)
        .frame(minHeight: size + 14)
        .background(hot ? Theme.orange : (on ? t.c : Color.clear), ignoresSafeAreaEdges: [])
        .overlay(alignment: .leading) { if on && !hot { Rectangle().fill(Theme.orange).frame(width: 3) } }
        .opacity(disabled ? 0.45 : 1)
        .contentShape(Rectangle())
        .onHover { hover = $0 }
        .onTapGesture { if !disabled { action() } }
    }
}

/// a setting that is not an action by itself: name left, a control (tabs, stepper, word) right
struct SetRow<C: View>: View {
    var label: String
    var size: CGFloat = 14
    @ViewBuilder var control: C
    @Environment(\.theme) var t
    var body: some View {
        HStack(spacing: 10) {
            Text(label).font(.sans(size)).lineLimit(1)
            Spacer(minLength: 6)
            control
        }
        .padding(.horizontal, 12)
        .frame(minHeight: size + 14)
    }
}

/// a small word that acts (run, remove, a reveal arrow): mono, orange under the pointer
struct Mini: View {
    var text: String
    var disabled = false
    var size: CGFloat = 11
    var action: () -> Void
    @Environment(\.theme) var t
    @State var hover = false
    var body: some View {
        let hot = hover && !disabled
        Text(text).font(.mono(size))
            .foregroundStyle(hot ? Theme.onOrange : t.ink)
            .padding(.horizontal, 6).padding(.vertical, 3)
            .background(hot ? Theme.orange : Color.clear, ignoresSafeAreaEdges: [])
            .opacity(disabled ? 0.45 : 1)
            .contentShape(Rectangle())
            .onHover { hover = $0 }
            .onTapGesture { if !disabled { action() } }
    }
}

/// a small square, filled when on (the tick box)
struct Box: View {
    @Binding var on: Bool
    var mixed = false
    @Environment(\.theme) var t
    var body: some View {
        ZStack {
            Rectangle().strokeBorder(t.ink, lineWidth: 1)
            if on { Rectangle().fill(t.ink) }
            else if mixed { Rectangle().fill(t.ink).padding(3) }
        }
        .frame(width: 12, height: 12)
        .frame(width: 20, height: 20)
        .contentShape(Rectangle())
        .onTapGesture { on.toggle() }
    }
}

/// page / option tabs: mono words, the chosen one a solid orange block
struct Tabs<T: Hashable>: View {
    var items: [(T, String)]
    @Binding var selection: T
    var pad: CGFloat = 10
    var body: some View {
        HStack(spacing: 2) {
            ForEach(items, id: \.0) { item in
                Tab(text: item.1, on: item.0 == selection, pad: pad) { selection = item.0 }
            }
        }
    }
}

struct Tab: View {
    var text: String
    var on: Bool
    var pad: CGFloat = 10
    var strip = false           // sits on the header strip
    var action: () -> Void
    @Environment(\.theme) var t
    @State private var hover = false
    var body: some View {
        Text(text).font(.mono(11)).lineLimit(1).fixedSize()
            .foregroundStyle(on ? Theme.onOrange : (strip ? Theme.headInk : t.ink))
            .padding(.horizontal, pad).padding(.vertical, 5)
            .background(on ? Theme.orange : (hover ? (strip ? Theme.headHover : t.rule) : Color.clear), ignoresSafeAreaEdges: [])
            .contentShape(Rectangle())
            .onHover { hover = $0 }
            .onTapGesture { action() }
    }
}

// MARK: - labels

/// small lower-case label in dim ink, with an optional figure on the right
struct Cap: View {
    var label: String
    var trailing: String = ""
    var rule = false
    @Environment(\.theme) var t
    var body: some View {
        VStack(spacing: 5) {
            HStack(spacing: 8) {
                Text(label).font(.mono(10)).tracking(0.2).lineLimit(1)
                Spacer(minLength: 4)
                if !trailing.isEmpty { Text(trailing).font(.mono(10)).tracking(0.2).lineLimit(1) }
            }
            .foregroundStyle(t.dimInk)
            if rule { Rectangle().fill(t.rule).frame(height: 1) }
        }
    }
}

/// section headline of a column
struct Head: View {
    var text: String
    var trailing: String = ""
    @Environment(\.theme) var t
    var body: some View {
        HStack(alignment: .firstTextBaseline) {
            Text(text).font(.sans(17, medium: true))
            Spacer(minLength: 6)
            if !trailing.isEmpty { Text(trailing).font(.mono(11)).foregroundStyle(t.dimInk) }
        }
        .padding(.horizontal, 12).padding(.top, 10).padding(.bottom, 4)
    }
}

/// a sentence of explanation
struct Hint: View {
    var text: String
    @Environment(\.theme) var t
    var body: some View {
        Text(text).font(.mono(11)).lineSpacing(3).foregroundStyle(t.dimInk)
            .fixedSize(horizontal: false, vertical: true)
            .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// a tiny tag (radius 3): the only rounded thing besides the page counter
struct Tag: View {
    var text: String
    @Environment(\.theme) var t
    var body: some View {
        Text(text).font(.mono(9, medium: true)).foregroundStyle(t.ink)
            .padding(.horizontal, 5).padding(.vertical, 1)
            .background(RoundedRectangle(cornerRadius: 3).fill(t.rule))
    }
}

struct Rule1: View {
    @Environment(\.theme) var t
    var body: some View { Rectangle().fill(t.rule).frame(height: 1) }
}

// MARK: - meters

/// a thin flat bar
struct Meter: View {
    var value: Double            // 0…1
    var height: CGFloat = 3
    var fill: Color? = nil
    @Environment(\.theme) var t
    var body: some View {
        GeometryReader { g in
            let v = min(1, max(0, value.isFinite ? value : 0))
            ZStack(alignment: .leading) {
                Rectangle().fill(t.rule)
                if v > 0.002 { Rectangle().fill(fill ?? t.ink).frame(width: max(1, (g.size.width * v).rounded())) }
            }
        }
        .frame(height: height)
    }
}

/// progress as a row of small squares
struct Cells: View {
    var value: Double            // 0…1
    var count = 16
    @Environment(\.theme) var t
    var body: some View {
        let v = min(1, max(0, value.isFinite ? value : 0))
        let done = Int((v * Double(count)).rounded(.down))
        HStack(spacing: 3) {
            ForEach(0..<count, id: \.self) { i in
                ZStack {
                    Rectangle().strokeBorder(t.ink, lineWidth: 1)
                    if i < done { Rectangle().fill(t.ink) } else if i == done && v < 1 { Rectangle().fill(Theme.orange) }
                }
                .frame(width: 10, height: 10)
            }
        }
    }
}

/// a square of a kind's colour (legend)
struct Swatch: View {
    var color: Color
    var body: some View { Rectangle().fill(color).frame(width: 9, height: 9) }
}

// MARK: - formatting

enum Fmt {
    static func bytes(_ b: Int64) -> String {
        if b <= 0 { return "0 b" }
        let u = ["b", "kb", "mb", "gb", "tb"]
        var v = Double(b), i = 0
        while v >= 1000 && i < u.count - 1 { v /= 1000; i += 1 }
        return i == 0 ? "\(b) b" : String(format: v >= 100 ? "%.0f %@" : (v >= 10 ? "%.1f %@" : "%.2f %@"), v, u[i])
    }
    static func count(_ n: Int) -> String {
        let f = NumberFormatter(); f.numberStyle = .decimal; f.groupingSeparator = " "
        return f.string(from: NSNumber(value: n)) ?? "\(n)"
    }
    static func date(_ d: Date?) -> String {
        guard let d else { return "—" }
        let f = DateFormatter(); f.dateFormat = "yyyy-MM-dd"
        return f.string(from: d)
    }
    static func ago(_ d: Date?) -> String {
        guard let d else { return "never" }
        let days = Int(-d.timeIntervalSinceNow / 86400)
        if days < 1 { return "today" }
        if days < 60 { return "\(days) d ago" }
        if days < 730 { return "\(days / 30) mo ago" }
        return "\(days / 365) y ago"
    }
    static func tilde(_ p: String) -> String {
        let h = NSHomeDirectory()
        return p.hasPrefix(h) ? "~" + p.dropFirst(h.count) : p
    }
}
