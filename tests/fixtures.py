import fitz,io,os
from pathlib import Path
from docx import Document
from docx.shared import Inches
from PIL import Image,ImageDraw
from zipfile import ZipFile,ZIP_DEFLATED
dest=Path(os.environ["TESTDIR"])
image=Image.new("RGB",(800,980),"#fbf5dc")
draw=ImageDraw.Draw(image);draw.rectangle((15,15,785,965),outline="#63240e",width=5);draw.text((165,360),"No embedded text",fill="#321501",font_size=43)
stream=io.BytesIO();image.save(stream,"PNG")
with fitz.open() as pdf:
    pg=pdf.new_page(width=400,height=490);pg.insert_image(pg.rect,stream=stream.getvalue())
    pdf.save(dest/"scan.pdf")
with fitz.open() as pdf:
    for i in range(1234):
        pg=pdf.new_page(width=450,height=[690,800,500,980][i%4]);pg.insert_text((64,121),"Page "+str(i+1)+(" | Last checkpoint" if i==1233 else " | Printable book"),fontsize=19)
    pdf.save(dest/"long.pdf",deflate=True)
for lang in ["en","ar"]:
    doc=Document();ar=lang=="ar"
    for i in range(3 if ar else 5):
        if i: doc.add_page_break()
        doc.add_heading(("المراجعة " if ar else "Section ")+str(i+1),1)
        for _ in range(4):
            doc.add_paragraph(("راجع العبارة الأصلية بدقة، وابحث عن السِّيَاقِ الصحيح. " if ar else "Check the original sentence and compare the context carefully. ")*2)
    doc.save(dest/(lang+".docx"))
for name,content in [('bad','<bad>'),('dtd','<!DOCTYPE x [<!ENTITY t "sample">]><x>&t;</x>'),("large"," "*26000000)]:
    with ZipFile(dest/(name+".docx"),"w",ZIP_DEFLATED) as f:f.writestr("word/document.xml",content)
(dest/"wrong.pdf").write_bytes(b"%PDF-1.7\ninvalid\n%%EOF")
(dest/"wrong2.pdf").write_bytes(b"hello")
(dest/"bad.bayna.json").write_text('{"format":"bayna-review","version":1}')

with fitz.open() as pdf:
    for i in range(4):
        page=pdf.new_page(width=400,height=[600,810,520,900][i])
        page.insert_text((48,80),"Read a book: section "+str(i+1),fontsize=16)
        page.insert_text((48,254),"Exact PDF bookmark target "+str(i+1),fontsize=16)
    pdf.set_toc([[1,"Preface",1],[1,"Second chapter",2,240],[2,"Practice",3,240],[1,"Summary",4,240]])
    pdf.save(dest/"outline.pdf")
with fitz.open() as pdf:
    page=pdf.new_page()
    page.insert_text((38,110),"Known synthetic text")
    page.insert_link({"kind":fitz.LINK_URI,"from":fitz.Rect(20,70,150,105),"uri":"https://example.invalid/private-test"})
    pdf.save(dest/"link.pdf")

