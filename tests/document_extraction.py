"""Somente bytes sintéticos. python -B tests/document_extraction.py"""
import hashlib
import io
import pathlib
import sys
import unittest

root = pathlib.Path(__file__).resolve().parents[1]
wheel = root / ".tools/py312/pypdf-7.4.2-py3-none-any.whl"
if wheel.exists():
    assert hashlib.sha256(wheel.read_bytes()).hexdigest() == "50c057d2928b337757944aff50d9da4f72666381f9f94f3684f490f1380bd3f7"
    sys.path.insert(0, str(wheel))
sys.path.insert(0, str(root / "scripts/documents"))
from extract import extract
from pypdf import PdfWriter
from pypdf.generic import NameObject, DecodedStreamObject, DictionaryObject


def sample(scan=False):
    writer = PdfWriter()
    page = writer.add_blank_page(320, 180)
    if scan:
        page["/Resources"][NameObject("/XObject")] = DictionaryObject({NameObject("/I"): DictionaryObject()})
    else:
        font = DictionaryObject({NameObject("/Type"): NameObject("/Font"),NameObject("/Subtype"):NameObject("/Type1"),
                                 NameObject("/BaseFont"):NameObject("/Helvetica")})
        page["/Resources"][NameObject("/Font")] = DictionaryObject({NameObject("/F1"):font})
        stream = DecodedStreamObject()
        stream.set_data(b"BT /F1 12 Tf 12 100 Td (Documento parlamentar de Ana Teste) Tj ET")
        page[NameObject("/Contents")] = writer._add_object(stream)
    out = io.BytesIO()
    writer.write(out)
    return out.getvalue()


class Documents(unittest.TestCase):
    def test_text(self):
        for mime, data in [("text/html",b"<p>Ana Teste</p><script>Ana Teste</script>"),
                           ("application/xml",b"<r>Ana Teste</r>"),("application/json",b'{"nome":"Ana Teste"}'),
                           ("text/plain",b"Ana Teste"),("text/csv",b"nome,id\nAna Teste,1")]:
            result = extract(data, mime, "Ana Teste")
            self.assertEqual(len(result["mentions"]),1)
            self.assertFalse(result["publish"])
            self.assertEqual(result["sha256"],hashlib.sha256(data).hexdigest())

    def test_pdf(self):
        result = extract(sample(),"application/pdf","Ana Teste",lambda *_: self.fail())
        self.assertEqual(result["mentions"][0]["page"],1)
        self.assertEqual(result["mentions"][0]["method"],"pdf")

    def test_ocr_route_only(self):
        result = extract(sample(True),"application/pdf","Ana Teste",lambda *_:"Ana Teste")
        self.assertEqual(result["mentions"][0]["method"],"ocr")

    def test_denied(self):
        for mime, data in [("application/xml",b"<!DOCTYPE r><r/>"),("application/pdf",b"%PDF-1"),
                           ("application/json",b"not json"),("text/plain",b"a"*2097153),("text/html",b"%PDF-1")]:
            with self.assertRaises(ValueError):
                extract(data,mime,"Ana Teste")


if __name__ == "__main__":
    unittest.main()
