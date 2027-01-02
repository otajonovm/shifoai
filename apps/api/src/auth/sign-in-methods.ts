export function signInMethodCount(user: {
  passwordHash: string | null | undefined;
  googleSub: string | null | undefined;
  telegramUserId: bigint | number | string | null | undefined;
}): number {
  let count = 0;
  if (user.passwordHash && user.passwordHash.length > 0) count += 1;
  if (user.googleSub) count += 1;
  if (user.telegramUserId !== null && user.telegramUserId !== undefined && String(user.telegramUserId) !== "") {
    count += 1;
  }
  return count;
}

export function canUnlinkSignInMethod(
  user: {
    passwordHash: string | null | undefined;
    googleSub: string | null | undefined;
    telegramUserId: bigint | number | string | null | undefined;
  },
  method: "google" | "telegram",
): boolean {
  if (method === "google" && !user.googleSub) return false;
  if (method === "telegram" && (user.telegramUserId === null || user.telegramUserId === undefined)) {
    return false;
  }
  return signInMethodCount(user) > 1;
}
