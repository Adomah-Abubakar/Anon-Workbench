import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AppearanceProvider, useAppearance } from "./app/AppearanceContext";
import {
  APPEARANCE_KEY,
  defaultAppearance,
  parseAppearance,
  readAppearance,
  resolveTheme,
  saveAppearance,
} from "./app/appearance";
import { AppearancePanel } from "./features/appearance/AppearancePanel";

describe("appearance preferences", () => {
  it("preserves the original Light/Cloud default", () => {
    expect(parseAppearance(null)).toEqual(defaultAppearance);
    expect(defaultAppearance).toEqual({ theme: "light", background: "cloud" });
  });
  it.each([
    "invalid-json",
    "[]",
    "null",
    '"dark"',
    '{"theme":"unknown","background":"url(evil)"}',
  ])("recovers safely from %s", (value) => {
    expect(parseAppearance(value)).toEqual(defaultAppearance);
  });
  it("restores known choices without accepting arbitrary settings", () => {
    expect(
      parseAppearance(
        '{"theme":"dark","background":"violet","dataset":"do-not-store"}',
      ),
    ).toEqual({ theme: "dark", background: "violet" });
  });
  it("stores only the allowlisted appearance fields", () => {
    const values: Record<string, string> = {};
    const storage = {
      getItem: (key: string) => values[key] ?? null,
      setItem: (key: string, value: string) => {
        values[key] = value;
      },
    };
    const preferences = {
      theme: "system" as const,
      background: "mint" as const,
      dataset: { secret: "must never persist" },
    };
    expect(saveAppearance(preferences, storage)).toBe(true);
    expect(Object.keys(values)).toEqual([APPEARANCE_KEY]);
    expect(JSON.parse(values[APPEARANCE_KEY])).toEqual({
      theme: "system",
      background: "mint",
    });
    expect(readAppearance(storage)).toEqual({
      theme: "system",
      background: "mint",
    });
  });
  it("works when browser storage is blocked", () => {
    const storage = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    expect(readAppearance(storage)).toEqual(defaultAppearance);
    expect(saveAppearance(defaultAppearance, storage)).toBe(false);
  });
  it("follows the system only when System is selected", () => {
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
    expect(resolveTheme("light", true)).toBe("light");
    expect(resolveTheme("dark", false)).toBe("dark");
  });
  it("renders all controls as keyboard-selectable native radios", () => {
    const html = renderToStaticMarkup(
      <AppearanceProvider>
        <AppearancePanel />
      </AppearanceProvider>,
    );
    expect((html.match(/type="radio"/g) ?? []).length).toBe(7);
    for (const label of [
      "Light",
      "Dark",
      "System",
      "Cloud",
      "Mint",
      "Sky",
      "Violet",
      "Reset appearance",
    ])
      expect(html).toContain(label);
  });
  it("guards the appearance context boundary", () => {
    function Orphan() {
      useAppearance();
      return null;
    }
    expect(() => renderToStaticMarkup(<Orphan />)).toThrow(
      "AppearanceProvider",
    );
  });
});
