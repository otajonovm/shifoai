/**
 * Root entry for `pnpm admin <command>`.
 * Implementation lives in packages/db (Prisma + argon2 + Redis lockout clear).
 */
import { runAdminCli } from "../packages/db/src/admin/cli.ts";

void runAdminCli(process.argv.slice(2)).then((code) => {
  process.exit(code);
});
