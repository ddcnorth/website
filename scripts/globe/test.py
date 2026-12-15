"""Run against a locally served build with Python Playwright, Pillow and Chromium."""

from io import BytesIO
import os
from PIL import Image, ImageChops, ImageColor
from playwright.sync_api import expect, sync_playwright

ROOT = os.environ.get("SITE_URL", "http://127.0.0.1:3010/").rstrip("/") + "/"
errors = []


def visit(browser, path="", **options):
    page = browser.new_page(**options)
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(ROOT + path)
    page.wait_for_selector(".hero-art")
    return page


def endpoint(page, flat):
    page.wait_for_function(
        """expected => document.querySelector('.map-stage').style.getPropertyValue('--flat') === expected""",
        arg=str(flat),
    )
    # The same canvas must remain visible at both ends. No last-frame SVG.
    expect(page.locator(".map-renderer canvas")).to_have_css("opacity", "1")
    for selector in (".hero-art", ".map-bounds"):
        assert page.locator(selector).evaluate("el => getComputedStyle(el, '::before').content") == "none"


def check_dot(page, flat):
    """Only the BC sample has more red than green in either colour scheme."""
    toggle = page.locator(".map-toggle")
    box = toggle.bounding_box()
    scale = page.evaluate("devicePixelRatio")
    screenshot = Image.open(BytesIO(toggle.screenshot())).convert("RGB")
    red, green, _ = screenshot.split()
    ember = ImageChops.subtract(red, green, offset=-12).getbbox()
    assert ember, (page.viewport_size, flat)
    left, top, right, bottom = (v / scale for v in ember)
    assert max(right - left, bottom - top) <= (5 if flat else 8), ember
    if flat:
        # The closest sample can sit up to one grid step from the coordinates.
        image = page.locator(".map-bounds").bounding_box()
        x = box["x"] + (left + right) / 2 - image["x"]
        y = box["y"] + (top + bottom) / 2 - image["y"]
        assert abs(x - (180 - 122.7497) * image["width"] / 360) <= 4, (x, image)
        assert abs(y - (90 - 53.9171) * image["height"] / 180) <= 4, (y, image)
    return screenshot


def check_mobile_colours(browser):
    """The canvas must show the theme colours even when Safari skips SVG filters."""
    page = visit(browser, viewport={"width": 375, "height": 812}, is_mobile=True,
                 has_touch=True, device_scale_factor=2, color_scheme="dark", reduced_motion="reduce")
    canvas = page.wait_for_selector(".webgl canvas")
    expect(page.locator(".map-renderer canvas")).to_have_css("filter", "none")
    page.add_style_tag(content=".map-renderer canvas { filter: none !important }")
    for button, flat, theme in [(None, 0, "dark"), (".theme-toggle", 0, "light"),
                                (".map-toggle", 1, "light"), (".theme-toggle", 1, "dark")]:
        if button:
            page.locator(button).tap()
        expect(page.locator("html")).to_have_attribute("data-theme", theme)
        endpoint(page, flat)
        assert canvas.evaluate("el => el.isConnected")
        palette = page.locator(".hero-art").evaluate("""el =>
            ['--action', '--ember'].map(key => getComputedStyle(el).getPropertyValue(key).trim())
        """)
        ink, accent = map(ImageColor.getrgb, palette)
        # Allow the paused renderer to repaint after switching themes.
        for _ in range(5):
            image = check_dot(page, flat)
            counts = {rgb: n for n, rgb in image.getcolors(image.width * image.height)}
            if counts.get(ink, 0) > 100:
                break
        else:
            raise AssertionError((flat, theme, ink))
        assert accent in counts, (flat, theme, accent)
    page.close()


