export type FlagMap = Record<string, string | boolean>;

export function parseArgs(argv: string[]): {
  command: string | undefined;
  flags: FlagMap;
} {
  const [command, ...rest] = argv;
  const flags: FlagMap = {};
  for (let i = 0; i < rest.length; i += 1) {
    const token = rest[i];
    if (!token?.startsWith("--")) {
      throw new Error(`Unexpected argument: ${token ?? ""}`);
    }
    const key = token.slice(2);
    const next = rest[i + 1];
    if (next === undefined || next.startsWith("--")) {
      flags[key] = true;
      continue;
    }
    flags[key] = next;
    i += 1;
  }
  return { command, flags };
}

export function requireString(flags: FlagMap, key: string): string {
  const value = flags[key];
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(`Missing required flag --${key}`);
  }
  return value.trim();
}

export function optionalString(flags: FlagMap, key: string): string | undefined {
  const value = flags[key];
  if (value === undefined || typeof value !== "string") {
    return undefined;
  }
  const trimmed = value.trim();
  return trimmed === "" ? undefined : trimmed;
}

export function parseBooleanFlag(flags: FlagMap, key: string): boolean {
  const value = flags[key];
  if (value === true) {
    return true;
  }
  if (typeof value !== "string") {
    throw new Error(`Missing required flag --${key} (true|false)`);
  }
  const normalized = value.trim().toLowerCase();
  if (normalized === "true" || normalized === "1" || normalized === "yes") {
    return true;
  }
  if (normalized === "false" || normalized === "0" || normalized === "no") {
    return false;
  }
  throw new Error(`Invalid --${key}: expected true|false, got ${value}`);
}

export function parsePositiveInt(flags: FlagMap, key: string): number {
  const raw = requireString(flags, key);
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 0) {
    throw new Error(`Invalid --${key}: expected non-negative integer`);
  }
  return n;
}
