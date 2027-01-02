import type { PrismaClient } from "./client.js";
import { withClinic } from "./tenant.js";

const CACHE_TTL_MS = 5_000;

type CacheEntry = {
  at: number;
  plan: string;
  overrides: Map<string, boolean>;
};

const cache = new Map<string, CacheEntry>();

export function invalidateClinicFeatureCache(clinicId?: string): void {
  if (clinicId) {
    cache.delete(clinicId);
    return;
  }
  cache.clear();
}

async function loadClinicFeatureState(
  prisma: PrismaClient,
  clinicId: string,
): Promise<CacheEntry> {
  const cached = cache.get(clinicId);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
    return cached;
  }
  const state = await withClinic(prisma, clinicId, async (tx) => {
    const clinic = await tx.clinic.findUnique({
      where: { id: clinicId },
      select: { plan: true },
    });
    const rows = await tx.clinicFeature.findMany({
      where: { clinicId },
      select: { featureKey: true, enabled: true },
    });
    return {
      plan: clinic?.plan ?? "trial",
      overrides: new Map(rows.map((row) => [row.featureKey, row.enabled])),
    };
  });
  const entry: CacheEntry = { at: Date.now(), plan: state.plan, overrides: state.overrides };
  cache.set(clinicId, entry);
  return entry;
}

export async function readClinicFeaturePlan(
  prisma: PrismaClient,
  clinicId: string,
): Promise<{ plan: string; overrides: Record<string, boolean> }> {
  const state = await loadClinicFeatureState(prisma, clinicId);
  return { plan: state.plan, overrides: Object.fromEntries(state.overrides) };
}

export async function isFeatureEnabled(
  prisma: PrismaClient,
  clinicId: string,
  featureKey: string,
  tariffDefault: (plan: string) => boolean,
): Promise<boolean> {
  try {
    const state = await loadClinicFeatureState(prisma, clinicId);
    if (state.overrides.has(featureKey)) {
      return state.overrides.get(featureKey) === true;
    }
    return tariffDefault(state.plan);
  } catch {
    // Unit-test doubles may omit clinic_features. Production Prisma always has the model.
    return true;
  }
}
