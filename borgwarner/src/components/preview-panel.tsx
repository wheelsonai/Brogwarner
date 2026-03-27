"use client";

import React, { useState } from "react";
import {
  FileText,
  LayoutList,
  Loader2,
  ChevronDown,
  Download,
  ZoomIn,
  ZoomOut,
  Maximize2,
  CheckCircle2,
} from "lucide-react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ExtractedSkeleton } from "@/components/extracted-skeleton";
import { ResultPanel } from "@/components/result-panel";
import type { NormalizedN8n } from "@/lib/normalize-n8n";
import { cn } from "@/lib/utils";
import { STATUS } from "@/lib/status-styles";

import { SHOW_DEBUG_DOWNLOADS, SHOW_PDF_THUMBNAILS } from "@/lib/debug-flags";

type UIStatus = "Queued" | "Processing" | "Completed" | "Failed";

function getUIStatus(status: string, stage?: PreviewPanelProps["stage"]): UIStatus {
  if (status === "fail") return "Failed";
  if (status === "done" || status === "success") return "Completed";
  if (status === "processing" || stage === "drive" || stage === "ocr" || stage === "n8n") return "Processing";
  return "Queued";
}

function formatTime(createdAt?: number): string {
  return createdAt
    ? new Date(createdAt).toLocaleString(undefined, { dateStyle: "short", timeStyle: "short" })
    : "—";
}
type TabId = "preview" | "extracted";

interface PreviewPanelProps {
  jobId: string;
  fileName: string;
  status: string;
  stage?: "queued" | "drive" | "ocr" | "n8n" | "done" | "fail";
  stageMessage?: string;
  createdAt?: number;
  completedAt?: number;
  fileSize?: number;
  hasPdf: boolean;
  resultJson: unknown | null;
  normalizedResult: NormalizedN8n | null;
  showStructuredView: boolean;
  onExportAdditionalDutiesCsv: () => void;
  onExportInvoiceCsv: () => void;
  onExportRawMaterialCsv: () => void;
  onExportAllCsv: () => void;
  onExportUnifiedCsv: () => void;
  exportDisabled?: boolean;
  onClearSelection?: () => void;
  hasN8nPayload?: boolean;
}

