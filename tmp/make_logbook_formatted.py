import sys
sys.path.insert(0, "tmp")
from logbook_data import *
from docx import Document
from docx.shared import Pt, Inches
from docx.enum.text import WD_ALIGN_PARAGRAPH as A
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.oxml.ns import qn
from docx.oxml import OxmlElement

FONT = "Times New Roman"
doc = Document()
sec = doc.sections[0]
sec.page_width, sec.page_height = Inches(8.27), Inches(11.69)  # A4, as in the report
sec.left_margin = sec.right_margin = Inches(1.25)
sec.top_margin = sec.bottom_margin = Inches(1)
st = doc.styles["Normal"]
st.font.name = FONT
st.font.size = Pt(12)
st.element.rPr.rFonts.set(qn("w:eastAsia"), FONT)
st.paragraph_format.line_spacing = 1.15

# centred page number in footer
fp = sec.footer.paragraphs[0]
fp.alignment = A.CENTER
run = fp.add_run()
for kind, txt in (("begin", None), (None, "PAGE"), ("end", None)):
    if kind:
        e = OxmlElement("w:fldChar")
        e.set(qn("w:fldCharType"), kind)
    else:
        e = OxmlElement("w:instrText")
        e.set(qn("xml:space"), "preserve")
        e.text = txt
    run._r.append(e)


def para(text="", size=12, bold=False, italic=False, align=A.JUSTIFY, after=6, before=0, keep=False):
    p = doc.add_paragraph()
    p.alignment = align
    p.paragraph_format.space_after = Pt(after)
    p.paragraph_format.space_before = Pt(before)
    if keep:
        p.paragraph_format.keep_with_next = True
    if text:
        r = p.add_run(text)
        r.bold, r.italic = bold, italic
        r.font.size = Pt(size)
        r.font.name = FONT
    return p


def heading(text):
    return para(text, 20, True, align=A.LEFT, after=12, keep=True)


def sub(text):
    return para(text, 13, True, align=A.LEFT, after=4, before=8, keep=True)


def header():
    para("Shah & Anchor Kutchhi Engineering College", 15, True, align=A.CENTER, after=0)
    para("(An Autonomous Institute Affiliated to University of Mumbai)", 10, align=A.CENTER, after=0)
    para("Mumbai-400 088, MAHARASHTRA (India)", 10, True, align=A.CENTER, after=0)
    para("Department of Computer Engineering  |  Academic Year: " + ACADEMIC_YEAR, 10.5, align=A.CENTER, after=18)


def shade(cell, color="E3E3E3"):
    s = OxmlElement("w:shd")
    s.set(qn("w:val"), "clear")
    s.set(qn("w:color"), "auto")
    s.set(qn("w:fill"), color)
    cell._tc.get_or_add_tcPr().append(s)


def table(rows, head, widths=None, size=10.5, center_cols=()):
    t = doc.add_table(rows=1, cols=len(head))
    t.style = "Table Grid"
    t.alignment = WD_TABLE_ALIGNMENT.CENTER
    t.autofit = False

    def fill(cell, text, bold=False, ci=0):
        cell.text = ""
        p = cell.paragraphs[0]
        p.paragraph_format.space_after = Pt(2)
        p.paragraph_format.space_before = Pt(2)
        p.paragraph_format.line_spacing = 1.0
        if ci in center_cols:
            p.alignment = A.CENTER
        r = p.add_run(str(text))
        r.bold = bold
        r.font.size = Pt(size)
        r.font.name = FONT

    for i, h in enumerate(head):
        fill(t.rows[0].cells[i], h, True, i)
        shade(t.rows[0].cells[i])
    th = OxmlElement("w:tblHeader")
    th.set(qn("w:val"), "true")
    t.rows[0]._tr.get_or_add_trPr().append(th)
    for row in rows:
        cells = t.add_row().cells
        cs = OxmlElement("w:cantSplit")
        cs.set(qn("w:val"), "true")
        t.rows[-1]._tr.get_or_add_trPr().append(cs)
        for i, v in enumerate(row):
            fill(cells[i], v, False, i)
    if widths:
        for row in t.rows:
            for c, w in zip(row.cells, widths):
                c.width = Inches(w)
    return t


def newpage():
    doc.add_page_break()


# ---------- Cover (mirrors the report title page) ----------
para(TITLE, 20, align=A.CENTER, after=14, before=30)
para("A", 14, align=A.CENTER, after=4)
para("LOGBOOK", 22, align=A.CENTER, after=6)
para("Submitted for Partial fulfillment of the Requirement For the award of the degree of", 10.5, italic=True, align=A.CENTER, after=14)
para("BACHELOR OF TECHNOLOGY", 14, align=A.CENTER, after=2)
para("In", 12, align=A.CENTER, after=2)
para("Computer Engineering", 14, align=A.CENTER, after=16)
para("Submitted by", 15, italic=True, align=A.CENTER, after=6)
for rn, n in students:
    para(f"{n} ( {rn} )", 12, align=A.CENTER, after=0)
para("", after=10)
para("Under the guidance of", 12, align=A.CENTER, after=0)
para(GUIDE, 12, True, align=A.CENTER, after=40)  # room for college logo
para("DEPARTMENT OF COMPUTER ENGINEERING", 13, align=A.CENTER, after=0)
para("SHAH & ANCHOR KUTCHHI ENGINEERING COLLEGE (An Autonomous Institute Affiliated to University of Mumbai) MUMBAI- 400088, MAHARASHTRA (INDIA) 2026–2027", 13, align=A.CENTER)
newpage()

