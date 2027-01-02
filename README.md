# ShifoAI

AI administrator and slim CRM for clinics in Uzbekistan. The first beachhead is solo-practice dentists. One backend serves the doctor dashboard, Telegram patient chat, the doctor bot, and the Telegram Mini App. Later channels are Instagram, WhatsApp, and voice calls.

Production hosting is planned for UzCloud. See [deploy/README.md](./deploy/README.md) for the VPS runbook.

## Layout

```text
apps/
  web/        Next.js doctor dashboard, /tg Mini App, and /admin shell
  api/        NestJS HTTP API, webhooks, and /health
  worker/     NestJS BullMQ worker (ai, channel-outbound, reminders, imports, stt)
packages/
  db/         Prisma schema, PostgreSQL client, and `pnpm admin` CLI
  schemas/    Zod schemas and DTO types
  ui/         React primitives and ShifoAI tokens
  api-client/ Typed fetch client validated with @shifoai/schemas
  channels/   ChannelAdapter and inbound/outbound message types
  ai/         LLM, speech-to-text, and PII masking stubs
  crypto/     AES-256-GCM envelopes and HMAC blind indexes
  config/     Shared tsconfig, ESLint, and Vitest presets
scripts/
  admin-cli.ts  Root entry for pilot admin commands
```

`AGENTS.md` is the rule list for tenancy, auth, and module boundaries.

## Local development quickstart

```bash
pnpm install
docker compose up -d
cp .env.example .env   # fill JWT/crypto keys locally if needed
pnpm db:migrate
pnpm db:seed
pnpm --filter @shifoai/api dev   # :4000
pnpm --filter @shifoai/web dev   # :3000
```

Or run the whole monorepo with `pnpm dev` (Turborepo).

Checks:

```bash
pnpm build
pnpm typecheck
pnpm lint
pnpm test
pnpm depcheck
pnpm db:validate
```

Demo cabinet (local only): `doctor@shifoai.uz` / `Demo1234!`

- Login: `/login`
- Doctor App Shell: `/` (Bosh sahifa), `/calendar`, `/patients`, `/chats`, `/settings`
- Telegram Mini App: `/tg`
- Super Admin: `/admin` (`noindex, nofollow`). Sign in at `/admin/login`.

## Environment variables

Copy `.env.example` → `.env`. Local defaults point at Docker Postgres/Redis. Leave secrets empty in git.

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Runtime app role (`shifo_app`, NOBYPASSRLS) |
| `DIRECT_URL` | Owner/migrate/seed/admin CLI role |
| `REDIS_HOST` / `REDIS_PORT` / `REDIS_URL` | Auth lockout + BullMQ |
| `JWT_ACCESS_SECRET` | Access JWT signing |
| `DATA_ENCRYPTION_KEY` / `BLIND_INDEX_KEY` | Field crypto (32-byte base64) |
| `WEB_ORIGIN` / `NEXT_PUBLIC_API_URL` / `API_INTERNAL_URL` | CORS + web→API proxy |
| `GEMINI_API_KEY` | Google Gemini. Local/dev without a key uses a deterministic mock. Production (`NODE_ENV=production`) fails closed and hands the chat to the doctor. |
| `GEMINI_MODEL` | Default `gemini-3.5-flash-lite` |
| `TELEGRAM_BOT_TOKEN` / `TELEGRAM_BUSINESS_BOT_TOKEN` | Patient / Business bot |
| `DOCTOR_BOT_TOKEN` / `TELEGRAM_DOCTOR_BOT_TOKEN` | Doctor notification bot |
| `DOCTOR_BOT_WEBHOOK_SECRET` | Doctor bot webhook `X-Telegram-Bot-Api-Secret-Token` |
| `DOCTOR_BOT_USERNAME` | Optional bot username; otherwise resolved via `getMe` |
| `TELEGRAM_WEBHOOK_SECRET` | Patient / Business webhook verification |
| `META_APP_ID` / `META_APP_SECRET` / `META_WEBHOOK_VERIFY_TOKEN` | Instagram OAuth + webhook |
| `META_LOGIN_CONFIG_ID` | Optional. When set, Instagram connect uses Meta Unified Login (`graph.facebook.com`). Leave unset for legacy Instagram Login. |
| `INSTAGRAM_REDIRECT_URI` | Optional OAuth callback override |
| `API_PUBLIC_URL` / `PUBLIC_API_URL` / `WEB_APP_URL` | Public API and web origins for OAuth callbacks |
| `GOOGLE_OAUTH_CLIENT_ID` / `GOOGLE_OAUTH_CLIENT_SECRET` | Doctor Google sign-in. Leave blank to hide the Google button. |

## Pilot clinic onboarding (`pnpm admin`)

