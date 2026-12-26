import { describe, expect, it } from "vitest";
import { doctorCommandParseSchema, doctorPendingPayloadSchema } from "./doctor-bot.js";

describe("doctor bot command schemas", () => {
  it("parses a Gemini command payload and defaults language to Uzbek", () => {
    const parsed = doctorCommandParseSchema.parse({
      intent: "create_appointment",
      transcript: "Alisherga ertaga soat 10 ga plomba",
      args: {
        patientName: "Alisher",
        date: "2026-12-26",
        time: "10:00",
        serviceName: "Plomba",
      },
    });
    expect(parsed.language).toBe("uz");
    expect(parsed.args.time).toBe("10:00");
  });

  it("rejects an unknown mutating status", () => {
    expect(() =>
      doctorCommandParseSchema.parse({
        intent: "update_appointment_status",
        args: { status: "keldi" },
      }),
    ).toThrow();
  });

  it("accepts a pending create-appointment payload", () => {
    const parsed = doctorPendingPayloadSchema.parse({
      language: "uz",
      intent: "create_appointment",
      summary: "Yangi qabul",
      createAppointment: {
        patientId: null,
        patientName: "Alisher",
        phoneE164: "+998901234567",
        serviceId: "svc01plomba0001",
        startsAt: "2026-12-26T05:00:00.000Z",
        conflict: false,
      },
    });
    expect(parsed.createAppointment?.phoneE164).toBe("+998901234567");
  });

  it("accepts a short-lived clarification state for a command missing its patient", () => {
    const parsed = doctorPendingPayloadSchema.parse({
      language: "uz",
      intent: "complete_visit",
      summary: "Doctor command clarification",
      clarification: {
        language: "uz",
        intent: "complete_visit",
        args: {},
        missing: ["patientName"],
        reason: "missing_fields",
      },
    });
    expect(parsed.clarification?.missing).toEqual(["patientName"]);
  });
});
