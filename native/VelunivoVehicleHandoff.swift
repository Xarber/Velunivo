// SPDX-License-Identifier: AGPL-3.0-only
import Foundation

/// Keep an authenticated ActivityKit intent alive while the app probes BLE.
/// A short-lived tap may arrive before React subscribes. It is claimed once,
/// only in this process, and never written to disk or replayed on reconnect.
@MainActor
final class VelunivoVehicleHandoff {
  static let shared = VelunivoVehicleHandoff()
  private struct Request {
    let token: String
    let target: String
    let date: Date
    let completion: CheckedContinuation<Void, Never>
    var claimed = false
  }
  private var current: Request?
  private var timeout: Task<Void, Never>?

  func submit(target: String, notify: () -> Void) async {
    guard current == nil, !Task.isCancelled else { return }
    let token = UUID().uuidString
    await withTaskCancellationHandler(operation: {
      await withCheckedContinuation { completion in
        current = Request(token: token, target: target, date: Date(), completion: completion)
        timeout = Task { [weak self] in
          do { try await Task.sleep(nanoseconds: 9_000_000_000) } catch { return }
          self?.finish(token)
        }
        notify()
      }
    }, onCancel: { Task { @MainActor in self.finish(token) } })
  }

  func claim() -> [String: String]? {
    guard let request = current, !request.claimed,
          abs(request.date.timeIntervalSinceNow) < 5 else { return nil }
    current?.claimed = true
    return ["token": request.token, "target": request.target,
            "timestamp": String(Int(request.date.timeIntervalSince1970 * 1000))]
  }

  func finish(_ token: String) {
    guard let request = current, request.token == token else { return }
    current = nil
    timeout?.cancel()
    timeout = nil
    request.completion.resume()
  }
}
