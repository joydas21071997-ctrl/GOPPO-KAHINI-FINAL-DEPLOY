# Production Cloud Run Dockerfile for Goppo Kahini Express API & Optional SSR/Static Host
# Uses bun.lock (matches repository lockfile) and Node.js 22 runtime; zero secrets baked into image.

FROM oven/bun:1.2-slim AS builder
WORKDIR /app

# Install dependencies from frozen lockfile
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

# Copy application source (secrets, .env*, .goppo-data are excluded by .dockerignore)
COPY tsconfig.json vite.config.ts index.html firebase-applet-config.json ./
COPY src ./src
COPY public ./public
COPY server ./server
COPY server.ts ./
COPY scripts ./scripts

# Build frontend dist & prerender metadata
RUN bun run build

FROM node:22-slim AS runtime
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=8080

# Create non-root runtime user
RUN groupadd -r goppo && useradd -r -g goppo goppo

COPY package.json bun.lock ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/server ./server
COPY --from=builder /app/server.ts ./server.ts
COPY --from=builder /app/src ./src
COPY --from=builder /app/firebase-applet-config.json ./firebase-applet-config.json

# Writable ephemeral cache directory (permanent data lives in Firestore & Cloud Storage)
RUN mkdir -p /app/.goppo-data && chown -R goppo:goppo /app/.goppo-data

USER goppo

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 8080) + '/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

# Run server.ts with installed tsx loader (no separate transpile mismatch)
CMD ["./node_modules/.bin/tsx", "server.ts"]
