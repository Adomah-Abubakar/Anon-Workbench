import { useRef } from "react";
import { analysisTabId, visibleAnalysisTabs } from "./analysisTabs";

export function AnalysisTabs({
  selected,
  onSelect,
  demo,
}: {
  selected: string;
  onSelect: (tab: string) => void;
  demo: boolean;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const tabs = visibleAnalysisTabs(demo);
  return (
    <div
      className="tabs analysis-tabs"
      role="tablist"
      aria-label="Analysis views"
    >
      {tabs.map((tab, index) => (
        <button
          key={tab}
          ref={(button) => {
            refs.current[index] = button;
          }}
          id={analysisTabId(tab)}
          role="tab"
          aria-selected={selected === tab}
          aria-controls="analysis-panel"
          tabIndex={selected === tab ? 0 : -1}
          className={selected === tab ? "selected" : ""}
          onClick={() => onSelect(tab)}
          onKeyDown={(event) => {
            const next =
              event.key === "ArrowRight"
                ? (index + 1) % tabs.length
                : event.key === "ArrowLeft"
                  ? (index + tabs.length - 1) % tabs.length
                  : event.key === "Home"
                    ? 0
                    : event.key === "End"
                      ? tabs.length - 1
                      : -1;
            if (next < 0) return;
            event.preventDefault();
            onSelect(tabs[next]);
            refs.current[next]?.focus();
          }}
        >
          {tab}
        </button>
      ))}
    </div>
  );
}
