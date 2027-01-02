# ShifoAI engineering rules

These rules are non-negotiable. Read them before changing auth, data, or module boundaries.

## Language and tooling

- TypeScript is `strict`. Do not weaken it to land a change.
- Validate inputs and shared DTOs with Zod in `@shifoai/schemas`. Do not add `class-validator` or `class-transformer`.
- Test with Vitest. Do not add Jest.
- Shared tsconfig, ESLint, and Vitest presets live in `@shifoai/config`.
- Keep pull requests small and limited to one concern.

## Tenancy

- `User.clinicId` is required. Clinic users only. Platform operators are `PlatformAdmin` rows and never share the `users` table.
- Tenant queries run inside `withClinic()`, which sets `set_config('app.current_clinic_id', clinicId, true)` for the transaction. Row Level Security policies must read that setting. `TenantGuard` and `@CurrentTenant()` establish the same clinic scope for HTTP handlers.
- Do not bypass RLS with a table owner or `BYPASSRLS` role in application code.

## Auth

- Tenant JWT (`aud: "tenant"`): `{ sub, clinic_id, role, amr: "password" | "tg" | "google" | "telegram_login", aud: "tenant" }`. `clinic_id` is a non-empty string. `role` is a clinic role (`OWNER` by default), never `SUPER_ADMIN`.
- Admin JWT (`aud: "admin"`): `{ sub, role: "SUPER_ADMIN", amr: "password_totp", aud: "admin" }`. No `clinic_id`.
- Access tokens last 15 minutes. Web refresh tokens are opaque, stored only as hashes, and rotate with `familyId` plus `replacedById`. Reuse of a rotated or revoked token revokes the whole family. The refresh cookie is `httpOnly`, `Secure`, and `SameSite=Strict`.
- Mini App `initData` is verified on the server: HMAC-SHA256 with key `"WebAppData"` and message the bot token, then HMAC-SHA256 of the data-check-string. `auth_date` must be within 1 hour. `user.id` must match `users.telegramUserId`. A mismatch is HTTP 403. Mini App sessions get a 15-minute tenant JWT with `amr: "tg"` and no refresh token.
- Passwords are hashed with argon2id. TOTP secrets are stored as AES-256-GCM envelopes from `@shifoai/crypto`. Recovery codes are stored only as hashes.
- Telegram account linking uses a one-time `TelegramLinkToken`. Persist `tokenHash`, not the raw token.
- Google and Telegram web sign-in never create users. Unknown identities get `Bu akkaunt ShifoAI’ga ulanmagan. Administrator bilan bog‘laning.` Google auto-link is allowed only on an exact verified email match to an existing active user with no `google_sub`. Admin `/admin` stays password + TOTP.

## Super admin data access

- Super Admin reads clinic metadata, feature flags, AI limits, the AI kill switch, and aggregate `ai_runs` statistics. Super Admin does not read raw patient PII or chats.
- Support actions are written to `audit_logs` with actor `support`.
- Production admin database access uses a separate `shifo_admin` PostgreSQL role with `NOBYPASSRLS`. `REVOKE ALL` on `patients`, `conversations`, `messages`, `appointments`, `drafts`, and `import_rows`. Metrics and support actions go through `SECURITY DEFINER` views or functions. The reference SQL is `packages/db/prisma/sql/admin_role.sql`.

## Clinical data

- `Patient.phoneE164` is indexed and must not be unique. Do not add a unique constraint on `(clinicId, phoneE164)`. Family members often share one phone number.
- Merges are soft: `mergedIntoId` and `mergedAt`. Do not hard-delete merged patients.
- `AuditLog` is append-only. Actor type is `doctor | ai | system | support`. No updates and no deletes.
- `ai_runs` stores counts and cost only. Do not add prompt, transcript, or message columns.

## Module boundaries

- Domain modules `patients`, `appointments`, and `drafts` do not import `channels`, `ai`, or `notifications`. `pnpm depcheck` enforces this.
- `apps/web`, including `/tg` and `/admin`, imports workspace code only from `@shifoai/api-client`, `@shifoai/schemas`, and `@shifoai/ui`.
- Apps do not import each other. Notifications go through the channel-agnostic `NotificationChannel` interface. Patient channels go through `ChannelAdapter`.

## Privacy

- Do not put patient names, phones, message bodies, tokens, `initData`, or secrets in logs, URLs, error messages, or AI run records.
- Mask PII before any text is sent to an LLM or speech provider.
- Encryption keys and bot tokens stay in the environment. Never commit them.
