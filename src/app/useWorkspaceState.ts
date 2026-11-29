import type { PaginationState } from "@tanstack/react-table";
import { useEffect, useState } from "react";
import { apiRequest, ApiError, uploadCsv, requireCurrentInputRevision, type RunReport, type RunStatus } from "../api";
import {
  candidates,
  configErrors,
  demoDataset,
  download,
  eligible,
  emptyDataset,
  type Attribute,
  type Dataset,
} from "../data";
import { classifyAttributes, type ClassificationPatch } from "../features/attributes/attributeRegister";
import { policyIssue } from "../features/preparation/preparationPlan";
import { useBackendConnection } from "./useBackendConnection";
import { useTrialPolling } from "./useTrialPolling";
import type { WorkflowPage } from "./workflow";
import { useExcelImport } from "../features/dataset/useExcelImport";
import { useTrialHistory } from "../features/results/useTrialHistory";
import { useWorkspaceRetention } from "../features/projects/useWorkspaceRetention";
import type { Project } from "../features/projects/projectDraft";
import { useProjectDrafts } from "../features/projects/useProjectDrafts";
import {
  makeDraft,
  restoreAttributes,
} from "../features/projects/projectDraft";
export function useWorkspaceState() {
  const [previewPagination, setPreviewPagination] = useState<PaginationState>({
    pageIndex: 0,
    pageSize: 8,
  });
  const [page, setPage] = useState<WorkflowPage>("Overview");
  const [dataset, setDataset] = useState<Dataset>(emptyDataset);
  const [selected, setSelected] = useState("C04");
  const [tab, setTab] = useState("Comparison");
  const [filter, setFilter] = useState("All results");
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState("");
  const [modal, setModal] = useState<
    "help" | "settings" | "inspect" | "appearance" | null
  >(null);
  const [mobileNav, setMobileNav] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [retention, setRetention] = useState(false);
  const { backend, setBackend } = useBackendConnection();
  const [uploading, setUploading] = useState(false);
  const [csvOptions, setCsvOptions] = useState({
    encoding: "auto",
    delimiter: "auto",
    header_row: 1,
  });
  const [submitting, setSubmitting] = useState(false);
  const [startingProject, setStartingProject] = useState(false);
  const [activeRun, setActiveRun] = useState<RunStatus | null>(null);
  const [reports, setReports] = useState<RunReport[]>([]);
  const [selectedRun, setSelectedRun] = useState("");
  const [config, setConfig] = useState({
    k: 20,
    clusters: 6,
    lambda: 0.01,
    population: 100,
    iterations: 100,
    seed: 42,
  });
  const candidate = candidates.find((c) => c.id === selected)!;
  const drafts = useProjectDrafts(dataset, config, confirmed, page, backend);
  const projectId = drafts.project?.id || drafts.pendingProject?.id || null;
  const history = useTrialHistory({ projectId, backend, selectedRun, setSelectedRun, reports, setReports, activeRun, setActiveRun });
  useEffect(() => { if (backend === "online") void drafts.refreshProjects().catch(() => {}); }, [projectId, history.ledger.total_count, backend, drafts.refreshProjects]);
  const busy =
    uploading ||
    submitting ||
    startingProject ||
    drafts.projectWorking ||
    activeRun?.status === "queued" ||
    activeRun?.status === "running";
  const errors = configErrors(
    dataset.rows.length,
    config.k,
    config.clusters,
    config.lambda,
    config.population,
    config.iterations,
  );
  if (
    !Number.isInteger(config.seed) ||
    config.seed < 0 ||
    config.seed > 2 ** 32 - 1
  )
    errors.push("Seed must be an integer from 0 to 4,294,967,295.");
  const qids = dataset.attributes.filter((a) => a.role === "Quasi-identifier");
  const sas = dataset.attributes.filter((a) => a.role === "Sensitive");
  const missingCells = dataset.attributes.reduce((s, a) => s + a.missing, 0);
  const unresolved = dataset.attributes.filter(
    (a) => policyIssue(a) !== null,
  );
  function go(name: WorkflowPage) {
    setPage(name);
    setQuery("");
    setMobileNav(false);
  }
  function updateAttribute(name: string, patch: Partial<Attribute>) {
    if (busy) return;
    setDataset((d) => ({
      ...d,
      attributes: d.attributes.map((a) =>
        a.name === name ? { ...a, ...patch } : a,
      ),
    }));
    if (patch.type || patch.role) setConfirmed(false);
    setReports([]);
    setSelectedRun("");
    setActiveRun(null);
  }
  function updateAttributes(names: readonly string[], patch: ClassificationPatch) {
    if (busy || !names.length || (!patch.role && !patch.type)) return;
    setDataset(d => classifyAttributes(d, names, patch));
    setConfirmed(false);
    // Historical reports remain immutable in SQLite; only the current view resets.
    setReports([]);
    setSelectedRun("");
    setActiveRun(null);
  }
  function exportConfig() {
    const selectedReport = reports.find(r => r.run_id === selectedRun);
    download(
      "anonworkbench-configuration.json",
      JSON.stringify(
        {
          format_version: 1,
          draft: makeDraft(dataset, config, confirmed, page),
          dataset: {
            name: dataset.name,
            rows: dataset.rows.length,
            synthetic: dataset.demo,
            source_sha256: dataset.checksum,
            source_import: dataset.source_import,
          },
          attributes: dataset.attributes,
          algorithm: "MO-OBAM scalar",
          parameters:
            page === "Finalize & Download" && !dataset.demo && selectedReport
              ? selectedReport.configuration.parameters
              : page === "Finalize & Download" && dataset.demo
                ? {
                    ...config,
                    k: candidate.k,
                    clusters: candidate.clusters,
                    lambda: candidate.lambda,
                  }
                : config,
          execution_status: "not_run",
          schema_confirmed: confirmed,
        },
        null,
        2,
      ),
    );
  }
  async function acceptDataset(uploaded: Dataset) {
    const previousId = dataset.id;
    let restored;
    try {
      await drafts.flushDraft();
      restored = await drafts.matchDataset(uploaded);
    } catch (error) {
      await apiRequest(`/datasets/${uploaded.id}`, { method: "DELETE" }).catch(
        () => {},
      );
      throw error;
    }
    setDataset(
      restored
        ? {
            ...uploaded,
            attributes: restoreAttributes(uploaded, restored.draft),
          }
        : uploaded,
    );
    setTab("Comparison");
    setConfirmed(restored?.draft.schema_confirmed ?? false);
    if (restored)
      setConfig(
        Object.fromEntries(
          Object.entries(restored.draft.parameters).map(([k, v]) => [
            k,
            v === null ? NaN : v,
          ]),
        ) as typeof config,
      );
    if (!restored) { setReports([]); setSelectedRun(""); setActiveRun(null); }
    if (previousId && previousId !== uploaded.id)
      void apiRequest(`/datasets/${previousId}?keep_artifacts=1`, { method: "DELETE" }).catch(() => {});
    setQuery("");
    setBackend("online");
    setPage(
      restored &&
        ["Attributes", "Preparation", "Experiments"].includes(
          restored.draft.page,
        )
        ? restored.draft.page
        : "Dataset",
    );
    setPreviewPagination({ pageIndex: 0, pageSize: 8 });
    return restored?.import_reused ? "Opened the existing matching project. No duplicate was created; its saved configuration and trial history were kept." : undefined;
  }
  const excelImport = useExcelImport({
    setUploading,
    setNotice,
    acceptDataset,
    savedImport: drafts.pendingProject?.source.source_import,
  });
  const workspaceRetention = useWorkspaceRetention(backend, projectId, dataset.id, excelImport.workbook?.id);
  async function startNewProject() {
    if (busy) return;
    setStartingProject(true);
    try {
      await drafts.flushDraft();
      if (!drafts.currentDraftIsSaved()) throw new Error("The current configuration is not safely saved. Use Backup configuration, then resolve the save conflict or reopen the saved project before starting a new one.");
      if (dataset.id) {
        const health = await apiRequest<{ trial_history_revision?: number }>("/health");
        if ((health.trial_history_revision ?? 0) < 1) throw new Error("Download old-session results and restart the updated Python backend before switching projects. This older backend cannot preserve trial reports and CSVs during a project switch.");
      }
      await excelImport.cancelExcel();
      if (dataset.id) await apiRequest(`/datasets/${dataset.id}?keep_artifacts=1`, { method: "DELETE" }).catch(error => {
        if (!(error instanceof ApiError && error.status === 404)) throw error;
      });
      drafts.closeProject();
      setDataset(emptyDataset());
      setReports([]); setSelectedRun(""); setActiveRun(null); setConfirmed(false);
      setConfig({ k: 20, clusters: 6, lambda: 0.01, population: 100, iterations: 100, seed: 42 });
      setCsvOptions({ encoding: "auto", delimiter: "auto", header_row: 1 });
      go("Dataset");
      setNotice("Choose a CSV or Excel dataset for the new project. Previous saved projects and trial reports are unchanged; their available in-memory CSVs were retained.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Could not start a new project.");
    } finally {
      setStartingProject(false);
    }
  }
  async function loadFile(file?: File) {
    if (!file) return;
    if (busy) {
      setNotice("Wait for the active upload or trial to finish first.");
      return;
    }
    if (!/\.(csv|xlsx|xlsm|xls)$/i.test(file.name)) {
      setNotice("Choose a CSV or an Excel .xlsx / .xls / .xlsm workbook.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setNotice(
        "This local service accepts files up to 10 MB and tables up to 1,000,000 cells.",
      );
      return;
    }
    setUploading(true);
    try {
      await drafts.flushDraft();
      if (/\.(xlsx|xlsm|xls)$/i.test(file.name)) {
        await excelImport.openExcel(file);
        setPage("Dataset");
        return;
      }
      await excelImport.cancelExcel();
      const uploaded = await uploadCsv(file, csvOptions);
      const restoredNotice = await acceptDataset(uploaded);
      setNotice(
        restoredNotice ?? "CSV profiled by Python. Your selections are automatically saved as a configuration-only project. Dataset records remain in process memory.",
      );
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : "File upload failed.");
    } finally {
      setUploading(false);
    }
  }
  async function runTrial() {
    if (!dataset.id || dataset.demo) {
      setNotice(
        "Upload a CSV or import an Excel worksheet to run a real trial. The design demo is illustrative only.",
      );
      return;
    }
    if (busy) return;
    setSubmitting(true);
    setNotice("");
    const payload = {
      attributes: dataset.attributes,
      parameters: config,
      schema_confirmed: confirmed,
    };
    try {
      const health = await apiRequest<{ trial_history_revision?: number; import_revision?: number }>("/health");
      if ((health.trial_history_revision ?? 0) < 1) throw new Error("Restart the Python backend to enable durable trial history before running. Export any results from the old session first; restarting clears its in-memory data.");
      requireCurrentInputRevision(health);
      await drafts.flushDraft();
      const savedProjectId = drafts.boundProjectId();
      if (!savedProjectId) throw new Error("Open or create a saved project before starting a trial so its evidence can be preserved.");
      const run = await apiRequest<RunStatus>(`/datasets/${dataset.id}/runs`, {
        method: "POST",
        body: JSON.stringify({ ...payload, project_id: savedProjectId }),
      });
      setActiveRun(run);
      setNotice(
        run.status === "failed" ? run.error ?? "The accepted trial could not start. Its failure is saved in Run history." : "Scientific trial started in Python. Its settings and outcome will be saved automatically. Keep Python running; you can reopen this project to reconnect after a browser refresh.",
      );
    } catch (cause) {
      setNotice(
        cause instanceof Error ? cause.message : "The trial could not start.",
      );
    } finally {
      setSubmitting(false);
    }
  }
  async function restoreDemo() {
    if (busy) {
      setNotice("Wait for the active trial or upload to finish first.");
      return;
    }
    try {
      await drafts.flushDraft();
      await excelImport.cancelExcel();
      if (dataset.id)
        await apiRequest(`/datasets/${dataset.id}`, { method: "DELETE" }).catch(error => {
          if (!(error instanceof ApiError && error.status === 404)) throw error;
        });
      setDataset(demoDataset());
      drafts.closeProject();
      setTab("Comparison");
      setConfirmed(false);
      setReports([]);
      setSelectedRun("");
      setActiveRun(null);
      setModal(null);
      setNotice(
        "Synthetic demo restored. The active upload and in-memory CSVs were forgotten; saved trial reports and configuration remain in Saved projects.",
      );
    } catch (cause) {
      setNotice(
        cause instanceof Error
          ? cause.message
          : "Could not forget the server dataset.",
      );
    }
  }
  const showing = candidates.filter(
    (c) =>
      filter === "All results" ||
      (filter === "Eligible" ? eligible(c) : !eligible(c)),
  );
  async function openSavedProject(id: string) {
    if (busy || drafts.projectWorking) return;
    try {
      await excelImport.cancelExcel();
      const project = await drafts.openProject(id);
      if (dataset.id) void apiRequest(`/datasets/${dataset.id}?keep_artifacts=1`, { method: "DELETE" }).catch(() => {});
      const source = project.source.source_import;
      if (source.format === "csv")
        setCsvOptions({
          encoding: source.encoding ?? "auto",
          delimiter: source.delimiter ?? "auto",
          header_row: source.header_row,
        });
      setDataset(projectMetadata(project));
      setReports([]);
      setSelectedRun("");
      setActiveRun(null);
      setConfirmed(false);
      go("Dataset");
      setNotice(`Opened “${project.source.name}”. Saved trial analyses are available now in Analysis. Re-upload the original file only to inspect records or start a new trial.`);
    } catch (error) {
      setNotice(
        error instanceof Error ? error.message : "Could not open project.",
      );
    }
  }
  async function removeSavedProject(id: string) {
    if (busy || drafts.projectWorking) return;
    if (
      !window.confirm(
      "Delete this project's configuration, all saved trial reports and any in-memory CSVs? This cannot be undone. Your original file is not deleted.",
      )
    )
      return;
    try {
      await drafts.deleteProject(id);
      if (id === projectId) {
        setReports([]); setSelectedRun(""); setActiveRun(null);
        if (dataset.metadata_only) setDataset(demoDataset());
      }
    } catch (error) {
      setNotice(
        error instanceof Error ? error.message : "Could not delete project.",
      );
    }
  }
  async function importProjectBackup(file?: File) {
    if (!file || busy || drafts.projectWorking) return;
    try {
      await excelImport.cancelExcel();
      const p = await drafts.openBackup(file);
      if (dataset.id) void apiRequest(`/datasets/${dataset.id}?keep_artifacts=1`, { method: "DELETE" }).catch(() => {});
      const source = p.source.source_import;
      if (source.format === "csv")
        setCsvOptions({
          encoding: source.encoding ?? "auto",
          delimiter: source.delimiter ?? "auto",
          header_row: source.header_row,
        });
      setDataset(projectMetadata(p));
      setReports([]);
      setSelectedRun("");
      setActiveRun(null);
      setConfirmed(false);
      go("Dataset");
      setNotice(
        "Configuration backup opened. Re-upload its original dataset to verify and restore the selections.",
      );
    } catch (error) {
      setNotice(
        error instanceof Error
          ? error.message
          : "Could not import configuration backup.",
      );
    }
  }
  useTrialPolling({
    activeRun,
    setActiveRun,
    setReports,
    setSelectedRun,
    setPage,
    setTab,
    setNotice,
  });
  return {
    page,
    setPage,
    dataset,
    setDataset,
    selected,
    setSelected,
    tab,
    setTab,
    filter,
    setFilter,
    query,
    setQuery,
    notice,
    setNotice,
    modal,
    setModal,
    mobileNav,
    setMobileNav,
    confirmed,
    setConfirmed,
    retention,
    setRetention,
    backend,
    setBackend,
    uploading,
    csvOptions,
    setCsvOptions,
    submitting,
    activeRun,
    reports,
    selectedRun,
    setSelectedRun,
    busy,
    config,
    setConfig,
    candidate,
    errors,
    qids,
    sas,
    missingCells,
    unresolved,
    go,
    updateAttribute,
    updateAttributes,
    startNewProject,
    exportConfig,
    loadFile,
    runTrial,
    restoreDemo,
    showing,
    previewPagination,
    setPreviewPagination,
    ...drafts,
    ...history,
    ...workspaceRetention,
    projectId,
    openSavedProject,
    removeSavedProject,
    importProjectBackup,
    ...excelImport,
  };
}
export type WorkspaceState = ReturnType<typeof useWorkspaceState>;

function projectMetadata(project: Project): Dataset {
  return { name: project.source.name, checksum: project.source.checksum, demo: false, metadata_only: true,
    record_count: project.source.records, rows: [], attributes: [], source_import: { ...project.source.source_import, notes: [] } };
}
