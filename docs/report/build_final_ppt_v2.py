"""Final Review deck for PredictiveX in the LeafLens reference style (dark title, card layouts, serif headings).
   python build_final_ppt_v2.py <review1.pptx> <screenshots_dir> <out.pptx>"""
import io
import sys
from pathlib import Path

from pptx import Presentation
from pptx.chart.data import CategoryChartData
from pptx.dml.color import RGBColor
from pptx.enum.chart import XL_CHART_TYPE, XL_LABEL_POSITION
from pptx.enum.shapes import MSO_SHAPE, MSO_SHAPE_TYPE
from pptx.enum.text import MSO_ANCHOR, PP_ALIGN
from pptx.oxml.ns import qn
from pptx.util import Emu, Inches, Pt
from lxml import etree

R1, SHOTS, OUT = sys.argv[1], Path(sys.argv[2]), sys.argv[3]
HEAD, BODY, MONO = 'Cambria', 'Calibri', 'Consolas'
C = lambda h: RGBColor.from_string(h)
NAVY, NAVY2, ORANGE, ORANGE_D = C('14213D'), C('1F2F5C'), C('F28A1E'), C('C86A0A')
GREEN, GREEN_L, BRICK, BRICK_L = C('2E7D5B'), C('E7F3EC'), C('C8553D'), C('FBE9E4')
SLATE, INK, GREY, LINE, BG, WHITE, CREAM = C('4F5D75'), C('1B1F2A'), C('5A6070'), C('E1E4EA'), C('F6F7FA'), C('FFFFFF'), C('FFF3E3')
DARK = C('0E1A33')

prs = Presentation()
prs.slide_width, prs.slide_height = Inches(13.333), Inches(7.5)
BLANK = prs.slide_layouts[6]
count = 0


def slide(bg=BG):
    global count
    s = prs.slides.add_slide(BLANK)
    s.background.fill.solid()
    s.background.fill.fore_color.rgb = bg
    count += 1
    return s


def rect(s, x, y, w, h, fill=WHITE, line=LINE, shape=MSO_SHAPE.ROUNDED_RECTANGLE, radius=0.04, lw=1.0):
    r = s.shapes.add_shape(shape, Inches(x), Inches(y), Inches(w), Inches(h))
    if shape == MSO_SHAPE.ROUNDED_RECTANGLE:
        r.adjustments[0] = radius
    if fill is None:
        r.fill.background()
    else:
        r.fill.solid()
        r.fill.fore_color.rgb = fill
    if line is None:
        r.line.fill.background()
    else:
        r.line.color.rgb = line
        r.line.width = Pt(lw)
    r.shadow.inherit = False
    return r


def txt(s, x, y, w, h, paras, size=12, color=INK, font=BODY, bold=False, align=PP_ALIGN.LEFT, anchor=MSO_ANCHOR.TOP, after=0, line=None, italic=False):
    """paras: list of paragraphs; a paragraph is a string or a list of (text, bold) runs; a dict gives per-paragraph options."""
    tb = s.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h))
    tf = tb.text_frame
    tf.word_wrap = True
    tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
    tf.vertical_anchor = anchor
    first = True
    for p_ in paras:
        opts = {}
        if isinstance(p_, dict):
            opts, p_ = p_, p_['t']
        runs = [(p_, bold)] if isinstance(p_, str) else p_
        p = tf.paragraphs[0] if first else tf.add_paragraph()
        first = False
        p.alignment = align
        p.space_after = Pt(opts.get('after', after))
        if line:
            p.line_spacing = line
        if opts.get('bullet'):
            pPr = p._p.get_or_add_pPr()
            pPr.set('marL', str(int(Inches(0.2))))
            pPr.set('indent', str(-int(Inches(0.2))))
            bu = etree.SubElement(pPr, qn('a:buChar'))
            bu.set('char', '•')
        for t, b in runs:
            r = p.add_run()
            r.text = t
            r.font.size = Pt(opts.get('size', size))
            r.font.bold = b
            r.font.italic = italic
            r.font.name = opts.get('font', font)
            r.font.color.rgb = opts.get('color', color)
    return tb


def title(s, text):
    txt(s, 0.55, 0.32, 11, 0.7, [text], size=30, color=NAVY, font=HEAD, bold=True, anchor=MSO_ANCHOR.MIDDLE)
    bar = rect(s, 0.55, 1.02, 0.9, 0.05, fill=ORANGE, line=None, shape=MSO_SHAPE.RECTANGLE)
    txt(s, 12.2, 7.1, 0.6, 0.25, [str(count)], size=10, color=GREY, align=PP_ALIGN.RIGHT)


def badge(s, cx, cy, d, label, fill=ORANGE, size=12):
    o = s.shapes.add_shape(MSO_SHAPE.OVAL, Inches(cx - d / 2), Inches(cy - d / 2), Inches(d), Inches(d))
    o.fill.solid()
    o.fill.fore_color.rgb = fill
    o.line.fill.background()
    o.shadow.inherit = False
    tf = o.text_frame
    tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
    tf.vertical_anchor = MSO_ANCHOR.MIDDLE
    p = tf.paragraphs[0]
    p.alignment = PP_ALIGN.CENTER
    r = p.add_run()
    r.text = label
    r.font.size, r.font.bold, r.font.name = Pt(size), True, BODY
    r.font.color.rgb = WHITE


def header_bar(s, x, y, w, text, fill, h=0.42, size=13):
    b = rect(s, x, y, w, h, fill=fill, line=None, shape=MSO_SHAPE.RECTANGLE)
    txt(s, x, y, w, h, [text], size=size, color=WHITE, bold=True, align=PP_ALIGN.CENTER, anchor=MSO_ANCHOR.MIDDLE)


def pill(s, x, y, w, h, text, fill, color=WHITE, size=11):
    rect(s, x, y, w, h, fill=fill, line=None, radius=0.5)
    txt(s, x, y, w, h, [text], size=size, color=color, bold=True, align=PP_ALIGN.CENTER, anchor=MSO_ANCHOR.MIDDLE)


def picture(s, blob, x, y, w=None, h=None):
    return s.shapes.add_picture(io.BytesIO(blob), Inches(x), Inches(y), Inches(w) if w else None, Inches(h) if h else None)


def shot(name):
    return (SHOTS / name).read_bytes()


# pictures from the Review 1 deck (use case, ER diagram) and the college logo
src = Presentation(R1)


def pics(idx):
    return [sh.image.blob for sh in src.slides[idx - 1].shapes if sh.shape_type == MSO_SHAPE_TYPE.PICTURE]


import zipfile
LOGO = zipfile.ZipFile(R1).read('ppt/media/image1.png')
USECASE, ER = pics(5)[0], pics(6)[0]

