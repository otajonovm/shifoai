import { createParamDecorator, type ExecutionContext } from "@nestjs/common";
import type { ClinicRole } from "@shifoai/schemas";

export interface TenantContext {
  userId: string;
  clinicId: string;
  role: ClinicRole;
}

export const CurrentTenant = createParamDecorator(
  (_data: unknown, context: ExecutionContext): TenantContext => {
    const request = context.switchToHttp().getRequest<{ tenant?: TenantContext }>();
    const tenant = request.tenant;
    if (!tenant) {
      throw new Error("Tenant context is missing");
    }
    return tenant;
  },
);
