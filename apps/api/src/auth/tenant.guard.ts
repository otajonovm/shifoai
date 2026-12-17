import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import type { Request } from "express";
import { JwtService } from "./jwt.service.js";
import type { TenantContext } from "./current-tenant.decorator.js";

@Injectable()
export class TenantGuard implements CanActivate {
  constructor(private readonly jwt: JwtService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request & { tenant?: TenantContext }>();
    const header = request.headers.authorization;
    if (!header?.startsWith("Bearer ")) {
      throw new UnauthorizedException();
    }
    const token = header.slice("Bearer ".length).trim();
    if (!token) {
      throw new UnauthorizedException();
    }
    try {
      const claims = await this.jwt.verifyTenantAccess(token);
      request.tenant = {
        userId: claims.sub,
        clinicId: claims.clinic_id,
        role: claims.role,
      };
      return true;
    } catch {
      throw new UnauthorizedException();
    }
  }
}
