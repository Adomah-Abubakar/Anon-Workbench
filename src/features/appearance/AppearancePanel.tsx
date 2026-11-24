import { Button } from "@heroui/react";
import { Check, Monitor, Moon, Sun } from "lucide-react";
import type { CSSProperties } from "react";
import { useAppearance } from "../../app/AppearanceContext";
import { backgrounds, type ColorMode } from "../../app/appearance";

const modes = [
  { id: "light", label: "Light", icon: Sun },
  { id: "dark", label: "Dark", icon: Moon },
  { id: "system", label: "System", icon: Monitor },
] as const;

export function AppearancePanel() {
  const {
    preferences,
    resolvedTheme,
    setTheme,
    setBackground,
    resetAppearance,
    canPersist,
  } = useAppearance();
  return (
    <div className="appearance-panel">
      <p className="appearance-intro">
        Make this workspace feel right for you. These settings only change the
        interface.
      </p>
      <fieldset>
        <legend>Color mode</legend>
        <div className="appearance-modes">
          {modes.map((mode) => (
            <label
              key={mode.id}
              className={`appearance-mode ${preferences.theme === mode.id ? "chosen" : ""}`}
            >
              <input
                className="sr-only"
                type="radio"
                name="color-mode"
                aria-label={mode.label}
                value={mode.id}
                checked={preferences.theme === mode.id}
                onChange={() => setTheme(mode.id as ColorMode)}
              />
              <mode.icon size={22} aria-hidden="true" />
              <span>{mode.label}</span>
              {preferences.theme === mode.id && (
                <Check
                  className="appearance-check"
                  size={13}
                  aria-hidden="true"
                />
              )}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>Workspace background</legend>
        <div className="appearance-backgrounds">
          {backgrounds.map((background) => (
            <label
              key={background.id}
              className={`appearance-background ${preferences.background === background.id ? "chosen" : ""}`}
              style={
                {
                  "--swatch-light": background.light,
                  "--swatch-dark": background.dark,
                } as CSSProperties
              }
            >
              <input
                className="sr-only"
                type="radio"
                name="workspace-background"
                aria-label={background.label}
                value={background.id}
                checked={preferences.background === background.id}
                onChange={() => setBackground(background.id)}
              />
              <span className="appearance-swatch" aria-hidden="true">
                <span />
                <span />
                <span />
              </span>
              <span className="appearance-background-label">
                {background.label}
                {preferences.background === background.id && (
                  <Check size={14} aria-hidden="true" />
                )}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <p className="appearance-status" role="status">
        Using the {resolvedTheme} theme
        {preferences.theme === "system" ? ", following your device" : ""}.
      </p>
      <div className="appearance-privacy">
        <p>
          {canPersist
            ? "Only your theme and background are saved in this browser. Dataset values and scientific settings are not stored by this control."
            : "Browser storage is unavailable. Appearance changes still work for this session."}
        </p>
      </div>
      <Button variant="outline" onPress={resetAppearance}>
        Reset appearance
      </Button>
    </div>
  );
}
