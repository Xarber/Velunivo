import AppIntents
// Compiled into ExpoWidgets by the guarded postinstall patch.
// ActivityKit delivers these props directly; no App Group or JS layout is read.
@available(iOS 16.1, *)
private struct VelunivoActivityData {
  let values: [String: Any]
  init(_ props: String) {
    values = props.data(using: .utf8).flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: Any] } ?? [:]
  }
  var pausedLabel: String { values["pausedLabel"] as? String ?? "Waiting for a navigation update" }
  var arrivalLabel: String { values["arrivalLabel"] as? String ?? "Arrival" }
  var timer: String { values["timer"] as? String ?? "—" }
  var promptVehicleSymbol: String { values["promptVehicleSymbol"] as? String == "bicycle" ? "bicycle" : "scooter" }
  var profileTarget: String? { values["profileTarget"] as? String }
  var profileLabel: String? { values["profileLabel"] as? String }
  var vehicleStatus: String? { values["vehicleStatus"] as? String }
  var pairingRequired: Bool { vehicleStatus == "pairing" }
  var reconnecting: Bool { vehicleStatus == "reconnecting" }
  var vehicleSymbol: String {
    if reconnecting { return "arrow.triangle.2.circlepath" }
    return pairingRequired ? "exclamationmark.triangle.fill" : promptVehicleSymbol
  }
  var ridingPrompt: Bool { values["ridingPrompt"] as? Bool ?? false }
  var recording: Bool { values["recording"] as? Bool ?? false }
  var groups: Int? { guard let count = values["groupCount"] as? Double, count.isFinite, (1...8).contains(count) else { return nil }; return Int(count) }
  var approveTarget: String? { values["approveTarget"] as? String }
  var declineTarget: String? { values["declineTarget"] as? String }
  var joinRequest: String? { values["joinRequest"] as? String }
  var requestLabel: String { values["requestLabel"] as? String ?? "Join request" }
  var actionLabel: String { values["actionLabel"] as? String ?? "Open ride" }
  var actionURL: URL { let fallback = recording ? "velunivo:///offline/record-trip" : "velunivo:///"; let value = values["actionURL"] as? String ?? fallback; return URL(string: value.hasPrefix("velunivo:") ? value : fallback)! }
  var regroup: String? { values["regroup"] as? String }
  var turn: String { values["turn"] as? String ?? "Open Velunivo for directions" }
  var distance: String { values["distance"] as? String ?? "—" }
  var arrival: String { values["arrival"] as? String ?? "—" }
  var minutes: String { values["minutes"] as? String ?? "—" }
  var remaining: String { values["remaining"] as? String ?? "—" }
  var battery: Double? {
    guard let value = values["batteryPercent"] as? Double, value.isFinite, (0...100).contains(value) else { return nil }
    return value
  }
  var batteryOld: Bool { values["batteryOld"] as? Bool ?? false }
  var batteryUpdatedAt: Date? {
    guard let value = values["batteryUpdatedAt"] as? Double, value.isFinite, value >= 0 else { return nil }
    return Date(timeIntervalSince1970: value / 1000)
  }
  var oldLabel: String { values["oldLabel"] as? String ?? "Old" }
  var viewers: Int? {
    guard let value = values["viewerCount"] as? Double, value.isFinite, (0...256).contains(value) else { return nil }
    return Int(value)
  }
  var batterySymbol: String {
    let value = values["batterySymbol"] as? String ?? "battery.100percent"
    return ["battery.0percent", "battery.25percent", "battery.50percent", "battery.75percent", "battery.100percent", "battery.100percent.bolt"].contains(value) ? value : "battery.100percent"
  }
  var symbol: String {
    if regroup != nil { return "exclamationmark.triangle.fill" }
    let value = values["symbol"] as? String ?? "arrow.up"
    return ["flag.fill", "arrow.turn.up.left", "arrow.turn.up.right", "arrow.up", "record.circle"].contains(value) ? value : "arrow.up"
  }
}

