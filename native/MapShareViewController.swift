// SPDX-License-Identifier: AGPL-3.0-only
import UIKit
import MapKit
import UniformTypeIdentifiers

// Keep the full URL. Provider metadata (including waypoint IDs and travel mode)
// must survive when a single share contains several representations.
struct MapShareCandidates {
  private(set) var preferred: URL?
  private var rank = -1

  mutating func add(_ url: URL) {
    guard url.scheme?.lowercased() == "https", url.user == nil,
          url.password == nil, url.port == nil || url.port == 443,
          let host = url.host?.lowercased(), url.absoluteString.utf8.count <= 8192
    else { return }
    let google = host.range(of: #"^(www\.|maps\.)?google\.([a-z]{2,3}\.)?[a-z]{2,3}$"#,
                            options: .regularExpression) != nil
    guard ["maps.apple.com", "maps.apple", "maps.app.goo.gl"].contains(host)
      || (host == "goo.gl" && url.path.hasPrefix("/maps/"))
      || (google && (host.hasPrefix("maps.") || url.path.hasPrefix("/maps"))) else { return }
    let query = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems ?? []
    let destinations = query.filter { $0.name == "daddr" || $0.name == "destination" }
    let waypoints = query.filter { $0.name == "waypoint" || $0.name == "waypoints" }
    var score = 1
    if !destinations.isEmpty || url.path.contains("/maps/dir/") {
      let stops = waypoints.reduce(0) { $0 + ($1.value?.components(separatedBy: "|").count ?? 0) }
      let legs = destinations.reduce(0) { $0 + ($1.value?.components(separatedBy: "to:").count ?? 0) }
      let path = url.path.components(separatedBy: "/maps/dir/").dropFirst().first ?? ""
      let points = path.split(separator: "/").prefix { !$0.hasPrefix("@") && !$0.hasPrefix("data=") }
      score = 10 + max(stops + legs, points.count)
    } else if url.path.hasPrefix("/d/") || host == "maps.app.goo.gl" || host == "goo.gl" {
      score = 4
    } else if query.contains(where: { $0.name == "coordinate" || $0.name == "ll" }) {
      score = 3
    }
    if score > rank { preferred = url; rank = score }
  }

  mutating func addMapItems(_ places: [(coordinate: String?, name: String)]) {
    // A nil coordinate means MapKit explicitly supplied the current location.
    guard let last = places.last, let end = last.coordinate, places.count <= 14 else { return }
    if places.count == 1 {
      var pin = URLComponents(string: "https://maps.apple.com/place")
      pin?.queryItems = [URLQueryItem(name: "coordinate", value: end),
                         URLQueryItem(name: "name", value: last.name)]
      if let url = pin?.url { add(url) }
      return
    }
    var parts = URLComponents(string: "https://maps.apple.com/directions")
    var points = [URLQueryItem(name: "destination", value: end)]
    if let start = places[0].coordinate { points.append(URLQueryItem(name: "source", value: start)) }
    for place in places.dropFirst().dropLast() {
      guard let stop = place.coordinate else { return }
      points.append(URLQueryItem(name: "waypoint", value: stop))
    }
    parts?.queryItems = points
    if let url = parts?.url { add(url) }
  }
}

/// A one-shot link receiver. Never load a provider's arbitrary file or web page.
@MainActor
final class ShareIntoViewController: UIViewController {
  private var candidates = MapShareCandidates()
  private var started = false
  private var finished = false
  private var waitingForLaunch = false
  private let indicator = UIActivityIndicatorView(style: .large)
  private var fallback: UIAlertController?

  override func viewDidLoad() {
    super.viewDidLoad()
    view.backgroundColor = .systemBackground
    indicator.translatesAutoresizingMaskIntoConstraints = false
    indicator.accessibilityLabel = "Velunivo"
    view.addSubview(indicator)
    NSLayoutConstraint.activate([
      indicator.centerXAnchor.constraint(equalTo: view.safeAreaLayoutGuide.centerXAnchor),
      indicator.centerYAnchor.constraint(equalTo: view.safeAreaLayoutGuide.centerYAnchor)
    ])
    indicator.startAnimating()
  }

  override func viewDidAppear(_ animated: Bool) {
    super.viewDidAppear(animated)
    guard !started else { return }
    started = true
    let items = extensionContext?.inputItems as? [NSExtensionItem] ?? []
    Task { [weak self] in
      guard let self else { return }
      let link = await self.destination(items)
      guard !self.finished, !self.waitingForLaunch, self.fallback == nil else { return }
      if let link { self.launch(link) } else { self.showFallback(nil) }
    }
    DispatchQueue.main.asyncAfter(deadline: .now() + 10) { [weak self] in
      guard let self, !self.waitingForLaunch else { return }
      if let link = self.candidates.preferred { self.launch(link) } else { self.showFallback(nil) }
    }
  }

  private func collect(_ text: String) {
    guard text.utf8.count <= 16384,
          let detector = try? NSDataDetector(types: NSTextCheckingResult.CheckingType.link.rawValue)
    else { return }
    let range = NSRange(text.startIndex..., in: text)
    for result in detector.matches(in: text, range: range) {
      if let url = result.url { candidates.add(url) }
    }
  }

