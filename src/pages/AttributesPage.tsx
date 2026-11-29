import { Button } from "@heroui/react";
import { Tags } from "lucide-react";
import { useWorkspace } from "../app/WorkspaceContext";
import { Panel } from "../components/ui";
import { AwaitDataset } from "../features/dataset/AwaitDataset";
import { AttributeRegister } from "../features/attributes/AttributeRegister";

export function AttributesPage() {
  const { dataset, setConfirmed, busy, qids, sas, go } = useWorkspace();
  if (dataset.metadata_only) return <AwaitDataset />;
  if (!dataset.attributes.length) return <Panel className="empty"><h2>Load a dataset to classify attributes</h2><p>Import a CSV or Excel worksheet first. No attribute roles will be guessed for you.</p><Button onPress={() => go("Dataset")}>Choose dataset</Button></Panel>;
  return <>
    <div className="context-callout"><Tags size={20} /><div><strong>Privacy roles are research decisions.</strong><p>A detected type does not determine a privacy role. Only QIDs and sensitive attributes are released; Identifier, Other and excluded columns are removed. Review numerical units: no scaling is applied.</p></div></div>
    <AttributeRegister key={dataset.id ?? dataset.checksum ?? dataset.name} />
    <div className="bottom-action attribute-review-footer"><span>{!qids.length || !sas.length ? "Choose at least one QID and one sensitive attribute." : "Review the full register, including attributes outside the current filters."}</span>
      <Button isDisabled={busy || !qids.length || !sas.length} onPress={() => { setConfirmed(true); go("Preparation"); }}>Confirm attribute roles</Button>
    </div>
  </>;
}