# ======================================================= 1 title
s = slide(DARK)
rect(s, 0.55, 0.45, 2.7, 0.9, fill=WHITE, line=None, radius=0.12)
picture(s, LOGO, 0.65, 0.52, w=2.5)
txt(s, 0.55, 1.75, 8.2, 1.4, ['AI-DRIVEN PREDICTIVE', 'MAINTENANCE SYSTEM'], size=34, color=WHITE, font=HEAD, bold=True)
txt(s, 0.55, 3.2, 8.2, 0.7, ['PredictiveX: anomaly detection, RUL prediction and explainable alerts for industrial machines'], size=16, color=C('C9D3EA'))
pill(s, 0.55, 4.05, 2.1, 0.5, 'FINAL REVIEW', C('F8D9B0'), color=NAVY, size=14)
rect(s, 0.55, 4.85, 8.2, 2.1, fill=C('12234A'), line=C('2A3A5F'), radius=0.05)
info = [('Student Name:', 'Pavithra M'), ('Register No:', '310624104221'), ('Department:', 'Computer Science & Engineering'),
        ('College:', 'Easwari Engineering College'), ('Course:', '2311CSC503R – Full Stack Development'), ('Faculty Guide:', 'Ms. Nagamani Segalla')]
for i, (k, v) in enumerate(info):
    txt(s, 0.85, 5.0 + i * 0.3, 8, 0.3, [[(k + '  ', True), (v, False)]], size=13, color=C('F4B26B'))
    # value in white
s_shapes = list(s.shapes)
for sh in s_shapes[-6:]:
    runs = sh.text_frame.paragraphs[0].runs
    runs[1].font.color.rgb = WHITE
o = s.shapes.add_shape(MSO_SHAPE.OVAL, Inches(10.0), Inches(1.6), Inches(2.5), Inches(2.5))
o.fill.solid(); o.fill.fore_color.rgb = ORANGE; o.line.color.rgb = C('F8B26A'); o.line.width = Pt(3); o.shadow.inherit = False
tf = o.text_frame; tf.vertical_anchor = MSO_ANCHOR.MIDDLE
p = tf.paragraphs[0]; p.alignment = PP_ALIGN.CENTER
r = p.add_run(); r.text = 'PX'; r.font.size, r.font.bold, r.font.name = Pt(60), True, HEAD; r.font.color.rgb = WHITE
txt(s, 9.2, 4.4, 4.1, 0.6, ['PredictiveX'], size=30, color=WHITE, font=HEAD, bold=True, align=PP_ALIGN.CENTER)
txt(s, 9.2, 5.05, 4.1, 0.5, ['Predict failures before they happen.'], size=15, color=C('C9D3EA'), align=PP_ALIGN.CENTER, italic=True)

# ======================================================= 2 project overview
s = slide(); title(s, 'Project Overview')
rect(s, 0.55, 1.35, 8.4, 3.35)
txt(s, 0.8, 1.5, 8, 0.4, ['What PredictiveX does'], size=16, color=NAVY, bold=True)
txt(s, 0.8, 2.0, 7.9, 2.6, [
    {'t': 'Collects six sensor types (vibration, temperature, pressure, current, speed, load) from machines over MQTT or REST.', 'bullet': True, 'after': 6},
    {'t': 'An Isolation Forest flags abnormal behavior and a Random Forest estimates the Remaining Useful Life (RUL).', 'bullet': True, 'after': 6},
    {'t': 'SHAP shows which sensors caused each alert, and a recommended action is attached to it.', 'bullet': True, 'after': 6},
    {'t': 'Alerts become work orders: admins assign them and engineers complete them on a mobile-friendly app.', 'bullet': True}], size=15)
for i, (big, small) in enumerate([('6', 'sensor types per machine'), ('2–10 s', 'new prediction per machine (configurable)'), ('2', 'user roles: admin and engineer')]):
    y = 1.35 + i * 1.15
    rect(s, 9.2, y, 3.6, 1.05)
    txt(s, 9.35, y, 1.45, 1.05, [big], size=26, color=GREEN, font=HEAD, bold=True, anchor=MSO_ANCHOR.MIDDLE, align=PP_ALIGN.CENTER)
    txt(s, 10.9, y, 1.8, 1.05, [small], size=12, color=GREY, anchor=MSO_ANCHOR.MIDDLE)
txt(s, 0.55, 4.95, 6, 0.4, ['The problem it solves'], size=16, color=NAVY, bold=True)
probs = [('15–40% of production is lost to unexpected breakdowns', ORANGE), ('Maintenance costs about 30% more without early warning', BRICK),
         ('Large volumes of sensor data are not analysed in real time', NAVY2), ('Alerts do not say why a fault is coming or how much life is left', GREEN)]
for i, (t, col) in enumerate(probs):
    x = 0.55 + i * 3.12
    rect(s, x, 5.4, 2.95, 1.45)
    badge(s, x + 0.5, 6.12, 0.62, str(i + 1), fill=col, size=15)
    txt(s, x + 0.95, 5.5, 1.9, 1.25, [t], size=12, color=INK, anchor=MSO_ANCHOR.MIDDLE)

# ======================================================= 3 existing solutions & limitations
s = slide(); title(s, 'Existing Solutions and Limitations')
for x, head, fill, items in ((0.55, 'Existing Solutions', NAVY, ['Reactive maintenance after equipment failure.', 'Preventive maintenance based on fixed schedules.',
                                                                'Basic threshold-based monitoring.', 'Manual analysis of sensor data.']),
                             (6.85, 'Limitations', BRICK, ['Failures may be detected too late.', 'Unnecessary maintenance and replacement.',
                                                           'Large sensor datasets are difficult to analyse manually.', 'Limited prediction of when a failure will occur.',
                                                           'Alerts often lack an explanation of why the failure is predicted.'])):
    rect(s, x, 1.35, 5.95, 4.35)
    header_bar(s, x + 0.25, 1.6, 5.45, head, fill)
    txt(s, x + 0.35, 2.25, 5.3, 3.3, [{'t': t, 'bullet': True, 'after': 16} for t in items], size=17.5)
rect(s, 0.55, 5.95, 12.25, 0.95, fill=CREAM, line=C('F3D2A6'))
txt(s, 0.8, 5.95, 11.75, 0.95, ['“Traditional systems detect failures late and provide limited predictive maintenance insights.”'], size=17, color=NAVY, font=HEAD, bold=True, anchor=MSO_ANCHOR.MIDDLE, align=PP_ALIGN.CENTER)

# ======================================================= 4 proposed solution & objectives
s = slide(); title(s, 'Proposed Solution and Objectives')
rect(s, 0.55, 1.35, 6.3, 5.5)
header_bar(s, 0.8, 1.6, 5.8, 'Proposed Solution', NAVY)
txt(s, 0.85, 2.25, 5.7, 4.5, [
    {'t': 'PredictiveX is an AI-powered predictive maintenance system that continuously analyzes industrial sensor data to identify abnormal equipment behavior and predict potential failures before they occur.', 'after': 12},
    {'t': 'The system combines real-time anomaly detection, RUL prediction, and Explainable AI (XAI) to give maintenance teams actionable insights instead of simple fault notifications, and turns alerts into maintenance work orders for engineers.'}],
    size=16.5, line=1.15)