@available(iOS 16.1, *)
private struct VelunivoActivityBanner: View {
  let context: ActivityViewContext<LiveActivityAttributes>
  var body: some View {
    let data = VelunivoActivityData(context.state.props)
    if data.vehicleStatus != nil {
      VelunivoVehicleContent(data: data, source: context.state.name, stale: velunivoActivityIsStale(context))
        .padding(.horizontal, 20).padding(.vertical, 16)
        .activityBackgroundTint(Color(red: 0.04, green: 0.10, blue: 0.13))
        .activitySystemActionForegroundColor(.white).foregroundStyle(.white)
    } else if data.ridingPrompt {
      VelunivoRidingPromptContent(data: data, source: context.state.name, stale: velunivoActivityIsStale(context))
        .padding(.horizontal, 20).padding(.vertical, 14)
        .activityBackgroundTint(Color(red: 0.04, green: 0.10, blue: 0.13))
        .activitySystemActionForegroundColor(.white).foregroundStyle(.white)
    } else {
    VStack(alignment: .leading, spacing: 8) {
      HStack(alignment: .center, spacing: 12) {
        Image(systemName: data.symbol).font(.system(size: 28, weight: .semibold)).foregroundStyle(data.regroup == nil ? Color.mint : Color.red)
        VStack(alignment: .leading, spacing: 3) {
          if !data.recording { Text(data.distance).font(.subheadline.weight(.semibold)).foregroundStyle(Color.mint) }
          Text(data.turn).font(.headline).lineLimit(1)
        }
        Spacer(minLength: 0)
        VelunivoProfileButton(data: data, source: context.state.name, stale: velunivoActivityIsStale(context))
        if data.recording { Text(data.timer).font(.headline).monospacedDigit() }
      }
      HStack {
        Text(data.recording ? "\(data.minutes) · \(data.remaining)" : "\(data.arrival) \(data.arrivalLabel) · \(data.minutes) · \(data.remaining)").lineLimit(1).minimumScaleFactor(0.8)
        Spacer(minLength: 0)
        VelunivoActivityBadges(data: data, stale: velunivoActivityIsStale(context))
      }.font(.caption)
      if let warning = data.regroup { Text(warning).font(.caption.weight(.semibold)).foregroundStyle(Color.red).lineLimit(1) }
      VelunivoJoinActions(data: data, source: context.state.name)
      if #available(iOS 16.2, *), context.isStale { Text(data.pausedLabel).font(.caption2).foregroundStyle(.secondary).lineLimit(1) }
    }
    .padding(.horizontal, 20).padding(.vertical, 14)
    .activityBackgroundTint(Color(red: 0.04, green: 0.10, blue: 0.13))
    .activitySystemActionForegroundColor(.white)
    .foregroundStyle(.white)
    }
  }
}

