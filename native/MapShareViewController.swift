// SPDX-License-Identifier: AGPL-3.0-only
import UIKit
import MapKit
import UniformTypeIdentifiers

/// A one-shot link receiver. Never load a provider's arbitrary file or web page.
@MainActor
final class ShareIntoViewController: UIViewController {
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
      guard !self.finished, self.fallback == nil else { return }
      if let link { self.launch(link) } else { self.showFallback(nil) }
    }
    DispatchQueue.main.asyncAfter(deadline: .now() + 10) { [weak self] in
      guard let self, !self.waitingForLaunch else { return }
      self.showFallback(nil)
    }
  }

  private func recognized(_ candidate: URL) -> Bool {
    guard candidate.scheme?.lowercased() == "https", candidate.user == nil,
          candidate.password == nil, candidate.port == nil || candidate.port == 443,
          let host = candidate.host?.lowercased(), candidate.absoluteString.utf8.count <= 8192
    else { return false }
    if ["maps.apple.com", "maps.apple", "maps.app.goo.gl"].contains(host) { return true }
    if host == "goo.gl" { return candidate.path.hasPrefix("/maps/") }
    // A stricter country-domain allowlist is applied before use by the app.
    return host.range(of: #"^(www\.|maps\.)?google\.([a-z]{2,3}\.)?[a-z]{2,3}$"#,
                      options: .regularExpression) != nil &&
      (host.hasPrefix("maps.") || candidate.path.hasPrefix("/maps"))
  }

  private func firstLink(_ text: String) -> URL? {
    guard text.utf8.count <= 16384,
          let detector = try? NSDataDetector(types: NSTextCheckingResult.CheckingType.link.rawValue)
    else { return nil }
    let range = NSRange(text.startIndex..., in: text)
    return detector.matches(in: text, range: range).compactMap(\.url).first(where: recognized)
  }

  private func destination(_ items: [NSExtensionItem]) async -> URL? {
    let providers = items.prefix(4).flatMap { ($0.attachments ?? []).prefix(4) }
    // A directions link carries stops and takes precedence over a single map item.
    var link: URL?
    for provider in providers where !provider.hasItemConformingToTypeIdentifier(UTType.fileURL.identifier) {
      if provider.canLoadObject(ofClass: URL.self),
         let url: URL = await withCheckedContinuation({ continuation in
           _ = provider.loadObject(ofClass: URL.self) { url, _ in continuation.resume(returning: url) }
         }), recognized(url) {
        if url.path.contains("/directions") || url.query?.contains("daddr=") == true ||
            url.host?.contains("apple") == false { return url }
        link = url
      }
      if provider.canLoadObject(ofClass: String.self),
         let text: String = await withCheckedContinuation({ continuation in
           _ = provider.loadObject(ofClass: String.self) { text, _ in continuation.resume(returning: text) }
         }), let url = firstLink(text) {
        if url.path.contains("/directions") || url.query?.contains("daddr=") == true { return url }
        link = link ?? url
      }
    }
    for provider in providers where provider.canLoadObject(ofClass: MKMapItem.self) {
      let place: MKMapItem? = await withCheckedContinuation { continuation in
        provider.loadObject(ofClass: MKMapItem.self) { item, _ in
          continuation.resume(returning: item as? MKMapItem)
        }
      }
      guard let place, !place.isCurrentLocation else { continue }
      let position: CLLocationCoordinate2D
      if #available(iOS 26, *) { position = place.location.coordinate }
      else { position = place.placemark.coordinate }
      guard CLLocationCoordinate2DIsValid(position) else { continue }
      var parts = URLComponents(string: "https://maps.apple.com/place")
      parts?.queryItems = [
        URLQueryItem(name: "coordinate", value: "\(position.latitude),\(position.longitude)"),
        URLQueryItem(name: "name", value: String((place.name ?? "").prefix(200)))
      ]
      if let url = parts?.url { return url }
    }
    return link ?? items.compactMap { $0.attributedContentText?.string }.compactMap(firstLink).first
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
