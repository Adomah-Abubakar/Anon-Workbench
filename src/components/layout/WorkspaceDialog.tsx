import { Button } from "@heroui/react";
import { X } from "lucide-react";
import { useEffect, useRef } from "react";
import { useWorkspace } from "../../app/WorkspaceContext";
import { CandidateDetails } from "../../features/demo/CandidateDetails";
import { AppearancePanel } from "../../features/appearance/AppearancePanel";
export function WorkspaceDialog() {
  const { modal, setModal, retention, setRetention, busy, go, restoreDemo } =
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
              and held in process memory. Inactive datasets expire after one
              hour (purged on the next API request); restarting the service
              clears all uploads and runs. Refreshing the page clears interface
              state, not server memory. This prototype is not approved for
              public hosting.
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
              runs. No accounts, persistent database or hosted access is
              configured. The button below forgets the active upload and its
              completed runs, then restores the synthetic demo.
            </p>
            <Button variant="outline" onPress={() => setModal("appearance")}>
              Customize appearance
            </Button>
            <label className="check-label">
              <input
                type="checkbox"
                checked={retention}
                onChange={(e) => setRetention(e.target.checked)}
              />
              Remember that this is a preview
            </label>
            <p>
              {retention
                ? "Acknowledged for this session. No dataset persistence is enabled."
                : "Uploaded records are never written to localStorage."}
            </p>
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
