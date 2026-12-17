# ShifoAI

AI administrator and slim CRM for clinics in Uzbekistan. The first beachhead is solo-practice dentists. One backend serves the doctor dashboard, Telegram patient chat, the doctor bot, and the Telegram Mini App. Later channels are Instagram, WhatsApp, and voice calls.

This repository is the foundation scaffold. Production hosting is planned for UzCloud.

## Layout

```text
apps/
  web/        Next.js doctor dashboard, /tg Mini App, and /admin shell
  api/        NestJS HTTP API, webhooks, and /health
  worker/     NestJS BullMQ worker (ai, channel-outbound, reminders, imports, stt)
packages/
  db/         Prisma schema and PostgreSQL client
  schemas/    Zod schemas and DTO types
  ui/         React primitives and ShifoAI tokens
  api-client/ Typed fetch client validated with @shifoai/schemas
  channels/   ChannelAdapter and inbound/outbound message types
  ai/         LLM, speech-to-text, and PII masking stubs
  crypto/     AES-256-GCM envelopes and HMAC blind indexes
  config/     Shared tsconfig, ESLint, and Vitest presets
```

`AGENTS.md` is the rule list for tenancy, auth, and module boundaries.

## Toolchain

- pnpm workspaces and Turborepo
- TypeScript 6.0.3 (strict). NestJS 12 and typescript-eslint 8 both accept this line; typescript-eslint does not yet accept TypeScript 7.
- Next.js 16 and NestJS 12
- Prisma ORM 7.10.1, the current stable release. Prisma 8 is still a release candidate.
- Zod and Vitest

## Scripts

```bash
pnpm install
pnpm dev
pnpm build
pnpm typecheck
pnpm lint
pnpm test
pnpm depcheck
pnpm db:validate
pnpm db:push
pnpm db:seed
```

`pnpm db:validate` runs `prisma validate`. `pnpm db:push` syncs the Prisma schema. `pnpm db:seed` loads the Nur Dental demo cabinet (`doctor@shifoai.uz` / `Demo1234!`, local only). `pnpm depcheck` runs dependency-cruiser.

## Local data stores

```bash
docker compose up -d
```

PostgreSQL is on `127.0.0.1:5432` and Redis is on `127.0.0.1:6379`. Copy `.env.example` to `.env` if you want the variables loaded for a local process. The example file has local defaults only. Leave encryption keys, JWT secrets, and Telegram tokens empty in git.

The API listens on port 4000. The web app listens on port 3000.

- Login: `/login`
- Doctor App Shell: `/` (Bugun), `/calendar`, `/patients`, `/chats`, `/settings`
- Telegram Mini App: `/tg`
- Super Admin shell: `/admin` (`noindex, nofollow`)

Phase 1 API routes live under `/api/v1/auth/*` and `/api/v1/clinic/*` (settings, services, working hours). The web app proxies `/api/*` to the Nest API.

## Auth model

Web login is phone or email plus an argon2id password. Optional TOTP fields live on `User`. The access token is a 15-minute JWT.

- Tenant token: `{ sub, clinic_id, role, amr: "password" | "tg", aud: "tenant" }`
- Admin token: `{ sub, role: "SUPER_ADMIN", amr: "password_totp", aud: "admin" }`

Refresh tokens are opaque, stored hashed, and rotated by family. The cookie is `httpOnly`, `Secure`, and `SameSite=Strict`. Telegram Mini App auth checks `initData` on the server and issues a tenant token with `amr: "tg"` and no refresh token.

Clinic users always have `clinicId`. Platform operators are rows in `platform_admins`, with TOTP fields required. Super Admin does not read raw patient data.

## Data rules that are easy to undo by accident

- `patients.phone_e164` is indexed and not unique.
- Patient merges set `merged_into_id` and `merged_at`. Merged rows stay.
- `audit_logs` is append-only. Actors are `doctor`, `ai`, `system`, or `support`.
- `ai_runs` has no prompt or message text.

Row Level Security is described in `packages/db/prisma/sql/tenant_rls.sql`. The production `shifo_admin` role is described in `packages/db/prisma/sql/admin_role.sql`. Those files are reference SQL. They are not applied by `docker compose`.
