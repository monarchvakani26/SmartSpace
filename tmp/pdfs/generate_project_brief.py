from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import (
    BaseDocTemplate,
    Frame,
    Image,
    PageBreak,
    PageTemplate,
    Paragraph,
    Spacer,
    Table,
    TableStyle,
    KeepTogether,
)


ROOT = Path(r"C:\Users\HP\Downloads\SmartSpace")
OUT = ROOT / "output" / "pdf" / "SmartSpace_Project_Brief.pdf"
SHOT_DIR = ROOT / "docs" / "deck_build" / "shots"
OUT.parent.mkdir(parents=True, exist_ok=True)


class BriefDocTemplate(BaseDocTemplate):
    def __init__(self, filename, **kwargs):
        super().__init__(filename, **kwargs)
        frame = Frame(self.leftMargin, self.bottomMargin, self.width, self.height, id="normal")
        self.addPageTemplates([PageTemplate(id="brief", frames=frame, onPage=draw_page)])


def draw_page(canvas, doc):
    canvas.saveState()
    width, height = A4
    if doc.page == 1:
        canvas.setFillColor(colors.HexColor("#0F1629"))
        canvas.rect(0, 0, width, height, fill=1, stroke=0)
        canvas.setFillColor(colors.HexColor("#A67C52"))
        canvas.rect(0, height - 18 * mm, width, 18 * mm, fill=1, stroke=0)
    else:
        canvas.setStrokeColor(colors.HexColor("#E2E8F0"))
        canvas.line(doc.leftMargin, 15 * mm, width - doc.rightMargin, 15 * mm)
        canvas.setFillColor(colors.HexColor("#64748B"))
        canvas.setFont("Helvetica", 8)
        canvas.drawString(doc.leftMargin, 9 * mm, "SmartSpace - Project Brief")
        canvas.drawRightString(width - doc.rightMargin, 9 * mm, f"Page {doc.page}")
    canvas.restoreState()


styles = getSampleStyleSheet()
styles.add(ParagraphStyle(name="CoverTitle", parent=styles["Title"], fontName="Helvetica-Bold", fontSize=30, leading=35, textColor=colors.white, alignment=TA_CENTER, spaceAfter=12))
styles.add(ParagraphStyle(name="CoverSub", parent=styles["Normal"], fontName="Helvetica", fontSize=13, leading=19, textColor=colors.HexColor("#E2E8F0"), alignment=TA_CENTER))
styles.add(ParagraphStyle(name="H1Custom", parent=styles["Heading1"], fontName="Helvetica-Bold", fontSize=20, leading=24, textColor=colors.HexColor("#0F1629"), spaceBefore=6, spaceAfter=10))
styles.add(ParagraphStyle(name="H2Custom", parent=styles["Heading2"], fontName="Helvetica-Bold", fontSize=13, leading=17, textColor=colors.HexColor("#334155"), spaceBefore=8, spaceAfter=5))
styles.add(ParagraphStyle(name="BodyCustom", parent=styles["BodyText"], fontName="Helvetica", fontSize=9.5, leading=14, textColor=colors.HexColor("#334155"), spaceAfter=7))
styles.add(ParagraphStyle(name="Small", parent=styles["BodyText"], fontName="Helvetica", fontSize=8, leading=11, textColor=colors.HexColor("#64748B"), spaceAfter=4))
styles.add(ParagraphStyle(name="Callout", parent=styles["BodyText"], fontName="Helvetica-Bold", fontSize=10, leading=14, textColor=colors.HexColor("#0F1629"), backColor=colors.HexColor("#F1F5F9"), borderColor=colors.HexColor("#CBD5E1"), borderWidth=0.5, borderPadding=8, spaceBefore=5, spaceAfter=9))
styles.add(ParagraphStyle(name="Caption", parent=styles["BodyText"], fontName="Helvetica-Oblique", fontSize=7.8, leading=10, textColor=colors.HexColor("#64748B"), alignment=TA_CENTER, spaceAfter=8))
styles.add(ParagraphStyle(name="BulletCustom", parent=styles["BodyText"], fontName="Helvetica", fontSize=9.2, leading=13, leftIndent=13, firstLineIndent=-8, textColor=colors.HexColor("#334155"), spaceAfter=3))


