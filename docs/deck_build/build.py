from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.enum.dml import MSO_LINE
from pptx.chart.data import CategoryChartData
from pptx.enum.chart import XL_CHART_TYPE, XL_LEGEND_POSITION, XL_LABEL_POSITION
from PIL import Image

NAVY = RGBColor(0x1E, 0x3A, 0x5F); GOLD = RGBColor(0xC0, 0x86, 0x4A); PANEL = RGBColor(0xE8, 0xEE, 0xF7)
GREEN = RGBColor(0x2E, 0x8B, 0x57); AMBER = RGBColor(0xD9, 0x96, 0x2B); GREY = RGBColor(0x6B, 0x72, 0x80)
WHITE = RGBColor(255, 255, 255); INK = RGBColor(0x22, 0x2B, 0x38); MID = RGBColor(0x4A, 0x7F, 0xB5)
YEL = RGBColor(0xFF, 0xF0, 0xB3); LIGHT = RGBColor(0x9F, 0xB8, 0xD8); GRID = RGBColor(0xDD, 0xDD, 0xDD)
HF = "Georgia"; BF = "Calibri"
FOOT = "SmartSpace ERP  |  Major Project-I  |  Review 2"
SHOTS = "C:/Users/HP/AppData/Local/Temp/claude/2aa8dd3df7583267/7525f51a-a42d-4614-94be-da35793bebe1/images/7.jpg"

prs = Presentation(); prs.slide_width = Inches(13.333); prs.slide_height = Inches(7.5)
blank = prs.slide_layouts[6]


def box(s, x, y, w, h, fill=None, line=None, shape=MSO_SHAPE.RECTANGLE, dash=False, lw=1):
    sh = s.shapes.add_shape(shape, Inches(x), Inches(y), Inches(w), Inches(h))
    if shape == MSO_SHAPE.ROUNDED_RECTANGLE:
        sh.adjustments[0] = 0.08
    if fill is None:
        sh.fill.background()
    else:
        sh.fill.solid(); sh.fill.fore_color.rgb = fill
    if line is None:
        sh.line.fill.background()
    else:
        sh.line.color.rgb = line; sh.line.width = Pt(lw)
        if dash:
            sh.line.dash_style = MSO_LINE.DASH
    sh.shadow.inherit = False
    return sh


def text(s, x, y, w, h, t, size=14, color=INK, bold=False, font=BF, italic=False,
         align=PP_ALIGN.LEFT, anchor=MSO_ANCHOR.TOP, shape=None):
    sh = shape or s.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    tf = sh.text_frame; tf.word_wrap = True; tf.vertical_anchor = anchor
    tf.margin_left = tf.margin_right = Inches(0.08); tf.margin_top = tf.margin_bottom = Inches(0.04)
    lines = t if isinstance(t, list) else [t]
    for i, l in enumerate(lines):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.alignment = align
        r = p.add_run(); r.text = l; f = r.font
        f.size = Pt(size); f.color.rgb = color; f.bold = bold; f.italic = italic; f.name = font
    return sh


def card(s, x, y, w, h, t, size=13, fill=NAVY, color=WHITE, bold=True, dash=False, line=None):
    sh = box(s, x, y, w, h, fill=fill, line=line, shape=MSO_SHAPE.ROUNDED_RECTANGLE, dash=dash, lw=1.25)
    text(s, 0, 0, 0, 0, t, size=size, color=color, bold=bold, align=PP_ALIGN.CENTER,
         anchor=MSO_ANCHOR.MIDDLE, shape=sh)
    return sh


def flow(s, labels, x, y, total_w, h, fill=NAVY, color=WHITE, size=12, gap=0.34):
    n = len(labels); bw = (total_w - gap * (n - 1)) / n
    for i, l in enumerate(labels):
        bx = x + i * (bw + gap)
        card(s, bx, y, bw, h, l, size=size, fill=fill, color=color)
        if i < n - 1:
            box(s, bx + bw + 0.03, y + h / 2 - 0.14, gap - 0.06, 0.28, fill=MID, shape=MSO_SHAPE.RIGHT_ARROW)


def footer(s, n, dark=False):
    c = LIGHT if dark else GREY
    text(s, 0.55, 7.0, 8, 0.3, FOOT, size=10, color=c)
    text(s, 12.0, 7.0, 0.8, 0.3, str(n), size=10, color=c, align=PP_ALIGN.RIGHT)


