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
  pnpm --filter api deploy --prod --legacy /prod/api

# Copy compiled artifacts, Prisma schema, generated Prisma Client (.prisma),
# and minimal Prisma CLI runtime for optional `RUN_MIGRATIONS=true` on startup.
RUN cp -r apps/api/dist /prod/api/dist \
  && cp -r apps/api/prisma /prod/api/prisma \
  && PRISMA_CLIENT_GEN="$(find /app/node_modules/.pnpm -maxdepth 3 -path '*/@prisma+client@*/node_modules/.prisma' -type d | head -n 1)" \
  && if [ -n "$PRISMA_CLIENT_GEN" ]; then \
       mkdir -p /prod/api/node_modules/.prisma \
       && cp -r "$PRISMA_CLIENT_GEN/." /prod/api/node_modules/.prisma/; \
       PROD_CLIENT_DIR="$(find /prod/api/node_modules/.pnpm -maxdepth 3 -path '*/@prisma+client@*/node_modules' -type d | head -n 1)"; \
       if [ -n "$PROD_CLIENT_DIR" ]; then cp -r "$PRISMA_CLIENT_GEN" "$PROD_CLIENT_DIR/.prisma"; fi; \
     fi \
  && mkdir -p /opt/prisma/node_modules/@prisma \
  && PRISMA_PKG="$(find /app/node_modules/.pnpm -maxdepth 3 -path '*/prisma@*/node_modules/prisma' -type d | head -n 1)" \
  && PRISMA_ENGINES_PKG="$(find /app/node_modules/.pnpm -maxdepth 3 -path '*/@prisma+engines@*/node_modules/@prisma/engines' -type d | head -n 1)" \
  && cp -r "$PRISMA_PKG" /opt/prisma/node_modules/prisma \
  && if [ -n "$PRISMA_ENGINES_PKG" ]; then cp -r "$PRISMA_ENGINES_PKG" /opt/prisma/node_modules/@prisma/engines; fi

FROM node:22-alpine AS runner
RUN apk add --no-cache libc6-compat openssl tini \
  && addgroup --system --gid 1001 nodejs \
  && adduser --system --uid 1001 --ingroup nodejs canchi

WORKDIR /app
ENV NODE_ENV=production
ENV API_PORT=4000

COPY --from=builder --chown=canchi:nodejs /prod/api /app
COPY --from=builder --chown=canchi:nodejs /opt/prisma /opt/prisma
COPY --chown=canchi:nodejs docker/api-entrypoint.sh /app/entrypoint.sh
RUN sed -i 's/\r$//' /app/entrypoint.sh && chmod +x /app/entrypoint.sh

USER canchi
EXPOSE 4000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.API_PORT || 4000) + '/v1/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

ENTRYPOINT ["/sbin/tini", "--", "/app/entrypoint.sh"]
