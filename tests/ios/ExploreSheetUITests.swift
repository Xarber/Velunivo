// SPDX-License-Identifier: AGPL-3.0-only
import XCTest
import CoreLocation

final class ExploreSheetUITests: XCTestCase {
    private let app = XCUIApplication(bundleIdentifier: "app.velunivo.mobile")

    private func capture(_ name: String) {
        let frame = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        frame.name = name
        frame.lifetime = .keepAlways
        add(frame)
    }

    override func tearDown() {
        if (testRun?.totalFailureCount ?? 0) > 0 {
            capture("last-frame")
            // Only the disposable fixture runs here. Include the actual
            // accessibility hierarchy rather than just the failed query.
            let tree = XCTAttachment(string: app.debugDescription)
            tree.name = "Last simulator view"
            tree.lifetime = .keepAlways
            add(tree)
        }
        app.terminate()
        XCUIDevice.shared.orientation = .portrait
        super.tearDown()
    }

    override func setUp() {
        super.setUp()
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        let skip = app.buttons["Skip tour"].firstMatch
        let record = app.buttons["Record trip"].firstMatch
        let home = XCTNSPredicateExpectation(predicate: NSPredicate { _,_ in
            skip.exists || record.exists
        }, object: app)
        XCTAssertEqual(XCTWaiter.wait(for: [home], timeout: 45), .completed)
        if skip.exists {
            landscape(.landscapeLeft)
            // A clipped introduction must fail the test without preventing
            // the remaining tabs, recorder and directions from being tested.
            continueAfterFailure = true
            let descriptions = ["Compare bicycle and road routes", "Choose your vehicle",
                                "Follow directions", "Check road signs"]
            for (index, description) in descriptions.enumerated() {
                let copy = app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH %@", description)).firstMatch
                let last = index == descriptions.count - 1
                let advance = app.buttons[last ? "Let’s ride" : "Continue"].firstMatch
                ready(copy, "First-run explanation \(index + 1)")
                ready(advance, "First-run action \(index + 1)")
                capture(index == 0 ? "landscape-tour" : "landscape-tour-\(index + 1)")
                guard copy.exists, advance.isHittable else { break }
                XCTAssertLessThanOrEqual(copy.frame.maxY, advance.frame.minY)
                if !last { advance.tap() }
            }
            continueAfterFailure = false
            XCUIDevice.shared.orientation = .portrait
            ready(skip, "Close welcome")
            skip.tap()
            // A cold MapKit startup on the hosted simulator can take an
            // entire accessibility snapshot cycle. Establish that the
            // introduction has actually closed before querying the map.
            XCTAssertTrue(skip.waitForNonExistence(timeout: 30))
        }
        ready(record, "Explore is ready")
    }

    private func ready(_ element: XCUIElement, _ label: String) {
        let visible = NSPredicate { _, _ in element.exists && element.isHittable }
        let expectation = XCTNSPredicateExpectation(predicate: visible, object: element)
        XCTAssertEqual(XCTWaiter.wait(for: [expectation], timeout: 14), .completed, label)
    }

    private func landscape(_ orientation: UIDeviceOrientation) {
        XCUIDevice.shared.orientation = orientation
        let rotated = XCTNSPredicateExpectation(predicate: NSPredicate { _,_ in
            self.app.frame.width > self.app.frame.height
        }, object: app)
        XCTAssertEqual(XCTWaiter.wait(for: [rotated], timeout: 12), .completed)
    }

    // Keep fast entry as one event, but target the keyboard after its
    // landscape transition. Never repair or retry partial text in a test.
    private func focusForTyping(_ field: XCUIElement) {
        field.tap()
        let keyboard = app.keyboards.firstMatch
        if keyboard.waitForExistence(timeout: 4) {
            let visible = XCTNSPredicateExpectation(predicate: NSPredicate { _, _ in
                let keys = keyboard.frame
                return keys.height > 40 && keys.maxY <= self.app.frame.maxY + 1 &&
                    field.frame.maxY <= keys.minY + 1
            }, object: field)
            XCTAssertEqual(XCTWaiter.wait(for: [visible], timeout: 8), .completed, "Editor above the keyboard")
        }
    }

