export function normalizePatientName(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

export function patientNamesMatch(fullName: string, query: string): boolean {
  const left = normalizePatientName(fullName);
  const right = normalizePatientName(query);
  if (!left || !right) return false;
  return left === right || left.includes(right) || right.includes(left);
}

export type PatientPhoneMatch<T> =
  | { kind: "match"; patient: T }
  | { kind: "create" }
  | { kind: "ambiguous"; names: string[] };

/**
 * Family members often share one phone. A unique phone match is used as-is.
 * When several patients share the phone, the booking name must identify exactly one of them.
 * A name that matches none of them is a new family member and should be created.
 */
export function selectPatientByPhoneAndName<
  T extends { fullName: string; phoneE164: string | null },
>(
  patients: T[],
  input: { phoneE164: string; patientName: string },
): PatientPhoneMatch<T> {
  const byPhone = patients.filter((row) => row.phoneE164 === input.phoneE164);
  if (byPhone.length === 0) return { kind: "create" };
  if (byPhone.length === 1) return { kind: "match", patient: byPhone[0]! };
  const named = byPhone.filter((row) => patientNamesMatch(row.fullName, input.patientName));
  if (named.length === 1) return { kind: "match", patient: named[0]! };
  if (named.length === 0) return { kind: "create" };
  return { kind: "ambiguous", names: named.map((row) => row.fullName) };
}
