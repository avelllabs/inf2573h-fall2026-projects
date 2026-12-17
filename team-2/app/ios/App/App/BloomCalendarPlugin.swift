import Foundation
import Capacitor
import EventKit
import EventKitUI

// Opens Apple's own "New Event" editor, filled in with a Bloom step. The person picks the calendar,
// can change the date, time and time zone, and taps Add or Cancel. On iOS 17 and later the editor
// runs outside Bloom and needs no calendar permission: Bloom never reads the calendar and only an
// event the person adds is written.
@objc(BloomCalendarPlugin)
public class BloomCalendarPlugin: CAPPlugin, CAPBridgedPlugin, EKEventEditViewDelegate {
    public let identifier = "BloomCalendarPlugin"
    public let jsName = "BloomCalendar"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "isAvailable", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "addEvent", returnType: CAPPluginReturnPromise)
    ]

    private let store = EKEventStore()
    private var pendingCall: CAPPluginCall?

    @objc func isAvailable(_ call: CAPPluginCall) {
        if #available(iOS 17.0, *) {
            call.resolve(["available": true])
        } else {
            call.resolve(["available": false])
        }
    }

    @objc func addEvent(_ call: CAPPluginCall) {
        guard #available(iOS 17.0, *) else {
            call.unavailable("The calendar editor needs iOS 17 or later.")
            return
        }
        guard let title = call.getString("title"), !title.isEmpty,
              let startMs = call.getDouble("start") else {
            call.reject("A title and start time are required.")
            return
        }
        let minutes = max(call.getInt("minutes") ?? 30, 5)

        DispatchQueue.main.async {
            guard let presenter = self.bridge?.viewController else {
                call.reject("Bloom couldn't open the calendar.")
                return
            }
            if self.pendingCall != nil {
                call.reject("The calendar is already open.")
                return
            }
            let event = EKEvent(eventStore: self.store)
            event.title = title
            event.startDate = Date(timeIntervalSince1970: startMs / 1000)
            event.endDate = event.startDate.addingTimeInterval(TimeInterval(minutes * 60))
            event.timeZone = TimeZone.current
            event.notes = call.getString("notes")
            if let link = call.getString("url") { event.url = URL(string: link) }
            event.addAlarm(EKAlarm(relativeOffset: 0))

            let editor = EKEventEditViewController()
            editor.eventStore = self.store
            editor.event = event
            editor.editViewDelegate = self
            self.pendingCall = call
            presenter.present(editor, animated: true)
        }
    }

    public func eventEditViewController(_ controller: EKEventEditViewController, didCompleteWith action: EKEventEditViewAction) {
        controller.dismiss(animated: true) {
            self.pendingCall?.resolve(["added": action == .saved])
            self.pendingCall = nil
        }
    }
}
