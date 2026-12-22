import {
  decryptString,
  parseEnvelope,
} from "@shifoai/crypto";
import { sendInstagramTextMessage } from "@shifoai/channels";
import { withClinic, type PrismaClient } from "@shifoai/db";

export interface InstagramOutboundJob {
  clinicId: string;
  recipientId: string;
  text: string;
}

function readKey(env: NodeJS.ProcessEnv = process.env): Uint8Array | null {
  const raw = env["DATA_ENCRYPTION_KEY"]?.trim();
  if (!raw) return null;
  const key = Buffer.from(raw, "base64");
  return key.byteLength === 32 ? key : null;
}

export async function sendClinicInstagramText(
  prisma: PrismaClient,
  job: InstagramOutboundJob,
  fetchFn: typeof fetch = fetch,
): Promise<{ externalMessageId: string } | null> {
  const key = readKey();
  if (!key) return null;
  const token = await withClinic(prisma, job.clinicId, async (tx) => {
    const row = await tx.instagramConnection.findUnique({ where: { clinicId: job.clinicId } });
    if (!row?.accessTokenEnc || row.status !== "connected") return null;
    try {
      return decryptString(parseEnvelope(row.accessTokenEnc), key);
    } catch {
      return null;
    }
  });
  if (!token) return null;
  return sendInstagramTextMessage(fetchFn, {
    accessToken: token,
    recipientId: job.recipientId,
    text: job.text,
  });
}
