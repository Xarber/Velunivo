#!/bin/bash
# SPDX-License-Identifier: AGPL-3.0-only
# The app is the existing simulator artifact. Only the XCTest runner is compiled.
set -euo pipefail
device=${1:?Pass the identifier of the owned simulator}
[[ "$device" =~ ^[0-9A-Fa-f-]{36}$ ]]
shift
options=(-maximum-concurrent-test-simulator-destinations 1)
for method in "$@"; do
  [[ "$method" =~ ^test[A-Za-z0-9]+$ ]]
  options+=("-only-testing:SheetCheck/ExploreSheetUITests/$method")
done
work=$(mktemp -d "${RUNNER_TEMP:-${TMPDIR:-/tmp}}/velunivo-sheet.XXXXXXXX")
mkdir -p artifacts/sheet-results
cp tests/ios/ExploreSheetUITests.swift "$work/"
if ! ruby -rxcodeproj -e '' 2>/dev/null; then
  # The hosted macOS images ship xcodeproj with CocoaPods.
  export PATH="$(brew --prefix ruby)/bin:$PATH"
  export GEM_HOME="$(brew --prefix cocoapods)/libexec"
fi
(
  cd "$work"
  ruby -rxcodeproj <<'RUBY'
project = Xcodeproj::Project.new('SheetCheck.xcodeproj')
tests = project.new_target(:ui_test_bundle, 'SheetCheck', :ios, '16.4')
tests.source_build_phase.add_file_reference(project.new_file('ExploreSheetUITests.swift'))
tests.build_configurations.each do |config|
  config.build_settings.merge!(
    'SWIFT_VERSION' => '5.0', 'GENERATE_INFOPLIST_FILE' => 'YES',
    'PRODUCT_BUNDLE_IDENTIFIER' => 'app.velunivo.sheetcheck',
    'TARGETED_DEVICE_FAMILY' => '1,2'
  )
end
project.save
scheme = Xcodeproj::XCScheme.new
scheme.configure_with_targets(nil, tests)
scheme.save_as(project.path, 'SheetCheck')
RUBY
)
export_results() {
  if [[ -d "$work/check.xcresult" ]]; then
    xcrun xcresulttool export attachments --path "$work/check.xcresult" \
      --output-path artifacts/sheet-results
  fi
}
trap export_results EXIT
xcodebuild test -project "$work/SheetCheck.xcodeproj" -scheme SheetCheck \
  -derivedDataPath "$work/derived" -destination "id=$device" \
  -resultBundlePath "$work/check.xcresult" -parallel-testing-enabled NO \
  "${options[@]}" 2>&1 | tee artifacts/sheet-tests.log
