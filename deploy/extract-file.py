"""Bounded, non-executing document extraction. No network or archive extraction."""
import sys, io, json, zipfile, warnings, base64
try:
    import resource
    resource.setrlimit(resource.RLIMIT_AS, (384*1024*1024, 384*1024*1024))
    resource.setrlimit(resource.RLIMIT_CPU, (12, 12))
    resource.setrlimit(resource.RLIMIT_FSIZE, (0, 0))
except ImportError:
    pass  # Windows local tests: the parent still enforces wall time and output limits.
data = sys.stdin.buffer.read(5*1024*1024+1)
if not data or len(data)>5*1024*1024:
    raise ValueError('size')
kind=sys.argv[1]
text=''
if kind=='pdf':
    from pypdf import PdfReader
    reader=PdfReader(io.BytesIO(data), strict=True)
    if reader.is_encrypted or len(reader.pages)>100:
        raise ValueError('encrypted or too many pages')
    readable=False
    for index,page in enumerate(reader.pages):
        extracted=page.extract_text() or ''
        readable=readable or bool(extracted.strip())
        text+=f'\n[Page {index+1}]\n'+extracted
        if len(text)>500000:
            raise ValueError('text limit')
    if not readable:
        raise ValueError('No text; OCR is not enabled')
elif kind=='docx':
    import xml.etree.ElementTree as ET
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        entries=archive.infolist()
        if len(entries)>500 or sum(e.file_size for e in entries)>20*1024*1024:
            raise ValueError('archive limit')
        if any(e.flag_bits&1 or 'vbaproject' in e.filename.lower() or e.file_size>10*1024*1024 or e.file_size/max(1,e.compress_size)>200 for e in entries):
            raise ValueError('unsafe archive')
        if '[Content_Types].xml' not in archive.namelist():
            raise ValueError('not docx')
        raw=archive.read('word/document.xml')
        if b'<!DOCTYPE' in raw.upper() or b'<!ENTITY' in raw.upper():
            raise ValueError('entities forbidden')
        root=ET.fromstring(raw)
        ns='{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
        text='\n'.join(''.join(n.text or '' for n in p.iter(ns+'t')) for p in root.iter(ns+'p'))
else:
    from PIL import Image, ImageOps
    Image.MAX_IMAGE_PIXELS=12000000
    warnings.simplefilter('error',Image.DecompressionBombWarning)
    with Image.open(io.BytesIO(data)) as source:
        if source.format != {'png':'PNG','jpeg':'JPEG'}[kind] or getattr(source,'n_frames',1)!=1 or source.width*source.height>12000000:
            raise ValueError('image limit')
        source.verify()
    with Image.open(io.BytesIO(data)) as source:
        source=ImageOps.exif_transpose(source)
        source.thumbnail((1280,1280))
        image=source.convert('RGB')
        out=io.BytesIO(); image.save(out,format='JPEG',quality=75)
        if out.tell()>512*1024:
            raise ValueError('image limit')
        print(json.dumps({'text':'','image':base64.b64encode(out.getvalue()).decode(),'width':image.width,'height':image.height}))
        sys.exit(0)
if not text.strip() or len(text)>500000:
    raise ValueError('text limit')
print(json.dumps({'text':text},ensure_ascii=False))
