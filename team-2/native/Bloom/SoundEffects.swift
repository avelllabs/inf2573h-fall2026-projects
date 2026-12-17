import AVFoundation

/// Bloom's sound effects, ported from the web's lib/sound.ts: each one is a few soft tones, synthesised here so
/// there are no audio files to ship. They follow Settings → Sound effects (settings.soundOff, shared with the web)
/// and respect the ring/silent switch.
@MainActor
enum SoundEffects {
    enum Name { case plant, water, step, cheer, bloom }

    private struct Tone {
        var from: Double
        var to: Double? = nil
        var at: Double = 0
        var length: Double
        var volume: Double
        var triangle = false
        var attack = 0.012
    }

    /// The same recipes as the web
    private static func tones(_ name: Name) -> [Tone] {
        switch name {
        // A soft thud as the seed goes in, then a small lift
        case .plant: return [Tone(from: 190, to: 95, length: 0.2, volume: 0.16),
                             Tone(from: 520, to: 780, at: 0.13, length: 0.14, volume: 0.05)]
        // Two water drops
        case .water: return [Tone(from: 460, to: 1150, length: 0.09, volume: 0.1),
                             Tone(from: 620, to: 1500, at: 0.12, length: 0.08, volume: 0.07)]
        // A pencil tap as a new step goes on the list
        case .step: return [Tone(from: 880, to: 660, length: 0.07, volume: 0.05),
                            Tone(from: 1175, at: 0.05, length: 0.06, volume: 0.03)]
        // A slow swell as the plant rises, then a chime timed to the flower opening (at about 0.6 s)
        case .bloom: return [Tone(from: 196, to: 392, length: 0.85, volume: 0.05, attack: 0.5),
                             Tone(from: 523.25, at: 0.62, length: 1, volume: 0.09, triangle: true),
                             Tone(from: 659.25, at: 0.75, length: 1, volume: 0.08, triangle: true),
                             Tone(from: 783.99, at: 0.88, length: 1.1, volume: 0.08, triangle: true),
                             Tone(from: 1046.5, at: 1.02, length: 1.5, volume: 0.07, triangle: true),
                             Tone(from: 1567.98, at: 1.18, length: 1.3, volume: 0.03)]
        // Two bright notes for cheering a friend on
        case .cheer: return [Tone(from: 784, length: 0.16, volume: 0.06, triangle: true),
                             Tone(from: 1175, at: 0.09, length: 0.24, volume: 0.06, triangle: true)]
        }
    }

    private static let sampleRate = 44_100.0
    private static var engine: AVAudioEngine?
    private static var player: AVAudioPlayerNode?
    private static var cache: [Name: AVAudioPCMBuffer] = [:]

    /// Plays a sound unless sound effects are turned off
    static func play(_ name: Name, enabled: Bool) {
        guard enabled, let buffer = buffer(name), let player = ready() else { return }
        player.scheduleBuffer(buffer, at: nil, options: .interrupts)
        if !player.isPlaying { player.play() }
    }

    private static func ready() -> AVAudioPlayerNode? {
        let session = AVAudioSession.sharedInstance()
        // Garden sounds may already have the session for playback; otherwise these are quiet UI sounds
        if session.category != .playback && session.category != .playAndRecord {
            try? session.setCategory(.ambient, options: [.mixWithOthers])
        }
        try? session.setActive(true)
        if let engine, engine.isRunning, let player { return player }
        let engine = AVAudioEngine()
        let player = AVAudioPlayerNode()
        guard let format = AVAudioFormat(standardFormatWithSampleRate: sampleRate, channels: 1) else { return nil }
        engine.attach(player)
        engine.connect(player, to: engine.mainMixerNode, format: format)
        do { try engine.start() } catch { return nil }
        self.engine = engine
        self.player = player
        return player
    }

    /// Renders the tones once: each glides exponentially from one pitch to the next and fades in and out smoothly
    private static func buffer(_ name: Name) -> AVAudioPCMBuffer? {
        if let cached = cache[name] { return cached }
        let tones = tones(name)
        let seconds = (tones.map { $0.at + $0.length }.max() ?? 0) + 0.05
        let frames = AVAudioFrameCount(seconds * sampleRate)
        guard let format = AVAudioFormat(standardFormatWithSampleRate: sampleRate, channels: 1),
              let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: frames),
              let data = buffer.floatChannelData?[0] else { return nil }
        buffer.frameLength = frames
        for i in 0..<Int(frames) { data[i] = 0 }
        for tone in tones {
            var phase = 0.0
            let start = Int(tone.at * sampleRate)
            let count = Int((tone.length + 0.02) * sampleRate)
            for n in 0..<count where start + n < Int(frames) {
                let t = Double(n) / sampleRate
                let progress = min(1, t / tone.length)
                let frequency = tone.to.map { tone.from * pow($0 / tone.from, progress) } ?? tone.from
                phase += frequency / sampleRate
                let wave = tone.triangle ? 2 * abs(2 * (phase - floor(phase + 0.5))) - 1 : sin(2 * .pi * phase)
                // 0.0001 → volume over the attack, then down to 0.0001 by the end, as Web Audio's exponential ramps
                let envelope = t < tone.attack
                    ? 0.0001 * pow(tone.volume / 0.0001, t / tone.attack)
                    : tone.volume * pow(0.0001 / tone.volume, min(1, (t - tone.attack) / max(0.001, tone.length - tone.attack)))
                data[start + n] += Float(wave * envelope)
            }
        }
        cache[name] = buffer
        return buffer
    }
}
