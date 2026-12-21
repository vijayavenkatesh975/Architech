"""Additional browser coverage. Set PLANORA_EDITOR_TEST=1 before running browser.py."""


def check_editor(page, out):
    def settled():
        page.locator("#loading").wait_for(state="hidden")
        page.wait_for_timeout(100)

    def drag(x, y, dx, dy, live=None):
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(x + dx, y + dy, steps=7)
        if live:
            page.wait_for_timeout(650)
            print("live", page.input_value(live))
            page.screenshot(path=out / "drag.png")
        page.mouse.up()
        settled()

    def undo():
        page.click("#undo")
        settled()

    page.locator("#plotW").wait_for()
    page.click("#theme")
    page.reload()
    page.locator("#plotW").wait_for()
    page.click("#projectMenu")
    page.click("#sampleExample")
    page.locator("#name", has_text="Maple Residence").wait_for()
    assert page.locator("html").get_attribute("data-theme") == "dark"
    assert not page.locator("#flats").is_visible()
    page.screenshot(path=out / "night.png")
    page.mouse.click(480, 300)
    assert "Master bedroom" in page.inner_text("#readout")
    initial = float(page.input_value("#liveW"))
    drag(604, 343, 13, 0, "#liveW")
    assert float(page.input_value("#liveW")) > initial, page.inner_text("#toast")
    undo()
    assert float(page.input_value("#liveW")) == initial
    page.fill("#liveW", "14")
    page.press("#liveW", "Enter")
    settled()
    assert abs(float(page.input_value("#liveW")) - 14) < 0.002
    page.click("#fixedW")
    settled()
    assert page.locator("#liveW").is_disabled()
    undo()
    undo()
    page.click("#closeSelection")
    drag(604, 255, 12, 0)
    assert "Partition" in page.inner_text("#readout")
    assert float(page.input_value("#livePosition")) > initial
    undo()
    page.click("#closeSelection")
    drag(360, 345, 0, 18)
    assert "Window" in page.inner_text("#readout")
    assert float(page.input_value("#livePosition")) > 5.7
    undo()
    page.click("#closeSelection")
    drag(604, 380, 0, -9)
    assert "Door" in page.inner_text("#readout")
    undo()
    page.click("#closeSelection")
    drag(474, 337, 0, 220)
    assert float(page.input_value("#liveY")) > 0
    undo()
    page.click("#vastuScore")
    page.select_option("#bearingTarget", "kitchen")
    page.click("[data-direction='Southeast']")
    page.screenshot(path=out / "compass.png")
    page.click("#applyBearing")
    settled()
    assert "%" in page.inner_text("#vastuScore")
    page.click("#inside")
    page.fill("#search", "ottoman")
    tile = page.locator('[data-add="ottoman"]')
    tile.drag_to(page.locator("#stage"), target_position={"x": 164, "y": 360})
    settled()
    assert page.locator("#angle").is_visible(), page.inner_text("#toast")
    page.screenshot(path=out / "drop.png")
    page.click("#remove")
    settled()
    page.fill("#search", "plant")
    page.click('[data-add="plant"]')
    settled()
    assert page.locator("#angle").is_visible(), page.inner_text("#toast")
    page.click("#projectMenu")
    page.click("#houseExample")
    page.locator("#name", has_text="East Garden").wait_for()
    assert page.input_value("#building") == "House"
    assert page.input_value("#plotW") == "50"
    assert page.input_value("#plotH") == "40"
    page.click("#inside")
    page.fill("#search", "Queen")
    page.click('[data-add="queen"]')
    settled()
    assert page.locator("#angle").is_visible()
    page.click("#deselect")
    page.click("#build")
    settled()
    assert "29 objects" in page.inner_text("#toast"), page.inner_text("#toast")
    page.click("#theme")
    page.wait_for_timeout(250)
    page.screenshot(path=out / "house.png")
    print(
        "Editor drags, locks, live dimensions, theme, compass, library and detached house passed."
    )
