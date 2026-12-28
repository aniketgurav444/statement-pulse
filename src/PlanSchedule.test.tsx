import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import PlanSchedule from "./PlanSchedule";

describe("Plan ahead schedule", () => {
  it("renders the last row and keeps its narration variants collapsed by default", () => {
    const markup = renderToStaticMarkup(<PlanSchedule dues={[
      { sourceIds: ["one"], dueDate: "2027-01-03", amount: 1000, description: "First mandate", aliases: ["First mandate", "First alias"] },
      { sourceIds: ["two"], dueDate: "2027-01-15", amount: 2009, description: "Last mandate", aliases: ["Last mandate", "Last alias"] },
    ]} formatAmount={amount => `₹${amount.toFixed(2)}`} />);
    expect(markup).toContain("Last mandate");
    expect(markup).toContain("2027-01-15");
    expect(markup).toContain("₹2009.00");
    expect(markup).toContain("<summary>2 narration variants</summary>");
    expect(markup).not.toMatch(/<details\s+open/);
  });
  it("falls back to a narration variant when the schedule label is empty", () => {
    const markup = renderToStaticMarkup(<PlanSchedule dues={[{ sourceIds: ["one"], dueDate: "2027-01-15", amount: 2009, description: " ", aliases: ["Fallback narration", "Another variant"] }]} formatAmount={String} />);
    expect(markup).toContain("<b>Fallback narration</b>");
  });
});
