def check_guide(page, out):
    page.set_default_timeout(9000)

    def click(key):
        page.click("#" + key)
        page.locator("#loading").wait_for(state="hidden")
        page.wait_for_timeout(260)

    click("manual")
    click("tour")
    click("nextStep")
    click("close")
    click("generator")
    click("b-offline")
    click("interpret")
    assert page.input_value("#b-width") == "40"
    assert page.input_value("#face") == "East"
    page.screenshot(path=out / "requirements.png")
    page.locator("#buildBrief summary").click()
    page.select_option('[data-zone="kitchen"]', "East")
    click("createHome")
    print(page.inner_text("#toast"), flush=True)
    assert page.locator("#objects polygon").count() == 2
    assert page.locator("#objects [data-object] svg").count() >= 2
    click("inside")
    page.fill("#prompt", "Apply marble flooring to the kitchen")
    click("send")
    assert page.locator("#objects pattern").count() >= 1
    click("blue")
    page.wait_for_timeout(3500)
    page.screenshot(path=out / "new-house.png")
    click("finalPreview")
    print(page.inner_text("#toast"), flush=True)
    frame = page.frame_locator("#report")
    frame.locator("article").first.wait_for()
    assert frame.locator("article").count() == 3
    import pypdfium2 as pdfium

    paper = page.context.browser.new_page()
    paper.set_content(page.locator("#report").get_attribute("srcdoc"))
    with pdfium.PdfDocument(
        paper.pdf(prefer_css_page_size=True, print_background=True)
    ) as pdf:
        assert len(pdf) == 3, len(pdf)
        assert abs(pdf[0].get_width() * 25.4 / 72 - 420) < 1
    paper.close()
    click("b-abbrev")
    page.select_option("#paperSize", "A4")
    page.select_option("#printScale", "50")
    page.wait_for_timeout(500)
    assert page.is_disabled("#printPlan")
    click("approve")
    assert "Reopen" in page.inner_text("#approve")
    page.screenshot(path=out / "report.png")
    click("backEdit")
    page.reload()
    click("resume")
    page.locator("dialog .menu", has_text="My home").first.click()
    page.locator("#objects polygon").nth(1).wait_for()
    click("inside")
    assert page.locator("#objects pattern").count() >= 1
    print(
        "Manual, brief, parking, subdivision, finishes, review, scale and reopen passed."
    )
    for suffix in ["png", "pdf"]:
        file = out / ("QA House - Blueprint." + suffix)
        if not file.exists():
            continue
        click("uploadPlan")
        page.set_input_files("#upload", str(file))
        page.locator("#manualMode").wait_for(timeout=20000)
        click("manualMode")
        assert page.locator("#dimensions text").count() == 0
        page.fill("#findTool", "stove")
        page.click('[data-tool="stove"]')
        page.mouse.click(640, 350)
        width = page.locator("#objects image").last.get_attribute("width")
        click("calibrate")
        page.mouse.click(395, 257)
        page.mouse.click(1000, 257)
        page.fill("#real", "10")
        page.click("#scaleForm button")
        page.wait_for_timeout(500)
        assert page.locator("#objects image").last.get_attribute("width") == width
        assert page.locator("#dimensions text").count() > 0
        click("refLock")
        assert page.is_disabled("#calibrate")
        print(suffix, "calibration preserved stove", width, flush=True)
