# ShifoAI feature audit

## Architecture

- Monorepo: Turborepo + pnpm, strict TypeScript.
- API: NestJS; shared DTO/validation: Zod in `@shifoai/schemas`; database: Prisma 7/PostgreSQL.
- Web: Next.js App Router using existing UI and API client packages.
- Worker: Redis/BullMQ outbound and scheduled jobs.
- Channels: Telegram doctor bot, Telegram Business and Instagram adapters already exist.
- AI: Gemini structured JSON, masking utilities, appointment tools and doctor bot command pipeline already exist.
- Tenancy: `withClinic()` plus PostgreSQL RLS and `TenantGuard`.

## Existing business capabilities

- Clinic, users, patients, services, working hours and appointments.
- Appointment create/update/status/checkout/debt settlement.
- RLS tenant isolation and append-only audit logs.
- Telegram Mini App and doctor bot linking.
- Telegram voice/text command parsing and short-lived confirmation tokens.
- Telegram and Instagram channel integrations.
- AI style profile and doctor notification digests.
- Reports for revenue and debts.

## Branch audit

The current branch is based on `origin/main` (`d4cad7c`). Relevant remote branches were compared:

- `origin/cursor/doctor-bot-voice-commands-7d4d` is already represented in current main history (`f026d5e`) and must not be merged separately.
- `origin/cursor/solo-doctor-daily-suite-c6ea` is already represented in current main history (`d4cad7c`) and must not be merged separately.
- No merge or branch reset was performed.

## Integration gaps

- No Recall task/rule/contact-consent model.
- No waitlist, slot offer, appointment hold or booking log model.
- No atomic offer acceptance implementation.
- No doctor-bot action history model.
- Existing doctor bot intents cover scheduling and financial reads/writes but do not expose Recall or waitlist intents.
- Existing notifications use Redis queues; no durable Recall/offer scheduler is defined.

## Risks

- Patient PII must never be included in logs or AI run records.
- Mutating Voice Actions require the existing pending-action store and inline confirmation.
- Slot booking must retain the existing clinic advisory lock and add transaction-level hold/offer checks.
- Shared family phone numbers are supported; patient lookup must not assume uniqueness.
- External Telegram/Instagram delivery failures must not mutate Recall or booking state before successful delivery.

## Implementation plan

1. Add tenant-owned Recall, waitlist, offer, hold and action-history models plus migrations.
2. Add Zod contracts and NestJS services/controllers.
3. Reuse existing appointment overlap and overlap-lock logic through a shared smart-calendar booking service.
4. Extend doctor-bot intents and confirmable payloads for Recall, waitlist and action-history reads.
5. Add Recall/waitlist UI pages and navigation.
6. Add Vitest unit and concurrency-invariant tests.
7. Document credentials, real integration status and remaining deployment work.

## Implementation status

### Added database

- Recall rules, tasks and audit logs.
- Patient recall/smart-calendar contact preferences.
- Waitlist entries, slot offers, appointment holds and booking logs.
- Voice action history.
- Tenant RLS policies and clinic indexes.
- Clinic advisory locks and active-hold overlap checks. GiST exclusion is not part of the applied migrations.

### Added backend

- Tenant-scoped Recall list/create/preview/update/settings/preferences/statistics APIs.
- Tenant-scoped waitlist create/list/status, slot offer create/list, atomic offer acceptance and statistics APIs.
- Advisory clinic lock, offer expiry, active appointment re-check and hold release logic.
- Recall dedupe key and consent enforcement.
- Existing doctor-bot command pipeline extended with Recall, waitlist and action-history read intents.

### Added web

- Combined Recall & Smart Calendar navigation page with loading, empty and error behavior.

### Remaining integration work

- Telegram/Instagram patient delivery remains a real-credential integration: the adapter must be configured and live-send tested.
- Public offer acceptance now exists with clinicId plus a high-entropy one-time token, but the patient-facing link UI and live channel send are not yet deployed.
- The reminders worker expires offers and moves due Recall tasks to approval, but clinic-specific repeat scheduling must be attached to Redis/BullMQ for each clinic.
- Production real-voice and provider credential tests require `GEMINI_API_KEY`, doctor bot token and active webhook configuration.
- Node/pnpm dependencies are now installed locally; Prisma, workspace build and local Vitest suites pass.
- Railway production deployment is linked to the `shifoai` project in `production`.
- API, web, worker, PostgreSQL and Redis are online.
- The Recall/Waitlist migration was corrected after PostgreSQL reported an immutable-index-expression failure and was applied successfully through a Railway PostgreSQL tunnel.
- API readiness reports database and Redis healthy.
- The authenticated Recall endpoint is live and requires a tenant JWT.
- Automatic Recall generation covers no-show, cancelled reschedule and 180-day absence candidates.
- Recall live-send supports Telegram Business only when consent and a linked patient channel exist.
- Public slot-offer accept and decline endpoints and patient offer page are live.
