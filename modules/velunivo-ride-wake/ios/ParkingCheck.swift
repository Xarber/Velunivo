// SPDX-License-Identifier: AGPL-3.0-only
import UIKit

/// Allow a single, already-started parking assessment to finish when the
/// phone locks. This cannot schedule a wake or keep the process alive.
@MainActor
final class ParkingCheck {
  static let shared = ParkingCheck()
  private var activity = UIBackgroundTaskIdentifier.invalid
  private var token: String?
  private var lastStart: TimeInterval?

  func begin(_ id: String) -> Bool {
    let now = ProcessInfo.processInfo.systemUptime
    guard !id.isEmpty, id.count <= 64, activity == .invalid,
          UIApplication.shared.applicationState != .active,
          lastStart.map({ now - $0 >= 30 }) ?? true else { return false }
    let task = UIApplication.shared.beginBackgroundTask(withName: "Velunivo Parking Check") { [weak self] in
      self?.finish(id)
    }
    guard task != .invalid else { return false }
    activity = task
    token = id
    lastStart = now
    DispatchQueue.main.asyncAfter(deadline: .now() + 8) { [weak self] in self?.finish(id) }
    return true
  }

  func finish(_ id: String? = nil) {
    guard activity != .invalid, id == nil || id == token else { return }
    let task = activity
    activity = .invalid
    token = nil
    UIApplication.shared.endBackgroundTask(task)
  }
}
