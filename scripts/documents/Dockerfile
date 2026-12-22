FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends poppler-utils tesseract-ocr tesseract-ocr-por && rm -rf /var/lib/apt/lists/*
RUN printf '%s\n' 'pypdf==7.4.2 --hash=sha256:50c057d2928b337757944aff50d9da4f72666381f9f94f3684f490f1380bd3f7' | pip install --no-cache-dir --require-hashes -r /dev/stdin
COPY extract.py /parser/extract.py
USER 65534:65534
ENV OMP_THREAD_LIMIT=1
ENTRYPOINT ["python","-IB","/parser/extract.py"]
