import { expect, it } from "vitest";
import { PatientsController } from "./patients.controller.js";
import type { PatientsService } from "./patients.service.js";

const storedPatient = {
  id: "pat_legacy",
  clinicId: "clinic01nur",
  branchId: null,
  fullName: "Instagram bemor",
  phoneE164: "3773723773",
  birthYear: null,
  gender: null,
  allergies: null,
  medicalNotes: null,
  familyRelation: "O'zi",
  mergedIntoId: null,
  mergedAt: null,
  notesCount: 0,
  createdAt: "2026-12-23T10:00:00.000Z",
  updatedAt: "2026-12-23T10:00:00.000Z",
};

it("GET /patients returns stored non-+998 phones without throwing ZodError", async () => {
  const patients = {
    list: async () => ({
      items: [storedPatient],
      nextCursor: null,
      total: 1,
    }),
  };
  const controller = new PatientsController(patients as unknown as PatientsService);
  const result = await controller.list(
    { userId: "user01aziz", clinicId: "clinic01nur", role: "OWNER" },
    {},
  );
  expect(result.items).toHaveLength(1);
  expect(result.items[0]?.phoneE164).toBe("3773723773");
  expect(result.total).toBe(1);
});

it("GET /patients/:id returns a stored non-+998 phone without throwing ZodError", async () => {
  const patients = {
    getById: async () => ({
      ...storedPatient,
      notes: [],
      familyMembers: [],
    }),
  };
  const controller = new PatientsController(patients as unknown as PatientsService);
  const result = await controller.getById(
    { userId: "user01aziz", clinicId: "clinic01nur", role: "OWNER" },
    "pat_legacy",
  );
  expect(result.phoneE164).toBe("3773723773");
});
