import type { Attribute, Dataset, Role } from "../../data";

export const attributeRoles: Role[] = ["Identifier", "Quasi-identifier", "Sensitive", "Other"];
export const attributeTypes: Attribute["type"][] = ["Numerical", "Categorical"];
export type ClassificationPatch = Partial<Pick<Attribute, "type" | "role">>;
export type RegisterFilters = { query: string; role: string; type: string; missingOnly: boolean };
export const defaultRegisterFilters: RegisterFilters = { query: "", role: "All roles", type: "All types", missingOnly: false };

export function filterAttributes(attributes: Attribute[], filters: RegisterFilters) {
  const query = filters.query.trim().toLocaleLowerCase();
  return attributes.filter(a => a.name.toLocaleLowerCase().includes(query)
    && (filters.role === "All roles" || a.role === filters.role)
    && (filters.type === "All types" || a.type === filters.type)
    && (!filters.missingOnly || a.missing > 0));
}

export function classifyAttributes(dataset: Dataset, names: readonly string[], patch: ClassificationPatch): Dataset {
  // Only selected names and these two classification fields may change.
  if ((!patch.type && !patch.role) || (patch.type && !attributeTypes.includes(patch.type))
    || (patch.role && !attributeRoles.includes(patch.role))) return dataset;
  const selected = new Set(names);
  let changed = false;
  const attributes = dataset.attributes.map(a => {
    if (!selected.has(a.name)) return a;
    const type = patch.type ?? a.type, role = patch.role ?? a.role;
    if (type === a.type && role === a.role) return a;
    changed = true;
    return { ...a, type, role };
  });
  return changed ? { ...dataset, attributes } : dataset;
}

export function attributePage(attributes: Attribute[], requestedPage: number, pageSize = 50) {
  const lastPage = Math.max(0, Math.ceil(attributes.length / pageSize) - 1);
  const page = Math.max(0, Math.min(requestedPage, lastPage));
  return { page, lastPage, rows: attributes.slice(page * pageSize, (page + 1) * pageSize) };
}
