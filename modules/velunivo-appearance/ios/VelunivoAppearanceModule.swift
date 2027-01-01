import ExpoModulesCore
import UIKit
public class VelunivoAppearanceModule: Module {
 private weak var mapTabs: UITabBarController?
 private var mapTools: UIStackView?
 private var toolSignature = ""
 private weak var accessoryTabs: UITabBarController?
 private var railAccessory: AnyObject?
 private var previousAccessory: AnyObject?
 private var railSignature = ""
 private func activeWindow() -> UIWindow? {
  let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
  return scenes.filter { $0.activationState == .foregroundActive }.flatMap { $0.windows }.first { $0.isKeyWindow }
   ?? scenes.flatMap { $0.windows }.first { $0.isKeyWindow }
 }
 private func clearRailTools() {
  if #available(iOS 26.0, *), let tabs = accessoryTabs, tabs.bottomAccessory === railAccessory {
   tabs.setBottomAccessory(previousAccessory as? UITabAccessory, animated:false)
  }
  accessoryTabs = nil; railAccessory = nil; previousAccessory = nil; railSignature = ""
 }
 private func actionStack(_ rows: [[String:String]], color:String) -> UIStackView {
  let stack = UIStackView(); stack.axis = .horizontal; stack.alignment = .center; stack.distribution = .fillEqually
  var value:UInt64 = 0; Scanner(string:color.replacingOccurrences(of:"#",with:"")).scanHexInt64(&value)
  let tint = UIColor(red:CGFloat((value >> 16)&255)/255,green:CGFloat((value >> 8)&255)/255,blue:CGFloat(value&255)/255,alpha:1)
  for row in rows.prefix(5) {
   guard let id = row["id"], let symbol = row["symbol"] else { continue }
   let button = UIButton(type:.system); button.tintColor = tint; button.accessibilityLabel = row["label"]
   button.setImage(UIImage(systemName:symbol,withConfiguration:UIImage.SymbolConfiguration(pointSize:22)),for:.normal)
   button.addAction(UIAction { [weak self] _ in self?.sendEvent("onMapAction",["id":id]) },for:.touchUpInside)
   button.heightAnchor.constraint(equalToConstant:44).isActive = true
   button.widthAnchor.constraint(greaterThanOrEqualToConstant:44).isActive = true
   stack.addArrangedSubview(button)
  }
  return stack
 }
 private func railTools(_ rows: [[String:String]], color:String, tabs:UITabBarController) -> Bool {
  guard #available(iOS 26.0, *), let window = tabs.view.window else { clearRailTools(); return false }
  let rail = tabs.tabBar.convert(tabs.tabBar.bounds,to:window)
  guard !rows.isEmpty, !tabs.isTabBarHidden, rail.height > rail.width else { clearRailTools(); return false }
  let signature = rows.map { ($0["id"] ?? "") + ($0["symbol"] ?? "") + ($0["label"] ?? "") }.joined(separator:"|") + color
  if accessoryTabs === tabs, railSignature == signature, tabs.bottomAccessory === railAccessory { return true }
  clearRailTools()
  // The tab controller owns placement and hit testing. Never move an outer
  // UINavigationController toolbar over the adaptive system tab rail.
  previousAccessory = tabs.bottomAccessory
  let accessory = UITabAccessory(contentView:actionStack(rows,color:color))
  accessoryTabs = tabs; railAccessory = accessory; railSignature = signature
  tabs.setBottomAccessory(accessory,animated:false)
  return true
 }
 private func tabController(_ root: UIViewController?) -> UITabBarController? {
  guard let root else { return nil }
  if let tabs = root as? UITabBarController { return tabs }
  if let presented = root.presentedViewController, let tabs = tabController(presented) { return tabs }
  for child in root.children { if let tabs = tabController(child) { return tabs } }
  return nil
 }
 public func definition() -> ModuleDefinition {
  Name("VelunivoAppearance")
  Events("onMapAction")
  Constant("supportsGripScroll") { true }
  Constant("supportsPanelScroll") { true }
  View(SheetGripScrollView.self) {
   Events("onGripScroll")
   Prop("panelScrollEnabled") { (view: SheetGripScrollView, enabled: Bool) in
    view.panelScrollEnabled = enabled
   }
  }
  AsyncFunction("setTabsHidden") { (hidden: Bool) in
   guard let tabs = self.tabController(self.activeWindow()?.rootViewController) else { return }
   if #available(iOS 18.0, *) {
    if #available(iOS 26.0, *) { tabs.tabBarMinimizeBehavior = .never }
    if tabs.isTabBarHidden != hidden { tabs.setTabBarHidden(hidden,animated:false) }
   }
   else { tabs.tabBar.isHidden = hidden }
  }.runOnQueue(.main)
  AsyncFunction("setMapSidebarActions") { (rows: [[String: String]], color: String) -> Bool in
   guard #available(iOS 18.0, *) else { return false }
   let root = self.activeWindow()?.rootViewController
   guard let tabs = self.tabController(root) else { return false }
   let visible = mapSidebarAvailable(tabs) && !tabs.sidebar.isHidden
   if rows.isEmpty || !visible {
    if tabs.sidebar.bottomBarView === self.mapTools { tabs.sidebar.bottomBarView = nil }
    self.mapTools = nil; self.toolSignature = ""; return self.railTools(rows, color: color, tabs: tabs)
   }
   self.clearRailTools()
   let signature = rows.description + color
   if self.mapTabs === tabs && self.toolSignature == signature && tabs.sidebar.bottomBarView === self.mapTools { return true }
   if let old = self.mapTabs, old !== tabs, old.sidebar.bottomBarView === self.mapTools { old.sidebar.bottomBarView = nil }
   let stack = UIStackView(); stack.axis = .horizontal; stack.alignment = .center; stack.distribution = .fillEqually
   stack.directionalLayoutMargins = NSDirectionalEdgeInsets(top: 6, leading: 8, bottom: 6, trailing: 8); stack.isLayoutMarginsRelativeArrangement = true
   var value: UInt64 = 0; Scanner(string: color.replacingOccurrences(of: "#", with: "")).scanHexInt64(&value)
   let tint = UIColor(red: CGFloat((value >> 16) & 255)/255, green: CGFloat((value >> 8) & 255)/255, blue: CGFloat(value & 255)/255, alpha: 1)
   for row in rows.prefix(5) {
    guard let id = row["id"], let symbol = row["symbol"] else { continue }
    let button = UIButton(type: .system); button.tintColor = tint; button.accessibilityLabel = row["label"]
    button.setImage(UIImage(systemName: symbol, withConfiguration: UIImage.SymbolConfiguration(pointSize: 22)), for: .normal)
    button.addAction(UIAction { [weak self] _ in self?.sendEvent("onMapAction", ["id": id]) }, for: .touchUpInside)
    button.heightAnchor.constraint(equalToConstant: 44).isActive = true; stack.addArrangedSubview(button)
   }
   self.mapTabs = tabs; self.mapTools = stack; self.toolSignature = signature
   tabs.sidebar.bottomBarView = stack
   return true
  }.runOnQueue(.main)
  AsyncFunction("mapChrome") { () -> [String: Double] in
   guard let window = self.activeWindow() else { return [:] }
   func findBar(_ view: UIView) -> UITabBar? {
    if let bar = view as? UITabBar, !bar.isHidden, bar.alpha > 0 { return bar }
    for child in view.subviews { if let bar = findBar(child) { return bar } }
    return nil
   }
   let safe = window.safeAreaInsets
   var metrics: [String: Double] = ["safeTop":Double(safe.top),"safeLeft":Double(safe.left),"safeRight":Double(safe.right)]
   if let bar = findBar(window) {
    let rect = bar.convert(bar.bounds, to: window)
    if rect.midY < window.bounds.midY { metrics["barTop"] = Double(rect.minY); metrics["barBottom"] = Double(rect.maxY) }
   }
   return metrics
  }.runOnQueue(.main)
  AsyncFunction("setIcon") { (theme: String, promise: Promise) in
   let icons = ["sky":"VelunivoSky", "sunset":"VelunivoSunset", "forest":"VelunivoForest", "dusk":"VelunivoDusk"]
   guard theme == "default" || icons[theme] != nil else { promise.reject("ICON", "Unsupported icon"); return }
   guard UIApplication.shared.supportsAlternateIcons else { promise.resolve(false); return }
   let icon = icons[theme]
   guard UIApplication.shared.alternateIconName != icon else { promise.resolve(true); return }
   UIApplication.shared.setAlternateIconName(icon) { error in
    if let error = error { promise.reject("ICON", error.localizedDescription) }
    else { promise.resolve(true) }
   }
  }.runOnQueue(.main)
 }
}

