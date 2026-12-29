"""Regenerate the checked-in one-page résumé with Node 22.6+ and Python ReportLab.

Run python3 scripts/resume-pdf.py after editing the résumé's source in src/content.ts.
"""
import json
from pathlib import Path
import subprocess

import reportlab
from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4
from reportlab.lib.utils import simpleSplit
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen.canvas import Canvas

ROOT = Path(__file__).resolve().parents[1]
DATA = json.loads(subprocess.check_output([
    'node', '--experimental-strip-types', '--input-type=module', '-e',
    "import { CONTENT } from './src/content.ts'; import { resumeData } from './scripts/resume.mjs';"
    "console.log(JSON.stringify(resumeData(CONTENT)));",
], cwd=ROOT))

fonts = Path(reportlab.__file__).resolve().parent / 'fonts'
for family, filename in [('Vera', 'Vera.ttf'), ('Bold', 'VeraBd.ttf')]:
    pdfmetrics.registerFont(TTFont(family, str(fonts / filename)))

outfile = ROOT / 'public' / 'Vimanyu-Sharma-Resume.pdf'
pdf = Canvas(str(outfile), pagesize=A4, initialFontName='Vera', pageCompression=1)
pdf.setTitle(DATA['name'] + ' | Résumé')
pdf.setAuthor(DATA['name'])
pdf.setCreator('Zemanister')
pdf.setSubject(DATA['role'])
W, H = A4
LEFT, RIGHT = 42, W - 42
INK, BODY, ACCENT, MUTED = '#13243F', '#2D3E52', '#006A64', '#506178'


def rule(x, y, color, width):
    pdf.setStrokeColor(HexColor(color))
    pdf.setLineWidth(width)
    pdf.line(x, H - y, RIGHT, H - y)


def text(x, y, label, size=10, color=BODY, font='Vera', href=None):
    end = x + pdfmetrics.stringWidth(label, font, size)
    if end > RIGHT + 0.1 or y > H - 33:
        raise ValueError('Résumé overflow: ' + label)
    pdf.setFont(font, size)
    pdf.setFillColor(HexColor(color))
    pdf.drawString(x, H - y, label)
    if href:
        pdf.linkURL(href, (x, H - y - 3, end, H - y + size), relative=0, thickness=0)
    return end


def section(y, label):
    end = text(LEFT, y, label.upper(), 10.5, ACCENT, 'Bold')
    rule(end + 12, y - 3.6, '#BACDCE', 0.75)
    return y + 26


def entry(y, title, detail, period, body, href=None):
    period = period.replace('–', '-')
    end = text(LEFT, y, title, 11, ACCENT if href else INK, 'Bold', href)
    end = text(end + 6, y, '·  ' + detail, 10.5, BODY)
    period_x = RIGHT - pdfmetrics.stringWidth(period, 'Vera', 9)
    if end + 10 > period_x:
        raise ValueError('Heading overflow: ' + title)
    text(period_x, y, period, 9, MUTED)
    y += 16
    for line in simpleSplit(body, 'Vera', 9.8, RIGHT - LEFT):
        text(LEFT, y, line, 9.8)
        y += 13.8
    return y + 16


rule(LEFT, 35, ACCENT, 2.5)
text(LEFT - 1, 75, DATA['name'], 30, INK, 'Bold')
text(LEFT, 98, DATA['role'], 12, BODY)
x = LEFT
for item in DATA['contact']:
    x = text(x, 119, item['text'], 9.3, ACCENT, href=item['href']) + 14

y = section(155, 'Experience')
for job in DATA['experience']:
    y = entry(y, job['title'], job['org'], job['period'], job['note'])
y = section(y + 6, 'Selected projects')
for project in DATA['projects']:
    y = entry(y, project['title'], project['kicker'], project['highlight'],
              project['summary'], project['links'][0]['href'])
y = section(y + 6, 'Technical skills')
for group in DATA['skills']:
    text(LEFT, y, group['title'], 9.7, INK, 'Bold')
    text(LEFT + 114, y, ', '.join(group['items']), 9.7)
    y += 19
pdf.showPage()
pdf.save()
