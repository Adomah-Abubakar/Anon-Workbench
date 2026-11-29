import { ConnectedResults } from "../ConnectedResults";
import { useWorkspace } from "../app/WorkspaceContext";
import { DemoFinalize } from "../features/demo/DemoFinalize";
import { ProjectExports } from "../features/results/ProjectExports";
import "../features/results/workflow-results.css";

export function FinalizePage() {
  const { dataset, tab, reports, selectedRun, setSelectedRun, comparisonReports, reportLoading, selectedDownload } = useWorkspace();

  return (
    <>
      {!dataset.demo ? (
        <><ConnectedResults
          reports={reports}
          selected={selectedRun}
          onSelect={setSelectedRun}
          tab={tab}
          finalize
          comparisonReports={comparisonReports}
          reportLoading={reportLoading}
          downloadState={selectedDownload}
        /><ProjectExports report={reports.find(r => r.run_id === selectedRun)} /></>
      ) : (
        <DemoFinalize />
      )}
    </>
  );
}
