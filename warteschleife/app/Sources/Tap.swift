// Listens in on what is being played, for the meters and pictures: levels, 96 bands, both waveforms.
import Accelerate
import AVFoundation
import MediaToolbox

final class Tap {
    static let N = 2048
    private let lock = NSLock()
    private var left = [Float](repeating: 0, count: N), right = [Float](repeating: 0, count: N), at = 0, rate = 44100.0, fresh = false
    private let fft = vDSP_create_fftsetup(11, FFTRadix(kFFTRadix2))!
    private var window = [Float](repeating: 0, count: N)
    init() { vDSP_hann_window(&window, vDSP_Length(Tap.N), Int32(vDSP_HANN_NORM)) }

    func mix(for item: AVPlayerItem) {
        Task { [weak item, weak self] in
            guard let self, let asset = item?.asset, let track = try? await asset.loadTracks(withMediaType: .audio).first else { return }
            var cb = MTAudioProcessingTapCallbacks(version: kMTAudioProcessingTapCallbacksVersion_0, clientInfo: Unmanaged.passUnretained(self).toOpaque(),
                init: { _, info, out in out.pointee = info }, finalize: nil,
                prepare: { tap, _, f in Tap.of(tap).rate = f.pointee.mSampleRate }, unprepare: nil,
                process: { tap, n, _, list, got, flags in
                    guard MTAudioProcessingTapGetSourceAudio(tap, n, list, flags, nil, got) == noErr else { return }
                    Tap.of(tap).take(UnsafeMutableAudioBufferListPointer(list), got.pointee)
                })
            var tap: MTAudioProcessingTap?
            guard MTAudioProcessingTapCreate(kCFAllocatorDefault, &cb, kMTAudioProcessingTapCreationFlag_PostEffects, &tap) == noErr, let tap else { return }
            let p = AVMutableAudioMixInputParameters(track: track); p.audioTapProcessor = tap
            let m = AVMutableAudioMix(); m.inputParameters = [p]
            await MainActor.run { item?.audioMix = m }
        }
    }
    private static func of(_ t: MTAudioProcessingTap) -> Tap { Unmanaged<Tap>.fromOpaque(MTAudioProcessingTapGetStorage(t)).takeUnretainedValue() }
    private func take(_ b: UnsafeMutableAudioBufferListPointer, _ n: CMItemCount) {
        guard b.count > 0, let l = b[0].mData?.assumingMemoryBound(to: Float.self) else { return }
        let inter = b.count == 1 ? max(1, Int(b[0].mNumberChannels)) : 1
        let r = b.count > 1 ? b[1].mData?.assumingMemoryBound(to: Float.self) ?? l : inter > 1 ? l + 1 : l
        guard lock.try() else { return }                 // the sound never waits for the picture
        defer { lock.unlock() }
        for i in max(0, n - Tap.N)..<max(0, n) { left[at] = l[i * inter]; right[at] = r[i * inter]; at = (at + 1) % Tap.N }
        fresh = n > 0
    }
    func frame() -> [String: Any]? {
        lock.lock()
        guard fresh else { lock.unlock(); return nil }
        fresh = false
        let l = Array(left[at...] + left[..<at]), r = Array(right[at...] + right[..<at]), sr = rate
        lock.unlock()
        func level(_ x: [Float]) -> (Double, Double) {
            var a: Float = 0, b: Float = 0; vDSP_rmsqv(x, 1, &a, vDSP_Length(x.count)); vDSP_maxmgv(x, 1, &b, vDSP_Length(x.count))
            return (max(-60, 20 * log10(Double(a) + 1e-9)), max(-60, 20 * log10(Double(b) + 1e-9)))
        }
        let H = Tap.N / 2
        var m = [Float](repeating: 0, count: Tap.N), re = [Float](repeating: 0, count: H), im = re, mag = re
        for i in 0..<Tap.N { m[i] = (l[i] + r[i]) / 2 * window[i] }
        re.withUnsafeMutableBufferPointer { a in im.withUnsafeMutableBufferPointer { b in
            var s = DSPSplitComplex(realp: a.baseAddress!, imagp: b.baseAddress!)
            m.withUnsafeBytes { vDSP_ctoz($0.bindMemory(to: DSPComplex.self).baseAddress!, 2, &s, 1, vDSP_Length(H)) }
            vDSP_fft_zrip(fft, &s, 1, 11, FFTDirection(FFT_FORWARD)); s.imagp[0] = 0
            vDSP_zvabs(&s, 1, &mag, 1, vDSP_Length(H))
        } }
        let hz = sr / Double(Tap.N)
        let bands: [Int] = (0..<96).map { b in
            let lo = 30 * pow(16000 / 30, Double(b) / 96) / hz, hi = 30 * pow(16000 / 30, Double(b + 1) / 96) / hz
            var v = 0.0
            if hi - lo < 1.5 { let c = min(Double(H - 2), (lo + hi) / 2), k = Int(c); v = Double(mag[k]) * (1 - c + Double(k)) + Double(mag[k + 1]) * (c - Double(k)) }
            else { for k in Int(lo)..<min(H, Int(hi) + 1) { v = max(v, Double(mag[k])) } }
            // 3 dB per octave upwards, so that music fills the picture evenly
            let dB = 20 * log10(v / Double(Tap.N) + 1e-9) + 3 * Double(b) / 96 * log2(16000 / 30.0)
            return max(0, min(255, Int((dB + 66) / 60 * 255)))
        }
        let (a, pa) = level(l), (b, pb) = level(r)
        let w = { (x: [Float]) in (0..<256).map { max(-127, min(127, Int(x[Tap.N - 1024 + $0 * 4] * 127))) } }
        return ["ev": "sound", "l": a, "r": b, "pl": pa, "pr": pb, "bands": bands, "wl": w(l), "wr": w(r)]
    }
}
