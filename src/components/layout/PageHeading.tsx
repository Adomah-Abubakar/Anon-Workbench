import { Button } from "@heroui/react";
import { Download } from "lucide-react";
import { descriptions } from "../../app/workflow";
import { useWorkspace } from "../../app/WorkspaceContext";
import { download } from "../../data";

export function PageHeading() {
  const { page, dataset, reports, selectedRun, candidate, go, exportConfig } =
    useWorkspace();

  return (
    <div className="page-heading">
      <div>
        <div className="eyebrow">RESEARCH WORKSPACE</div>
        <h1>
          {page === "Analysis"
            ? "Configuration analysis"
            : page === "Attributes"
              ? "Attribute classification"
              : page === "Experiments"
                ? "Configure your experiment"
                : page === "Finalize & Download"
                  ? "Review & finalize"
                  : page === "Overview"
                    ? "Your anonymization workspace"
                    : page === "Dataset"
                      ? "Explore your dataset"
                      : "Prepare your dataset"}
        </h1>
        <p>{descriptions[page]}</p>
      </div>
      <div className="heading-actions">
        {page === "Analysis" ? (
          <>
            <Button
              variant="outline"
              onPress={() =>
                download(
                  dataset.demo
                    ? "illustrative-analysis.json"
                    : "anonworkbench-analysis.json",
                  JSON.stringify(
                    dataset.demo
                      ? {
                          illustrative: true,
                          candidate,
                          objective:
                            candidate.il - candidate.lambda * candidate.entropy,
                        }
                      : (reports.find((r) => r.run_id === selectedRun) ??
                          reports.at(-1)),
                    null,
                    2,
                  ),
                )
              }
              isDisabled={!dataset.demo && !reports.length}
            >
              <Download size={16} />
              Export analysis
            </Button>
            <Button
              onPress={() => go("Finalize & Download")}
              isDisabled={!dataset.demo && !reports.length}
            >
              Review selection
            </Button>
          </>
        ) : (
          <Button variant="outline" onPress={exportConfig}>
            <Download size={16} />
            Export settings
          </Button>
        )}
      </div>
    </div>
  );
}
