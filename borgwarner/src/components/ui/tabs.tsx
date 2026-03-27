"use client";

import * as React from "react";
import * as TabsPrimitive from "@radix-ui/react-tabs";
import { cn } from "@/lib/utils";

const Tabs = TabsPrimitive.Root;

interface TabsIndicatorStyle {
  x: number;
  width: number;
  isReady: boolean;
}

const TabsList = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.List>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.List>
>(({ className, children, ...props }, forwardedRef) => {
  const localRef = React.useRef<React.ElementRef<typeof TabsPrimitive.List> | null>(null);
  const [indicatorStyle, setIndicatorStyle] = React.useState<TabsIndicatorStyle>({
    x: 0,
    width: 0,
    isReady: false,
  });

  function setRefs(node: React.ElementRef<typeof TabsPrimitive.List> | null) {
    localRef.current = node;
    if (typeof forwardedRef === "function") forwardedRef(node);
    else if (forwardedRef) forwardedRef.current = node;
  }

  function updateIndicator() {
    const listElement = localRef.current;
    if (!listElement) return;
    const activeTrigger = listElement.querySelector(
      '[data-state="active"]'
    ) as HTMLElement | null;
    if (!activeTrigger) {
      setIndicatorStyle((prev) => (prev.isReady ? { ...prev, isReady: false } : prev));
      return;
    }
    const listRect = listElement.getBoundingClientRect();
    const activeRect = activeTrigger.getBoundingClientRect();
    const x = Math.max(0, activeRect.left - listRect.left);
    const width = Math.max(0, activeRect.width);
    setIndicatorStyle({ x, width, isReady: width > 0 });
  }

  React.useEffect(() => {
    const listElement = localRef.current;
    if (!listElement) return;

    let rafId = 0;
    function scheduleUpdate() {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(updateIndicator);
    }

    scheduleUpdate();

    const mutationObserver = new MutationObserver(scheduleUpdate);
    mutationObserver.observe(listElement, {
      attributes: true,
      subtree: true,
      attributeFilter: ["data-state"],
    });

    const resizeObserver = new ResizeObserver(scheduleUpdate);
    resizeObserver.observe(listElement);

    window.addEventListener("resize", scheduleUpdate, { passive: true });
    listElement.addEventListener("click", scheduleUpdate);
    listElement.addEventListener("keydown", scheduleUpdate);

    return () => {
      cancelAnimationFrame(rafId);
      mutationObserver.disconnect();
      resizeObserver.disconnect();
      window.removeEventListener("resize", scheduleUpdate);
      listElement.removeEventListener("click", scheduleUpdate);
      listElement.removeEventListener("keydown", scheduleUpdate);
    };
  }, []);

  return (
    <TabsPrimitive.List
      ref={setRefs}
      className={cn(
        "relative inline-flex h-9 items-center justify-center rounded-full border border-border/40 bg-muted/60 p-1 text-muted-foreground shadow-sm",
        className
      )}
      {...props}
    >
      <div
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute inset-y-1 left-0 rounded-full bg-background shadow-sm ring-1 ring-border/40",
          "transition-[transform,width,opacity] duration-200 ease-out",
          indicatorStyle.isReady ? "opacity-100" : "opacity-0"
        )}
        style={{
          width: indicatorStyle.width,
          transform: `translateX(${indicatorStyle.x}px)`,
        }}
      />
      {children}
    </TabsPrimitive.List>
  );
});
TabsList.displayName = TabsPrimitive.List.displayName;

const TabsTrigger = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.Trigger
    ref={ref}
    className={cn(
      "relative z-10 inline-flex h-7 items-center justify-center whitespace-nowrap rounded-full px-3 text-xs font-medium",
      "transition-colors duration-200 ease-out",
      "text-muted-foreground hover:bg-background/50 hover:text-foreground",
      "ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
      "disabled:pointer-events-none disabled:opacity-50",
      "data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm",
      className
    )}
    {...props}
  />
));
TabsTrigger.displayName = TabsPrimitive.Trigger.displayName;

const TabsContent = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Content>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.Content
    ref={ref}
    className={cn("mt-4 ring-offset-background focus-visible:outline-none", className)}
    {...props}
  />
));
TabsContent.displayName = TabsPrimitive.Content.displayName;

export { Tabs, TabsList, TabsTrigger, TabsContent };
