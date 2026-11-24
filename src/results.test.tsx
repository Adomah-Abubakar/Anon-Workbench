import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AnalysisTabs } from "./features/results/AnalysisTabs";
import { buildTradeoff } from "./features/results/tradeoff";
import { TrialTradeoffChart } from "./features/results/TrialTradeoffChart";
import { makeReport } from "./test-fixtures/report";

describe("real completed-trial chart", () => {
  it("plots actual IL and record-based HA percentage without changing the report", () => {
    const base = makeReport();
    const report = makeReport({
      records: 20,
      privacy: { ...base.privacy, homogeneity_attack_records: 5 },
    });
    const original = JSON.stringify(report);
    const plot = buildTradeoff([report], report);
    expect(plot.points[0].il).toBe(0.5);
    expect(plot.points[0].exposure).toBe(25);
    expect(JSON.stringify(report)).toBe(original);
  });
  it("shows one zero-exposure trial and IL above 1 without clipping", () => {
    const base = makeReport();
    const report = makeReport({
      metrics: { ...base.metrics, information_loss: 1.4 },
    });
    const plot = buildTradeoff([report], report);
    expect(plot.xMax).toBeGreaterThan(1.4);
    expect(plot.yMax).toBeGreaterThan(0);
    expect(plot.points[0].exposure).toBe(0);
    const html = renderToStaticMarkup(
      <TrialTradeoffChart
        reports={[report]}
        selected={report}
        onSelect={() => {}}
      />,
    );
    expect(html).toContain('class="computed-tradeoff-svg"');
    expect(html).toContain("One completed trial is shown");
    expect(html).toContain("1.400000");
    expect(html).not.toMatch(/NaN|Infinity/);
    expect(html).not.toContain("Illustrative");
  });
  it("retains coincident trials without jitter or invented data", () => {
    const one = makeReport();
    const two = makeReport({
      run_id: "synthetic-run-2",
      configuration: {
        ...one.configuration,
        parameters: { ...one.configuration.parameters, lambda: 0.25 },
      },
    });
    const plot = buildTradeoff([one, two], two);
    expect(plot.groups).toHaveLength(1);
    expect(plot.groups[0]).toHaveLength(2);
    expect(plot.points.map((p) => [p.il, p.exposure])).toEqual([
      [0.5, 0],
      [0.5, 0],
    ]);
    const html = renderToStaticMarkup(
      <TrialTradeoffChart
        reports={[one, two]}
        selected={two}
        onSelect={() => {}}
      />,
    );
    expect(html).toContain("×2");
    expect(html).toContain('aria-label="View trial 1 on graph"');
    expect(html).toContain('aria-label="View trial 2 on graph"');
    expect(html).toContain("not ranked");
  });
  it("does not compare different sources, preparation schemas, record counts or invalid measurements", () => {
    const selected = makeReport();
    const reports = [
      selected,
      makeReport({ dataset_id: "other" }),
      makeReport({ source_sha256: "different" }),
      makeReport({ records: 2 }),
      makeReport({ records: 0 }),
      makeReport({ metrics: { ...selected.metrics, information_loss: NaN } }),
      makeReport({
        privacy: { ...selected.privacy, homogeneity_attack_records: 5 },
      }),
      makeReport({
        configuration: {
          ...selected.configuration,
          attributes: [
            {
              name: "age",
              type: "Numerical",
              role: "Quasi-identifier",
              missing: 0,
              distinct: 4,
              policy: "Explicit state",
            },
          ],
        },
      }),
    ];
    const plot = buildTradeoff(reports, selected);
    expect(plot.points).toHaveLength(1);
    expect(plot.omitted).toBe(7);
  });
  it("renders an explicit empty plot state rather than demo points", () => {
    const report = makeReport();
    const html = renderToStaticMarkup(
      <TrialTradeoffChart reports={[]} selected={report} onSelect={() => {}} />,
    );
    expect(html).toContain("No comparable finite results");
    expect(html).not.toContain("computed-chart-point");
  });
});

describe("analysis tab semantics", () => {
  it("puts provenance in its own real-results tab and labels the active panel", () => {
    const html = renderToStaticMarkup(
      <AnalysisTabs
        selected="Preparation & provenance"
        onSelect={() => {}}
        demo={false}
      />,
    );
    expect(html).toContain("Preparation &amp; provenance");
    expect(html.match(/aria-controls="analysis-panel"/g)).toHaveLength(5);
    expect(html.match(/aria-selected="true"/g)).toHaveLength(1);
    expect(html.match(/tabindex="0"/g)).toHaveLength(1);
  });
  it("does not invent provenance for synthetic demo results", () => {
    const html = renderToStaticMarkup(
      <AnalysisTabs selected="Comparison" onSelect={() => {}} demo={true} />,
    );
    expect(html).not.toContain("Preparation &amp; provenance");
    expect(html.match(/role="tab"/g)).toHaveLength(4);
  });
});
