import { describe, expect, it, vi } from "vitest";
import { formatDoctorAlert, sendDoctorTelegramMessage } from "@shifoai/ai";

describe("doctor notification processor helpers", () => {
  it("formats handoff alerts without raw medical secrets", () => {
    const text = formatDoctorAlert({
      eventType: "HANDOFF_REQUESTED",
      clinicName: "Nur Dental",
      patientLabel: "Bobur",
      detail: "Narx muzokarasi",
    });
    expect(text).toMatch(/Sizni kutmoqda/);
    expect(text).not.toMatch(/\+998/);
  });

  it("skips telegram send when bot token is missing", async () => {
    const result = await sendDoctorTelegramMessage({
      token: "",
      chatId: "123",
      text: "test",
      fetchFn: vi.fn() as never,
    });
    expect(result).toEqual({
      status: "skipped",
      reason: "DOCTOR_BOT_TOKEN not configured",
    });
  });
});
