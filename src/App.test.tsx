import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import App from "./App";

describe("initial dashboard", () => {
  it("starts with labeled synthetic data and populated dashboard and schedule", () => {
    const markup = renderToStaticMarkup(<App />);
    expect(markup).toContain("Showing synthetic demo data");
    expect(markup).toContain("Load Synthetic Demo Data");
    expect(markup).toContain("₹85,000.00");
    expect(markup).toContain("Food &amp; Dining");
    expect(markup).toContain("NACH EMI HOME LOAN");
  });
});
