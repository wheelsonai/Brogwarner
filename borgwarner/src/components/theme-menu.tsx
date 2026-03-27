"use client";

import React, { useEffect, useState } from "react";
import { Sun, Moon, Laptop } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  type ThemeMode,
  getStoredTheme,
  applyTheme,
  getEffectiveTheme,
  listenToSystemTheme,
} from "@/lib/theme";

export function ThemeMenu() {
  const [mode, setMode] = useState<ThemeMode>("system");
  const [effective, setEffective] = useState<"light" | "dark">("light");

  useEffect(() => {
    const stored = getStoredTheme() ?? "system";
    setMode(stored);
    applyTheme(stored);
    setEffective(getEffectiveTheme(stored));
  }, []);

  useEffect(() => {
    if (mode !== "system") return;
    const cleanup = listenToSystemTheme(() => {
      applyTheme("system");
      setEffective(getEffectiveTheme("system"));
    });
    return cleanup;
  }, [mode]);

  function handleSelect(value: ThemeMode) {
    setMode(value);
    applyTheme(value);
    setEffective(getEffectiveTheme(value));
  }

  const Icon = effective === "dark" ? Moon : Sun;
  const label =
    mode === "system"
      ? "System theme"
      : mode === "dark"
        ? "Dark"
        : "Light";

  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="h-9 w-9 text-muted-foreground hover:text-foreground"
              aria-label="Theme"
            >
              <Icon className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent>Theme: {label}</TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuRadioGroup value={mode} onValueChange={(v) => handleSelect(v as ThemeMode)}>
          <DropdownMenuRadioItem value="system">
            <span className="flex items-center gap-2">
              <Laptop className="h-4 w-4" />
              System
            </span>
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="light">
            <span className="flex items-center gap-2">
              <Sun className="h-4 w-4" />
              Light
            </span>
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="dark">
            <span className="flex items-center gap-2">
              <Moon className="h-4 w-4" />
              Dark
            </span>
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
