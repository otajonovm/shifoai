const UNIT_MULTIPLIER: Record<string, number> = {
  ming: 1_000,
  min: 1_000,
  thousand: 1_000,
  million: 1_000_000,
  mln: 1_000_000,
  mlrd: 1_000_000_000,
};

function normalizeAmountText(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/,/g, ".")
    .replace(/[‘’`´]/g, "'")
    .replace(/\u00a0|\u202f/g, " ");
}

/** Parse Uzbek cash amounts such as "450 ming", "1.5 mln", "300 000". */
export function parseUzsAmount(input: string | number | null | undefined): number | null {
  if (typeof input === "number" && Number.isFinite(input) && input >= 0) {
    return Math.round(input);
  }
  if (input == null) return null;
  const text = normalizeAmountText(String(input));
  if (!text) return null;

  const unit = text.match(
    /(\d+(?:\.\d+)?)\s*(million|mlrd|mln|ming|min|thousand)\b/,
  );
  if (unit?.[1] && unit[2]) {
    const amount = Number(unit[1]);
    const multiplier = UNIT_MULTIPLIER[unit[2]] ?? 1;
    if (!Number.isFinite(amount)) return null;
    return Math.round(amount * multiplier);
  }

  const grouped = text.match(/\d{1,3}(?:[ \u00a0\u202f]\d{3})+/);
  if (grouped?.[0]) {
    const digits = grouped[0].replace(/\D/g, "");
    return digits ? Number(digits) : null;
  }

  const plain = text.match(/\d{4,}/);
  if (plain?.[0]) return Number(plain[0]);

  const small = text.match(/^\d+(?:\.\d+)?$/);
  if (small?.[0]) return Math.round(Number(small[0]));
  return null;
}

export interface MoneyMention {
  amountUzs: number;
  index: number;
  raw: string;
}

export function findMoneyMentions(text: string): MoneyMention[] {
  const source = normalizeAmountText(text);
  const mentions: MoneyMention[] = [];
  const unitRe =
    /(\d+(?:\.\d+)?)\s*(million|mlrd|mln|ming|min|thousand)\b/g;
  let match: RegExpExecArray | null;
  while ((match = unitRe.exec(source))) {
    const amount = parseUzsAmount(match[0]);
    if (amount != null) {
      mentions.push({ amountUzs: amount, index: match.index, raw: match[0] });
    }
  }
  const groupedRe = /\d{1,3}(?:[ \u00a0\u202f]\d{3})+/g;
  while ((match = groupedRe.exec(source))) {
    const overlaps = mentions.some(
      (item) => match!.index >= item.index && match!.index < item.index + item.raw.length,
    );
    if (overlaps) continue;
    const amount = parseUzsAmount(match[0]);
    if (amount != null) {
      mentions.push({ amountUzs: amount, index: match.index, raw: match[0] });
    }
  }
  return mentions.sort((a, b) => a.index - b.index);
}

function windowAround(text: string, index: number, radius = 28): string {
  return text.slice(Math.max(0, index - radius), Math.min(text.length, index + radius));
}

export function extractCheckoutAmounts(text: string): {
  paidAmountUzs: number | null;
  debtAmountUzs: number | null;
  settleAmountUzs: number | null;
} {
  const source = normalizeAmountText(text);
  const mentions = findMoneyMentions(source);
  let paidAmountUzs: number | null = null;
  let debtAmountUzs: number | null = null;
  let settleAmountUzs: number | null = null;

  const noDebt =
    /\bqarz\s+yo['’`]?q\b/.test(source) || /\bqarzsiz\b/.test(source) || /\bдолга нет\b/.test(source);
  if (noDebt) {
    debtAmountUzs = 0;
  }

  for (const mention of mentions) {
    const around = windowAround(source, mention.index).replace(/\bqarz\s+yo['’`]?q\b/g, " ");
    const isDebt =
      !noDebt && (/\bqarz/.test(around) || /\bдолг/.test(around) || /\bqarzi/.test(around));
    const isPay =
      /\bto['’`]?la/.test(around) ||
      /\bberdi\b/.test(around) ||
      /\btoledi\b/.test(around) ||
      /\bоплат/.test(around) ||
      /\bдал\b/.test(around);
    if (isDebt && isPay) {
      settleAmountUzs = mention.amountUzs;
      continue;
    }
    if (isDebt && debtAmountUzs == null) {
      debtAmountUzs = mention.amountUzs;
      continue;
    }
    if (isPay && paidAmountUzs == null) {
      paidAmountUzs = mention.amountUzs;
    }
  }

  if (paidAmountUzs == null && mentions[0] && debtAmountUzs == null && settleAmountUzs == null) {
    paidAmountUzs = mentions[0].amountUzs;
  }
  if (paidAmountUzs != null && debtAmountUzs == null && mentions.length >= 2) {
    const second = mentions.find((item) => item.amountUzs !== paidAmountUzs);
    if (second) debtAmountUzs = second.amountUzs;
  }

  return { paidAmountUzs, debtAmountUzs, settleAmountUzs };
}

export function formatUzsAmount(amount: number): string {
  const digits = String(Math.trunc(Math.abs(amount)));
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return `${amount < 0 ? "-" : ""}${grouped} so'm`;
}
