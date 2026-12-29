// SPDX-License-Identifier: AGPL-3.0-only
import MapKit
import UIKit

private struct Thumbnail: Decodable {
  let bounds: [Double]
  let place: [Double]?
  let outbound, returning, stops: [[Double]]
  let accent: String
  let dark, satellite: Bool

  var rect: MKMapRect? {
    guard bounds.count == 4, bounds.allSatisfy(\.isFinite),
          bounds[0] < bounds[2], bounds[1] < bounds[3],
          bounds[2] - bounds[0] <= 360,
          bounds[1] >= -85.051129, bounds[3] <= 85.051129 else { return nil }
    let top = MKMapPoint(CLLocationCoordinate2D(latitude: bounds[3], longitude: 0)).y
    let bottom = MKMapPoint(CLLocationCoordinate2D(latitude: bounds[1], longitude: 0)).y
    let scale = MKMapRect.world.width / 360
    var x = (bounds[0] + 180).truncatingRemainder(dividingBy: 360)
    if x < 0 { x += 360 }
    return MKMapRect(x: x * scale, y: top, width: (bounds[2] - bounds[0]) * scale, height: bottom - top)
  }

  private var tint: UIColor {
    guard accent.first == "#", accent.count == 7, let rgb = UInt32(accent.dropFirst(), radix: 16) else {
      return .systemTeal
    }
    return UIColor(red: CGFloat(rgb >> 16) / 255, green: CGFloat(rgb >> 8 & 255) / 255,
                   blue: CGFloat(rgb & 255) / 255, alpha: 1)
  }

  // Draw on the full, unscaled snapshot so MapKit keeps its original credits.
  // MapKit can adjust the requested extent, so use its final projection.
  func draw(_ map: MKMapSnapshotter.Snapshot) -> UIImage {
    let source = map.image
    let format = UIGraphicsImageRendererFormat()
    format.opaque = true
    format.scale = source.scale
    let renderer = UIGraphicsImageRenderer(size: source.size, format: format)
    return renderer.image { context in
      source.draw(at: .zero)
      let cg = context.cgContext
      let ink = UIColor(red: 0.14, green: 0.22, blue: 0.23, alpha: 1)
      func point(_ pair: [Double]) -> CGPoint? {
        guard pair.count == 2, pair[0].isFinite, abs(pair[1]) <= 85.051129 else { return nil }
        var x = pair[0].truncatingRemainder(dividingBy: 360)
        if x < -180 { x += 360 }
        if x > 180 { x -= 360 }
        let p = map.point(for: CLLocationCoordinate2D(latitude: pair[1], longitude: x))
        return p.x.isFinite && p.y.isFinite ? p : nil
      }
      func line(_ path: [[Double]], _ color: UIColor) {
        guard path.count > 1, let first = path.first.flatMap(point) else { return }
        let stroke = UIBezierPath()
        stroke.lineCapStyle = .round
        stroke.lineJoinStyle = .round
        stroke.move(to: first)
        for coordinate in path.dropFirst() {
          guard let next = point(coordinate) else { return }
          stroke.addLine(to: next)
        }
        ink.setStroke()
        stroke.lineWidth = 6
        stroke.stroke()
        color.setStroke()
        stroke.lineWidth = 4
        stroke.stroke()
      }
      func dot(_ coordinate: [Double]?, _ color: UIColor, _ radius: CGFloat) {
        guard let p = coordinate.flatMap(point) else { return }
        let rect = CGRect(x: p.x - radius, y: p.y - radius, width: 2 * radius, height: 2 * radius)
        cg.setFillColor(color.cgColor)
        cg.fillEllipse(in: rect)
        cg.setStrokeColor(UIColor.white.cgColor)
        cg.setLineWidth(2)
        cg.strokeEllipse(in: rect)
      }
      line(returning, UIColor(red: 0.65, green: 0.69, blue: 0.73, alpha: 1))
      line(outbound, tint)
      dot(outbound.first, tint, 5)
      dot(returning.last ?? outbound.last, .systemRed, 5)
      dot(place, tint, 8)
      for stop in stops { dot(stop, ink, 4) }
    }
  }
}

/// One still image per visible Library card. No location manager or map view,
/// disk writes or interaction. Remove an in-flight job on reuse or detach.
final class LibrarySnapshotView: UIImageView {
  private var request: String?
  private var spec: Thumbnail?
  private var renderedSize = CGSize.zero
  private var running: MKMapSnapshotter?

  func configure(_ json: String) {
    guard json != request else { return }
    clearSnapshot()
    request = json
    spec = try? JSONDecoder().decode(Thumbnail.self, from: Data(json.utf8))
    setNeedsLayout()
  }

  private func clearSnapshot() {
    let old = running
    running = nil
    old?.cancel()
    image = nil
    renderedSize = .zero
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    if window == nil { clearSnapshot() } else { setNeedsLayout() }
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    let size = bounds.size
    guard window != nil, let spec, let rect = spec.rect, renderedSize != size,
          size.width >= 48, size.height >= 48, size.width <= 1600, size.height <= 500 else { return }
    clearSnapshot()
    renderedSize = size
    let options = MKMapSnapshotter.Options()
    options.mapRect = rect
    options.size = size
    options.traitCollection = UITraitCollection(traitsFrom: [
      traitCollection,
      UITraitCollection(userInterfaceStyle: spec.dark ? .dark : .light),
      UITraitCollection(displayScale: min(2, max(1, traitCollection.displayScale)))
    ])
    if #available(iOS 17.0, *) {
      if spec.satellite {
        options.preferredConfiguration = MKHybridMapConfiguration(elevationStyle: .flat)
      } else {
        options.preferredConfiguration = MKStandardMapConfiguration(elevationStyle: .flat, emphasisStyle: .muted)
      }
    } else {
      options.mapType = spec.satellite ? .hybrid : .mutedStandard
    }
    let job = MKMapSnapshotter(options: options)
    running = job
    job.start { [weak self, weak job] result, _ in
      guard let self, let job, self.running === job else { return }
      self.running = nil
      if let result { self.image = spec.draw(result) }
    }
  }
}