export function PreviewPanel({
  jobId,
  fileName,
  status,
  stage,
  stageMessage,
  createdAt,
  completedAt,
  fileSize,
  hasPdf,
  resultJson,
  normalizedResult,
  showStructuredView,
  onExportAdditionalDutiesCsv,
  onExportInvoiceCsv,
  onExportRawMaterialCsv,
  onExportAllCsv,
  onExportUnifiedCsv,
  exportDisabled = false,
  onClearSelection,
  hasN8nPayload = false,
}: PreviewPanelProps) {
  const [activeTab, setActiveTab] = useState<TabId>("preview");
  const uiStatus = getUIStatus(status, stage);
  const timeStr = formatTime(createdAt);
  const elapsedMs = createdAt != null ? Date.now() - createdAt : 0;
  const durationMs =
    completedAt != null && createdAt != null ? completedAt - createdAt : null;
  const entryNumber = getEntrySummaryField(normalizedResult, "entry", "number");
  const country = getEntrySummaryField(normalizedResult, "country");
  const totalEnteredValue = getEntrySummaryField(
    normalizedResult,
    "total",
    "entered",
    "value"
  );
  const pageCount = getEntrySummaryField(normalizedResult, "page") ?? "—";

  const tabs: { id: TabId; label: string; icon: React.ReactNode }[] = [
    { id: "preview", label: "Preview", icon: <FileText className="h-4 w-4" /> },
    { id: "extracted", label: "Extracted Data", icon: <LayoutList className="h-4 w-4" /> },
  ];

  return (
    <Card className="rounded-xl border border-border bg-card shadow-sm overflow-hidden animate-in fade-in-50 duration-200">
      <CardHeader className="border-b border-border/60 py-3 space-y-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-row sm:items-center sm:gap-4">
            {uiStatus !== "Queued" && (
              <span
                className={cn(
                  "inline-flex w-fit items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-all duration-200",
                  uiStatus === "Processing" &&
                    "bg-yellow-300 text-black border-yellow-400 dark:bg-yellow-400 dark:text-black dark:border-yellow-500 animate-pulse-brightness",
                  uiStatus === "Completed" &&
                    "bg-emerald-500/90 text-white border-emerald-600 dark:bg-emerald-500 dark:text-white dark:border-emerald-600 animate-in fade-in duration-300",
                  uiStatus === "Failed" &&
                    "bg-destructive/90 text-destructive-foreground border-destructive"
                )}
              >
                {uiStatus === "Completed" && <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />}
                {uiStatus === "Processing" ? "Agent_W Processing" : uiStatus === "Completed" ? "Done" : "Failed"}
              </span>
            )}
            <div className="flex min-w-0 flex-1 flex-col gap-1.5">
              <div className="flex flex-wrap items-center gap-2">
                {(["Queued", "Processing", "Completed"] as const).map((step, index) => {
                  const isActive = step === uiStatus;
                  const isPassed =
                    (step === "Queued" && (uiStatus === "Processing" || uiStatus === "Completed")) ||
                    (step === "Processing" && uiStatus === "Completed");
                  return (
                    <React.Fragment key={step}>
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-all duration-200",
                          isActive &&
                            step === "Processing" &&
                            "bg-yellow-300 text-black border-yellow-400 dark:bg-yellow-400 dark:text-black dark:border-yellow-500 animate-pulse-brightness",
                          isActive &&
                            step === "Queued" &&
                            cn(STATUS.queued.bg, STATUS.queued.border, STATUS.queued.fg),
                          isActive &&
                            step === "Completed" &&
                            "bg-emerald-500/90 text-white border-emerald-600 dark:bg-emerald-500 dark:text-white dark:border-emerald-600",
                          isPassed &&
                            "border-border bg-muted text-muted-foreground",
                          !isActive &&
                            !isPassed &&
                            "border-border/70 text-muted-foreground bg-transparent"
                        )}
                      >
                        {step === "Completed" && (isPassed || isActive) && (
                          <CheckCircle2 className="h-3 w-3 shrink-0" />
                        )}
                        {step === "Processing" && isActive && (
                          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-current opacity-80 animate-pulse" />
                        )}
                        {step === "Processing" ? "Agent_W Processing" : step}
                      </span>
                      {index < 2 && (
                        <span
                          className={cn(
                            "h-px w-2 shrink-0 rounded-full",
                            (step === "Queued" && (uiStatus === "Processing" || uiStatus === "Completed")) ||
                            (step === "Processing" && uiStatus === "Completed")
                              ? "bg-emerald-400/60"
                              : "bg-border"
                          )}
                          aria-hidden
                        />
                      )}
                    </React.Fragment>
                  );
                })}
              </div>
              <div className="flex flex-col gap-0.5">
                <p className="text-xs text-muted-foreground tabular-nums">
                  {uiStatus === "Processing" &&
                    `Started at ${timeStr} • Elapsed ${formatDuration(elapsedMs)}`}
                  {uiStatus === "Queued" && `Queued at ${timeStr} • Waiting to start`}
                  {uiStatus === "Completed" &&
                    (durationMs != null
                      ? `Completed at ${formatTime(completedAt ?? createdAt)} • Duration ${formatDuration(durationMs)}`
                      : `Completed at ${formatTime(completedAt ?? createdAt)}`)}
                  {uiStatus === "Failed" && `Failed at ${timeStr}`}
                </p>
                {uiStatus === "Processing" && (
                  <p className="text-[11px] text-muted-foreground">Analyzing document…</p>
                )}
                {uiStatus === "Completed" && (
                  <p className="text-[11px] text-muted-foreground">
                    Extracted data ready • Preview available • CSV export ready
                  </p>
                )}
              </div>
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {SHOW_DEBUG_DOWNLOADS && (
              <>
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-1.5"
                  disabled={!hasN8nPayload}
                  onClick={() => {
                    if (hasN8nPayload) window.location.href = `/api/jobs/${jobId}/n8n-payload`;
                  }}
                >
                  <Download className="h-4 w-4" />
                  Download payload (sent to n8n)
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="gap-1.5"
                  disabled={resultJson == null}
                  onClick={() => {
                    if (resultJson != null) window.location.href = `/api/jobs/${jobId}/n8n-result`;
                  }}
                >
                  <Download className="h-4 w-4" />
                  Download result (from n8n)
                </Button>
              </>
            )}
            <div className="flex rounded-lg border border-border/60 bg-muted/20 p-0.5">
              {tabs.map((tab) => (
                <Button
                  key={tab.id}
                  variant="ghost"
                  size="sm"
                  className={cn(
                    "gap-1.5 rounded-md text-xs transition-all duration-200",
                    activeTab === tab.id
                      ? "bg-background border border-border shadow-sm font-medium text-foreground"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground"
                  )}
                  onClick={() => setActiveTab(tab.id)}
                >
                  {tab.icon}
                  {tab.label}
                </Button>
              ))}
            </div>
            {onClearSelection && (
              <Button variant="outline" size="sm" onClick={onClearSelection}>
                Clear selection
              </Button>
            )}
          </div>
        </div>
        <div
          className="h-1 w-full overflow-hidden rounded-full bg-muted/50"
          aria-hidden
        >
          {uiStatus === "Processing" && (
            <div
              className="h-full w-full rounded-full processing-shimmer"
              style={{
                backgroundImage:
                  "linear-gradient(90deg,rgba(253,224,71,0.15) 0%,rgba(253,224,71,0.9) 50%,rgba(253,224,71,0.15) 100%)",
              }}
            />
          )}
          {uiStatus === "Completed" && (
            <div className="h-full w-full rounded-full bg-green-400 dark:bg-green-500" />
          )}
          {uiStatus === "Queued" && (
            <div className="h-full w-full rounded-full bg-muted" />
          )}
          {uiStatus === "Failed" && (
            <div className="h-full w-full rounded-full bg-muted" />
          )}
        </div>
      </CardHeader>
      <CardContent className="p-4">
        <div className="flex flex-col gap-4">
          {activeTab === "preview" && (
            <div
              className="flex flex-col lg:flex-row gap-4 rounded-xl border border-border/60 bg-card overflow-hidden min-h-0"
              style={{ height: "calc(100vh - 14rem)", minHeight: "420px" }}
            >
              <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden rounded-xl border border-border bg-muted/30">
                <div className="flex items-center justify-between border-b border-border/60 bg-card/90 px-3 py-2 shrink-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-foreground">Preview</span>
                    <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground tabular-nums">
                      {pageCount} pages
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Zoom in">
                      <ZoomIn className="h-3.5 w-3.5" />
                    </Button>
                    <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Zoom out">
                      <ZoomOut className="h-3.5 w-3.5" />
                    </Button>
                    <Button variant="ghost" size="icon" className="h-7 w-7" aria-label="Fit to view">
                      <Maximize2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
                <div className="flex-1 min-h-0 overflow-y-auto">
                  {hasPdf ? (
                    <div className="min-h-[480px] h-full">
                      <iframe
                        title="PDF preview"
                        src={`/api/files/${jobId}${SHOW_PDF_THUMBNAILS ? "" : "#navpanes=0"}`}
                        className="w-full h-full min-h-[320px] bg-background block"
                      />
                    </div>
                  ) : (
                    <div className="flex flex-col items-center justify-center min-h-[320px] text-muted-foreground p-8">
                      {status === "processing" ? (
                        <>
                          <Loader2 className="h-10 w-10 animate-spin mb-3 text-foreground" />
                          <p className="text-sm font-medium text-foreground">
                            Agent_W Processing
                          </p>
                          <p className="text-xs text-muted-foreground mt-1">
                            PDF not available yet.
                          </p>
                        </>
                      ) : (
                        <>
                          <FileText className="h-10 w-10 mb-3 opacity-50" />
                          <p className="text-sm">
                            {status === "fail" ? "Job failed" : "No file"}
                          </p>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </div>
              <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
                <ExtractedPane
                  jobId={jobId}
                  hasN8nPayload={hasN8nPayload}
                  status={status}
                  exportDisabled={exportDisabled}
                  onExportAdditionalDutiesCsv={onExportAdditionalDutiesCsv}
                  onExportInvoiceCsv={onExportInvoiceCsv}
                  onExportRawMaterialCsv={onExportRawMaterialCsv}
                  onExportAllCsv={onExportAllCsv}
                  onExportUnifiedCsv={onExportUnifiedCsv}
                  entryNumber={entryNumber}
                  country={country}
                  totalEnteredValue={totalEnteredValue}
                  resultJson={resultJson}
                  showStructuredView={showStructuredView}
                  normalizedResult={normalizedResult}
                />
              </div>
            </div>
          )}
          {activeTab === "extracted" && (
            <div
              className="min-h-0 overflow-y-auto rounded-xl border border-border/60 bg-card"
              style={{ height: "calc(100vh - 14rem)", minHeight: "420px" }}
            >
              <ExtractedPane
                jobId={jobId}
                hasN8nPayload={hasN8nPayload}
                status={status}
                exportDisabled={exportDisabled}
                onExportAdditionalDutiesCsv={onExportAdditionalDutiesCsv}
                onExportInvoiceCsv={onExportInvoiceCsv}
                onExportRawMaterialCsv={onExportRawMaterialCsv}
                onExportAllCsv={onExportAllCsv}
                onExportUnifiedCsv={onExportUnifiedCsv}
                entryNumber={entryNumber}
                country={country}
                totalEnteredValue={totalEnteredValue}
                resultJson={resultJson}
                showStructuredView={showStructuredView}
                normalizedResult={normalizedResult}
              />
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

function formatDuration(milliseconds: number): string {
  if (milliseconds <= 0) return "0s";
  const totalSeconds = Math.floor(milliseconds / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes === 0) return `${seconds}s`;
  return `${minutes}m ${seconds}s`;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getEntrySummaryField(
  normalizedResult: NormalizedN8n | null,
  ...keywords: string[]
): string | null {
  const summary = normalizedResult?.entrySummary;
  if (!summary) return null;
  const keys = Object.keys(summary);
  const foundKey = keys.find((key) =>
    keywords.every((keyword) => key.toLowerCase().includes(keyword.toLowerCase()))
  );
  if (!foundKey) return null;
  const value = summary[foundKey];
  if (value == null) return null;
  const parsed = String(value).trim();
  return parsed.length ? parsed : null;
}

interface ExtractedPaneProps {
  jobId: string;
  hasN8nPayload: boolean;
  status: string;
  exportDisabled: boolean;
  onExportAdditionalDutiesCsv: () => void;
  onExportInvoiceCsv: () => void;
  onExportRawMaterialCsv: () => void;
  onExportAllCsv: () => void;
  onExportUnifiedCsv: () => void;
  entryNumber: string | null;
  country: string | null;
  totalEnteredValue: string | null;
  resultJson: unknown | null;
  showStructuredView: boolean;
  normalizedResult: NormalizedN8n | null;
}

function ExtractedPane({
  jobId,
  hasN8nPayload,
  status,
  exportDisabled,
  onExportAdditionalDutiesCsv,
  onExportInvoiceCsv,
  onExportRawMaterialCsv,
  onExportAllCsv,
  onExportUnifiedCsv,
  entryNumber,
  country,
  totalEnteredValue,
  resultJson,
  showStructuredView,
  normalizedResult,
}: ExtractedPaneProps) {
  return (
    <div className="flex h-full min-h-0 flex-col rounded-xl border border-border/60 bg-card overflow-hidden">
      <div className="shrink-0 border-b border-border/60 bg-card px-4 py-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-foreground">Extracted Data</p>
            <p className="text-xs text-muted-foreground">Structured output</p>
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="default"
                size="sm"
                className="gap-1.5"
                disabled={exportDisabled}
              >
                <Download className="h-4 w-4" />
                Download CSV
                <ChevronDown className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64">
              <DropdownMenuItem onClick={onExportUnifiedCsv}>
                Export CSV
              </DropdownMenuItem>
              {SHOW_DEBUG_DOWNLOADS && (
                <>
                  <DropdownMenuItem
                    disabled={!hasN8nPayload}
                    onClick={() => {
                      if (hasN8nPayload) window.location.href = `/api/jobs/${jobId}/n8n-payload`;
                    }}
                  >
                    Download payload (sent to n8n)
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    disabled={resultJson == null}
                    onClick={() => {
                      if (resultJson != null) window.location.href = `/api/jobs/${jobId}/n8n-result`;
                    }}
                  >
                    Download result (output from n8n)
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto p-4">
        {status === "processing" ? (
          <ExtractedSkeleton />
        ) : resultJson != null && showStructuredView && normalizedResult != null ? (
          <ResultPanel
            normalized={normalizedResult}
            highlights={{ entryNumber, country, totalEnteredValue }}
          />
        ) : (
          <div className="flex flex-col items-center justify-center h-full min-h-[280px] text-muted-foreground text-sm">
            {status === "fail"
              ? "No result (job failed)"
              : resultJson == null
                ? "No extracted data yet."
                : "Unexpected result shape."}
          </div>
        )}
      </div>
    </div>
  );
}
