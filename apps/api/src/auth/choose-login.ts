export function chooseLoginCandidate<T extends { clinicSlug: string }>(
  matches: T[],
  clinicSlug?: string,
): { kind: "one"; user: T } | { kind: "none" } | { kind: "clinic_required" } {
  const slug = clinicSlug?.trim().toLowerCase() ?? "";
  const scoped = slug ? matches.filter((row) => row.clinicSlug === slug) : matches;
  if (scoped.length === 1) return { kind: "one", user: scoped[0]! };
  if (scoped.length === 0) return { kind: "none" };
  return { kind: "clinic_required" };
}
