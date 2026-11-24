import {
  BarChart3,
  Database,
  Download,
  FlaskConical,
  LayoutDashboard,
  SlidersHorizontal,
  Tags,
} from "lucide-react";
export const steps = [
  { name: "Overview", icon: LayoutDashboard },
  { name: "Dataset", icon: Database },
  { name: "Attributes", icon: Tags },
  { name: "Preparation", icon: SlidersHorizontal },
  { name: "Experiments", icon: FlaskConical },
  { name: "Analysis", icon: BarChart3 },
  { name: "Finalize & Download", icon: Download },
] as const;
export type WorkflowPage = (typeof steps)[number]["name"];
export const descriptions: Record<WorkflowPage, string> = {
  Overview:
    "A clear path from your original data to an informed release decision.",
  Dataset: "Understand your data before making changes.",
  Attributes:
    "Define what each attribute means and how it should be protected.",
  Preparation: "Make explicit, traceable decisions about data quality.",
  Experiments: "Design a bounded search for the right privacy–utility balance.",
  Analysis: "Compare privacy protection and information preservation.",
  "Finalize & Download":
    "Review the evidence and prepare your release package.",
};
