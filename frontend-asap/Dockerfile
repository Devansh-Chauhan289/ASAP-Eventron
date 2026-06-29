# ───────────────────────── Frontend (Next.js 14) ─────────────────────────
# NEXT_PUBLIC_* vars are inlined at BUILD time. The browser (running on the host)
# calls the backend at the HOST-published URL, so NEXT_PUBLIC_API_URL must point at
# localhost:1201 (not the docker service name).

# ---- builder ----
FROM node:20-slim AS builder
WORKDIR /app

# Public env baked into the bundle. Override via compose build args if needed.
ARG NEXT_PUBLIC_API_URL=http://localhost:1201/api/v1
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL
# NEXT_PUBLIC_STRIPE_KEY is read from .env.local (kept in the build context).

COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

# ---- runtime ----
FROM node:20-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000

COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/.next ./.next
COPY --from=builder /app/next.config.mjs ./next.config.mjs
COPY --from=builder /app/package.json ./package.json

EXPOSE 3000
CMD ["npx", "next", "start", "-H", "0.0.0.0", "-p", "3000"]
