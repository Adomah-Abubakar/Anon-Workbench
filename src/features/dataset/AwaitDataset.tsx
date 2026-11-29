import { Button } from "@heroui/react";
import { useWorkspace } from "../../app/WorkspaceContext";
import { Panel } from "../../components/ui";

export function AwaitDataset() {
  const { dataset, go } = useWorkspace();
  if (!dataset.metadata_only) return <Panel className="empty"><h2>Choose a dataset to continue</h2><p>Import a CSV or Excel worksheet before classifying attributes, preparing columns or configuring an experiment.</p><Button onPress={() => go("Dataset")}>Choose dataset</Button></Panel>;
  return <Panel className="empty"><h2>Re-upload the original dataset to continue</h2>
    <p>Saved trial analyses are available in Analysis without uploading records. To inspect or classify data, prepare columns or start a new trial, re-upload the matching source file.</p>
    <div className="button-row"><Button onPress={() => go("Dataset")}>Choose original dataset</Button><Button variant="outline" onPress={() => go("Analysis")}>View saved analyses</Button></div>
  </Panel>;
}
