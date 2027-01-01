// SPDX-License-Identifier: AGPL-3.0-only
import XCTest

final class ExploreSheetUITests: XCTestCase {
    private let app = XCUIApplication(bundleIdentifier: "app.velunivo.mobile")

    private func capture(_ name: String) {
        let frame = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        frame.name = name
        frame.lifetime = .keepAlways
        add(frame)
    }

    override func tearDown() {
        if testRun?.hasSucceeded == false { capture("last-frame") }
        super.tearDown()
    }

    func testPinnedActions() {
        continueAfterFailure = false
        app.launchArguments = ["-AppleLanguages", "(en)", "-AppleLocale", "en_US"]
        app.launch()
        let skip = app.buttons["Skip tour"].firstMatch
        XCTAssertTrue(skip.waitForExistence(timeout: 45))
        skip.tap()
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
        drag(to: display.height * 0.09)
        check("expanded")
        XCTAssertLessThan(grip.frame.midY, display.height * 0.18)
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
    }
}
