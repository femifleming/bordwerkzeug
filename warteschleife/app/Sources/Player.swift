// Plays files. The page decides what comes next and tells the player ahead of time, so songs follow without a hole.
import AVFoundation
import MediaPlayer

final class Player: NSObject {
    var emit: ([String: Any]) -> Void = { _ in }
    var find: (String) -> Song? = { _ in nil }
    private let q = AVQueuePlayer()
    let tap = Tap()
    private var clock: Timer?
    private var ids: [ObjectIdentifier: String] = [:]
    private var watch: [NSKeyValueObservation] = []
    private var level: Float = 1
    private let mute = ProcessInfo.processInfo.environment["WARTE_MUTE"] != nil
    private(set) var current = ""

    override init() {
        super.init()
        q.actionAtItemEnd = .advance
        q.volume = mute ? 0 : 1
        q.addPeriodicTimeObserver(forInterval: CMTime(value: 1, timescale: 4), queue: .main) { [weak self] t in
            guard let self, !self.current.isEmpty else { return }
            self.emit(["ev": "time", "t": t.seconds.isFinite ? t.seconds : 0])
        }
        watch.append(q.observe(\.currentItem) { [weak self] _, _ in DispatchQueue.main.async { self?.changed() } })
        watch.append(q.observe(\.timeControlStatus) { [weak self] _, _ in DispatchQueue.main.async { self?.state() } })
        NotificationCenter.default.addObserver(forName: .AVPlayerItemFailedToPlayToEndTime, object: nil, queue: .main) { [weak self] _ in self?.failed() }
        let c = MPRemoteCommandCenter.shared()
        func on(_ cmd: MPRemoteCommand, _ name: String) { cmd.addTarget { [weak self] _ in self?.emit(["ev": "cmd", "name": name]); return .success } }
        on(c.playCommand, "play"); on(c.pauseCommand, "pause"); on(c.togglePlayPauseCommand, "toggle")
        on(c.nextTrackCommand, "next"); on(c.previousTrackCommand, "prev")
        c.changePlaybackPositionCommand.addTarget { [weak self] e in
            if let e = e as? MPChangePlaybackPositionCommandEvent { self?.seek(e.positionTime) }
            return .success
        }
    }
    private func item(_ id: String) -> AVPlayerItem? {
        guard let s = find(id), FileManager.default.fileExists(atPath: s.path) else { return nil }
        let i = AVPlayerItem(url: URL(fileURLWithPath: s.path)); ids[ObjectIdentifier(i)] = id
        tap.mix(for: i)
        return i
    }
    func play(_ id: String, at t: Double, paused: Bool) -> Bool {
        guard let i = item(id) else { return false }
        current = ""                       // so that emptying the queue is not taken for its end
        q.pause(); q.removeAllItems(); ids = [ObjectIdentifier(i): id]
        current = id
        q.insert(i, after: nil)
        if t > 0 { q.seek(to: CMTime(seconds: t, preferredTimescale: 600)) }
        if !paused { q.play() }
        info(); return true
    }
    func next(_ id: String) {
        for i in q.items().dropFirst() { q.remove(i); ids[ObjectIdentifier(i)] = nil }
        if !id.isEmpty, let i = item(id) { q.insert(i, after: q.items().last) }
    }
    /// 40 pictures of the sound a second, only while something on the page shows them
    func watch(_ on: Bool) {
        clock?.invalidate(); clock = nil
        guard on else { return }
        let t = Timer(timeInterval: 1 / 40, repeats: true) { [weak self] _ in
            guard let self, self.q.timeControlStatus == .playing, let f = self.tap.frame() else { return }
            self.emit(f)
        }
        RunLoop.main.add(t, forMode: .common); clock = t
    }
    func resume() { q.play() }
    func pause() { q.pause() }
    func stop() { current = ""; q.pause(); q.removeAllItems(); info() }
    func volume(_ v: Double) { level = Float(max(0, min(1, v))); q.volume = mute ? 0 : level * level }
    func seek(_ t: Double) { q.seek(to: CMTime(seconds: max(0, t), preferredTimescale: 600), toleranceBefore: .zero, toleranceAfter: .zero) { [weak self] _ in DispatchQueue.main.async { self?.info() } } }

    private func changed() {
        guard !current.isEmpty else { return }
        guard let i = q.currentItem, let id = ids[ObjectIdentifier(i)] else {
            if q.items().isEmpty { current = ""; emit(["ev": "end"]); info() }
            return
        }
        if id != current { current = id; emit(["ev": "song", "id": id]); info() }
        // the same song twice in a row (repeat one) is also a new start
        else if i.currentTime().seconds < 0.5 { emit(["ev": "again", "id": id]) }
        watch.removeAll { $0 === itemWatch }
        itemWatch = i.observe(\.status) { [weak self] i, _ in if i.status == .failed { DispatchQueue.main.async { self?.failed() } } }
    }
    private var itemWatch: NSKeyValueObservation?
    private func failed() { emit(["ev": "fail", "id": current]) }
    private func state() { emit(["ev": "state", "playing": q.timeControlStatus != .paused]); info() }
    private func info() {
        let c = MPNowPlayingInfoCenter.default()
        guard let s = find(current) else { c.nowPlayingInfo = nil; c.playbackState = .stopped; return }
        c.nowPlayingInfo = [MPMediaItemPropertyTitle: s.title, MPMediaItemPropertyArtist: s.artist, MPMediaItemPropertyAlbumTitle: s.album,
                            MPMediaItemPropertyPlaybackDuration: Double(s.ms) / 1000, MPNowPlayingInfoPropertyElapsedPlaybackTime: max(0, q.currentTime().seconds.isFinite ? q.currentTime().seconds : 0),
                            MPNowPlayingInfoPropertyPlaybackRate: q.rate]
        c.playbackState = q.timeControlStatus == .paused ? .paused : .playing
    }
}
