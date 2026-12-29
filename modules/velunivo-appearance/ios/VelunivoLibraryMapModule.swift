// SPDX-License-Identifier: AGPL-3.0-only
import ExpoModulesCore
import UIKit

public final class VelunivoLibraryMapModule: Module {
  public func definition() -> ModuleDefinition {
    Name("VelunivoLibraryMap")
    View(VelunivoLibraryMapView.self) {
      Prop("request") { (view: VelunivoLibraryMapView, request: String) in
        view.preview.configure(request)
      }
    }
  }
}

final class VelunivoLibraryMapView: ExpoView {
  let preview = LibrarySnapshotView()

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    preview.isUserInteractionEnabled = false
    addSubview(preview)
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    preview.frame = bounds
  }
}
