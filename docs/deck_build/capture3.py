from playwright.sync_api import sync_playwright

BASE = "http://localhost:5173"
OUT = "shots/"
HIDE = """() => { document.querySelectorAll('div,p,span').forEach(e => {
  if (e.children.length === 0 && /Local fallback mode/.test(e.textContent)) {
    let t = e; while (t.parentElement && t.parentElement.children.length === 1) t = t.parentElement; t.style.display = 'none'; } }); }"""

with sync_playwright() as p:
    b = p.chromium.launch(channel="msedge", args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
    pg = b.new_page(viewport={"width": 1600, "height": 900})
    pg.goto(BASE + "/projects/proj-1/design"); pg.wait_for_timeout(4000)
    pg.evaluate(HIDE); pg.wait_for_timeout(500)
    pg.screenshot(path=OUT + "studio.png")
    pg.get_by_role("button", name="AI Coach").first.click(); pg.wait_for_timeout(1200)
    pg.screenshot(path=OUT + "coach.png")
    pg.get_by_role("button", name="3D View").first.click(); pg.wait_for_timeout(5000)
    pg.evaluate(HIDE)
    pg.get_by_role("button", name="Corner").first.click(); pg.wait_for_timeout(4000)
    pg.screenshot(path=OUT + "view3d.png")
    pg.get_by_role("button", name="Top").first.click(); pg.wait_for_timeout(3000)
    pg.screenshot(path=OUT + "view3d_top.png")
    pg2 = b.new_page(viewport={"width": 1600, "height": 1060})
    pg2.goto(BASE + "/projects/proj-1/quotation"); pg2.wait_for_timeout(3500)
    pg2.screenshot(path=OUT + "quotation.png")
    b.close()
