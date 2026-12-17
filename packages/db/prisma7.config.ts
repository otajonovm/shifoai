import "dotenv/config";
import { defineConfig } from "prisma/config";

const localOwnerUrl = "postgresql://shifo:shifo@localhost:5432/shifoai";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    // Migrations and introspection use the owner/DIRECT_URL role.
    url: process.env["DIRECT_URL"] ?? process.env["DATABASE_URL"] ?? localOwnerUrl,
  },
});
