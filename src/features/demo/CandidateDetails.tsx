import { useWorkspace } from "../../app/WorkspaceContext";
import { Badge } from "../../components/ui";
import { eligible } from "../../data";

export function CandidateDetails() {
  const { candidate } = useWorkspace();

  return (
    <>
      <div className="candidate-heading">
        <h3>Configuration {candidate.id}</h3>
        <Badge tone={eligible(candidate) ? "green" : "amber"}>
          {eligible(candidate) ? "Eligible in demo" : "Requires review"}
        </Badge>
      </div>
      <dl className="metrics">
        {[
          ["Minimum group size (k)", candidate.k],
          ["Configured clusters", candidate.clusters],
          ["Entropy weight (λ)", candidate.lambda],
          ["Information loss", candidate.il.toFixed(4)],
          [
            "Objective (IL − λH)",
            (candidate.il - candidate.lambda * candidate.entropy).toFixed(4),
          ],
          ["Entropy sum", candidate.entropy.toFixed(2)],
          ["Homogeneity-exposed records", candidate.ha],
          ["Linkage-exposed records (>5%)", candidate.linkage],
        ].map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <p className="fineprint">
        Illustrative checks: HA = 0, linkage &gt;5% = 0, achieved k ≥ required
        k, IL ≤ 0.60. These are demo criteria, not release approval.
      </p>
    </>
  );
}
