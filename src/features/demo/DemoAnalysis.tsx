import { Check } from "lucide-react";
import { useWorkspace } from "../../app/WorkspaceContext";
import { Badge, Empty, Panel } from "../../components/ui";
import { candidates } from "../../data";
import { DemoComparison } from "./DemoComparison";

export function DemoAnalysis() {
  const { tab } = useWorkspace();

  return tab === "Comparison" ? (
    <DemoComparison />
  ) : tab === "Attribute impact" ? (
    <Empty title="Attribute impact analysis">
      This view will show per-attribute numerical error, categorical changes,
      distributions, and missingness. The draft does not invent measurements
      from the selected synthetic metrics.
    </Empty>
  ) : tab === "Group analysis" ? (
    <Empty title="Group-level evidence">
      The connected backend will return group sizes, homogeneous sensitive
      attributes, and diversity measures. Group assignments are not included in
      this illustrative fixture.
    </Empty>
  ) : (
    <Panel>
      <div className="panel-heading">
        <h2>Illustrative run history</h2>
        <Badge>Demo only</Badge>
      </div>
      {candidates.map((c) => (
        <div className="history-item" key={c.id}>
          <span className="history-icon">
            <Check size={17} />
          </span>
          <div>
            <strong>
              {c.id} · {c.clusters} clusters
            </strong>
            <p>Illustrative result fixture · no optimizer executed</p>
          </div>
          <span>{c.seconds}s</span>
        </div>
      ))}
    </Panel>
  );
}
