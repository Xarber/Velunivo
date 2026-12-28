// SPDX-License-Identifier: AGPL-3.0-only
import UIKit

@available(iOS 18.0, *)
func mapSidebarAvailable(_ tabs: UITabBarController) -> Bool {
  // The iOS 26 SDK does not declare this member, even inside #available.
  #if compiler(>=6.4)
  if #available(iOS 27.0, *) { return tabs.sidebar.isAvailable }
  #endif
  return tabs.mode == .tabSidebar
}
