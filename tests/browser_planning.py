"""Additional planning scenarios on the isolated browser fixture."""


def check_planning(page, out):
    def wait():
        page.locator("#loading").wait_for(state="hidden")
        page.wait_for_timeout(200)

    def click(key):
        page.click("#" + key)
        wait()

    def field(key, value):
        page.fill("#" + key, str(value))
        page.press("#" + key, "Tab")
        wait()

    page.set_default_timeout(6000)
    field("plotW", 50)
    field("plotH", 40)
    click("section-size summary")
    field("margin-front", 6)
    field("margin-rear", 4)
    field("margin-left", 5)
    field("margin-right", 5)
    assert "1,200" in page.inner_text("#siteRead")
    page.click('[data-bhk="2"]')
    click("generate")
    assert not page.is_visible("#start"), page.inner_text("#toast")
    click("north")
    click("zones")
    assert page.locator("#site text").count() == 9
    page.mouse.click(477, 316)
    click("splitRoom")
    page.click("#divideForm button.primary")
    wait()
    assert page.locator("#objects polygon").count() == 1, page.inner_text("#toast")
    partition = page.locator('#objects [data-object] > g > rect[fill="#8191a5"]').first
    bounds = partition.bounding_box()
    x = bounds["x"] + bounds["width"] / 2
    y = bounds["y"] + 6
    page.mouse.move(x, y)
    page.mouse.down()
    page.mouse.move(x - 9, y, steps=4)
    assert "sq ft" in page.inner_text("#gestureTip")
    page.mouse.up()
    wait()
    assert partition.bounding_box()["x"] < bounds["x"], page.inner_text("#toast")
    click("splitRoom")
    click("restoreRoom")
    assert not page.locator("#objects polygon").count()
    click("undo")
    assert page.locator("#objects polygon").count() == 1
    page.fill("#prompt", "Add an attached bathroom to Bedroom 2")
    click("send")
    page.click("#divideForm button.primary")
    wait()
    assert page.locator("#objects polygon").count() == 2, page.inner_text("#toast")
    click("save")
    page.reload()
    click("resume")
    page.locator("dialog .menu", has_text="Untitled").first.click()
    wait()
    assert page.locator("#objects polygon").count() == 2
    click("north")
    click("zones")
    page.wait_for_timeout(3500)
    page.screenshot(path=out / "subdivision.png")
    click("export")
    with page.expect_download() as f:
        click("out6")
    f.value.save_as(out / "subdivision.dxf")
    import ezdxf

    assert (
        len(ezdxf.readfile(out / "subdivision.dxf").modelspace().query("LWPOLYLINE"))
        > 10
    )
    click("projectMenu")
    click("new")
    field("newName", "Trace test")
    page.click("#naming button")
    wait()
    click("beginDraw")
    page.click('[data-tool="room"]')
    page.mouse.move(440, 270)
    page.mouse.down()
    page.mouse.move(743, 510, steps=6)
    assert "sq ft" in page.inner_text("#gestureTip"), page.inner_text("#gestureTip")
    page.screenshot(path=out / "drawing-live.png")
    page.mouse.up()
    click("release")
    page.click('[data-tool="polygon"]')
    for x, y in [
        (770, 250),
        (960, 250),
        (960, 445),
        (865, 445),
        (865, 375),
        (770, 375),
    ]:
        page.mouse.click(x, y)
    page.keyboard.press("Enter")
    wait()
    assert page.locator("#objects polygon").count() == 1
    click("release")
    page.click('[data-tool="wall"]')
    page.mouse.move(500, 600)
    page.mouse.down()
    page.mouse.move(900, 600, steps=8)
    page.mouse.up()
    click("release")
    page.click('[data-tool="door"]')
    page.mouse.click(680, 599)
    wait()
    assert page.is_visible("#obj-kind"), page.inner_text("#toast")
    page.select_option("#obj-variant", "double")
    wait()
    assert page.input_value("#obj-variant") == "double"
    click("release")
    click("checkDrawing")
    assert "Review drawing" in page.inner_text("dialog")
    click("close")
    page.fill("#findTool", "stove")
    assert page.is_visible('[data-tool="stove"]')
    page.click('[data-tool="stove"]')
    page.mouse.click(640, 340)
    wait()
    page.keyboard.press("Control+c")
    page.keyboard.press("Control+v")
    assert page.locator("#objects image").count() == 2
    click("flipYcad")
    assert "South" in page.inner_text("#selectionPanel")
    click("projectMenu")
    click("new")
    page.click("#naming button")
    wait()
    field("plotW", 40)
    field("plotH", 30)
    page.click('[data-bhk="2"]')
    if not page.is_visible("#allSuites"):
        click("section-rooms summary")
    click("allSuites")
    click("generate")
    assert page.locator("#objects polygon").count() == 2, page.inner_text("#toast")
    click("export")
    page.click("dialog details summary")
    for k in (
        "names",
        "measurements",
        "compass",
        "plot",
        "setbacks",
        "furniture",
        "zones",
    ):
        page.click("#ex-" + k)
    with page.expect_download() as visual:
        click("out5")
    visual.value.save_as(out / "zones.svg")
    svg = (out / "zones.svg").read_text(encoding="utf8")
    assert "Centre" in svg and "Attached Bathroom" not in svg and "sq ft" not in svg
    print(
        "Site, zones, subdivision, restoration, browser storage, DXF, polygon, live drag and opening passed."
    )
