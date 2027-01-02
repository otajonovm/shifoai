import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { FEATURE_DISABLED_MESSAGE, type FeatureKey } from "@shifoai/schemas";
import type { TenantContext } from "../auth/current-tenant.decorator.js";
import { REQUIRE_FEATURE_KEY } from "./require-feature.decorator.js";
import { FeaturesService } from "./features.service.js";

@Injectable()
export class FeatureGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly features: FeaturesService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const key = this.reflector.getAllAndOverride<FeatureKey | undefined>(REQUIRE_FEATURE_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!key) {
      return true;
    }
    const request = context.switchToHttp().getRequest<{ tenant?: TenantContext }>();
    const clinicId = request.tenant?.clinicId;
    if (!clinicId) {
      throw new ForbiddenException(FEATURE_DISABLED_MESSAGE);
    }
    await this.features.assertEnabled(clinicId, key);
    return true;
  }
}
