"""Parser offline. Entrada externa somente pelo contêiner isolado."""
import csv
import hashlib
import io
import json
import re
import subprocess
import sys
from html.parser import HTMLParser
from xml.etree import ElementTree

MAX_BYTES = 2 * 1024 * 1024
MAX_TEXT = 200_000
VERSION = "document-v1"


class VisibleText(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts = []
        self.skip = 0

    def handle_starttag(self, tag, attrs):
        if tag in {"script", "style", "template", "iframe", "object", "svg"}:
            self.skip += 1

    def handle_endtag(self, tag):
        if tag in {"script", "style", "template", "iframe", "object", "svg"}:
            self.skip = max(0, self.skip - 1)

    def handle_data(self, data):
        if not self.skip:
            self.parts.append(data)


def ocr(data, page):
    # Apenas comandos fixos. O contêiner impõe limites globais ao processo e filhos.
    image = subprocess.run(["pdftoppm", "-f", str(page), "-l", str(page), "-singlefile",
                            "-scale-to", "1800", "-gray", "-"], input=data, capture_output=True,
                           timeout=5, check=True).stdout
    if not image.startswith(b"P5") or len(image) > 4_000_000:
        raise ValueError("raster")
    return subprocess.run(["tesseract", "stdin", "stdout", "-l", "por"], input=image,
                          capture_output=True, timeout=8, check=True).stdout.decode("utf-8")


def pages(data, mime, recognize=ocr):
    if not data or len(data) > MAX_BYTES:
        raise ValueError("size")
    if mime == "application/pdf":
        if not data.startswith(b"%PDF-") or b"%%EOF" not in data[-1024:]:
            raise ValueError("pdf")
        from pypdf import PdfReader
        reader = PdfReader(io.BytesIO(data), strict=True)
        if reader.is_encrypted or not 1 <= len(reader.pages) <= 25:
            raise ValueError("pdf")
        for i, page in enumerate(reader.pages, 1):
            text = page.extract_text() or ""
            if len(text.strip()) < 20 and page.get("/Resources") and page["/Resources"].get("/XObject"):
                yield i, recognize(data, i), "ocr"
            else:
                yield i, text, "pdf"
        return
    text = data.decode("utf-8-sig", "strict")
    if "\0" in text or text.lstrip().startswith("%PDF-"):
        raise ValueError("format")
    if mime == "text/html":
        if not re.search(r"<(?:html|article|body|p|div)\b", text, re.I):
            raise ValueError("html")
        parser = VisibleText()
        parser.feed(text)
        parser.close()
        text = " ".join(parser.parts)
    elif mime == "application/xml":
        if re.search(r"<!\s*(?:DOCTYPE|ENTITY)", text, re.I):
            raise ValueError("xml")
        text = " ".join(ElementTree.fromstring(text).itertext())
    elif mime == "application/json":
        text = json.dumps(json.loads(text), ensure_ascii=False)
    elif mime == "text/csv":
        rows = csv.reader(io.StringIO(text), strict=True)
        text = "\n".join(" | ".join(row) for row in rows)
    elif mime != "text/plain" or re.search(r"<[a-z!?]", text, re.I):
        raise ValueError("format")
    yield None, text, "text"


def extract(data, mime, term, recognize=ocr):
    if not 3 <= len(term.strip()) <= 120 or len(term) > 120:
        raise ValueError("term")
    matches = []
    size = count = 0
    for number, text, method in pages(data, mime, recognize):
        count += 1
        size += len(text)
        if size > MAX_TEXT:
            raise ValueError("text")
        normalized = " ".join(text.split())
        for match in re.finditer(re.escape(term.strip()), normalized, re.I):
            if len(matches) >= 50:
                raise ValueError("mentions")
            matches.append({"page": number, "method": method,
                            "snippet": normalized[max(0, match.start()-80):match.end()+80]})
    return {"sha256": hashlib.sha256(data).hexdigest(), "version": VERSION, "pages": count,
            "mentions": matches, "status": "review" if size else "quarantine", "publish": False}


if __name__ == "__main__":
    try:
        if sys.platform != "linux":
            raise ValueError("isolation")
        import resource
        resource.setrlimit(resource.RLIMIT_AS, (384 << 20, 384 << 20))
        resource.setrlimit(resource.RLIMIT_CPU, (15, 16))
        print(json.dumps(extract(sys.stdin.buffer.read(MAX_BYTES+1), sys.argv[1], sys.argv[2])))
    except Exception:
        print('{"status":"quarantine","publish":false}')
        sys.exit(1)
