import type { RunReport, TrialPlot } from "../../api";

export function TrialSelector({
  report,
  reports,
  onSelect,
}: {
  report: RunReport;
  reports: TrialPlot[];
  onSelect: (id: string) => void;
}) {
  return (
    <div className="computed-trial-selector">
      <label className="field">
        <span>Completed trial</span>
        <select
          aria-label="Select completed trial"
          value={report.run_id}
          onChange={(event) => onSelect(event.target.value)}
        >
          {reports.map((run, index) => (
            <option key={run.run_id} value={run.run_id}>
              Trial {run.trial_number ?? index + 1} · k={run.configuration.parameters.k}, C=
              {run.configuration.parameters.clusters}, λ=
              {run.configuration.parameters.lambda}
            </option>
          ))}
        </select>
      </label>
      <p>
        {report.dataset_name} · {report.records.toLocaleString()} records ·{" "}
        {report.seconds.toFixed(2)} seconds
      </p>
    </div>
  );
}
