export interface PiiMaskResult {
  masked: string;
  /** Placeholder → original value for local unmask only. Never log this map. */
  tokens: Record<string, string>;
}

const EMAIL = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const PHONE_E164 = /\+[1-9]\d{7,14}\b/g;
/** Spaced, dashed, or parenthesized Uzbekistan numbers, with or without +998. */
const UZ_PHONE_FORMATTED =
  /(?<!\d)(?:\+?998[\s\-.]*)?(?:\(?\s*(?:90|91|93|94|95|97|98|99|33|88)\s*\)?[\s\-.]*)\d{3}[\s\-.]*\d{2}[\s\-.]*\d{2}(?!\d)/g;
const UZ_PHONE_LOCAL = /(?<!\d)(?:90|91|93|94|95|97|98|99|33|88)\d{7}(?!\d)/g;
const PASSPORT_UZ = /\b[A-Z]{2}\d{7}\b/gi;
const CARD = /\b(?:\d[ -]*?){13,19}\b/g;
const ADDRESS =
  /(?:(?:ko['’`]?cha(?:si)?|mahalla(?:si)?|mavze(?:si)?|dah[ae]si?|uy|xonadon)\s+[^\n,]{2,48}|\b\d{1,3}\s*[- ]?\s*(?:uy|xonadon|kvartira)\b|(?:улица|ул\.|проспект|пр-т|дом|кв\.)\s*[^\n,]{1,48})/gi;

function nextToken(kind: string, counters: Record<string, number>): string {
  counters[kind] = (counters[kind] ?? 0) + 1;
  return `[${kind}_${counters[kind]}]`;
}

/**
 * Mask raw PII before sending text to an external LLM.
 * Returns reversible placeholders for local unmask only.
 */
export function maskPii(text: string, knownNames: readonly string[] = []): PiiMaskResult {
  const tokens: Record<string, string> = {};
  const counters: Record<string, number> = {};
  let masked = text;

  const replaceAll = (pattern: RegExp, kind: string): void => {
    masked = masked.replace(pattern, (match) => {
      const placeholder = nextToken(kind, counters);
      tokens[placeholder] = match;
      return placeholder;
    });
  };

  replaceAll(EMAIL, "EMAIL");
  replaceAll(PHONE_E164, "PHONE");
  replaceAll(UZ_PHONE_FORMATTED, "PHONE");
  replaceAll(UZ_PHONE_LOCAL, "PHONE");
  replaceAll(PASSPORT_UZ, "PASSPORT");
  replaceAll(CARD, "CARD");
  replaceAll(ADDRESS, "ADDRESS");

  for (const name of knownNames) {
    const trimmed = name.trim();
    if (trimmed.length < 3) continue;
    const escaped = trimmed.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(escaped, "gi");
    masked = masked.replace(re, () => {
      const placeholder = "[PATIENT_NAME]";
      if (!tokens[placeholder]) tokens[placeholder] = trimmed;
      return placeholder;
    });
  }

  return { masked, tokens };
}

export function unmaskPii(text: string, tokens: Record<string, string>): string {
  let out = text;
  for (const [placeholder, original] of Object.entries(tokens)) {
    out = out.split(placeholder).join(original);
  }
  return out;
}

export interface PiiMasker {
  mask(text: string, knownNames?: readonly string[]): PiiMaskResult;
  unmask(text: string, tokens: Record<string, string>): string;
}

export class PatternPiiMasker implements PiiMasker {
  mask(text: string, knownNames: readonly string[] = []): PiiMaskResult {
    return maskPii(text, knownNames);
  }

  unmask(text: string, tokens: Record<string, string>): string {
    return unmaskPii(text, tokens);
  }
}
