"use client";

import * as React from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { History, LayoutDashboard, Menu, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetClose, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { ThemeMenu } from "@/components/theme-menu";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

const APP_TITLE = "Agent_W Processing Center";
const APP_VERSION = "v0.1";
const SIDEBAR_COLLAPSED_STORAGE_KEY = "sidebar_collapsed";

interface AppShellProps {
  children: React.ReactNode;
}

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  isActive: (pathname: string) => boolean;
}

const NAV_ITEMS: NavItem[] = [
  {
    href: "/dashboard",
    label: "Dashboard",
    icon: LayoutDashboard,
    isActive: (pathname) => pathname === "/dashboard" || pathname === "/",
  },
  {
    href: "/history",
    label: "Audit Log",
    icon: History,
    isActive: (pathname) => pathname === "/history",
  },
];

function SidebarNav({
  pathname,
  isSheet,
  collapsed,
}: {
  pathname: string;
  isSheet: boolean;
  collapsed: boolean;
}) {
  return (
    <TooltipProvider delayDuration={150}>
      <nav
        className={cn("px-3 py-2 space-y-1", collapsed && "px-2")}
        aria-label="Primary"
      >
        {NAV_ITEMS.map((item) => {
          const isActive = item.isActive(pathname);
          const Icon = item.icon;

          const link = (
            <Link
              href={item.href}
              className={cn(
                "group flex items-center rounded-lg text-sm font-medium",
                "transition-colors duration-200 ease-out",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                collapsed ? "h-10 justify-center px-2" : "gap-3 px-3 py-2",
                isActive
                  ? "bg-muted text-foreground border border-border/60 shadow-sm"
                  : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
              )}
              aria-current={isActive ? "page" : undefined}
              aria-label={collapsed ? item.label : undefined}
            >
              <Icon
                className={cn(
                  "h-4 w-4",
                  isActive ? "text-foreground" : "text-muted-foreground group-hover:text-foreground"
                )}
              />
              {collapsed ? (
                <span className="sr-only">{item.label}</span>
              ) : (
                <span>{item.label}</span>
              )}
            </Link>
          );

          if (isSheet) {
            return (
              <SheetClose key={item.href} asChild>
                {link}
              </SheetClose>
            );
          }

          if (!collapsed) return <div key={item.href}>{link}</div>;

          return (
            <Tooltip key={item.href}>
              <TooltipTrigger asChild>{link}</TooltipTrigger>
              <TooltipContent side="right">{item.label}</TooltipContent>
            </Tooltip>
          );
        })}
      </nav>
    </TooltipProvider>
  );
}

function SidebarContent({
  pathname,
  isSheet,
  collapsed,
  onToggleCollapsed,
}: {
  pathname: string;
  isSheet: boolean;
  collapsed: boolean;
  onToggleCollapsed?: () => void;
}) {
  const toggleButton = onToggleCollapsed ? (
    <TooltipProvider delayDuration={150}>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className={cn(
              "h-8 w-8 rounded-full text-muted-foreground hover:text-foreground",
              "hover:bg-muted/60"
            )}
            onClick={onToggleCollapsed}
            aria-label={collapsed ? "Open sidebar" : "Collapse sidebar"}
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </Button>
        </TooltipTrigger>
        <TooltipContent side="right">
          {collapsed ? "Open sidebar" : "Collapse sidebar"}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  ) : null;

  return (
    <div className="flex h-full flex-col">
      <div className={cn("px-4 py-4", collapsed && "px-2")}>
        <div className={cn("flex items-center", collapsed ? "justify-center" : "justify-between")}>
          <div className={cn("flex items-center", collapsed ? "justify-center" : "gap-2")}>
            <div
              className={cn(
                "h-10 w-10 rounded-xl border border-border bg-background shadow-sm overflow-hidden flex items-center justify-center",
                collapsed && "rounded-full"
              )}
              aria-hidden="true"
            >
              <Image
                src="/images/workspace-logo.png"
                alt="Workspace"
                width={32}
                height={32}
                className="object-contain"
                priority
              />
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <p className="text-sm font-semibold tracking-tight text-foreground truncate">
                  {APP_TITLE}
                </p>
                <p className="text-xs text-muted-foreground">Workspace</p>
              </div>
            )}
          </div>

          {!isSheet && !collapsed && toggleButton}
        </div>

        {!isSheet && collapsed && (
          <div className="mt-3 flex justify-center">{toggleButton}</div>
        )}
      </div>

      <SidebarNav pathname={pathname} isSheet={isSheet} collapsed={isSheet ? false : collapsed} />

      <div className={cn("mt-auto border-t border-border/60 px-3 py-3", collapsed && "px-2")}>
        <div className={cn("flex items-center", collapsed ? "justify-center" : "justify-between")}>
          <ThemeMenu />
          {!collapsed && (
            <span className="text-xs text-muted-foreground tabular-nums">{APP_VERSION}</span>
          )}
        </div>
      </div>
    </div>
  );
}

export function AppShell({ children }: AppShellProps) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = React.useState(false);

  React.useEffect(() => {
    try {
      const stored = window.localStorage.getItem(SIDEBAR_COLLAPSED_STORAGE_KEY);
      if (stored === "true") setCollapsed(true);
    } catch {
      // ignore
    }
  }, []);

  const toggleCollapsed = React.useCallback(() => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SIDEBAR_COLLAPSED_STORAGE_KEY, String(next));
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  return (
    <div className="flex h-screen w-full bg-background">
      <aside
        className={cn(
          "hidden md:flex shrink-0 flex-col border-r border-border/60 bg-muted/20",
          "transition-[width] duration-200 ease-out",
          collapsed ? "w-[72px]" : "w-[260px]"
        )}
      >
        <SidebarContent
          pathname={pathname}
          isSheet={false}
          collapsed={collapsed}
          onToggleCollapsed={toggleCollapsed}
        />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="md:hidden sticky top-0 z-20 border-b border-border/60 bg-background/80 backdrop-blur-md">
          <div className="flex items-center justify-between px-4 py-3">
            <Sheet>
              <SheetTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-9 w-9 text-muted-foreground hover:text-foreground"
                  aria-label="Open menu"
                >
                  <Menu className="h-4 w-4" />
                </Button>
              </SheetTrigger>
              <SheetContent side="left" className="w-[280px] p-0">
                <SidebarContent pathname={pathname} isSheet collapsed={false} />
              </SheetContent>
            </Sheet>

            <p className="text-sm font-semibold tracking-tight text-foreground">
              {APP_TITLE}
            </p>

            <div className="shrink-0">
              <ThemeMenu />
            </div>
          </div>
        </header>

        <main className="flex-1 min-w-0 overflow-y-auto">{children}</main>
      </div>
    </div>
  );
}

