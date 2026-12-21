"""Set PLANORA_DRAFT_TEST=1 and run tests/browser.py to exercise free drawing."""

import json
from pathlib import Path


def check_draft(page, out):
    page.set_default_timeout(6500)

    def settled():
        page.locator("#loading").wait_for(state="hidden")
        page.wait_for_timeout(180)

    def click(key):
        page.click("#" + key)
        settled()

    def tool(key):
        item = page.locator(f'[data-tool="{key}"]')
        if not item.is_visible():
            item.locator("xpath=../../summary").click()
        item.click()

    def put(key, x, y):
        tool(key)
        page.mouse.click(x, y)
        settled()

    def drag(x, y, u, v):
        page.mouse.move(x, y)
        page.mouse.down()
        page.mouse.move(u, v, steps=7)
        page.mouse.up()
        settled()

    def export(n):
        click("export")
        with page.expect_download(timeout=25000) as result:
            page.click(f"#out{n}")
        dest = out / result.value.suggested_filename
        result.value.save_as(dest)
        assert dest.stat().st_size > 1000
        return dest

    click("generate")
    assert page.is_visible("#start")
    page.fill("#plotW", "40")
    page.fill("#plotH", "30")
    page.click('[data-bhk="2"]')
    click("generate")
    assert not page.is_visible("#start"), page.inner_text("#toast")
    click("cad")
    click("detach")
    assert page.locator("#objects [data-object]").count() > 15
    click("undo")
    assert page.locator("#objects [data-object]").count() == 0
    click("projectMenu")
    click("new")
    page.fill("#newName", "Site study")
    page.click("#naming button")
    page.locator("#start").wait_for()
    click("beginDraw")
    page.locator('[data-tool="wall"]').drag_to(
        page.locator("#draft"), target_position={"x": 300, "y": 400}
    )
    page.locator("#obj-w").wait_for()
    click("cad-delete")
    put("room", 585, 325)
    width = float(page.input_value("#obj-w"))
    handle = page.locator('[data-handle="e"]').bounding_box()
    x, y = handle["x"] + 5, handle["y"] + 5
    drag(x, y, x + 50, y)
    assert float(page.input_value("#obj-w")) > width
    page.fill("#obj-w", "12")
    page.press("#obj-w", "Tab")
    assert abs(float(page.input_value("#obj-w")) - 12) < 0.01
    drag(585, 325, 605, 400)
    assert float(page.input_value("#obj-y")) > 9
    page.keyboard.press("Control+d")
    assert page.locator("#objects [data-object]").count() == 2
    page.keyboard.press("Control+a")
    click("cad-swap")
    page.keyboard.press("r")
    assert "rotate(90)" in page.locator("[data-object]").first.get_attribute(
        "transform"
    )
    page.keyboard.press("Delete")
    assert not page.locator("[data-object]").count()
    click("undo")
    click("redo")
    click("sheetSize")
    page.fill("#sheet-w", "54")
    page.fill("#sheet-h", "44")
    page.click("#sheetForm button")
    settled()
    put("parking", 710, 460)
    click("fillLot")
    assert page.locator("[data-object]").count() == 5, page.inner_text("#toast")
    click("release")
    page.wait_for_timeout(3500)
    page.screenshot(path=out / "parking.png")
    tool("measure")
    page.mouse.click(450, 530)
    page.mouse.click(800, 530)
    assert float(page.input_value("#obj-w")) > 15
    click("release")
    click("layersPanel summary")
    click("layer-Vehicles")
    assert page.locator("[data-object]").count() == 3
    click("layer-Vehicles")
    click("north")
    page.click('[data-direction="East"]')
    click("applyBearing")
    assert "90deg" in page.get_attribute("#north", "style")
    print("Generated, converted, resized, moved, swapped, parked and measured.")
    click("uploadPlan")
    page.set_input_files("#upload", str(Path("examples/trace-house.svg")))
    page.locator("#manualMode").wait_for(timeout=15000)
    click("manualMode")
    click("calibrate")
    page.mouse.click(395, 257)
    page.mouse.click(1030, 257)
    page.fill("#real", "10")
    page.click("#scaleForm button")
    settled()
    for tab in ("blue", "inside", "cad"):
        click(tab)
        assert page.is_visible("#" + tab + ".active")
        assert page.locator("#sheet[href]").count() == 1
    click("arrange")
    assert page.locator("#objects image").count() > 1, page.inner_text("#toast")
    page.wait_for_timeout(3500)
    page.screenshot(path=out / "imported.png")
    put("plant", 755, 550)
    click("save")
    page.locator("#status", has_text="All changes saved").wait_for()
    page.reload()
    click("resume")
    page.locator("dialog .menu", has_text="trace-house").first.click()
    page.locator("#sheet[href]").wait_for()
    assert page.locator("#objects image").count() > 1
    for n in [2, 3, 4, 5]:
        dest = export(n)
        if n == 4:
            obj = json.loads(dest.read_text(encoding="utf-8"))
            assert obj["calibrated"] and obj["drawing"][-1]["asset"] == "plant"
        if n == 5:
            data = dest.read_text(encoding="utf-8")
            assert "data:image/png" in data and "data:image/svg+xml" in data
    print("Imported, calibrated, furnished, saved, reopened and exported.")
    click("uploadPlan")
    page.set_input_files("#upload", str(Path("examples/trace-house.svg")))
    page.locator("#autoMode").wait_for(timeout=15000)
    click("autoMode")
    page.mouse.click(395, 257)
    page.mouse.click(1030, 257)
    page.fill("#real", "10")
    page.click("#scaleForm button")
    settled()
    assert page.locator("#objects image").count() > 1