def title(s, t, n):
    text(s, 0.55, 0.4, 12.2, 0.8, t, size=32, color=NAVY, bold=True, font=HF)
    footer(s, n)


def label(s, x, y, w, t, color=GOLD):
    text(s, x, y, w, 0.3, t.upper(), size=11, color=color, bold=True)


def table(s, x, y, w, colw, rows, rowh=0.45, size=12, hdr=NAVY, color_map=None, bold_first=False, hdr_size=None):
    nr, nc = len(rows), len(rows[0])
    gs = s.shapes.add_table(nr, nc, Inches(x), Inches(y), Inches(w), Inches(rowh * nr))
    t = gs.table
    tblPr = gs._element.graphic.graphicData.tbl.tblPr
    tblPr.set('bandRow', '0'); tblPr.set('firstRow', '0')
    for i, cw in enumerate(colw):
        t.columns[i].width = Inches(cw)
    for r in range(nr):
        t.rows[r].height = Inches(rowh)
        for c in range(nc):
            cell = t.cell(r, c); cell.margin_left = cell.margin_right = Inches(0.1)
            cell.vertical_anchor = MSO_ANCHOR.MIDDLE
            cell.fill.solid()
            cell.fill.fore_color.rgb = hdr if r == 0 else WHITE
            tf = cell.text_frame; tf.word_wrap = True
            run = tf.paragraphs[0].add_run(); run.text = rows[r][c]
            f = run.font; f.name = BF
            if r == 0:
                f.size = Pt(hdr_size or size); f.bold = True; f.color.rgb = WHITE
            else:
                f.size = Pt(size); f.color.rgb = INK; f.bold = (bold_first and c == 0)
                if color_map and (r, c) in color_map:
                    f.color.rgb = color_map[(r, c)]; f.bold = True
    return t


def style_chart(ch, vmax):
    ch.value_axis.maximum_scale = vmax; ch.value_axis.minimum_scale = 0
    ch.value_axis.major_gridlines.format.line.color.rgb = GRID
    ch.value_axis.tick_labels.font.size = Pt(10); ch.category_axis.tick_labels.font.size = Pt(11)
    pl = ch.plots[0]; pl.has_data_labels = True; pl.gap_width = 60
    pl.data_labels.font.size = Pt(12); pl.data_labels.position = XL_LABEL_POSITION.OUTSIDE_END


def chart_title(ch, t):
    ch.has_title = True; ch.chart_title.text_frame.text = t
    r = ch.chart_title.text_frame.paragraphs[0].runs[0]; r.font.size = Pt(12); r.font.bold = False


# ---------- 1 title
s = prs.slides.add_slide(blank); box(s, 0, 0, 13.333, 7.5, fill=NAVY)
box(s, 0.8, 2.1, 0.9, 0.07, fill=GOLD)
text(s, 0.75, 2.3, 11.5, 1.0, "SmartSpace ERP", size=54, color=WHITE, bold=True, font=HF)
text(s, 0.75, 3.35, 11.5, 1.0, "One structured design for layout, 3D view, costing and quotation", size=24, color=LIGHT)
text(s, 0.75, 4.7, 11, 0.4, "Major Project-I  |  Review 2", size=16, color=GOLD, bold=True)
text(s, 0.75, 5.15, 11.8, 0.4, "Sanjana Shimpi (9-49)   Nishika Bhosale (9-05)   Harsh Solanki (9-53)   Monarch Vakani (9-61)", size=14, color=WHITE)
text(s, 0.75, 5.55, 11, 0.4, "B.Tech  |  Guide: [name]", size=14, color=LIGHT)

# ---------- 2 question
s = prs.slides.add_slide(blank); box(s, 0, 0, 13.333, 7.5, fill=NAVY)
label(s, 0.7, 0.8, 5, "The question", LIGHT)
text(s, 0.7, 1.2, 12, 1.8, "Why does one interior project need five different tools?", size=40, color=WHITE, bold=True, font=HF)
flow(s, ["WhatsApp and calls", "Excel sheets", "Design tool", "Costing by hand", "Quotation document", "Separate inventory"],
     0.7, 3.7, 11.9, 1.0, fill=PANEL, color=NAVY, size=14)
