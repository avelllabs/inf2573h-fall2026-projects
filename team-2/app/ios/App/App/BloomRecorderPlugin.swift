import Foundation
import AVFoundation
import Capacitor

// Voice memos recorded with the iPhone's own recorder (AAC in an .m4a file). Asks for the microphone
// the first time someone taps Start recording. A phone call, Siri or an alarm ends the recording and
// keeps what was said so far; the page is told with an "interrupted" event and then calls stop().
@objc(BloomRecorderPlugin)
public class BloomRecorderPlugin: CAPPlugin, CAPBridgedPlugin, AVAudioRecorderDelegate {
    public let identifier = "BloomRecorderPlugin"
    public let jsName = "BloomRecorder"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "cancel", returnType: CAPPluginReturnPromise)
    ]

    private var recorder: AVAudioRecorder?
    private var fileURL: URL?
    private var duration: TimeInterval = 0
    private var observer: NSObjectProtocol?

    // Memos are capped well under Bloom's 25 MB audio limit (AAC mono is about 0.5 MB a minute)
    private let maxSeconds: TimeInterval = 30 * 60

    @objc func start(_ call: CAPPluginCall) {
        requestMicrophone { granted in
            guard granted else {
                call.reject("Microphone access denied", "denied")
                return
            }
            DispatchQueue.main.async { self.begin(call) }
        }
    }

    private func requestMicrophone(_ done: @escaping (Bool) -> Void) {
        if #available(iOS 17.0, *) {
            AVAudioApplication.requestRecordPermission(completionHandler: done)
        } else {
            AVAudioSession.sharedInstance().requestRecordPermission(done)
        }
    }

    private func begin(_ call: CAPPluginCall) {
        discard()
        let session = AVAudioSession.sharedInstance()
        let url = FileManager.default.temporaryDirectory.appendingPathComponent("bloom-memo-\(UUID().uuidString).m4a")
        let settings: [String: Any] = [
            AVFormatIDKey: Int(kAudioFormatMPEG4AAC),
            AVSampleRateKey: 44_100,
            AVNumberOfChannelsKey: 1,
            AVEncoderAudioQualityKey: AVAudioQuality.high.rawValue
        ]
        do {
            try session.setCategory(.playAndRecord, mode: .spokenAudio, options: [.defaultToSpeaker, .allowBluetoothHFP])
            try session.setActive(true)
            let recorder = try AVAudioRecorder(url: url, settings: settings)
            recorder.delegate = self
            guard recorder.record(forDuration: maxSeconds) else { throw NSError(domain: "BloomRecorder", code: 1) }
            self.recorder = recorder
            self.fileURL = url
            self.duration = 0
            observer = NotificationCenter.default.addObserver(forName: AVAudioSession.interruptionNotification, object: session, queue: .main) { [weak self] note in
                guard let raw = note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt,
                      AVAudioSession.InterruptionType(rawValue: raw) == .began else { return }
                self?.finish()
                self?.notifyListeners("interrupted", data: [:])
            }
            call.resolve()
        } catch {
            discard()
            call.reject("Recording couldn't start.")
        }
    }

    // Stops recording (if it's still going) and keeps the file
    private func finish() {
        guard let recorder = recorder else { return }
        if recorder.isRecording {
            duration = recorder.currentTime
            recorder.stop()
        }
        self.recorder = nil
        if let observer = observer { NotificationCenter.default.removeObserver(observer) }
        observer = nil
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }

    public func audioRecorderDidFinishRecording(_ recorder: AVAudioRecorder, successfully flag: Bool) {
        // Reached the time limit: treat it like an interruption so the page shows the memo
        if self.recorder === recorder {
            duration = maxSeconds
            finish()
            notifyListeners("interrupted", data: [:])
        }
    }

    @objc func stop(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.finish()
            guard let url = self.fileURL, let data = try? Data(contentsOf: url), !data.isEmpty else {
                self.discard()
                call.reject("No recording to save.")
                return
            }
            let seconds = self.duration
            self.discard()
            call.resolve(["base64": data.base64EncodedString(), "mimeType": "audio/mp4", "duration": seconds])
        }
    }

    @objc func cancel(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            self.discard()
            call.resolve()
        }
    }

    private func discard() {
        finish()
        if let url = fileURL { try? FileManager.default.removeItem(at: url) }
        fileURL = nil
        duration = 0
    }
}
