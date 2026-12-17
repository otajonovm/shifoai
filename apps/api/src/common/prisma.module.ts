import { Global, Module } from "@nestjs/common";
import { createPrismaClient, type PrismaClient } from "@shifoai/db";

export const PRISMA = Symbol("PRISMA");

function databaseUrl(): string {
  const value = process.env["DATABASE_URL"];
  if (!value) {
    throw new Error("DATABASE_URL is required");
  }
  return value;
}

@Global()
@Module({
  providers: [
    {
      provide: PRISMA,
      useFactory: (): PrismaClient => createPrismaClient(databaseUrl()),
    },
  ],
  exports: [PRISMA],
})
export class PrismaModule {}
