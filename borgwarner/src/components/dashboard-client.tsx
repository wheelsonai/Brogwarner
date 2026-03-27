"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { useQueryState } from "nuqs";
import { Settings, ChevronDown, Loader2, CheckCircle2, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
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
import { JobsUploadButton } from "@/components/jobs-upload-button";
import { JobsTable, type JobRow } from "@/components/jobs-table";
import { PreviewPanel } from "@/components/preview-panel";
import { StatusBadge, type StatusBadgeVariant } from "@/components/status-badge";
import { useJobsStore } from "@/store/jobs-store";
import { cn } from "@/lib/utils";
import { normalizeN8nResult } from "@/lib/normalize-n8n";
import {
  buildAdditionalDutiesRows,
  buildInvoiceRows,
  buildRawMaterialSummaryRows,
  toCsv,
  downloadCsvText,
  getExportBaseName,
} from "@/lib/csv-export-n8n";
import { buildTariffCsv } from "@/lib/csv-tariff-format";
import { SHOW_SECONDARY_PROCESSING_LABEL } from "@/lib/debug-flags";

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const ACCEPT_PDF = "application/pdf";

type StatusFilter = "all" | "processing" | "success" | "fail";
type UploadStage = "idle" | "uploading" | "processing" | "done" | "error";

const POLL_TIMEOUT_MS = 120_000;

function KpiCard({
  label,
  value,
  variant = "default",
}: {
  label: string;
  value: number;
  variant?: "default" | "processing" | "done" | "failed";
}) {
  return (
    <motion.div
      layout
      className={cn(
        "rounded-xl border px-4 py-3 shadow-sm transition-colors",
        variant === "processing" &&
          "bg-yellow-200/80 border-yellow-400 dark:bg-yellow-400/20 dark:border-yellow-500/50 shadow-sm",
        variant === "done" &&
          "bg-green-50/60 border-green-300/60 dark:bg-green-500/10 dark:border-green-400/40",
        variant === "failed" &&
          "bg-red-50/60 border-red-300/60 dark:bg-red-500/10 dark:border-red-400/40",
        variant === "default" && "border-border/60 bg-card"
      )}
    >
      <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
        {label}
      </p>
      <motion.span
        key={value}
        initial={{ opacity: 0, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.2 }}
        className={cn(
          "block mt-0.5 text-xl font-semibold tabular-nums",
          variant === "processing" &&
            "text-black dark:text-black",
          variant === "done" && "text-green-900 dark:text-green-200",
          variant === "failed" && "text-red-900 dark:text-red-200"
        )}
      >
        {value}
      </motion.span>
    </motion.div>
  );
}

export function DashboardClient() {
  const [jobIdParam, setJobIdParam] = useQueryState("jobId");
  const [selectedJobId, setSelected] = useState<string | null>(null);
  const [jobData, setJobData] = useState<Record<string, JobRow>>({});
  const selectedJobSectionRef = useRef<HTMLDivElement | null>(null);
  const lastAutoScrolledJobIdRef = useRef<string | null>(null);
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [sortBy, setSortBy] = useState<"newest" | "oldest">("newest");
  const [uploadStage, setUploadStage] = useState<UploadStage>("idle");
  const [uploadJobId, setUploadJobId] = useState<string | null>(null);
  const [highlightJobId, setHighlightJobId] = useState<string | null>(null);
  const [highlightCompletedJobId, setHighlightCompletedJobId] = useState<string | null>(null);
  const { jobIds, addJob, removeJob } = useJobsStore();

  const onSelectJob = useCallback(
    (id: string) => {
      setSelected(id);
      setJobIdParam(id);
    },
    [setJobIdParam]
  );

  useEffect(() => {
    const timeoutId = setTimeout(() => {
      setDebouncedSearch(searchInput.trim().toLowerCase());
    }, 300);
    return () => clearTimeout(timeoutId);
  }, [searchInput]);

  const fetchJob = useCallback(async (
    id: string
  ): Promise<{ ok: true; data: JobRow & { jobId: string } } | { ok: false; status: number }> => {
    const res = await fetch(`/api/jobs/${id}`);
    if (res.ok) {
      const data = await res.json();
      return { ok: true, data: data as JobRow & { jobId: string } };
    }
    return { ok: false, status: res.status };
  }, []);

  useEffect(() => {
    if (!jobIdParam) {
      setSelected(null);
      return;
    }
    let isActive = true;
    void fetchJob(jobIdParam)
      .then((result) => {
        if (!isActive) return;
        if (result.ok) {
          addJob(jobIdParam);
          setJobData((prev) => ({
            ...prev,
            [jobIdParam]: {
              ...(prev[jobIdParam] ?? {}),
              ...result.data,
              jobId: jobIdParam,
            },
          }));
          setSelected(jobIdParam);
          return;
        }
        if (result.status === 404) {
          removeJob(jobIdParam);
          setJobData((prev) => {
            const next = { ...prev };
            delete next[jobIdParam];
            return next;
          });
          setSelected(null);
          void setJobIdParam(null, { history: "replace" });
          toast.error("Selected job not found");
          return;
        }
        toast.error("Failed to load selected job");
      })
      .catch(() => {
        if (!isActive) return;
        toast.error("Failed to load selected job");
      });
    return () => {
      isActive = false;
    };
  }, [jobIdParam, fetchJob, addJob, removeJob, setJobIdParam]);

  const jobDataRef = React.useRef(jobData);
  jobDataRef.current = jobData;
  const jobNotFoundToasted = React.useRef<Set<string>>(new Set());
  useEffect(() => {
    if (jobIds.length === 0) return;
    const interval = setInterval(async () => {
      const current = jobDataRef.current;
      const idsToPoll = jobIds.filter((id) => {
        const existing = current[id];
        if (!existing) return true;
        if (existing.status !== "processing") return false;
        const createdAt = existing.createdAt ?? 0;
        return Date.now() - createdAt < POLL_TIMEOUT_MS;
      });
      if (idsToPoll.length === 0) return;
      const next: Record<string, JobRow> = {};
      const missingIds: string[] = [];
      for (const id of idsToPoll) {
        const result = await fetchJob(id);
        if (result.ok) {
          next[id] = { ...result.data, jobId: id };
        } else if (result.status === 404) {
          missingIds.push(id);
          if (!jobNotFoundToasted.current.has(id)) {
            jobNotFoundToasted.current.add(id);
            toast.error("Job not found");
          }
        }
      }
      if (missingIds.length > 0) {
        for (const id of missingIds) {
          removeJob(id);
        }
        if (selectedJobId && missingIds.includes(selectedJobId)) {
          setSelected(null);
          void setJobIdParam(null, { history: "replace" });
        }
      }
      setJobData((prev) => {
        const merged = { ...prev, ...next };
        for (const id of missingIds) {
          delete merged[id];
        }
        return merged;
      });
    }, 2000);
    return () => clearInterval(interval);
  }, [jobIds, fetchJob, removeJob, selectedJobId, setJobIdParam]);

  function isValidPdfFile(file: File): boolean {
    if (file.type !== ACCEPT_PDF) {
      toast.error("Only PDF files are allowed");
      return false;
    }
    if (file.size > MAX_FILE_SIZE) {
      toast.error("File size must be 10MB or less");
      return false;
    }
    return true;
  }

  const uploadAndProcess = useCallback(
    async (file: File) => {
      if (uploadStage === "uploading") return;
      if (!isValidPdfFile(file)) return;

      setUploadStage("uploading");
      const formData = new FormData();
      formData.append("file", file);

      try {
        const res = await fetch("/api/jobs", {
          method: "POST",
          body: formData,
        });
        const data = await res.json();
        if (!res.ok) {
          setUploadStage("error");
          toast.error(data.error ?? "Upload failed");
          return;
        }

        addJob(data.jobId);
        const now = Date.now();
        setJobData((prev) => ({
          ...prev,
          [data.jobId]: {
            jobId: data.jobId,
            fileName: data.fileName,
            fileSize: file.size,
            status: "processing",
            stage: "queued",
            stageMessage: "Queued",
            createdAt: now,
          },
        }));

        setJobIdParam(data.jobId);
        setSelected(data.jobId);
        setUploadJobId(data.jobId);
        setUploadStage("processing");
        setHighlightJobId(data.jobId);
        window.setTimeout(() => setHighlightJobId(null), 1600);
        toast.success(`Job ${data.jobId} started`);
        window.setTimeout(() => {
          if (lastAutoScrolledJobIdRef.current === data.jobId) return;
          lastAutoScrolledJobIdRef.current = data.jobId;
          selectedJobSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
        }, 200);
      } catch {
        setUploadStage("error");
        toast.error("Upload failed");
      }
    },
    [addJob, setJobIdParam, uploadStage]
  );

  useEffect(() => {
    if (!uploadJobId) return;
    const status = jobData[uploadJobId]?.status;
    if (status === "success") {
      setUploadStage("done");
      setHighlightCompletedJobId(uploadJobId);
      const t1 = window.setTimeout(() => {
        setHighlightCompletedJobId(null);
      }, 1000);
      const t2 = window.setTimeout(() => {
        setUploadStage("idle");
        setUploadJobId(null);
      }, 1500);
      return () => {
        window.clearTimeout(t1);
        window.clearTimeout(t2);
      };
    }
    if (status === "fail") {
      setUploadStage("error");
      const timeoutId = window.setTimeout(() => {
        setUploadStage("idle");
        setUploadJobId(null);
      }, 2200);
      return () => window.clearTimeout(timeoutId);
    }
  }, [jobData, uploadJobId]);

  const tableData = jobIds.map((id) => ({
    jobId: id,
    fileName: jobData[id]?.fileName ?? id,
    status: jobData[id]?.status ?? "processing",
    stage: jobData[id]?.stage,
    stageMessage: jobData[id]?.stageMessage,
    error: jobData[id]?.error,
    resultJson: jobData[id]?.resultJson,
    localPath: jobData[id]?.localPath,
    createdAt: jobData[id]?.createdAt,
    fileSize: jobData[id]?.fileSize,
  }));

  const stats = React.useMemo(() => {
    const total = tableData.length;
    const done = tableData.filter(
      (row) => row.status === "success" || row.stage === "done"
    ).length;
    const processing = tableData.filter(
      (row) =>
        row.status === "processing" ||
        ["queued", "drive", "ocr", "n8n"].includes(row.stage ?? "")
    ).length;
    const failed = tableData.filter((row) => row.status === "fail").length;
    return { total, done, processing, failed };
  }, [tableData]);

  const filteredTableData = React.useMemo(() => {
    return tableData.filter((row) => {
      const matchesSearch =
        debouncedSearch.length === 0 ||
        row.fileName.toLowerCase().includes(debouncedSearch);
      const matchesStatus =
        statusFilter === "all" || row.status === statusFilter;
      return matchesSearch && matchesStatus;
    });
  }, [tableData, debouncedSearch, statusFilter]);

  const sortedTableData = React.useMemo(() => {
    const list = [...filteredTableData];
    list.sort((a, b) => {
      const ta = a.createdAt ?? 0;
      const tb = b.createdAt ?? 0;
      return sortBy === "newest" ? tb - ta : ta - tb;
    });
    return list;
  }, [filteredTableData, sortBy]);

  const selectedJob = selectedJobId ? (jobData[selectedJobId] ?? null) : null;
  const hasSelectedJob =
    selectedJob != null &&
    (selectedJob.status === "processing" ||
      selectedJob.status === "success" ||
      selectedJob.status === "fail");
  const hasPreview = selectedJob?.localPath != null;
  const resultJson = selectedJob?.resultJson;
  const preferredJson = resultJson ?? null;

  const normalizedResult = React.useMemo(() => {
    if (selectedJob?.normalizedResult != null) return selectedJob.normalizedResult;
    if (preferredJson == null) return null;
    try {
      return normalizeN8nResult(preferredJson);
    } catch {
      return null;
    }
  }, [selectedJob?.normalizedResult, preferredJson]);

  const normalizationFailed = preferredJson != null && normalizedResult == null;
  const showStructuredView = normalizedResult != null;
  const hasToastedFailure = React.useRef(false);
  React.useEffect(() => {
    if (normalizationFailed && !hasToastedFailure.current) {
      hasToastedFailure.current = true;
      toast.error("Unexpected result shape, showing raw JSON");
    }
    if (!normalizationFailed) hasToastedFailure.current = false;
  }, [normalizationFailed]);

  const handleDownloadCsvByJobId = useCallback(
    (jobId: string) => {
      const job = jobData[jobId];
      const rj = job?.resultJson;
      if (rj == null && job?.normalizedResult == null) {
        toast.error("No result available for export");
        return;
      }
      try {
        const csv = buildTariffCsv(rj);
        if (!csv) {
          toast.error("Could not export CSV: no data rows produced");
          return;
        }
        const base =
          rj != null ? getExportBaseName(rj, jobId) : `job_${jobId.replace(/[/\\\s]+/g, "_")}`;
        const filename = `${base}_tariff.csv`;
        downloadCsvText(csv, filename);
        toast.success(`Downloaded ${filename}`);
      } catch {
        toast.error("Could not export CSV from this result shape");
      }
    },
    [jobData]
  );

  const exportCurrentCsv = useCallback(
    (
      kind:
        | "additional_duties"
        | "invoice"
        | "raw_material_summary"
        | "all"
        | "unified"
    ) => {
      if (preferredJson == null || selectedJobId == null) {
        toast.error("No result available for export");
        return;
      }

      try {
        const base = getExportBaseName(preferredJson, selectedJobId);

        if (kind === "unified") {
          const rows1 = buildAdditionalDutiesRows(normalizedResult ?? preferredJson);
          const csv1 = toCsv(rows1);
          const rows2 = buildInvoiceRows(preferredJson);
          const csv2 = toCsv(rows2);
          const rows3 = buildRawMaterialSummaryRows(preferredJson);
          const csv3 = toCsv(rows3);
          const combined =
            "=== Additional Duties (main) ===\n" +
            csv1 +
            "\n\n" +
            "=== Invoice ===\n" +
            csv2 +
            "\n\n" +
            "=== Raw Material Summary ===\n" +
            csv3 +
            "\n";
          downloadCsvText(combined, `${base}_export.csv`);
          toast.success("Downloaded unified CSV");
          return;
        }

        if (kind === "additional_duties" || kind === "all") {
          const csv = buildTariffCsv(preferredJson);
          downloadCsvText(csv, `${base}_tariff.csv`);
        }
        if (kind === "invoice" || kind === "all") {
          const rows = buildInvoiceRows(preferredJson);
          const csv = toCsv(rows);
          downloadCsvText(csv, `${base}_invoice.csv`);
        }
        if (kind === "raw_material_summary" || kind === "all") {
          const rows = buildRawMaterialSummaryRows(preferredJson);
          const csv = toCsv(rows);
          downloadCsvText(csv, `${base}_raw_material_summary.csv`);
        }
        toast.success(
          kind === "all" ? "Downloaded 3 CSV files" : "CSV downloaded"
        );
      } catch {
        toast.error("Could not export CSV from this result shape");
      }
    },
    [preferredJson, selectedJobId, normalizedResult]
  );

  const handleDeleteJob = useCallback(
    (jobId: string) => {
      removeJob(jobId);
      setJobData((prev) => {
        const next = { ...prev };
        delete next[jobId];
        return next;
      });
      if (selectedJobId === jobId) {
        setSelected(null);
        void setJobIdParam(null, { history: "replace" });
      }
    },
    [removeJob, selectedJobId, setJobIdParam]
  );

  const clearSelectedJob = useCallback(() => {
    setSelected(null);
    void setJobIdParam(null, { history: "replace" });
  }, [setJobIdParam]);

  const statusFilterLabel =
    statusFilter === "all"
      ? "All"
      : statusFilter === "processing"
        ? "Processing"
        : statusFilter === "success"
          ? "Success"
          : "Failed";

  function getSelectedJobStatusVariant(): StatusBadgeVariant {
    if (!selectedJob) return "fail";
    if (selectedJob.error === "Job not found") return "not_found";
    if (
      selectedJob.status === "processing" &&
      selectedJob.createdAt != null &&
      Date.now() - selectedJob.createdAt >= POLL_TIMEOUT_MS
    )
      return "timeout";
    if (selectedJob.status === "success") return "success";
    if (selectedJob.status === "processing") return "processing";
    return "fail";
  }

  return (
    <div className="min-h-screen">
        <header className="sticky top-0 z-10 border-b border-border/60 bg-background/80 backdrop-blur-md">
          <div className="mx-auto max-w-7xl px-6 py-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div>
                <h1 className="text-xl font-semibold tracking-tight text-foreground">Brogwarner</h1>
                <p className="text-sm text-muted-foreground mt-0.5">Procurement Workspace</p>
              </div>
              <div className="flex items-center gap-2">
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button variant="ghost" size="icon" className="h-9 w-9 text-muted-foreground" aria-label="Settings">
                      <Settings className="h-4 w-4" />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>Settings (placeholder)</TooltipContent>
                </Tooltip>
              </div>
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-7xl px-6 py-8 space-y-6">
          <section className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <KpiCard label="Total Jobs" value={stats.total} />
              <KpiCard
                label="Processing"
                value={stats.processing}
                variant="processing"
              />
              <KpiCard label="Done" value={stats.done} variant="done" />
              <KpiCard label="Failed" value={stats.failed} variant="failed" />
            </div>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm text-muted-foreground sr-only">
                Total Jobs: <span className="font-medium tabular-nums text-foreground">{stats.total}</span>
              </p>
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-3">
                  <JobsUploadButton
                    stage={uploadStage}
                    isDisabled={uploadStage === "uploading"}
                    onUploadFile={uploadAndProcess}
                  />
                  {SHOW_SECONDARY_PROCESSING_LABEL && uploadStage !== "idle" && (
                    <div className="hidden sm:flex items-center gap-2 text-xs text-muted-foreground">
                      {uploadStage === "uploading" && (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          <span>Uploading…</span>
                        </>
                      )}
                      {uploadStage === "processing" && (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          <span>Agent_W Processing…</span>
                        </>
                      )}
                      {uploadStage === "done" && (
                        <>
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                          <span>Done</span>
                        </>
                      )}
                      {uploadStage === "error" && (
                        <>
                          <XCircle className="h-3.5 w-3.5 text-destructive" />
                          <span>Failed</span>
                        </>
                      )}
                    </div>
                  )}
                </div>
                <Input
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Search jobs..."
                  className="rounded-lg border-border focus-visible:ring-1 focus-visible:ring-muted sm:max-w-xs"
                  aria-label="Search jobs"
                />
                <div className="flex rounded-lg border border-border bg-muted/30 p-0.5">
                  <button
                    type="button"
                    onClick={() => setSortBy("newest")}
                    className={cn(
                      "rounded-md px-3 py-1.5 text-sm font-medium transition-all duration-200",
                      sortBy === "newest"
                        ? "bg-card border border-border text-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    Newest
                  </button>
                  <button
                    type="button"
                    onClick={() => setSortBy("oldest")}
                    className={cn(
                      "rounded-md px-3 py-1.5 text-sm font-medium transition-all duration-200",
                      sortBy === "oldest"
                        ? "bg-card border border-border text-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    Oldest
                  </button>
                </div>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="outline" size="sm" className="justify-between sm:w-[130px]">
                      {statusFilterLabel}
                      <ChevronDown className="ml-2 h-4 w-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuRadioGroup
                      value={statusFilter}
                      onValueChange={(v) => setStatusFilter(v as StatusFilter)}
                    >
                      <DropdownMenuRadioItem value="all">All</DropdownMenuRadioItem>
                      <DropdownMenuRadioItem value="processing">Agent_W Processing</DropdownMenuRadioItem>
                      <DropdownMenuRadioItem value="success">Success</DropdownMenuRadioItem>
                      <DropdownMenuRadioItem value="fail">Failed</DropdownMenuRadioItem>
                    </DropdownMenuRadioGroup>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </div>
            {(uploadStage === "uploading" || uploadStage === "processing") && (
              <div className="h-1 w-full overflow-hidden rounded-full bg-muted/40">
                <motion.div
                  className="h-full w-1/3 rounded-full bg-primary/60"
                  animate={{ x: ["-40%", "340%"] }}
                  transition={{ duration: 1.1, repeat: Infinity, ease: "easeInOut" }}
                />
              </div>
            )}
            <JobsTable
              data={sortedTableData}
              selectedJobId={selectedJobId}
              highlightJobId={highlightJobId}
              highlightCompletedJobId={highlightCompletedJobId}
              paginationKey={[debouncedSearch, statusFilter, sortBy].join("|")}
              onSelectJob={onSelectJob}
              onDownloadCsv={handleDownloadCsvByJobId}
              onDeleteJob={handleDeleteJob}
            />
          </section>

          <div className="border-t border-border/60" />

          {selectedJobId && (
            <div ref={selectedJobSectionRef} id="selected-job-section">
              <motion.section
                className="space-y-4"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2, ease: "easeOut" }}
              >
                {hasSelectedJob && selectedJob ? (
                <>
                  <div
                    className={cn(
                      "rounded-xl border border-border/60 bg-muted/30 px-4 py-3 shadow-md transition-all duration-200",
                      selectedJob.status === "processing" &&
                        "ring-1 ring-yellow-500/40"
                    )}
                  >
                    <p className="text-xs uppercase tracking-wide text-muted-foreground font-medium">
                      Selected Job
                    </p>
                    <div className="mt-2 border-t border-border/60 pt-3 flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-foreground">
                        {selectedJob.fileName ?? selectedJobId}
                      </span>
                      <StatusBadge variant={getSelectedJobStatusVariant()} />
                    </div>
                  </div>
                  <PreviewPanel
                  jobId={selectedJobId}
                  fileName={selectedJob.fileName ?? selectedJobId}
                  status={selectedJob.status}
                  stage={selectedJob.stage}
                  stageMessage={selectedJob.stageMessage}
                  createdAt={selectedJob.createdAt}
                  fileSize={selectedJob.fileSize}
                  hasPdf={hasPreview}
                  resultJson={preferredJson}
                  normalizedResult={normalizedResult ?? null}
                  showStructuredView={showStructuredView}
                  hasN8nPayload={selectedJob.hasN8nPayload === true}
                  onExportAdditionalDutiesCsv={() =>
                    exportCurrentCsv("additional_duties")
                  }
                  onExportInvoiceCsv={() => exportCurrentCsv("invoice")}
                  onExportRawMaterialCsv={() =>
                    exportCurrentCsv("raw_material_summary")
                  }
                  onExportAllCsv={() => exportCurrentCsv("all")}
                  onExportUnifiedCsv={() => exportCurrentCsv("unified")}
                  exportDisabled={preferredJson == null}
                  onClearSelection={clearSelectedJob}
                />
                </>
              ) : (
                <Card className="rounded-xl border border-border bg-card shadow-sm">
                  <CardHeader>
                    <CardTitle className="text-lg font-medium">No job selected</CardTitle>
                    <CardDescription>
                      Select a valid job from the table to view details.
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <Button variant="outline" size="sm" onClick={clearSelectedJob}>
                      Clear selection
                    </Button>
                  </CardContent>
                </Card>
              )}
              </motion.section>
            </div>
          )}
        </main>
      </div>
  );
}