text(s, 0.7, 5.2, 12, 0.4, "SmartSpace ERP asks a different question:", size=16, color=LIGHT)
text(s, 0.7, 5.65, 12, 0.8, "What if one structured design drove all of it?", size=30, color=GOLD, bold=True, italic=True, font=HF)
footer(s, 2, True)

# ---------- 3 literature
s = prs.slides.add_slide(blank); title(s, "Literature survey", 3)
rows = [["Work", "What it does", "Gap or relevance for SmartSpace"],
        ["Holodeck\nYang et al., CVPR 2024", "LLM plans the floor plan and layout; constraint-based placement of 50K+ assets. Preferred over a procedural baseline by 680 participants.", "Built for training AI agents. No costing, BOM or quotation."],
        ["I-Design\nÇelen et al., 2024", "LLM agents build a scene graph; a placement algorithm positions objects. Beat LayoutGPT on GPT-4V criteria.", "Single-room visual design. No cost or business workflow."],
        ["DecoMind\nAlshehri et al., 2025", "Generates layouts from room type, style and furniture choice; classifiers check the match.", "Aimed at individuals redesigning one room, not at firms."],
        ["ControlNet\nZhang et al., 2023", "Adds spatial conditions such as depth maps to diffusion image models.", "Basis of our local render. The image is not authoritative geometry."],
        ["Cutting-stock models\nFurini et al., 2016; Morabito and Arenales, 2000", "Optimal panel nesting for wood sheets in furniture production.", "Basis for the Project-II cut-list module."]]
table(s, 0.55, 1.45, 12.25, [3.3, 5.0, 3.95], rows, rowh=0.9, size=13, bold_first=True)

# ---------- 4 problem
s = prs.slides.add_slide(blank); title(s, "Problem statement and gap analysis", 4)
box(s, 0.55, 1.3, 12.25, 1.35, fill=PANEL, shape=MSO_SHAPE.ROUNDED_RECTANGLE)
label(s, 0.75, 1.38, 5, "Problem statement")
text(s, 0.75, 1.7, 11.9, 0.95, "Interior-design firms create layouts, check them, visualize them, estimate costs and prepare quotations in separate tools. This causes manual effort, inconsistent estimates and slow revisions. They need one system in which a single structured design drives validation, visualization, costing, BOM and quotation.", size=14)
Y, N = "Yes", "No"
rows = [["", "Design from room geometry", "Spatial checks", "Cost from the design", "Quotation", "CRM and orders"],
        ["Academic layout generators (Holodeck, I-Design, DecoMind)", Y, Y, N, N, N],
        ["General business ERPs", N, N, N, Y, Y],
        ["SmartSpace ERP (ours)", Y, Y, "Yes (initial)", Y, Y]]
cm = {}
for r in range(1, 4):
    for c in range(1, 6):
        cm[(r, c)] = GREEN if rows[r][c].startswith("Yes") else GREY
t = table(s, 0.55, 2.9, 12.25, [3.85, 1.7, 1.5, 1.7, 1.7, 1.8], rows, rowh=0.62, size=13, color_map=cm, hdr_size=12)
for c in range(6):
    t.cell(3, c).fill.fore_color.rgb = PANEL
    t.cell(3, c).text_frame.paragraphs[0].runs[0].font.bold = True
for r in range(4):
    for c in range(1, 6):
        t.cell(r, c).text_frame.paragraphs[0].alignment = PP_ALIGN.CENTER
text(s, 0.55, 5.7, 12.25, 0.9, "In the sources we reviewed, layout generation, costing and business operations are treated separately. SmartSpace connects them through one structured design.", size=16, color=NAVY, italic=True)

# ---------- 5 market
s = prs.slides.add_slide(blank); title(s, "Market need", 5)
cd = CategoryChartData(); cd.categories = ["IMARC (total) to 2034", "Mordor (total) to 2031", "Magicbricks (home) to 2030"]
cd.add_series("2025 estimate", (37, 31, 12)); cd.add_series("Projected, end year", (75, 65, 25))
ch = s.shapes.add_chart(XL_CHART_TYPE.COLUMN_CLUSTERED, Inches(0.55), Inches(1.35), Inches(7.6), Inches(4.9), cd).chart
chart_title(ch, "Published India interior design market estimates (USD billion)")
ch.has_legend = True; ch.legend.position = XL_LEGEND_POSITION.BOTTOM; ch.legend.include_in_layout = False; ch.legend.font.size = Pt(11)
for ser, col in zip(ch.plots[0].series, (MID, NAVY)):
    ser.format.fill.solid(); ser.format.fill.fore_color.rgb = col
