"use client";

import * as React from "react";
import { Loader2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const ACCEPT_PDF = "application/pdf";

type UploadStage = "idle" | "uploading" | "processing" | "done" | "error";

interface JobsUploadButtonProps {
  stage: UploadStage;
  isDisabled?: boolean;
  onUploadFile: (file: File) => void | Promise<void>;
}

export function JobsUploadButton({ stage, isDisabled = false, onUploadFile }: JobsUploadButtonProps) {
  const inputRef = React.useRef<HTMLInputElement | null>(null);
  const [isDragOver, setIsDragOver] = React.useState(false);

  function openPicker() {
    inputRef.current?.click();
  }

  async function handleFile(file: File | null | undefined) {
    if (!file) return;
    await onUploadFile(file);
    if (inputRef.current) inputRef.current.value = "";
  }

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    void handleFile(e.target.files?.[0]);
  }

  function handleDragOver(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    if (!isDragOver) setIsDragOver(true);
  }

  function handleDragLeave() {
    setIsDragOver(false);
  }

  function handleDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setIsDragOver(false);
    void handleFile(e.dataTransfer.files?.[0]);
  }

  const isBusy = stage === "uploading" || stage === "processing";
  const isProcessing = stage === "processing";
  const label =
    stage === "uploading"
      ? "Uploading…"
      : stage === "processing"
        ? "Agent_W Processing…"
        : stage === "done"
          ? "Done"
          : stage === "error"
            ? "Try again"
            : "New upload";

  return (
    <div
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={cn("rounded-full", isDragOver && "ring-2 ring-ring ring-offset-2 ring-offset-background")}
    >
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT_PDF}
        className="hidden"
        onChange={handleChange}
      />
      <Button
        type="button"
        size="sm"
        disabled={isDisabled}
        onClick={openPicker}
        className={cn(
          "relative h-9 rounded-full px-4 shadow-sm",
          isProcessing
            ? "bg-yellow-300 text-black border border-yellow-400 dark:bg-yellow-400 dark:text-black dark:border-yellow-500 animate-processing-glow"
            : "bg-primary text-primary-foreground hover:bg-primary/90",
          "transition-all duration-200 ease-out",
          "hover:shadow-md active:translate-y-[0.5px]",
          isBusy && "pointer-events-none"
        )}
      >
        {isProcessing && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 overflow-hidden rounded-full"
          >
            <span className="absolute inset-y-0 -left-1/2 w-1/2 bg-gradient-to-r from-transparent via-white/35 to-transparent animate-shimmer" />
          </span>
        )}
        {isBusy ? (
          <Loader2 className="h-4 w-4 animate-spin relative z-10" />
        ) : (
          <Upload className="h-4 w-4 relative z-10" />
        )}
        <span className="relative z-10">{label}</span>
      </Button>
    </div>
  );
}

