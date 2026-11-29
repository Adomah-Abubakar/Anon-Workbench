import { Button } from "@heroui/react";
import { X } from "lucide-react";
import { useEffect, useRef } from "react";
import { useWorkspace } from "../../app/WorkspaceContext";
import { CandidateDetails } from "../../features/demo/CandidateDetails";
import { AppearancePanel } from "../../features/appearance/AppearancePanel";
import { RetentionSettings } from "../../features/projects/RetentionSettings";
export function WorkspaceDialog() {
  const { modal, setModal, busy, go, restoreDemo } =
    useWorkspace();

  const dialogRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (modal && dialogRef.current && !dialogRef.current.open)
      dialogRef.current.showModal();
  }, [modal]);
  return (
    <dialog
      ref={dialogRef}
      className="modal-backdrop"
      aria-labelledby="modal-title"
      onCancel={() => setModal(null)}
      onClick={(e) => {
        if (e.target === e.currentTarget) setModal(null);
      }}
    >
      <section className="modal-panel">
        <div className="panel-heading">
          <h2 id="modal-title">
            {modal === "help"
              ? "About this first draft"
              : modal === "settings"
                ? "Workspace settings"
                : modal === "appearance"
                  ? "Workspace appearance"
                  : "Candidate details"}
          </h2>
          <button
            className="icon-button"
            aria-label="Close dialog"
            autoFocus
            onClick={() => setModal(null)}
          >
            <X size={21} />
          </button>
        </div>
        {modal === "appearance" ? (
          <AppearancePanel />
        ) : modal === "inspect" ? (
          <CandidateDetails />
        ) : modal === "help" ? (
          <div className="modal-copy">
            <p>
              AnonWorkbench brings dataset profiling, privacy classification,
              experiment design, and anonymization evidence into one workspace.
            </p>
            <p>
              CSV uploads and selected Excel worksheets are profiled by Flask.
              Confirmed schemas and preparation policies are validated again by
              Python before scientific execution. Only the synthetic design demo
              uses illustrative metrics.
            </p>
            <p>
              Real CSV and Excel uploads are sent to the local Python service
              and held in process memory. Configuration and successful/failed trial evidence
              survive refresh and restart in SQLite. Upload inactivity and CSV retention
              default to 12 hours and can be configured below. A restart clears records and CSVs,
              not saved reports. Open a saved project to view its analyses; re-upload only to inspect data or run again. This prototype is not
              approved for public hosting.
            </p>
            <Button
              variant="outline"
              onPress={() => {
                setModal(null);
                go("Dataset");
              }}
            >
              Explore dataset workspace
            </Button>
          </div>
        ) : (
          <div className="modal-copy">
            <p>
              Local Flask connection, with session-scoped in-memory uploads and
              CSV files. SQLite saves your latest configuration and each accepted trial's
              submitted settings, outcome and analysis. Raw records and CSV contents
              are not stored in SQLite. Forgetting the upload clears its in-memory
              CSVs but keeps saved analyses. Deleting a project also deletes its saved trial reports.
            </p>
            <Button variant="outline" onPress={() => setModal("appearance")}>
              Customize appearance
            </Button>
            <RetentionSettings />
            <Button variant="outline" isDisabled={busy} onPress={restoreDemo}>
              Forget upload & restore demo
            </Button>
          </div>
        )}
        <div className="modal-footer">
          <Button onPress={() => setModal(null)}>Done</Button>
        </div>
      </section>
    </dialog>
  );
}
