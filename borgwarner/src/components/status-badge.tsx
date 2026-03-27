"use client";

import React from "react";
import { Loader2, CheckCircle2, AlertCircle } from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

const badgeBase =
  "rounded-full text-xs px-3 py-1 font-medium inline-flex items-center gap-1.5 w-fit";

export type StatusBadgeVariant = "success" | "processing" | "fail" | "not_found" | "timeout";

interface StatusBadgeProps {
  variant: StatusBadgeVariant;
  tooltip?: string;
  className?: string;
}

const variantStyles: Record<
  StatusBadgeVariant,
  { className: string; label: string; icon?: React.ReactNode }
> = {
  success: {
    className:
      "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400 transition-colors duration-300",
    label: "Done",
    icon: <CheckCircle2 className="h-3 w-3" />,
  },
  processing: {
    className:
      "bg-yellow-300 text-black border border-yellow-400 dark:bg-yellow-400 dark:text-black dark:border-yellow-500 animate-processing-glow",
    label: "Agent_W Processing",
    icon: <Loader2 className="h-3 w-3 animate-spin opacity-90" />,
  },
  fail: {
    className: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400",
    label: "Failed",
    icon: <AlertCircle className="h-3 w-3" />,
  },
  not_found: {
    className: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400",
    label: "Not found",
    icon: <AlertCircle className="h-3 w-3" />,
  },
  timeout: {
    className: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400",
    label: "Timeout",
    icon: <AlertCircle className="h-3 w-3" />,
  },
};

export function StatusBadge({ variant, tooltip, className }: StatusBadgeProps) {
  const config = variantStyles[variant];
  const content = (
    <span
      className={cn(badgeBase, config.className, className)}
      role="status"
    >
      {config.icon}
      {config.label}
    </span>
  );
  if (tooltip) {
    return (
      <Tooltip>
        <TooltipTrigger asChild>{content}</TooltipTrigger>
        <TooltipContent>
          <p className="max-w-xs">{tooltip}</p>
        </TooltipContent>
      </Tooltip>
    );
  }
  return content;
}
