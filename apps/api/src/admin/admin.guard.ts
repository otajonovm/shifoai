import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import type { Request } from "express";
import { JwtService } from "../auth/jwt.service.js";
import type { AdminContext } from "./current-admin.decorator.js";

@Injectable()
export class AdminGuard implements CanActivate {
  constructor(private readonly jwt: JwtService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request & { admin?: AdminContext }>();
    const header = request.headers.authorization;
    if (!header?.startsWith("Bearer ")) {
      throw new UnauthorizedException();
    }
    const token = header.slice("Bearer ".length).trim();
    if (!token) {
      throw new UnauthorizedException();
    }
    try {
      const claims = await this.jwt.verifyAdminAccess(token);
      request.admin = { adminId: claims.sub };
      return true;
    } catch {
      throw new UnauthorizedException();
    }
  }
}