    // The automatic recording prompt may appear after the first GPS fix.
    // Keep this test at the simulator's existing foreground-only permission.
    private func keepWhileUsing() {
        #if targetEnvironment(simulator)
        let system = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        let keep = system.alerts.buttons["Keep Only While Using"].firstMatch
        if keep.waitForExistence(timeout: 4) {
            capture("landscape-location-request")
            keep.tap()
            XCTAssertTrue(keep.waitForNonExistence(timeout: 5))
        }
        #endif
    }

    private func checkRideReturn(_ label: String, _ controls: XCUIElement, _ name: String) {
        let settings = app.buttons["Settings"].firstMatch
        ready(settings, "Settings in ride toolbar")
        settings.tap()
        let back = app.buttons[label].firstMatch
        ready(back, label)
        XCTAssertGreaterThan(app.frame.width, app.frame.height)
        XCTAssertTrue(app.frame.contains(back.frame))
        capture(name + "-settings")
        back.tap()
        checkColumn(controls, name + "-return")
    }

    private func tab(_ label: String) {
        // The iPad's floating strip can be exposed outside the tab bar
        // subtree. Look for its visible label, then verify the destination.
        let phoneTab = app.tabBars.buttons[label].firstMatch
        let labeled = app.descendants(matching: .any).matching(NSPredicate(format: "label == %@ OR identifier == %@", label, label))
        let target = phoneTab.exists && phoneTab.isHittable ? phoneTab :
            labeled.allElementsBoundByIndex.first(where: { $0.isHittable }) ?? labeled.firstMatch
        if !target.exists || !target.isHittable {
            let tree = XCTAttachment(string: app.debugDescription)
            tree.name = "Simulator tab hierarchy"
            add(tree)
        }
        ready(target, "Select " + label)
        target.tap()
        XCTAssertGreaterThan(app.frame.width, app.frame.height)
    }

    private func checkDownloadArea(_ screenshot:String) {
        let name = app.textFields["Map name"].firstMatch
        let download = app.buttons["Download area"].firstMatch
        // A world-scale crop still displays both controls. Our simulated
        // location must produce a valid download without a manual zoom.
        let usable = XCTNSPredicateExpectation(predicate: NSPredicate { _, _ in
            download.exists && download.isEnabled && download.isHittable
        }, object: download)
        let result = XCTWaiter.wait(for: [usable], timeout: 15)
        checkColumn(name, screenshot)
        XCTAssertEqual(result, .completed, "Expected a local area inside the download size limit")
        XCTAssertTrue(download.isEnabled)
        XCTAssertTrue(app.frame.contains(download.frame))
    }

    func testLandscapeLibrary() {
        landscape(.landscapeRight)
        tab("Library")
        let places = app.buttons["Saved Places"].firstMatch
        ready(places, "Library first row")
        capture("landscape-library")
        // The layout is a scrollable list. It must remain scrollable even
        // when there are no saved rides or offline packs yet.
        let maps = app.buttons["Downloaded Maps"].firstMatch
        // A whole-window swipe can start behind the floating system tabs.
        // Drag between visible rows, then check the last row is reachable.
        let start = app.coordinate(withNormalizedOffset: CGVector(dx: 0.45, dy: 0.65))
        let end = app.coordinate(withNormalizedOffset: CGVector(dx: 0.45, dy: 0.21))
        for _ in 0..<2 where !maps.exists || !maps.isHittable {
            start.press(forDuration: 0.1, thenDragTo: end, withVelocity: .slow, thenHoldForDuration: 0.3)
        }
        capture("landscape-library-scrolled")
        ready(maps, "Library last row")
        maps.tap()
        let download = app.buttons["Download a map area"].firstMatch
        ready(download, "Select an offline area")
        #if targetEnvironment(simulator)
        XCUIDevice.shared.location = XCUILocation(location: CLLocation(latitude: 45.46468, longitude: 9.19011))
        #endif
        download.tap()
        checkDownloadArea("landscape-download")
        landscape(.landscapeLeft)
        checkDownloadArea("landscape-download-reversed")
        let name = app.textFields["Map name"].firstMatch
        focusForTyping(name)
        name.typeText("2027")
        let edited = XCTNSPredicateExpectation(predicate: NSPredicate { _, _ in
            (name.value as? String)?.contains("2027") == true
        }, object: name)
        let result = XCTWaiter.wait(for: [edited], timeout: 5)
        capture("landscape-download-name")
        XCTAssertEqual(result, .completed, "Map name retained the entire edit")
        if app.keyboards.firstMatch.exists {
            XCTAssertLessThanOrEqual(name.frame.maxY, app.keyboards.firstMatch.frame.minY + 1)
        }
        let back = app.buttons["Back to Downloaded Maps"].firstMatch
        ready(back, "Leave without downloading")
        XCTAssertTrue(app.frame.contains(back.frame))
        XCTAssertGreaterThanOrEqual(back.frame.height, 44)
        if app.keyboards.firstMatch.exists {
            XCTAssertLessThanOrEqual(back.frame.maxY, app.keyboards.firstMatch.frame.minY)
        }
        back.tap()
        ready(download, "Returned to maps")
    }

