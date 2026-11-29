import type { Project } from "./projectDraft";

const datasetHelp = "For Excel or CSV data, use Dataset → Choose CSV or Excel.";
const formatHelp =
  "Choose an AnonWorkbench project backup (.json, format version 2), exported using Backup.";

export async function readProjectBackup(
  file: Pick<File, "name" | "size" | "text">,
): Promise<Pick<Project, "source" | "draft">> {
  if (!/\.json$/i.test(file.name))
    throw new Error(
      `This control imports configuration backups (.json), not dataset files. ${datasetHelp}`,
    );
  if (file.size > 4 * 1024 * 1024)
    throw new Error("Choose a configuration backup no larger than 4 MB.");
  let text: string;
  try {
    text = await file.text();
  } catch {
    throw new Error(
      "Could not read this configuration backup. Choose the file again.",
    );
  }
  let value;
  try {
    value = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch {
    throw new Error(
      `This file is not a valid JSON configuration backup. ${datasetHelp}`,
    );
  }
  if (
    !value ||
    typeof value !== "object" ||
    value.format_version !== 2 ||
    typeof value.source?.name !== "string" ||
    typeof value.source?.checksum !== "string" ||
    !Number.isInteger(value.source?.records) ||
    value.source.records < 0 ||
    !value.source.source_import ||
    typeof value.source.source_import !== "object" ||
    !Number.isInteger(value.source.source_import.header_row) ||
    value.source.source_import.header_row < 0 ||
    !["csv", "xls", "xlsx", "xlsm"].includes(
      value.source.source_import.format,
    ) ||
    !Array.isArray(value.draft?.attributes) ||
    !value.draft.parameters ||
    typeof value.draft.parameters !== "object"
  )
    throw new Error(formatHelp);
  return { source: value.source, draft: value.draft };
}