style_chart(ch, 90)
text(s, 0.55, 6.3, 7.6, 0.6, "Sources: IMARC Group, Mordor Intelligence, Magicbricks. Estimates differ because each report defines the market differently.", size=10, color=GREY)
text(s, 8.6, 1.4, 4.2, 0.8, "USD 12-37B", size=34, color=NAVY, bold=True, font=HF)
text(s, 8.6, 2.2, 4.2, 0.8, "size of the market in 2025, depending on how it is defined", size=14)
text(s, 8.6, 3.2, 4.2, 0.8, "8-13%", size=34, color=NAVY, bold=True, font=HF)
text(s, 8.6, 4.0, 4.2, 0.8, "projected yearly growth across the three reports", size=14)
b = box(s, 8.65, 5.0, 4.15, 1.5, fill=YEL, line=AMBER, shape=MSO_SHAPE.ROUNDED_RECTANGLE)
text(s, 0, 0, 0, 0, ["OUR SURVEY (fill in real results)", "[N] designers and firms surveyed. [X]% quote in Excel. [X]% would use an integrated tool."], size=12, shape=b)
b.text_frame.paragraphs[0].runs[0].font.bold = True

# ---------- 6 objectives
s = prs.slides.add_slide(blank); title(s, "Objectives and proposed solution", 6)
objs = ["Parametric 2D room-design studio with furniture customization", "3D view generated from the same design data",
        "Spatial checks and a layout health score", "Cost estimate and client quotation (PDF) from the design",
        "CRM, projects, orders and reports in one application", "Evaluate the checker, optimizer and render with measured tests"]
