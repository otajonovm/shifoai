import { expect, it } from "vitest";
import {
  appointmentSchema,
  conversationSchema,
  patientCreateSchema,
  patientSchema,
} from "./clinical.js";

it("allows the same phoneE164 on two patient records for a family", () => {
  const shared = "+998901234567";
  const mother = patientSchema.parse({
    id: "p1",
    clinicId: "c1",
    branchId: null,
    fullName: "Dilnoza Karimova",
    phoneE164: shared,
    birthYear: 1988,
    gender: "female",
    allergies: null,
    medicalNotes: null,
    familyRelation: "O'zi",
    mergedIntoId: null,
    mergedAt: null,
    notesCount: 0,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  });
  const child = patientSchema.parse({
    ...mother,
    id: "p2",
    fullName: "Sardor Karimov",
    birthYear: 2015,
    gender: "male",
    familyRelation: "Farzand",
  });
  expect(mother.phoneE164).toBe(child.phoneE164);
});

it("reads stored patient phones that are not +998 E.164 without throwing", () => {
  const listed = patientSchema.parse({
    id: "p1",
    clinicId: "c1",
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
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  });
  expect(listed.phoneE164).toBe("3773723773");
  expect(patientSchema.parse({ ...listed, phoneE164: null }).phoneE164).toBeNull();
});

it("still rejects non-+998 phones on manual patient create", () => {
  expect(() =>
    patientCreateSchema.parse({
      fullName: "Aziza",
      phoneE164: "3773723773",
    }),
  ).toThrow();
});

it("requires allowFamilyDuplicate default false on create", () => {
  const created = patientCreateSchema.parse({
    fullName: "Aziza",
    phoneE164: "+998901112233",
  });
  expect(created.allowFamilyDuplicate).toBe(false);
});

it("accepts PR-2 appointment and PR-3 conversation DTOs", () => {
  expect(
    appointmentSchema.parse({
      id: "a1",
      clinicId: "c1",
      patientId: "p1",
      serviceId: "s1",
      startAt: "2026-01-02T09:00:00.000Z",
      endAt: "2026-01-02T09:30:00.000Z",
      status: "yangi",
      source: "manual",
      notes: null,
    }).status,
  ).toBe("yangi");

  expect(
    conversationSchema.parse({
      id: "cv1",
      clinicId: "c1",
      patientId: "p1",
      channel: "telegram_business",
      status: "ai_active",
      lastMessageAt: "2026-01-02T10:00:00.000Z",
    }).channel,
  ).toBe("telegram_business");
});
