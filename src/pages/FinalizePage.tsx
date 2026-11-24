import { ConnectedResults } from "../ConnectedResults";
import { useWorkspace } from "../app/WorkspaceContext";
import { DemoFinalize } from "../features/demo/DemoFinalize";

export function FinalizePage() {
  const { dataset, tab, reports, selectedRun, setSelectedRun } = useWorkspace();

  return (
    <>
      {!dataset.demo ? (
        <ConnectedResults
          reports={reports}
          selected={selectedRun}
          onSelect={setSelectedRun}
          tab={tab}
          finalize
        />
      ) : (
        <DemoFinalize />
      )}
    </>
  );
}
