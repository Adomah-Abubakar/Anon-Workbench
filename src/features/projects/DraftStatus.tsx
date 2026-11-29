import { Button } from "@heroui/react";
import { useWorkspace } from "../../app/WorkspaceContext";
import "./projects.css";

export function DraftStatus() {
  const {
    dataset,
    pendingProject,
    saveStatus,
    projectError,
    flushDraft,
    restoreDemo,
    go,
    setNotice,
    exportProjectBackup,
    busy,
    catalog,
  } = useWorkspace();
  if (dataset.demo && !pendingProject && !projectError)
    return catalog.projects.length ? (
      <section className="draft-status">
        <strong>{catalog.projects.length} saved projects available</strong>
        <Button variant="outline" onPress={() => go("Overview")}>
          Saved projects
        </Button>
      </section>
    ) : null;
  return (
    <section className="draft-status" aria-label="Project draft">
      <div>
        <strong role="status">
          {pendingProject
            ? `Resume: ${pendingProject.source.name}`
            : `Project draft: ${saveStatus}`}
        </strong>
        <p>
          {pendingProject
            ? pendingProject.id
              ? "Saved analyses are available in Analysis. To inspect data or run again, choose the original dataset below; its file contents and import layout must match."
              : "This backup restores configuration only. Choose the original dataset below to verify its contents and restore your selections."
            : "Configuration autosaves here · accepted trial outcomes save separately · Backup contains configuration only"}
        </p>
        {projectError && <p role="alert">{projectError}</p>}
      </div>
      <div className="button-row">
        {pendingProject ? (
          <>
          {pendingProject.id && <Button variant="outline" onPress={() => go("Analysis")}>View saved analyses</Button>}
          <Button variant="outline" onPress={() => { void exportProjectBackup().catch(e => setNotice(e.message)); }}>Backup configuration</Button>
          <Button
            variant="outline"
            isDisabled={busy}
            onPress={() => {
              void restoreDemo();
            }}
          >
            Cancel resume
          </Button>
          </>
        ) : (
          !dataset.demo && (
            <>
              <Button
                variant="outline"
                onPress={() => {
                  void flushDraft().catch((e) => setNotice(e.message));
                }}
              >
                Save now
              </Button>
              <Button
                variant="outline"
                onPress={() => {
                  void exportProjectBackup().catch((e) => setNotice(e.message));
                }}
              >
                Backup
              </Button>
            </>
          )
        )}
        <Button variant="outline" onPress={() => go("Overview")}>
          Saved projects
        </Button>
      </div>
    </section>
  );
}
