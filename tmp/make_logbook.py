from datetime import date, timedelta
from docx import Document
from docx.shared import Pt
from docx.enum.text import WD_ALIGN_PARAGRAPH

TITLE = "SmartSpace ERP: AI-Powered Interior Design, Estimation and Business Management Platform"
ACADEMIC_YEAR = "2026-2027"
students = [("22UF17149CM133", "Nishika Bhosale"), ("23UF18283CM175", "Sanjana Shimpi"), ("23UF18514CM178", "Harsh Solanki"), ("23UF18253CM183", "Monarch Vakani")]
GUIDE = "Ms. Shilpa Kalantri"

weeks = [
    "Problem Identification, Study of Interior Design Workflow and Discussion with an Interior Designer",
    "Requirement Analysis, Fixing Scope, User Roles and Module List",
    "Literature Survey: Existing Tools (Planner 5D, Foyr Neo, SketchUp, Zoho CRM) and Research Papers (Make it Home, Simulated Annealing)",
    "Finalization of Problem Statement and Objectives; System Architecture (React, Express, FastAPI, PostgreSQL)",
    "Database Schema Design with Prisma (Users, Projects, Rooms, Layouts, Quotations, Orders)",
    "Backend Setup: Express APIs, JWT Authentication and Role-Based Access",
    "Core ERP Modules: Leads, Clients and Projects (Frontend and Backend Integration)",
    "Core ERP Modules: Orders and Basic Inventory; Dashboard Development",
    "2D Parametric Design Studio: Furniture Catalogue, Add, Move, Resize, Rotate, Undo/Redo",
    "3D Visualisation with Three.js / React Three Fiber, Synchronised with 2D Plan and Camera Presets",
    "Material, Finish and Hardware Customisation; Parametric Costing Service",
    "Quotation Preview Page and PDF Generation (Unicode Rupee Symbol Fix)",
    "Spatial Analysis: Collision, Boundary and Door Checks, Walkability and Layout Score; Rule-Based Furnishing",
    "Layout Optimisation by Simulated Annealing; Greedy and Random Search Baselines; Evaluation on 200 Synthetic Rooms",
    "Cost Prediction Models (Linear Regression, Random Forest, XGBoost), AI Design Coach and Photo-to-Plan (Beta, SegFormer)",
    "Plagiarism Check (Turnitin 4%), Term I Report Preparation, Documentation and Semester VIII Planning",
]
dates = ["08/07/2026","15/07/2026","22/07/2026","29/07/2026","05/08/2026","12/08/2026","19/08/2026","26/08/2026",
         "02/09/2026","09/09/2026","16/09/2026","30/09/2026","14/10/2026","04/11/2026","18/11/2026","02/12/2026"]

doc = Document()
st = doc.styles["Normal"]
st.font.name = "Times New Roman"
st.font.size = Pt(12)


def para(text, size=12, bold=False, center=True, space=6):
    p = doc.add_paragraph()
    r = p.add_run(text)
    r.bold = bold
    r.font.size = Pt(size)
    if center:
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.space_after = Pt(space)
    return p


def header():
    para("Shah & Anchor Kutchhi Engineering College", 16, True, space=0)
    para("An Autonomous Institute Affiliated to University of Mumbai", 10, space=0)
    para("UG Program in Computer Engineering", 13, True, space=0)
    para(f"Academic Year: {ACADEMIC_YEAR}", 11, True, space=14)


def table(rows, head):
    t = doc.add_table(rows=0, cols=len(head))
    t.style = "Table Grid"
    c = t.add_row().cells
    for i, h in enumerate(head):
        c[i].text = ""
        c[i].paragraphs[0].add_run(h).bold = True
    for row in rows:
        c = t.add_row().cells
        for i, v in enumerate(row):
            c[i].text = str(v)
    return t


# Cover
header()
para("MINI PROJECT LOGBOOK", 26, True, space=18)
para("GROUP MEMBERS", 14)
for i, (_, n) in enumerate(students, 1):
    para(f"{i}. {n}", 13, center=False)
para("\nGUIDE", 14)
para(GUIDE, 13, True)
doc.add_page_break()

# Student info
header()
para("STUDENT INFORMATION", 14, True)
para("Project Title:", 12, True, center=False)
para(TITLE, 18, True, space=12)
table([["Roll No"] + [s[0] for s in students], ["Name"] + [s[1] for s in students],
       ["Class with Division"] + ["<Class/Div>"] * 4, ["Contact No."] + ["<...>"] * 4,
       ["E-mail"] + ["<...>"] * 4, ["Address"] + ["<...>"] * 4],
      head=["", "Student 1", "Student 2", "Student 3", "Student 4"])
doc.add_page_break()

