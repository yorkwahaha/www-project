# syntax=docker/dockerfile:1
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json ./
COPY src ./src
RUN npm run build

FROM node:24-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force \
  && (apk add --no-cache postgresql17-client || apk add --no-cache postgresql-client)
COPY --from=build /app/dist ./dist
COPY public ./public
COPY migrations ./migrations
COPY scripts/migrate.mjs scripts/audit-f05-split-rows.mjs scripts/purge-expired-data.mjs scripts/backup-pg.mjs scripts/verify-backup.mjs scripts/restore-drill.mjs ./scripts/
RUN mkdir -p /backups /backups-offsite && chown node:node /backups /backups-offsite
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/health || exit 1
CMD ["node", "dist/index.js"]