rect(s, 7.05, 1.35, 5.75, 5.5)
header_bar(s, 7.3, 1.6, 5.25, 'Objectives', GREEN)
objs = ['Detect abnormal equipment behavior at an early stage.', 'Predict the Remaining Useful Life (RUL) of equipment.',
        'Identify the sensor parameters contributing to failures.', 'Provide real-time admin and mobile engineer dashboards.',
        'Generate explainable alerts and assign maintenance work orders.', 'Support data-driven maintenance decisions.']
for i, t in enumerate(objs):
    y = 2.3 + i * 0.77
    badge(s, 7.62, y + 0.3, 0.46, str(i + 1), fill=ORANGE, size=13)
    txt(s, 8.0, y, 4.6, 0.6, [t], size=14.5, anchor=MSO_ANCHOR.MIDDLE)

# ======================================================= 5 system requirements
s = slide(); title(s, 'System Requirements')
func = [('Real-Time Data Ingestion: ', 'sensor data via MQTT or REST APIs.'),
        ('Anomaly Detection: ', 'Isolation Forest flags abnormal behavior in incoming data.'),
        ('RUL Prediction: ', 'Random Forest estimates remaining useful life (optional GRU).'),
        ('Explainable Alerts: ', 'SHAP shows the sensor factors behind each alert.'),
        ('Real-Time Dashboard: ', 'live equipment health, risk scores and sensor trends.'),
        ('Recommendations & Work Orders: ', 'actions from risk and root cause; admins assign, engineers complete.'),
        ('Historical Data & Reporting: ', 'prediction and maintenance history for trends and reports.'),
        ('User & Role Management: ', 'secure login; engineers see only machines they have open work orders on.')]
nonf = [('Performance: ', 'a new prediction for every machine at each sampling frame (2–10 s, configurable).'),
        ('Scalability: ', 'machines and sensors can be added from the UI without code changes.'),
        ('Reliability: ', 'MQTT and WebSocket links reconnect automatically; stored history keeps monitoring continuous.'),
        ('Usability: ', 'intuitive dashboard and a mobile-friendly engineer app that need minimal training.'),
        ('Security: ', 'JWT login, hashed passwords, role-based access, CORS rules and login throttling.'),
        ('Maintainability: ', 'modular architecture; ML models and UI can be updated independently.'),
        ('Portability: ', 'on-premises or cloud with Docker (hosted on Vercel and Render).')]
for x, head, fill, items in ((0.55, 'Functional Requirements', GREEN, func), (6.85, 'Non-Functional Requirements', NAVY2, nonf)):
    rect(s, x, 1.3, 5.95, 5.65)
    header_bar(s, x + 0.2, 1.5, 5.55, head, fill)
    txt(s, x + 0.3, 2.1, 5.4, 4.8, [{'t': [(a, True), (b, False)], 'after': 11 if len(items) == 8 else 15} for a, b in items], size=14)

# ======================================================= 6 system architecture
s = slide(); title(s, 'System Architecture')
layers = [('Data Source Layer', 'Industrial machines and IoT sensors: temperature, vibration, pressure, current, speed, load.', ORANGE),
          ('Data Ingestion Layer', 'MQTT broker (Mosquitto) or REST API (POST /ingest/readings) feeding an ingestion queue.', GREEN),
          ('Processing & Storage', 'Cleaning, scaling and windowed features (Pandas, NumPy); stored in MySQL / PostgreSQL.', NAVY2),
          ('AI / Analytics Engine', 'Isolation Forest (anomaly), Random Forest (RUL), SHAP (explanations), risk engine and recommendation rules.', BRICK),
          ('Application Layer', 'FastAPI: REST endpoints, JWT login with role-based access, WebSocket live updates, alerts and work orders.', SLATE),
          ('Presentation Layer', 'React: admin dashboard (machines, work orders, reports) and engineer mobile app (my machines, alerts).', GREEN)]
for i, (h, d, col) in enumerate(layers):
    y = 1.3 + i * 0.93
    rect(s, 0.55, y, 7.6, 0.85)
    badge(s, 1.0, y + 0.425, 0.5, str(i + 1), fill=col, size=14)
    txt(s, 1.45, y + 0.07, 6.55, 0.3, [h], size=13.5, color=INK, bold=True)
    txt(s, 1.45, y + 0.36, 6.55, 0.5, [d], size=11.5, color=GREY)
txt(s, 8.5, 1.3, 4.3, 0.4, ['Data lifecycle'], size=16, color=NAVY, bold=True)
steps = ['Sensor sends a reading over MQTT or REST', 'Ingestion validates the frame and queues it', 'Features are computed and stored',
         'Models score anomaly, RUL and SHAP factors', 'Risk engine raises a de-duplicated alert', 'Admin assigns a work order; the engineer completes it']
for i, t in enumerate(steps):
    y = 1.8 + i * 0.72
    r_ = rect(s, 8.5, y, 4.3, 0.58, fill=GREEN if i == 5 else NAVY2, line=None, radius=0.1)
    txt(s, 8.65, y, 0.4, 0.58, [str(i + 1)], size=13, color=C('F8D9B0'), bold=True, anchor=MSO_ANCHOR.MIDDLE)
    txt(s, 9.05, y, 3.65, 0.58, [t], size=12, color=WHITE, anchor=MSO_ANCHOR.MIDDLE)
rect(s, 8.5, 6.2, 4.3, 0.7, fill=CREAM, line=C('F3D2A6'))
txt(s, 8.65, 6.2, 4.0, 0.7, ['Completed work orders return machines to service: a feedback loop.'], size=11.5, color=NAVY, anchor=MSO_ANCHOR.MIDDLE)

# ======================================================= 7 use case
s = slide(); title(s, 'Use Case Diagram')
rect(s, 0.55, 1.3, 7.0, 5.65)
picture(s, USECASE, 0.7, 1.4, h=5.45) if False else None
from PIL import Image
im = Image.open(io.BytesIO(USECASE)); ar = im.width / im.height
w_ = min(6.7, 5.4 * ar); h_ = w_ / ar
picture(s, USECASE, 0.55 + (7.0 - w_) / 2, 1.3 + (5.65 - h_) / 2, w=w_)
roles = [('Maintenance Engineer', GREEN, 'View my work orders, start and complete them with notes, and receive assignment notifications.'),
         ('System Administrator', NAVY2, 'Create and assign work orders, manage users and roles, configure machines, sensors and thresholds, generate reports and cost impact, view model analytics.'),
         ('Both roles', ORANGE_D, 'Log in, see the real-time dashboard, view alerts with explainable root cause and the RUL prediction, and acknowledge alerts.')]
for i, (h, col, d) in enumerate(roles):
    y = 1.3 + i * 1.92
    rect(s, 7.8, y, 5.0, 1.78)
    badge(s, 8.2, y + 0.42, 0.5, str(i + 1), fill=col, size=14)
    txt(s, 8.6, y + 0.17, 4.1, 0.5, [h], size=14.5, color=INK, bold=True, anchor=MSO_ANCHOR.MIDDLE)
    txt(s, 8.05, y + 0.75, 4.6, 1.0, [d], size=13, color=GREY)

