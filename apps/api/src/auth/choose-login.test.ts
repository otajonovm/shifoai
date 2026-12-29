import { expect, it } from "vitest";
import { chooseLoginCandidate } from "./choose-login.js";

const rows = [
  { id: "a", clinicSlug: "nur" },
  { id: "b", clinicSlug: "shifo" },
];

it("logs in the only password match", () => {
  expect(chooseLoginCandidate([rows[0]!])).toEqual({ kind: "one", user: rows[0] });
});

it("requires a clinic code when the password matches more than one clinic", () => {
  expect(chooseLoginCandidate(rows)).toEqual({ kind: "clinic_required" });
});

it("selects the clinic named by the slug", () => {
  expect(chooseLoginCandidate(rows, "Shifo")).toEqual({ kind: "one", user: rows[1] });
});

it("rejects a clinic slug that did not match the password", () => {
  expect(chooseLoginCandidate(rows, "other")).toEqual({ kind: "none" });
});
