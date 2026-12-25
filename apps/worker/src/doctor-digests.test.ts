import { describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@shifoai/db";
import { claimDigestDelivery, runDueDigests, type DigestTarget } from "./doctor-digests.js";

function createPrisma() {
  const claimed = new Set<string>();
  const tx = {
    $executeRaw: vi.fn(async () => 1),
    digestDelivery: {
      create: vi.fn(async ({ data }: { data: Record<string, string> }) => {
        const key = `${data.clinicId}:${data.userId}:${data.digestType}:${data.tashkentDate}`;
        if (claimed.has(key)) {
          const error = new Error("unique") as Error & { code: string };
          error.code = "P2002";
          throw error;
        }
        claimed.add(key);
        return data;
      }),
      updateMany: vi.fn(async () => ({ count: 1 })),
    },
    appointment: {
      findMany: vi.fn(async () => []),
      count: vi.fn(async () => 0),
    },
  };
  return {
    $transaction: vi.fn(async (run: (client: typeof tx) => Promise<unknown>) => run(tx)),
    __claimed: claimed,
  } as unknown as PrismaClient & { __claimed: Set<string> };
}

const target: DigestTarget = {
  clinic_id: "clinic01nur",
  user_id: "user01aziz",
  telegram_chat_id: 4242n,
  notify_morning_digest: true,
  notify_evening_digest: true,
  morning_digest_time: "08:30",
  evening_digest_time: "20:30",
};

describe("digest idempotency", () => {
  it("claims a digest once per clinic, user, type, and Tashkent date", async () => {
    const prisma = createPrisma();
    const first = await claimDigestDelivery(prisma, {
      clinicId: "clinic01nur",
      userId: "user01aziz",
      digestType: "morning",
      tashkentDate: "2026-12-25",
    });
    const second = await claimDigestDelivery(prisma, {
      clinicId: "clinic01nur",
      userId: "user01aziz",
      digestType: "morning",
      tashkentDate: "2026-12-25",
    });
    expect(first).toBe(true);
    expect(second).toBe(false);
  });

  it("does not send a second morning digest after a worker restart", async () => {
    const prisma = createPrisma();
    const send = vi.fn(async (_params: { text: string }) => ({ status: "sent" as const }));
    const now = new Date("2026-12-25T03:30:00.000Z"); // 08:30 Tashkent
    const first = await runDueDigests({
      prisma,
      token: "token",
      targets: [target],
      now,
      send,
    });
    const second = await runDueDigests({
      prisma,
      token: "token",
      targets: [target],
      now,
      send,
    });
    expect(first.sent).toBe(1);
    expect(second.duplicate).toBe(1);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0]?.[0]?.text).toContain("qabullar yozilmagan");
  });
});
