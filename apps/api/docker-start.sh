#!/bin/sh
set -eu

ROOT=$(CDPATH= cd -- "$(dirname "$0")/../.." && pwd)
cd "$ROOT"
echo MIGRATE_START
(
  cd packages/db
  node node_modules/prisma/build/index.js migrate deploy --config prisma7.config.ts
)
echo MIGRATE_OK
exec node apps/api/dist/main.js
