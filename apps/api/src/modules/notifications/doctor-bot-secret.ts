import { timingSafeEqual } from "node:crypto";

export function doctorBotSecretsEqual(
  provided: string | undefined,
  expected: string | null,
): boolean {
  if (!expected) return true;
  if (!provided) return false;
  const left = Buffer.from(provided);
  const right = Buffer.from(expected);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}
