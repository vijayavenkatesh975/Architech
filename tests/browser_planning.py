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
    spans = page.evaluate("""async () => {
        const {advance, bindWalls} = await import('/geometry.js');
        const room = {kind:'room', w:3000, h:4000, y:2000, rotation:0};
        const wall = {kind:'wall', id:'w', x:3000, y:2000, rotation:90, w:4000, h:100};
        const p = {drawing:[{...room,id:'a',x:1500}, {...room,id:'b',x:4500}, wall,
          {kind:'door',id:'d',wallId:'w',x:3000,y:1700,w:850,h:100,rotation:90}]};
        const edit = (i, patch) => advance(p,p.drawing.map((o,j)=>i===j?{...o,...patch}:o));
        const [a,b,,door] = bindWalls(p,{drawing:edit(2,{x:3250})});
        const [,next,divider] = edit(0,{w:3400});
        p.drawing[1].fixed = true;
        try { edit(2,{x:3250}); } catch { return [a.w,b.w,door.x,next.w,divider.x]; }
    }""")
    assert spans == [3250, 2750, 3250, 2800, 3200]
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
    assert page.locator("#handles [data-edges] text").count() == 6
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
    for tab in ("blue", "inside", "cad"):
        click(tab)
        assert page.locator("#dimensions text").count() >= 6
        labels = page.locator("#objects text").all_text_contents()
        assert sum("×" in s for s in labels) >= 4
        assert any("Max " in s for s in labels)
        if tab == "blue":
            page.screenshot(path=out / "blueprint-dimensions.png")
    click("measure")
    assert not page.locator("#dimensions text").count()
    click("measure")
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
    wait()
    width = page.input_value("#obj-w")
    for tab in ("blue", "inside", "cad", "blue"):
        click(tab)
        assert page.is_visible("#" + tab + ".active")
        assert page.input_value("#obj-w") == width
    field("obj-w", 10)
    click("inside")
    page.fill("#findTool", "stove")
    page.click('[data-tool="stove"]')
    page.mouse.click(560, 370)
    wait()
    page.select_option("#faceAsset", "East")
    click("blue")
    assert page.input_value("#faceAsset") == "East"
    click("undo")
    assert page.input_value("#faceAsset") != "East"
    page.fill("#prompt", "Redo")
    click("send")
    assert page.input_value("#faceAsset") == "East"
    page.select_option("#zoneGoal", "Southwest")
    wait()
    assert page.input_value("#zoneGoal") == "Southwest"
    click("save")
    click("export")
    with page.expect_download() as saved:
        click("out4")
    import json

    objects = json.loads(saved.value.path().read_text(encoding="utf8"))["drawing"]
    assert any(o["kind"] == "room" and o["w"] == 3048 for o in objects)
    assert any(o.get("asset") == "stove" for o in objects)
    click("cad")
    click("cad-delete")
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
    click("blue")
    page.wait_for_timeout(3500)
    page.screenshot(path=out / "blueprint-house.png")
    click("export")
    with page.expect_download() as technical:
        click("out5")
    technical.value.save_as(out / "blueprint-house.svg")
    plan = (out / "blueprint-house.svg").read_text(encoding="utf8")
    assert 'data-dimensions="true"' in plan and "5′0″ × 7′0″" in plan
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
