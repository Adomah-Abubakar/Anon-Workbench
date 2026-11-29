import { useRef } from "react";
import { Button } from "@heroui/react";
import { FolderOpen, Download, Trash2, Upload } from "lucide-react";
import { useWorkspace } from "../../app/WorkspaceContext";
import { Panel } from "../../components/ui";
import { formatBytes } from "./projectDraft";
import "./projects.css";

export function SavedProjects() {
  const {
    catalog,
    openSavedProject,
    removeSavedProject,
    projectWorking,
    busy,
    backend,
    importProjectBackup,
    exportProjectBackup,
    project,
    pendingProject,
    setNotice,
  } = useWorkspace();
  const input = useRef<HTMLInputElement>(null);
  return (
    <Panel className="saved-projects">
      <div className="panel-heading">
        <div>
          <h2>Saved projects</h2>
          <p>Resume your attribute register without starting again.</p>
        </div>
        <FolderOpen size={21} />
      </div>
      <div className="project-content">
        <p>
          Configuration and trial evidence are saved in SQLite until you delete them.
          Open a project to view saved analyses without re-uploading records.
          Source data and anonymized CSV contents are not stored here; re-upload the original data to run again.
        </p>
        <p>
          Import configuration backup accepts a .json file exported using
          Backup. For a CSV or Excel dataset, choose Dataset in the sidebar.
        </p>
        <div className="button-row">
          <Button
            variant="outline"
            isDisabled={busy || projectWorking || backend !== "online"}
            onPress={() => input.current?.click()}
          >
            <Upload size={15} />
            Import configuration backup
          </Button>
          {(project || pendingProject) && (
            <Button
              variant="outline"
              onPress={() => {
                void exportProjectBackup().catch((e) => setNotice(e.message));
              }}
            >
              <Download size={15} />
              Export project backup
            </Button>
          )}
          <input
            className="sr-only"
            aria-label="Import configuration backup"
            type="file"
            accept=".json,application/json"
            ref={input}
            onChange={(e) => {
              void importProjectBackup(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </div>
        {catalog.projects.length ? (
          <ul className="project-list">
            {catalog.projects.map((p) => (
              <li key={p.id}>
                <div>
                  <strong>{p.name}</strong>
                  <small>
                    {p.records.toLocaleString()} records ·{" "}
                    {p.columns.toLocaleString()} attributes ·{" "}
                    {p.schema_confirmed
                      ? "Register confirmed"
                      : "Draft register"}
                  {typeof p.trial_count === "number" ? ` · ${p.trial_count} saved trials` : ""}
                  </small>
                  <small>
                    Saved {new Date(p.updated * 1000).toLocaleString()} ·{" "}
                    {formatBytes(p.bytes)}
                  </small>
                </div>
                <div className="button-row">
                  <Button
                    variant="outline"
                    isDisabled={busy || projectWorking || backend !== "online"}
                    onPress={() => {
                      void openSavedProject(p.id);
                    }}
                  >
                    Open project
                  </Button>
                  <button
                    className="icon-button"
                    disabled={busy || projectWorking || backend !== "online"}
                    aria-label={`Delete saved project ${p.name}`}
                    title="Delete project and saved trial evidence"
                    onClick={() => {
                      void removeSavedProject(p.id);
                    }}
                  >
                    <Trash2 size={17} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="project-empty">
            {backend === "online"
              ? "Your first project will be saved automatically after importing a dataset."
          : "Connect the Python service to load saved projects."}
          </p>
        )}
        <small>
          {catalog.projects.length} saved projects ·{" "}
          {formatBytes(catalog.configuration_bytes)} configuration ·{" "}
          {formatBytes(catalog.database_bytes)} SQLite file (includes shared
          overhead and reusable space). No autosave version history.
        </small>
      </div>
    </Panel>
  );
}
