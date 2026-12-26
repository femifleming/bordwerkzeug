// Listens to a minute and a bit from the middle of a file: tempo, how sure that is, loudness, brightness.
import Accelerate
import AVFoundation

struct Heard { let bpm: Double, sure: Double, energy: Double, bright: Double }

enum Tempo {
    // how much each clue counts when choosing between candidate tempos: logistic ranking fitted on 400 tagged songs.
    // per band (all, low, high): 8 beats, 4 bars, half beats, spectrum at 1x 2x 4x the tempo
    private static let bandW: [[Double]] = [[4.84, 0.12, 2.62, 3.45, 4.74, 0.53], [1.5, -0.22, 3.8, 5.82, -0.96, -1.14], [3.71, 0.15, 0.6, 0.77, 1.39, 0.78]]
    // quarter beats, third beats, spectrum at 1/2, 1/4, 3/2, 3x the tempo, log tempo and its square
    private static let extraW: [Double] = [1.68, -1.66, -0.09, -10.72, 2.68, 0.17, -0.82, -3.94]

    static func listen(_ path: String) -> Heard? {
        guard let file = try? AVAudioFile(forReading: URL(fileURLWithPath: path)) else { return nil }
        let fmt = file.processingFormat, sr = fmt.sampleRate, total = file.length
        guard total > Int64(sr * 4) else { return nil }
        let want = min(total, Int64(sr * 75))
        file.framePosition = max(0, min(total - want, Int64(Double(total) * 0.35)))
        guard let buf = AVAudioPCMBuffer(pcmFormat: fmt, frameCapacity: 65536) else { return nil }
        var x: [Float] = []; x.reserveCapacity(Int(want))
        while x.count < Int(want) {
            buf.frameLength = 0
            guard (try? file.read(into: buf)) != nil, buf.frameLength > 0, let ch = buf.floatChannelData else { break }
            let n = Int(buf.frameLength); var mono = [Float](repeating: 0, count: n)
            for c in 0..<Int(fmt.channelCount) { vDSP_vadd(mono, 1, ch[c], 1, &mono, 1, vDSP_Length(n)) }
            var g = 1 / Float(fmt.channelCount); vDSP_vsmul(mono, 1, &g, &mono, 1, vDSP_Length(n))
            x += mono
        }
        return analyse(x, sr)
    }

