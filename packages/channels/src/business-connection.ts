export interface BusinessConnectionFlags {
  isEnabled: boolean;
  canReply: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

/**
 * Bot API 9.0 replaced `BusinessConnection.can_reply` with `rights.can_reply`.
 * Rights flags are optional `True` values, so a missing key means the right is off.
 * When `rights` is present it wins over a legacy top-level `can_reply`, including a
 * stale `false`. Payloads with neither field stay enabled unless `can_reply` is false.
 */
export function readBusinessConnectionFlags(value: unknown): BusinessConnectionFlags {
  if (!isRecord(value)) return { isEnabled: false, canReply: false };
  const rights = isRecord(value["rights"]) ? value["rights"] : null;
  const legacy = value["can_reply"];
  const canReply = rights ? rights["can_reply"] === true : legacy !== false;
  return {
    isEnabled: value["is_enabled"] !== false,
    canReply,
  };
}
