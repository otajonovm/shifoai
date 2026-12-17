import { describe, expect, it } from "vitest";
import { parseArgs, parseBooleanFlag, requireString } from "./args.js";

describe("admin args", () => {
  it("parses command and flags", () => {
    const { command, flags } = parseArgs([
      "toggle-ai",
      "--slug",
      "nur-dental",
      "--enabled",
      "false",
    ]);
    expect(command).toBe("toggle-ai");
    expect(requireString(flags, "slug")).toBe("nur-dental");
    expect(parseBooleanFlag(flags, "enabled")).toBe(false);
  });
});
