import { describe, expect, it } from "vitest";
import { parsePilotClinicFile } from "./batch.js";

describe("pilot clinic batch file", () => {
  it("parses CSV rows with email or phone login", () => {
    const rows = parsePilotClinicFile(
      "clinics.csv",
      [
        "slug,name,doctorName,email,phone",
        "nur-dental,Nur Dental,Dr. Aziz,aziz@example.uz,",
        'smile-plus,"Smile Plus",Dr. Dilnoza,,+998901112233',
      ].join("\n"),
    );
    expect(rows).toHaveLength(2);
    expect(rows[0]?.email).toBe("aziz@example.uz");
    expect(rows[1]?.phone).toBe("+998901112233");
    expect(rows[1]?.name).toBe("Smile Plus");
  });

  it("parses JSON rows and rejects a row without login", () => {
    const rows = parsePilotClinicFile(
      "clinics.json",
      JSON.stringify([
        {
          slug: "alpha-dent",
          name: "Alpha Dent",
          doctorName: "Dr. Ali",
          email: "ali@example.uz",
        },
      ]),
    );
    expect(rows[0]?.slug).toBe("alpha-dent");
    expect(() =>
      parsePilotClinicFile(
        "bad.json",
        JSON.stringify([{ slug: "no-login", name: "No Login", doctorName: "Dr. X" }]),
      ),
    ).toThrow(/email or phone/);
  });
});