    static func analyse(_ x: [Float], _ sr: Double) -> Heard? {
        let N = 1024, H = N / 2, hop = Int(sr / 100), frames = (x.count - N) / hop
        guard frames > 300, let fft = vDSP_create_fftsetup(18, FFTRadix(kFFTRadix2)) else { return nil }
        defer { vDSP_destroy_fftsetup(fft) }
        let fps = sr / Double(hop)
        var win = [Float](repeating: 0, count: N); vDSP_hann_window(&win, vDSP_Length(N), Int32(vDSP_HANN_NORM))
        let hz = sr / Double(N), B = 24
        let edge = (0...B).map { b in max(1, min(H - 1, Int(30 * pow(14000 / 30, Double(b) / Double(B)) / hz) + b / 3)) }
        var re = [Float](repeating: 0, count: H), im = re, mag = re, tmp = [Float](repeating: 0, count: N)
        var last = [Float](repeating: 0, count: B), flux = [Float](repeating: 0, count: frames)
        var low = flux, high = flux
        var rms: Float = 0, centre = 0.0, weight = 0.0
        vDSP_rmsqv(x, 1, &rms, vDSP_Length(x.count))
        guard rms > 1e-5 else { return nil }
        for f in 0..<frames {
            x.withUnsafeBufferPointer { vDSP_vmul($0.baseAddress! + f * hop, 1, win, 1, &tmp, 1, vDSP_Length(N)) }
            re.withUnsafeMutableBufferPointer { r in im.withUnsafeMutableBufferPointer { i in
                var s = DSPSplitComplex(realp: r.baseAddress!, imagp: i.baseAddress!)
                tmp.withUnsafeBytes { vDSP_ctoz($0.bindMemory(to: DSPComplex.self).baseAddress!, 2, &s, 1, vDSP_Length(H)) }
                vDSP_fft_zrip(fft, &s, 1, 10, FFTDirection(FFT_FORWARD))
                s.imagp[0] = 0
                vDSP_zvabs(&s, 1, &mag, 1, vDSP_Length(H))
            } }
            var up: Float = 0, upLow: Float = 0, upHigh: Float = 0
            for b in 0..<B {
                let lo = edge[b], hi = max(edge[b + 1], lo + 1); var s: Float = 0
                for k in lo..<hi { s += mag[k] }
                let l = log(1 + 4 * s / (rms * Float(hi - lo).squareRoot()))
                if f > 0 {
                    let d = max(0, l - last[b]); up += d
                    if b < 7 { upLow += d } else if b >= 18 { upHigh += d }  // under 200 Hz, over 3 kHz
                }
                last[b] = l
            }
            flux[f] = up; low[f] = upLow; high[f] = upHigh
            if f % 8 == 0 { for k in 1..<H { let m = Double(mag[k]); centre += m * Double(k) * hz; weight += m } }
        }
        let maxLag = min(frames / 2, Int(fps * 20)), big = 1 << 18
        // per band: autocorrelation and spectrum of what stands out against its own half second
        func pattern(_ flux: [Float]) -> (ac: [Float], spec: [Float], power: Float) {
            var o = [Float](repeating: 0, count: frames), run: Float = 0; let r = Int(fps * 0.25)
            for f in 0..<min(r, frames) { run += flux[f] }
            for f in 0..<frames {
                if f + r < frames { run += flux[f + r] }
                if f - r - 1 >= 0 { run -= flux[f - r - 1] }
                o[f] = max(0, flux[f] - run / Float(min(frames, f + r + 1) - max(0, f - r)))
            }
            var mean: Float = 0; vDSP_meanv(o, 1, &mean, vDSP_Length(frames)); var neg = -mean; vDSP_vsadd(o, 1, &neg, &o, 1, vDSP_Length(frames))
            var ac = [Float](repeating: 0, count: maxLag + 2)
            for lag in 0..<(maxLag + 2) {
                o.withUnsafeBufferPointer { p in vDSP_dotpr(p.baseAddress!, 1, p.baseAddress! + lag, 1, &ac[lag], vDSP_Length(frames - lag)) }
                ac[lag] /= Float(frames - lag)
            }
            let power = ac[0]; var norm = 1 / (power + 1e-12); vDSP_vsmul(ac, 1, &norm, &ac, 1, vDSP_Length(ac.count))
            var sum: Float = 0; vDSP_svemg(o, 1, &sum, vDSP_Length(frames))
            var r2 = [Float](repeating: 0, count: big / 2), i2 = r2, spec = r2
            for f in 0..<min(frames, big) { if f % 2 == 0 { r2[f / 2] = o[f] } else { i2[f / 2] = o[f] } }
            r2.withUnsafeMutableBufferPointer { r in i2.withUnsafeMutableBufferPointer { i in
                var s = DSPSplitComplex(realp: r.baseAddress!, imagp: i.baseAddress!)
                vDSP_fft_zrip(fft, &s, 1, 18, FFTDirection(FFT_FORWARD))
                s.imagp[0] = 0
                vDSP_zvabs(&s, 1, &spec, 1, vDSP_Length(big / 2))
            } }
            var g = 0.5 / (sum + 1e-9); vDSP_vsmul(spec, 1, &g, &spec, 1, vDSP_Length(spec.count))
            return (ac, spec, power)
        }
        let bands = [flux, low, high].map(pattern), all = bands[0]
        let bright = weight > 0 ? centre / weight : 0, energy = 20 * log10(Double(rms))
        let beatless = Heard(bpm: 0, sure: 0, energy: energy, bright: bright)
        guard all.power > 0 else { return beatless }
        func at(_ a: [Float], _ l: Double) -> Double { let i = Int(l); return Double(a[i]) + (l - Double(i)) * Double(a[i + 1] - a[i]) }
        // mean correlation at whole multiples of the period, shifted back by `off` of a period
        func comb(_ ac: [Float], _ bpm: Double, _ beats: Int, _ off: Double = 0) -> Double {
            let p = 60 * fps / bpm; var s = 0.0, n = 0
            for k in 1...beats {
                let l = (Double(k) - off) * p
                if k > 1 && l > Double(maxLag) { break }
                s += at(ac, min(l, Double(maxLag))); n += 1
            }
            return s / Double(n)
        }
        func tone(_ spec: [Float], _ bpm: Double) -> Double { at(spec, bpm / 60 * Double(big) / fps) }

        // candidates: the strongest peaks, and their halves, doubles, thirds
        let grid = Array(stride(from: 50.0, to: 230, by: 0.25))
        let plain = grid.map { b -> Double in let off = log2(b / 124) / 0.9; return max(0, comb(all.ac, b, 8)) * exp(-0.5 * off * off) }
        let toned = grid.indices.map { plain[$0] * (tone(all.spec, grid[$0]) + tone(all.spec, 2 * grid[$0])) }
        var found: [Double] = []
        for curve in [plain, toned] {
            let peaks = (1..<grid.count - 1).filter { curve[$0] >= curve[$0 - 1] && curve[$0] > curve[$0 + 1] }.sorted { curve[$0] > curve[$1] }
            for i in peaks.prefix(6) {
                for r in [1, 2, 0.5, 1.5, 2.0 / 3, 4.0 / 3, 0.75] {
                    var x = grid[i] * r
                    guard x >= 60, x <= 200 else { continue }
                    var top = -Double.infinity; let from = x * 0.985
                    for j in 0...30 { let b = from * (1 + Double(j) * 0.001015); let s = comb(all.ac, b, 16); if s > top { top = s; x = b } }
                    if found.allSatisfy({ abs(x / $0 - 1) > 0.02 }) { found.append(x) }
                }
            }
        }
        func score(_ b: Double) -> Double {
            var s = 0.0
            for (band, w) in zip(bands, bandW) {
                let clues = [comb(band.ac, b, 8), comb(band.ac, b / 4, 4), comb(band.ac, b, 8, 0.5), tone(band.spec, b), tone(band.spec, 2 * b), tone(band.spec, 4 * b)]
                for (c, k) in zip(clues, w) { s += c * k }
            }
            let l = log2(b / 124)
            let clues = [(comb(all.ac, b, 8, 0.25) + comb(all.ac, b, 8, 0.75)) / 2, (comb(all.ac, b, 8, 1.0 / 3) + comb(all.ac, b, 8, 2.0 / 3)) / 2,
                         tone(all.spec, b / 2), tone(all.spec, b / 4), tone(all.spec, 1.5 * b), tone(all.spec, 3 * b), l, l * l]
            for (c, k) in zip(clues, extraW) { s += c * k }
            return s
        }
        guard let best = found.map({ (bpm: $0, score: score($0)) }).max(by: { $0.score < $1.score })?.bpm else { return beatless }
        let sure = comb(all.ac, best, 8)
        var fine = best, top = -Double.infinity
        for b in stride(from: best * 0.99, through: best * 1.01, by: 0.02) { let s = comb(all.ac, b, 32); if s > top { top = s; fine = b } }
        if abs(fine - fine.rounded()) < 0.08 { fine = fine.rounded() }
        return Heard(bpm: (fine * 100).rounded() / 100, sure: sure, energy: energy, bright: bright)
    }
}
