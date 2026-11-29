import { useState } from "react";
import { Button } from "@heroui/react";
import { attributeRoles, attributeTypes, type ClassificationPatch } from "./attributeRegister";
import type { Attribute, Role } from "../../data";

export function BulkClassification({ count, busy, onApply, onClear }: {
  count: number; busy: boolean; onApply: (patch: ClassificationPatch) => void; onClear: () => void;
}) {
  const [role, setRole] = useState(""), [type, setType] = useState("");
  return <div className="bulk-classification" aria-label="Bulk classification">
    <strong>{count} selected</strong>
    <label className="field"><span>Set selected privacy role</span><select value={role} disabled={busy} onChange={e => setRole(e.target.value)}><option value="">Keep current roles</option>{attributeRoles.map(value => <option key={value}>{value}</option>)}</select></label>
    <label className="field"><span>Set selected data type</span><select value={type} disabled={busy} onChange={e => setType(e.target.value)}><option value="">Keep current types</option>{attributeTypes.map(value => <option key={value}>{value}</option>)}</select></label>
    <Button isDisabled={busy || !count || (!role && !type)} onPress={() => {
      onApply({ ...(role ? { role: role as Role } : {}), ...(type ? { type: type as Attribute["type"] } : {}) });
      setRole(""); setType("");
    }}>Apply to {count} selected</Button>
    <Button variant="outline" isDisabled={busy} onPress={onClear}>Clear selection</Button>
    <p>Only selected rows on the current page will change. Missing-value policies and source values are not changed. Confirm roles again afterward.</p>
  </div>;
}
