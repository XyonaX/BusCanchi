# syntax=docker/dockerfile:1.7

FROM node:22-alpine AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN apk add --no-cache libc6-compat openssl \
  && corepack enable \
  && corepack prepare pnpm@10.33.3 --activate

FROM base AS pruner
WORKDIR /repo
COPY . .
RUN pnpm --package=turbo@2.4.4 dlx turbo prune api --docker

FROM base AS builder
RUN apk add --no-cache python3 make g++
WORKDIR /app

COPY --from=pruner /repo/out/json/ .
COPY --from=pruner /repo/out/pnpm-lock.yaml ./pnpm-lock.yaml
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
  pnpm install --frozen-lockfile

COPY --from=pruner /repo/out/full/ .
RUN pnpm --filter @canchi/shared build \
  && pnpm --filter api exec prisma generate \
  && pnpm --filter api build

RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
  pnpm --filter api deploy --prod --legacy /prod/worker

RUN cp -r apps/api/dist /prod/worker/dist \
  && cp -r apps/api/prisma /prod/worker/prisma \
  && PRISMA_CLIENT_GEN="$(find /app/node_modules/.pnpm -maxdepth 3 -path '*/@prisma+client@*/node_modules/.prisma' -type d | head -n 1)" \
  && if [ -n "$PRISMA_CLIENT_GEN" ]; then \
       mkdir -p /prod/worker/node_modules/.prisma \
       && cp -r "$PRISMA_CLIENT_GEN/." /prod/worker/node_modules/.prisma/; \
       PROD_CLIENT_DIR="$(find /prod/worker/node_modules/.pnpm -maxdepth 3 -path '*/@prisma+client@*/node_modules' -type d | head -n 1)"; \
       if [ -n "$PROD_CLIENT_DIR" ]; then cp -r "$PRISMA_CLIENT_GEN" "$PROD_CLIENT_DIR/.prisma"; fi; \
     fi

FROM node:22-alpine AS runner
RUN apk add --no-cache libc6-compat openssl tini \
  && addgroup --system --gid 1001 nodejs \
  && adduser --system --uid 1001 --ingroup nodejs canchi

WORKDIR /app
ENV NODE_ENV=production
ENV WORKER_HEARTBEAT_FILE=/tmp/canchi-worker.heartbeat

COPY --from=builder --chown=canchi:nodejs /prod/worker /app
COPY --chown=canchi:nodejs docker/worker-entrypoint.sh /app/entrypoint.sh
RUN sed -i 's/\r$//' /app/entrypoint.sh && chmod +x /app/entrypoint.sh

USER canchi

HEALTHCHECK --interval=30s --timeout=5s --start-period=25s --retries=3 \
  CMD node -e "const fs=require('node:fs'); const p=process.env.WORKER_HEARTBEAT_FILE||'/tmp/canchi-worker.heartbeat'; const age=Date.now()-fs.statSync(p).mtimeMs; process.exit(age < 60000 ? 0 : 1)"

ENTRYPOINT ["/sbin/tini", "--", "/app/entrypoint.sh"]
