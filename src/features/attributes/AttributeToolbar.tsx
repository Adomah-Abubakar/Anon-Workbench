import { Button } from "@heroui/react";
import { attributeRoles, attributeTypes, type RegisterFilters } from "./attributeRegister";

export function AttributeToolbar({ filters, onChange, busy }: {
  filters: RegisterFilters; onChange: (patch: Partial<RegisterFilters>) => void; busy: boolean;
}) {
  return <div className="attribute-toolbar" aria-label="Attribute filters">
    <label className="field attribute-search"><span>Search attributes</span><input type="search" value={filters.query} placeholder="Find a column by name…" onChange={e => onChange({ query: e.target.value })} /></label>
    <label className="field"><span>Privacy role</span><select value={filters.role} onChange={e => onChange({ role: e.target.value })}><option>All roles</option>{attributeRoles.map(role => <option key={role}>{role}</option>)}</select></label>
    <label className="field"><span>Data type</span><select value={filters.type} onChange={e => onChange({ type: e.target.value })}><option>All types</option>{attributeTypes.map(type => <option key={type}>{type}</option>)}</select></label>
    <label className="check-label"><input type="checkbox" checked={filters.missingOnly} onChange={e => onChange({ missingOnly: e.target.checked })} />With missing values</label>
    <Button variant="outline" isDisabled={busy || (!filters.query && filters.role === "All roles" && filters.type === "All types" && !filters.missingOnly)} onPress={() => onChange({ query: "", role: "All roles", type: "All types", missingOnly: false })}>Clear filters</Button>
  </div>;
}
