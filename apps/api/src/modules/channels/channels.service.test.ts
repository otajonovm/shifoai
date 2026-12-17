import { expect, it } from "vitest";
import { ChannelsService } from "./channels.service.js";

it("exposes channel capabilities", () => {
  expect(new ChannelsService().capabilities().buttons).toBe(true);
});
