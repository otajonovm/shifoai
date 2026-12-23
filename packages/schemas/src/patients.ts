import { z } from "zod";

/** Uzbekistan mobile E.164: +998XXXXXXXXX. Use for manual create/update input. */
export const uzPhoneE164Schema = z.string().regex(/^\+998\d{9}$/);

/**
 * Phone values already stored on patient rows. Reads must never 500 because a
 * legacy or AI-captured number is not +998XXXXXXXXX.
 */
export const storedPhoneSchema = z.string().nullable();

export const patientGenderSchema = z.enum(["male", "female", "other"]);
export type PatientGender = z.infer<typeof patientGenderSchema>;

export const patientFamilyRelationSchema = z.enum([
  "O'zi",
  "Farzand",
  "Turmush o'rtog'i",
  "Ota-ona",
  "Boshqa",
]);
export type PatientFamilyRelation = z.infer<typeof patientFamilyRelationSchema>;

export const patientListFilterSchema = z.enum(["all", "recent", "with_notes", "family"]);
export type PatientListFilter = z.infer<typeof patientListFilterSchema>;

export const patientNoteSchema = z.strictObject({
  id: z.string().min(1),
  clinicId: z.string().min(1),
  patientId: z.string().min(1),
  authorId: z.string().min(1),
  authorName: z.string().min(1),
  body: z.string().min(1),
  createdAt: z.string().min(1),
});
export type PatientNote = z.infer<typeof patientNoteSchema>;

export const patientSchema = z.strictObject({
  id: z.string().min(1),
  clinicId: z.string().min(1),
  branchId: z.string().min(1).nullable(),
  fullName: z.string().min(1),
  phoneE164: storedPhoneSchema,
  birthYear: z.number().int().min(1900).max(2100).nullable(),
  gender: patientGenderSchema.nullable(),
  allergies: z.string().nullable(),
  medicalNotes: z.string().nullable(),
  familyRelation: z.string().nullable(),
  mergedIntoId: z.string().min(1).nullable(),
  mergedAt: z.string().min(1).nullable(),
  notesCount: z.number().int().min(0).default(0),
  createdAt: z.string().min(1),
  updatedAt: z.string().min(1),
});
export type Patient = z.infer<typeof patientSchema>;

/** Legacy alias used by older clinical tests. */
export type PatientRecord = Patient;

export const patientCreateSchema = z.strictObject({
  fullName: z.string().min(1).max(120),
  phoneE164: uzPhoneE164Schema,
  birthYear: z.number().int().min(1900).max(2100).nullable().optional(),
  gender: patientGenderSchema.nullable().optional(),
  allergies: z.string().max(2000).nullable().optional(),
  medicalNotes: z.string().max(4000).nullable().optional(),
  familyRelation: z.string().max(80).nullable().optional(),
  allowFamilyDuplicate: z.boolean().optional().default(false),
  branchId: z.string().min(1).nullable().optional(),
});
export type PatientCreate = z.infer<typeof patientCreateSchema>;

export const patientUpdateSchema = z.strictObject({
  fullName: z.string().min(1).max(120).optional(),
  phoneE164: uzPhoneE164Schema.optional(),
  birthYear: z.number().int().min(1900).max(2100).nullable().optional(),
  gender: patientGenderSchema.nullable().optional(),
  allergies: z.string().max(2000).nullable().optional(),
  medicalNotes: z.string().max(4000).nullable().optional(),
  familyRelation: z.string().max(80).nullable().optional(),
  branchId: z.string().min(1).nullable().optional(),
});
export type PatientUpdate = z.infer<typeof patientUpdateSchema>;

export const patientListQuerySchema = z.strictObject({
  q: z.string().max(120).optional().default(""),
  filter: patientListFilterSchema.optional().default("all"),
  cursor: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
});
export type PatientListQuery = z.infer<typeof patientListQuerySchema>;

export const patientListResponseSchema = z.strictObject({
  items: z.array(patientSchema),
  nextCursor: z.string().nullable(),
  total: z.number().int().min(0),
});
export type PatientListResponse = z.infer<typeof patientListResponseSchema>;

export const patientDetailSchema = patientSchema.extend({
  notes: z.array(patientNoteSchema),
  familyMembers: z.array(patientSchema),
});
export type PatientDetail = z.infer<typeof patientDetailSchema>;

export const duplicatePhoneErrorSchema = z.strictObject({
  code: z.literal("DUPLICATE_PHONE"),
  existingPatients: z.array(patientSchema),
});
export type DuplicatePhoneError = z.infer<typeof duplicatePhoneErrorSchema>;

export const patientMergeSchema = z.strictObject({
  targetPatientId: z.string().min(1),
});
export type PatientMerge = z.infer<typeof patientMergeSchema>;

export const patientNoteCreateSchema = z.strictObject({
  body: z.string().min(1).max(4000),
});
export type PatientNoteCreate = z.infer<typeof patientNoteCreateSchema>;