@available(iOS 16.1, *)
private struct VelunivoActivitySection: View {
  let context: ActivityViewContext<LiveActivityAttributes>
  let sectionName: String
  var body: some View {
    let data = VelunivoActivityData(context.state.props)
    if data.vehicleStatus != nil {
      switch sectionName {
      case "compactLeading", "minimal":
        Image(systemName: data.vehicleSymbol).foregroundStyle(data.pairingRequired ? Color.red : Color.mint)
      case "compactTrailing":
        if let battery = data.battery, !data.pairingRequired, !data.batteryOld, !velunivoActivityIsStale(context) {
          Text("\(Int(battery))%").font(.caption.weight(.medium)).monospacedDigit().foregroundStyle(Color.mint)
        } else { EmptyView() }
      case "expandedBottom":
        VelunivoVehicleContent(data: data, source: context.state.name, stale: velunivoActivityIsStale(context))
          .padding(.horizontal, 8).padding(.bottom, 8)
      default: EmptyView()
      }
    } else if data.ridingPrompt {
      switch sectionName {
      case "expandedLeading": EmptyView()
      case "compactLeading", "minimal": Image(systemName: data.promptVehicleSymbol).font(.system(size: 16, weight: .medium)).foregroundStyle(Color.mint)
      case "compactTrailing": EmptyView()
      case "expandedBottom": VelunivoRidingPromptContent(data: data, source: context.state.name, stale: velunivoActivityIsStale(context)).padding(.horizontal, 8).padding(.bottom, 6)
      default: EmptyView()
      }
    } else {
    switch sectionName {
    case "expandedLeading":
      VStack(alignment: .leading, spacing: 6) {
        Image(systemName: data.symbol).font(.system(size: 36, weight: .semibold))
        if !data.recording { Text(data.distance).font(.system(size: 16, weight: .semibold)).monospacedDigit().lineLimit(1).minimumScaleFactor(0.8) }
      }.foregroundStyle(Color.mint)
    case "expandedTrailing":
      if data.recording { Text(data.timer).font(.system(size: 22, weight: .semibold)).monospacedDigit().padding(.trailing, 4) }
    case "compactLeading", "minimal":
      Image(systemName: data.symbol).foregroundStyle(Color.mint)
    case "compactTrailing":
      Text(data.recording ? data.timer : data.distance).font(.headline).foregroundStyle(Color.mint)
    case "expandedBottom":
      VStack(alignment: .leading, spacing: 6) {
        Text(data.turn).font(.headline).lineLimit(2)
          if let warning = data.regroup { Text(warning).font(.headline).foregroundStyle(Color.red).lineLimit(2) }
        Text(data.recording ? "\(data.arrival) · \(data.minutes) · \(data.remaining)" : "\(data.arrival) \(data.arrivalLabel) · \(data.minutes) · \(data.remaining)").font(.caption)
        HStack {
          VelunivoActivityBadges(data: data, stale: velunivoActivityIsStale(context))
          Spacer(minLength: 0)
          VelunivoProfileButton(data: data, source: context.state.name, stale: velunivoActivityIsStale(context))
        }
        VelunivoJoinActions(data: data, source: context.state.name)
      }.frame(maxWidth: .infinity, alignment: .leading).padding(.horizontal, 8).padding(.bottom, 6)
    default:
      EmptyView()
    }
    }
  }
}

@available(iOS 16.1, *)
private func velunivoActivityIsStale(_ context: ActivityViewContext<LiveActivityAttributes>) -> Bool {
  if #available(iOS 16.2, *) { return context.isStale }
  return false
}

@available(iOS 16.1, *)
private struct VelunivoActivityBadges: View {
  let data: VelunivoActivityData
  let stale: Bool
  var body: some View {
    HStack(spacing: 16) {
      if let battery = data.battery {
        let old = stale || data.batteryOld
        let tint: Color = old ? .orange : battery < 20 ? .red : battery < 40 ? .orange : .mint
        HStack(spacing: 5) {
          Image(systemName: old && data.batterySymbol == "battery.100percent.bolt" ? "battery.100percent" : data.batterySymbol)
          Text("\(Int(battery.rounded()))%")
          if old { Text(data.oldLabel) }
          if let date = data.batteryUpdatedAt { Text(date, style: .relative).font(.caption2) }
        }.foregroundStyle(tint)
      }
      if let viewers = data.viewers {
        HStack(spacing: 5) {
          Image(systemName: "eye.fill")
          Text("\(viewers)")
          if stale { Image(systemName: "clock").foregroundStyle(Color.orange) }
        }
      }
      if let count = data.groups { HStack(spacing: 5) { Image(systemName: "person.2.fill"); Text("\(count)") } }
    }.font(.caption)
  }
}

