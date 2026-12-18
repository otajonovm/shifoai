import { expect, it } from "vitest";
import { readBusinessConnectionFlags } from "./business-connection.js";

it("reads Bot API 9 rights.can_reply when the legacy field is omitted", () => {
  expect(
    readBusinessConnectionFlags({
      is_enabled: true,
      rights: { can_reply: true, can_read_messages: true },
    }),
  ).toEqual({ isEnabled: true, canReply: true });
});

it("lets rights.can_reply override a stale top-level can_reply false", () => {
  expect(
    readBusinessConnectionFlags({
      is_enabled: true,
      can_reply: false,
      rights: { can_reply: true },
    }),
  ).toEqual({ isEnabled: true, canReply: true });
});

it("reads a legacy top-level can_reply", () => {
  expect(readBusinessConnectionFlags({ is_enabled: true, can_reply: true })).toEqual({
    isEnabled: true,
    canReply: true,
  });
  expect(readBusinessConnectionFlags({ is_enabled: true })).toEqual({
    isEnabled: true,
    canReply: true,
  });
});

it("treats can_reply false and is_enabled false as paused", () => {
  expect(readBusinessConnectionFlags({ is_enabled: true, can_reply: false })).toEqual({
    isEnabled: true,
    canReply: false,
  });
  expect(readBusinessConnectionFlags({ is_enabled: false, can_reply: true })).toEqual({
    isEnabled: false,
    canReply: true,
  });
  expect(
    readBusinessConnectionFlags({
      is_enabled: false,
      rights: { can_read_messages: true },
    }),
  ).toEqual({ isEnabled: false, canReply: false });
});
