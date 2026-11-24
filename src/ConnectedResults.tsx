import type { RunReport } from "./api";
import { AttributeImpact } from "./features/results/AttributeImpact";
import { GroupAnalysis } from "./features/results/GroupAnalysis";
import { PrivacyComparison } from "./features/results/PrivacyComparison";
import { ReportProvenance } from "./features/results/ReportProvenance";
import { ReportSummary } from "./features/results/ReportSummary";
import { ReviewedDownloads } from "./features/results/ReviewedDownloads";
import { RunHistory } from "./features/results/RunHistory";
import { TrialSelector } from "./features/results/TrialSelector";
import { TrialTradeoffChart } from "./features/results/TrialTradeoffChart";
import "./features/results/results.css";
export function ConnectedResults({
  reports,
  selected,
  onSelect,
  tab,
  finalize = false,
}: {
  reports: RunReport[];
  selected: string;
  onSelect: (id: string) => void;
  tab: string;
  finalize?: boolean;
}) {
  const report =
    reports.find((value) => value.run_id === selected) ?? reports.at(-1);
  if (!report)
    return (
      <section className="panel empty">
        <h2>No scientific results for this dataset yet</h2>
        <p>
          Confirm the roles, resolve missing values, then run a trial from
          Experiments. The Python API will calculate results from this dataset.
        </p>
      </section>
    );
  return (
    <>
      {!finalize && (
        <TrialSelector report={report} reports={reports} onSelect={onSelect} />
      )}
      {(finalize || tab === "Comparison") && (
        <>
          {!finalize && (
            <TrialTradeoffChart
              reports={reports}
              selected={report}
              onSelect={onSelect}
            />
          )}
          <ReportSummary
            report={report}
            reports={reports}
            onSelect={onSelect}
            finalize={finalize}
          />
          {!finalize && <PrivacyComparison report={report} />}
        </>
      )}
      {!finalize && tab === "Attribute impact" && (
        <AttributeImpact report={report} />
      )}
      {!finalize && tab === "Group analysis" && (
        <GroupAnalysis report={report} />
      )}
      {!finalize && tab === "Run history" && (
        <RunHistory
          reports={reports}
          onSelect={onSelect}
          selected={report.run_id}
        />
      )}
      {(finalize || tab === "Preparation & provenance") && (
        <ReportProvenance report={report} />
      )}
      {finalize && <ReviewedDownloads key={report.run_id} report={report} />}
    </>
  );
}