for i, o in enumerate(objs):
    x = 0.55 + (i % 3) * 4.15; y = 1.4 + (i // 3) * 1.3
    box(s, x, y, 3.95, 1.15, fill=PANEL, shape=MSO_SHAPE.ROUNDED_RECTANGLE)
    text(s, x + 0.1, y + 0.2, 0.6, 0.7, str(i + 1), size=30, color=GOLD, bold=True, font=HF)
    text(s, x + 0.75, y + 0.1, 3.1, 0.95, o, size=13, anchor=MSO_ANCHOR.MIDDLE)
label(s, 0.55, 4.15, 5, "Proposed solution")
text(s, 0.55, 4.45, 12.2, 0.5, "One structured design is the single source of truth. Everything else is derived from it.", size=17, color=NAVY, bold=True)
flow(s, ["Parametric 2D design", "Geometry model", "Spatial analysis", "3D view", "Material and cost", "Bill of materials", "Quotation"],
     0.55, 5.15, 12.25, 0.95, size=12, gap=0.3)
card(s, 5.0, 6.3, 2.6, 0.5, "AI render (in progress)", size=12, fill=WHITE, color=NAVY, dash=True, line=MID)

# ---------- 7 architecture
s = prs.slides.add_slide(blank); title(s, "Methodology and architecture", 7)


def layer(x, y, w, h, head, sub, dash=False):
    box(s, x, y, w, h, fill=WHITE if dash else PANEL, line=NAVY, shape=MSO_SHAPE.ROUNDED_RECTANGLE, dash=dash, lw=1.25)
    text(s, x, y + 0.05, w, 0.35, head, size=13, color=NAVY, bold=True, align=PP_ALIGN.CENTER)
    if sub:
        text(s, x, y + 0.42, w, h - 0.4, sub, size=11, color=INK, align=PP_ALIGN.CENTER)


layer(0.55, 1.4, 7.3, 0.95, "Presentation Layer: React + TypeScript", "Dashboard | Leads | Projects | Design Studio (2D) | 3D View (Three.js) | Quotation | Reports")
layer(0.55, 2.8, 3.6, 1.15, "Application Layer: Node.js + Express", "Auth | CRM | Projects | Costing | Quotation | Orders")
layer(4.25, 2.8, 3.6, 1.15, "AI Service: Python (FastAPI)", "Layout analysis | Coach | Optimizer | Cost estimate | Photo analysis")
layer(0.55, 4.4, 3.6, 1.0, "Data Layer: Local Database", "Users | Clients | Projects | Designs | Quotations")
layer(4.25, 4.4, 3.6, 1.0, "Local Image Generation (in progress)", "ComfyUI + Stable Diffusion + ControlNet Depth", dash=True)
for x in (2.25, 5.95):
    box(s, x, 2.4, 0.2, 0.35, fill=MID, shape=MSO_SHAPE.DOWN_ARROW)
box(s, 2.25, 3.98, 0.2, 0.38, fill=MID, shape=MSO_SHAPE.DOWN_ARROW)
layer(0.55, 5.7, 7.3, 0.6, "Packaging (planned): Electron shell + installer for Windows desktop", "", dash=True)
text(s, 0.55, 6.4, 7.3, 0.3, "Solid boxes are implemented. Dashed boxes are in progress or planned.", size=11, color=GREY)
for i, (h, b_) in enumerate([("Layered and local-first", "React front end, Node.js API, Python AI service and a local database. The app runs on one machine."),
                             ("One data model", "A catalogue item is a furniture type. A furniture instance is one object in one room, with its own size, position, rotation and material."),
                             ("Traceable", "Design versioning (planned) will tie each quotation and BOM to the design it came from.")]):
    text(s, 8.4, 1.4 + i * 1.75, 4.4, 0.4, h, size=17, color=NAVY, bold=True)
    text(s, 8.4, 1.85 + i * 1.75, 4.4, 1.3, b_, size=13)

# ---------- 8 prototype
s = prs.slides.add_slide(blank); title(s, "Implementation: working prototype", 8)
tiles = [("shots/dashboard.png", "Dashboard and CRM (sample data)"), ("shots/studio.png", "2D design studio with Layout Health"),
         ("shots/view3d.png", "3D view: Iso, Corner, Eye, Top"), ("shots/quotation.png", "Quotation preview with PDF export")]
TW, TH = 5.95, 2.45
for i, (fn, cap) in enumerate(tiles):
    im = Image.open(fn).crop((0, 0, 1600, 658)); out = "tile%d.png" % i; im.save(out)
    x = 0.55 + (i % 2) * 6.3; y = 1.15 + (i // 2) * 2.85
    pic = s.shapes.add_picture(out, Inches(x), Inches(y), Inches(TW), Inches(TH))
    pic.line.color.rgb = RGBColor(0xC9, 0xD3, 0xE3); pic.line.width = Pt(1)
    card(s, x, y + TH + 0.04, TW, 0.32, cap, size=12)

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

# ---------- 9 AI components
s = prs.slides.add_slide(blank); title(s, "AI components and local rendering", 10)
IMP, EXP, PRG, P2 = "Implemented", "Experimental", "In progress", "Project-II"
rows = [["Component", "Method", "Status"],
        ["Layout health", "Geometry rules: boundary, collision, walkability", IMP],
        ["AI design coach", "Rules and heuristics, auto-furnish", IMP],
        ["Layout optimizer", "Simulated annealing over position and rotation", IMP],
        ["Cost estimate", "Parametric, from furniture specifications", IMP],
        ["Photo to Plan (Beta)", "SegFormer scene analysis, approximate room", EXP],
        ["Photorealistic render", "Stable Diffusion + ControlNet depth", PRG],
        ["Budget-aware optimization", "Cost-constrained search / OR-Tools", P2]]
col = {IMP: GREEN, EXP: AMBER, PRG: AMBER, P2: GREY}
table(s, 0.55, 1.35, 7.4, [2.3, 3.4, 1.7], rows, rowh=0.52, size=12, bold_first=True,
      color_map={(r, 2): col[rows[r][2]] for r in range(1, 8)})
label(s, 8.4, 1.3, 4, "Local rendering pipeline")
stages = [("Three.js 3D scene", 0), ("Colour image + depth map", 0), ("Python AI service", 0),
          ("ComfyUI: Stable Diffusion 1.5 + ControlNet depth", 1), ("Rendered interior image", 2)]
for i, (l, d) in enumerate(stages):
    y = 1.7 + i * 0.82
    card(s, 8.4, y, 4.4, 0.55, l, size=12, fill=WHITE if d == 1 else (MID if d == 2 else NAVY),
         color=NAVY if d == 1 else WHITE, dash=(d == 1), line=MID if d == 1 else None)
    if i < 4:
        box(s, 10.45, y + 0.57, 0.3, 0.23, fill=MID, shape=MSO_SHAPE.DOWN_ARROW)
text(s, 0.55, 5.7, 7.6, 1.2, "Why local: an external image API (xAI Grok) was integrated first, but live generation was blocked by an HTTP 403 (no credits). We moved to a cost-free local pipeline. The laptop has no NVIDIA GPU, so Stable Diffusion 1.5 runs on CPU first. The render is visualization only; dimensions and costs come from the structured design.", size=12)

# ---------- 10 results
s = prs.slides.add_slide(blank); title(s, "Results and challenges", 11)
label(s, 0.55, 1.25, 5, "Measured layout evaluation")
cd = CategoryChartData(); cd.categories = ["Unoptimized", "Greedy", "Random search", "Annealing"]
cd.add_series("Collision-free rooms (%)", (10, 33, 55, 77))
ch = s.shapes.add_chart(XL_CHART_TYPE.COLUMN_CLUSTERED, Inches(0.55), Inches(1.55), Inches(5.3), Inches(2.85), cd).chart
ch.has_legend = False; chart_title(ch, "Collision-free rooms (%), 200 synthetic rooms")
style_chart(ch, 100)
ser = ch.plots[0].series[0]; ser.format.fill.solid(); ser.format.fill.fore_color.rgb = MID
pt = ser.points[3]; pt.format.fill.solid(); pt.format.fill.fore_color.rgb = NAVY
rows = [["Metric (seed 42)", "Before", "Annealing"], ["Mean collisions per room", "5.77", "0.57"],
        ["Layout score (0-100)", "13.4", "61.9"], ["Door violations", "4.25", "1.21"]]
table(s, 0.55, 4.5, 5.3, [2.7, 1.2, 1.4], rows, rowh=0.36, size=11)
b = box(s, 0.55, 6.0, 5.3, 0.9, fill=YEL, line=AMBER, shape=MSO_SHAPE.ROUNDED_RECTANGLE)
text(s, 0, 0, 0, 0, ["Annealing vs greedy: 4.92 fewer collisions per room (95% CI -5.81 to -4.04). Holds across seeds 1-5 (75-84% collision-free).",
                     "Still to measure: cost estimate vs hand calculation; time to quotation vs Excel."], size=10, shape=b, anchor=MSO_ANCHOR.MIDDLE)
label(s, 6.3, 1.25, 5, "Challenges and solutions")
chs = [("External image API blocked", "Moved to a local pipeline with no recurring cost."),
       ("No NVIDIA GPU", "Run Stable Diffusion 1.5 on CPU first; the 3D preview stays as a fallback."),
       ("Keeping 2D, 3D and cost consistent", "One structured design is the single source of truth."),
       ("Photo to Plan accuracy", "Marked Beta: one photo cannot give exact dimensions, so users calibrate.")]
for i, (h, d) in enumerate(chs):
    y = 1.55 + i * 0.98
    box(s, 6.3, y, 6.5, 0.88, fill=PANEL, shape=MSO_SHAPE.ROUNDED_RECTANGLE)
    text(s, 6.4, y + 0.03, 6.3, 0.35, h, size=14, color=NAVY, bold=True)
    text(s, 6.4, y + 0.4, 6.3, 0.45, d, size=12)
label(s, 6.3, 5.55, 5, "Functional tests")
tests = [("2D design, persistence, 3D viewer", "Passed", GREEN), ("Layout optimizer and security tests", "Passed", GREEN),
         ("Quotation PDF", "Final check pending", AMBER)]
for i, (n_, st, c) in enumerate(tests):
    y = 5.88 + i * 0.34
    text(s, 6.3, y, 4.4, 0.32, n_, size=12)
    text(s, 10.5, y, 2.3, 0.32, st, size=12, color=c, bold=True)

# ---------- 11 team
s = prs.slides.add_slide(blank); title(s, "Learning, contribution and teamwork", 12)
for i, (n_, r_) in enumerate([("Sanjana Shimpi", "B.Tech 9-49"), ("Nishika Bhosale", "B.Tech 9-05"),
                              ("Harsh Solanki", "B.Tech 9-53"), ("Monarch Vakani", "B.Tech 9-61")]):
    x = 0.55 + i * 3.1
    box(s, x, 1.35, 2.95, 1.9, fill=PANEL, shape=MSO_SHAPE.ROUNDED_RECTANGLE)
    text(s, x + 0.1, 1.42, 2.8, 0.4, n_, size=16, color=NAVY, bold=True)
    text(s, x + 0.1, 1.8, 2.8, 0.3, r_, size=11, color=GREY)
    b = box(s, x + 0.15, 2.2, 2.65, 0.9, fill=YEL, line=AMBER, shape=MSO_SHAPE.ROUNDED_RECTANGLE)
    text(s, 0, 0, 0, 0, "[modules built]", size=12, shape=b, anchor=MSO_ANCHOR.MIDDLE)
label(s, 0.55, 3.6, 5, "What we learned")
text(s, 0.55, 3.95, 5.9, 2.5, ["•  Parametric design and 3D with Three.js", "•  REST APIs with TypeScript and Node.js",
                               "•  Python services, scene segmentation and diffusion pipelines", "•  Simulated annealing and reproducible evaluation",
                               "•  Cost estimation and quotation logic"], size=14)
label(s, 6.9, 3.6, 5, "World-of-work exposure")
b = box(s, 6.9, 3.95, 5.9, 1.3, fill=YEL, line=AMBER, shape=MSO_SHAPE.ROUNDED_RECTANGLE)
text(s, 0, 0, 0, 0, "[interviews with designers, survey of N firms, workshop or site visit, tools explored]", size=12, shape=b, anchor=MSO_ANCHOR.MIDDLE)
label(s, 6.9, 5.55, 1, "SDG")
card(s, 7.6, 5.4, 2.5, 0.6, "SDG 9  Industry, Innovation", size=12)
card(s, 10.3, 5.4, 2.5, 0.6, "SDG 11  Sustainable Cities", size=12)

# ---------- 12 future
s = prs.slides.add_slide(blank); title(s, "Future work, timeline and references", 13)
steps = [("Requirements, survey, literature", "Done", GREEN), ("Core ERP and CRM", "Done", GREEN),
         ("2D studio, 3D view, layout health", "Done", GREEN), ("Costing, quotation and optimizer", "Done", GREEN),
         ("Local AI rendering", "In progress", AMBER), ("BOM, desktop app", "Project-II", GREY)]
for i, (h, st, c) in enumerate(steps):
    x = 0.55 + i * 2.07
    box(s, x, 1.3, 1.95, 1.3, fill=PANEL, shape=MSO_SHAPE.ROUNDED_RECTANGLE)
    text(s, x + 0.05, 1.33, 1.85, 0.75, h, size=12, color=NAVY, bold=True)
    card(s, x + 0.15, 2.1, 1.65, 0.38, st, size=11, fill=c)
label(s, 0.55, 2.8, 5, "Project-II plan")
text(s, 0.55, 3.1, 12.2, 1.6, ["•  Budget-aware optimization, compared with random and manual placement", "•  Automatic BOM and panel cut-list to reduce waste",
                               "•  Cost prediction trained on real quotation data", "•  Finish local rendering and measure its fidelity",
                               "•  Windows desktop installer and role-based access"], size=14)
label(s, 0.55, 4.75, 5, "References")
L = ['[1] Y. Yang et al., "Holodeck: Language guided generation of 3D embodied AI environments," CVPR 2024, arXiv:2312.09067.',
     '[2] A. Çelen et al., "I-Design: Personalized LLM interior designer," arXiv:2404.02838, 2024.',
     '[3] R. Alshehri et al., "DecoMind: A generative AI system for personalized interior layouts," arXiv:2508.16696, 2025.']
R = ['[4] L. Zhang, A. Rao, M. Agrawala, "Adding conditional control to text-to-image diffusion models," arXiv:2302.05543, 2023.',
     '[5] F. Furini, E. Malaguti, D. Thomopulos, "Modeling 2D guillotine cutting problems via integer programming," INFORMS J. Comput., 28(4), 2016.',
     '[6] R. Morabito, M. Arenales, "Optimizing the cutting of stock plates in a furniture company," Int. J. Prod. Res., 38(12), 2000.',
     '[7] IMARC Group; Mordor Intelligence; Magicbricks: India interior design market reports, 2025-26.']
text(s, 0.55, 5.05, 6.0, 1.9, L, size=10, color=GREY)
text(s, 6.8, 5.05, 6.0, 1.9, R, size=10, color=GREY)
prs.save("SmartSpace_Review2_final.pptx")
