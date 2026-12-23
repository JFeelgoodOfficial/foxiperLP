"""Makes samples/Sample unit.pdf. The story is invented for this app, so it is safe to keep in the repo.
Needs: pip install reportlab pillow. Only run this if you want to change the sample."""
import io, re, os
from reportlab.pdfgen import canvas
from reportlab.lib.utils import ImageReader
from PIL import Image, ImageDraw, ImageFont
here = os.path.dirname(os.path.abspath(__file__))
P = {
210:"The river had taken two of the Varga boats before Ilse was old enough to row one. Her father entered both in the ledger the same way he entered tolls, with a date and a sum, and closed the cover gently. “A thing written down is a thing finished,” he told her. She did not believe him. She had seen him open the book again at night to read the figures over, moving his lips.",
211:"When the fever took him that spring, she found the ledger ran to forty years. Half the village was in it. The baker owed for a winter of crossings. The schoolmaster owed for a coffin. No one had ever been asked to pay. Ilse read until the lamp went out, and in the dark she went on adding.",
212:"She began with the baker because he was kind, and kindness, she reasoned, would keep him from making a scene. He paid in flour. The schoolmaster paid with his second boat. By midsummer she owned every hull on the east bank, and people who had once called across the water to her father now stood in a line and waited to be called themselves.",
213:"Her brother Tomas came home in August and walked the landing without speaking. “You’ve built something,” he said at last. It was not praise. “I’ve collected something,” she said. “He built it. He only forgot to finish.” Tomas looked at the line of people standing in the heat. “Did he forget?” he asked.",
214:"That night she carried the ledger down to the water. She wanted the crossing more than she wanted to be welcome on either side of it, and she had known this for months without writing it down. The book was heavier than she remembered. She held it over the dark until her arms shook, and then she held it a little longer.",
215:"In the morning the baker found the landing empty and the boats tied in a row, each with its rope coiled the way her father had coiled them. There was no line. There was no ledger either, though for years afterward people argued about whether she had drowned it or only moved it to a higher shelf.",
}
W, H = 612, 792
c = canvas.Canvas(os.path.join(here, 'Sample unit.pdf'), pagesize=(W, H), invariant=1)
c.setTitle('Sample unit')
c.setFont('Helvetica-Bold', 34); c.drawString(72, 560, 'Ambition and Its Price')
c.setFont('Helvetica', 14); c.drawString(72, 530, 'Unit 3. A sample made for the Lesson Planner app.'); c.showPage()

def wrap(text, size, width):
    """Fills lines and splits some long words with a hyphen, the way a printed book does."""
    out, line, words = [], '', text.split()
    m = lambda s: c.stringWidth(s, 'Times-Roman', size)
    while words:
        w = words.pop(0); t = (line + ' ' + w).strip()
        if m(t) <= width: line = t; continue
        if re.fullmatch(r'[a-z]{9,}', w) and m(line + ' ' + w[:4] + '-') <= width: out.append(line + ' ' + w[:4] + '-'); line = w[4:]
        else: out.append(line); line = w
    return out + [line]
def furniture(n):
    c.setFont('Helvetica', 9)
    c.drawString(72, 40, f'{n}   UNIT 3 • AMBITION AND ITS PRICE') if n % 2 == 0 else c.drawRightString(W - 72, 40, f'The Ferryman’s Ledger   {n}')
def page(n, head, paras):
    y = 700
    if head: c.setFont('Helvetica-Bold', 22); c.drawString(72, y, head); y -= 40
    for p in paras:
        c.setFont('Times-Roman', 14)
        for l in wrap(p, 14, W - 200): c.drawString(100, y, l); y -= 21
        y -= 12
    furniture(n); c.showPage()

page(209, 'Launch the Unit', ['In this unit you will read about people who want something badly enough to pay for it. As you read, keep track of who sets the price and who pays it.', 'By the end of the unit you will take a position on whether ambition is worth its cost and defend it with evidence from the text.'])
for n in range(210, 216): page(n, 'The Ferryman’s Ledger' if n == 210 else None, [P[n]])
# Page 216 is a picture of a page, so the app has something to read with OCR.
img = Image.new('L', (1275, 1650), 250); d = ImageDraw.Draw(img)
f = lambda s, b=False: ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSerif%s.ttf' % ('-Bold' if b else ''), s)
d.text((150, 180), 'Analyze the Text', font=f(46, True), fill=20)
for i, t in enumerate(['1. What does the ledger mean to Ilse at the start', 'of the story? How has that changed by the end?', '', '2. Tomas asks one question and leaves it there.', 'Explain what he already knows.', '', '3. Defend one reading of the final sentence.']): d.text((150, 300 + i * 56), t, font=f(32), fill=30)
d.text((150, 1550), '216', font=f(26), fill=30)
b = io.BytesIO(); img.save(b, 'PNG'); c.drawImage(ImageReader(b), 0, 0, W, H); c.showPage(); c.save()
