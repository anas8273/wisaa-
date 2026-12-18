"""Regenerate the reusable PDF form font from the project's OFL Noto Sans Arabic."""
from itertools import groupby
from pathlib import Path
import struct
from pypdf import PdfWriter
from pypdf.generic import (ArrayObject, DecodedStreamObject, DictionaryObject, FloatObject,
                           NameObject, NumberObject, RectangleObject, TextStringObject)
from reportlab.pdfbase.ttfonts import TTFont

root = Path(__file__).resolve().parents[1]
source = root / 'static-snapshot/assets/fonts/noto-arabic-400.ttf'
font = TTFont('SchoolArabic', str(source)).face
writer = PdfWriter()
page = writer.add_blank_page(width=16, height=16)

def dictionary(**values):
    return DictionaryObject({NameObject('/' + key): value for key, value in values.items()})

def stream(data, **properties):
    result = DecodedStreamObject(); result.set_data(data)
    result = result.flate_encode(); result.update(dictionary(**properties))
    return writer._add_object(result)

name = NameObject('/NotoSansArabic-Regular')
font_bytes = source.read_bytes()
descriptor = writer._add_object(dictionary(Type=NameObject('/FontDescriptor'), FontName=name,
    Flags=NumberObject(font.flags), FontBBox=RectangleObject(font.bbox), ItalicAngle=FloatObject(font.italicAngle),
    Ascent=NumberObject(font.ascent), Descent=NumberObject(font.descent), CapHeight=NumberObject(font.capHeight),
    StemV=NumberObject(font.stemV), FontFile2=stream(font_bytes, Length1=NumberObject(len(font_bytes)))))
codes = sorted(code for code,glyph in font.charToGlyph.items() if 32 <= code < 65535 and glyph)
glyphs = bytearray(2 * (max(codes) + 1)); widths = ArrayObject(); ranges = []
for _, items in groupby(enumerate(codes), key=lambda item: item[1] - item[0]):
    group = [code for _,code in items]; ranges.append((group[0],group[-1]))
    widths.extend((NumberObject(group[0]), ArrayObject(NumberObject(round(font.charWidths[c])) for c in group)))
    for code in group: struct.pack_into('>H',glyphs,2 * code,font.charToGlyph[code])
cid = writer._add_object(dictionary(Type=NameObject('/Font'), Subtype=NameObject('/CIDFontType2'),
    BaseFont=name, CIDSystemInfo=dictionary(Registry=TextStringObject('Adobe'),Ordering=TextStringObject('Identity'),Supplement=NumberObject(0)),
    FontDescriptor=descriptor, W=widths, CIDToGIDMap=stream(bytes(glyphs))))
cmap = ['/CIDInit /ProcSet findresource begin 12 dict begin begincmap',
        '/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def',
        '/CMapName /NafesSchoolArabic def /CMapType 2 def', '1 begincodespacerange <0000> <FFFF> endcodespacerange']
for start in range(0,len(ranges),64):
    chunk = ranges[start:start+64]; cmap.append(f'{len(chunk)} beginbfrange')
    cmap.extend(f'<{a:04X}> <{b:04X}> <{a:04X}>' for a,b in chunk); cmap.append('endbfrange')
cmap.append('endcmap CMapName currentdict /CMap defineresource pop end end')
font_ref = writer._add_object(dictionary(Type=NameObject('/Font'),Subtype=NameObject('/Type0'),BaseFont=name,
    Encoding=NameObject('/Identity-H'), DescendantFonts=ArrayObject([cid]), ToUnicode=stream('\n'.join(cmap).encode('ascii'))))
page[NameObject('/Resources')] = dictionary(Font=dictionary(SchoolArabic=font_ref))
destination = root / 'cloudflare/published81/fonts/portfolio-form-ar.pdf'
with destination.open('wb') as output: writer.write(output)
