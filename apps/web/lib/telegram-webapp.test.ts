import { expect, it } from "vitest";
import { isTelegramWebApp } from "./telegram-webapp";

it("does not treat a server render as a Telegram Mini App", () => {
  expect(isTelegramWebApp()).toBe(false);
});
