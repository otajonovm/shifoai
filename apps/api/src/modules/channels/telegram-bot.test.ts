import { expect, it } from "vitest";
import { readBusinessSnapshot } from "./telegram-bot.js";

const user = { id: 77, first_name: "Madina", username: "dr_madina" };

it("reads Bot API 9 rights.can_reply when getBusinessConnection omits can_reply", () => {
  expect(
    readBusinessSnapshot({
      is_enabled: true,
      rights: { can_reply: true, can_read_messages: true },
      user,
    }),
  ).toMatchObject({ isEnabled: true, canReply: true, userId: "77", username: "dr_madina" });
});

it("prefers rights.can_reply over a legacy can_reply false", () => {
  expect(
    readBusinessSnapshot({
      is_enabled: true,
      can_reply: false,
      rights: { can_reply: true },
      user,
    }),
  ).toMatchObject({ isEnabled: true, canReply: true });
});

it("reads a legacy can_reply boolean", () => {
  expect(readBusinessSnapshot({ is_enabled: true, can_reply: true, user })).toMatchObject({
    isEnabled: true,
    canReply: true,
  });
});

it("marks can_reply false and is_enabled false as not replyable", () => {
  expect(readBusinessSnapshot({ is_enabled: true, can_reply: false, user })).toMatchObject({
    isEnabled: true,
    canReply: false,
  });
  expect(
    readBusinessSnapshot({
      is_enabled: false,
      rights: { can_reply: true },
      user,
    }),
  ).toMatchObject({ isEnabled: false, canReply: true });
  expect(
    readBusinessSnapshot({
      is_enabled: true,
      rights: { can_read_messages: true },
      user,
    }),
  ).toMatchObject({ isEnabled: true, canReply: false });
});
