"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { FileText, FileQuestion, MoreHorizontal } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { StatusBadge, type StatusBadgeVariant } from "@/components/status-badge";
import type { JobRow } from "@/components/jobs-table";
import { useJobsStore } from "@/store/jobs-store";
import { cn } from "@/lib/utils";

const POLL_TIMEOUT_MS = 120_000;

function getStatusVariant(row: JobRow): StatusBadgeVariant {
  if (row.error === "Job not found") return "not_found";
  if (
    row.status === "processing" &&
    row.createdAt != null &&
    Date.now() - row.createdAt >= POLL_TIMEOUT_MS
  )
    return "timeout";
  if (row.status === "success") return "success";
  if (row.status === "processing") return "processing";
  return "fail";
}

function formatProcessedDate(ts: number | undefined): string {
  if (ts == null) return "—";
  return new Date(ts).toLocaleString(undefined, {
    dateStyle: "short",
    timeStyle: "short",
  });
}

function getGroupKey(ts: number | undefined): "today" | "yesterday" | "earlier" {
  if (ts == null) return "earlier";
  const d = new Date(ts);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  const jobDay = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  if (jobDay.getTime() === today.getTime()) return "today";
  if (jobDay.getTime() === yesterday.getTime()) return "yesterday";
  return "earlier";
}

const GROUP_LABELS: Record<string, string> = {
  today: "Today",
  yesterday: "Yesterday",
  earlier: "Earlier",
};

export function HistoryClient() {
  const router = useRouter();
  const { jobIds } = useJobsStore();
  const [rows, setRows] = useState<JobRow[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchJob = useCallback(
    async (id: string): Promise<JobRow | null> => {
      const res = await fetch(`/api/jobs/${id}`);
      if (!res.ok) return null;
      const data = await res.json();
      return { ...data, jobId: id } as JobRow;
    },
    []
  );

  useEffect(() => {
    if (jobIds.length === 0) {
      setRows([]);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    Promise.all(jobIds.map((id) => fetchJob(id)))
      .then((results) => {
        if (cancelled) return;
        setRows(
          results
            .filter((r): r is JobRow => r != null)
            .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0))
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [jobIds, fetchJob]);

  const goToDashboard = useCallback(
    (jobId: string) => {
      router.push(`/dashboard?jobId=${jobId}`);
    },
    [router]
  );

  const grouped = React.useMemo(() => {
    const groups: Record<string, JobRow[]> = { today: [], yesterday: [], earlier: [] };
    for (const row of rows) {
      const key = getGroupKey(row.createdAt);
      groups[key].push(row);
    }
    return groups;
  }, [rows]);

  const isEmpty = !loading && rows.length === 0;

  return (
    <div className="min-h-screen">
      <main className="mx-auto max-w-7xl px-6 py-8 space-y-6">
        <div>
          <h2 className="text-xl font-semibold tracking-tight text-foreground">
            Audit Log
          </h2>
          <p className="text-sm text-muted-foreground mt-0.5">
            Archive of past jobs in this session
          </p>
        </div>

        {loading ? (
          <Card className="rounded-xl border border-border bg-card">
            <CardContent className="py-12">
              <p className="text-center text-muted-foreground text-sm">
                Loading jobs…
              </p>
            </CardContent>
          </Card>
        ) : isEmpty ? (
          <Card className="rounded-xl border border-border bg-card shadow-sm">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-foreground text-xl font-semibold">
                <FileQuestion className="h-5 w-5 text-muted-foreground" />
                No jobs yet
              </CardTitle>
              <CardDescription className="text-sm text-muted-foreground">
                Upload a PDF on Dashboard to see history here.
              </CardDescription>
            </CardHeader>
          </Card>
        ) : (
          <div className="space-y-6">
            {(["today", "yesterday", "earlier"] as const).map(
              (key) =>
                grouped[key].length > 0 && (
                  <section key={key}>
                    <h3 className="text-xs uppercase tracking-wide text-muted-foreground font-medium mb-3">
                      {GROUP_LABELS[key]}
                    </h3>
                    <div className="space-y-2">
                      {grouped[key].map((row) => (
                        <Card
                          key={row.jobId}
                          className={cn(
                            "rounded-xl border border-border bg-card transition-shadow duration-200 hover:shadow-sm"
                          )}
                        >
                          <CardContent className="p-4 flex items-center gap-4">
                            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-muted/50 border border-border">
                              <FileText className="h-5 w-5 text-muted-foreground" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="font-semibold text-foreground truncate">
                                {row.fileName}
                              </p>
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-xs text-muted-foreground">
                                <span className="tabular-nums">{row.jobId}</span>
                                <span>•</span>
                                <span className="tabular-nums">
                                  {formatProcessedDate(row.createdAt)}
                                </span>
                                <span>•</span>
                                <StatusBadge variant={getStatusVariant(row)} />
                              </div>
                            </div>
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-8 w-8 shrink-0 text-muted-foreground hover:text-foreground"
                                  aria-label="Actions"
                                >
                                  <MoreHorizontal className="h-4 w-4" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end" className="w-48">
                                <DropdownMenuItem
                                  onClick={() => goToDashboard(row.jobId)}
                                >
                                  View on Dashboard
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  onClick={async () => {
                                    try {
                                      await navigator.clipboard.writeText(
                                        row.jobId
                                      );
                                      toast.success("Job ID copied");
                                    } catch {
                                      toast.error("Could not copy");
                                    }
                                  }}
                                >
                                  Copy Job ID
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </CardContent>
                        </Card>
                      ))}
                    </div>
                  </section>
                )
            )}
          </div>
        )}
      </main>
    </div>
  );
}