def P(text, style="BodyCustom"):
    return Paragraph(text, styles[style])


def bullets(items):
    return [P(f"- {item}", "BulletCustom") for item in items]


def screenshot(name, caption, width=82 * mm):
    path = SHOT_DIR / name
    if not path.exists():
        return P(f"Screenshot unavailable: {name}", "Small")
    img = Image(str(path))
    ratio = img.imageHeight / float(img.imageWidth)
    img.drawWidth = width
    img.drawHeight = width * ratio
    return [img, P(caption, "Caption")]


story = []

# Cover
story += [Spacer(1, 55 * mm), P("SMARTSPACE", "CoverTitle"), P("Full Project Brief and Presentation Script", "CoverSub"), Spacer(1, 10 * mm), P("Constraint-based parametric interior design studio with explainable assist features", "CoverSub"), Spacer(1, 48 * mm), P("Prepared from the current project UI, backend, and assist-service implementation", "CoverSub"), PageBreak()]

story += [P("1. Executive overview", "H1Custom"), P("SmartSpace is a constraint-based parametric interior design studio. It helps an interior designer convert a room brief into a measurable room layout, validate furniture placement, explore a synchronized 3D view, estimate project cost, and generate a quotation. It also includes a lightweight firm desk for leads, clients, projects, orders, inventory, and reports.")]
story += [P("The central design principle is explainability. Spatial recommendations are based on visible rules and heuristics such as room dimensions, furniture footprints, door clearance, circulation width, and budget. A room photo can initialize an approximate editable plan, but the product does not claim exact 3D reconstruction from one image.", "Callout")]
story += [P("2. Problem and solution", "H1Custom"), P("Interior designers often move between separate tools for lead management, room planning, furniture selection, costing, quotations, and order follow-up. SmartSpace connects those activities in one workflow so a design decision can be traced from space planning to cost and fulfilment.")]
story += bullets(["Capture a lead or client.", "Create a project and define the room.", "Place furniture on a scaled plan.", "Check collisions, boundaries, door obstructions, and walkability.", "Use explainable recommendations to furnish or improve the room.", "Customize materials, finishes, colors, and hardware.", "Calculate a parametric estimate and generate a quotation.", "Track orders, inventory, reports, and benchmark evidence."])

story += [P("3. Who does what", "H1Custom")]
role_rows = [
    [P("Role", "Small"), P("Responsibility", "Small")],
    [P("Designer", "Small"), P("Creates projects, defines rooms, arranges furniture, uses 2D/3D planning, AI Coach, customization, costing, and quotations.", "Small")],
    [P("Sales executive", "Small"), P("Captures leads, records contact details, tracks sources and statuses, and helps convert prospects into clients or projects.", "Small")],
    [P("Admin", "Small"), P("Oversees the workspace and user access. Backend supports admin-only user management and role-based access control.", "Small")],
    [P("Production / procurement", "Small"), P("Uses orders and inventory to follow fulfilment, materials, stock, and procurement prices.", "Small")],
    [P("Client", "Small"), P("Is represented through client records, project association, quotation details, and contact information. There is no separate client portal in the current build.", "Small")],
]
role_table = Table(role_rows, colWidths=[36 * mm, 124 * mm], repeatRows=1)
role_table.setStyle(TableStyle([
    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0F1629")),
    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
    ("GRID", (0, 0), (-1, -1), 0.35, colors.HexColor("#CBD5E1")),
    ("VALIGN", (0, 0), (-1, -1), "TOP"),
    ("BACKGROUND", (0, 1), (-1, -1), colors.HexColor("#F8FAFC")),
    ("LEFTPADDING", (0, 0), (-1, -1), 7), ("RIGHTPADDING", (0, 0), (-1, -1), 7),
    ("TOPPADDING", (0, 0), (-1, -1), 6), ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
]))
story += [role_table, Spacer(1, 7), P("4. End-to-end demonstration script", "H1Custom")]

