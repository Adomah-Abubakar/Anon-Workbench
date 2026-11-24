import type { PaginationState } from "@tanstack/react-table";
import { useState } from "react";
import { apiRequest, uploadCsv, type RunReport, type RunStatus } from "../api";
import {
  candidates,
  configErrors,
  demoDataset,
  download,
  eligible,
  type Attribute,
  type Dataset,
} from "../data";
import { useBackendConnection } from "./useBackendConnection";
import { useTrialPolling } from "./useTrialPolling";
import type { WorkflowPage } from "./workflow";
import { useExcelImport } from "../features/dataset/useExcelImport";
export function useWorkspaceState() {
  const [previewPagination, setPreviewPagination] = useState<PaginationState>({
    pageIndex: 0,
    pageSize: 8,
  });
  const [page, setPage] = useState<WorkflowPage>("Analysis");
  const [dataset, setDataset] = useState<Dataset>(demoDataset);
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
  const [activeRun, setActiveRun] = useState<RunStatus | null>(null);
  const [reports, setReports] = useState<RunReport[]>([]);
  const [selectedRun, setSelectedRun] = useState("");
  const busy =
    uploading ||
    submitting ||
    activeRun?.status === "queued" ||
    activeRun?.status === "running";
  const [config, setConfig] = useState({
    k: 20,
    clusters: 6,
    lambda: 0.01,
    population: 100,
    iterations: 100,
    seed: 42,
  });
  const candidate = candidates.find((c) => c.id === selected)!;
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
  if (
    config.clusters > 50 ||
    config.population > 100 ||
    config.iterations > 100
  )
    errors.push(
      "Local trial limits: at most 50 clusters, 100 particles and 100 iterations.",
    );
  const qids = dataset.attributes.filter((a) => a.role === "Quasi-identifier");
  const sas = dataset.attributes.filter((a) => a.role === "Sensitive");
  const missingCells = dataset.attributes.reduce((s, a) => s + a.missing, 0);
  const unresolved = dataset.attributes.filter(
    (a) => a.missing && a.policy === "Unresolved",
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
  function exportConfig() {
    if (errors.length) {
      setNotice(
        "Correct the configuration errors in Experiments before exporting settings.",
      );
      return;
    }
    download(
      "anonworkbench-configuration.json",
      JSON.stringify(
        {
          format_version: 1,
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
            page === "Finalize & Download" && !dataset.demo && reports.length
              ? (reports.find((r) => r.run_id === selectedRun) ??
                  reports.at(-1))!.configuration.parameters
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
  function acceptDataset(uploaded: Dataset) {
    setDataset(uploaded);
    setTab("Comparison");
    setConfirmed(false);
    setReports([]);
    setSelectedRun("");
    setActiveRun(null);
    setQuery("");
    setBackend("online");
    setPage("Dataset");
    setPreviewPagination({ pageIndex: 0, pageSize: 8 });
  }
  const excelImport = useExcelImport({
    setUploading,
    setNotice,
    acceptDataset,
  });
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
      if (/\.(xlsx|xlsm|xls)$/i.test(file.name)) {
        await excelImport.openExcel(file);
        setPage("Dataset");
        return;
      }
      await excelImport.cancelExcel();
      const uploaded = await uploadCsv(file, csvOptions);
      acceptDataset(uploaded);
      setNotice(
        "CSV uploaded to the local Python API and profiled on the server. Review types, roles and missing-value policies. Data is held in process memory, not a persistent database.",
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
      await apiRequest(`/datasets/${dataset.id}/validate`, {
        method: "POST",
        body: JSON.stringify(payload),
      });
      const run = await apiRequest<RunStatus>(`/datasets/${dataset.id}/runs`, {
        method: "POST",
        body: JSON.stringify(payload),
      });
      setActiveRun(run);
      setNotice(
        "Scientific trial started in Python. You can follow progress below; keep this tab open.",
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
      await excelImport.cancelExcel();
      if (dataset.id)
        await apiRequest(`/datasets/${dataset.id}`, { method: "DELETE" });
      setDataset(demoDataset());
      setTab("Comparison");
      setConfirmed(false);
      setReports([]);
      setSelectedRun("");
      setActiveRun(null);
      setModal(null);
      setNotice(
        "Synthetic demo restored. The active uploaded dataset and its runs were forgotten by the server.",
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
    exportConfig,
    loadFile,
    runTrial,
    restoreDemo,
    showing,
    previewPagination,
    setPreviewPagination,
    ...excelImport,
  };
}
export type WorkspaceState = ReturnType<typeof useWorkspaceState>;