  private func destination(_ items: [NSExtensionItem]) async -> URL? {
    for item in items.prefix(16) {
      guard let content = item.attributedContentText, content.length <= 16384 else { continue }
      collect(content.string)
      content.enumerateAttribute(.link, in: NSRange(location: 0, length: content.length)) { value, _, _ in
        if let url = value as? URL { self.candidates.add(url) }
        else if let link = value as? String { self.collect(link) }
      }
    }
    let providers = items.prefix(16).flatMap { ($0.attachments ?? []).prefix(16) }.prefix(32)
      .filter { !$0.hasItemConformingToTypeIdentifier(UTType.fileURL.identifier) }
    for provider in providers {
      if finished || fallback != nil { return nil }
      if provider.canLoadObject(ofClass: URL.self),
         let url: URL = await withCheckedContinuation({ continuation in
           _ = provider.loadObject(ofClass: URL.self) { url, _ in continuation.resume(returning: url) }
         }) { candidates.add(url) }
      if provider.canLoadObject(ofClass: String.self),
         let text: String = await withCheckedContinuation({ continuation in
           _ = provider.loadObject(ofClass: String.self) { text, _ in continuation.resume(returning: text) }
         }) { collect(text) }
    }
    var places: [(coordinate: String?, name: String)] = []
    for provider in providers where provider.canLoadObject(ofClass: MKMapItem.self) {
      if finished || fallback != nil { return nil }
      let place: MKMapItem? = await withCheckedContinuation { continuation in
        provider.loadObject(ofClass: MKMapItem.self) { item, _ in
          continuation.resume(returning: item as? MKMapItem)
        }
      }
      guard let place else { return candidates.preferred }
      if place.isCurrentLocation { places.append((nil, "")); continue }
      let position: CLLocationCoordinate2D
      if #available(iOS 26, *) { position = place.location.coordinate }
      else { position = place.placemark.coordinate }
      guard CLLocationCoordinate2DIsValid(position) else { return candidates.preferred }
      places.append(("\(position.latitude),\(position.longitude)", String((place.name ?? "").prefix(200))))
    }
    candidates.addMapItems(places)
    return candidates.preferred
  }

  private func launch(_ destination: URL) {
    var components = URLComponents(string: "velunivo://share/maps")
    components?.queryItems = [URLQueryItem(name: "map", value: destination.absoluteString)]
    // Literal plus signs in a nested Maps URL must survive form decoding.
    let encoded = components?.percentEncodedQuery?.replacingOccurrences(of: "+", with: "%2B")
    components?.percentEncodedQuery = encoded
    guard let url = components?.url, let context = extensionContext else {
      showFallback(destination)
      return
    }
    waitingForLaunch = true
    let result: @Sendable (Bool) -> Void = { [weak self] opened in
      DispatchQueue.main.async {
        guard let self, !self.finished, self.fallback == nil else { return }
        if opened { self.complete() } else { self.showFallback(destination) }
      }
    }
    context.open(url) { [weak self] success in
      DispatchQueue.main.async {
        guard let self, !self.finished, self.fallback == nil else { return }
        if success { self.complete() } else { self.sdkHandoff(url, result: result) }
      }
    }
    DispatchQueue.main.asyncAfter(deadline: .now() + 4) { result(false) }
  }

  private func sdkHandoff(_ url: URL, result: @escaping @Sendable (Bool) -> Void) {
    // EXPO_SHARE_DISPATCH
  }

  // EXPO_SHARE_ADAPTER

  private func saveForNextOpen(_ link: URL) -> Bool {
    guard let group = Bundle.main.object(forInfoDictionaryKey: "AppGroupId") as? String,
          let root = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: group)
    else { return false }
    let file = root.appendingPathComponent("velunivo-map-inbox.json")
    do {
      let record: [String: Any] = ["url": link.absoluteString, "createdAt": Date().timeIntervalSince1970 * 1000]
      let data = try JSONSerialization.data(withJSONObject: record)
      try data.write(to: file, options: [.atomic, .completeFileProtection])
      return try Data(contentsOf: file) == data
    } catch { return false }
  }

  private func showFallback(_ link: URL?) {
    guard !finished, fallback == nil else { return }
    indicator.stopAnimating()
    let stored = link.map(saveForNextOpen) ?? false
    let message: String
    if stored {
      message = "Open Velunivo in the next five minutes for directions."
    } else if link != nil {
      message = "Copy the link and paste it into Where to in Velunivo."
    } else {
      message = "Share an Apple Maps or Google Maps place or directions link."
    }
    let alert = UIAlertController(title: "Velunivo", message: message, preferredStyle: .alert)
    fallback = alert
    if let link, !stored {
      alert.addAction(UIAlertAction(title: "Copy Maps link", style: .default) { [weak self] _ in
        UIPasteboard.general.setItems([[UTType.plainText.identifier: link.absoluteString]],
          options: [.localOnly: true, .expirationDate: Date().addingTimeInterval(300)])
        self?.complete()
      })
    }
    alert.addAction(UIAlertAction(title: "Done", style: .cancel) { [weak self] _ in self?.complete() })
    present(alert, animated: !UIAccessibility.isReduceMotionEnabled)
  }

  private func complete() {
    guard !finished else { return }
    finished = true
    extensionContext?.completeRequest(returningItems: nil)
  }
}