    func testLandscapeVehicles() {
        landscape(.landscapeLeft)
        tab("Vehicles")
        let add = app.buttons["Add vehicle"].firstMatch
        ready(add, "Garage")
        capture("landscape-vehicles")
        add.tap()
        let cancel = app.buttons["Cancel"].firstMatch
        ready(cancel, "Dismiss the vehicle menu")
        XCTAssertGreaterThan(app.frame.width, app.frame.height)
        capture("landscape-vehicle-menu")
        cancel.tap()
        XCTAssertTrue(cancel.waitForNonExistence(timeout: 5))
    }

    func testLandscapePlaceEditor() throws {
        landscape(.landscapeLeft)
        let url = try XCTUnwrap(URL(string: "velunivo://offline/places"))
        app.open(url)
        let map = app.buttons["Pick Place address on map"].firstMatch
        ready(map, "Map picker in Saved Places")
        #if targetEnvironment(simulator)
        XCUIDevice.shared.location = XCUILocation(location: CLLocation(latitude: 45.46468, longitude: 9.19011))
        #endif
        map.tap()
        let close = app.buttons["Close place map"].firstMatch
        // Confirm that the map itself has mounted after the modal transition.
        ready(app.buttons["Use satellite map"].firstMatch, "Place picker rendered")
        ready(close, "Close place picker")
        XCTAssertGreaterThan(app.frame.width, app.frame.height)
        XCTAssertTrue(app.frame.contains(close.frame))
        capture("landscape-place-map")
        landscape(.landscapeRight)
        ready(close, "Close place picker after rotation")
        close.tap()
        let field = app.textFields["Place name"].firstMatch
        ready(field, "Return to the place editor")
        focusForTyping(field)
        field.typeText("Park")
        // Geometry alone passed on an iPad with only "P" in this field.
        // Keep the frame even on failure so a delayed keyboard event and
        // a genuinely truncated value can be distinguished.
        let typed = XCTNSPredicateExpectation(predicate: NSPredicate { _, _ in
            field.value as? String == "Park"
        }, object: field)
        let input = XCTWaiter.wait(for: [typed], timeout: 5)
        capture("landscape-place-keyboard")
        XCTAssertEqual(input, .completed, "Place name input")
        XCTAssertEqual(field.value as? String, "Park")
        XCTAssertGreaterThan(app.frame.width, app.frame.height)
        XCTAssertTrue(app.frame.contains(field.frame))
        if app.keyboards.firstMatch.exists {
            XCTAssertLessThanOrEqual(field.frame.maxY, app.keyboards.firstMatch.frame.minY + 1)
        }
        // Leave the form unsaved. No address lookup or account is required.
    }

