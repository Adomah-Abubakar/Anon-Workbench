export type Role = "Quasi-identifier" | "Sensitive" | "Identifier" | "Other";
export type Attribute = {
  name: string;
  type: "Numerical" | "Categorical";
  role: Role;
  missing: number;
  distinct: number;
  policy:
    "Unresolved" | "Explicit state" | "Exclude column" | "Median imputation";
};
export type Dataset = {
  metadata_only?: boolean;
  record_count?: number;
  id?: string;
  checksum?: string;
  source_import?: {
    format: "xlsx" | "xls" | "xlsm" | "csv";
    worksheet?: string;
    encoding?: string;
    delimiter?: string;
    header_row: number;
    notes: string[];
    columns?: { position: number; original: string; name: string }[];
  };
  cell_annotations?: CellAnnotation[];
  name: string;
  rows: Record<string, string>[];
  attributes: Attribute[];
  demo: boolean;
};
export type CellAnnotation = {
  row_index: number;
  column: string;
  coordinate: string;
  kind:
    | "formula_cached"
    | "formula_unavailable"
    | "cell_error"
    | "unsupported_value";
  display: string;
  formula?: string;
};
export type Candidate = {
  id: string;
  k: number;
  clusters: number;
  lambda: number;
  il: number;
  entropy: number;
  ha: number;
  linkage: number;
  minimum: number;
  seconds: number;
};
export function emptyDataset(): Dataset {
  return { name: "No project open", rows: [], attributes: [], demo: false };
}
export const candidates: Candidate[] = [
  {
    id: "C04",
    k: 20,
    clusters: 6,
    lambda: 0.01,
    il: 0.31,
    entropy: 48,
    ha: 0,
    linkage: 0,
    minimum: 215,
    seconds: 42,
  },
  {
    id: "C02",
    k: 15,
    clusters: 10,
    lambda: 0.001,
    il: 0.284,
    entropy: 31,
    ha: 180,
    linkage: 0,
    minimum: 56,
    seconds: 51,
  },
  {
    id: "C07",
    k: 25,
    clusters: 5,
    lambda: 0.01,
    il: 0.356,
    entropy: 51,
    ha: 0,
    linkage: 0,
    minimum: 286,
    seconds: 38,
  },
  {
    id: "C01",
    k: 10,
    clusters: 18,
    lambda: 0.0001,
    il: 0.241,
    entropy: 18,
    ha: 720,
    linkage: 36,
    minimum: 12,
    seconds: 68,
  },
  {
    id: "C08",
    k: 20,
    clusters: 8,
    lambda: 0.005,
    il: 0.332,
    entropy: 44,
    ha: 0,
    linkage: 0,
    minimum: 120,
    seconds: 46,
  },
  {
    id: "C09",
    k: 15,
    clusters: 12,
    lambda: 0.001,
    il: 0.386,
    entropy: 29,
    ha: 120,
    linkage: 0,
    minimum: 31,
    seconds: 59,
  },
];
export function profile(
  name: string,
  rows: Record<string, string>[],
  demo = false,
): Dataset {
  const names = Object.keys(rows[0] ?? {});
  return {
    name,
    rows,
    demo,
    attributes: names.map((name) => {
      const observed = rows
        .map((row) => (row[name] ?? "").trim())
        .filter(Boolean);
      return {
        name,
        type:
          observed.length > 0 &&
          observed.every((v) => Number.isFinite(Number(v)))
            ? "Numerical"
            : "Categorical",
        role: "Other",
        missing: rows.length - observed.length,
        distinct: new Set(observed).size,
        policy:
          rows.length === observed.length ? "Explicit state" : "Unresolved",
      };
    }),
  };
}
export function demoDataset(): Dataset {
  const regions = ["North", "South", "East", "West"];
  const rows = Array.from({ length: 2400 }, (_, i) => ({
    age: String(18 + ((i * 7) % 65)),
    region: regions[i % 4],
    gender: ["Female", "Male", "Other"][i % 3],
    education: ["Secondary", "Tertiary", "Primary"][i % 3],
    occupation: ["Research", "Education", "Services", "Other"][i % 4],
    household_size: String(1 + (i % 7)),
    residence: i % 2 ? "Urban" : "Rural",
    year: String(2020 + (i % 5)),
    diagnosis: ["Category A", "Category B", "Category C"][i % 3],
    treatment: ["Type 1", "Type 2"][i % 2],
    outcome: ["Improved", "Unchanged", "Recovered"][i % 3],
    ...Object.fromEntries(
      Array.from({ length: 9 }, (_, j) => [
        `measure_${j + 1}`,
        String((i * (j + 3)) % 100),
      ]),
    ),
  }));
  const dataset = profile("Demo research dataset", rows, true);
  dataset.attributes = dataset.attributes.map((a, i) => ({
    ...a,
    role: i < 8 ? "Quasi-identifier" : "Sensitive",
  }));
  return dataset;
}
export function configErrors(
  n: number,
  k: number,
  clusters: number,
  lambda: number,
  population: number,
  iterations: number,
): string[] {
  const errors: string[] = [];
  if (!Number.isInteger(k) || k < 2)
    errors.push("Minimum group size must be an integer of at least 2.");
  if (!Number.isInteger(clusters) || clusters < 1)
    errors.push("Cluster count must be a positive integer.");
  if (k * clusters > n)
    errors.push(
      `This needs at least ${k * clusters} records; your dataset has ${n}.`,
    );
  if (!Number.isFinite(lambda) || lambda < 0 || lambda > 1)
    errors.push("Entropy weight must be between 0 and 1.");
  if (!Number.isInteger(population) || population < 2)
    errors.push("Population must be an integer of at least 2.");
  if (!Number.isInteger(iterations) || iterations < 1)
    errors.push("Iterations must be a positive integer.");
  return errors;
}
export function eligible(c: Candidate): boolean {
  return c.ha === 0 && c.linkage === 0 && c.minimum >= c.k && c.il <= 0.6;
}
export function download(
  name: string,
  content: string,
  type = "application/json",
) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