steps = [
    ("Login and workspace", "The user signs in and enters the protected SmartSpace workspace. The sidebar provides Dashboard, Leads, Projects, Clients, Quotations, Orders, Inventory, AI Benchmarks, Reports, Vendors, Tasks, and Settings."),
    ("Dashboard", "The dashboard shows total leads, active projects, orders, revenue, recent projects, and tasks. The user can start a new project or open an existing one."),
    ("Lead and client management", "Leads can be searched and filtered by status. A lead captures name, phone, email, source, and status. Clients are shown as contact records and can be selected during project creation."),
    ("Project and room setup", "The wizard collects project name, client, project type, description, room type, and dimensions, then initializes a parametric room and opens the Design Studio."),
    ("Scaled 2D design", "The designer adds catalog items and uses select, move, rotate, delete, duplicate, undo, redo, zoom, save, Photo to Plan, Realistic Render, and 2D/3D controls."),
    ("Spatial analysis", "The room is checked for collisions, boundary violations, door obstructions, clearance problems, and an overall score. Recommendations are shown in human-readable form."),
    ("AI Studio Coach", "Auto-Furnish Room selects pieces using room dimensions, style, budget, and explicit rules. Optimize Clearances repositions items to reduce conflicts. Apply Suggested Fix applies a highlighted correction."),
    ("Photo to Plan beta", "The user uploads a JPEG or PNG, supplies a known reference dimension, and can draw a calibration line. Approximate detected objects are reviewed and imported as editable footprints."),
    ("Customization and costing", "Furniture items can be customized by material, finish, color, and hardware. The live cost adder flows into parametric pricing and quotation data."),
    ("Quotation and fulfilment", "Pricing shows cost breakdowns and settings. Quotation Preview supports a client-facing PDF flow. Orders, inventory, reports, and benchmark screens continue the business workflow."),
]
for i, (title, body) in enumerate(steps, 1):
    story += [P(f"{i}. {title}", "H2Custom"), P(body)]

story += [PageBreak(), P("5. UI screenshots and feature tour", "H1Custom")]
screens = [
    ("dashboard.png", "Dashboard - KPIs, recent projects, and tasks"),
    ("studio.png", "Design Studio - scaled planning workspace and AI Coach"),
    ("view3d.png", "3D View - synchronized room visualization"),
    ("quotation.png", "Quotation Preview - line items and project quotation"),
    ("inventory.png", "Inventory - stock, categories, units, and prices"),
    ("evaluation.png", "AI Benchmarks - evidence for layout and optimization"),
]
for idx in range(0, len(screens), 2):
    row = []
    for name, caption in screens[idx:idx + 2]:
        row.append(screenshot(name, caption, 77 * mm))
    table = Table([row], colWidths=[82 * mm, 82 * mm], hAlign="CENTER")
    table.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP"), ("LEFTPADDING", (0, 0), (-1, -1), 2), ("RIGHTPADDING", (0, 0), (-1, -1), 2)]))
    story += [table, Spacer(1, 5)]

