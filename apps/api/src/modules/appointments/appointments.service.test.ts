import { expect, it } from "vitest";
import { appointmentCreateSchema, dbStatusToUi, uiStatusToDb } from "@shifoai/schemas";

it("maps UI statuses to DB and back", () => {
  expect(uiStatusToDb("keldi")).toBe("completed");
  expect(uiStatusToDb("kelmadi")).toBe("no_show");
  expect(dbStatusToUi("confirmed", new Date("2020-01-01T00:00:00Z"), new Date())).toBe(
    "kutilmoqda",
  );
  expect(dbStatusToUi("scheduled")).toBe("yangi");
});

it("parses appointment create payload", () => {
  const created = appointmentCreateSchema.parse({
    patientId: "p1",
    serviceId: "s1",
    startAt: "2026-12-15T04:00:00.000Z",
  });
  expect(created.source).toBe("manual");
  expect(created.allowPast).toBeUndefined();
});
