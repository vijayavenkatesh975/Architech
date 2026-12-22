"""Run with python tests/browser.py. Uses a temporary studio on a free local port."""

import os
from pathlib import Path

from playwright.sync_api import sync_playwright

out = Path(".artifacts")
out.mkdir(exist_ok=True)
import sys
import threading
import time

import uvicorn

sys.path.insert(0, str(Path.cwd()))
os.environ["DATABASE_URL"] = "sqlite:///" + str(out / f"browser-{os.getpid()}.db")
os.environ["GEMINI_API_KEY"] = ""
server = uvicorn.Server(uvicorn.Config("app.main:app", port=0, log_level="warning"))
threading.Thread(target=server.run, daemon=True).start()
for _ in range(200):
    if server.started:
        break
    time.sleep(0.05)
assert server.started
with sync_playwright() as pw:
    browser = pw.chromium.launch(
        channel=os.getenv("BROWSER_CHANNEL", "chrome"), headless=True
    )
    page = browser.new_page(viewport={"width": 1440, "height": 900})
    page.on("dialog", lambda dialog: dialog.accept())
    errors = []
    page.on("pageerror", lambda e: (print(e), errors.append(e)))
    page.on(
        "console",
        lambda m: print(m.text) if m.type == "error" and "422" not in m.text else None,
    )
    page.set_default_timeout(30000)
    page.goto("http://127.0.0.1:" + str(server.servers[0].sockets[0].getsockname()[1]))
    page.wait_for_timeout(1200)
    page.screenshot(path=out / "start.png")
    assert page.is_visible("#start"), page.inner_text("#loading")
    assert not page.input_value("#plotW")
    if os.getenv("ARCHITECH_GUIDE_TEST"):
        from browser_guide import check_guide

        check_guide(page, out)
        assert not errors
        browser.close()
        sys.exit(0)
    if os.getenv("PLANORA_PLANNING_TEST") == "1":
        from browser_planning import check_planning

        check_planning(page, out)
        assert not errors
        browser.close()
        sys.exit(0)
    if os.getenv("PLANORA_DRAFT_TEST") == "1":
        from browser_draft import check_draft

        check_draft(page, out)
        assert not errors
        browser.close()
        sys.exit(0)
    page.click("#projectMenu")
    page.click("#sampleExample")
    page.locator("#name", has_text="Maple Residence").wait_for()
    page.wait_for_timeout(350)
    page.screenshot(path=out / "plan.png")
    if os.getenv("PLANORA_EXAMPLES") == "1":
        Path("examples").mkdir(exist_ok=True)
        for k in range(4):
            page.click("#export")
            with page.expect_download(timeout=45000) as result:
                page.click("#out" + str(k))
            file = result.value
            dest = Path("examples") / file.suggested_filename
            file.save_as(dest)
            print(dest, dest.stat().st_size)
    if os.getenv("PLANORA_EDITOR_TEST") == "1":
        from browser_editor import check_editor

        check_editor(page, out)
        assert not errors
        browser.close()
        sys.exit(0)
    page.click("#inside")
    page.wait_for_timeout(400)
    page.screenshot(path=out / "inside.png")
    page.mouse.click(480, 270)
    page.locator("#angle").wait_for()
    page.screenshot(path=out / "selected.png")
    # Move the queen bed into its free zone, then try to cross the outside wall.
    page.mouse.move(480, 270)
    page.mouse.down()
    page.mouse.move(480, 304, steps=12)
    page.mouse.up()
    page.wait_for_timeout(400)
    after = float(page.input_value("#iy"))
    assert after > 5, after
    page.mouse.move(480, 304)
    page.mouse.down()
    page.mouse.move(342, 304, steps=12)
    page.mouse.up()
    page.wait_for_timeout(400)
    assert float(page.input_value("#iy")) == after
    assert "wall" in page.inner_text("#toast")
    page.fill("#iw", "4.5")
    page.press("#iw", "Tab")
    page.wait_for_timeout(400)
    assert abs(float(page.input_value("#iw")) - 4.5) < 0.005
    page.click("#flipX")
    page.wait_for_timeout(240)
    page.click("#undo")
    page.click("#redo")
    assert page.locator("#inside.active").is_visible()
    page.click("#blue")
    page.click("#save")
    page.locator("#status", has_text="All changes saved").wait_for()
    page.set_viewport_size({"width": 1280, "height": 720})
    page.wait_for_timeout(250)
    page.screenshot(path=out / "laptop.png")
    page.set_viewport_size({"width": 390, "height": 844})
    page.reload()
    page.wait_for_timeout(650)
    page.screenshot(path=out / "mobile.png")
    page.set_viewport_size({"width": 1440, "height": 900})
    page.reload()
    page.locator("#plotW").wait_for()
    page.click("#resume")
    page.locator("dialog .menu", has_text="Maple Residence").first.click()
    page.locator("#name", has_text="Maple Residence").wait_for()
    page.click("#save")
    page.wait_for_timeout(300)
    page.click("[data-bhk='3']")
    page.click("#generate")
    page.wait_for_timeout(500)
    assert page.locator("[data-bhk='3']").get_attribute("class") == "active"
    page.click("#undo")
    assert page.locator("[data-bhk='2']").get_attribute("class") == "active"
    page.click("#projectMenu")
    page.click("#rename")
    page.fill("#newName", "QA House")
    page.click("#naming button")
    page.locator("#name", has_text="QA House").wait_for()
    page.wait_for_timeout(400)
    page.reload()
    page.locator("#resume").click()
    page.locator("dialog .menu", has_text="QA House").first.click()
    page.locator("#name", has_text="QA House").wait_for()
    page.fill("#prompt", "Change flooring to marble")
    page.click("#send")
    page.locator(".bubble.system", has_text="Applied marble").wait_for()
    for j in range(6):
        page.click("#export")
        with page.expect_download(timeout=45000) as result:
            page.click("#out" + str(j))
        file = result.value
        dest = out / file.suggested_filename
        file.save_as(dest)
        print(dest, dest.stat().st_size)
        assert dest.stat().st_size > 1000
    page.click("#projectMenu")
    page.click("#load")
    page.set_input_files("#import", str(out / "QA House.json"))
    page.wait_for_timeout(500)
    page.click("#projectMenu")
    page.click("#open")
    page.locator("dialog h2", has_text="Open project").wait_for()
    assert page.locator("dialog .menu").count() == 2, page.inner_text("dialog")
    page.click("#close")
    assert not errors
    browser.close()