def check_flat_layout(page):
    """Resize while unfolded. Allow for rounding of the WebGL drawing buffer."""
    for width in (320, 360, 390, 430, 510, 600, 601, 639, 640, 650, 746, 760, 761, 820, 941,
                  1080, 1081, 1280, 1440, 1441, 1536, 1920, 2560):
        page.set_viewport_size({"width": width, "height": 840})
        page.wait_for_function("""() => {
            const c = document.querySelector('.map-renderer canvas')
            return Math.abs(c.width - c.clientWidth * Math.max(1.5, Math.min(2, devicePixelRatio))) < 1
        }""")
        bounds = page.evaluate("""() => {
            const rect = s => document.querySelector(s).getBoundingClientRect()
            const map = rect('.map-bounds')
            const cta = rect('.hero .button')
            const hint = rect('.map-hint')
            const title = document.createRange()
            title.selectNodeContents(document.querySelector('h1'))
            return {
                width: map.width,
                height: map.height,
                visibleWidth: Math.min(map.right, innerWidth) - map.left,
                canvasRatio: rect('canvas').width / rect('canvas').height,
                clearance: hint.top - map.bottom,
                margins: Math.min(map.left, innerWidth - hint.right),
                buttonHeight: cta.height,
                overflow: document.documentElement.scrollWidth - innerWidth,
                gap: innerWidth < 640 ? map.top - cta.bottom :
                    map.left - Math.max(cta.right, title.getBoundingClientRect().right)
            }
        }""")
        # Only the two-column layout at intermediate widths crops the eastern edge.
        fraction = .72 if 640 <= width < 1240 else 1
        assert bounds["visibleWidth"] >= max(276, bounds["width"] * fraction - .1), bounds
        assert abs(bounds["width"] - bounds["height"] * 2) < .05, bounds
        assert 44 <= bounds["buttonHeight"] <= (45 if width <= 760 else 52), bounds
        assert abs(bounds["canvasRatio"] - 2) < .001, bounds
        assert bounds["overflow"] <= 0 and bounds["margins"] >= 12 and bounds["clearance"] >= 6, bounds
        assert bounds["gap"] >= 12, bounds
        if width in (320, 390, 650, 746, 1440):
            check_dot(page, True)


def check_globe(browser):
    page = visit(browser)
    toggle = page.get_by_role("button", name="View flat map")
    hint = page.locator(".map-hint")
    page.wait_for_selector(".webgl canvas")
    endpoint(page, 0)
    check_dot(page, False)
    expect(hint).to_have_css("opacity", "0")
    toggle.hover()
    expect(hint).to_have_css("opacity", "1")
    # Reverse partway through a real projection change.
    page.evaluate("""() => {
        const stage = document.querySelector('.map-stage')
        const button = document.querySelector('.map-toggle')
        const observer = new MutationObserver(() => {
            const t = Number(stage.style.getPropertyValue('--flat'))
            if (t > .35 && t < .7) {
                observer.disconnect()
                button.click()
                window.reversed = true
            }
        })
        observer.observe(stage, {attributes: true})
    }""")
    toggle.click()
    page.wait_for_function("window.reversed")
    endpoint(page, 0)
    page.mouse.move(0, 0)
    expect(hint).to_have_css("opacity", "0")
    toggle.press("Enter")
    endpoint(page, 1)
    expect(page.locator(".map-toggle")).to_have_css("outline-style", "none")
    expect(hint).to_have_css("outline-style", "solid")
    expect(hint).to_have_css("opacity", "1")
    page.keyboard.press("Tab")
    expect(hint).to_have_css("opacity", "0")
    page.get_by_role("button", name="Return to globe").hover()
    expect(hint).to_have_css("opacity", "1")
    page.mouse.move(0, 0)
    expect(hint).to_have_css("opacity", "0")
    # Verify the settled artwork doesn't change once the animation stops.
    frame = page.locator(".map-toggle").screenshot()
    page.wait_for_timeout(350)
    assert page.locator(".map-toggle").screenshot() == frame
    check_flat_layout(page)
    page.set_viewport_size({"width": 720, "height": 720})
    page.emulate_media(color_scheme="dark")
    expect(page.locator("html")).to_have_attribute("data-theme", "dark")
    endpoint(page, 1)
    page.get_by_role("button", name="Return to globe").press("Space")
    endpoint(page, 0)
    # Lose the rendering context during an unfold. The 2D canvas must carry on.
    toggle.click()
    page.wait_for_function("""() => {
        const t = Number(document.querySelector('.map-stage').style.getPropertyValue('--flat'))
        return t > 0 && t < .5
    }""")
    page.locator("canvas").evaluate("el => el.dispatchEvent(new Event('webglcontextlost'))")
    page.wait_for_selector(".canvas-map canvas")
    endpoint(page, 1)
    check_dot(page, True)
    page.close()


