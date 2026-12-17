import { expect, it } from "vitest";
import { patientCreateSchema, patientListQuerySchema } from "@shifoai/schemas";

it("parses patient create with Uzbekistan phone", () => {
  const created = patientCreateSchema.parse({
    fullName: "Dilnoza Karimova",
    phoneE164: "+998901234567",
    familyRelation: "O'zi",
  });
  expect(created.allowFamilyDuplicate).toBe(false);
  expect(created.phoneE164).toBe("+998901234567");
});

it("defaults list query filter to all", () => {
  expect(patientListQuerySchema.parse({}).filter).toBe("all");
  expect(patientListQuerySchema.parse({ filter: "family", q: "dil" }).q).toBe("dil");
});
