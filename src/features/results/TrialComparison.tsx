import { useState } from "react";
import { Button } from "@heroui/react";
import type { TrialSummary } from "../../api";
import { comparableTrials, exposureLabel } from "./trialPresentation";

export function TrialComparison({ trials, selected, onSelect }: { trials: TrialSummary[]; selected: string; onSelect: (id: string) => void }) {
  const completed = trials.filter(t => t.status === "completed" && t.metrics && t.privacy);
  const [leftId, setLeft] = useState(""), [rightId, setRight] = useState(selected);
  const right = completed.find(t => t.id === rightId) ?? completed.at(-1);
  const left = completed.find(t => t.id === leftId) ?? completed.find(t => t.id !== right?.id) ?? completed[0];
  const comparable = left && right && comparableTrials(left, right);
  const sameLambda = left?.parameters.lambda === right?.parameters.lambda;
  const number = (value: number | undefined) => value === undefined || !Number.isFinite(value) ? "—" : value !== 0 && Math.abs(value) < .00001 ? value.toExponential(6) : value.toLocaleString(undefined, { maximumSignificantDigits: 8 });
  return <details className="panel trial-comparison"><summary>Compare two completed trials</summary>
    <div className="trial-comparison-content"><p>Compare only the same source records and attribute/preparation schema. Different λ objective scores are not ranked. No configuration is automatically declared best or release-approved.</p>
      {completed.length < 2 ? <p>Two distinct completed trials are required. Failed trials do not have invented metrics.</p> : <>
        <div className="comparison-pickers">{([["Left trial", left, setLeft], ["Right trial", right, setRight]] as const).map(([label, trial, set]) => <label className="field" key={label}><span>{label}</span><select value={trial?.id ?? ""} onChange={e => set(e.target.value)}>{completed.map(t => <option key={t.id} value={t.id}>Trial {t.number} · k={t.parameters.k}, C={t.parameters.clusters}, λ={t.parameters.lambda}</option>)}</select></label>)}</div>
        {!comparable ? <p role="status">Choose two distinct trials with the same source checksum, record count and preparation/classification identity. These selections are not comparable.</p> : <>
          {!sameLambda && <p className="comparison-warning" role="status">The λ weights differ. IL and exposure are shown, but objective scores are not compared or ranked.</p>}
          <div className="table-scroll"><table className="data-table comparison-table"><caption className="sr-only">Side-by-side saved trial evidence, not automatic selection</caption><thead><tr><th>Measure / setting</th><th>Trial {left.number}</th><th>Trial {right.number}</th></tr></thead><tbody>
            {(["k", "clusters", "lambda", "population", "iterations", "seed"] as const).map(key => <tr key={key}><th scope="row">{key === "lambda" ? "Entropy weight (λ)" : key}</th><td>{left.parameters[key]}</td><td>{right.parameters[key]}</td></tr>)}
            {[
              ["Information loss", number(left.metrics!.information_loss), number(right.metrics!.information_loss)],
              ["HA-exposed records (any SA)", exposureLabel(left.privacy!.homogeneity_attack_records, left.records), exposureLabel(right.privacy!.homogeneity_attack_records, right.records)],
              ["Minimum released class size", number(left.privacy!.minimum_equivalence_class_size), number(right.privacy!.minimum_equivalence_class_size)],
              ["Released equivalence classes", number(left.privacy!.equivalence_classes), number(right.privacy!.equivalence_classes)],
              ["Entropy sum", number(left.metrics!.entropy_sum), number(right.metrics!.entropy_sum)],
              ["Objective (IL − λH)", sameLambda ? number(left.metrics!.objective) : "Not compared: different λ", sameLambda ? number(right.metrics!.objective) : "Not compared: different λ"],
              ...["0.05", "0.075", "0.1"].map(tau => [`Linkage-exposed records (risk > ${Number(tau) * 100}%)`, exposureLabel(left.privacy!.linkage_attack_records[tau], left.records), exposureLabel(right.privacy!.linkage_attack_records[tau], right.records)]),
              ["Execution seconds", number(left.seconds), number(right.seconds)],
            ].map(([label, a, b]) => <tr key={label}><th scope="row">{label}</th><td>{a}</td><td>{b}</td></tr>)}
          </tbody></table></div>
          <div className="button-row"><Button variant="outline" onPress={() => onSelect(left.id)}>View full trial {left.number}</Button><Button variant="outline" onPress={() => onSelect(right.id)}>View full trial {right.number}</Button></div>
        </>}
      </>}
    </div>
  </details>;
}
