import type { RunReport, RunStatus, TrialPlot } from "./api";
import type { ReactNode } from "react";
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
  comparisonReports,
  history,
  reportLoading = false,
  downloadState,
}: {
  reports: RunReport[];
  selected: string;
  onSelect: (id: string) => void;
  tab: string;
  finalize?: boolean;
  comparisonReports?: TrialPlot[];
  history?: ReactNode;
  reportLoading?: boolean;
  downloadState?: Pick<RunStatus, "id" | "csv_available" | "csv_expires_at"> | null;
}) {
  const report =
    selected ? reports.find((value) => value.run_id === selected) : history || comparisonReports ? undefined : reports.at(-1);
  if (!finalize && tab === "Run history" && history) return <>{history}</>;
  if (reportLoading && !report) return <section className="panel empty" role="status">Loading saved analysis…</section>;
  if (!report)
    return (
      <section className="panel empty">
        <h2>No completed trial selected</h2>
        <p>
          Open Run history to view saved outcomes, including failed and archived
          trials. To start a new trial, upload the original dataset, confirm its
          roles and missing-value policies, then open Experiments.
        </p>
      </section>
    );
  return (
    <>
      {!finalize && (
        <TrialSelector report={report} reports={comparisonReports ?? reports} onSelect={onSelect} />
      )}
      {(finalize || tab === "Comparison") && (
        <>
          {!finalize && (
            <TrialTradeoffChart
              reports={comparisonReports ?? reports}
              selected={report}
              onSelect={onSelect}
            />
          )}
          <ReportSummary
            report={report}
            reports={comparisonReports ?? reports}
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
      {finalize && <ReviewedDownloads key={report.run_id} report={report} availability={downloadState} />}
    </>
  );
}
