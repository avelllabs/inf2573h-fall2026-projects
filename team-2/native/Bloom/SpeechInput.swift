import AVFoundation
import Observation
import Speech
import SwiftUI

/// Voice typing, like the web's mic button: speak and the words appear in the field as you talk.
/// Uses Apple's speech recognition, on the phone itself when it can. It only listens while the button is on.
@Observable
@MainActor
final class SpeechInput {
    private(set) var listening = false
    /// Which field is listening, so only its button shows Stop
    private(set) var field: String?
    private(set) var problem: String?

    private let engine = AVAudioEngine()
    private var request: SFSpeechAudioBufferRecognitionRequest?
    private var task: SFSpeechRecognitionTask?
    private var before = ""

    func start(field: String, current: String, onText: @escaping (String) -> Void) async {
        stop()
        problem = nil
        guard await Self.allowed() else {
            problem = "To speak instead of type, allow Microphone and Speech Recognition for Bloom in Settings."
            return
        }
        guard let recognizer = SFSpeechRecognizer() ?? SFSpeechRecognizer(locale: Locale(identifier: "en-US")),
              recognizer.isAvailable else {
            problem = "Voice typing isn't available right now. Try again in a moment."
            return
        }

        let session = AVAudioSession.sharedInstance()
        do {
            // Play and record, so Garden sounds and Bloom's other sounds keep working
            try session.setCategory(.playAndRecord, mode: .default, options: [.mixWithOthers, .defaultToSpeaker])
            try session.setActive(true)
        } catch {
            problem = "The microphone isn't free right now."
            return
        }

        let request = SFSpeechAudioBufferRecognitionRequest()
        request.shouldReportPartialResults = true
        if recognizer.supportsOnDeviceRecognition { request.requiresOnDeviceRecognition = true }

        let input = engine.inputNode
        input.removeTap(onBus: 0)
        input.installTap(onBus: 0, bufferSize: 1024, format: input.outputFormat(forBus: 0)) { buffer, _ in
            request.append(buffer)
        }
        engine.prepare()
        do { try engine.start() } catch {
            input.removeTap(onBus: 0)
            problem = "The microphone isn't free right now."
            return
        }

        before = current.trimmingCharacters(in: .whitespacesAndNewlines)
        self.request = request
        self.field = field
        listening = true

        task = recognizer.recognitionTask(with: request) { [weak self] result, error in
            let heard = result?.bestTranscription.formattedString
            let finished = (result?.isFinal ?? false) || error != nil
            Task { @MainActor in
                guard let self else { return }
                if let heard, !heard.isEmpty {
                    onText(self.before.isEmpty ? heard : self.before + " " + heard)
                }
                if finished { self.finish() }
            }
        }
    }

    /// Stops listening; the last words still arrive
    func stop() {
        guard listening else { return }
        listening = false
        field = nil
        engine.stop()
        engine.inputNode.removeTap(onBus: 0)
        request?.endAudio()
        restoreAudio()
    }

    private func finish() {
        stop()
        task = nil
        request = nil
    }

    private func restoreAudio() {
        let session = AVAudioSession.sharedInstance()
        try? session.setCategory(.playback, options: [.mixWithOthers])
    }

    private static func allowed() async -> Bool {
        let speech: SFSpeechRecognizerAuthorizationStatus = await withCheckedContinuation { done in
            SFSpeechRecognizer.requestAuthorization { done.resume(returning: $0) }
        }
        guard speech == .authorized else { return false }
        return await AVAudioApplication.requestRecordPermission()
    }
}

/// The round mic button under a text field; it turns into a stop button while it listens
struct MicButton: View {
    let speech: SpeechInput
    let field: String
    @Binding var text: String

    private var on: Bool { speech.listening && speech.field == field }

    var body: some View {
        Button {
            if on { speech.stop() } else {
                Task { await speech.start(field: field, current: text) { text = $0 } }
            }
        } label: {
            Image(systemName: on ? "stop.fill" : "mic.fill")
                .font(.body.weight(.semibold))
                .frame(width: 30, height: 30)
                .symbolEffect(.pulse, isActive: on)
        }
        .buttonStyle(.bordered)
        .buttonBorderShape(.circle)
        .tint(on ? Color.due : Color.cobalt)
        .accessibilityLabel(on ? "Stop voice typing" : "Type by voice")
        .sensoryFeedback(.selection, trigger: on)
        .fixedSize()
    }
}

/// What voice typing is doing, on its own line under the field: listening, or why it can't
struct MicStatus: View {
    let speech: SpeechInput
    let field: String

    var body: some View {
        if speech.listening && speech.field == field {
            Label("Listening… tap the button again to stop.", systemImage: "waveform")
                .font(.footnote).foregroundStyle(Color.muted)
        } else if let problem = speech.problem {
            Text(problem).font(.footnote).foregroundStyle(Color.due)
        }
    }
}