    func testLandscapeSearch() {
        landscape(.landscapeRight)
        tab("Settings")
        let search = app.descendants(matching: .any)["Search settings"].firstMatch
        if !search.waitForExistence(timeout: 4) || !search.isHittable {
            let origin = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.68))
            let target = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.38))
            origin.press(forDuration: 0.1, thenDragTo: target, withVelocity: .slow, thenHoldForDuration: 0.2)
        }
        ready(search, "Settings search")
        capture("landscape-settings")
        focusForTyping(search)
        search.typeText("battery")
        let clear = app.buttons["Clear search"].firstMatch
        ready(clear, "Clear search with the keyboard open")
        XCTAssertGreaterThan(app.frame.width, app.frame.height)
        capture("landscape-settings-results")
        // The clear button alone cannot tell us whether the input lost
        // letters during the transition from account details to results.
        XCTAssertEqual(search.value as? String, "battery")
        if app.keyboards.firstMatch.exists {
            XCTAssertLessThanOrEqual(search.frame.maxY, app.keyboards.firstMatch.frame.minY + 1)
        }
        clear.tap()
        XCTAssertTrue(clear.waitForNonExistence(timeout: 5))
        let keyboard = app.keyboards.firstMatch
        if keyboard.exists {
            for letter in ["g","p","s"] {
                let key = keyboard.keys.matching(NSPredicate(format: "label ==[c] %@", letter)).firstMatch
                ready(key, "On-screen key " + letter)
                key.tap()
            }
            XCTAssertEqual(search.value as? String, "gps")
            capture("landscape-key-taps")
            clear.tap()
            XCTAssertTrue(clear.waitForNonExistence(timeout: 5))
        }
    }

    // The test runner creates a fresh, disposable simulator for this suite.
    // Reach the built-in sample through the real controls, leaving the
    // app's storage format and the signed-in user's data out of the test.
    #if targetEnvironment(simulator)
    // Recorded rides add a native map accessory above the iPhone tab bar.
    // A calculation of the sheet height alone cannot catch an incorrect
    // anchor. Compare the rendered player and the system buttons instead.
    private func checkPortraitPlayer(_ screenshot: String, hasMapAccessory: Bool) {
        let play = app.buttons["Replay"].firstMatch
        let folded = app.buttons["Expand replay"].firstMatch
        ready(folded, "Collapsed replay")
        capture(screenshot)
        ready(play, "All playback buttons must stay above the bars")
        XCTAssertTrue(app.frame.contains(play.frame))
        if app.frame.width < 700 {
            let library = app.tabBars.buttons["Library"].firstMatch
            ready(library, "Library tab")
            XCTAssertLessThan(play.frame.maxY, library.frame.minY)
            if hasMapAccessory {
                let map = app.buttons.matching(NSPredicate(format: "label IN %@",
                    ["Use 3D tilted map", "Use flat map", "Show full route"])).firstMatch
                ready(map, "Map toolbar")
                XCTAssertLessThan(play.frame.maxY, map.frame.minY, "The toolbar must clear the timeline and play row")
            }
        }
    }

    func testRecordedReplayOffset() {
        app.buttons["Record trip"].firstMatch.tap()
        let start = app.buttons["Start recording"].firstMatch
        ready(start, "Recording setup")
        // Use the ordinary recorder and Library on the disposable device.
        // Travel far enough to pass the short-ride filter and exercise seek.
        func fix(_ step: Int) {
            let point = CLLocationCoordinate2D(latitude: 45.4642 + Double(step) * 0.000048, longitude: 9.1900)
            let location = CLLocation(coordinate: point, altitude: 125, horizontalAccuracy: 4,
                                      verticalAccuracy: 5, course: 0, speed: 5, timestamp: Date())
            XCUIDevice.shared.location = XCUILocation(location: location)
        }
        fix(0)
        let enabled = XCTNSPredicateExpectation(predicate: NSPredicate { _, _ in start.isEnabled }, object: start)
        XCTAssertEqual(XCTWaiter.wait(for: [enabled], timeout: 15), .completed)
        start.tap()
        keepWhileUsing()
        let finish = app.buttons["Finish recording"].firstMatch
        ready(finish, "Recorder started")
        for step in 1...35 {
            Thread.sleep(forTimeInterval: 1.05)
            fix(step)
        }
        finish.tap()
        let open = app.buttons["Replay recorded ride"].firstMatch
        ready(open, "The simulated trip is saved")
        open.tap()
        let fold = app.buttons["Collapse replay"].firstMatch
        ready(fold, "Open recorded ride")
        let seek = app.buttons["Forward 30 seconds"].firstMatch
        ready(seek, "Skip while open")
        capture("recorded-replay-open")
        fold.tap()
        checkPortraitPlayer("recorded-replay-folded", hasMapAccessory: true)
        seek.tap()
        XCTAssertTrue(app.buttons["Back 30 seconds"].firstMatch.isEnabled)
        app.buttons["Replay"].firstMatch.tap()
        ready(app.buttons["Pause"].firstMatch, "Tap Play above the map toolbar")
    }

    func testTimelineWithSampleMemory() throws {
        landscape(.landscapeRight)
        tab("Settings")
        let version = app.buttons["App version"].firstMatch
        let start = app.coordinate(withNormalizedOffset: CGVector(dx: 0.45, dy: 0.69))
        let finish = app.coordinate(withNormalizedOffset: CGVector(dx: 0.45, dy: 0.20))
        func scroll() {
            start.press(forDuration: 0.1, thenDragTo: finish, withVelocity: .fast, thenHoldForDuration: 0)
        }
        for _ in 0..<6 where !version.exists || !version.isHittable { scroll() }
        ready(version, "App version")
        // The native scroll view can consume the first contact during
        // deceleration. Send distinct presses on the visible label so
        // Pressable receives all three releases in the rolling window.
        let label = version.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
        capture("landscape-version")
        for _ in 0..<3 { label.press(forDuration: 0.14) }
        let developer = app.switches["Developer Mode"].firstMatch
        if !developer.waitForExistence(timeout: 3) || !developer.isHittable { scroll() }
        ready(developer, "Local developer options")
        if developer.value as? String != "1" { developer.tap() }
        XCTAssertTrue(app.buttons["Developer Options"].firstMatch.waitForExistence(timeout: 5))
        app.open(try XCTUnwrap(URL(string: "velunivo://settings/developer-simulation")))
        let sample = app.switches["Show sample data"].firstMatch
        // The Settings stack may preserve the previous scroll position.
        // Return to the top of the list if we opened below the toggle.
        if !sample.waitForExistence(timeout: 3) || !sample.isHittable {
            finish.press(forDuration: 0.1, thenDragTo: start, withVelocity: .fast, thenHoldForDuration: 0)
        }
        ready(sample, "Use local sample data")
        if sample.value as? String != "1" { sample.tap() }
        let enabled = XCTNSPredicateExpectation(predicate: NSPredicate { _, _ in
            sample.value as? String == "1"
        }, object: sample)
        XCTAssertEqual(XCTWaiter.wait(for: [enabled], timeout: 5), .completed, "Sample data enabled")
        capture("landscape-sample-switch")
        app.open(try XCTUnwrap(URL(string: "velunivo://offline/memories?id=sample-memory-0")))
        let play = app.buttons["Replay"].firstMatch
        let seek = app.buttons["Forward 30 seconds"].firstMatch
        let collapse = app.buttons["Collapse replay"].firstMatch
        checkColumn(play, "landscape-memory")
        let grip = app.descendants(matching: .any)["explore-sheet-grip"].firstMatch
        ready(grip, "Memory uses the shared draggable panel")
        ready(seek, "Skip forward")
        seek.tap()
        let rewind = app.buttons["Back 30 seconds"].firstMatch
        ready(rewind, "Skip back")
        XCTAssertTrue(rewind.isEnabled)
        play.tap()
        let pause = app.buttons["Pause"].firstMatch
        ready(pause, "Replay started")
        ready(collapse, "Collapse the replay panel")
        collapse.tap()
        ready(app.buttons["Expand replay"].firstMatch, "Reopen the replay panel")
        landscape(.landscapeLeft)
        checkColumn(pause, "landscape-memory-playing")
        pause.tap()
        ready(play, "Paused after rotation")
        let low = grip.frame.midY
        let handle = grip.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
        handle.press(forDuration: 0.15, thenDragTo: handle.withOffset(CGVector(dx: 0, dy: -min(180, low - 14))),
                     withVelocity: .fast, thenHoldForDuration: 0)
        ready(collapse, "Replay controls expanded")
        XCTAssertLessThan(grip.frame.midY, low - 12, "Dragging the handle exposes the list")
        ready(play, "Play remains reachable after a drag")
        let list = app.descendants(matching: .any)["explore-sheet-scroll"].firstMatch
        XCTAssertTrue(list.waitForExistence(timeout: 5))
        let rider = app.staticTexts["Sample · Alex"].firstMatch
        let from = list.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.84))
        let to = from.withOffset(CGVector(dx: 0, dy: -152))
        if !rider.exists || !rider.isHittable {
            from.press(forDuration: 0.1, thenDragTo: to, withVelocity: .slow, thenHoldForDuration: 0.25)
        }
        ready(rider, "First rider")
        ready(play, "Playback is pinned above rider details")
        capture("landscape-memory-riders")
        XCUIDevice.shared.orientation = .portrait
        ready(collapse, "Reopen the portrait layout")
        collapse.tap()
        checkPortraitPlayer("portrait-memory-folded", hasMapAccessory: false)
        app.buttons["Back to Memories"].firstMatch.tap()
        XCTAssertTrue(play.waitForNonExistence(timeout: 5))
    }
    #endif

    private func checkColumn(_ element: XCUIElement, _ name: String) {
        ready(element, name)
        let bounds = element.frame
        XCTAssertGreaterThan(bounds.minX, 0)
        XCTAssertLessThan(bounds.maxX, app.frame.width * 0.68, "Keep the map usable")
        XCTAssertGreaterThanOrEqual(bounds.minY, 0)
        XCTAssertLessThanOrEqual(bounds.maxY, app.frame.height)
        capture(name)
    }

    func testPinnedActions() {
        let grip = app.descendants(matching: .any)["explore-sheet-grip"].firstMatch
        let record = app.buttons["Record trip"].firstMatch
        XCTAssertTrue(record.waitForExistence(timeout: 20))
        XCTAssertTrue(grip.waitForExistence(timeout: 10))
        XCTAssertTrue(record.isHittable)
        let bottom = record.frame.midY
        let start = grip.frame.midY
        let display = app.frame
        capture("compact")

        func drag(to y: CGFloat) {
            let from = grip.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
            let finish = from.withOffset(CGVector(dx: 0, dy: y - grip.frame.midY))
            from.press(forDuration: 0.1, thenDragTo: finish, withVelocity: .slow, thenHoldForDuration: 0.35)
        }
        func check(_ name: String) {
            capture(name)
            XCTAssertTrue(record.exists && record.isHittable)
            XCTAssertEqual(record.frame.midY, bottom, accuracy: 3)
        }
        drag(to: display.height * 0.43)
        check("middle")
        XCTAssertLessThan(grip.frame.midY, start - 60)
        XCTAssertGreaterThan(grip.frame.midY, display.height * 0.20)
        XCTAssertTrue(app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "Ride weather")).firstMatch.isHittable)
        // Exercise the body in both directions. Pulling only the grabber
        // would miss a nested list that swallowed the first upward swipe.
        let middleY = grip.frame.midY
        let rows = app.descendants(matching: .any)["explore-sheet-scroll"].firstMatch
        XCTAssertTrue(rows.waitForExistence(timeout: 8))
        func dragList(by distance: CGFloat) {
            let from = rows.coordinate(withNormalizedOffset: CGVector(dx: 0.035, dy: 0.5))
            let finish = from.withOffset(CGVector(dx: 0, dy: distance))
            from.press(forDuration: 0.1, thenDragTo: finish, withVelocity: .slow, thenHoldForDuration: 0.35)
        }
        let travel = middleY - display.height * 0.10
        dragList(by: -travel)
        check("expanded")
        XCTAssertLessThan(grip.frame.midY, display.height * 0.18)
        dragList(by: travel)
        check("body-return")
        XCTAssertEqual(grip.frame.midY, middleY, accuracy: 3)
        drag(to: start)
        check("restored")
        XCTAssertEqual(grip.frame.midY, start, accuracy: 3)

        // The small map search button shares this label. Use the footer.
        let plan = app.buttons.matching(identifier: "Plan a ride").allElementsBoundByIndex.first {
            abs($0.frame.midY - bottom) < 10
        }
        XCTAssertNotNil(plan)
        plan?.tap()
        XCTAssertTrue(app.buttons["Close planner"].firstMatch.waitForExistence(timeout: 10))
        capture("planner")

        landscape(.landscapeLeft)
        let close = app.buttons["Close planner"].firstMatch
        checkColumn(close, "landscape-planner")
        close.tap()
        let fold = app.buttons["Collapse ride controls"].firstMatch
        let expand = app.buttons["Expand ride controls"].firstMatch
        ready(fold, "Return from the open planner")
        fold.tap()
        ready(expand, "Compact home")
        checkColumn(record, "landscape-home")
        ready(grip, "Explore grip")
        let foldedY = grip.frame.midY
        XCTAssertGreaterThan(foldedY, app.frame.height * 0.3)
        drag(to: 24)
        ready(fold, "Expand home by dragging")
        XCTAssertLessThan(grip.frame.midY, foldedY - 50)
        checkColumn(record, "landscape-expanded")
        record.tap()
        let startRecording = app.buttons["Start recording"].firstMatch
        checkColumn(startRecording, "landscape-record-setup")
        let collapse = app.buttons["Collapse recording controls"].firstMatch
        ready(collapse, "Collapse setup")
        collapse.tap()
        checkColumn(startRecording, "landscape-record-compact")
        landscape(.landscapeRight)
        checkColumn(startRecording, "landscape-reversed")
        // The entire launch runs on a disposable device. Supply a new fix
        // instead of relying on the one set before XCTest was compiled.
        XCUIDevice.shared.location = XCUILocation(location: CLLocation(latitude: 45.46468, longitude: 9.19011))
        let enabled = XCTNSPredicateExpectation(predicate: NSPredicate { _,_ in startRecording.isEnabled }, object: startRecording)
        XCTAssertEqual(XCTWaiter.wait(for: [enabled], timeout: 15), .completed)
        startRecording.tap()
        keepWhileUsing()
        let controls = app.buttons["Recording controls"].firstMatch
        checkColumn(controls, "landscape-recording")
        let finish = app.buttons["Finish recording"].firstMatch
        ready(finish, "Finish is reachable before opening the recording panel")
        XCTAssertGreaterThanOrEqual(finish.frame.height, 43)
        XCTAssertLessThanOrEqual(finish.frame.maxY, controls.frame.minY)
        controls.tap()
        ready(collapse, "Expand recording")
        checkColumn(controls, "landscape-recording-open")
        XCUIDevice.shared.orientation = .portrait
        ready(controls, "Portrait recording")
        capture("recording-portrait")
        landscape(.landscapeLeft)
        checkRideReturn("Back to recording", controls, "landscape-recording")
    }

    func testSharedDirections() throws {
        landscape(.landscapeLeft)
        // A public Milan sample, generated with routeLink from the same five
        // points in test-shared-track.mts. No route service or user data.
        let route = try XCTUnwrap(URL(string: "velunivo://share/route?v=1#371.009bb4829f79ed3376b5.eF5dkMFuwyAQRH_F2jOKTEKxzbVVTz1UyjHygZpVjOqABRs1UeR_L46JI-UGb0ezM3uDzvtgrNOEEdTh0Gx4U3LOmXjbCClkvWvZDGvJZZNhU9UZit2C5DaDUmQgMlgElWhbBpF0oC_9gwMo-Dj7kwcG6MwDfevQ-WKPp9F6h2kWCcc51Q0IL5QU7zqEa0E9Fj7YY0o9FHQObpbaowO1ZWCdwQsozsDYtNB1CKoqy4mtJp_W2djfXWKvA5qCgu5-VxOxmqTX06ScUoU_fR29dbSket4ufV_rw5Br7ZclkfwIUzv9A5BYcAg"))
        app.open(route)
        let use = app.buttons["Use shared route"].firstMatch
        ready(use, "Shared route")
        capture("landscape-shared")
        use.tap()
        let start = app.buttons["Start ride"].firstMatch
        checkColumn(start, "landscape-route")
        XCUIDevice.shared.location = XCUILocation(location: CLLocation(latitude: 45.46468, longitude: 9.19011))
        start.tap()
        keepWhileUsing()
        let ride = app.buttons["Ride controls"].firstMatch
        checkColumn(ride, "landscape-navigation")
        let turn = app.buttons["Show upcoming directions"].firstMatch
        ready(turn, "Next turn")
        let expand = app.buttons["Expand ride controls"].firstMatch
        ready(expand, "Collapsed navigation header")
        XCTAssertLessThanOrEqual(turn.frame.maxY, expand.frame.minY, "Collapsed Trip must stay below the next turn")
        XCTAssertLessThanOrEqual(expand.frame.maxY, ride.frame.minY)
        turn.tap()
        let close = app.buttons["Close directions"].firstMatch
        ready(close, "Directions dialog")
        XCTAssertGreaterThan(app.frame.width, app.frame.height)
        capture("landscape-turns")
        close.tap()
        ready(ride, "Close directions")
        ride.tap()
        ready(app.buttons["Collapse ride controls"].firstMatch, "Open controls")
        checkColumn(ride, "landscape-navigation-open")
        landscape(.landscapeRight)
        checkColumn(ride, "landscape-navigation-reversed")
        checkRideReturn("Back to navigation", ride, "landscape-navigation")
    }
}
