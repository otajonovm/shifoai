import type { Prisma, PrismaClient } from "./generated/prisma/client.js";
import { assertClinicId } from "./clinic-id.js";

export type ClinicTransaction = Prisma.TransactionClient;

export async function withClinic<T>(
  prisma: PrismaClient,
  clinicId: string,
  run: (tx: ClinicTransaction) => Promise<T>,
): Promise<T> {
  const scopedClinicId = assertClinicId(clinicId);
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.current_clinic_id', ${scopedClinicId}, true)`;
    return run(tx);
  });
}
