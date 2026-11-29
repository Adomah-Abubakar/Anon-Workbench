import { useState } from "react";
import { Button } from "@heroui/react";
import { candidates } from "../../data";
import { Panel, Badge } from "../../components/ui";
import { DemoChart } from "./DemoChart";

export function DemoPreview({ onClose }: { onClose: () => void }) {
  const [selected, setSelected] = useState("C04");
  const candidate = candidates.find(c => c.id === selected)!;
  return <section className="overview-demo" aria-label="Isolated demo preview">
    <div className="overview-demo-heading"><div><Badge>Illustrative only</Badge><h2>Explore a demonstration</h2>
      <p>These are fixed example results, not calculations from your dataset. This preview does not change your project, uploaded records or saved trials.</p></div>
      <Button variant="outline" onPress={onClose}>Close demo preview</Button></div>
    <div className="analysis-grid"><Panel><div className="panel-heading"><h3>Privacy–utility trade-off</h3></div><DemoChart selected={selected} onSelect={setSelected} /></Panel>
      <Panel className="demo-preview-summary"><h3>Example {candidate.id}</h3><label className="field"><span>Example configuration</span><select value={selected} onChange={e => setSelected(e.target.value)}>{candidates.map(c => <option key={c.id} value={c.id}>{c.id}</option>)}</select></label>
        <dl className="metrics"><div><dt>Clusters</dt><dd>{candidate.clusters}</dd></div><div><dt>Minimum group size (k)</dt><dd>{candidate.k}</dd></div><div><dt>Information loss</dt><dd>{candidate.il}</dd></div><div><dt>HA-exposed records</dt><dd>{candidate.ha}</dd></div></dl>
        <p>No optimizer runs and no release artifact is created by this preview.</p></Panel></div>
  </section>;
}
