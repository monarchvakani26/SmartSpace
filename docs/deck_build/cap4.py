from playwright.sync_api import sync_playwright
exec(open("capture3.py").read().split("with sync_playwright")[0])
with sync_playwright() as p:
    b = p.chromium.launch(channel="msedge", args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
    pg = b.new_page(viewport={"width": 1600, "height": 900})
    pg.goto(BASE + "/projects/proj-1/design"); pg.wait_for_timeout(4000)
    pg.evaluate(HIDE)
    pg.get_by_role("button", name="3D View").first.click(); pg.wait_for_timeout(4000)
    pg.get_by_role("button", name="Iso").first.click(); pg.wait_for_timeout(1500)
    pg.mouse.move(900, 450)
    for _ in range(12):
        pg.mouse.wheel(0, 400); pg.wait_for_timeout(150)
    pg.wait_for_timeout(2500)
    pg.screenshot(path=OUT + "view3d.png")
    b.close()
