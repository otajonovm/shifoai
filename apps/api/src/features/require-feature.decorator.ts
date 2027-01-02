import { SetMetadata } from "@nestjs/common";
import type { FeatureKey } from "@shifoai/schemas";

export const REQUIRE_FEATURE_KEY = "requireFeature";

export const RequireFeature = (key: FeatureKey) => SetMetadata(REQUIRE_FEATURE_KEY, key);
