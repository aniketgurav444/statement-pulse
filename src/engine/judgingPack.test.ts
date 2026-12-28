import { describe, expect, it } from "vitest";
import { officialFdLinks } from "../config/fdLinks";
import { nettingBySource } from "../NettingDetails";
import { redactedImportDiagnostics } from "./importDiagnostics";
import { merchantMatchReason, merchantCore } from "./merchantSimilarity";
import { defaultRates, validateRateConfig } from "./rates";
import type { NormalizedTransaction } from "../types/transaction";

describe("judging-pack safeguards", () => {
  it("exposes official HTTPS deposit links and validates editable rates", () => {
    expect(officialFdLinks.map(link => link.name)).toEqual(["SBI", "HDFC", "ICICI", "Axis", "Kotak", "Indian Bank", "Saraswat"]);
    expect(officialFdLinks.every(link => new URL(link.url).protocol === "https:")).toBe(true);
    expect(validateRateConfig({ ...defaultRates, annualPercent: { ...defaultRates.annualPercent, fd: { ...defaultRates.annualPercent.fd, base: 8 } } })?.annualPercent.fd.base).toBe(8);
  });
  it("reports matching evidence without needing a merchant-specific rule", () => {
    expect(merchantMatchReason(merchantCore("SI ORCHARD*ENERGY"), merchantCore("NACH ORCHARD GREEN ENERGY"))).toBe("Wildcard");
    expect(merchantMatchReason(merchantCore("NACH ORCHARD"), merchantCore("ORCHARD ENERGY"))).toBe("Prefix / substring");
  });
  it("keeps account and file netting components separate from bank pooling", () => {
    const base = { bank: "SBI", sourceRow: 1, date: "2026-01-01" } as const;
    const rows: NormalizedTransaction[] = [
      { ...base, id: "1", sourceAccountKey: "a", sourceFileId: "one", sourceFileName: "one", description: "FD THROUGH MOBILE", kind: "debit", amount: 5000 },
      { ...base, id: "2", sourceAccountKey: "a", sourceFileId: "two", sourceFileName: "two", description: "FD MATURITY", kind: "credit", amount: 6000 },
      { ...base, id: "3", sourceAccountKey: "b", sourceFileId: "three", sourceFileName: "three", description: "NPS REFUND", kind: "credit", amount: 300 },
    ];
    const data = nettingBySource(rows);
    expect(data.banks[0].summary.priorPeriodCredits).toBe(1000);
    expect(data.accounts).toHaveLength(2);
    expect(data.files).toHaveLength(3);
    expect(data.files[1].summary.priorPeriodCredits).toBe(6000);
  });
  it("exports only whitelisted diagnostic information", () => {
    const report = redactedImportDiagnostics([{ fileName: "SECRET-123.xlsx", message: "2 non-transaction or invalid rows skipped. SECRET-123", tone: "warning", profileStatus: "Header drift", transactions: [{ id: "SECRET", bank: "SBI", date: "2026-01-01", description: "PRIVATE", kind: "debit", amount: 200, sourceRow: 1 }], layout: "account SECRET-123" }]);
    expect(report[0]).toMatchObject({ profile: "Header drift", skippedRows: 2, maskedLayout: null });
    expect(JSON.stringify(report)).not.toMatch(/SECRET|PRIVATE/);
  });
});
