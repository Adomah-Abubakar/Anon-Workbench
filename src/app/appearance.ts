export const APPEARANCE_KEY = "anonworkbench.appearance.v1";
export type ColorMode = "light" | "dark" | "system";
export const backgrounds = [
  { id: "cloud", label: "Cloud", light: "#f6f8fa", dark: "#0d151c" },
  { id: "mint", label: "Mint", light: "#eef7f3", dark: "#0c1b18" },
  { id: "sky", label: "Sky", light: "#eef4fc", dark: "#101a2a" },
  { id: "violet", label: "Violet", light: "#f3f0fa", dark: "#1a1526" },
] as const;
export type Background = (typeof backgrounds)[number]["id"];
export type Appearance = { theme: ColorMode; background: Background };
export const defaultAppearance: Appearance = {
  theme: "light",
  background: "cloud",
};
type StorageAccess = Pick<Storage, "getItem" | "setItem">;

export function parseAppearance(raw: string | null): Appearance {
  try {
    const value = JSON.parse(raw ?? "null");
    if (!value || typeof value !== "object" || Array.isArray(value))
      return { ...defaultAppearance };
    return {
      theme: ["light", "dark", "system"].includes(value.theme)
        ? value.theme
        : defaultAppearance.theme,
      background: backgrounds.some((b) => b.id === value.background)
        ? value.background
        : defaultAppearance.background,
    };
  } catch {
    return { ...defaultAppearance };
  }
}

export function readAppearance(storage?: StorageAccess): Appearance {
  try {
    return parseAppearance(
      (storage ?? window.localStorage).getItem(APPEARANCE_KEY),
    );
  } catch {
    return { ...defaultAppearance };
  }
}

export function saveAppearance(
  preferences: Appearance,
  storage?: StorageAccess,
): boolean {
  try {
    // Serialize only these allowlisted appearance fields, never workspace state.
    const value = parseAppearance(
      JSON.stringify({
        theme: preferences.theme,
        background: preferences.background,
      }),
    );
    (storage ?? window.localStorage).setItem(
      APPEARANCE_KEY,
      JSON.stringify(value),
    );
    return true;
  } catch {
    return false;
  }
}

export function resolveTheme(
  theme: ColorMode,
  systemDark: boolean,
): "light" | "dark" {
  return theme === "system" ? (systemDark ? "dark" : "light") : theme;
}

export function applyAppearance(
  preferences: Appearance,
  systemDark: boolean,
  target: Document = document,
) {
  const resolved = resolveTheme(preferences.theme, systemDark);
  target.documentElement.dataset.theme = resolved;
  target.documentElement.dataset.background = preferences.background;
  target.documentElement.classList.toggle("dark", resolved === "dark");
  target.documentElement.classList.toggle("light", resolved === "light");
  target
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", resolved === "dark" ? "#131f28" : "#087f79");
}

export function systemPrefersDark(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-color-scheme: dark)").matches
  );
}

export function initializeAppearance() {
  applyAppearance(readAppearance(), systemPrefersDark());
}
