# ShifoAI — UzCloud VPS deploy runbook

Production stack: **Caddy** (HTTPS) → `web` + `api` + `worker` + **PostgreSQL 18** + **Redis**.

## Prerequisites

- Ubuntu 22.04/24.04 VPS in Uzbekistan (UzCloud)
- Docker Engine + Compose plugin
- DNS `A`/`AAAA` for `SHIFO_DOMAIN` pointing at the VPS

## Bootstrap

```bash
sudo mkdir -p /opt/shifoai && sudo chown "$USER" /opt/shifoai
cd /opt/shifoai
git clone <your-repo-url> .
cp deploy/.env.prod.example deploy/.env.prod
# Fill DATABASE_URL, DIRECT_URL, JWT/crypto keys, DOCTOR_BOT_TOKEN, GEMINI_API_KEY, SHIFO_DOMAIN
```

Create secrets (never commit):

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))"
```

## First start

```bash
cd /opt/shifoai/deploy
docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --build
docker compose -f docker-compose.prod.yml exec api \
  pnpm --filter @shifoai/db migrate:deploy
# Optional demo data (disable on real clinics):
# docker compose -f docker-compose.prod.yml exec -e DIRECT_URL="$DIRECT_URL" api \
#   pnpm --filter @shifoai/db seed
```

Health:

- `https://$SHIFO_DOMAIN/health/live` — process up
- `https://$SHIFO_DOMAIN/health/ready` — Postgres + Redis OK

## Doctor bot

1. Create a Telegram bot → put token in `DOCTOR_BOT_TOKEN`
2. Optionally set `DOCTOR_BOT_USERNAME` and `DOCTOR_BOT_WEBHOOK_SECRET`
3. Point `API_PUBLIC_URL` and `WEB_APP_URL` at the public API and web origins
4. Register the webhook and Mini App menu button:

```bash
pnpm doctor-bot:setup
```

This calls Telegram `setWebhook` for `/webhooks/doctor-telegram` and `setChatMenuButton` for `${WEB_APP_URL}/tg`.

5. In the cabinet, open **Sozlamalar → Bildirishnomalar va AI** and tap **Telegram botni ulash**
6. Toggle `Yangi qabul` / `Shifokorga uzatish` / `103` and use **Test xabar yuborish**

Manual `chat_id` remains available as a fallback. Worker consumes BullMQ queue `doctor-notifications` with exponential backoff. Missing token/chat id marks deliveries `SKIPPED` (no crash).

## Backups

```bash
sudo chmod +x /opt/shifoai/deploy/backup-postgres.sh
# crontab -e
15 2 * * * /opt/shifoai/deploy/backup-postgres.sh >> /var/log/shifoai-backup.log 2>&1
```

Optional: set `BACKUP_AGE_RECIPIENT` or `BACKUP_GPG_RECIPIENT` in `.env.prod`. Retention default is **14 days**.

## Updates

```bash
cd /opt/shifoai
git pull
cd deploy
docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --build
docker compose -f docker-compose.prod.yml exec api pnpm --filter @shifoai/db migrate:deploy
```

## Web CSS / standalone note

`apps/web` builds with `output: "standalone"`. The Dockerfile **must** copy
`apps/web/.next/static` and `apps/web/public` next to the standalone `server.js`.
If those folders are missing, `/_next/static/*.css` fails and the UI renders as
raw unstyled HTML (Times New Roman, blue links). After deploy, confirm:

```bash
curl -sI "https://$SHIFO_DOMAIN/login" | head -5
# Extract a CSS href from HTML and expect HTTP 200:
curl -sI "https://$SHIFO_DOMAIN/_next/static/chunks/<hash>.css"
```

Locally prefer a clean restart after every `pnpm build` (`pkill` old `next-server`
then `pnpm --filter @shifoai/web start`) so HTML asset hashes stay in sync with
files on disk.

## Data residency (O'RQ-1125)

Keep `ai_runs` free of raw patient PII — IDs, provider, model, tokens, latency, estimated USD, status only.
