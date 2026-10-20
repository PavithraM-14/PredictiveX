"""Builds the Final Review deck from the Review 0 and Review 1 decks (same theme).
   python build_final_ppt.py <review0.pptx> <review1.pptx> <out.pptx>"""
import copy
import io
import re
import sys

from lxml import etree
from pptx import Presentation
from pptx.util import Emu, Pt
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR

R0, R1, OUT = sys.argv[1:4]
NS = {'a': 'http://schemas.openxmlformats.org/drawingml/2006/main',
      'p': 'http://schemas.openxmlformats.org/presentationml/2006/main',
      'r': 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'}
RNS = '{%s}' % NS['r']
ORANGE, INK, GREY, LINE = RGBColor(0xFE, 0x82, 0x13), RGBColor(0x12, 0x10, 0x0E), RGBColor(0x5B, 0x52, 0x49), RGBColor(0xF3, 0xD9, 0xBC)
IN = 914400
SVG_N = 0

p0, p1 = Presentation(R0), Presentation(R1)
dst = Presentation(R1)
blank = [l for l in dst.slide_layouts if l.name == dst.slides[1].slide_layout.name][0]

# empty the destination deck (slides are re-added below)
sldIdLst = dst.slides._sldIdLst
for sldId in list(sldIdLst):
    dst.part.drop_rel(sldId.rId)
    sldIdLst.remove(sldId)


def new_slide():
    s = dst.slides.add_slide(blank)
    for ph in list(s.placeholders):
        ph._element.getparent().remove(ph._element)
    return s


def clone(src_prs, idx):
    """Copy slide number idx (1-based) of src_prs, background, shapes and pictures included."""
    src = src_prs.slides[idx - 1]
    s = new_slide()
    sb = src._element.find('p:cSld/p:bg', NS)
    if sb is not None:
        cs = s._element.find('p:cSld', NS)
        old = cs.find('p:bg', NS)
        if old is not None:
            cs.remove(old)
        cs.insert(0, copy.deepcopy(sb))
    tree = s.shapes._spTree
    for el in list(tree)[2:]:
        tree.remove(el)
    for el in list(src.shapes._spTree)[2:]:
        tree.append(copy.deepcopy(el))
    # re-link pictures (also picture fills) to the destination package; svg alternates are copied as parts
    from pptx.opc.package import Part
    from pptx.opc.packuri import PackURI
    from pptx.opc.constants import RELATIONSHIP_TYPE as RT

    def relink(el, attr):
        rid = el.get(attr)
        if not rid:
            return
        part = src.part.related_part(rid)
        if part.content_type == 'image/svg+xml':
            global SVG_N
            SVG_N += 1
            sp = Part(PackURI('/ppt/media/svgimg%d.svg' % SVG_N), 'image/svg+xml', dst.part.package, part.blob)
            el.set(attr, s.part.relate_to(sp, RT.IMAGE))
        else:
            _, new_rid = s.part.get_or_add_image_part(io.BytesIO(part.blob))
            el.set(attr, new_rid)
    for el in tree.iter():
        for attr in (RNS + 'embed', RNS + 'link'):
            if el.get(attr):
                relink(el, attr)
    return s


def set_text(slide, old, new):
    n = 0
    for t in slide._element.iter('{%s}t' % NS['a']):
        if t.text and old in t.text:
            t.text = t.text.replace(old, new)
            n += 1
    assert n, (old, new)


def number(slide, orig, now):
    """slide numbers are static text boxes in the bottom-right corner"""
    for sp in slide.shapes:
        if sp.has_text_frame and sp.text_frame.text.strip() == str(orig) and sp.left > 15 * IN and sp.top > 8 * IN:
            for t in sp._element.iter('{%s}t' % NS['a']):
                if t.text and t.text.strip() == str(orig):
                    t.text = str(now)
            sp._element.find('.//a:bodyPr', NS).set('wrap', 'none')
            return
    # slides whose number box is not at the bottom (title / thank you) keep their own


def title(slide, text, number_now):
    """orange bar + heading in the deck's style"""
    bar = slide.shapes.add_shape(MSO_SHAPE.RECTANGLE, Emu(int(0.53 * IN)), Emu(int(0.77 * IN)), Emu(int(0.17 * IN)), Emu(int(0.7 * IN)))
    bar.fill.solid()
    bar.fill.fore_color.rgb = ORANGE
    bar.line.fill.background()
    tb = slide.shapes.add_textbox(Emu(int(0.98 * IN)), Emu(int(0.72 * IN)), Emu(int(14 * IN)), Emu(int(0.8 * IN)))
    tf = tb.text_frame
    tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
    tf.vertical_anchor = MSO_ANCHOR.MIDDLE
    r = tf.paragraphs[0].add_run()
    r.text = text
    r.font.size, r.font.bold, r.font.name, r.font.color.rgb = Pt(38), True, 'Open Sauce Bold', INK
    r._r.get_or_add_rPr().set('spc', '380')
    num = slide.shapes.add_textbox(Emu(int(18.3 * IN)), Emu(int(10.1 * IN)), Emu(int(0.9 * IN)), Emu(int(0.4 * IN)))
    p = num.text_frame.paragraphs[0]
    p.alignment = PP_ALIGN.RIGHT
    rr = p.add_run()
    rr.text = str(number_now)
    rr.font.size, rr.font.name, rr.font.color.rgb = Pt(14), 'Open Sauce', ORANGE


def background_from(slide, src_prs, idx):
    sb = src_prs.slides[idx - 1]._element.find('p:cSld/p:bg', NS)
    cs = slide._element.find('p:cSld', NS)
    cs.insert(0, copy.deepcopy(sb))


def text(slide, x, y, w, h, runs_by_para, size, color=INK, align=PP_ALIGN.LEFT, anchor=MSO_ANCHOR.TOP, line=None, space=0):
    """runs_by_para: [[(text, bold), ...], ...]"""
    tb = slide.shapes.add_textbox(Emu(int(x * IN)), Emu(int(y * IN)), Emu(int(w * IN)), Emu(int(h * IN)))
    tf = tb.text_frame
    tf.word_wrap = True
    tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
    tf.vertical_anchor = anchor
    for i, runs in enumerate(runs_by_para):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.alignment = align
        if line:
            p.line_spacing = line
        p.space_after = Pt(space)
        for t, bold in runs:
            r = p.add_run()
            r.text = t
            r.font.size, r.font.bold = Pt(size), bold
            r.font.name = 'Open Sauce Bold' if bold else 'Open Sauce'
            r.font.color.rgb = color
    return tb


def card(slide, x, y, w, h):
    c = slide.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Emu(int(x * IN)), Emu(int(y * IN)), Emu(int(w * IN)), Emu(int(h * IN)))
    c.adjustments[0] = 0.05
    c.fill.solid()
    c.fill.fore_color.rgb = RGBColor(255, 255, 255)
    c.line.color.rgb = LINE
    c.line.width = Pt(2)
    c.shadow.inherit = False
    return c


