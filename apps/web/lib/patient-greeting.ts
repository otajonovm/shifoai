/** Keeps "Dr." honorific with the first given name: "Dr. Aziz Karimov" → "Dr. Aziz". */
export function greetingName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return "";
  }
  if (/^dr\.?$/i.test(parts[0] ?? "") && parts[1]) {
    return `${parts[0]} ${parts[1]}`;
  }
  return parts[0] ?? "";
}

export function patientInitials(fullName: string): string {
  const parts = fullName
    .split(/\s+/)
    .filter(Boolean)
    .filter((part) => !/^dr\.?$/i.test(part));
  return (
    parts
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() ?? "")
      .join("") || "?"
  );
}
