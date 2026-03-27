"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { ThemeMenu } from "@/components/theme-menu";

const APP_TITLE = "Agent_W Processing Center";

export function TopNav() {
  const pathname = usePathname();
  const isDashboard = pathname === "/dashboard" || pathname === "/";
  const isHistory = pathname === "/history";

  return (
    <header className="sticky top-0 z-20 border-b border-border/60 bg-background/80 backdrop-blur-md">
      <div className="mx-auto max-w-7xl px-6 py-3">
        <div className="flex items-center justify-between gap-4">
          <h1 className="text-lg font-semibold tracking-tight text-foreground shrink-0">
            {APP_TITLE}
          </h1>
          <nav
            className="flex items-center gap-0.5 rounded-full border border-border bg-muted/30 p-0.5 w-fit absolute left-1/2 -translate-x-1/2"
            aria-label="Main"
          >
            <Link
              href="/dashboard"
              className={cn(
                "rounded-full px-4 py-2 text-sm font-medium transition-all duration-200 ease-out",
                isDashboard
                  ? "bg-card border border-border text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              Dashboard
            </Link>
            <Link
              href="/history"
              className={cn(
                "rounded-full px-4 py-2 text-sm font-medium transition-all duration-200 ease-out",
                isHistory
                  ? "bg-card border border-border text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              Audit Log
            </Link>
          </nav>
          <div className="flex items-center shrink-0">
            <ThemeMenu />
          </div>
        </div>
      </div>
    </header>
  );
}
