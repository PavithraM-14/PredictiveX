"""Merges the Functional and Non-Functional Requirements slides (2 and 3) of the Review 1 deck into one slide.
The original file is left untouched; the result is written to a new .pptx.   python merge_requirements_slide.py <in.pptx> <out.pptx>"""
import re
import sys
import zipfile
from xml.sax.saxutils import escape

src, dst = sys.argv[1], sys.argv[2]
zin = zipfile.ZipFile(src)
files = {n: zin.read(n) for n in zin.namelist()}


def items(slide_xml: str):
    """(bold lead, rest) of every bullet of the slide's body text box."""
    body = re.search(r'<p:sp><p:nvSpPr><p:cNvPr id="5" name="TextBox 5"/>.*?</p:sp>', slide_xml, flags=re.S).group(0)
    out = []
    for p in re.findall(r'<a:p>.*?</a:p>', body, flags=re.S):
        runs = re.findall(r'<a:r>.*?<a:t>([^<]*)</a:t></a:r>', p, flags=re.S)
        if len(runs) >= 2:
            out.append((runs[0], runs[1]))
    return out


s2 = files['ppt/slides/slide2.xml'].decode('utf-8')
s3 = files['ppt/slides/slide3.xml'].decode('utf-8')
func, nonfunc = items(s2), items(s3)
assert len(func) == 8 and len(nonfunc) == 7, (len(func), len(nonfunc))

FONT = lambda face: f'<a:latin typeface="{face}"/><a:ea typeface="{face}"/><a:cs typeface="{face}"/><a:sym typeface="{face}"/>'
SZ = 1750


def bullet(lead, rest):
    rpr = lambda b, face: f'<a:rPr lang="en-US" sz="{SZ}"{" b=\"1\"" if b else ""} dirty="0"><a:solidFill><a:srgbClr val="000000"/></a:solidFill>{FONT(face)}</a:rPr>'
    return (f'<a:p><a:pPr marL="342900" lvl="1" indent="-228600" algn="just"><a:lnSpc><a:spcPts val="2650"/></a:lnSpc><a:spcBef><a:spcPct val="30000"/></a:spcBef>'
            f'<a:buFont typeface="Arial"/><a:buChar char="&#8226;"/></a:pPr>'
            f'<a:r>{rpr(True, "Open Sauce Bold")}<a:t>{lead}</a:t></a:r><a:r>{rpr(False, "Open Sauce")}<a:t>{rest}</a:t></a:r></a:p>')


def box(shape_id, name, x, y, cx, cy, paras):
    return (f'<p:sp><p:nvSpPr><p:cNvPr id="{shape_id}" name="{name}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="{x}" y="{y}"/><a:ext cx="{cx}" cy="{cy}"/></a:xfrm>'
            f'<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody><a:bodyPr wrap="square" lIns="0" tIns="0" rIns="0" bIns="0" rtlCol="0" anchor="t"><a:spAutoFit/></a:bodyPr><a:lstStyle/>{paras}</p:txBody></p:sp>')


def heading(text):
    return (f'<a:p><a:pPr marL="0" indent="0" algn="l"><a:lnSpc><a:spcPts val="3300"/></a:lnSpc></a:pPr><a:r><a:rPr lang="en-US" sz="2400" b="1" spc="100" dirty="0">'
            f'<a:solidFill><a:srgbClr val="FE8213"/></a:solidFill>{FONT("Open Sauce Bold")}</a:rPr><a:t>{text}</a:t></a:r></a:p>')


LEFT_X, RIGHT_X, COL_W = 700000, 9488000, 8100000
TOP_HEAD, TOP_BODY = 1750000, 2420000
divider = ('<p:sp><p:nvSpPr><p:cNvPr id="10" name="Divider"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="9144000" y="1750000"/><a:ext cx="0" cy="7700000"/></a:xfrm>'
           '<a:prstGeom prst="line"><a:avLst/></a:prstGeom><a:ln w="19050" cap="flat"><a:solidFill><a:srgbClr val="E7D9C4"/></a:solidFill><a:prstDash val="solid"/></a:ln></p:spPr></p:sp>')
new_shapes = (box(5, 'Functional requirements', LEFT_X, TOP_BODY, COL_W, 7000000, ''.join(bullet(a, b) for a, b in func))
              + box(8, 'Non-functional requirements', RIGHT_X, TOP_BODY, COL_W, 7000000, ''.join(bullet(a, b) for a, b in nonfunc))
              + box(9, 'Functional heading', LEFT_X, TOP_HEAD, COL_W, 450000, heading('FUNCTIONAL REQUIREMENTS'))
              + box(11, 'Non-functional heading', RIGHT_X, TOP_HEAD, COL_W, 450000, heading('NON-FUNCTIONAL REQUIREMENTS'))
              + divider)

# slide 2 becomes the merged slide: new title, old body box replaced by the two columns, slide-number box moved down
merged = s2.replace('<a:t>FUNCTIONAL REQUIREMENTS</a:t>', '<a:t>REQUIREMENTS</a:t>', 1)
body = re.search(r'<p:sp><p:nvSpPr><p:cNvPr id="5" name="TextBox 5"/>.*?</p:sp>', merged, flags=re.S).group(0)
merged = merged.replace(body, new_shapes, 1)
merged = merged.replace('<a:off x="16809182" y="8695111"/>', '<a:off x="16809182" y="9560000"/>', 1)
files['ppt/slides/slide2.xml'] = merged.encode('utf-8')

# remove slide 3 from the package
rels = files['ppt/_rels/presentation.xml.rels'].decode('utf-8')
rid = re.search(r'<Relationship Id="(rId\d+)"[^>]*Target="slides/slide3.xml"/>', rels).group(1)
rels = re.sub(rf'<Relationship Id="{rid}"[^>]*Target="slides/slide3.xml"/>', '', rels)
files['ppt/_rels/presentation.xml.rels'] = rels.encode('utf-8')
pres = files['ppt/presentation.xml'].decode('utf-8')
pres = re.sub(rf'<p:sldId [^>]*r:id="{rid}"/>', '', pres)
files['ppt/presentation.xml'] = pres.encode('utf-8')
ct = files['[Content_Types].xml'].decode('utf-8')
ct = re.sub(r'<Override PartName="/ppt/slides/slide3.xml"[^>]*/>', '', ct)
files['[Content_Types].xml'] = ct.encode('utf-8')
for n in ('ppt/slides/slide3.xml', 'ppt/slides/_rels/slide3.xml.rels'):
    files.pop(n, None)
app = files['docProps/app.xml'].decode('utf-8')
files['docProps/app.xml'] = re.sub(r'<Slides>10</Slides>', '<Slides>9</Slides>', app).encode('utf-8')

# the slide numbers are static text boxes: slides 4..10 become 3..9
for old in range(4, 11):
    name = f'ppt/slides/slide{old}.xml'
    x = files[name].decode('utf-8')
    x, n = re.subn(rf'<a:t>{old}</a:t>', f'<a:t>{old - 1}</a:t>', x)
    print(f'slide {old}: number {old} -> {old - 1} ({n} replaced)')
    files[name] = x.encode('utf-8')

with zipfile.ZipFile(dst, 'w', zipfile.ZIP_DEFLATED) as zout:
    order = ['[Content_Types].xml'] + [n for n in files if n != '[Content_Types].xml']
    for n in order:
        zout.writestr(n, files[n])
print('written', dst, 'slides:', len([n for n in files if re.match(r'ppt/slides/slide\d+\.xml', n)]))
