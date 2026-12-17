import { expect, it } from "vitest";
import { DraftsService } from "./drafts.service.js";

it("scopes a draft lookup to a clinic id", () => {
  expect(new DraftsService().scope("clinic01")).toBe("clinic01");
});
