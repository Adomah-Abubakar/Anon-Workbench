import type { Parameters } from "../../api";
import type { Attribute, Dataset } from "../../data";
import type { WorkflowPage } from "../../app/workflow";

export type Draft = {
  attributes: Pick<Attribute, "name" | "type" | "role" | "policy">[];
  parameters: { [Key in keyof Parameters]: number | null };
  schema_confirmed: boolean;
  page: WorkflowPage;
};
export type Project = {
  import_reused?: boolean;
  id: string;
  source: {
    name: string;
    checksum: string;
    records: number;
    source_import: Omit<NonNullable<Dataset["source_import"]>, "notes">;
  };
  draft: Draft;
  revision: number;
  created: number;
  updated: number;
};
export type ProjectList = {
  projects: {
    id: string;
    name: string;
    records: number;
    columns: number;
    updated: number;
    bytes: number;
    schema_confirmed: boolean;
    trial_count?: number;
  }[];
  configuration_bytes: number;
  database_bytes: number;
};

export function makeDraft(
  dataset: Dataset,
  parameters: Parameters,
  confirmed: boolean,
  page: WorkflowPage,
): Draft {
  return {
    attributes: dataset.attributes.map(({ name, type, role, policy }) => ({
      name,
      type,
      role,
      policy,
    })),
    parameters,
    schema_confirmed: confirmed,
    page,
  };
}

export function restoreAttributes(dataset: Dataset, draft: Draft): Attribute[] {
  if (
    dataset.attributes.length !== draft.attributes.length ||
    dataset.attributes.some((a, i) => a.name !== draft.attributes[i].name)
  )
    throw new Error(
      "Saved column names or their order do not match this dataset.",
    );
  // Freshly profiled missing/distinct counts remain authoritative.
  return dataset.attributes.map((a, i) => ({ ...a, ...draft.attributes[i] }));
}

export function formatBytes(bytes: number) {
  return bytes < 1024 ? `${bytes} B` : `${(bytes / 1024).toFixed(1)} KB`;
}

export function draftSignature(id: string | undefined, draft: Draft): string {
  return JSON.stringify({ id, draft }, (_key, value) =>
    value && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(
          Object.entries(value).sort(([a], [b]) => a.localeCompare(b)),
        )
      : value,
  );
}