@available(iOS 16.1, *)
private struct VelunivoJoinActions: View {
 let data: VelunivoActivityData
 let source: String
 var body: some View {
  if let name = data.joinRequest {
   HStack(spacing: 10) {
    Text("\(name) - \(data.requestLabel)").font(.subheadline.weight(.semibold)).lineLimit(1).minimumScaleFactor(0.75)
    Spacer(minLength: 0)
    if #available(iOS 17.0, *), let yes = data.approveTarget, let no = data.declineTarget {
     Button(intent: LiveActivityUserInteraction(source: source, target: yes)) { Image(systemName: "checkmark").font(.headline).frame(width: 36, height: 32) }.tint(.mint).accessibilityLabel("Accept")
     Button(intent: LiveActivityUserInteraction(source: source, target: no)) { Image(systemName: "xmark").font(.headline).frame(width: 36, height: 32) }.tint(.red).accessibilityLabel("Decline")
    } else {
     Link(destination: data.actionURL) { Image(systemName: "person.badge.plus").frame(width: 36, height: 32) }
    }
   }.buttonStyle(.bordered).foregroundStyle(Color.mint).disabled(source == "VelunivoNavigationTest")
  }
 }
}


// Scooter operations require authentication. URLs can open the vehicle page only.
@available(iOS 17.0, *)
struct VelunivoVehicleIntent: LiveActivityIntent {
  static var title: LocalizedStringResource = "Velunivo"
  static var isDiscoverable: Bool = false
  static var authenticationPolicy: IntentAuthenticationPolicy = .requiresAuthentication
  @Parameter(title: "Action") var target: String
  @Parameter(title: "Source") var source: String
  init() { target = ""; source = "" }
  init(source: String, target: String) { self.source = source; self.target = target }
  @MainActor
  func perform() async throws -> some IntentResult {
    let profile = target.hasPrefix("vehicle-profile:")
    let vehicle = source == "VelunivoVehicle" || source == "VelunivoRidingPrompt"
    guard vehicle || (profile && (source == "VelunivoNavigation" || source == "VelunivoRecording")) else { return .result() }
    // A public URL, developer preview or dismissed activity cannot request a write.
    let allowed = Activity<LiveActivityAttributes>.activities.contains { activity in
      let state = activity.content.state
      guard state.name == source else { return false }
      let data = VelunivoActivityData(state.props)
      if profile { return !data.pairingRequired && data.profileTarget == target }
      if source == "VelunivoVehicle", target.hasPrefix("vehicle-retry:") {
        return data.pairingRequired && data.values["retryTarget"] as? String == target
      }
      return (target.hasPrefix("ride-prompt:lock:") || target.hasPrefix("ride-prompt:unlock:"))
        && data.values["promptLockTarget"] as? String == target
    }
    guard allowed else { return .result() }
    await VelunivoVehicleHandoff.shared.submit(target: target) {
      WidgetsEvents.shared.sendNotification(type: .userEvent, data: [
        "source": source, "target": "vehicle-action:available",
        "timestamp": Int(Date().timeIntervalSince1970 * 1000)
      ])
    }
    return .result()
  }
}

// A separate authenticated intent lets only protected unlocks bring the app
// forward. The same live instance and absolute target are checked on both paths.
@available(iOS 17.0, *)
struct VelunivoOpenUnlockIntent: LiveActivityIntent {
  static var title: LocalizedStringResource = "Unlock in Velunivo"
  static var isDiscoverable: Bool = false
  static var openAppWhenRun: Bool = true
  static var authenticationPolicy: IntentAuthenticationPolicy = .requiresAuthentication
  @Parameter(title: "Action") var target: String
  @Parameter(title: "Source") var source: String
  init() { target = ""; source = "" }
  init(source: String, target: String) { self.source = source; self.target = target }
  @MainActor
  func perform() async throws -> some IntentResult {
    guard target.hasPrefix("ride-prompt:unlock:") else { return .result() }
    _ = try await VelunivoVehicleIntent(source: source, target: target).perform()
    return .result()
  }
}