Secure CLI for ops. **Never prints patient PII or chat bodies** (O'RQ-1125). Mutating commands append `AuditLog` with `actorType: cli_admin`.

```bash
# Create clinic + owner + default Uzbek services + Mon–Sat hours (Asia/Tashkent)
pnpm admin create-clinic \
  --slug my-clinic \
  --name "My Dental" \
  --owner-email doctor@example.uz \
  --owner-name "Dr. Name" \
  --phone "+998901234567" \
  --password-env OWNER_PASSWORD

# Or omit --password-env to generate a one-time password (printed once; change after login)

# Batch-create 5–7 pilot clinics. Temporary passwords go only to --out (never stdout).
pnpm admin create-clinics --file ./pilot-clinics.csv --out ./pilot-passwords.csv

pnpm admin list-clinics
pnpm admin toggle-ai --slug my-clinic --enabled false
pnpm admin set-limits --slug my-clinic --daily-ai-limit 200
pnpm admin unlock-user --email doctor@example.uz
pnpm admin link-telegram \
  --slug my-clinic \
  --doctor-chat-id 123456789 \
  --business-connection-id biz_xxx \
  --bot-username my_clinic_bot

# First Super Admin. Password comes only from the environment variable.
SUPER_ADMIN_PASSWORD='choose-a-strong-password' \
  pnpm admin create-super-admin \
  --email admin@example.uz \
  --password-env SUPER_ADMIN_PASSWORD \
  --name "Super Admin"
```

The first `/admin/login` asks for TOTP enrollment (QR + manual secret). Later logins need email, password, and a 6-digit TOTP code.

Super Admin can turn product features on or off per clinic from Kabinet tafsiloti → Funksiyalar. Effective access is the clinic override, otherwise the tariff default. Disabled features return HTTP 403 and are skipped by the API, worker, and doctor bot.

CSV/JSON columns: `slug`, `name`, `doctorName`, and `email` or `phone` (E.164). Each clinic gets the same default services and Mon–Sat hours as `create-clinic`.

Entry points: `scripts/admin-cli.ts` and `packages/db/src/admin/`. Passwords are Argon2id-hashed (same options as the API). Never hardcode secrets.

Public pilot privacy page: `/privacy` (linked from the login footer).

## Production (UzCloud)

See **[deploy/README.md](./deploy/README.md)** for Caddy + Docker Compose on an UzCloud VPS (Postgres 18, Redis, backups, env template).

## Toolchain

- pnpm workspaces and Turborepo
- TypeScript 6.0.3 (strict)
- Next.js 16 and NestJS 12
- Prisma ORM 7.10.1
- Zod and Vitest

## Auth model

Web login is phone or email plus an argon2id password. Optional TOTP fields live on `User`. The access token is a 15-minute JWT.

- Tenant token: `{ sub, clinic_id, role, amr: "password" | "tg" | "google" | "telegram_login", aud: "tenant" }`
- Admin token: `{ sub, role: "SUPER_ADMIN", amr: "password_totp", aud: "admin" }`

Refresh tokens are opaque, stored hashed, and rotated by family. The cookie is `httpOnly`, `Secure`, and `SameSite=Strict`. Telegram Mini App auth checks `initData` on the server and issues a tenant token with `amr: "tg"` and no refresh token.

Doctor web login also accepts Google and Telegram for **existing** clinic users. Unknown Google or Telegram identities see `Bu akkaunt ShifoAI’ga ulanmagan. Administrator bilan bog‘laning.` and no user is created. Super Admin `/admin` stays password + TOTP.

### Google sign-in setup

1. In Google Cloud Console create an OAuth consent screen (External or Internal) and a **Web application** client.
2. Authorized JavaScript origin: `https://shifoai.vercel.app`
3. Authorized redirect URI: `${PUBLIC_API_URL}/api/v1/auth/google/callback`. For the Vercel doctor panel set `PUBLIC_API_URL=https://shifoai.vercel.app`, so the redirect URI is `https://shifoai.vercel.app/api/v1/auth/google/callback`.
4. Put the client id and secret in `GOOGLE_OAUTH_CLIENT_ID` and `GOOGLE_OAUTH_CLIENT_SECRET`. If either is missing, the Google button stays hidden.

### Telegram sign-in setup

1. Use the doctor bot (`DOCTOR_BOT_TOKEN`, `DOCTOR_BOT_USERNAME`).
2. In BotFather run `/setdomain` for that bot and set `shifoai.vercel.app`.
3. The doctor must already have `users.telegram_user_id` from linking @shifoaidoktorbot.

Clinic users always have `clinicId`. Platform operators are rows in `platform_admins`, with TOTP fields required. Super Admin does not read raw patient data.

## Data rules that are easy to undo by accident

- `patients.phone_e164` is indexed and not unique.
- Patient merges set `merged_into_id` and `merged_at`. Merged rows stay.
- `audit_logs` is append-only. Actors are `doctor`, `ai`, `system`, `support`, `cli_admin`, or `super_admin`.
- `ai_runs` has no prompt or message text.
- Clinic `slug` is unique and used by the admin CLI (never patient PII).

Row Level Security is described in `packages/db/prisma/sql/tenant_rls.sql`. The production `shifo_admin` role is described in `packages/db/prisma/sql/admin_role.sql`. Those files are reference SQL. They are not applied by `docker compose`.
