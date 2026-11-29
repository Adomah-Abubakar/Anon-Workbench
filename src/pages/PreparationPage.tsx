import { Button } from "@heroui/react";
import { useWorkspace } from "../app/WorkspaceContext";
import { AwaitDataset } from "../features/dataset/AwaitDataset";
import { PreparationPlan } from "../features/preparation/PreparationPlan";
import { preparationPlan } from "../features/preparation/preparationPlan";

export function PreparationPage() {
  const { dataset, go } = useWorkspace();
  if (dataset.metadata_only || !dataset.attributes.length) return <AwaitDataset />;
  const plan = preparationPlan(dataset.attributes);
  return <>
    <PreparationPlan key={dataset.id ?? dataset.name} />
    <div className="bottom-action"><span>{plan.issues.length ? `${plan.issues.length} retained attributes need attention. Experiments will explain any remaining blockers.` : "Source records remain unchanged. Validate the declared configuration in Experiments."}</span>
      <Button onPress={() => go("Experiments")}>Review experiment readiness</Button></div>
  </>;
}
