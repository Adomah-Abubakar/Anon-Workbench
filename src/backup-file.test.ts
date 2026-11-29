import { describe, expect, it, vi } from "vitest";
import { readProjectBackup } from "./features/projects/backupFile";

const valid = {
  format_version: 2,
  source: {
    name: "study.xls",
    checksum: "a".repeat(64),
    records: 2,
    source_import: { format: "xls", header_row: 1, worksheet: "Sheet1" },
  },
  draft: { attributes: [], parameters: {} },
};
const file = (name: string, content: string, size = content.length) => ({
  name,
  size,
  text: vi.fn(async () => content),
});

describe("configuration backup file selection", () => {
  it.each(["study.xls", "study.xlsx", "study.xlsm", "study.csv"])(
    "guides %s to Dataset without parsing its contents",
    async (name) => {
      const input = file(name, "\uFFFD\uFFFD\u0011ࡱ\u001a\uFFFD");
      await expect(readProjectBackup(input)).rejects.toThrow(
        "Dataset → Choose CSV or Excel",
      );
      expect(input.text).not.toHaveBeenCalled();
    },
  );
  it.each([
    "\uFFFD\uFFFD\u0011ࡱ\u001a\uFFFD",
    "private_patient,diagnosis\nAlice,private",
    "{",
  ])(
    "does not expose invalid file contents in parser errors",
    async (content) => {
      await expect(
        readProjectBackup(file("renamed.json", content)),
      ).rejects.toThrow("not a valid JSON configuration backup");
    },
  );
  it.each(["null", "[]", "42", '"string"', "{}", '{"format_version":1}'])(
    "handles unsupported JSON %s without a type error",
    async (content) => {
      await expect(
        readProjectBackup(file("backup.json", content)),
      ).rejects.toThrow("format version 2");
    },
  );
  it("reads a valid backup with a UTF-8 BOM and uppercase extension", async () => {
    expect(
      await readProjectBackup(
        file("backup.JSON", "\uFEFF" + JSON.stringify(valid)),
      ),
    ).toEqual({ source: valid.source, draft: valid.draft });
  });
  it("keeps the existing size budget", async () => {
    const input = file("backup.json", "{}", 4 * 1024 * 1024 + 1);
    await expect(readProjectBackup(input)).rejects.toThrow("4 MB");
    expect(input.text).not.toHaveBeenCalled();
  });
  it("handles file read failure without exposing an exception", async () => {
    const input = {
      ...file("backup.json", "{}"),
      text: vi.fn(async () => {
        throw new Error("internal reader error");
      }),
    };
    await expect(readProjectBackup(input)).rejects.toThrow(
      "Could not read this configuration backup",
    );
  });
});
