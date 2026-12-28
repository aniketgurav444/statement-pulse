import { describe, expect, it } from "vitest";
import { detectRecurringMandates, projectMandates } from "./analysis";
import { merchantCore, similarMerchantCores } from "./merchantSimilarity";
import type { NormalizedTransaction } from "../types/transaction";

const tx = (id: string, date: string, description: string, amount = 1200): NormalizedTransaction => ({ id, bank: "HDFC", date, description, amount, kind: "debit", sourceRow: 1 });
describe("generic mandate similarity", () => {
  it("strips wrappers, IFSC, masked handles and references without special merchants", () => {
    expect(merchantCore("SI/NACH/UPI/AUTOPAY/DATE 02-01-2026/TIME 12:45/ABCD0123456/123456789012/***@bank/ORCHARD ENERGY LIMITED")).toBe("ORCHARD ENERGY LIMITED");
    expect(similarMerchantCores(merchantCore("NACH ORCHARD ENERGY LIMITED"), merchantCore("SI ORCHARD ENERG"))).toBe(true);
    expect(similarMerchantCores("ORCHARD ENERGY", "UNRELATED FOODS")).toBe(false);
    expect(similarMerchantCores(merchantCore("SI ORCHARD*ENERGY"), merchantCore("NACH ORCHARD GREEN ENERGY"))).toBe(true);
  });
  it("groups recurring SI/NACH variants by merchant and billing day with aliases", () => {
    const rows = [tx("a", "2026-10-03", "SI ORCHARD ENERGY LIMITED"), tx("b", "2026-10-04", "NACH ORCHARD ENERG"), tx("c", "2026-11-03", "NACH ORCHARD ENERGY LIMITED")];
    const mandates = detectRecurringMandates(rows);
    expect(mandates).toHaveLength(1);
    expect(mandates[0].aliases).toEqual(expect.arrayContaining([rows[0].description, rows[1].description]));
    expect(projectMandates(mandates, "2026-11-10", 30).dues).toHaveLength(1);
  });
  it("collapses clipped names only within the same amount and billing window", () => {
    const dues = projectMandates([
      { description: "SI ORCHARD ENERGY LIMITED", amount: 1200, dayOfMonth: 7, sourceIds: ["a"] },
      { description: "NACH ORCHARD ENERG", amount: 1200, dayOfMonth: 8, sourceIds: ["b"] },
      { description: "NACH ORCHARD ENERGY", amount: 500, dayOfMonth: 8, sourceIds: ["c"] },
      { description: "NACH UNRELATED FOODS", amount: 1200, dayOfMonth: 8, sourceIds: ["d"] },
    ], "2026-11-20", 30).dues;
    expect(dues).toHaveLength(3);
    expect(dues.find(due => due.sourceIds.includes("a"))?.aliases).toEqual(["SI ORCHARD ENERGY LIMITED", "NACH ORCHARD ENERG"]);
  });
  it("allows a session-only split or pin of a narration variant", () => {
    const mandates = [{ description: "NACH ORCHARD ENERGY LIMITED", amount: 1200, dayOfMonth: 7, sourceIds: ["a"] }, { description: "SI ORCHARD ENERG", amount: 1200, dayOfMonth: 7, sourceIds: ["b"] }];
    expect(projectMandates(mandates, "2026-11-20", 30).dues).toHaveLength(1);
    expect(projectMandates(mandates, "2026-11-20", 30, undefined, { split: new Set([mandates[1].description]), pinned: new Map() }).dues).toHaveLength(2);
    expect(projectMandates(mandates, "2026-11-20", 30, undefined, { split: new Set(), pinned: new Map([[mandates[1].description, merchantCore(mandates[0].description)]]) }).dues).toHaveLength(1);
  });
});
