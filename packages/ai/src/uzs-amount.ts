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

function findSignalIndices(text: string, pattern: RegExp): number[] {
  const indices: number[] = [];
  const matcher = new RegExp(pattern.source, pattern.flags);
  let match: RegExpExecArray | null;
  while ((match = matcher.exec(text))) {
    indices.push(match.index);
    if (!match[0]) matcher.lastIndex += 1;
  }
  return indices;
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

function nearestMentionIndex(signalIndex: number, mentions: MoneyMention[]): number | null {
  let closest: number | null = null;
  let closestDistance = Number.POSITIVE_INFINITY;
  for (let index = 0; index < mentions.length; index += 1) {
    const mention = mentions[index];
    if (!mention) continue;
    const center = mention.index + mention.raw.length / 2;
    const distance = Math.abs(center - signalIndex);
    if (distance < closestDistance) {
      closest = index;
      closestDistance = distance;
    }
  }
  return closest;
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
  const debtMentions = findSignalIndices(source, /\b(?:qarz\w*|долг\w*)/g);
  const paymentMentions = findSignalIndices(
    source,
    /\b(?:to['’`]?la(?:di|dim|dik|gan)|to['’`]?lov|berdi|berdim|oldi|oldim|naqd|оплат\w*|дал|дала)\b/g,
  );

  const noDebt =
    /\bqarz\s+yo['’`]?q\b/.test(source) || /\bqarzsiz\b/.test(source) || /\bдолга нет\b/.test(source);
  const noPayment =
    /\b(?:pul\s+(?:olmad[iy]|bermad[iy])|to['’`]?lamad[iy]|не\s+платил[аи]?|оплаты\s+не\s+было)\b/.test(
      source,
    );
  if (noDebt) {
    debtAmountUzs = 0;
  }
  if (noPayment) {
    paidAmountUzs = 0;
  }

  for (const mention of mentions) {
    const mentionIndex = mentions.indexOf(mention);
    const isDebt =
      !noDebt &&
      debtMentions.some((index) => nearestMentionIndex(index, mentions) === mentionIndex);
    const isPay = paymentMentions.some(
      (index) => nearestMentionIndex(index, mentions) === mentionIndex,
    );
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

  return { paidAmountUzs, debtAmountUzs, settleAmountUzs };
}

export function formatUzsAmount(amount: number): string {
  const digits = String(Math.trunc(Math.abs(amount)));
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  return `${amount < 0 ? "-" : ""}${grouped} so'm`;
}
