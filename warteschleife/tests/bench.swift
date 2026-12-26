// how often the listening agrees with tempos already written in the library (read only)
// first N songs (default 400) are for tuning, songs N..<1000 are held out: don't tune on them
import Foundation
@main struct Bench { static func main() throws {
    var s = try Library.read().songs.filter { $0.bpm >= 60 && $0.bpm <= 200 }
    s.sort { $0.id < $1.id }
    let cut = min(s.count, Int(CommandLine.arguments.dropFirst().first ?? "400")!); s = Array(s.prefix(max(cut, 1000)))
    var heard = [Heard?](repeating: nil, count: s.count); let lock = NSLock(); let t0 = Date()
    DispatchQueue.concurrentPerform(iterations: s.count) { i in
        let h = autoreleasepool { Tempo.listen(s[i].path) }
        lock.lock(); heard[i] = h; lock.unlock()
    }
    print("secs \(String(format: "%.1f", Date().timeIntervalSince(t0))) for \(s.count)")
    func report(_ name: String, _ range: Range<Int>, _ floor: Double, misses: Bool) {
        var n = 0, ok = 0, oct = 0, bad = 0, none = 0; var miss: [String] = []
        for i in range {
            let t = Double(s[i].bpm), h = heard[i]
            if floor > 0 && (h?.sure ?? 0) < floor { continue }
            n += 1
            guard let h, h.bpm > 0 else { none += 1; continue }
            let near = { (r: Double) in abs(h.bpm * r / t - 1) < 0.015 }
            if near(1) { ok += 1 } else if near(2) || near(0.5) { oct += 1 } else { bad += 1; if miss.count < 14 { miss.append("\(t)->\(h.bpm) \(String(format: "%.2f", h.sure)) \(s[i].genre.prefix(30))") } }
        }
        print("\(name) sure>=\(floor): n \(n) same \(ok) (\(String(format: "%.1f", 100 * Double(ok) / Double(max(1, n))))%) octave \(oct) other \(bad) unreadable \(none)")
        if misses { miss.forEach { print("  " + $0) } }
    }
    for (name, r) in [("tuned", 0..<cut), ("held", cut..<s.count)] {
        report(name, r, 0, misses: false); report(name, r, 0.12, misses: name == "tuned")
    }
} }