# ---------- Student information ----------
header()
heading("Student Information")
sub("Project Title")
para("“" + TITLE + "”", 13, True, align=A.LEFT, after=12)
rows = [["Roll No"] + [s[0] for s in students], ["Name"] + [s[1] for s in students],
        ["Class with Division"] + ["<Class/Div>"] * 4, ["Contact No."] + ["<...>"] * 4,
        ["E-mail"] + ["<...>"] * 4, ["Address"] + ["<...>"] * 4]
table(rows, ["", "Student 1", "Student 2", "Student 3", "Student 4"], [1.2, 1.1, 1.1, 1.1, 1.1], 9.5)
sub("Project Guide")
para(GUIDE + ", Department of Computer Engineering", align=A.LEFT)
newpage()

# ---------- POs ----------
header()
heading("Program Outcomes (POs)")
table(pos, ["PO", "Outcome"], [0.6, 5.2], 10)
newpage()

# ---------- Instructions + declaration ----------
header()
heading("Instructions to Students")
para("1. The logbook must be submitted to the Guide or Co-Guide for verification and evaluation of project activities at least once in a week.", align=A.LEFT)
para("2. Logbook duly signed by guide must be submitted with project report for evaluation at the end of semester to the department.", align=A.LEFT, after=24)
heading("Candidate’s Declaration")
para("We hereby declare that the work presented in this Logbook for the project entitled “" + TITLE + "” is an authentic record of our own work carried out during the period from July 2026 to December 2026 under the supervision of " + GUIDE + ". Where we have used the ideas or words of others, we have adequately cited and referenced the original sources. We have adhered to all principles of academic honesty and integrity and have not misrepresented, fabricated or falsified any idea, data, fact or source in our project work. We promise to maintain a minimum of 75% attendance, as per the University of Mumbai norms. We understand that any violation of the above will be cause for disciplinary action by the Institute.", after=14)
t = table([[n, rn, ""] for rn, n in students], ["Name of the Student", "Roll No.", "Signature"], [2.2, 1.9, 1.7], 10.5)
for r in t.rows[1:]:
    r.height = Inches(0.4)
para("", after=6)
para("Date:", align=A.LEFT, after=0)
para("Place: Mumbai", align=A.LEFT)
newpage()

# ---------- CO-PO ----------
header()
heading("Course Outcome (CO) – PO – PSO Mapping")
table([
    [1, "CSM5011", "Acquire practical knowledge within the chosen area of technology for societal/research/innovation/entrepreneurship project development.", 3, 15, "1, 2", "1,2,3,4,5,6,7,9,10,11,12"],
    [2, "CSM5012", "Identify, analyze, formulate and solve the problem with a comprehensive and systematic approach by applying engineering knowledge.", 3, 35, "1, 2", "1,2,3,4,5,6,8,9,10,11,12"],
    [3, "CSM5013", "Contribute as an individual or in a team in development of technical projects.", 3, 30, "1, 2", "2,3,4,5,9,10,11"],
    [4, "CSM5014", "Develop effective communication skills for presentation of project related activities.", 3, 20, "1, 2", "9,10"],
], ["LO No.", "Unique LO No.", "LO (Students will be able to ...)", "Blooms Level", "%", "PSOs", "PO"],
    [0.45, 0.8, 2.3, 0.55, 0.4, 0.5, 1.0], 9.5, center_cols=(0, 3, 4, 5))
newpage()

# ---------- Weekly progress ----------
header()
heading("Weekly Progress Report")
t = table([[i + 1, dates[i], weeks[i], ""] for i in range(len(weeks))],
          ["Week No.", "Date", "Contents", "Guide Sign."], [0.6, 0.95, 3.35, 0.9], 10, center_cols=(0, 1))
for r in t.rows[1:]:
    r.height = Inches(0.55)
newpage()

# ---------- Attendance ----------
header()
heading("Attendance Certificate")
para("To,\t\t\t\t\t\t\t\t\tDate:", align=A.LEFT, after=0)
para("The Principal", align=A.LEFT, after=0)
para("Shah & Anchor Kutchhi Engineering College, Chembur, Mumbai-88", align=A.LEFT, after=10)
para("Subject: Confirmation of Attendance", bold=True, align=A.LEFT)
para("Respected Sir,", align=A.LEFT)
names = ", ".join(n for _, n in students)
para(f"This is to certify that Final Year (B.Tech) students {names} have duly attended the sessions on the day allotted to them during the period from {dates[0]} to {dates[-1]} for performing the project titled “{TITLE}”. They were punctual and regular in their attendance. Following is the detailed record of the students’ attendance.", after=10)
sub("Attendance Record")
table([[d, "", "", "", ""] for d in dates], ["Date"] + [n + "\nPresent/Absent" for _, n in students],
      [0.95, 1.2, 1.2, 1.2, 1.2], 9.5, center_cols=(0,))
para("", after=14)
para("Signature and Name of the Guide", bold=True, align=A.RIGHT, after=0)
para(GUIDE, align=A.RIGHT)

doc.save("output/SmartSpace_Logbook_Formatted.docx")
print("saved")
