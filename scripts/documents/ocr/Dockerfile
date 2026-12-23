FROM node:24.22.3-bookworm-slim
WORKDIR /opt/ocr
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund
COPY scan.mjs isolation.mjs entry.mjs ./
USER node
ENTRYPOINT ["node","--max-old-space-size=384","entry.mjs"]