def badge(slide, cx, cy, d, label, size):
    o = slide.shapes.add_shape(MSO_SHAPE.OVAL, Emu(int((cx - d / 2) * IN)), Emu(int((cy - d / 2) * IN)), Emu(int(d * IN)), Emu(int(d * IN)))
    o.fill.solid()
    o.fill.fore_color.rgb = ORANGE
    o.line.fill.background()
    o.shadow.inherit = False
    tf = o.text_frame
    tf.margin_left = tf.margin_right = tf.margin_top = tf.margin_bottom = 0
    tf.vertical_anchor = MSO_ANCHOR.MIDDLE
    p = tf.paragraphs[0]
    p.alignment = PP_ALIGN.CENTER
    r = p.add_run()
    r.text = label
    r.font.size, r.font.bold, r.font.name = Pt(size), True, 'Open Sauce Bold'
    r.font.color.rgb = RGBColor(255, 255, 255)


# ------------------------------------------------------------------ slides
n = 0


def nxt():
    global n
    n += 1
    return n


# 1 title
s = clone(p1, 1); nxt()
set_text(s, 'REVIEW NO: 1', 'FINAL REVIEW')
# 2-4 problem, existing solutions, proposed solution (Review 0)
for src, idx in ((2, 2), (3, 3), (4, 4)):
    s = clone(p0, src); k = nxt(); number(s, idx, k)

# 5 objectives + modules (merged)
s = new_slide(); k = nxt(); background_from(s, p1, 2); title(s, 'OBJECTIVES & MODULES', k)
card(s, 0.7, 2.1, 8.0, 7.7)
text(s, 1.2, 2.45, 7, 0.7, [[('Objectives', True)]], 28, ORANGE)
s.shapes.add_connector(1, Emu(int(1.2 * IN)), Emu(int(3.3 * IN)), Emu(int(8.2 * IN)), Emu(int(3.3 * IN))).line.color.rgb = LINE
objectives = ['Detect abnormal equipment behavior at an early stage',
              'Predict the Remaining Useful Life (RUL) of equipment',
              'Identify the sensor parameters contributing to failures',
              'Provide real-time admin and mobile engineer dashboards',
              'Generate explainable alerts and assign maintenance work orders',
              'Support data-driven maintenance decisions']
