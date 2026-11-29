import { useEffect, useRef } from "react";
import { Badge } from "../../components/ui";
import type { Attribute, Role } from "../../data";
import { attributeRoles, attributeTypes, type ClassificationPatch } from "./attributeRegister";

export function AttributeTable({ rows, selected, busy, onToggle, onTogglePage, onUpdate }: {
  rows: Attribute[]; selected: Set<string>; busy: boolean; onToggle: (name: string) => void;
  onTogglePage: () => void; onUpdate: (name: string, patch: ClassificationPatch) => void;
}) {
  const checkbox = useRef<HTMLInputElement>(null);
  const count = rows.filter(a => selected.has(a.name)).length;
  useEffect(() => { if (checkbox.current) checkbox.current.indeterminate = count > 0 && count < rows.length; }, [count, rows.length]);
  return <div className="table-scroll attribute-scroll" tabIndex={0} role="region" aria-label="Scrollable attribute register">
    <table className="data-table attribute-table"><caption className="sr-only">Classify each attribute. Selection applies only to the rows shown on this page.</caption><thead><tr>
      <th scope="col"><input ref={checkbox} type="checkbox" aria-label={`Select all ${rows.length} shown attributes`} checked={rows.length > 0 && count === rows.length} aria-checked={count > 0 && count < rows.length ? "mixed" : rows.length > 0 && count === rows.length} disabled={busy || !rows.length} onChange={onTogglePage} /></th>
      <th scope="col">Attribute</th><th scope="col">Data type</th><th scope="col">Privacy role</th><th scope="col">Distinct values</th><th scope="col">Missing</th>
    </tr></thead><tbody>{rows.length ? rows.map(a => <tr key={a.name} className={selected.has(a.name) ? "selected-row" : ""}>
      <td><input type="checkbox" aria-label={`Select attribute ${a.name}`} checked={selected.has(a.name)} disabled={busy} onChange={() => onToggle(a.name)} /></td>
      <th scope="row" title={a.name}>{a.name}</th>
      <td><select aria-label={`Type for ${a.name}`} value={a.type} disabled={busy} onChange={e => onUpdate(a.name, { type: e.target.value as Attribute["type"] })}>{attributeTypes.map(type => <option key={type}>{type}</option>)}</select></td>
      <td><select aria-label={`Role for ${a.name}`} value={a.role} disabled={busy} onChange={e => onUpdate(a.name, { role: e.target.value as Role })}>{attributeRoles.map(role => <option key={role}>{role}</option>)}</select></td>
      <td>{a.distinct}</td><td>{a.missing ? <Badge tone="amber">{a.missing}</Badge> : "0"}</td>
    </tr>) : <tr><td colSpan={6} className="attribute-empty">No attributes match these filters. Clear filters to see the full register.</td></tr>}</tbody></table>
  </div>;
}
