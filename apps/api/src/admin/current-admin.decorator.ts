import { createParamDecorator, type ExecutionContext } from "@nestjs/common";

export interface AdminContext {
  adminId: string;
}

export const CurrentAdmin = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AdminContext => {
    const request = context.switchToHttp().getRequest<{ admin?: AdminContext }>();
    const admin = request.admin;
    if (!admin) {
      throw new Error("Admin context is missing");
    }
    return admin;
  },
);