for i, t in enumerate(objectives):
    y = 4.0 + i * 0.98
    badge(s, 1.45, y + 0.3, 0.55, str(i + 1), 17)
    text(s, 2.1, y, 6.2, 0.7, [[(t, False)]], 18, INK, anchor=MSO_ANCHOR.MIDDLE)
card(s, 9.2, 2.1, 10.1, 7.7)
text(s, 9.7, 2.45, 8, 0.7, [[('Modules', True)]], 28, ORANGE)
s.shapes.add_connector(1, Emu(int(9.7 * IN)), Emu(int(3.3 * IN)), Emu(int(18.8 * IN)), Emu(int(3.3 * IN))).line.color.rgb = LINE
modules = [('Data Acquisition', 'Collects real-time sensor data (six types) via MQTT / REST APIs.'),
           ('Data Preprocessing', 'Cleans, normalizes and transforms raw sensor data for model input.'),
           ('Anomaly Detection', 'Detects abnormal equipment behavior using an Isolation Forest model.'),
           ('RUL Prediction', 'Estimates remaining useful life using a Random Forest model (optional GRU).'),
           ('Explainability', 'Generates SHAP-based explanations for each prediction.'),
           ('Dashboard & Alerts', 'Role-based dashboards and real-time alerts; admins assign work orders to engineers.')]
for i, (h, d) in enumerate(modules):
    col, row = i % 2, i // 2
    x, y = 9.7 + col * 4.85, 3.7 + row * 2.0
    badge(s, x + 0.27, y + 0.3, 0.55, str(i + 1), 17)
    text(s, x + 0.75, y, 3.85, 0.6, [[(h, True)]], 18, INK, anchor=MSO_ANCHOR.MIDDLE)
    text(s, x + 0.75, y + 0.65, 3.85, 1.2, [[(d, False)]], 14, GREY)

# 6 requirements (merged)
s = new_slide(); k = nxt(); background_from(s, p1, 2); title(s, 'REQUIREMENTS', k)
func = [('Real-Time Data Ingestion: ', 'sensor data (vibration, temperature, pressure, current, speed, load) via MQTT / REST APIs.'),
        ('Anomaly Detection: ', 'Isolation Forest flags abnormal equipment behavior in incoming data.'),
        ('RUL Prediction: ', 'Remaining Useful Life from a Random Forest model (optional GRU).'),
        ('Explainable Alerts: ', 'SHAP shows the sensor factors behind each alert.'),
        ('Real-Time Dashboard: ', 'live equipment health, risk scores and sensor trends.'),
        ('Recommendations & Work Orders: ', 'actions from predicted risk and root cause; admins assign, engineers complete.'),
        ('Historical Data & Reporting: ', 'prediction and maintenance history for trend analysis and reports.'),
        ('User & Role Management: ', 'secure login; engineers see only machines they have open work orders on.')]
nonf = [('Performance: ', 'a new prediction for every machine at each sampling frame (2–10 s, configurable).'),
        ('Scalability: ', 'machines and sensors added from the UI without code changes.'),
        ('Reliability: ', 'MQTT and WebSocket links reconnect automatically; stored history keeps monitoring continuous.'),
        ('Usability: ', 'intuitive dashboard and a mobile-friendly engineer app needing minimal training.'),
        ('Security: ', 'JWT login, hashed passwords, role-based access, CORS rules, login throttling.'),
        ('Maintainability: ', 'modular architecture; ML models and UI update independently.'),
        ('Portability: ', 'on-premises or cloud with Docker (hosted on Vercel and Render).')]
for x, head, items in ((0.7, 'Functional Requirements', func), (10.1, 'Non-Functional Requirements', nonf)):
    card(s, x, 1.95, 9.2, 8.0)
    text(s, x + 0.5, 2.2, 8.2, 0.6, [[(head, True)]], 24, ORANGE)
    s.shapes.add_connector(1, Emu(int((x + 0.5) * IN)), Emu(int(3.0 * IN)), Emu(int((x + 8.7) * IN)), Emu(int(3.0 * IN))).line.color.rgb = LINE
    step = 0.82 if len(items) == 8 else 0.93
    for i, (lead, rest) in enumerate(items):
        y = 3.25 + i * step
        badge(s, x + 0.72, y + 0.2, 0.46, str(i + 1), 14)
        text(s, x + 1.3, y, 7.6, step, [[(lead, True), (rest, False)]], 14.5, INK)

