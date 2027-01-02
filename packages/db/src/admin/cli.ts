import { config } from "dotenv";
import { resolve } from "node:path";
import {
  optionalString,
  parseArgs,
  parseBooleanFlag,
  parsePositiveInt,
  requireString,
} from "./args.js";
import {
  createAdminPrisma,
  createClinic,
  createClinicsFromFile,
  createSuperAdmin,
  linkTelegram,
  listClinics,
  setLimits,
  toggleAi,
  unlockUser,
} from "./commands.js";

config({ path: resolve(process.cwd(), "../../.env") });

const USAGE = `ShifoAI admin CLI (pilot ops)

Usage:
  pnpm admin create-clinic --slug <slug> --name "<Clinic Name>" \\
    [--owner-email <email>] [--owner-name "<Dr. Name>"] [--phone "<+998...>"] [--password-env <ENV_VAR>]
  pnpm admin create-clinics --file <clinics.csv|clinics.json> --out <passwords.csv>
  pnpm admin list-clinics
  pnpm admin toggle-ai --slug <slug> --enabled true|false
  pnpm admin set-limits --slug <slug> --daily-ai-limit <number>
  pnpm admin unlock-user --email <email>
  pnpm admin link-telegram --slug <slug> [--doctor-chat-id <id>] \\
    [--business-connection-id <id>] [--bot-username <name>]
  pnpm admin create-super-admin --email <email> --password-env SUPER_ADMIN_PASSWORD [--name "<Full Name>"]

Privacy: never prints patient PII or chat message bodies (O'RQ-1125).
Mutating commands write AuditLog with actorType=cli_admin.
`;

export async function runAdminCli(
  argv: string[],
  io: { log: (line: string) => void; error: (line: string) => void } = {
    log: (line) => console.log(line),
    error: (line) => console.error(line),
  },
): Promise<number> {
  const cleaned = argv.filter((token) => token !== "--");
  const { command, flags } = parseArgs(cleaned);
  if (!command || command === "help" || flags["help"]) {
    io.log(USAGE.trim());
    return command ? 0 : 1;
  }

  const prisma = createAdminPrisma();
  try {
    let lines: string[] = [];
    switch (command) {
      case "create-clinic": {
        const result = await createClinic(prisma, {
          slug: requireString(flags, "slug"),
          name: requireString(flags, "name"),
          ownerEmail: optionalString(flags, "owner-email"),
          ownerName: optionalString(flags, "owner-name"),
          phone: optionalString(flags, "phone"),
          passwordEnv: optionalString(flags, "password-env"),
        });
        lines = result.lines;
        break;
      }
      case "create-clinics": {
        lines = await createClinicsFromFile(prisma, {
          file: requireString(flags, "file"),
          out: requireString(flags, "out"),
        });
        break;
      }
      case "list-clinics": {
        lines = await listClinics(prisma);
        break;
      }
      case "toggle-ai": {
        lines = await toggleAi(
          prisma,
          requireString(flags, "slug"),
          parseBooleanFlag(flags, "enabled"),
        );
        break;
      }
      case "set-limits": {
        lines = await setLimits(
          prisma,
          requireString(flags, "slug"),
          parsePositiveInt(flags, "daily-ai-limit"),
        );
        break;
      }
      case "unlock-user": {
        lines = await unlockUser(prisma, requireString(flags, "email"));
        break;
      }
      case "create-super-admin": {
        lines = await createSuperAdmin(prisma, {
          email: requireString(flags, "email"),
          passwordEnv: requireString(flags, "password-env"),
          fullName: optionalString(flags, "name"),
        });
        break;
      }
      case "link-telegram": {
        lines = await linkTelegram(prisma, {
          slug: requireString(flags, "slug"),
          doctorChatId: optionalString(flags, "doctor-chat-id"),
          businessConnectionId: optionalString(flags, "business-connection-id"),
          botUsername: optionalString(flags, "bot-username"),
        });
        break;
      }
      default:
        io.error(`Unknown command: ${command}`);
        io.log(USAGE.trim());
        return 1;
    }

    for (const line of lines) {
      io.log(line);
    }
    return 0;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    io.error(message);
    return 1;
  } finally {
    await prisma.$disconnect();
  }
}

async function main(): Promise<void> {
  const code = await runAdminCli(process.argv.slice(2));
  process.exitCode = code;
}

const entry = process.argv[1] ?? "";
const isDirect = /admin\/cli\.(ts|js|mjs|cjs)$/.test(entry);

if (isDirect) {
  void main();
}
