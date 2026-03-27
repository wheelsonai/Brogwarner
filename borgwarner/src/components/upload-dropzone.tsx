"use client";

import React, { useRef, useCallback } from "react";
import { Upload, FileText, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const ACCEPT_PDF = "application/pdf";

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

interface UploadDropzoneProps {
  register: (name: "file", options?: { onChange: (e: React.ChangeEvent<HTMLInputElement>) => void }) => { ref: (el: HTMLInputElement | null) => void; onChange: (e: React.ChangeEvent<HTMLInputElement>) => void; onBlur: (e: React.FocusEvent<HTMLInputElement>) => void; name: string };
  error?: { message?: string };
  isSubmitting: boolean;
  onFileChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  selectedFile: File | null;
  onClearFile: () => void;
  fileInputKey?: number;
}

export function UploadDropzone({
  register,
  error,
  isSubmitting,
  onFileChange,
  selectedFile,
  onClearFile,
  fileInputKey = 0,
}: UploadDropzoneProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const reg = register("file", { onChange: onFileChange });
  const setRef = useCallback(
    (el: HTMLInputElement | null) => {
      reg.ref(el);
      (inputRef as React.MutableRefObject<HTMLInputElement | null>).current = el;
    },
    [reg]
  );

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (file?.type === ACCEPT_PDF && file.size <= MAX_FILE_SIZE && inputRef.current) {
      const dt = new DataTransfer();
      dt.items.add(file);
      inputRef.current.files = dt.files;
      onFileChange({ target: inputRef.current } as React.ChangeEvent<HTMLInputElement>);
    }
  };

  const handleDragOver = (e: React.DragEvent) => e.preventDefault();

  const handleClick = () => inputRef.current?.click();

  return (
    <Card className="rounded-2xl border border-border bg-card shadow-sm hover:shadow-md transition-all duration-200 overflow-hidden">
      <CardHeader className="pb-3">
        <CardTitle className="text-lg font-medium tracking-tight text-foreground">Upload PDF</CardTitle>
        <CardDescription className="text-muted-foreground text-sm">
          Process documents and extract structured data.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 leading-relaxed">
        <input
          key={fileInputKey}
          type="file"
          accept={ACCEPT_PDF}
          className="hidden"
          name={reg.name}
          onBlur={reg.onBlur}
          onChange={reg.onChange}
          ref={setRef}
        />
        <div
          role="button"
          tabIndex={0}
          onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && handleClick()}
          onClick={!selectedFile ? handleClick : undefined}
          onDrop={handleDrop}
          onDragOver={handleDragOver}
          className={cn(
            "min-h-[140px] rounded-xl border-2 border-dashed transition-colors flex flex-col items-center justify-center gap-2 px-4 py-6",
            selectedFile
              ? "border-border/60 bg-muted/20 cursor-default"
              : "border-border bg-muted/10 hover:bg-muted/20 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          )}
        >
          {selectedFile ? (
            <div className="flex items-center gap-3 w-full max-w-md">
              <div className="rounded-lg bg-muted p-2">
                <FileText className="h-5 w-5 text-foreground" />
              </div>
              <div className="flex-1 min-w-0 text-left">
                <p className="text-sm font-medium text-foreground truncate">{selectedFile.name}</p>
                <p className="text-xs text-muted-foreground tabular-nums">{formatSize(selectedFile.size)}</p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="shrink-0 h-8 w-8 text-muted-foreground hover:text-destructive"
                onClick={(e) => {
                  e.stopPropagation();
                  onClearFile();
                }}
                aria-label="Remove file"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          ) : (
            <>
              <Upload className="h-10 w-10 text-muted-foreground" />
              <p className="text-sm font-medium text-foreground">Drop PDF here or browse</p>
              <p className="text-xs text-muted-foreground">Max 10MB • PDF only</p>
            </>
          )}
        </div>
        {error?.message && (
          <p className="text-sm text-destructive">{error.message}</p>
        )}
        <div className="flex items-center justify-between gap-4">
          <p className="text-xs text-muted-foreground">Max 10MB • PDF only</p>
          <Button
            type="submit"
            disabled={!selectedFile || isSubmitting}
            className="shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
                Uploading…
              </>
            ) : (
              <>
                <Upload className="h-4 w-4 mr-2" />
                Upload & Process
              </>
            )}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