story += [PageBreak(), P("6. Full UI feature inventory", "H1Custom")]
feature_groups = {
    "Global UI": ["Protected routes and authenticated application shell", "Fixed sidebar navigation with active states", "User identity, role display, and logout", "Toast notifications", "Responsive cards, tables, modals, forms, status pills, search, and pagination-style controls", "Lazy-loaded pages for lighter login startup"],
    "Design UI": ["Scaled 2D room canvas", "Furniture catalog by category", "Select, move, rotate, delete, duplicate, undo, redo, and zoom", "Item properties panel", "Synchronized 3D view using React Three Fiber / Three.js utilities", "Room photo backdrop", "AI Coach and properties tabs", "Collision, boundary, door-clearance, and score feedback", "Auto-furnish and clearance optimization", "Approximate Photo to Plan workflow", "Realistic render modal", "Material, finish, color, hardware, and live cost customization", "Save and reload layout state"],
    "Operations UI": ["Dashboard KPIs and recent project overview", "Lead table with search, status filter, and add-lead modal", "Client list with contact details and add-client action", "Project list and create-project wizard", "Quotation preview and PDF output", "Orders table with status pills and search", "Inventory table with search, add-item modal, stock, and prices", "Reports and analytics", "AI Benchmark evaluation page"],
}
for title, items in feature_groups.items():
    story += [P(title, "H2Custom")] + bullets(items)

story += [P("7. Technical architecture", "H1Custom"), P("Frontend: React, Vite, TypeScript, React Router, Zustand, Tailwind-style utility classes, Lucide icons, React Three Fiber / Three.js, and PDF utilities. The frontend contains the pages, design studio state, local layout algorithms, API client, authentication store, fallback data mode, evaluation runner, and PDF font utilities."), P("Backend: Express and Prisma expose authenticated REST endpoints for authentication, dashboard, leads, clients, projects, rooms and layouts, furniture, quotations, orders, inventory, and users. PostgreSQL is the intended persistent database. The backend includes JWT authentication, role checks, ownership checks, validation, login rate limiting, security headers, CORS configuration, and a health endpoint."), P("Assist service: FastAPI exposes endpoints for scene analysis, recommendations, cost prediction, layout optimization, health/status, and photorealistic rendering. The recommendation engine is rule-based and explainable. The cost model is optional and can use a persisted model file or a formula fallback." )]

story += [P("8. Implemented versus optional", "H1Custom"), P("Implemented core", "H2Custom")] + bullets(["Main authenticated UI and route structure.", "Project and room creation flow.", "Scaled layout editing with furniture catalog.", "Layout state management with undo/redo.", "2D spatial analysis and local optimization utilities.", "3D scene view.", "AI Coach interactions for furnishing and optimization.", "Cost calculation and quotation preview/PDF flow.", "Leads, clients, orders, inventory, reports, and evaluation screens.", "Backend REST routes and Prisma schema for the firm workflow.", "Local fallback mode for core frontend demonstrations."])
story += [P("Optional integrations", "H2Custom")] + bullets(["PostgreSQL persistence through the backend.", "FastAPI assist service.", "Persisted cost prediction model file.", "Pretrained photo segmentation dependencies.", "External photorealistic image providers and API keys."])
story += [P("Important demo notes", "H2Custom")] + bullets(["Photo to Plan is approximate and editable, not exact reconstruction.", "The recommendation engine is rule-based and heuristic, not trained furniture-design intelligence.", "Vendors, Tasks, and Settings currently route to existing pages as placeholders.", "Some table pagination and action buttons are UI scaffolding rather than complete enterprise workflows.", "Development mock or fallback data may appear when services or database persistence are unavailable."])

story += [P("9. Closing statement", "H1Custom"), P("SmartSpace connects spatial design with operational workflow. Its differentiator is the combination of a parametric room editor, explainable spatial checks, AI-assisted but user-controlled layout suggestions, material-aware costing, quotation generation, and fulfilment tracking. The system makes design decisions measurable and traceable while remaining honest about the limits of single-image analysis and optional AI services.", "Callout"), P("One-line introduction: SmartSpace is an explainable, constraint-based interior design and project operations platform that turns room dimensions and furniture choices into validated layouts, 3D views, cost estimates, quotations, and fulfilment tracking.")]


doc = BriefDocTemplate(str(OUT), pagesize=A4, rightMargin=25 * mm, leftMargin=25 * mm, topMargin=22 * mm, bottomMargin=20 * mm, title="SmartSpace Project Brief", author="SmartSpace")
doc.build(story)
print(OUT)
