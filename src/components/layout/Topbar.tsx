import { ChevronRight, CircleHelp, Menu, Palette } from "lucide-react";
import { useWorkspace } from "../../app/WorkspaceContext";

export function Topbar() {
  const { page, dataset, setModal, setMobileNav } = useWorkspace();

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
        <span className="local-workspace-label">Local workspace</span>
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
      </div>
    </header>
  );
}
