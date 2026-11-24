export const analysisTabs = [
  "Comparison",
  "Attribute impact",
  "Group analysis",
  "Run history",
  "Preparation & provenance",
] as const;
export function visibleAnalysisTabs(demo: boolean) {
  return demo
    ? analysisTabs.filter((tab) => tab !== "Preparation & provenance")
    : [...analysisTabs];
}
export function analysisTabId(tab: string) {
  return `analysis-tab-${tab.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
}
