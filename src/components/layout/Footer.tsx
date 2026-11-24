import { ShieldCheck } from "lucide-react";
import { useWorkspace } from "../../app/WorkspaceContext";

export function Footer() {
  const { backend } = useWorkspace();

  return (
    <footer className="main-footer">
      <span>
        AnonWorkbench <span>·</span> Open-source dataset anonymization
      </span>
      <span>
        <ShieldCheck size={13} />
        Local-first ·{" "}
        {backend === "online" ? "Python API connected" : "Python API offline"}
      </span>
    </footer>
  );
}
