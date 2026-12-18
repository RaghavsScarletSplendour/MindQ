FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci --no-audit --no-fund
COPY public/ public/
COPY ui.jsx ./
RUN npm run build && npm prune --omit=dev --no-audit --no-fund

FROM node:24-bookworm-slim
WORKDIR /app
COPY --from=build /app/node_modules node_modules/
COPY --from=build /app/public public/
COPY container.js server.js oauth.js package.json PRIVACY.md ./
RUN mkdir -p /data && chown node:node /data
ENV NODE_ENV=production PORT=8080 DB=/data/mindq.db
EXPOSE 8080
CMD ["node","container.js"]
