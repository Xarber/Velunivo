#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-only
"""Exercise the actual exported Explore UI in a clean browser context."""
import argparse
import re
import time

from playwright.sync_api import expect, sync_playwright


def hourly_fixture():
    # Cover all local days even at midnight. Only test coordinates and
    # responses are visible to the browser. No real weather request is made.
    start = int(time.time() // 86400) * 86400 - 86400
    fields = {
        "temperature_2m": ("°C", 16),
        "apparent_temperature": ("°C", 15),
        "precipitation_probability": ("%", 10),
        "precipitation": ("mm", 0),
        "weather_code": ("wmo code", 1),
        "wind_speed_10m": ("km/h", 8),
        "wind_gusts_10m": ("km/h", 14),
        "is_day": ("", 1),
    }
    stamps = [start + h * 3600 for h in range(7 * 24)]
    units = {name: unit for name, (unit, _) in fields.items()}
    hours = {name: [value] * len(stamps) for name, (_, value) in fields.items()}
    return {"hourly_units": dict(units, time="unixtime"), "hourly": dict(hours, time=stamps)}


def strip_position(hour, x=None):
    return hour.evaluate("""(node, x) => {
        for (let el=node.parentElement; el; el=el.parentElement) {
            if (el.scrollWidth > el.clientWidth && /scroll|auto/.test(getComputedStyle(el).overflowX)) {
                if (x !== null) el.scrollLeft = x;
                return [el.scrollLeft, el.scrollWidth - el.clientWidth];
            }
        }
        throw new Error('Missing scrollable hourly strip');
    }""", x)


def check(browser, base, reduced):
    context = browser.new_context(
        viewport={"width": 393, "height": 852}, locale="en-US", timezone_id="Europe/Rome",
        geolocation={"latitude": 41.9, "longitude": 12.5, "accuracy": 5},
        permissions=["geolocation"], service_workers="block",
        reduced_motion="reduce" if reduced else "no-preference",
        color_scheme="light" if reduced else "dark",
    )
    requests = []

    def forecast(route):
        requests.append(route.request.url)
        route.fulfill(json=hourly_fixture(), headers={"Access-Control-Allow-Origin": "*"})

    context.route("https://api.open-meteo.com/**", forecast)
    context.route("https://api.met.no/**", lambda route: route.abort())
    page = context.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(base.rstrip("/") + "/?openApp=1", wait_until="domcontentloaded")
    page.get_by_role("button", name="Skip tour").click()
    trigger = page.get_by_role("button", name=re.compile("^Ride weather"))
    trigger.click()
    dialog = page.get_by_role("dialog", name="Ride weather")
    expect(dialog).to_be_visible()
    assert not requests, "Fetched forecast before consent"
    dialog.get_by_role("button", name="Enable ride weather").click()
    hours = dialog.locator("button[aria-pressed]")
    expect(hours.first).to_be_visible()
    assert len(requests) == 1 and "forecast_days=6" in requests[0]
    assert 23 <= hours.count() <= 28  # local DST and the late-night outlook

    for action in ("right arrow", "last hour", "deselect"):
        if action != "deselect":
            strip_position(hours.first, 0)
            hours.nth(1).click()
            expect(hours.nth(1)).to_have_attribute("aria-pressed", "true")
            strip_position(hours.first, 100000)
            # Let the throttled native/web scroll event propagate.
            page.wait_for_timeout(120)
        before, end = strip_position(hours.first)
        assert end > 0 and abs(before - end) < 2
        if action == "right arrow":
            dialog.get_by_role("button", name="Next hour").click()
        else:
            hours.last.click()
        expect(hours.last).to_have_attribute("aria-pressed", "false" if action == "deselect" else "true")
        page.wait_for_timeout(280)
        after, end = strip_position(hours.first)
        assert abs(after - before) < 2 and abs(after - end) < 2, (action, before, after, end)
        print(action, before, after)

    previous = dialog.get_by_role("button", name="Previous day")
    following = dialog.get_by_role("button", name="Next day")
    expect(previous).to_be_disabled()
    for day in range(1, 5):
        following.click()
        expect(hours.first).to_be_visible()
        if day == 1:
            expect(dialog.get_by_text("Tomorrow", exact=True)).to_be_visible()
        assert 23 <= hours.count() <= 25
    expect(following).to_be_disabled()
    for _ in range(4):
        previous.click()
    expect(dialog.get_by_text("Today", exact=True)).to_be_visible()
    expect(previous).to_be_disabled()
    # The tab bar is outside the Explore scene. Using the full window
    # height hides Weather details underneath it in short landscape.
    page.set_viewport_size({"width": 844, "height": 368})
    hours.last.click()
    details = dialog.get_by_role("button", name="Weather details", exact=True)
    assert dialog.evaluate("""el => el.getBoundingClientRect().bottom <=
        el.parentElement.getBoundingClientRect().bottom + 1"""), "Panel overlaps the tab bar"
    page.mouse.move(186, 218)
    page.mouse.wheel(0, 900)
    page.wait_for_function("""() => {
        const el = document.querySelector('[aria-label="Weather details"]');
        if (!el) return false;
        const b = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2));
    }""", timeout=2500)
    details.click()
    expect(dialog.get_by_text("Data license", exact=True)).to_be_attached()
    page.keyboard.press("Escape")
    expect(dialog).to_have_count(0)
    expect(trigger).to_be_focused()
    assert not errors, errors
    context.close()
    print("Five days, focus and hourly selection passed. Reduced motion:", reduced)


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("base", help="URL of an existing web export")
    cli.add_argument("--channel", default="chrome", help="Installed Chromium browser channel")
    args = cli.parse_args()
    with sync_playwright() as playwright:
        chrome = playwright.chromium.launch(channel=args.channel, headless=True)
        for reduce_motion in (False, True):
            check(chrome, args.base, reduce_motion)
        chrome.close()