# ======================================================= 8 ER diagram
s = slide(); title(s, 'ER Diagram')
rect(s, 0.55, 1.3, 8.0, 5.65)
im = Image.open(io.BytesIO(ER)); ar = im.width / im.height
w_ = min(7.7, 5.4 * ar); h_ = w_ / ar
picture(s, ER, 0.55 + (8.0 - w_) / 2, 1.3 + (5.65 - h_) / 2, w=w_)
rect(s, 8.8, 1.3, 4.0, 5.65)
txt(s, 9.05, 1.45, 3.6, 0.4, ['Where the data lives'], size=15, color=NAVY, bold=True)
txt(s, 9.05, 1.95, 3.55, 4.9, [
    {'t': 'MACHINE has SENSORs, and each sensor records SENSOR_READINGs over time.', 'bullet': True, 'after': 6},
    {'t': 'PREDICTION stores anomaly score, risk, RUL and recommended action; ALERT_FACTOR holds the SHAP factors.', 'bullet': True, 'after': 6},
    {'t': 'ALERT is raised from a prediction and acknowledged by a USER.', 'bullet': True, 'after': 6},
    {'t': 'WORK_ORDER links a prediction and machine to the admin who created it and the engineer it is assigned to.', 'bullet': True, 'after': 6},
    {'t': 'NOTIFICATION tells users about assignments.', 'bullet': True, 'after': 6},
    {'t': 'MySQL / PostgreSQL in production, SQLite for development; SQLAlchemy with Alembic migrations.', 'bullet': True}], size=13)

# ======================================================= 9 module description
s = slide(); title(s, 'Module Description')
mods = [('Data Acquisition', 'Collects real-time sensor data (six types) from industrial machines via MQTT / REST APIs.', 'MQTT  |  REST', ORANGE),
        ('Data Preprocessing', 'Cleans, normalizes and transforms raw sensor data into windowed features for model input.', 'Pandas  |  NumPy', GREEN),
        ('Anomaly Detection', 'Detects abnormal equipment behavior using an Isolation Forest model.', 'Isolation Forest', NAVY2),
        ('RUL Prediction', 'Estimates remaining useful life using a Random Forest model (optional GRU).', 'Random Forest  |  GRU', BRICK),
        ('Explainability', 'Generates SHAP-based explanations for each prediction and alert.', 'SHAP', SLATE),
        ('Dashboard & Alerts', 'Role-based dashboards and real-time alerts; admins assign work orders to engineers.', 'React  |  FastAPI', GREEN)]
