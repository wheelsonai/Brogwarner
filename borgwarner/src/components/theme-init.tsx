"use client";

import { useEffect } from "react";
import {
  getStoredTheme,
  applyTheme,
  getEffectiveTheme,
  listenToSystemTheme,
} from "@/lib/theme";

export function ThemeInit() {
  useEffect(() => {
    const stored = getStoredTheme() ?? "system";
    applyTheme(stored);
    if (stored === "system") {
      const cleanup = listenToSystemTheme(() => applyTheme("system"));
      return cleanup;
    }
  }, []);
  return null;
}
