import { useEffect, useMemo, useState } from "react";
import { Button } from "@heroui/react";
import { useWorkspace } from "../../app/WorkspaceContext";
import { Badge, Panel } from "../../components/ui";
import { AttributeToolbar } from "./AttributeToolbar";
import { AttributeTable } from "./AttributeTable";
import { BulkClassification } from "./BulkClassification";
import { attributePage, defaultRegisterFilters, filterAttributes, type RegisterFilters } from "./attributeRegister";
import "./attributes.css";

const PAGE_SIZE = 50;
export function AttributeRegister() {
  const { dataset, busy, confirmed, qids, sas, updateAttribute, updateAttributes, setNotice } = useWorkspace();
  const [filters, setFilters] = useState<RegisterFilters>(defaultRegisterFilters);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [page, setPage] = useState(0);
  useEffect(() => { setFilters(defaultRegisterFilters); setSelected(new Set()); setPage(0); }, [dataset.id, dataset.checksum]);
  const matching = useMemo(() => filterAttributes(dataset.attributes, filters), [dataset.attributes, filters]);
  const { page: currentPage, lastPage, rows: visible } = attributePage(matching, page, PAGE_SIZE);
  const selectedNames = visible.filter(a => selected.has(a.name)).map(a => a.name);
  function changeFilters(patch: Partial<RegisterFilters>) {
    setFilters(previous => ({ ...previous, ...patch })); setSelected(new Set()); setPage(0);
  }
  function changePage(next: number) { setPage(next); setSelected(new Set()); }
  return <Panel className="attribute-register">
    <div className="panel-heading"><div><h2>Attribute register</h2><p>{dataset.attributes.length} attributes · {qids.length} QIDs · {sas.length} sensitive</p></div><Badge tone={confirmed ? "green" : "amber"}>{confirmed ? "Roles confirmed" : "Needs confirmation"}</Badge></div>
    <AttributeToolbar filters={filters} onChange={changeFilters} busy={busy} />
    {selectedNames.length > 0 ? <BulkClassification count={selectedNames.length} busy={busy} onClear={() => setSelected(new Set())} onApply={patch => {
      if (busy) return;
      updateAttributes(selectedNames, patch); setSelected(new Set());
      setNotice(`Updated classification for ${selectedNames.length} selected attributes. Review and confirm roles; your configuration will autosave.`);
    }} /> : <p className="attribute-selection-hint">Select rows to classify several attributes at once. Changing filters or pages clears the selection.</p>}
    <AttributeTable rows={visible} selected={selected} busy={busy} onUpdate={updateAttribute}
      onToggle={name => setSelected(previous => { const next = new Set(previous); if (next.has(name)) next.delete(name); else next.add(name); return next; })}
      onTogglePage={() => setSelected(selectedNames.length === visible.length ? new Set() : new Set(visible.map(a => a.name)))} />
    <div className="attribute-pagination"><span role="status">{matching.length ? `${currentPage * PAGE_SIZE + 1}–${Math.min((currentPage + 1) * PAGE_SIZE, matching.length)}` : "0"} of {matching.length} matching attributes · {dataset.attributes.length} total</span>
      <div className="button-row"><Button variant="outline" isDisabled={currentPage === 0 || busy} onPress={() => changePage(currentPage - 1)}>Previous attributes</Button><span>Page {currentPage + 1} of {lastPage + 1}</span><Button variant="outline" isDisabled={currentPage >= lastPage || busy} onPress={() => changePage(currentPage + 1)}>Next attributes</Button></div>
    </div>
  </Panel>;
}
