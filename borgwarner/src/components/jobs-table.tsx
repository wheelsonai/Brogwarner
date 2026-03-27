"use client";

import React, { useState, useEffect, useMemo } from "react";
import { motion } from "framer-motion";
import {
  useReactTable,
  getCoreRowModel,
  flexRender,
  createColumnHelper,
  type ColumnDef,
} from "@tanstack/react-table";
import {
  Eye,
  Download,
  FileQuestion,
  MoreHorizontal,
  Copy,
  Trash2,
  ChevronsLeft,
  ChevronLeft,
  ChevronRight,
  ChevronsRight,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { StatusBadge, type StatusBadgeVariant } from "@/components/status-badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import type { NormalizedN8n } from "@/lib/normalize-n8n";

const POLL_TIMEOUT_MS = 120_000;
const PAGE_SIZE = 3;

export interface JobRow {
  jobId: string;
  fileName: string;
  status: "processing" | "success" | "fail";
  stage?: "queued" | "drive" | "ocr" | "n8n" | "done" | "fail";
  stageMessage?: string;
  error?: string;
  resultJson?: unknown;
  localPath?: string;
  createdAt?: number;
  fileSize?: number;
  hasN8nPayload?: boolean;
  n8nPayloadBytes?: number | null;
  /** Enriched from n8n result + payload when available (includes additional_duties from Document AI) */
  normalizedResult?: NormalizedN8n | null;
}

function formatDate(ts: number | undefined): string {
  if (ts == null) return "—";
  const d = new Date(ts);
  return d.toLocaleString(undefined, { dateStyle: "short", timeStyle: "short" });
}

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

function getWAgentPhase(stage: JobRow["stage"], stageMessage?: string): string {
  if (stage === "drive") return "Preparing / Storage…";
  if (stage === "ocr") return "OCR running…";
  if (stage === "n8n") return "Agent reasoning / n8n…";
  if (stageMessage) return stageMessage;
  return "Working…";
}

function StatusCell({ row }: { row: { original: JobRow } }) {
  const r = row.original;
  const variant = getStatusVariant(r);
  const tooltip =
    variant === "fail" || variant === "not_found"
      ? r.error ?? "Unknown error"
      : variant === "timeout"
        ? "Agent_W Processing did not complete within 2 minutes."
        : undefined;
  return (
    <div className="flex flex-col gap-0.5">
      <StatusBadge variant={variant} tooltip={tooltip} />
      {variant === "processing" && (
        <span className="text-xs text-muted-foreground">
          Agent_W in progress
        </span>
      )}
      {(variant === "fail" || variant === "not_found") && r.stageMessage && (
        <span className="text-xs text-muted-foreground">{r.stageMessage}</span>
      )}
    </div>
  );
}

const columnHelper = createColumnHelper<JobRow>();

interface JobsTableProps {
  data: JobRow[];
  selectedJobId: string | null;
  highlightJobId?: string | null;
  highlightCompletedJobId?: string | null;
  paginationKey?: string;
  onSelectJob: (jobId: string) => void;
  onDownloadCsv?: (jobId: string) => void;
  onDeleteJob?: (jobId: string) => void;
}

export function JobsTable({
  data,
  selectedJobId,
  highlightJobId = null,
  highlightCompletedJobId = null,
  paginationKey = "",
  onSelectJob,
  onDownloadCsv,
  onDeleteJob,
}: JobsTableProps) {
  const [page, setPage] = useState(1);

  useEffect(() => {
    setPage(1);
  }, [paginationKey]);

  const total = data.length;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const start = (page - 1) * PAGE_SIZE;
  const pageData = useMemo(
    () => data.slice(start, start + PAGE_SIZE),
    [data, start]
  );

  const columns = [
    columnHelper.accessor("fileName", {
      header: "File name",
      cell: (info) => (
        <span className="font-medium text-foreground truncate max-w-[200px] block">
          {info.getValue()}
        </span>
      ),
    }),
    columnHelper.accessor("status", {
      header: "Status",
      cell: (info) => <StatusCell row={info.row} />,
    }),
    columnHelper.accessor("createdAt", {
      header: "Created",
      cell: (info) => (
        <span className="text-muted-foreground text-sm tabular-nums">
          {formatDate(info.getValue())}
        </span>
      ),
    }),
    columnHelper.accessor("jobId", {
      header: "Actions",
      cell: (info) => {
        const jobId = info.getValue();
        const row = info.row.original;
        const canDownload = row.status === "success" && row.resultJson != null;
        return (
          <div className="flex items-center gap-1">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-muted-foreground hover:text-foreground"
                  onClick={() => onSelectJob(jobId)}
                  aria-label="View"
                >
                  <Eye className="h-4 w-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent>View</TooltipContent>
            </Tooltip>
            {canDownload && onDownloadCsv && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 text-muted-foreground hover:text-foreground"
                    onClick={() => onDownloadCsv(jobId)}
                    aria-label="Download CSV"
                  >
                    <Download className="h-4 w-4" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>Download CSV</TooltipContent>
              </Tooltip>
            )}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-muted-foreground hover:text-foreground"
                  aria-label="More actions"
                >
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-44">
                <DropdownMenuItem onClick={() => onSelectJob(jobId)}>
                  <Eye className="mr-2 h-4 w-4" />
                  View Details
                </DropdownMenuItem>
                <DropdownMenuItem
                  disabled={!canDownload || !onDownloadCsv}
                  onClick={() => onDownloadCsv?.(jobId)}
                >
                  <Download className="mr-2 h-4 w-4" />
                  Download CSV
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => toast.message("Duplicate Job coming soon")}>
                  Duplicate Job
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(jobId);
                      toast.success("Job ID copied");
                    } catch {
                      toast.error("Could not copy Job ID");
                    }
                  }}
                >
                  <Copy className="mr-2 h-4 w-4" />
                  Copy Job ID
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  className="text-destructive focus:text-destructive"
                  onClick={() => {
                    if (!onDeleteJob) return;
                    const isConfirmed = window.confirm(
                      `Delete job ${jobId}? This removes it from the dashboard list.`
                    );
                    if (!isConfirmed) return;
                    onDeleteJob(jobId);
                    toast.success("Job removed");
                  }}
                >
                  <Trash2 className="mr-2 h-4 w-4" />
                  Delete Job
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        );
      },
    }),
  ] as ColumnDef<JobRow, unknown>[];

  const table = useReactTable<JobRow>({
    data: pageData,
    columns,
    getCoreRowModel: getCoreRowModel(),
  });

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: "easeOut" }}
    >
    <Card className="rounded-xl border border-border bg-card shadow-sm overflow-hidden">
      <CardHeader className="border-b border-border/60 pb-3">
        <CardTitle className="text-xl font-semibold tracking-tight text-foreground">Jobs</CardTitle>
        <p className="text-sm text-muted-foreground mt-0.5">Agent_W Processing status and actions</p>
      </CardHeader>
      <CardContent className="p-6 pt-0 leading-relaxed">
        {data.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 px-4 rounded-xl bg-muted/10 border border-dashed border-border/60">
            <FileQuestion className="h-12 w-12 text-muted-foreground/60 mb-3" />
            <p className="text-sm font-medium text-foreground mb-1">No jobs yet</p>
            <p className="text-xs text-muted-foreground text-center max-w-[240px]">
              Upload a document to begin processing
            </p>
          </div>
        ) : (
          <>
            <div
              key={page}
              className="rounded-xl border border-border/60 overflow-hidden animate-in fade-in duration-150"
            >
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    {table.getHeaderGroups().map((hg) => (
                      <tr
                        key={hg.id}
                        className="border-b border-border/80 bg-muted/30 sticky top-0 z-10"
                      >
                        {hg.headers.map((h) => (
                          <th
                            key={h.id}
                            className="h-10 px-4 text-left text-xs uppercase tracking-wide text-muted-foreground whitespace-nowrap"
                          >
                            {flexRender(h.column.columnDef.header, h.getContext())}
                          </th>
                        ))}
                      </tr>
                    ))}
                  </thead>
                  <tbody>
                    {table.getRowModel().rows.map((row) => (
                      <tr
                        key={row.id}
                        className={cn(
                          "border-b border-border/50 transition-[background-color,box-shadow] duration-300 ease-out hover:bg-muted/40",
                          selectedJobId === row.original.jobId && "bg-muted/50",
                          highlightCompletedJobId === row.original.jobId &&
                            "bg-emerald-500/10 shadow-[inset_0_0_0_1px_hsl(142_71%_45%_/_0.2)]",
                          highlightJobId === row.original.jobId &&
                            highlightCompletedJobId !== row.original.jobId &&
                            "bg-primary/5 ring-1 ring-primary/25"
                        )}
                      >
                        {row.getVisibleCells().map((cell) => (
                          <td key={cell.id} className="px-4 py-3 align-middle">
                            {flexRender(cell.column.columnDef.cell, cell.getContext())}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
            {totalPages > 1 && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm text-muted-foreground tabular-nums">
                  Showing {start + 1}–{Math.min(start + PAGE_SIZE, total)} of {total}
                </p>
                <div className="flex items-center gap-1">
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 rounded-full px-3 transition-all duration-150 disabled:opacity-50 disabled:cursor-not-allowed hover:bg-muted/60"
                    disabled={page <= 1}
                    onClick={() => setPage(1)}
                    aria-label="First page"
                  >
                    <ChevronsLeft className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 rounded-full px-3 transition-all duration-150 disabled:opacity-50 disabled:cursor-not-allowed hover:bg-muted/60"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    aria-label="Previous page"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                  {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
                    <Button
                      key={p}
                      variant="outline"
                      size="sm"
                      className={cn(
                        "h-8 min-w-8 rounded-full px-3 transition-all duration-150 hover:bg-muted/60",
                        p === page
                          ? "bg-foreground text-background border-foreground hover:bg-foreground/90 hover:text-background"
                          : ""
                      )}
                      onClick={() => setPage(p)}
                      aria-label={`Page ${p}`}
                      aria-current={p === page ? "page" : undefined}
                    >
                      {p}
                    </Button>
                  ))}
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 rounded-full px-3 transition-all duration-150 disabled:opacity-50 disabled:cursor-not-allowed hover:bg-muted/60"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    aria-label="Next page"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 rounded-full px-3 transition-all duration-150 disabled:opacity-50 disabled:cursor-not-allowed hover:bg-muted/60"
                    disabled={page >= totalPages}
                    onClick={() => setPage(totalPages)}
                    aria-label="Last page"
                  >
                    <ChevronsRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
    </motion.div>
  );
}
