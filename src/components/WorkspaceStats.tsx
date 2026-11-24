import { Database, FlaskConical, Layers3, LockKeyhole } from "lucide-react";
import { useWorkspace } from "../app/WorkspaceContext";
import { Panel } from "./ui";

export function WorkspaceStats() {
  const { dataset, reports, qids, sas } = useWorkspace();

  return (
    <div className="stat-grid">
      {[
        {
          icon: Database,
          name: "Records",
          value: dataset.rows.length.toLocaleString(),
          detail: dataset.demo
            ? "Synthetic demonstration dataset"
            : dataset.name,
        },
        {
          icon: Layers3,
          name: "Quasi-identifiers",
          value: qids.length,
          detail: "Attributes to transform",
        },
        {
          icon: LockKeyhole,
          name: "Sensitive attributes",
          value: sas.length,
          detail: "Attributes to protect",
        },
        {
          icon: FlaskConical,
          name: "Trial results",
          value: dataset.demo ? "6" : String(reports.length),
          detail: dataset.demo
            ? "Illustrative candidates"
            : "Computed by Python",
        },
      ].map((s) => (
        <Panel className="stat" key={s.name}>
          <div className="stat-icon">
            <s.icon size={20} />
          </div>
          <div>
            <span>{s.name}</span>
            <strong>{s.value}</strong>
            <small>{s.detail}</small>
          </div>
        </Panel>
      ))}
    </div>
  );
}
