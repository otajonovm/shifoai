export const AI_TOOL_NAMES = [
  "get_clinic_services",
  "check_available_slots",
  "book_appointment",
  "cancel_appointment",
  "handoff_to_doctor",
] as const;

export type AiToolName = (typeof AI_TOOL_NAMES)[number];

export interface AiToolCall {
  name: AiToolName;
  arguments: Record<string, unknown>;
  id?: string;
  thoughtSignature?: string;
}

export const geminiToolDeclarations = [
  {
    name: "get_clinic_services",
    description: "List active clinic dental services with duration and price in UZS.",
    parameters: {
      type: "object",
      properties: {},
    },
  },
  {
    name: "check_available_slots",
    description: "Check free appointment slots for a date (YYYY-MM-DD) and service.",
    parameters: {
      type: "object",
      properties: {
        date: { type: "string", description: "Asia/Tashkent date YYYY-MM-DD" },
        serviceId: { type: "string" },
      },
      required: ["date", "serviceId"],
    },
  },
  {
    name: "book_appointment",
    description:
      "Create or link a patient and book an appointment. Call only after the patient confirmed the slot, or when their exact requested time is free. Never book a different time than the patient asked for without confirmation. startsAt must be a free slot from check_available_slots — never a past time, a closed day, or a time outside clinic hours. If the tool returns SLOT_IN_PAST or SLOT_UNAVAILABLE, offer the returned free slots. Phone may be 9 local digits, 998..., or +998...; if the tool says the phone is invalid, do not retry with the same digits — politely ask the patient to double-check, for example +998 90 123 45 67.",
    parameters: {
      type: "object",
      properties: {
        patientName: { type: "string" },
        phone: {
          type: "string",
          description: "Patient phone. Uzbekistan: 901234567, 998901234567, or +998901234567.",
        },
        serviceId: { type: "string" },
        startsAt: { type: "string", description: "ISO-8601 start time" },
      },
      required: ["patientName", "phone", "serviceId", "startsAt"],
    },
  },
  {
    name: "cancel_appointment",
    description:
      "Cancel an appointment that belongs to the patient of the current conversation. Do not cancel another patient's appointment.",
    parameters: {
      type: "object",
      properties: {
        appointmentId: { type: "string" },
        reason: { type: "string" },
      },
      required: ["appointmentId", "reason"],
    },
  },
  {
    name: "handoff_to_doctor",
    description: "Hand the conversation to the human doctor and pause AI replies.",
    parameters: {
      type: "object",
      properties: {
        reason: { type: "string" },
      },
      required: ["reason"],
    },
  },
] as const;

export function parseToolCallsFromModelText(text: string): AiToolCall[] {
  const match = text.match(/```json\s*([\s\S]*?)```/i) ?? text.match(/(\{[\s\S]*"tool"[\s\S]*\})/);
  if (!match?.[1]) return [];
  try {
    const parsed = JSON.parse(match[1]) as
      | { tool: string; arguments?: Record<string, unknown> }
      | { tools: Array<{ name: string; arguments?: Record<string, unknown> }> };
    if ("tools" in parsed && Array.isArray(parsed.tools)) {
      return parsed.tools
        .filter((t) => AI_TOOL_NAMES.includes(t.name as AiToolName))
        .map((t) => ({
          name: t.name as AiToolName,
          arguments: t.arguments ?? {},
        }));
    }
    if ("tool" in parsed && AI_TOOL_NAMES.includes(parsed.tool as AiToolName)) {
      return [{ name: parsed.tool as AiToolName, arguments: parsed.arguments ?? {} }];
    }
  } catch {
    return [];
  }
  return [];
}
