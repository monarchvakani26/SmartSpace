from playwright.sync_api import sync_playwright

BASE = "http://localhost:5173"
OUT = "shots/"


def safe(f):
    try:
        f()
    except Exception as e:
        print("ERR", str(e)[:150].encode("ascii", "ignore").decode())


with sync_playwright() as p:
    b = p.chromium.launch(channel="msedge", args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
    pg = b.new_page(viewport={"width": 1600, "height": 900})
    pg.goto(BASE + "/projects/proj-1/design"); pg.wait_for_timeout(4000)
    pg.screenshot(path=OUT + "studio.png")
    safe(lambda: pg.get_by_role("button", name="AI Coach").first.click())
    pg.wait_for_timeout(1500); pg.screenshot(path=OUT + "coach.png")
    safe(lambda: pg.get_by_role("button", name="Walkability").first.click())
    pg.wait_for_timeout(1500); pg.screenshot(path=OUT + "walk.png")
    safe(lambda: pg.get_by_role("button", name="Walkability").first.click())
    safe(lambda: pg.get_by_role("button", name="3D View").first.click())
    pg.wait_for_timeout(6000); pg.screenshot(path=OUT + "view3d.png")
    for name, url in [("pricing", "/projects/proj-1/pricing"), ("quotation", "/projects/proj-1/quotation"),
                      ("evaluation", "/evaluation"), ("inventory", "/inventory"), ("reports", "/reports"), ("leads", "/leads")]:
        pg.goto(BASE + url); pg.wait_for_timeout(3500); pg.screenshot(path=OUT + name + ".png")
    b.close()
