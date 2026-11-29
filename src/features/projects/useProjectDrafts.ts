import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiRequest, ApiError, requireCurrentInputRevision, type Parameters } from "../../api";
import { download, type Dataset } from "../../data";
import type { WorkflowPage } from "../../app/workflow";
import { readProjectBackup } from "./backupFile";
import {
  makeDraft,
  draftSignature,
  type Project,
  type ProjectList,
} from "./projectDraft";

export function useProjectDrafts(
  dataset: Dataset,
  parameters: Parameters,
  confirmed: boolean,
  page: WorkflowPage,
  backend: string,
) {
  const [catalog, setCatalog] = useState<ProjectList>({
    projects: [],
    configuration_bytes: 0,
    database_bytes: 0,
  });
  const [project, setProject] = useState<Project | null>(null);
  const [pendingProject, setPending] = useState<Project | null>(null);
  const [saveStatus, setStatus] = useState("No draft open");
  const [projectError, setError] = useState("");
  const [working, setWorking] = useState(false);
  const draft = useMemo(
    () => makeDraft(dataset, parameters, confirmed, page),
    [dataset, parameters, confirmed, page],
  );
  const current = useRef({ dataset, draft });
  current.current = { dataset, draft };
  const binding = useRef<{ project: Project; datasetId: string } | null>(null);
  const pending = useRef<Project | null>(null);
  const saved = useRef("");
  const flight = useRef<Promise<void> | null>(null);
  const conflict = useRef(false);
  const deleted = useRef(false);
  const creation = useRef<{ datasetId: string; requestId: string } | null>(
    null,
  );
  const refreshProjects = useCallback(async () => {
    setCatalog(await apiRequest<ProjectList>("/projects"));
  }, []);

  const flushDraft = useCallback(async () => {
    if (flight.current) return flight.current;
    const operation = async () => {
      while (true) {
        const { dataset: d, draft } = current.current;
        if (d.demo || !d.id || pending.current || conflict.current) return;
        const signature = draftSignature(d.id, draft);
        if (signature === saved.current) return;
        setStatus("Saving…");
        setError("");
        const bound =
          binding.current?.datasetId === d.id ? binding.current.project : null;
        if (!bound && creation.current?.datasetId !== d.id)
          creation.current = {
            datasetId: d.id,
            requestId: crypto.randomUUID().replaceAll("-", ""),
          };
        try {
          const result = await apiRequest<Project>(
            bound ? `/projects/${bound.id}` : "/projects",
            {
              method: bound ? "PUT" : "POST",
              body: JSON.stringify(
                bound
                  ? { revision: bound.revision, draft }
                  : {
                      dataset_id: d.id,
                      draft,
                      request_id: creation.current!.requestId,
                    },
              ),
            },
          );
          binding.current = { project: result, datasetId: d.id };
          saved.current = draftSignature(d.id, result.draft);
          setProject(result);
          setStatus("Saved");
          void refreshProjects().catch(() => {});
        } catch (error) {
          if (
            error instanceof ApiError &&
            (error.status === 409 || error.status === 404)
          )
            conflict.current = true;
          setStatus("Not saved");
          setError(
            error instanceof Error
              ? error.message
              : "Could not save the project draft.",
          );
          throw error;
        }
      }
    };
    flight.current = operation().finally(() => {
      flight.current = null;
    });
    return flight.current;
  }, [refreshProjects]);

  const serialized = useMemo(
    () => draftSignature(dataset.id, draft),
    [dataset.id, draft],
  );
  useEffect(() => {
    if (dataset.demo || !dataset.id || pendingProject || backend !== "online") return;
    if (serialized !== saved.current && !conflict.current)
      setStatus("Unsaved changes");
    const timer = window.setTimeout(() => {
      void flushDraft().catch(() => {});
    }, 650);
    return () => window.clearTimeout(timer);
  }, [serialized, dataset.demo, pendingProject, backend, flushDraft]);

  useEffect(() => {
    if (backend !== "online") return;
    void refreshProjects().catch((error) => setError(error.message));
    // Retry transient failures, including local API restart, without making a new version per keystroke.
    const timer = window.setInterval(() => {
      void flushDraft().catch(() => {});
    }, 15000);
    return () => window.clearInterval(timer);
  }, [backend, refreshProjects, flushDraft]);

  useEffect(() => {
    const hide = () => {
      if (document.visibilityState === "hidden")
        void flushDraft().catch(() => {});
    };
    const leave = (event: BeforeUnloadEvent) => {
      const c = current.current;
      if (
        !c.dataset.demo &&
        !!c.dataset.id &&
        !pending.current &&
        !deleted.current &&
        draftSignature(c.dataset.id, c.draft) !== saved.current
      ) {
        event.preventDefault();
      }
    };
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("beforeunload", leave);
    return () => {
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("beforeunload", leave);
    };
  }, [flushDraft]);

  async function openProject(id: string) {
    setWorking(true);
    try {
      if (!conflict.current) await flushDraft();
      const result = await apiRequest<Project>(`/projects/${id}`);
      pending.current = result;
      setPending(result);
      binding.current = null;
      setProject(null);
      conflict.current = false;
      deleted.current = false;
      setError("");
      setStatus("Waiting for original file");
      return result;
    } finally {
      setWorking(false);
    }
  }

  async function matchDataset(uploaded: Dataset) {
    if (!pending.current) {
      binding.current = null;
      saved.current = "";
      conflict.current = false;
      deleted.current = false;
      setProject(null);
      return null;
    }
    const restore = pending.current;
    if (!restore.id) requireCurrentInputRevision(await apiRequest<{ import_revision?: number }>("/health"));
    const result = await apiRequest<Project>(
      restore.id ? `/projects/${restore.id}/restore` : "/projects/import",
      {
        method: "POST",
        body: JSON.stringify(
          restore.id
            ? { dataset_id: uploaded.id }
            : {
                dataset_id: uploaded.id,
                backup: {
                  format_version: 2,
                  source: restore.source,
                  draft: restore.draft,
                },
              },
        ),
      },
    );
    binding.current = { project: result, datasetId: uploaded.id! };
    pending.current = null;
    setPending(null);
    setProject(result);
    saved.current = "";
    setError("");
    return result;
  }

  async function deleteProject(id: string) {
    setWorking(true);
    try {
      if (flight.current) await flight.current;
      await apiRequest(`/projects/${id}`, { method: "DELETE" });
      if (binding.current?.project.id === id) {
        // Do not immediately recreate the deleted draft while its upload is still open.
        binding.current = null;
        setProject(null);
        conflict.current = true;
        deleted.current = true;
        setStatus("Draft deleted");
      }
      if (pending.current?.id === id) {
        pending.current = null;
        setPending(null);
        setStatus("No draft open");
      }
      await refreshProjects();
    } finally {
      setWorking(false);
    }
  }

  function closeProject() {
    pending.current = null;
    setPending(null);
    binding.current = null;
    setProject(null);
    conflict.current = false;
    deleted.current = false;
    saved.current = "";
    setStatus("No draft open");
    setError("");
  }

  async function exportProjectBackup() {
    // A portable backup must also work offline or after a conflict, and must contain
    // the user's current unsaved edits, not merely the last successfully saved row.
    const { dataset: d, draft } = current.current;
    const p = pending.current ?? binding.current?.project;
    const imported = d.source_import;
    const source =
      p?.source ??
      (!d.demo && d.checksum && imported
        ? {
            name: d.name,
            checksum: d.checksum,
            records: d.rows.length,
            source_import: Object.fromEntries(
              Object.entries(imported).filter(([key]) => key !== "notes"),
            ),
          }
        : null);
    if (!source)
      throw new Error("Upload a dataset to create a project backup first.");
    download(
      "anonworkbench-project.json",
      JSON.stringify(
        { format_version: 2, source, draft: pending.current?.draft ?? draft },
        null,
        2,
      ),
    );
  }

  async function openBackup(file: File) {
    const value = await readProjectBackup(file);
    await flushDraft();
    const p: Project = {
      id: "",
      revision: 0,
      created: 0,
      updated: 0,
      source: value.source,
      draft: value.draft,
    };
    pending.current = p;
    setPending(p);
    binding.current = null;
    setProject(null);
    conflict.current = false;
    deleted.current = false;
    setError("");
    setStatus("Waiting for original file");
    return p;
  }

  return {
    currentDraftIsSaved: () => {
      const c = current.current;
      return c.dataset.demo || !c.dataset.id || !!pending.current ||
        saved.current === draftSignature(c.dataset.id, c.draft);
    },
    boundProjectId: () => binding.current?.project.id ?? null,
    catalog,
    project,
    pendingProject,
    saveStatus,
    projectError,
    projectWorking: working,
    flushDraft,
    refreshProjects,
    openProject,
    matchDataset,
    deleteProject,
    closeProject,
    exportProjectBackup,
    openBackup,
  };
}
