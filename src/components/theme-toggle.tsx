"use client";

import { Moon, Sun } from "lucide-react";
import { applyThemePreference, saveThemePreference } from "@/lib/global-settings";

export function ThemeToggle() {
  function handleClick() {
    const currentTheme =
      document.documentElement.dataset.theme === "dark" ? "dark" : "light";
    const nextTheme = currentTheme === "dark" ? "light" : "dark";

    saveThemePreference(nextTheme);
    applyThemePreference(nextTheme);
  }

  return (
    <button
      aria-label="화면 테마 전환"
      className="theme-toggle"
      onClick={handleClick}
      title="화면 테마 전환"
      type="button"
    >
      <Moon aria-hidden="true" className="theme-toggle-dark-icon h-4 w-4" />
      <Sun aria-hidden="true" className="theme-toggle-light-icon h-4 w-4" />
      <span className="theme-toggle-dark-label">다크</span>
      <span className="theme-toggle-light-label">라이트</span>
    </button>
  );
}
