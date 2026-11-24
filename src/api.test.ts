import { afterEach, describe, expect, it, vi } from "vitest";
import { apiRequest, ApiError, uploadCsv, inspectWorkbook } from "./api";

afterEach(() => vi.unstubAllGlobals());

describe("Python API contract", () => {
  it("passes explicit CSV interpretation choices after verifying importer revision", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ import_revision: 2 })),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: "csv" }), { status: 201 }),
      );
    vi.stubGlobal("fetch", fetch);
    await uploadCsv(new File(["0;A"], "sample.csv"), {
      encoding: "cp1252",
      delimiter: ";",
      header_row: 0,
    });
    const form = fetch.mock.calls[1][1].body as FormData;
    expect(form.get("delimiter")).toBe(";");
    expect(form.get("header_row")).toBe("0");
    expect(form.get("encoding")).toBe("cp1252");
  });
  it("checks Excel capability before sending a workbook to an old backend", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ status: "ok" })));
    vi.stubGlobal("fetch", fetch);
    await expect(
      inspectWorkbook(new File(["fixture"], "sample.xlsx")),
    ).rejects.toThrow("Restart the local Python service");
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it("uploads Excel as multipart to the worksheet-selection endpoint", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            input_formats: ["csv", "xlsx", "xls"],
            import_revision: 2,
          }),
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: "book", sheets: [] }), {
          status: 201,
        }),
      );
    vi.stubGlobal("fetch", fetch);
    await inspectWorkbook(new File(["fixture"], "sample.xlsx"));
    expect(fetch.mock.calls[1][0]).toBe("/api/workbooks");
    expect(fetch.mock.calls[1][1].body).toBeInstanceOf(FormData);
    expect(fetch.mock.calls[1][1].headers["Content-Type"]).toBeUndefined();
  });
  it("uses same-origin session credentials and the API prefix", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ status: "ok" }), { status: 200 }),
      );
    vi.stubGlobal("fetch", fetch);
    expect(await apiRequest("/health")).toEqual({ status: "ok" });
    expect(fetch).toHaveBeenCalledWith(
      "/api/health",
      expect.objectContaining({ credentials: "same-origin" }),
    );
  });
  it("preserves server validation messages and status", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ error: "Resolve missing values" }), {
          status: 400,
        }),
      ),
    );
    await expect(apiRequest("/datasets/x/runs")).rejects.toEqual(
      new ApiError("Resolve missing values", 400),
    );
  });
  it("uploads multipart files without an incorrect JSON content type", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ id: "uploaded" }), { status: 201 }),
      );
    vi.stubGlobal("fetch", fetch);
    await uploadCsv(
      new File(["age,sa\n1,A"], "test.csv", { type: "text/csv" }),
    );
    const options = fetch.mock.calls[0][1];
    expect(options.body).toBeInstanceOf(FormData);
    expect(options.headers["Content-Type"]).toBeUndefined();
  });
  it("handles offline service and empty deletion responses", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
    await expect(apiRequest("/health")).rejects.toThrow(
      "Cannot reach the local Python API",
    );
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(null, { status: 204 })),
    );
    expect(
      await apiRequest("/datasets/x", { method: "DELETE" }),
    ).toBeUndefined();
  });
});
