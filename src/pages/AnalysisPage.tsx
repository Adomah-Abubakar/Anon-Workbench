import { useWorkspace } from "../app/WorkspaceContext";
import { WorkspaceStats } from "../components/WorkspaceStats";
import { ConnectedResults } from "../ConnectedResults";
import { DemoAnalysis } from "../features/demo/DemoAnalysis";
import { AnalysisTabs } from "../features/results/AnalysisTabs";
import { analysisTabId } from "../features/results/analysisTabs";
import { TrialHistory } from "../features/results/TrialHistory";
import { TrialComparison } from "../features/results/TrialComparison";
import "../features/results/workflow-results.css";

export function AnalysisPage() {
  const { dataset, tab, setTab, reports, selectedRun, setSelectedRun, comparisonReports, reportLoading, historyError, ledger, projectId } =
    useWorkspace();

  return (
    <>
      <WorkspaceStats />
      <AnalysisTabs selected={tab} onSelect={setTab} demo={dataset.demo} />
      {historyError && <p role="alert" className="validation-errors">{historyError}</p>}
      <div
        id="analysis-panel"
        className="analysis-tab-panel"
        role="tabpanel"
        aria-labelledby={analysisTabId(tab)}
        tabIndex={0}
      >
        {!dataset.demo && tab === "Comparison" && <TrialComparison key={projectId} trials={ledger.trials} selected={selectedRun} onSelect={setSelectedRun} />}
        {!dataset.demo ? (
          <ConnectedResults
            reports={reports}
            selected={selectedRun}
            onSelect={setSelectedRun}
            tab={tab}
            comparisonReports={comparisonReports}
            reportLoading={reportLoading}
            history={<TrialHistory />}
          />
        ) : (
          <DemoAnalysis />
        )}
      </div>
    </>
  );
}
