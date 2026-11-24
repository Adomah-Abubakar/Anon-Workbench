import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import {
  APPEARANCE_KEY,
  applyAppearance,
  defaultAppearance,
  parseAppearance,
  readAppearance,
  resolveTheme,
  saveAppearance,
  systemPrefersDark,
  type Appearance,
  type Background,
  type ColorMode,
} from "./appearance";

type AppearanceState = {
  preferences: Appearance;
  resolvedTheme: "light" | "dark";
  canPersist: boolean;
  setTheme: (theme: ColorMode) => void;
  setBackground: (background: Background) => void;
  resetAppearance: () => void;
};
const AppearanceContext = createContext<AppearanceState | null>(null);

export function AppearanceProvider({ children }: { children: ReactNode }) {
  const [preferences, setPreferences] = useState(readAppearance);
  const [systemDark, setSystemDark] = useState(systemPrefersDark);
  const [canPersist, setCanPersist] = useState(true);

  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const changed = () => setSystemDark(media.matches);
    media.addEventListener("change", changed);
    return () => media.removeEventListener("change", changed);
  }, []);
  useEffect(() => {
    applyAppearance(preferences, systemDark);
    setCanPersist(saveAppearance(preferences));
  }, [preferences, systemDark]);
  useEffect(() => {
    function changed(event: StorageEvent) {
      if (event.key === APPEARANCE_KEY || event.key === null)
        setPreferences(parseAppearance(event.newValue));
    }
    window.addEventListener("storage", changed);
    return () => window.removeEventListener("storage", changed);
  }, []);

  return (
    <AppearanceContext.Provider
      value={{
        preferences,
        resolvedTheme: resolveTheme(preferences.theme, systemDark),
        canPersist,
        setTheme: (theme) =>
          setPreferences((current) => ({ ...current, theme })),
        setBackground: (background) =>
          setPreferences((current) => ({ ...current, background })),
        resetAppearance: () => setPreferences({ ...defaultAppearance }),
      }}
    >
      {children}
    </AppearanceContext.Provider>
  );
}

export function useAppearance() {
  const value = useContext(AppearanceContext);
  if (!value)
    throw new Error(
      "Appearance components must be rendered inside AppearanceProvider.",
    );
  return value;
}
