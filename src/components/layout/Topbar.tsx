import { ChevronRight, CircleHelp, Menu, Palette } from "lucide-react";
import { useWorkspace } from "../../app/WorkspaceContext";
import { Badge } from "../ui";

export function Topbar() {
  const { page, dataset, setModal, setMobileNav, backend } = useWorkspace();

  return (
    <header className="topbar">
      <div className="breadcrumbs">
        <button
          className="mobile-menu"
          aria-label="Open navigation"
          onClick={() => setMobileNav(true)}
        >
          <Menu size={21} />
        </button>
        <span>Projects</span>
        <ChevronRight size={13} />
        <span className="breadcrumb-project">{dataset.name}</span>
        <ChevronRight size={13} />
        <strong>{page === "Finalize & Download" ? "Finalize" : page}</strong>
      </div>
      <div className="topbar-right">
        <Badge tone={backend === "online" ? "green" : "amber"}>
          {backend === "online"
            ? "Python connected"
            : backend === "checking"
              ? "Checking Python…"
              : "Python offline"}
        </Badge>
        <button
          className="appearance-trigger"
          aria-label="Change appearance"
          title="Appearance"
          onClick={() => setModal("appearance")}
        >
          <Palette size={18} />
        </button>
        <button
          className="help-icon"
          aria-label="Help"
          onClick={() => setModal("help")}
        >
          <CircleHelp size={18} />
        </button>
        <span className="avatar">R</span>
      </div>
    </header>
  );
}
