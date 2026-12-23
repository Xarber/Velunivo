// SPDX-License-Identifier: AGPL-3.0-only
import ActivityKit
import Foundation

/// A staleDate changes presentation but doesn't dismiss a Live Activity.
/// Finish a short disconnect grace period even if React's timers have paused.
/// Each generation owns its original deadline and may only end its own state.
@available(iOS 16.2, *)
@MainActor
enum VelunivoReconnectDeadline {
  private static var pending = [String: DispatchSemaphore]()

  static func cancel(_ id: String) {
    pending.removeValue(forKey: id)?.signal()
  }

  static func update(_ activity: Activity<LiveActivityAttributes>, props: String, until: Date?) {
    let id = activity.id
    cancel(id)
    guard let until,
          let values = try? JSONSerialization.jsonObject(with: Data(props.utf8)) as? [String: Any],
          values["vehicleStatus"] as? String == "reconnecting" else { return }
    let deadline = DispatchTime.now() + max(0, min(6, until.timeIntervalSinceNow))
    let done = DispatchSemaphore(value: 0)
    pending[id] = done
    // Foundation runs this block on a concurrent queue, never on the UI or
    // Bluetooth queue. A restoration, promotion or end releases it immediately.
    ProcessInfo.processInfo.performExpiringActivity(withReason: "Velunivo Bluetooth reconnect") { expired in
      if !expired && done.wait(timeout: deadline) == .success { return }
      let finished = DispatchSemaphore(value: 0)
      Task { @MainActor in
        defer { finished.signal() }
        guard pending[id] === done else { return }
        cancel(id)
        guard activity.content.state.name == "VelunivoVehicle",
              activity.content.state.props == props else { return }
        await activity.end(nil, dismissalPolicy: .immediate)
      }
      // Never hold the expiration callback if the system refuses extra time.
      if !expired { _ = finished.wait(timeout: .now() + 1) }
    }
  }
}
