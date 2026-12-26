import { describe, expect, it } from "vitest";
import { extractCheckoutAmounts, parseUzsAmount } from "./uzs-amount.js";

describe("UZS amount parsing", () => {
  it("parses ming, mln, and grouped thousands", () => {
    expect(parseUzsAmount("450 ming")).toBe(450_000);
    expect(parseUzsAmount("1.5 mln")).toBe(1_500_000);
    expect(parseUzsAmount("1.2 million")).toBe(1_200_000);
    expect(parseUzsAmount("300 000")).toBe(300_000);
    expect(parseUzsAmount("450 000")).toBe(450_000);
    expect(parseUzsAmount(450000)).toBe(450_000);
  });

  it("extracts paid and debt amounts from checkout speech", () => {
    expect(
      extractCheckoutAmounts("Alisher aka tugadi, 450 ming to'ladi, 150 ming qarz qoldi"),
    ).toMatchObject({ paidAmountUzs: 450_000, debtAmountUzs: 150_000 });
    expect(extractCheckoutAmounts("Dilnoza 300 ming berdi, qarz yo'q")).toMatchObject({
      paidAmountUzs: 300_000,
      debtAmountUzs: 0,
    });
    expect(extractCheckoutAmounts("Alisher aka 150 ming qarzini to'ladi")).toMatchObject({
      settleAmountUzs: 150_000,
    });
  });

  it("does not mistake a service price for money collected", () => {
    expect(extractCheckoutAmounts("400 000 so'mlik plomba qo'ydik")).toEqual({
      paidAmountUzs: null,
      debtAmountUzs: null,
      settleAmountUzs: null,
    });
  });

  it("associates nearby payment and debt amounts with their own words", () => {
    expect(extractCheckoutAmounts("450 ming to'ladi va 150 ming qarz qoldi")).toMatchObject({
      paidAmountUzs: 450_000,
      debtAmountUzs: 150_000,
      settleAmountUzs: null,
    });
  });

  it("recognizes an explicitly unpaid visit as zero paid", () => {
    expect(extractCheckoutAmounts("Pul bermadi, 500 ming qarz qoldi")).toMatchObject({
      paidAmountUzs: 0,
      debtAmountUzs: 500_000,
    });
  });
});
