import { ForbiddenException, Inject, Injectable } from "@nestjs/common";
import {
  invalidateClinicFeatureCache,
  isFeatureEnabled,
  readClinicFeaturePlan,
  withClinic,
  type PrismaClient,
} from "@shifoai/db";
import {
  FEATURE_BY_KEY,
  FEATURE_DISABLED_MESSAGE,
  FEATURES,
  featureTariffDefault,
  resolveFeatureEnabled,
  type ClinicFeaturesResponse,
  type ClinicPlan,
  type FeatureKey,
} from "@shifoai/schemas";
import { PRISMA } from "../common/prisma.module.js";

@Injectable()
export class FeaturesService {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  async isEnabled(clinicId: string, key: FeatureKey): Promise<boolean> {
    return isFeatureEnabled(this.prisma, clinicId, key, (plan) =>
      featureTariffDefault(key, plan as ClinicPlan),
    );
  }

  async assertEnabled(clinicId: string, key: FeatureKey): Promise<void> {
    if (!(await this.isEnabled(clinicId, key))) {
      throw new ForbiddenException(FEATURE_DISABLED_MESSAGE);
    }
  }

  async listForClinic(clinicId: string): Promise<ClinicFeaturesResponse> {
    const state = await readClinicFeaturePlan(this.prisma, clinicId);
    const plan = (state.plan === "start" || state.plan === "pro" ? state.plan : "trial") as ClinicPlan;
    return {
      plan,
      features: FEATURES.map((feature) => {
        const override = state.overrides[feature.key];
        const tariffDefault = featureTariffDefault(feature.key, plan);
        return {
          key: feature.key,
          label: feature.label,
          description: feature.description,
          enabled: resolveFeatureEnabled(feature.key, plan, override),
          source: override === undefined ? "tariff" : "override",
          tariffDefault,
        };
      }),
    };
  }

  async setOverride(
    clinicId: string,
    key: FeatureKey,
    enabled: boolean,
    updatedBy: string,
  ): Promise<{ previous: boolean; next: boolean }> {
    const before = await this.listForClinic(clinicId);
    const previous = before.features.find((row) => row.key === key)?.enabled ?? false;
    await withClinic(this.prisma, clinicId, async (tx) => {
      await tx.clinicFeature.upsert({
        where: { clinicId_featureKey: { clinicId, featureKey: key } },
        create: { clinicId, featureKey: key, enabled, updatedBy },
        update: { enabled, updatedBy },
      });
    });
    invalidateClinicFeatureCache(clinicId);
    return { previous, next: enabled };
  }

  async resetOverride(
    clinicId: string,
    key: FeatureKey,
  ): Promise<{ previous: boolean; next: boolean }> {
    const before = await this.listForClinic(clinicId);
    const previous = before.features.find((row) => row.key === key)?.enabled ?? false;
    await withClinic(this.prisma, clinicId, async (tx) => {
      await tx.clinicFeature.deleteMany({ where: { clinicId, featureKey: key } });
    });
    invalidateClinicFeatureCache(clinicId);
    const after = await this.listForClinic(clinicId);
    const next = after.features.find((row) => row.key === key)?.enabled ?? FEATURE_BY_KEY[key].defaults.trial;
    return { previous, next };
  }
}