for i, (h, d, tag, col) in enumerate(mods):
    x, y = 0.55 + (i % 3) * 4.15, 1.3 + (i // 3) * 2.85
    rect(s, x, y, 3.95, 2.7)
    badge(s, x + 0.55, y + 0.55, 0.62, str(i + 1), fill=col, size=16)
    txt(s, x + 1.05, y + 0.25, 2.8, 0.6, [h], size=15, color=INK, bold=True, anchor=MSO_ANCHOR.MIDDLE)
    txt(s, x + 0.3, y + 1.05, 3.4, 1.0, [d], size=13.5, color=GREY)
    rect(s, x + 0.3, y + 2.1, 3.35, 0.4, fill=GREEN_L, line=None, radius=0.1)
    txt(s, x + 0.3, y + 2.1, 3.35, 0.4, [tag], size=11, color=GREEN, bold=True, align=PP_ALIGN.CENTER, anchor=MSO_ANCHOR.MIDDLE)

# ======================================================= 10 technology stack
s = slide(); title(s, 'Technology Stack')
stack = [('Frontend', NAVY2, 'React (Vite), Bootstrap 5, Recharts; admin dashboard and mobile engineer app.'),
         ('Backend API', GREEN, 'FastAPI (Python); REST + WebSocket; JWT and role-based access; Alembic migrations.'),
         ('ML Models', ORANGE, 'scikit-learn: Isolation Forest and Random Forest (RUL); optional Keras GRU.'),
         ('Explainability', BRICK, 'SHAP ranks the sensors behind each alert; rule-based maintenance advice.'),
         ('Data & Messaging', SLATE, 'MQTT broker (Mosquitto), REST ingestion API, Pandas and NumPy.'),
         ('Database', NAVY, 'MySQL / PostgreSQL; SQLite for development; SQLAlchemy ORM.'),
         ('Deployment & Testing', GREEN, 'Docker Compose; Vercel + Render; pytest, Vitest and end-to-end tests.')]
for i, (h, col, d) in enumerate(stack):
    y = 1.3 + i * 0.8
    rect(s, 0.55, y, 8.5, 0.72)
    rect(s, 0.65, y + 0.09, 2.1, 0.54, fill=col, line=None, radius=0.08)
    txt(s, 0.65, y + 0.09, 2.1, 0.54, [h], size=12.5, color=WHITE, bold=True, align=PP_ALIGN.CENTER, anchor=MSO_ANCHOR.MIDDLE)
    txt(s, 2.95, y, 6.0, 0.72, [d], size=11.5, color=INK, anchor=MSO_ANCHOR.MIDDLE)
rect(s, 9.3, 1.3, 3.5, 5.52)
txt(s, 9.55, 1.45, 3.1, 0.4, ['Data flow'], size=15, color=NAVY, bold=True)
flow = ['Sensor data', 'Preprocess', 'Anomaly + RUL', 'Explain', 'Alert', 'Work order']
for i, t in enumerate(flow):
    y = 2.05 + i * 0.78
    pill(s, 9.6, y, 2.9, 0.5, t, GREEN if i == 5 else NAVY2, size=12)
    if i < 5:
        txt(s, 9.6, y + 0.48, 2.9, 0.3, ['▼'], size=9, color=ORANGE, align=PP_ALIGN.CENTER)

# ======================================================= 11 AI models & techniques
s = slide(); title(s, 'AI Models and Techniques')
ai = [('Anomaly Detection', NAVY2, 'Learns normal behaviour from healthy sensor data and flags abnormal windows.', ['Isolation Forest'], 'F1 0.90 on held-out simulated machines'),
      ('RUL Prediction', GREEN, 'Predicts remaining useful life in operating hours from windowed sensor features.', ['Random Forest (default)', 'GRU (optional)'], 'MAE about 6 hours on simulated machines'),
      ('Explainable AI', BRICK, 'Shows which sensors drive each alert and recommends an action.', ['SHAP', 'Rule-based advice'], 'Ranks every sensor’s contribution per alert')]
for i, (h, col, d, techs, note) in enumerate(ai):
    x = 0.55 + i * 4.15
    rect(s, x, 1.3, 3.95, 4.5)
    header_bar(s, x + 0.2, 1.5, 3.55, f'{i + 1}   {h}', col)
    txt(s, x + 0.3, 2.15, 3.35, 1.2, [d], size=14, color=GREY)
    txt(s, x + 0.3, 3.45, 3.3, 0.35, ['Tech used'], size=12.5, color=ORANGE_D, bold=True)
    for j, t in enumerate(techs):
        pill(s, x + 0.3, 3.85 + j * 0.5, 3.35, 0.4, t, GREEN_L, color=GREEN, size=11.5)
    txt(s, x + 0.3, 4.95, 3.35, 0.7, [note], size=11.5, color=INK, italic=True)
rect(s, 0.55, 6.05, 12.25, 0.85, fill=CREAM, line=C('F3D2A6'))
txt(s, 0.55, 6.05, 12.25, 0.85, ['Isolation Forest + RUL + SHAP   →   risk score   →   recommended action   →   work order'], size=16, color=NAVY, bold=True, align=PP_ALIGN.CENTER, anchor=MSO_ANCHOR.MIDDLE)

# ======================================================= 12 model performance
s = slide(); title(s, 'Model Performance')
rect(s, 0.55, 1.3, 5.6, 5.65)
txt(s, 0.55, 1.4, 5.6, 0.4, ['RUL error on simulated machines (MAE, hours; lower is better)'], size=12.5, color=INK, bold=True, align=PP_ALIGN.CENTER)
cd = CategoryChartData()
cd.categories = ['Mean-only baseline', 'Random Forest', 'GRU']
cd.add_series('MAE (hours)', (27.8, 6.0, 5.2))
gf = s.shapes.add_chart(XL_CHART_TYPE.COLUMN_CLUSTERED, Inches(0.75), Inches(1.9), Inches(5.2), Inches(4.9), cd)
ch = gf.chart
ch.has_legend = False
ch.has_title = False
pl = ch.plots[0]
pl.gap_width = 60
pl.has_data_labels = True
pl.data_labels.font.size = Pt(13); pl.data_labels.font.bold = True
pl.data_labels.number_format = '0.0'; pl.data_labels.number_format_is_linked = False
pl.data_labels.position = XL_LABEL_POSITION.OUTSIDE_END
for idx, col in enumerate((SLATE, GREEN, ORANGE)):
    pt = pl.series[0].points[idx]
    pt.format.fill.solid(); pt.format.fill.fore_color.rgb = col
ch.value_axis.maximum_scale = 30
ch.value_axis.minimum_scale = 0
ch.value_axis.major_unit = 5
ch.value_axis.has_major_gridlines = True
ch.value_axis.major_gridlines.format.line.color.rgb = LINE
ch.value_axis.tick_labels.font.size = Pt(11)
ch.category_axis.tick_labels.font.size = Pt(11.5)
rows = [('Model', 'Data', 'Result'),
        ('Isolation Forest', 'Simulated machines', 'P 0.82 · R 0.99 · F1 0.90'),
        ('Random Forest (RUL)', 'Simulated machines', 'MAE 6.0 h'),
        ('Random Forest (RUL)', 'NASA C-MAPSS FD001', 'MAE 9.6 cycles'),
        ('Isolation Forest', 'MetroPT-3 (real compressor)', 'R 0.80 · F1 0.51'),
        ('Control-chart baseline', 'MetroPT-3 (real compressor)', 'F1 0.01')]
tbl = s.shapes.add_table(len(rows), 3, Inches(6.4), Inches(1.3), Inches(6.4), Inches(3.4)).table
for ci, wv in enumerate((2.0, 2.4, 2.0)):
    tbl.columns[ci].width = Inches(wv)
for ri, row in enumerate(rows):
    tbl.rows[ri].height = Inches(0.55)
    for ci, v in enumerate(row):
        cell = tbl.cell(ri, ci)
        cell.fill.solid()
        cell.fill.fore_color.rgb = NAVY if ri == 0 else (WHITE if ri % 2 else C('EEF1F6'))
        cell.vertical_anchor = MSO_ANCHOR.MIDDLE
        tf = cell.text_frame
        tf.paragraphs[0].text = ''
        r = tf.paragraphs[0].add_run(); r.text = v
        r.font.size = Pt(12); r.font.name = BODY
        r.font.bold = ri == 0 or ci == 2
        r.font.color.rgb = WHITE if ri == 0 else INK
rect(s, 6.4, 4.95, 6.4, 2.0, fill=GREEN_L, line=C('B9D8C6'))
txt(s, 6.65, 5.05, 5.9, 0.35, ['Reading the results'], size=13.5, color=GREEN, bold=True)
txt(s, 6.65, 5.45, 5.9, 1.45, ['Live-pipeline figures come from held-out simulated machines, so they are not proof of accuracy on a real plant. C-MAPSS and MetroPT-3 are independent public benchmarks: they show the method works on real-world data, and the Isolation Forest beats a plain control chart on the real compressor data.'], size=12, color=INK)

# ======================================================= 13 explainable alerts
s = slide(); title(s, 'Explainable Alerts')
rect(s, 0.55, 1.3, 6.4, 5.65)
txt(s, 0.85, 1.5, 5.8, 0.9, ['Instead of simply saying “Machine Failure Risk: HIGH”, the system explains the reason.'], size=14.5, color=INK, font=HEAD, bold=True)
txt(s, 0.85, 2.55, 5.8, 4.3, [
    {'t': 'Example alert (illustrative)', 'size': 15.5, 'color': ORANGE_D, 'after': 3},
    {'t': 'Asset: Pump #05', 'after': 2}, {'t': 'Status: High Risk', 'after': 2}, {'t': 'Predicted RUL: ~48 hours', 'after': 10},
    {'t': 'Main factors', 'size': 15.5, 'color': ORANGE_D, 'after': 3},
    {'t': 'Bearing vibration increasing.', 'bullet': True, 'after': 2}, {'t': 'Temperature above normal range.', 'bullet': True, 'after': 2},
    {'t': 'Abnormal pressure variation.', 'bullet': True, 'after': 10},
    {'t': 'Recommended action', 'size': 15.5, 'color': ORANGE_D, 'after': 3},
    {'t': 'Inspect bearing and schedule maintenance before predicted failure.'}], size=15.5, bold=False)
rect(s, 7.2, 1.3, 5.6, 5.65)
pill(s, 7.5, 1.6, 1.5, 0.4, 'HIGH RISK', BRICK, size=11)
txt(s, 10.2, 1.55, 2.4, 0.5, [{'t': 'Predicted RUL', 'size': 10, 'color': GREY, 'after': 0}, {'t': '~48 hours', 'size': 17, 'color': BRICK, 'font': HEAD}], size=12, align=PP_ALIGN.RIGHT)
txt(s, 7.5, 2.2, 5.0, 0.4, ['Asset: Pump #05'], size=14, bold=True)
txt(s, 7.5, 2.75, 5.0, 0.3, ['MAIN CONTRIBUTING FACTORS'], size=10, color=GREY, bold=True)
for i, (name, val) in enumerate([('Bearing vibration increasing', 0.86), ('Temperature above normal range', 0.58), ('Abnormal pressure variation', 0.34)]):
    y = 3.15 + i * 0.7
    txt(s, 7.5, y, 2.5, 0.5, [name], size=11.5, anchor=MSO_ANCHOR.MIDDLE)
    rect(s, 10.05, y + 0.14, 2.0, 0.22, fill=C('FDE3CC'), line=None, radius=0.5)
    rect(s, 10.05, y + 0.14, 2.0 * val, 0.22, fill=ORANGE, line=None, radius=0.5)
    txt(s, 12.15, y, 0.5, 0.5, [f'{val:.2f}'], size=11, bold=True, anchor=MSO_ANCHOR.MIDDLE)
rect(s, 7.5, 5.45, 5.0, 1.2, fill=CREAM, line=C('F3D2A6'))
txt(s, 7.7, 5.5, 4.6, 1.1, [{'t': 'Recommended action', 'bold': True, 'size': 12, 'after': 3}, {'t': 'Inspect bearing and schedule maintenance before predicted failure.', 'size': 12}], size=12, anchor=MSO_ANCHOR.MIDDLE)

# ======================================================= 14 UI design
s = slide(); title(s, 'UI Design')
desk = [('UI-03_admin_dashboard.png', 'Admin dashboard: live health, risk and alerts'), ('UI-10_work_order_form.png', 'Admin work orders: create, prioritise, assign'),
        ('UI-21_explainable_alert.png', 'Explainable alert: SHAP factors and action'), ('UI-25_settings_benchmarks.png', 'Model analytics: measured accuracy')]
for i, (f, cap) in enumerate(desk):
    x, y = 0.55 + (i % 2) * 3.75, 1.3 + (i // 2) * 2.85
    rect(s, x, y, 3.6, 2.7)
    picture(s, shot(f), x + 0.1, y + 0.1, w=3.4)
    txt(s, x + 0.1, y + 2.2, 3.4, 0.45, [cap], size=10.5, color=INK, bold=True, anchor=MSO_ANCHOR.MIDDLE)
for i, (f, cap) in enumerate([('UI-12_engineer_home_mobile.png', 'Engineer app: home'), ('UI-14_engineer_work_order.png', 'Engineer app: work order')]):
    x = 8.2 + i * 2.35
    rect(s, x, 1.3, 2.25, 5.55)
    picture(s, shot(f), x + 0.08, 1.38, h=4.85)
    txt(s, x + 0.05, 6.3, 2.15, 0.5, [cap], size=10.5, bold=True, align=PP_ALIGN.CENTER, anchor=MSO_ANCHOR.MIDDLE)
rect(s, 12.9, 1.3, 0.0, 0.0, fill=None, line=None) if False else None

# ======================================================= 15 frontend
s = slide(); title(s, 'Frontend Development')
front = [('Single-Page Application', 'React 18 with Vite, Bootstrap 5 and Recharts. Admin pages: dashboard, machines, sensors, work orders, alerts, predictions, reports, users, settings. Plus a mobile-friendly engineer app.', NAVY2),
         ('Role-Based Routing and Guards', 'Admin and engineer areas are separate; an engineer opening an admin page is redirected, and signing out returns to the login page.', GREEN),
         ('Live Data', 'WebSocket updates feed a shared machine-data hook. Machines show Online, Offline, or “Awaiting data” until the first reading arrives.', ORANGE_D),
         ('Forms and Confirmations', 'In-app confirmation dialogs replace browser pop-ups. Machine form has type and location dropdowns and installation-date validation; work orders take a due date, time and presets.', BRICK)]
for i, (h, d, col) in enumerate(front):
    y = 1.3 + i * 1.42
    rect(s, 0.55, y, 12.25, 1.3)
    badge(s, 1.15, y + 0.65, 0.7, str(i + 1), fill=col, size=18)
    txt(s, 1.75, y + 0.15, 10.8, 0.4, [h], size=15, bold=True)
    txt(s, 1.75, y + 0.55, 10.8, 0.7, [d], size=12.5, color=GREY)

# ======================================================= 16 backend
s = slide(); title(s, 'Backend Development')
flow = [('React SPA', 'Client tier', WHITE, INK), ('FastAPI', 'REST + WebSocket API', NAVY, WHITE), ('MySQL / PostgreSQL', 'Data tier', WHITE, INK), ('ML engine', 'Inference tier', WHITE, INK)]
rect(s, 0.55, 1.3, 2.6, 0.9); txt(s, 0.55, 1.3, 2.6, 0.9, [{'t': 'React SPA', 'bold': True, 'size': 13, 'after': 1}, {'t': 'Client tier', 'size': 10.5, 'color': GREY}], align=PP_ALIGN.CENTER, anchor=MSO_ANCHOR.MIDDLE)
rect(s, 3.6, 1.3, 3.3, 0.9, fill=NAVY, line=None); txt(s, 3.6, 1.3, 3.3, 0.9, [{'t': 'FastAPI', 'bold': True, 'size': 14, 'color': WHITE, 'after': 1}, {'t': 'REST + WebSocket API', 'size': 10.5, 'color': C('C9D3EA')}], align=PP_ALIGN.CENTER, anchor=MSO_ANCHOR.MIDDLE)
rect(s, 7.35, 1.3, 2.8, 0.9); txt(s, 7.35, 1.3, 2.8, 0.9, [{'t': 'MySQL / PostgreSQL', 'bold': True, 'size': 13, 'after': 1}, {'t': 'Data tier', 'size': 10.5, 'color': GREY}], align=PP_ALIGN.CENTER, anchor=MSO_ANCHOR.MIDDLE)
rect(s, 10.4, 1.3, 2.4, 0.9); txt(s, 10.4, 1.3, 2.4, 0.9, [{'t': 'ML engine', 'bold': True, 'size': 13, 'after': 1}, {'t': 'Inference tier', 'size': 10.5, 'color': GREY}], align=PP_ALIGN.CENTER, anchor=MSO_ANCHOR.MIDDLE)
for x in (3.2, 6.95, 10.2):
    txt(s, x, 1.55, 0.4, 0.4, ['→'], size=18, color=ORANGE_D, bold=True, align=PP_ALIGN.CENTER)
back = [('FastAPI Engine', 'REST and WebSocket API; SQLAlchemy models with Alembic migrations; routers for machines, sensors, alerts, predictions, work orders, reports and users.', NAVY2),
        ('Ingestion Service', 'MQTT subscriber and REST endpoint (POST /ingest/readings with X-API-Key); batched writes with per-sensor fallback; unknown sensors are rejected and counted.', GREEN),
        ('ML and Risk Engine', 'Isolation Forest, Random Forest RUL (optional GRU) and SHAP; risk levels, de-duplicated alerts and recommended actions.', ORANGE_D),
        ('Security and Environment', 'JWT login, bcrypt-hashed passwords, admin and engineer roles, CORS rules, login throttling; secrets kept in environment settings.', BRICK)]
for i, (h, d, col) in enumerate(back):
    x, y = 0.55 + (i % 2) * 6.2, 2.5 + (i // 2) * 2.2
    rect(s, x, y, 6.05, 2.05)
    badge(s, x + 0.5, y + 0.5, 0.55, str(i + 1), fill=col, size=15)
    txt(s, x + 1.0, y + 0.25, 4.9, 0.5, [h], size=15, bold=True, anchor=MSO_ANCHOR.MIDDLE)
    txt(s, x + 0.35, y + 0.95, 5.4, 1.05, [d], size=12, color=GREY)

# ======================================================= 17 API development
s = slide(); title(s, 'API Development')
api = [('Endpoint', 'Method', 'Access', 'Function / Purpose'),
       ('/auth/login', 'POST', 'Public', 'Issues a JWT for valid credentials'),
       ('/ingest/readings', 'POST', 'API key', 'REST ingestion of sensor readings (alternative to MQTT)'),
       ('/machines', 'GET / POST', 'Protected', 'Lists machines or adds a new one'),
       ('/machines/{id}/prediction', 'GET', 'Protected', 'Latest anomaly score, risk level and RUL'),
       ('/machines/{id}/explanation', 'GET', 'Protected', 'SHAP factors behind the current prediction'),
       ('/alerts  ·  /alerts/{id}/acknowledge', 'GET / POST', 'Protected', 'Lists alerts; acknowledges one'),
       ('/maintenance  ·  /maintenance/history', 'POST / GET', 'Protected', 'Creates and lists work orders; PUT updates one'),
       ('/notifications', 'GET', 'Protected', 'A user’s assignment notifications'),
       ('/reports/roi', 'GET', 'Admin', 'Cost and ROI report'),
       ('/users', 'GET / POST', 'Admin', 'Manages user accounts and roles')]
tbl = s.shapes.add_table(len(api), 4, Inches(0.55), Inches(1.3), Inches(12.25), Inches(4.7)).table
for ci, wv in enumerate((4.3, 1.5, 1.4, 5.05)):
    tbl.columns[ci].width = Inches(wv)
for ri, row in enumerate(api):
    tbl.rows[ri].height = Inches(0.42)
    for ci, v in enumerate(row):
        cell = tbl.cell(ri, ci)
        cell.fill.solid()
        cell.fill.fore_color.rgb = NAVY if ri == 0 else (WHITE if ri % 2 else C('EEF4F0'))
        cell.vertical_anchor = MSO_ANCHOR.MIDDLE
        tf = cell.text_frame
        tf.paragraphs[0].text = ''
        r = tf.paragraphs[0].add_run(); r.text = v
        r.font.size = Pt(11.5); r.font.name = MONO if (ci == 0 and ri) else BODY
        r.font.bold = ri == 0 or (ci == 1)
        r.font.color.rgb = WHITE if ri == 0 else INK
rect(s, 0.55, 6.2, 12.25, 0.75, fill=GREEN_L, line=C('B9D8C6'))
txt(s, 0.8, 6.2, 11.75, 0.75, [[('Primary pipeline: ', True), ('a reading arrives by MQTT or POST /ingest/readings, is validated and stored, scored by the models, and any alert is pushed to the dashboards over WebSocket.', False)]], size=12.5, anchor=MSO_ANCHOR.MIDDLE)

# ======================================================= 18 testing & verification
s = slide(); title(s, 'Testing and Verification')
tiles = [('65', 'Backend tests', 'pytest: auth, RBAC, ingestion, pipeline, work orders', NAVY2),
         ('22', 'Frontend tests', 'Vitest: date helpers, machine and work-order logic, API client', GREEN),
         ('28', 'Browser UI tests', 'headless Chrome: login to reports, tablet and phone layouts', ORANGE_D),
         ('56', 'Live end-to-end checks', 'accounts, work-order lifecycle, per-engineer isolation, ROI', BRICK)]
for i, (num, h, d, col) in enumerate(tiles):
    x = 0.55 + i * 3.1
    rect(s, x, 1.3, 2.95, 2.1)
    txt(s, x + 0.25, 1.4, 2.5, 0.8, [num], size=38, color=col, font=HEAD, bold=True)
    txt(s, x + 0.25, 2.2, 2.5, 0.35, [h], size=14, bold=True)
    txt(s, x + 0.25, 2.6, 2.55, 0.75, [d], size=10.5, color=GREY)
rect(s, 0.55, 3.6, 12.25, 0.6, fill=GREEN_L, line=C('B9D8C6'))
txt(s, 0.8, 3.6, 11.75, 0.6, [[('Verification: ', True), ('all 171 automated checks passed; the 28 UI cases were run in a real browser with a screenshot for each.', False)]], size=13, anchor=MSO_ANCHOR.MIDDLE)
rect(s, 0.55, 4.4, 6.05, 2.55)
txt(s, 0.8, 4.5, 5.6, 0.4, ['API speed after tuning'], size=14, color=NAVY, bold=True)
txt(s, 0.8, 4.95, 5.6, 1.95, [
    {'t': [('GET /reports/roi: ', True), ('3,048 ms to 11 ms mean', False)], 'bullet': True, 'after': 4},
    {'t': [('GET /machines: ', True), ('103 ms to 42 ms mean', False)], 'bullet': True, 'after': 4},
    {'t': [('20 concurrent users, 200 requests: ', True), ('p95 491 ms to 307 ms', False)], 'bullet': True, 'after': 4},
    {'t': [('Ingestion: ', True), ('900 readings in 7.6 s, about 118 per second, 0 errors', False)], 'bullet': True}], size=13.5)
rect(s, 6.75, 4.4, 6.05, 2.55)
txt(s, 7.0, 4.5, 5.6, 0.4, ['What the tests cover'], size=14, color=NAVY, bold=True)
txt(s, 7.0, 4.95, 5.6, 1.95, [
    {'t': 'Login, JWT and role-based access, including engineers blocked from admin pages.', 'bullet': True, 'after': 4},
    {'t': 'Reading ingestion, anomaly, RUL and alert de-duplication.', 'bullet': True, 'after': 4},
    {'t': 'Work orders: create, assign, start, complete, cancel, reassign.', 'bullet': True, 'after': 4},
    {'t': 'Forms, confirmation dialogs and responsive layouts.', 'bullet': True}], size=13.5)

# ======================================================= 19 challenges
s = slide(); title(s, 'Challenges Faced and Engineering Solutions')
txt(s, 0.55, 1.2, 5, 0.3, ['CHALLENGE'], size=11, color=BRICK, bold=True)
txt(s, 7.0, 1.2, 5, 0.3, ['SOLUTION'], size=11, color=GREEN, bold=True)
ch_ = [('1. Deployed machines showed Offline', 'No live readings reached the hosted backend', 'The simulator gained a REST transport and refreshes its machine list every 30 s, so Vercel and Render show live data.'),
       ('2. New machines showed Offline', 'No reading had arrived yet', 'Added an “Awaiting data” state that clears when the first reading is stored.'),
       ('3. Slow ROI report', 'GET /reports/roi took about 3 s', 'The report skips predictions it does not need: 3,048 ms became 11 ms.'),
       ('4. One bad reading dropped a batch', 'IntegrityError on a duplicate row', 'Ingestion falls back to per-sensor inserts so every valid reading is still stored.')]
for i, (h, sub, sol) in enumerate(ch_):
    y = 1.6 + i * 1.32
    rect(s, 0.55, y, 6.1, 1.2, fill=BRICK_L, line=C('F0C3B8'))
    txt(s, 0.8, y + 0.15, 5.6, 0.4, [h], size=14, bold=True)
    txt(s, 0.8, y + 0.62, 5.6, 0.4, [sub], size=11.5, color=BRICK, font=MONO)
    txt(s, 6.7, y + 0.35, 0.3, 0.4, ['→'], size=16, color=GREY, align=PP_ALIGN.CENTER)
    rect(s, 7.05, y, 5.75, 1.2, fill=GREEN_L, line=C('B9D8C6'))
    txt(s, 7.25, y, 5.35, 1.2, [sol], size=12, anchor=MSO_ANCHOR.MIDDLE)

# ======================================================= 20 expected results
s = slide(); title(s, 'Expected Results and Impact')
rect(s, 0.55, 1.3, 6.4, 5.65)
txt(s, 0.85, 1.5, 5.8, 0.5, ['The proposed system is expected to provide:'], size=15, color=NAVY, bold=True)
txt(s, 0.85, 2.15, 5.8, 4.7, [{'t': t, 'bullet': True, 'after': 12} for t in
    ['Early detection of equipment abnormalities.', 'More accurate RUL estimation.', 'Reduced false and unnecessary maintenance alerts.', 'Faster maintenance response.',
     'Reduced unplanned downtime.', 'Improved equipment availability and reliability.', 'Better maintenance planning through explainable insights.']], size=16)
imp = [('Faster Detection', 'Early identification of equipment abnormalities before failure', NAVY2), ('Fewer False Alerts', 'Reduced unnecessary maintenance interventions', BRICK),
       ('Higher Reliability', 'Improved equipment availability and uptime', GREEN), ('Reduced Downtime', 'Faster response to issues, higher production efficiency', ORANGE_D)]
for i, (h, d, col) in enumerate(imp):
    x, y = 7.2 + (i % 2) * 2.85, 1.3 + (i // 2) * 2.85
    rect(s, x, y, 2.75, 2.7)
    badge(s, x + 1.375, y + 0.75, 0.9, str(i + 1), fill=col, size=22)
    txt(s, x + 0.2, y + 1.35, 2.35, 0.4, [h], size=14, bold=True, align=PP_ALIGN.CENTER)
    txt(s, x + 0.2, y + 1.8, 2.35, 0.85, [d], size=11, color=GREY, align=PP_ALIGN.CENTER)

# ======================================================= 21 conclusion
s = slide(); title(s, 'Conclusion and Future Enhancements')
rect(s, 0.55, 1.3, 6.1, 5.65)
badge(s, 0.95, 1.75, 0.5, '✓', fill=GREEN, size=15)
txt(s, 1.35, 1.5, 5, 0.5, ['Achievements'], size=16, bold=True, anchor=MSO_ANCHOR.MIDDLE)
txt(s, 0.85, 2.3, 5.6, 4.6, [{'t': t, 'bullet': True, 'after': 11} for t in
    ['Full-stack system: React dashboards, FastAPI backend, MQTT / REST ingestion and an ML engine.',
     'Turns raw sensor data into maintenance intelligence: anomaly detection, RUL prediction and SHAP explanations.',
     'Alerts become work orders with separate admin and engineer roles.',
     'All 171 automated checks pass; deployed on Vercel and Render and runnable with Docker.',
     'Helps industries move from reactive to proactive, data-driven maintenance.',
     'Limit: models are trained on simulated data, so real-plant accuracy is still to be proven.']], size=14.5)
rect(s, 6.8, 1.3, 6.0, 5.65)
badge(s, 7.2, 1.75, 0.5, '→', fill=NAVY2, size=15)
txt(s, 7.6, 1.5, 5, 0.5, ['Future Enhancements'], size=16, bold=True, anchor=MSO_ANCHOR.MIDDLE)
txt(s, 7.1, 2.3, 5.5, 4.6, [{'t': t, 'bullet': True, 'after': 14} for t in
    ['Real-plant pilot with retraining on real data.', 'Automatic engineer assignment.', 'Digital twins of machines.',
     'Edge-AI deployment close to the machines.', 'Secure (TLS) industrial IoT integration.']], size=16)

# ======================================================= 22 references
s = slide(); title(s, 'References')
refs = [('[1] Choi, H., Kim, D., Kim, J., Kim, J., & Kang, P. (2022). ', 'Explainable anomaly detection framework for predictive maintenance in manufacturing systems. ', 'Applied Soft Computing, 125, 109147. DOI: 10.1016/j.asoc.2022.109147.'),
        ('[2] Xu, T., Han, G., Zhu, H., Taleb, T., & Peng, J. (2024). ', 'Multi-Resolution LSTM-Based Prediction Model for Remaining Useful Life of Aero-Engine. ', 'IEEE Transactions on Vehicular Technology, 73(2), 1931–1941. DOI: 10.1109/TVT.2023.3319377.'),
        ('[3] Khalifeh, A., & AlMeqdadi, S. (2024). ', 'Machine Learning-Based Remaining Useful Life Predictions and Its Application on Predictive Maintenance. ', '2024 International Conference on Research and Education in Mechatronics (REM). DOI: 10.1109/REM63063.2024.10735638.'),
        ('[4] Lundberg, S. M., & Lee, S.-I. (2017). ', 'A Unified Approach to Interpreting Model Predictions. ', 'Advances in Neural Information Processing Systems (NeurIPS).'),
        ('[5] Cabello de los Cobos de Toro, L., Lamo, P., & Rainer, J. J. (2026). ', 'An explainable and agnostic AutoML-based framework for multi-objective predictive maintenance. ', 'Array, 31, 101117. DOI: 10.1016/j.array.2026.101117.')]
for i, (a, b, c) in enumerate(refs):
    y = 1.3 + i * 1.12
    rect(s, 0.55, y, 12.25, 1.0)
    rect(s, 0.55, y, 0.09, 1.0, fill=ORANGE, line=None, shape=MSO_SHAPE.RECTANGLE)
    t = txt(s, 0.9, y, 11.7, 1.0, [[(a, False), (b, True), (c, False)]], size=13.5, anchor=MSO_ANCHOR.MIDDLE)
    t.text_frame.paragraphs[0].runs[2].font.italic = True

# ======================================================= 23 thank you
s = slide(DARK)
o = s.shapes.add_shape(MSO_SHAPE.OVAL, Inches(5.92), Inches(1.2), Inches(1.5), Inches(1.5))
o.fill.solid(); o.fill.fore_color.rgb = ORANGE; o.line.color.rgb = C('F8B26A'); o.line.width = Pt(2); o.shadow.inherit = False
tf = o.text_frame; tf.vertical_anchor = MSO_ANCHOR.MIDDLE
p = tf.paragraphs[0]; p.alignment = PP_ALIGN.CENTER
r = p.add_run(); r.text = 'PX'; r.font.size, r.font.bold, r.font.name = Pt(36), True, HEAD; r.font.color.rgb = WHITE
txt(s, 0, 3.1, 13.333, 0.9, ['THANK YOU'], size=44, color=WHITE, font=HEAD, bold=True, align=PP_ALIGN.CENTER)
txt(s, 0, 4.15, 13.333, 0.5, ['Questions are welcome'], size=18, color=C('C9D3EA'), align=PP_ALIGN.CENTER)
txt(s, 0, 5.0, 13.333, 0.5, ['Pavithra M  ·  310624104221  ·  Easwari Engineering College'], size=14, color=C('F4B26B'), align=PP_ALIGN.CENTER)

prs.save(OUT)
print('saved', OUT, 'slides:', len(prs.slides))
