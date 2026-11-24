import { useId } from "react";
import type { RunReport } from "../../api";
import { buildTradeoff } from "./tradeoff";
import "./results.css";

export function TrialTradeoffChart({
  reports,
  selected,
  onSelect,
}: {
  reports: RunReport[];
  selected: RunReport;
  onSelect: (id: string) => void;
}) {
  const titleId = useId();
  const descriptionId = useId();
  const plot = buildTradeoff(reports, selected);
  const left = 88,
    right = 680,
    top = 30,
    bottom = 280;
  const x = (value: number) => left + ((right - left) * value) / plot.xMax;
  const y = (value: number) => bottom - ((bottom - top) * value) / plot.yMax;
  return (
    <section className="panel computed-tradeoff" aria-labelledby={titleId}>
      <div className="panel-heading">
        <div>
          <h2 id={titleId}>Privacy–utility trade-off</h2>
          <p>
            Completed Python trials · lower information loss and lower HA
            exposure are preferred.
          </p>
        </div>
        <span className="badge">
          {plot.points.length} computed{" "}
          {plot.points.length === 1 ? "trial" : "trials"}
        </span>
      </div>
      {plot.points.length ? (
        <>
          <svg
            className="computed-tradeoff-svg"
            viewBox="0 0 720 350"
            role="img"
            aria-labelledby={titleId}
            aria-describedby={descriptionId}
          >
            <desc id={descriptionId}>
              Information loss versus HA-exposed records as a percentage of this
              dataset. Points are completed trials, not demonstration data. Use
              the trial buttons below to select any point, including overlapping
              trials.
            </desc>
            {Array.from({ length: 6 }, (_, index) => {
              const xTick = (plot.xMax * index) / 5,
                yTick = (plot.yMax * index) / 5;
              return (
                <g key={index}>
                  <line x1={x(xTick)} x2={x(xTick)} y1={top} y2={bottom} />
                  <text x={x(xTick)} y={bottom + 27} textAnchor="middle">
                    {xTick.toFixed(plot.xMax < 0.1 ? 3 : 2)}
                  </text>
                  <line x1={left} x2={right} y1={y(yTick)} y2={y(yTick)} />
                  <text x={left - 15} y={y(yTick) + 4} textAnchor="end">
                    {yTick.toFixed(1)}
                  </text>
                </g>
              );
            })}
            <text
              className="computed-axis-label"
              x={(left + right) / 2}
              y="338"
              textAnchor="middle"
            >
              Information loss (IL)
            </text>
            <text
              className="computed-axis-label"
              transform="translate(20 155) rotate(-90)"
              textAnchor="middle"
            >
              HA-exposed records (%)
            </text>
            {plot.groups.map((group) => {
              const first = group[0];
              const current = group.findIndex(
                (point) => point.report.run_id === selected.run_id,
              );
              const next = group[(current + 1) % group.length];
              const selectedGroup = current >= 0;
              const label = group
                .map((point) => `Trial ${point.trial}`)
                .join(", ");
              return (
                <g
                  key={`${first.il}:${first.exposure}`}
                  className="computed-chart-point"
                  role="button"
                  tabIndex={0}
                  aria-label={`Select ${label}: IL ${first.il.toFixed(6)}, HA exposure ${first.exposure.toFixed(2)}%`}
                  onClick={() => onSelect(next.report.run_id)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      onSelect(next.report.run_id);
                    }
                  }}
                >
                  <title>{`${label}: IL ${first.il.toFixed(6)}; HA ${first.report.privacy.homogeneity_attack_records}/${first.report.records} (${first.exposure.toFixed(2)}%)${group.length > 1 ? "; repeated coordinates, click to cycle trials" : ""}`}</title>
                  <circle
                    cx={x(first.il)}
                    cy={y(first.exposure)}
                    r="17"
                    fill="transparent"
                  />
                  {selectedGroup && (
                    <circle
                      className="computed-point-ring"
                      cx={x(first.il)}
                      cy={y(first.exposure)}
                      r="12"
                    />
                  )}
                  <circle
                    className={
                      selectedGroup
                        ? "computed-point selected"
                        : "computed-point"
                    }
                    cx={x(first.il)}
                    cy={y(first.exposure)}
                    r="6"
                  />
                  {group.length > 1 && (
                    <text
                      x={x(first.il) - 15}
                      y={y(first.exposure) - 17}
                      textAnchor="end"
                    >
                      ×{group.length}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
          <div
            className="computed-trial-buttons"
            aria-label="Select a plotted trial"
          >
            {plot.points.map((point) => (
              <button
                key={point.report.run_id}
                aria-label={`View trial ${point.trial} on graph`}
                aria-pressed={point.report.run_id === selected.run_id}
                onClick={() => onSelect(point.report.run_id)}
              >
                <strong>Trial {point.trial}</strong>
                <span>
                  IL {point.il.toFixed(4)} · HA{" "}
                  {point.report.privacy.homogeneity_attack_records}/
                  {point.report.records}
                </span>
              </button>
            ))}
          </div>
        </>
      ) : (
        <p className="computed-chart-note">
          No comparable finite results are available to plot. Review the
          selected report.
        </p>
      )}
      <div className="computed-chart-note">
        {plot.points.length === 1 && (
          <p>
            One completed trial is shown. Run another configuration to compare
            actual results.
          </p>
        )}
        {plot.groups.some((group) => group.length > 1) && (
          <p>
            Some trials share exactly the same coordinates. Their count is shown
            on the point; use the trial buttons to select each without moving
            the measured values.
          </p>
        )}
        {plot.omitted > 0 && (
          <p>
            {plot.omitted} incompatible or invalid{" "}
            {plot.omitted === 1 ? "report is" : "reports are"} not plotted.
            Comparisons require the same dataset and preparation schema.
          </p>
        )}
        <p>
          HA exposure counts records homogeneous for at least one sensitive
          attribute. It is not a complete privacy guarantee. Objective values
          with different λ weights are not ranked.
        </p>
      </div>
    </section>
  );
}
