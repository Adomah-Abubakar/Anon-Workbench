import {
  ArrowUpRight,
  ChevronDown,
  CircleHelp,
  FolderOpen,
  Hexagon,
  Layers3,
  Settings2,
  ShieldCheck,
} from "lucide-react";
import { steps } from "../../app/workflow";
import { useWorkspace } from "../../app/WorkspaceContext";

export function Sidebar() {
  const { page, dataset, setModal, mobileNav, go } = useWorkspace();

  return (
    <aside className={`sidebar ${mobileNav ? "open" : ""}`}>
      <a
        className="brand"
        href="#"
        onClick={(e) => {
          e.preventDefault();
          go("Overview");
        }}
      >
        <span className="brand-mark">
          <Hexagon size={27} />
          <Layers3 size={12} />
        </span>
        AnonWorkbench<span className="brand-version">BETA</span>
      </a>
      <div className="workspace-label">WORKSPACE</div>
      <button className="project-picker" onClick={() => go("Overview")}>
        <span className="project-symbol">
          <FolderOpen size={17} />
        </span>
        <span>
          <strong title={dataset.name}>{dataset.id || dataset.metadata_only || dataset.demo ? dataset.name : "No project open"}</strong>
          <small>
            {dataset.demo ? "Illustrative demo" : dataset.metadata_only ? "Saved project" : dataset.id ? "Local Python session" : "Create or open a project"}
          </small>
        </span>
        <ChevronDown size={15} />
      </button>
      <div className="workspace-label workflow-label">
        ANONYMIZATION WORKFLOW
      </div>
      <nav aria-label="Project workflow">
        {steps.map((step) => (
          <button
            key={step.name}
            className={`nav-item ${page === step.name ? "active" : ""}`}
            aria-current={page === step.name ? "step" : undefined}
            onClick={() => go(step.name)}
          >
            <step.icon size={18} />
            <span>{step.name}</span>
          </button>
        ))}
      </nav>
      <div className="sidebar-tip">
        <ShieldCheck size={22} />
        <strong>Your research. Your control.</strong>
        <p>Understand the trade-offs before you share your data.</p>
        <button onClick={() => setModal("help")}>
          About this draft <ArrowUpRight size={13} />
        </button>
      </div>
      <div className="sidebar-footer">
        <button className="nav-item" onClick={() => setModal("settings")}>
          <Settings2 size={18} />
          Workspace settings
        </button>
        <button className="nav-item" onClick={() => setModal("help")}>
          <CircleHelp size={18} />
          Help & documentation
        </button>
        <div className="open-source">
          <span />
          Open-source research workbench
        </div>
      </div>
    </aside>
  );
}
