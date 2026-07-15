import React from "react";
import { useTheme } from "@/hooks/use-theme";

export function ThemeToggle() {
  const { theme, setTheme } = useTheme();

  return (
    <button
      onClick={() => setTheme(theme === "light" ? "dark" : "light")}
      className="px-2 py-1 text-xs font-mono uppercase tracking-widest border border-border hover:bg-secondary transition-colors"
    >
      [{theme === "light" ? "DARK_MODE" : "LIGHT_MODE"}]
    </button>
  );
}