// Only pointer scrolling belongs to this view. Finger drags stay with
// the sheet's existing recognizer, including when a field has focus.
final class SheetGripScrollView: ExpoView, UIGestureRecognizerDelegate {
  let onGripScroll = EventDispatcher()
  var panelScrollEnabled = true

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    let scroll = UIPanGestureRecognizer(target: self, action: #selector(scrollGrip(_:)))
    scroll.allowedScrollTypesMask = .all
    scroll.allowedTouchTypes = []
    scroll.cancelsTouchesInView = false
    scroll.delegate = self
    addGestureRecognizer(scroll)
  }

  func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer, shouldReceive event: UIEvent) -> Bool {
    panelScrollEnabled && event.type == .scroll && event.modifierFlags.intersection([.command, .control, .alternate, .shift]).isEmpty
  }

  override func gestureRecognizerShouldBegin(_ gestureRecognizer: UIGestureRecognizer) -> Bool {
    guard let pan = gestureRecognizer as? UIPanGestureRecognizer else { return true }
    let motion = pan.translation(in: window)
    return abs(motion.y) > abs(motion.x)
  }

  // A nested list should wait for this scroll-only recognizer. Otherwise
  // UIKit also moves its content before the panel has reached the top.
  func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer,
                         shouldBeRequiredToFailBy other: UIGestureRecognizer) -> Bool {
    guard let list = other.view as? UIScrollView, list.isDescendant(of: self) else { return false }
    return panelScrollEnabled && other === list.panGestureRecognizer
  }

  @objc private func scrollGrip(_ scroll: UIPanGestureRecognizer) {
    let delta = scroll.translation(in: window)
    scroll.setTranslation(.zero, in: window)
    if abs(delta.y) > abs(delta.x) {
      onGripScroll(["deltaY": delta.y])
    }
  }
}
