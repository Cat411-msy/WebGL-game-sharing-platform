FROM m.daocloud.io/docker.io/library/node:22-alpine AS builder

WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY tsconfig.json ./
COPY src ./src
RUN npm run build
RUN npm prune --omit=dev

FROM m.daocloud.io/docker.io/library/node:22-alpine

WORKDIR /app

COPY package*.json ./
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/node_modules ./node_modules

ENV PORT=3001
ENV NODE_ENV=production
ENV UPLOAD_PATH=/app/public/games
ENV WEBGL_TEMP_PATH=/tmp/webgl-processing

RUN mkdir -p /app/public/games /tmp/webgl-processing

EXPOSE 3001

CMD ["node", "dist/server.js"]
