import AVFoundation
import BloomCore
import Observation
import Speech

/// Records a voice memo, like the web's Recorder: the sound goes into an M4A file (which browsers play too) and,
/// while it records, speech recognition writes a transcript that becomes the memo's note. Up to 10 minutes.
/// If speech recognition isn't allowed, the memo still records; it just has no transcript.
@Observable
@MainActor
final class MemoRecorder {
    enum Phase: Equatable { case idle, recording, done }

    private(set) var phase: Phase = .idle
    private(set) var elapsed: Double = 0
    var transcript = ""
    private(set) var problem: String?
    private(set) var file: URL?

    private let engine = AVAudioEngine()
    private var request: SFSpeechAudioBufferRecognitionRequest?
    private var task: SFSpeechRecognitionTask?
    private var timer: Timer?
    private var audioFile: AVAudioFile?
    private var startedAt = Date.now

    func start() async {
        problem = nil
        guard await AVAudioApplication.requestRecordPermission() else {
            problem = "To record a memo, allow Microphone for Bloom in Settings."
            return
        }
        let speechAllowed: Bool = await withCheckedContinuation { done in
            SFSpeechRecognizer.requestAuthorization { done.resume(returning: $0 == .authorized) }
        }

        let session = AVAudioSession.sharedInstance()
        do {
            try session.setCategory(.playAndRecord, mode: .default, options: [.mixWithOthers, .defaultToSpeaker])
            try session.setActive(true)
        } catch {
            problem = "The microphone isn't free right now."
            return
        }

        let input = engine.inputNode
        let format = input.outputFormat(forBus: 0)
        let url = FileManager.default.temporaryDirectory.appending(path: "\(UUID().uuidString).m4a")
        let settings: [String: Any] = [
            AVFormatIDKey: kAudioFormatMPEG4AAC,
            AVSampleRateKey: format.sampleRate,
            AVNumberOfChannelsKey: format.channelCount,
            AVEncoderAudioQualityKey: AVAudioQuality.high.rawValue,
        ]
        let audioFile: AVAudioFile
        do {
            audioFile = try AVAudioFile(forWriting: url, settings: settings, commonFormat: format.commonFormat, interleaved: format.isInterleaved)
        } catch {
            problem = "The memo couldn't start. Please try again."
            return
        }

        var request: SFSpeechAudioBufferRecognitionRequest?
        if speechAllowed, let recognizer = SFSpeechRecognizer() ?? SFSpeechRecognizer(locale: Locale(identifier: "en-US")),
           recognizer.isAvailable {
            let r = SFSpeechAudioBufferRecognitionRequest()
            r.shouldReportPartialResults = true
            if recognizer.supportsOnDeviceRecognition { r.requiresOnDeviceRecognition = true }
            request = r
            task = recognizer.recognitionTask(with: r) { [weak self] result, _ in
                guard let heard = result?.bestTranscription.formattedString, !heard.isEmpty else { return }
                Task { @MainActor in self?.transcript = heard }
            }
        }

        input.removeTap(onBus: 0)
        input.installTap(onBus: 0, bufferSize: 2048, format: format) { buffer, _ in
            try? audioFile.write(from: buffer)
            request?.append(buffer)
        }
        engine.prepare()
        do { try engine.start() } catch {
            input.removeTap(onBus: 0)
            problem = "The microphone isn't free right now."
            return
        }

        self.audioFile = audioFile
        self.request = request
        file = url
        transcript = ""
        elapsed = 0
        startedAt = .now
        phase = .recording
        timer = Timer.scheduledTimer(withTimeInterval: 0.25, repeats: true) { [weak self] _ in
            Task { @MainActor in
                guard let self, self.phase == .recording else { return }
                self.elapsed = Date.now.timeIntervalSince(self.startedAt)
                if self.elapsed >= MaterialLimits.maxRecordSeconds { self.stop() }
            }
        }
    }

    func stop() {
        guard phase == .recording else { return }
        timer?.invalidate()
        timer = nil
        engine.stop()
        engine.inputNode.removeTap(onBus: 0)
        request?.endAudio()
        request = nil
        // Letting go of the file finishes writing it
        audioFile = nil
        elapsed = Date.now.timeIntervalSince(startedAt)
        phase = .done
        try? AVAudioSession.sharedInstance().setCategory(.playback, options: [.mixWithOthers])
    }

    /// Throws the recording away, for "Record again" or closing without saving
    func discard() {
        stop()
        task?.cancel()
        task = nil
        if let file { try? FileManager.default.removeItem(at: file) }
        file = nil
        transcript = ""
        elapsed = 0
        phase = .idle
    }

    /// Hands the finished file over (it's no longer this recorder's to delete)
    func takeFile() -> URL? {
        defer { file = nil; task?.cancel(); task = nil }
        return file
    }
}