def check_mobile(browser):
    page = visit(browser, "fr/", viewport={"width": 320, "height": 768},
                 reduced_motion="reduce", has_touch=True, color_scheme="dark", device_scale_factor=2)
    page.wait_for_selector(".webgl canvas")
    page.evaluate("""() => {
        const stage = document.querySelector('.map-stage')
        window.framesSeen = []
        new MutationObserver(() => window.framesSeen.push(stage.style.getPropertyValue('--flat')))
            .observe(stage, {attributes: true})
    }""")
    page.get_by_role("button", name="Afficher le planisphère").tap()
    endpoint(page, 1)
    expect(page.locator(".map-hint")).to_have_css("opacity", "0")
    check_flat_layout(page)
    page.set_viewport_size({"width": 320, "height": 768})
    page.get_by_role("button", name="Revenir au globe").tap()
    endpoint(page, 0)
    check_dot(page, False)
    expect(page.locator(".map-hint")).to_have_css("opacity", "0")
    assert set(page.evaluate("window.framesSeen")) == {"0", "1"}
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
    page.close()


def check_canvas_taps(browser):
    """A touch device without WebGL still needs intermediate frames in both directions."""
    page = visit(browser, viewport={"width": 390, "height": 664}, is_mobile=True,
                 has_touch=True, device_scale_factor=3, color_scheme="dark", reduced_motion="no-preference")
    page.wait_for_selector(".canvas-map canvas")
    toggle = page.locator(".map-toggle")
    page.evaluate("""() => {
        const stage = document.querySelector('.map-stage')
        window.framesSeen = []
        new MutationObserver(() => window.framesSeen.push(Number(stage.style.getPropertyValue('--flat'))))
            .observe(stage, {attributes: true})
    }""")
    for flat in (1, 0):
        page.evaluate("window.framesSeen.length = 0")
        toggle.tap()
        endpoint(page, flat)
        frames = page.evaluate("window.framesSeen.filter(t => t > 0 && t < 1)")
        assert len(set(frames)) >= 6 and frames == sorted(frames, reverse=not flat), frames
        check_dot(page, flat)
    page.emulate_media(reduced_motion="reduce")
    page.evaluate("window.framesSeen.length = 0")
    toggle.tap()
    endpoint(page, 1)
    assert page.evaluate("window.framesSeen.every(t => t === 1)")
    page.close()


def check_fallback(browser):
    page = browser.new_page(reduced_motion="reduce")
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.add_init_script("HTMLCanvasElement.prototype.getContext = () => null")
    page.goto(ROOT)
    page.wait_for_selector(".static-map")
    check_dot(page, False)
    page.get_by_role("button", name="View flat map").click()
    check_dot(page, True)
    assert page.locator(".map-bounds").evaluate(
        "el => getComputedStyle(el, '::before').maskImage.includes('world.svg')"
    )
    page.get_by_role("button", name="Return to globe").click()
    expect(page.locator(".static-map.flat")).to_have_count(0)
    page.close()
    page = visit(browser, java_script_enabled=False)
    expect(page.locator(".map-toggle")).to_be_hidden()
    assert page.locator(".hero-art").evaluate("""el => {
        const image = getComputedStyle(el, '::before')
        return image.content !== 'none' && image.maskImage.includes('pattern.svg')
    }""")
    page.close()


if __name__ == "__main__":
    with sync_playwright() as playwright:
        chromium = playwright.chromium
        path = os.environ.get("CHROMIUM")
        browser = chromium.launch(executable_path=path, args=["--enable-unsafe-swiftshader"])
        check_mobile_colours(browser)
        check_globe(browser)
        check_mobile(browser)
        browser.close()
        browser = chromium.launch(executable_path=path, args=["--disable-webgl"])
        check_canvas_taps(browser)
        check_fallback(browser)
        browser.close()
    assert not errors, errors
    print("Globe and flat map controls passed.")
