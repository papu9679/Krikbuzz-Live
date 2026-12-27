FROM node:22-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-fund --no-audit
COPY src/ ./src/
COPY worker.js ./
ENV NODE_ENV=production
USER node
CMD ["node", "worker.js"]