# POs
header()
para("PROGRAM OUTCOMES (POs)", 14, True)
pos = [
    ("PO1", "Engineering knowledge: Apply the knowledge of mathematics, science, engineering fundamentals, and an engineering specialization to the solution of complex engineering problems."),
    ("PO2", "Problem analysis: Identify, formulate, review research literature, and analyse complex engineering problems reaching substantiated conclusion using first principles of mathematics, natural sciences, and engineering sciences."),
    ("PO3", "Design/development of solutions: Design solution for complex engineering problems and design system components or processes that meet the specified needs with appropriate consideration for the public health and safety, and the cultural, societal, and environmental considerations."),
    ("PO4", "Conduct investigations of complex problems: Use research-based knowledge and research methods including design of experiments, analysis and interpretation of data, and synthesis of the information to provide valid conclusions."),
    ("PO5", "Modern tool usage: Create, select, and apply appropriate techniques, resources, and modern engineering and IT tools including prediction and modeling to complex engineering activities with an understanding of the limitations."),
    ("PO6", "The engineer and society: Apply reasoning informed by the contextual knowledge to assess societal, health, safety, legal and cultural issues and the consequent responsibilities relevant to the professional engineering practice."),
    ("PO7", "Environment and sustainability: Understand the impact of the professional engineering solutions in societal and environmental contexts, and demonstrate the knowledge of, and need for sustainable development."),
    ("PO8", "Ethics: Apply ethical principles and commit to professional ethics and responsibilities and norms of the engineering practice."),
    ("PO9", "Individual and team work: Function effectively as an individual, and as a member or leader in diverse teams, and in multidisciplinary settings."),
    ("PO10", "Communication: Communicate effectively on complex engineering activities with the engineering community and with society at large, such as, being able to comprehend and write effective reports and design documentation, make effective presentations, and give and receive clear instructions."),
    ("PO11", "Project management and finance: Demonstrate knowledge and understanding of the engineering and management principles and apply these to one's own work, as a member and leader in a team, to manage projects and in multidisciplinary environments."),
    ("PO12", "Life-long learning: Recognize the need for, and have the preparation and ability to engage in independent and life-long learning in the broadest context of technological change."),
]
table(pos, head=["PO's", "OUTCOMES"])
doc.add_page_break()

# Instructions + declaration
header()
para("INSTRUCTIONS TO STUDENTS:", 14, True, center=False)
para("1. The logbook must be submitted to the Guide or Co-Guide for verification and evaluation of project activities at least once in a week.", center=False)
para("2. Logbook duly signed by guide must be submitted with project report for evaluation at the end of semester to the department.", center=False, space=24)
para("DECLARATION", 14, True, center=False)
para("We declare that this project represents my ideas in my own words and wherever others' ideas or words have been included, we have adequately cited and referenced the original sources. We also declare that We have adhered to all principles of academic honesty and integrity and have not misrepresented or fabricated or falsified any idea/data/fact/source in my project work. We promise to maintain minimum 75% attendance, as per the University of Mumbai norms. We understand that any violation of the above will be cause for disciplinary action by the Institute.", center=False, space=12)
para("Yours Faithfully", center=False)
for i in range(1, 5):
    para(f"{i}. ______________________", center=False)
para("(Signature of Students)", center=False)
doc.add_page_break()

# CO-PO
header()
para("COURSE OUTCOME (CO) - PO - PSO MAPPING", 14, True)
table([
    [1, "CSM5011", "Acquire practical knowledge within the chosen area of technology for societal/research/innovation/entrepreneurship project development.", 3, 15, "1, 2", "1,2,3,4,5,6,7,9,10,11,12"],
    [2, "CSM5012", "Identify, analyze, formulate and solve the problem with a comprehensive and systematic approach by applying engineering knowledge.", 3, 35, "1, 2", "1,2,3,4,5,6,8,9,10,11,12"],
    [3, "CSM5013", "Contribute as an individual or in a team in development of technical projects.", 3, 30, "1, 2", "2,3,4,5,9,10,11"],
    [4, "CSM5014", "Develop effective communication skills for presentation of project related activities.", 3, 20, "1, 2", "9,10"],
], head=["LO No.", "Unique LO No.", "LO (Students will be able to ...)", "Blooms Level", "%", "PSOs", "PO"])
doc.add_page_break()

# Weekly
header()
para("WEEKLY PROGRESS REPORT", 14, True)
table([[i + 1, dates[i], weeks[i], ""] for i in range(len(weeks))], head=["Week No.", "Date", "Contents", "Guide Sign."])
doc.add_page_break()

# Attendance
header()
para("Attendance Certificate", 14, True)
para("To,                                                                                   Date:\nThe Principal\nShah and Anchor Kutchhi Engineering College, Chembur, Mumbai-88", center=False)
para("Subject: Confirmation of Attendance", bold=True)
para("Respected Sir,", center=False)
names = ", ".join(n for _, n in students)
para(f"This is to certify that Final Year (B.Tech) students {names} have duly attended the sessions on the day allotted to them during the period from {dates[0]} to {dates[-1]} for performing the Project titled {TITLE}. They were punctual and regular in their attendance. Following is the detailed record of the students' attendance.", center=False)
para("Attendance Record:", bold=True, center=False)
table([[d, "", "", "", ""] for d in dates],
      head=["Date", "Student1\nPresent/Absent", "Student2\nPresent/Absent", "Student3\nPresent/Absent", "Student4\nPresent/Absent"])
para("\n\nSignature and Name of the Guide", bold=True).alignment = WD_ALIGN_PARAGRAPH.RIGHT

doc.save("output/SmartSpace_Logbook.docx")
print("saved")
