import AVFoundation
import Observation

/// Garden sounds: a hush of wind far off (noise through two gentle low-pass filters, swelling about every
/// 25 seconds) and now and then a soft bell note from a low five-note scale, with a little echo, so it never
/// settles into a loop you start to notice. Calmer and lower than the web's first version. It always starts
/// off and only plays when switched on.
@Observable
@MainActor
final class SoundEngine {
    static let shared = SoundEngine()

    private(set) var ambientOn = false
    @ObservationIgnored private var engine: AVAudioEngine?
    @ObservationIgnored private var synth: AmbientSynth?
    @ObservationIgnored private var notes: Task<Void, Never>?

    /// A low pentatonic scale (C4, D4, E4, G4, A4), softer than the web's C5 scale
    private static let scale: [Double] = [261.63, 293.66, 329.63, 392.0, 440.0]

    func setAmbient(_ on: Bool) {
        on ? start() : stop()
    }

    private func start() {
        guard !ambientOn else { return }
        let session = AVAudioSession.sharedInstance()
        try? session.setCategory(.playback, options: [.mixWithOthers])
        try? session.setActive(true)

        let engine = AVAudioEngine()
        let rate = engine.outputNode.outputFormat(forBus: 0).sampleRate
        let sampleRate = rate > 0 ? rate : 44_100
        let synth = AmbientSynth(sampleRate: sampleRate)
        let source = AVAudioSourceNode { _, _, frameCount, buffers -> OSStatus in
            synth.render(frames: Int(frameCount), into: buffers)
            return noErr
        }
        guard let format = AVAudioFormat(standardFormatWithSampleRate: sampleRate, channels: 1) else { return }
        engine.attach(source)
        engine.connect(source, to: engine.mainMixerNode, format: format)
        do { try engine.start() } catch { return }

        self.engine = engine
        self.synth = synth
        ambientOn = true

        // A first note after 4 seconds, then one every 7 to 15 seconds
        notes = Task { [weak synth] in
            try? await Task.sleep(for: .seconds(4))
            while !Task.isCancelled {
                synth?.play(Self.scale.randomElement() ?? 329.63)
                try? await Task.sleep(for: .seconds(Double.random(in: 7...15)))
            }
        }
    }

    private func stop() {
        guard ambientOn else { return }
        notes?.cancel()
        notes = nil
        engine?.stop()
        engine = nil
        synth = nil
        ambientOn = false
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }
}

/// The sound itself, made sample by sample on the audio thread
private final class AmbientSynth: @unchecked Sendable {
    private let sampleRate: Double
    private var seed: UInt32 = 0x9E3779B9
    // Two low-pass stages make the wind a soft hush rather than a hiss
    private var lowPass1: Float = 0
    private var lowPass2: Float = 0
    private let lowPassAmount: Float
    private var breezePhase: Double = 0
    private var notePhase: Double = 0
    private var noteFrequency: Double = 0
    private var noteAge: Double = -1
    private var pending: Double = 0
    // A short echo, so a note rings out softly instead of stopping
    private var echo: [Float]
    private var echoIndex = 0
    // Fades the whole thing in over a few seconds when it starts
    private var age: Double = 0

    init(sampleRate: Double) {
        self.sampleRate = sampleRate
        lowPassAmount = Float(1 - exp(-2 * Double.pi * 240 / sampleRate))
        echo = Array(repeating: 0, count: Int(sampleRate * 0.42))
    }

    /// Called from the main actor; picked up at the start of the next audio buffer
    func play(_ frequency: Double) { pending = frequency }

    func render(frames: Int, into list: UnsafeMutablePointer<AudioBufferList>) {
        if pending > 0 {
            noteFrequency = pending
            pending = 0
            noteAge = 0
            notePhase = 0
        }
        let buffers = UnsafeMutableAudioBufferListPointer(list)
        let dt = 1 / sampleRate
        for frame in 0..<frames {
            age += dt
            let fadeIn = Float(min(1, age / 4))

            // Wind: white noise through two low-pass filters, swelling and easing every 25 seconds or so
            seed = seed &* 1_664_525 &+ 1_013_904_223
            let white = Float(Int32(bitPattern: seed)) / Float(Int32.max)
            lowPass1 += lowPassAmount * (white - lowPass1)
            lowPass2 += lowPassAmount * (lowPass1 - lowPass2)
            breezePhase += 0.04 * dt
            let breeze = Float(0.6 + 0.4 * sin(2 * Double.pi * breezePhase))
            var sample = lowPass2 * 0.5 * breeze

            // A bell-like note: a sine with a quiet octave above, a slow 0.8 s rise and a long 6 s fade
            var note: Float = 0
            if noteAge >= 0 {
                let envelope = noteAge < 0.8 ? noteAge / 0.8 : exp(-(noteAge - 0.8) * 0.9)
                notePhase += noteFrequency * dt
                let tone = sin(2 * Double.pi * notePhase) + 0.18 * sin(4 * Double.pi * notePhase)
                note = Float(tone * envelope * 0.028)
                noteAge += dt
                if noteAge > 6.5 { noteAge = -1 }
            }
            let echoed = echo[echoIndex]
            echo[echoIndex] = note + echoed * 0.35
            echoIndex = (echoIndex + 1) % echo.count
            sample += note + echoed * 0.5

            sample *= fadeIn
            for buffer in buffers {
                buffer.mData?.assumingMemoryBound(to: Float.self)[frame] = sample
            }
        }
    }
}
