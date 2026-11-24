import { useWorkspace } from "../app/WorkspaceContext";
import { WorkspaceStats } from "../components/WorkspaceStats";
import { ConnectedResults } from "../ConnectedResults";
import { DemoAnalysis } from "../features/demo/DemoAnalysis";
import { AnalysisTabs } from "../features/results/AnalysisTabs";
import { analysisTabId } from "../features/results/analysisTabs";

export function AnalysisPage() {
  const { dataset, tab, setTab, reports, selectedRun, setSelectedRun } =
    useWorkspace();

  return (
    <>
      <WorkspaceStats />
      <AnalysisTabs selected={tab} onSelect={setTab} demo={dataset.demo} />
      <div
        id="analysis-panel"
        className="analysis-tab-panel"
        role="tabpanel"
        aria-labelledby={analysisTabId(tab)}
        tabIndex={0}
      >
        {!dataset.demo ? (
          <ConnectedResults
            reports={reports}
            selected={selectedRun}
            onSelect={setSelectedRun}
            tab={tab}
          />
        ) : (
          <DemoAnalysis />
        )}
      </div>
    </>
  );
}
