import type { Attribute, CellAnnotation, Dataset } from "./data";

export type Parameters = {
  k: number;
  clusters: number;
  lambda: number;
  population: number;
  iterations: number;
  seed: number;
};
export type RunPayload = {
  attributes: Attribute[];
  parameters: Parameters;
  schema_confirmed: boolean;
};
export type Privacy = {
  equivalence_classes: number;
  minimum_equivalence_class_size: number;
  maximum_equivalence_class_size: number;
  linkage_attack_records: Record<string, number>;
  homogeneity_attack_records: number;
  homogeneity_attack_records_by_sensitive_attribute: Record<string, number>;
};
export type RunReport = {
  trial_number?: number;
  comparison_key?: string;
  run_id: string;
  dataset_id: string;
  dataset_name: string;
  source_sha256: string;
  configuration_sha256: string;
  implementation_sha256: string;
  configuration: RunPayload;
  illustrative: false;
  records: number;
  released_columns: string[];
  seconds: number;
  original_deviation: number;
  anonymized_deviation: number;
  metrics: {
    information_loss: number;
    entropy_sum: number;
    objective: number;
    entropy_by_sensitive_attribute: Record<string, number>;
  };
  baseline_privacy: Privacy;
  privacy: Privacy;
  configured_cluster_sizes: number[];
  preparation: {
    column: string;
    action: string;
    reason?: string;
    cells?: number;
    value?: string | number;
  }[];
  groups: {
    id: number;
    size: number;
    distinct_sensitive: Record<string, number>;
    homogeneous_sensitive: string[];
  }[];
  attribute_impacts: {
    column: string;
    type: string;
    changed_records: number;
    squared_deviation?: number;
    mean_absolute_error?: number;
  }[];
  validation: {
    membership_valid: boolean;
    metrics_recomputed: boolean;
    released_k_valid: boolean;
    sensitive_values_preserved_after_preparation: boolean;
    release_approval: false;
  };
  limitations: string[];
};
export type RunStatus = {
  id: string;
  status: "queued" | "running" | "completed" | "failed" | "interrupted";
  project_id?: string;
  csv_available?: boolean;
  csv_expires_at?: number | null;
  progress?: {
    iteration: number;
    total: number;
    best_objective: number;
  } | null;
  error?: string;
  report?: RunReport;
};

export type TrialSummary = {
  number: number;
  id: string;
  project_id: string;
  dataset_id: string;
  dataset_name: string;
  source_sha256: string;
  records: number;
  comparison_key: string;
  parameters: Parameters;
  status: RunStatus["status"];
  created: number;
  started: number | null;
  finished: number | null;
  archived: boolean;
  error?: string;
  metrics?: Pick<RunReport["metrics"], "information_loss" | "entropy_sum" | "objective">;
  privacy?: Pick<Privacy, "homogeneity_attack_records" | "minimum_equivalence_class_size" | "equivalence_classes" | "linkage_attack_records">;
  seconds?: number;
  csv_available: boolean;
  csv_expires_at: number | null;
};
export type TrialList = { trials: TrialSummary[]; total_count: number; storage_bytes: number };
export type WorkspaceRetention = { idle_hours: number; artifact_hours: number };
export type TrialPlot = Pick<RunReport, "run_id" | "dataset_id" | "dataset_name" | "source_sha256" | "records" | "seconds" | "comparison_key" | "trial_number"> & {
  configuration: { parameters: Parameters; attributes?: Attribute[] };
  metrics: Pick<RunReport["metrics"], "information_loss">;
  privacy: Pick<Privacy, "homogeneity_attack_records">;
};

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

export function requireCurrentInputRevision(health: { import_revision?: number }) {
  if ((health.import_revision ?? 0) < 3)
    throw new Error("Download any current CSV results, then restart the updated Python backend to enable precision-safe validation and matching backup imports. Saved settings and trial reports are retained by the history-enabled backend.");
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      ...options,
      credentials: "same-origin",
      headers: {
        Accept: "application/json",
        ...(options.body instanceof FormData
          ? {}
          : { "Content-Type": "application/json" }),
        ...options.headers,
      },
    });
  } catch {
    throw new Error(
      "Cannot reach the local Python API. Start backend/run_workbench.py and retry.",
    );
  }
  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => null);
  if (!response.ok || !data)
    throw new ApiError(
      data?.error ??
        "The Python API returned an unreadable response. Check that it is running.",
      response.status,
    );
  return data as T;
}

export type CsvOptions = {
  encoding: string;
  delimiter: string;
  header_row: number;
};
export async function uploadCsv(
  file: File,
  options?: CsvOptions,
): Promise<Dataset> {
  if (options) await requireImportRevision();
  const form = new FormData();
  form.append("file", file);
  if (options) {
    form.append("encoding", options.encoding);
    form.append("delimiter", options.delimiter);
    form.append("header_row", String(options.header_row));
  }
  return apiRequest<Dataset>("/datasets", { method: "POST", body: form });
}

export type WorkbookInfo = {
  id: string;
  name: string;
  format: "xlsx" | "xls" | "xlsm";
  sheets: { name: string; hidden: boolean }[];
  notes: string[];
};
export type WorkbookPreview = {
  preview_id: string;
  name: string;
  records: number;
  rows: Record<string, string>[];
  attributes: Attribute[];
  source_import: NonNullable<Dataset["source_import"]>;
  cell_annotations?: CellAnnotation[];
  annotation_summary?: { total: number; unavailable: number };
};
async function requireImportRevision() {
  const health = await apiRequest<{
    input_formats?: string[];
    import_revision?: number;
  }>("/health");
  if ((health.import_revision ?? 0) < 2)
    throw new Error(
      "Restart the local Python service to load the updated dataset importer, then choose the file again. Restarting clears uploads held in memory.",
    );
}
export async function inspectWorkbook(file: File): Promise<WorkbookInfo> {
  await requireImportRevision();
  const form = new FormData();
  form.append("file", file);
  return apiRequest<WorkbookInfo>("/workbooks", { method: "POST", body: form });
}
