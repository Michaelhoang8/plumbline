"""Opens the results page like a person would, on a computer and on a phone.

  node tools/serve.mjs site 4300 &
  python tools/browser_check.py http://127.0.0.1:4300/
  FILM=docs/media/towers.webp python tools/browser_check.py http://127.0.0.1:4300/
"""

import io
import os
import sys

from playwright.sync_api import sync_playwright

url = sys.argv[1]


def look(page, width):
    wrong = []
    page.on("pageerror", lambda e: wrong.append(str(e)))
    page.goto(url)
    page.wait_for_selector("#matrix .cell button")
    assert page.locator("#rig .tower").count() == 4
    page.locator("#rig .tower").nth(2).click()
    assert page.inner_text("#evidence h3")
    page.click('[data-filter="any"]')
    page.locator("#matrix .mrow:not(.dim) .cell button").first.click()
    assert "The rule" in page.inner_text("#evidence")
    page.locator("#n").fill("58")
    assert page.locator("#todo li").count() == 58
    page.locator("#n").fill("10")
    assert "from a hat" in page.inner_text("#fair") or "The hat gets" in page.inner_text("#fair")
    assert page.evaluate("document.documentElement.scrollWidth") <= width
    assert not wrong, wrong


def film(browser, path):
    from PIL import Image
    frames, page = [], browser.new_page(viewport={"width": 1180, "height": 800})

    def shoot(n, wait=60):
        for _ in range(n):
            frames.append(Image.open(io.BytesIO(page.screenshot(type="jpeg", quality=92))).convert("RGB").resize((920, 624)))
            page.wait_for_timeout(wait)
    page.goto(url)
    page.wait_for_selector("#rig .tower")
    page.evaluate("scrollTo(0, 250)")
    shoot(26)
    page.locator("#rig .tower").nth(3).click()
    page.wait_for_timeout(1200)
    shoot(6)
    page.locator('#matrix .cell button[data-b="spring"][data-req="ART-02"]').click()
    shoot(8)
    page.evaluate("scrollTo({top: document.getElementById('h-few').getBoundingClientRect().top + scrollY - 60, behavior: 'instant'})")
    page.wait_for_timeout(900)
    for n in range(2, 41, 3):
        page.locator("#n").fill(str(n))
        shoot(2)
    frames[0].save(path, save_all=True, append_images=frames[1:], duration=[120] * (len(frames) - 1) + [2000], loop=0, quality=55, method=5)
    print(path, os.path.getsize(path) // 1024, "KB", len(frames), "frames")


with sync_playwright() as p:
    browser = p.chromium.launch()
    for width, height in ((1280, 900), (390, 844)):
        look(browser.new_page(viewport={"width": width, "height": height}), width)
        print(f"{width} wide: fine")
    if os.environ.get("FILM"):
        film(browser, os.environ["FILM"])
    browser.close()
