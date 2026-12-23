import { config } from "dotenv";
import { createHash, randomBytes } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { createPrismaClient } from "./client.js";
import { withClinic } from "./tenant.js";

config({
  path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../.env"),
});

const appUrl = process.env["DATABASE_URL"];
const ownerUrl = process.env["DIRECT_URL"] ?? process.env["DATABASE_URL"];
const suite = appUrl && ownerUrl ? describe : describe.skip;

const CLINIC_ID = "clinic01nur";
const USER_ID = "user01aziz";
const TG_USER_ID = 9_001_223_001n;
const TG_CHAT_ID = 9_001_223_002n;

function hashToken(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

suite("consume_tg_link_token", () => {
  const owner = createPrismaClient(ownerUrl!);
  const app = createPrismaClient(appUrl!);

  afterAll(async () => {
    await withClinic(owner, CLINIC_ID, async (tx) => {
      await tx.telegramLinkToken.deleteMany({
        where: { userId: USER_ID, clinicId: CLINIC_ID },
      });
      await tx.user.updateMany({
        where: { id: USER_ID, clinicId: CLINIC_ID },
        data: { telegramUserId: null, telegramChatId: null },
      });
    });
    await owner.$disconnect();
    await app.$disconnect();
  });

  it("consumes a valid link token without an ambiguous clinic_id error", async () => {
    const raw = `link_${randomBytes(16).toString("hex")}`;
    const tokenHash = hashToken(raw);

    await withClinic(owner, CLINIC_ID, async (tx) => {
      await tx.user.update({
        where: { id: USER_ID },
        data: { telegramUserId: null, telegramChatId: null },
      });
      await tx.telegramLinkToken.create({
        data: {
          clinicId: CLINIC_ID,
          userId: USER_ID,
          tokenHash,
          expiresAt: new Date(Date.now() + 10 * 60 * 1000),
        },
      });
    });

    const rows = await app.$queryRaw<
      Array<{ clinic_id: string; user_id: string; clinic_name: string }>
    >`
      SELECT * FROM consume_tg_link_token(
        ${tokenHash},
        ${TG_USER_ID},
        ${TG_CHAT_ID}
      )
    `;

    expect(rows).toHaveLength(1);
    expect(rows[0]?.clinic_id).toBe(CLINIC_ID);
    expect(rows[0]?.user_id).toBe(USER_ID);
    expect(rows[0]?.clinic_name.length).toBeGreaterThan(0);

    const linked = await withClinic(owner, CLINIC_ID, async (tx) =>
      tx.user.findFirst({
        where: { id: USER_ID, clinicId: CLINIC_ID },
        select: { telegramUserId: true, telegramChatId: true },
      }),
    );
    expect(linked?.telegramUserId).toBe(TG_USER_ID);
    expect(linked?.telegramChatId).toBe(TG_CHAT_ID);
  });
});
