import { config } from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPrismaClient, withClinic } from "@shifoai/db";
import { TelegramBusinessAdapter } from "@shifoai/channels";
import { detectEmergency, maskPii } from "@shifoai/ai";

config({
  path: path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../../../../../.env",
  ),
});

const appUrl = process.env["DATABASE_URL"];
const ownerUrl = process.env["DIRECT_URL"] ?? process.env["DATABASE_URL"];
const suite = appUrl && ownerUrl ? describe : describe.skip;

const CLINIC_A = "clinic01nur";
const CLINIC_B = "clinic02rls";

suite("conversations RLS + telegram idempotency helpers", () => {
  const owner = createPrismaClient(ownerUrl!);
  const app = createPrismaClient(appUrl!);

  beforeAll(async () => {
    await withClinic(owner, CLINIC_B, async (tx) => {
      await tx.clinic.upsert({
        where: { id: CLINIC_B },
        create: {
          id: CLINIC_B,
          slug: "rls-clinic-b",
          name: "RLS Clinic B",
          doctorName: "Dr. B",
          phoneE164: "+998901111111",
          address: "Toshkent",
          slotBufferMinutes: 5,
          timezone: "Asia/Tashkent",
        },
        update: { slug: "rls-clinic-b", name: "RLS Clinic B" },
      });
      await tx.message.deleteMany({ where: { clinicId: CLINIC_B } });
      await tx.conversation.deleteMany({ where: { clinicId: CLINIC_B } });
      await tx.conversation.create({
        data: {
          id: "conv_rls_b",
          clinicId: CLINIC_B,
          channel: "demo",
          externalChatId: "secret-b",
          status: "handed_off",
          handoffReason: "secret",
          lastMessageAt: new Date(),
        },
      });
      await tx.message.create({
        data: {
          id: "msg_rls_b",
          clinicId: CLINIC_B,
          conversationId: "conv_rls_b",
          direction: "inbound",
          senderType: "patient",
          body: "Clinic B secret chat",
          externalMessageId: "ext_rls_b",
        },
      });
    });
  });

  afterAll(async () => {
    await withClinic(owner, CLINIC_B, async (tx) => {
      await tx.message.deleteMany({ where: { clinicId: CLINIC_B } });
      await tx.conversation.deleteMany({ where: { clinicId: CLINIC_B } });
      await tx.clinic.delete({ where: { id: CLINIC_B } }).catch(() => undefined);
    });
    await owner.$disconnect();
    await app.$disconnect();
  });

  it("blocks Clinic A from reading Clinic B conversations/messages", async () => {
    const leakedConv = await withClinic(app, CLINIC_A, async (tx) =>
      tx.conversation.findMany({ where: { id: "conv_rls_b" } }),
    );
    const leakedMsg = await withClinic(app, CLINIC_A, async (tx) =>
      tx.message.findMany({ where: { id: "msg_rls_b" } }),
    );
    expect(leakedConv).toEqual([]);
    expect(leakedMsg).toEqual([]);
  });

  it("parses telegram business webhook idempotently by external message id", async () => {
    const adapter = new TelegramBusinessAdapter("token", "sec");
    const event = adapter.parseWebhook({
      business_message: {
        message_id: 99,
        date: 1_700_000_100,
        text: "Salom",
        from: { id: 5, first_name: "A" },
        chat: { id: 5 },
        business_connection_id: "bc",
      },
    });
    expect(event.kind).toBe("business_message");
    if (event.kind === "business_message") {
      expect(event.inbound.externalMessageId).toBe("99");
    }
    expect(detectEmergency("Yuz shishib nafas olish qiyin").isEmergency).toBe(true);
    expect(maskPii("+998901112233").masked).toContain("[PHONE_1]");
  });
});
