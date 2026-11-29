import { Button } from "@heroui/react";
import { useWorkspace } from "../../app/WorkspaceContext";
import { Panel } from "../../components/ui";
import { useRunReadiness } from "./useRunReadiness";
import "./readiness.css";

export function RunReadiness() {
  const workspace = useWorkspace();
  const readiness = useRunReadiness({ ...workspace, pendingImport: !!workspace.workbook });
  return <Panel className="run-readiness">
    <div className="panel-heading"><div><h2>Trial readiness</h2><p>One checklist, with Python as the validation authority</p></div></div>
    <div className="readiness-content"><ul className="readiness-list">{readiness.checks.map(check => <li key={check.id} data-ready={check.passed}>
      <div><span aria-hidden="true">{check.passed ? "✓" : "!"}</span><strong>{check.label}</strong><small>{check.passed ? "Passed" : "Needs attention"}</small></div>
      <p>{check.detail}</p>{!check.passed && check.page && <Button variant="outline" onPress={() => workspace.go(check.page!)}>Review {check.page.toLowerCase()}</Button>}
    </li>)}<li data-ready={readiness.pythonReady}><div><span aria-hidden="true">{readiness.pythonReady ? "✓" : "!"}</span><strong>Current configuration validated by Python</strong><small>{readiness.pythonReady ? "Validated" : readiness.validating ? "Checking…" : "Not validated"}</small></div>
      <p>{readiness.validation ? `${readiness.validation.records} records · ${readiness.validation.released_columns.length} released columns · original deviation ${readiness.validation.original_deviation.toPrecision(6)}` : "Validates preparation, roles, parameters and a defined IL denominator without running the optimizer. Editing inputs invalidates this check."}</p>
    </li></ul>
    {readiness.validationError && <p role="alert" className="validation-errors">{readiness.validationError}</p>}
    <div className="readiness-actions"><Button variant="outline" isDisabled={!readiness.localReady || readiness.validating} onPress={() => { void readiness.validate(); }}>{readiness.validating ? "Validating with Python…" : "Validate with Python"}</Button>
      <Button isDisabled={!readiness.pythonReady || readiness.validating} onPress={() => { if (readiness.pythonReady) void workspace.runTrial(); }}>Run validated trial</Button></div>
    <p className="fineprint">Validation is not a feasibility or privacy guarantee. Each run is still validated independently by Python. No run is automatically retried and no privacy constraint is relaxed.</p>
    </div>
  </Panel>;
}
