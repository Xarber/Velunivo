// SPDX-License-Identifier: AGPL-3.0-only
// Compile alongside native/VelunivoVehicleHandoff.swift. No Bluetooth or AppKit.
import Foundation

@main
struct HandoffTests {
  @MainActor static func main() async {
    let queue = VelunivoVehicleHandoff()
    let target = "ride-prompt:lock:fixture"
    precondition(queue.claim() == nil)
    var notified = false
    let first = Task { await queue.submit(target: target) { notified = true } }
    while !notified { await Task.yield() }
    let request = queue.claim()!
    precondition(request["target"] == target && request["timestamp"] != nil)
    precondition(queue.claim() == nil)
    queue.finish("incorrect-token")
    await queue.submit(target: target) { preconditionFailure("Accepted simultaneous requests") }
    queue.finish(request["token"]!)
    await first.value
    precondition(queue.claim() == nil)
    var secondStarted = false
    let second = Task { await queue.submit(target: target) { secondStarted = true } }
    while !secondStarted { await Task.yield() }
    second.cancel()
    await second.value
    precondition(queue.claim() == nil)
    print("Claim once, reject duplicates, match completion and cancel passed.")
  }
}
