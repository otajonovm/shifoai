import { defineConfig } from "vitest/config";
import { vitestNode } from "@shifoai/config/vitest/preset.mjs";

export default defineConfig({
  test: {
    ...vitestNode.test,
    include: ["lib/**/*.test.ts", "components/**/*.test.ts"],
  },
});