@available(iOS 17.0, *)
@ViewBuilder private func velunivoLockButton<Content: View>(_ data: VelunivoActivityData,
  _ source: String, _ target: String, @ViewBuilder label: () -> Content) -> some View {
  if target.hasPrefix("ride-prompt:unlock:"), data.values["unlockOpensApp"] as? Bool == true {
    Button(intent: VelunivoOpenUnlockIntent(source: source, target: target)) { label() }
  } else {
    Button(intent: VelunivoVehicleIntent(source: source, target: target)) { label() }
  }
}

@available(iOS 16.1, *)
private struct VelunivoProfileButton: View {
  let data: VelunivoActivityData
  let source: String
  let stale: Bool
  var body: some View {
    if #available(iOS 17.0, *), let target = data.profileTarget, let name = data.profileLabel,
       !data.pairingRequired, source != "VelunivoSharedTrip" {
      Button(intent: VelunivoVehicleIntent(source: source, target: target)) {
        HStack(spacing: 4) {
          Image(systemName: "arrow.left.arrow.right").font(.caption2.weight(.semibold))
          Text(name).font(.caption.weight(.semibold)).lineLimit(1).minimumScaleFactor(0.8)
        }.frame(maxWidth: 90, minHeight: 32)
      }.buttonStyle(.plain).foregroundStyle(Color.mint)
        .disabled(stale || source == "VelunivoNavigationTest").accessibilityLabel(name)
    }
  }
}

@available(iOS 16.1, *)
private struct VelunivoVehicleContent: View {
  let data: VelunivoActivityData
  let source: String
  let stale: Bool
  var body: some View {
    let needsApproval = data.pairingRequired
    let old = stale || data.batteryOld
    HStack(spacing: 12) {
      Image(systemName: data.vehicleSymbol).resizable().scaledToFit()
        .frame(width: 40, height: 40).foregroundStyle(needsApproval ? Color.red : Color.mint)
        .accessibilityHidden(true)
      VStack(alignment: .leading, spacing: 5) {
        Text(data.values["vehicleName"] as? String ?? "Velunivo").font(.headline)
          .lineLimit(1).minimumScaleFactor(0.8)
        if data.reconnecting {
          Text(stale ? data.oldLabel : data.turn).font(.subheadline.weight(.medium)).foregroundStyle(Color.orange)
            .lineLimit(2).minimumScaleFactor(0.8)
        } else if needsApproval {
          Text(data.turn).font(.subheadline.weight(.medium)).lineLimit(3).minimumScaleFactor(0.8)
        } else if let charge = data.battery {
          HStack(spacing: 5) {
            Image(systemName: data.batterySymbol)
            Text("\(Int(charge))%").monospacedDigit()
            if old { Text(data.oldLabel) }
            else if !data.remaining.isEmpty { Text(data.remaining).padding(.leading, 5) }
          }.font(.subheadline.weight(.medium)).lineLimit(1).minimumScaleFactor(0.8)
            .foregroundStyle(old ? Color.orange : Color.mint)
        } else if stale { Text(data.oldLabel).foregroundStyle(Color.orange) }
      }.frame(maxWidth: .infinity, alignment: .leading)
      VelunivoProfileButton(data: data, source: source, stale: stale)
      if #available(iOS 17.0, *) {
        if needsApproval, let target = data.values["retryTarget"] as? String {
          Button(intent: VelunivoVehicleIntent(source: source, target: target)) {
            Text(data.values["retryLabel"] as? String ?? "Retry now").font(.subheadline.weight(.semibold))
              .lineLimit(2).minimumScaleFactor(0.75).frame(maxWidth: 86, minHeight: 34)
          }.buttonStyle(.bordered).tint(.mint).disabled(source != "VelunivoVehicle")
        } else if let target = data.values["promptLockTarget"] as? String {
          velunivoLockButton(data, source, target) {
            Image(systemName: target.hasPrefix("ride-prompt:unlock:") ? "lock.open" : "lock")
              .font(.title3.weight(.medium)).frame(width: 44, height: 44)
          }.buttonStyle(.plain).foregroundStyle(Color.mint)
            .disabled(source != "VelunivoVehicle" || (!stale && !(data.values["promptLockEnabled"] as? Bool ?? false)))
            .accessibilityLabel(data.values["promptLockLabel"] as? String ?? "Vehicle lock")
        }
      } else {
        Link(destination: URL(string: "velunivo:///scooter")!) {
          Image(systemName: "chevron.right").frame(width: 44, height: 44)
        }
      }
    }
  }
}

