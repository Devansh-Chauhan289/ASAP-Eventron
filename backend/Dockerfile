# ───────────────────────── Backend (NestJS) ─────────────────────────
# Multi-stage build: compile in `builder`, run a lean image in `runtime`.
# node:20-slim is Debian/glibc, so argon2 installs a PREBUILT binary (no compiler needed).
# Only openssl is added (Prisma engine dependency). apt is retried for flaky mirrors.

# ---- builder: install deps, generate Prisma client, compile TS ----
FROM node:20-slim AS builder
WORKDIR /app

RUN set -eux; \
    for i in 1 2 3 4 5; do apt-get update && break || sleep 5; done; \
    apt-get install -y --no-install-recommends openssl ca-certificates; \
    rm -rf /var/lib/apt/lists/*

COPY package*.json ./
RUN npm ci

# Generate the Prisma client (needs the schema) before compiling.
COPY prisma ./prisma
RUN npx prisma generate

COPY . .
RUN npm run build

# ---- runtime: copy build output + node_modules (incl. Prisma CLI for migrations) ----
FROM node:20-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production

RUN set -eux; \
    for i in 1 2 3 4 5; do apt-get update && break || sleep 5; done; \
    apt-get install -y --no-install-recommends openssl ca-certificates; \
    rm -rf /var/lib/apt/lists/*

COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/package.json ./package.json

EXPOSE 1201

# Apply pending migrations (idempotent) then start the API + BullMQ workers.
# The chart-of-accounts is self-seeded at boot (PaymentsModule.onModuleInit).
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/main.js"]
