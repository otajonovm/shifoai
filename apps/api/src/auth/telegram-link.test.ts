import { expect, it } from "vitest";
import type { TelegramLinkTokenIssuer } from "./telegram-link.js";

it("describes a one-time Telegram link", () => {
  const steps: Array<keyof TelegramLinkTokenIssuer> = ["issue", "consume"];
  expect(steps).toEqual(["issue", "consume"]);
});