@available(iOS 17.0, *)
private struct VelunivoRidePromptIntent: LiveActivityIntent {
  static var title: LocalizedStringResource = "Velunivo"
  static var isDiscoverable: Bool = false
  static var openAppWhenRun: Bool = true
  @Parameter(title: "Action") var target: String
  @Parameter(title: "Source") var source: String
  init() { target = ""; source = "" }
  init(source: String, target: String) { self.source = source; self.target = target }
  func perform() async throws -> some IntentResult {
    guard source == "VelunivoRidingPrompt" || source == "VelunivoVehicle" else { return .result() }
    WidgetsEvents.shared.sendNotification(type: .userEvent, data: ["source": source, "target": target, "timestamp": Int(Date().timeIntervalSince1970 * 1000)])
    return .result()
  }
}

@available(iOS 16.1, *)
private struct VelunivoRidingPromptContent: View {
  let data: VelunivoActivityData
  let source: String
  let stale: Bool
  var body: some View {
    VStack(alignment: .leading, spacing: 10) {
      HStack(spacing: 8) {
        Image(systemName: data.promptVehicleSymbol)
          .font(.system(size: 18, weight: .medium)).frame(width: 24, height: 24).foregroundStyle(Color.mint)
        Text("Velunivo").font(.headline)
        if data.profileTarget != nil {
          Spacer(minLength: 0)
          VelunivoProfileButton(data: data, source: source, stale: stale)
        }
      }
      Text(data.turn).font(.subheadline)
      // One action row keeps the connected-vehicle control out of the title's height.
      HStack(spacing: 10) {
        if #available(iOS 17.0, *) {
          Button(intent: VelunivoRidePromptIntent(source: source, target: "ride-prompt:record")) {
            Label(data.values["recordLabel"] as? String ?? "Start recording", systemImage: "play.fill")
              .lineLimit(1).minimumScaleFactor(0.75)
          }.buttonStyle(.borderedProminent).controlSize(.small).tint(.mint).foregroundStyle(.black).frame(height: 32)
          Button(intent: VelunivoRidePromptIntent(source: source, target: "ride-prompt:search")) {
            Text(data.values["searchLabel"] as? String ?? "Find destination").lineLimit(1).minimumScaleFactor(0.75)
          }.buttonStyle(.plain).foregroundStyle(Color.mint).frame(height: 32)
          if let target = data.values["promptLockTarget"] as? String {
            velunivoLockButton(data, source, target) {
              Image(systemName: target.hasPrefix("ride-prompt:unlock:") ? "lock.open" : "lock")
            }.buttonStyle(.plain).foregroundStyle(Color.mint).frame(width: 32, height: 32).fixedSize()
              .disabled(!(data.values["promptLockEnabled"] as? Bool ?? false))
              .accessibilityLabel(data.values["promptLockLabel"] as? String ?? "Vehicle lock")
          }
        } else {
          Link(destination: data.actionURL) {
            Label(data.values["recordLabel"] as? String ?? "Start recording", systemImage: "play.fill")
          }.foregroundStyle(Color.mint)
        }
      }.font(.subheadline).disabled(stale).disabled(source == "VelunivoNavigationTest")
    }
  }
}
