import sys, re
from playwright.sync_api import sync_playwright

BASE = "http://localhost:5173"
OUT = "shots/"
with sync_playwright() as p:
    b = p.chromium.launch(channel="msedge", args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
    pg = b.new_page(viewport={"width": 1600, "height": 900})
    pg.goto(BASE + "/login"); pg.wait_for_timeout(1500)
    pg.screenshot(path=OUT + "login.png")
    print("after login:", pg.url)
    pg.goto(BASE + "/dashboard"); pg.wait_for_timeout(2500)
    pg.screenshot(path=OUT + "dashboard.png")
    pg.goto(BASE + "/projects"); pg.wait_for_timeout(2500)
    pg.screenshot(path=OUT + "projects.png")
    links = pg.eval_on_selector_all("a", "els => els.map(e => e.getAttribute('href'))")
    print(sorted(set(l for l in links if l)))
    b.close()
