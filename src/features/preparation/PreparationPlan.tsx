import { useState } from "react";
import { Button } from "@heroui/react";
import { useWorkspace } from "../../app/WorkspaceContext";
import { Badge, Panel } from "../../components/ui";
import type { Attribute } from "../../data";
import { policyIssue, preparationPlan } from "./preparationPlan";
import { attributePage } from "../attributes/attributeRegister";
import "./preparation.css";

export function PreparationPlan() {
  const { dataset, busy, updateAttribute, go } = useWorkspace();
  const plan = preparationPlan(dataset.attributes);
  const [showOptional, setShowOptional] = useState(false);
  const [missingOnly, setMissingOnly] = useState(true);
  const [retainedPage, setRetainedPage] = useState(0), [excludedPage, setExcludedPage] = useState(0);
  const [excludedOpen, setExcludedOpen] = useState(false);
  const matching = plan.retained.filter(a => !missingOnly || a.missing > 0);
  const retainedView = attributePage(matching, retainedPage), excludedView = attributePage(plan.excluded, excludedPage);
  const rows = retainedView.rows;
  return <>
    <div className="stat-grid compact preparation-stats">
      {[["Retained attributes", plan.retained.length], ["Retained missing cells", plan.retainedMissing], ["Excluded missing cells", plan.excludedMissing], ["Policies requiring attention", plan.issues.length]].map(([label, value]) => <Panel className="simple-stat" key={label}><span>{label}</span><strong>{value}</strong></Panel>)}
    </div>
    <Panel className="preparation-plan">
      <div className="panel-heading"><div><h2>Preparation for anonymization</h2><p>{dataset.rows.length.toLocaleString()} source records · {plan.qids.length} retained QIDs · {plan.sensitive.length} retained sensitive attributes</p></div><Badge tone={plan.issues.length ? "amber" : "green"}>{plan.issues.length ? "Decisions needed" : "No unresolved retained missingness"}</Badge></div>
      <div className="preparation-intro"><p>Only retained attributes enter anonymization. Missing cells in Identifier, Other or excluded columns do not block a trial. These policies apply to a copy; your source records are not overwritten and no rows are silently dropped.</p>
        <p>Researchers can prepare missing numerical data externally and upload the prepared file as a new dataset. An explicit missing state is supported for categorical QIDs and sensitive attributes, not numerical QIDs.</p>
        <label className="check-label"><input type="checkbox" checked={missingOnly} onChange={e => { setMissingOnly(e.target.checked); setRetainedPage(0); }} />Show only retained attributes with missing values</label>
        {plan.retained.some(a => a.type === "Numerical" && a.role === "Quasi-identifier" && a.missing) && <details><summary>Optional existing imputation support</summary><p>Anonymization is the primary workflow. Median imputation is an existing optional transformation, not an automatic recommendation. Saved median settings are preserved.</p><label className="check-label"><input type="checkbox" checked={showOptional} onChange={e => setShowOptional(e.target.checked)} />Show optional median imputation choices</label></details>}
        {plan.medianColumns.length > 0 && <p className="preparation-warning" role="status">Existing median imputation is selected for {plan.medianColumns.slice(0, 3).map(a => a.name).join(", ")}{plan.medianColumns.length > 3 ? ` and ${plan.medianColumns.length - 3} other attributes` : ""}. These settings have not been changed. Review them before validating a trial.</p>}
      </div>
      {rows.length ? <div className="table-scroll"><table className="data-table preparation-table"><thead><tr><th>Attribute</th><th>Role / type</th><th>Missing</th><th>Declared policy</th><th>Readiness</th></tr></thead><tbody>{rows.map(a => {
        const options: Attribute["policy"][] = ["Unresolved", "Exclude column"];
        if (a.type === "Categorical" || a.role === "Sensitive") options.splice(1, 0, "Explicit state");
        if (a.type === "Numerical" && a.role === "Quasi-identifier" && (showOptional || a.policy === "Median imputation")) options.push("Median imputation");
        const issue = policyIssue(a);
        return <tr key={a.name}><th scope="row">{a.name}</th><td>{a.role}<small>{a.type}</small></td><td>{a.missing}</td><td><select aria-label={`Missing policy for ${a.name}`} value={a.policy} disabled={busy} onChange={e => updateAttribute(a.name, { policy: e.target.value as Attribute["policy"] })}>
          {!options.includes(a.policy) && <option value={a.policy} disabled>Existing: {a.policy} (review required)</option>}{options.map(value => <option key={value}>{value}</option>)}</select></td><td>{issue ? <span className="preparation-warning">{issue}</span> : a.missing ? "Declared policy supported" : "No missing cells"}</td></tr>;
      })}</tbody></table></div> : <div className="preparation-intro"><p>No retained attributes match this view. {plan.retainedMissing === 0 ? "No missing cells were detected in retained columns." : "Change the filter to review all retained columns."}</p></div>}
      {matching.length > 0 && <div className="attribute-pagination"><span>Page {retainedView.page + 1} of {retainedView.lastPage + 1} · {matching.length} retained attributes in this view</span><div className="button-row"><Button variant="outline" isDisabled={retainedView.page === 0} onPress={() => setRetainedPage(retainedView.page - 1)}>Previous policies</Button><Button variant="outline" isDisabled={retainedView.page === retainedView.lastPage} onPress={() => setRetainedPage(retainedView.page + 1)}>Next policies</Button></div></div>}
      <div className="preparation-intro"><details onToggle={e => setExcludedOpen(e.currentTarget.open)}><summary>{plan.excluded.length} excluded attributes · {plan.excludedMissing} missing cells do not block execution</summary>
        {excludedOpen && <><div className="table-scroll"><table className="data-table"><thead><tr><th>Attribute</th><th>Why excluded</th><th>Missing</th><th>Action</th></tr></thead><tbody>{excludedView.rows.map(a => <tr key={a.name}><th scope="row">{a.name}</th><td>{a.policy === "Exclude column" ? a.policy : a.role}</td><td>{a.missing}</td><td>{a.policy === "Exclude column" && (a.role === "Quasi-identifier" || a.role === "Sensitive") ? <Button variant="outline" isDisabled={busy} onPress={() => updateAttribute(a.name, { policy: "Unresolved" })}>Restore {a.name}</Button> : <Button variant="outline" onPress={() => go("Attributes")}>Review roles</Button>}</td></tr>)}</tbody></table></div><div className="attribute-pagination"><span>Page {excludedView.page + 1} of {excludedView.lastPage + 1}</span><div className="button-row"><Button variant="outline" isDisabled={excludedView.page === 0} onPress={() => setExcludedPage(excludedView.page - 1)}>Previous excluded</Button><Button variant="outline" isDisabled={excludedView.page === excludedView.lastPage} onPress={() => setExcludedPage(excludedView.page + 1)}>Next excluded</Button></div></div></>}
      </details><p className="fineprint">Blank or whitespace-only cells are missing; literal strings such as NA remain observed values. Missing states can affect entropy, diversity and HA counts. Python validation is still required; a supported policy is not proof of scientific suitability.</p></div>
    </Panel>
  </>;
}
