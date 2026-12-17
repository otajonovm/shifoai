import { expect, it } from "vitest";
import { jobPriorityForEvent } from "./doctor-notification.queue.js";
import { toApiDeliveryStatus, toApiEvent, toDbEvent } from "./notification-mappers.js";

it("maps notification enums both ways", () => {
  expect(toDbEvent("EMERGENCY_103")).toBe("emergency_103");
  expect(toApiEvent("new_ai_booking")).toBe("NEW_AI_BOOKING");
  expect(toApiDeliveryStatus("skipped")).toBe("SKIPPED");
});

it("prioritizes emergency doctor alerts", () => {
  expect(jobPriorityForEvent("EMERGENCY_103")).toBeLessThan(
    jobPriorityForEvent("HANDOFF_REQUESTED"),
  );
  expect(jobPriorityForEvent("HANDOFF_REQUESTED")).toBeLessThan(
    jobPriorityForEvent("NEW_AI_BOOKING"),
  );
});
