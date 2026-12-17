import { defaultTelegramCapabilities, type ChannelCapabilities } from "@shifoai/channels";
import { assertClinicId } from "@shifoai/db";

export function scopeWorkerClinic(clinicId: string): string {
  return assertClinicId(clinicId);
}

export function outboundCapabilities(): ChannelCapabilities {
  return defaultTelegramCapabilities;
}
