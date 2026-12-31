import { readFileSync } from "node:fs";
import { extname } from "node:path";
import { z } from "zod";

const PHONE_RE = /^\+[1-9]\d{7,14}$/;

export const pilotClinicRowSchema = z
  .object({
    slug: z.string().min(3).max(64),
    name: z.string().min(2).max(120),
    doctorName: z.string().min(2).max(120),
    email: z.string().email().optional(),
    phone: z.string().regex(PHONE_RE).optional(),
  })
  .refine((row) => Boolean(row.email || row.phone), {
    message: "email or phone is required",
  });

export type PilotClinicRow = z.infer<typeof pilotClinicRowSchema>;

function parseCsv(text: string): Array<Record<string, string>> {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith("#"));
  if (lines.length < 2) {
    throw new Error("CSV file must include a header and at least one clinic row");
  }
  const header = splitCsvLine(lines[0] ?? "").map((cell) => cell.trim());
  return lines.slice(1).map((line, index) => {
    const cells = splitCsvLine(line);
    const row: Record<string, string> = {};
    header.forEach((key, i) => {
      row[key] = (cells[i] ?? "").trim();
    });
    if (!row["slug"] && !row["name"]) {
      throw new Error(`CSV row ${index + 2} is empty`);
    }
    return row;
  });
}

function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = "";
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (quoted && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        quoted = !quoted;
      }
      continue;
    }
    if (ch === "," && !quoted) {
      cells.push(current);
      current = "";
      continue;
    }
    current += ch;
  }
  cells.push(current);
  return cells;
}

function normalizeRow(raw: Record<string, unknown>): PilotClinicRow {
  const email = typeof raw["email"] === "string" ? raw["email"].trim() : "";
  const phone = typeof raw["phone"] === "string" ? raw["phone"].trim() : "";
  const doctorName =
    (typeof raw["doctorName"] === "string" && raw["doctorName"].trim()) ||
    (typeof raw["ownerName"] === "string" && raw["ownerName"].trim()) ||
    (typeof raw["doctor"] === "string" && raw["doctor"].trim()) ||
    "";
  return pilotClinicRowSchema.parse({
    slug: String(raw["slug"] ?? "").trim().toLowerCase(),
    name: String(raw["name"] ?? raw["clinicName"] ?? "").trim(),
    doctorName,
    ...(email ? { email: email.toLowerCase() } : {}),
    ...(phone ? { phone } : {}),
  });
}

export function parsePilotClinicFile(filePath: string, contents?: string): PilotClinicRow[] {
  const text = contents ?? readFileSync(filePath, "utf8");
  const ext = extname(filePath).toLowerCase();
  let rows: Array<Record<string, unknown>>;
  if (ext === ".json") {
    const parsed = JSON.parse(text) as unknown;
    if (!Array.isArray(parsed)) {
      throw new Error("JSON file must be an array of clinic objects");
    }
    rows = parsed as Array<Record<string, unknown>>;
  } else if (ext === ".csv" || ext === "") {
    rows = parseCsv(text);
  } else {
    throw new Error("Pilot clinic file must be .csv or .json");
  }
  if (rows.length === 0) {
    throw new Error("Pilot clinic file has no rows");
  }
  return rows.map((row, index) => {
    try {
      return normalizeRow(row);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`Row ${index + 1}: ${message}`);
    }
  });
}
