# syntax=docker/dockerfile:1.7
# Production image for apps/web.
# Standalone output needs .next/static + public copied beside server.js —
# without them /_next/static/* 404/500 and the UI renders as unstyled HTML.

FROM node:22-bookworm-slim AS base
WORKDIR /app
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
RUN corepack enable

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml turbo.json tsconfig.depcruise.json .npmrc ./
COPY apps/api/package.json apps/api/
COPY apps/worker/package.json apps/worker/
COPY apps/web/package.json apps/web/
COPY packages/ai/package.json packages/ai/
COPY packages/api-client/package.json packages/api-client/
COPY packages/channels/package.json packages/channels/
COPY packages/config/package.json packages/config/
COPY packages/crypto/package.json packages/crypto/
COPY packages/db/package.json packages/db/
COPY packages/schemas/package.json packages/schemas/
COPY packages/ui/package.json packages/ui/
RUN pnpm install --frozen-lockfile

FROM deps AS build
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
ARG API_INTERNAL_URL
ARG NEXT_PUBLIC_API_URL
RUN pnpm --filter @shifoai/web... build \
  && test -d apps/web/.next/standalone \
  && test -d apps/web/.next/static

FROM node:22-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0
RUN groupadd --system --gid 1001 shifo \
  && useradd --system --uid 1001 --gid shifo shifo

# Standalone server (includes traced node_modules for web + workspace deps).
COPY --from=build --chown=shifo:shifo /app/apps/web/.next/standalone ./
# Static CSS/JS/fonts — MUST sit next to the standalone app path.
COPY --from=build --chown=shifo:shifo /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=build --chown=shifo:shifo /app/apps/web/public ./apps/web/public

USER shifo
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/login').then(async r=>{const t=await r.text();const m=t.match(/\\/_next\\/static\\/[^\\\"']+\\.css/);if(!m)process.exit(1);const c=await fetch('http://127.0.0.1:3000'+m[0]);process.exit(c.ok?0:1)}).catch(()=>process.exit(1))"
CMD ["node", "apps/web/server.js"]