# 7-9 architecture, use case, ER (Review 1)
for src, idx in ((4, 4), (5, 5), (6, 6)):
    s = clone(p1, src); k = nxt(); number(s, idx, k)
# 10 tech stack (Review 1, the fuller version)
s = clone(p1, 8); k = nxt(); number(s, 8, k)
# 11 AI models, 12 explainable alerts (Review 0)
s = clone(p0, 7); k = nxt(); number(s, 7, k)
s = clone(p0, 8); k = nxt(); number(s, 8, k)
# 13 UI design (Review 1)
s = clone(p1, 9); k = nxt(); number(s, 9, k)

# 14 testing & results (new)
s = new_slide(); k = nxt(); background_from(s, p1, 2); title(s, 'TESTING & RESULTS', k)
tiles = [('65', 'Backend tests', 'pytest: auth, RBAC, ingestion, pipeline, work orders'),
         ('22', 'Frontend tests', 'Vitest: date helpers, machine and work-order logic, API client'),
         ('28', 'Browser UI tests', 'headless Chrome: login to reports, tablet and phone layouts'),
         ('56', 'Live end-to-end checks', 'accounts, work-order lifecycle, per-engineer isolation, ROI')]
for i, (num, h, d) in enumerate(tiles):
    x = 0.7 + i * 4.75
    card(s, x, 2.0, 4.45, 2.9)
    text(s, x + 0.35, 2.15, 3.8, 1.1, [[(num, True)]], 48, ORANGE)
    text(s, x + 0.35, 3.3, 3.8, 0.5, [[(h, True)]], 18, INK)
    text(s, x + 0.35, 3.85, 3.8, 1.0, [[(d, False)]], 13, GREY)
text(s, 0.7, 5.15, 18.6, 0.5, [[('All 171 automated checks passed.', True)]], 18, INK)

card(s, 0.7, 5.85, 9.1, 4.2)
text(s, 1.2, 6.05, 8, 0.55, [[('Model quality (held-out simulated machines)', True)]], 19, ORANGE)
ml = [('Anomaly detection (Isolation Forest)', 'precision 0.82 · recall 0.99 · F1 0.90'),
      ('RUL (Random Forest)', 'MAE ≈ 6 h vs ≈ 28 h for a mean-only baseline'),
      ('RUL on NASA C-MAPSS FD001', 'MAE 9.6 cycles (independent public benchmark)'),
      ('Anomaly on real MetroPT-3 compressor data', 'recall 0.80 · F1 0.51 vs 0.01 for a control chart')]
for i, (a, b) in enumerate(ml):
    y = 6.8 + i * 0.8
    text(s, 1.2, y, 8.2, 0.75, [[(a, True)], [(b, False)]], 14, INK)
card(s, 10.2, 5.85, 9.1, 4.2)
text(s, 10.7, 6.05, 8, 0.55, [[('API performance (after optimisation)', True)]], 19, ORANGE)
perf = [('GET /reports/roi', '3,048 ms → 11 ms mean'),
        ('GET /machines · /dashboard/summary', '103 → 42 ms · 101 → 47 ms mean'),
        ('20 concurrent users, 200 requests', 'p95 307 ms (was 491 ms)'),
        ('Ingestion: 900 readings in 7.6 s', '≈ 118 readings/s, 0 errors')]
for i, (a, b) in enumerate(perf):
    y = 6.8 + i * 0.8
    text(s, 10.7, y, 8.2, 0.75, [[(a, True)], [(b, False)]], 14, INK)
text(s, 0.7, 10.2, 16, 0.4, [[('Model figures are measured on simulated data and the public datasets above, not on a real plant.', False)]], 12, GREY)

# 15 expected results, 16 conclusion, 17 references (Review 0)
s = clone(p0, 10); k = nxt(); number(s, 10, k)
s = clone(p0, 11); k = nxt(); number(s, 11, k)
s = clone(p0, 12); k = nxt(); number(s, 12, k)
# 18 thank you
s = clone(p0, 13); k = nxt(); number(s, 13, k)

dst.save(OUT)
print('saved', OUT, 'slides:', len(dst.slides))
