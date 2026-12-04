import re
src = open("build.py", encoding="utf-8").read()
a = src.index("# ---------- 8 prototype"); b = src.index("# ---------- 9 AI components")
new = '''# ---------- 8 prototype
s = prs.slides.add_slide(blank); title(s, "Implementation: working prototype", 8)
tiles = [("shots/dashboard.png", "Dashboard and CRM (sample data)"), ("shots/studio.png", "2D design studio with Layout Health"),
         ("shots/view3d.png", "3D view: Iso, Corner, Eye, Top"), ("shots/quotation.png", "Quotation preview with PDF export")]
TW, TH = 5.95, 2.66
for i, (fn, cap) in enumerate(tiles):
    im = Image.open(fn).crop((0, 0, 1600, 719)); out = "tile%d.png" % i; im.save(out)
    x = 0.55 + (i % 2) * 6.3; y = 1.2 + (i // 2) * 2.95
    pic = s.shapes.add_picture(out, Inches(x), Inches(y), Inches(TW), Inches(TH))
    pic.line.color.rgb = RGBColor(0xC9, 0xD3, 0xE3); pic.line.width = Pt(1)
    card(s, x + 0.15, y + TH - 0.5, 3.6, 0.38, cap, size=12)
text(s, 0.55, 6.6, 12.2, 0.3, "Live screenshots of the running prototype (React front end, local fallback data).", size=10, color=GREY, italic=True)

# ---------- 8b AI coach and benchmarks
s = prs.slides.add_slide(blank); title(s, "AI coach and in-app benchmarks", 9)
im = Image.open("shots/coach.png").crop((1253, 137, 1575, 755)); im.save("coach_crop.png")
s.shapes.add_picture("coach_crop.png", Inches(0.55), Inches(1.3), Inches(2.9), Inches(5.57))
label(s, 3.7, 1.3, 5, "AI design coach (rules / heuristic)")
text(s, 3.7, 1.6, 3.4, 3.2, ["•  Flags problems in plain language, e.g. bed inside the wardrobe clearance zone", "•  Layout Health score and walkable area",
                             "•  Parametric cost estimate with a predicted range", "•  Auto-furnish and Optimize Clearances in one click",
                             "•  Every result is labelled with the method that produced it"], size=13)
im = Image.open("shots/evaluation.png").crop((220, 0, 1600, 640)); im.save("eval_crop.png")
label(s, 7.3, 1.3, 5, "AI and optimization benchmarks page")
s.shapes.add_picture("eval_crop.png", Inches(7.3), Inches(1.6), Inches(5.5), Inches(2.55))
text(s, 7.3, 4.3, 5.5, 0.3, "In-app suite: 12 standard test rooms with the greedy optimizer", size=12, color=NAVY, bold=True)
for i, (v, d) in enumerate([("12 / 12", "rooms collision-free after optimizing"), ("+37.0 pts", "average layout health gain"), ("-1.17", "collisions per room on average")]):
    x = 7.3 + i * 1.85
    box(s, x, 4.75, 1.75, 1.25, fill=PANEL, shape=MSO_SHAPE.ROUNDED_RECTANGLE)
    text(s, x, 4.82, 1.75, 0.5, v, size=20, color=NAVY, bold=True, font=HF, align=PP_ALIGN.CENTER)
    text(s, x + 0.05, 5.35, 1.65, 0.65, d, size=11, align=PP_ALIGN.CENTER)
text(s, 7.3, 6.15, 5.5, 0.6, "The larger 200-room study with simulated annealing is on the results slide.", size=11, color=GREY, italic=True)
text(s, 3.7, 5.0, 3.4, 1.6, "Photo to Plan (Beta) turns a photo into an approximate editable plan; users calibrate the scale.", size=12, color=GREY, italic=True)

'''
src = src[:a] + new + src[b:]
for old, nw in [(12, 13), (11, 12), (10, 11), (9, 10)]:
    src = re.sub(r'(title\(s, "[^"]*", )%d\)' % old, r'\g<1>%d)' % nw, src)
open("build.py", "w", encoding="utf-8").write(src)
