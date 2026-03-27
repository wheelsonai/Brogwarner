export type JobStatus = "processing" | "success" | "fail";
export type JobStage =
  | "queued"
  | "ocr"
  | "n8n"
  | "done"
  | "fail";

export interface JobState {
  status: JobStatus;
  stage: JobStage;
  fileName: string;
  fileSize?: number;
  localPath?: string;
  ocrJson?: unknown;
  n8nJson?: unknown;
  resultJson?: unknown;
  /** Exact object POSTed to n8n (stored for download/debug only) */
  n8nPayload?: unknown;
  /** Byte length of JSON.stringify(n8nPayload) for UI enable/disable */
  n8nPayloadBytes?: number;
  error?: string;
  stageMessage?: string;
  createdAt: number;
}

declare global {
  // eslint-disable-next-line no-var
  var __jobMap: Map<string, JobState> | undefined;
}

const jobMap: Map<string, JobState> = globalThis.__jobMap ?? new Map<string, JobState>();
globalThis.__jobMap = jobMap;

export function createJob(jobId: string, fileName: string, fileSize?: number): void {
  jobMap.set(jobId, {
    status: "processing",
    stage: "queued",
    stageMessage: "Queued",
    fileName,
    fileSize,
    createdAt: Date.now(),
  });
}

export function updateJob(jobId: string, patch: Partial<JobState>): void {
  const job = jobMap.get(jobId);
  if (!job) return;
  jobMap.set(jobId, {
    ...job,
    ...patch,
  });
}

export function setJobSuccess(
  jobId: string,
  resultJson: unknown
): void {
  const job = jobMap.get(jobId);
  if (job) {
    job.status = "success";
    job.stage = "done";
    job.stageMessage = "Completed";
    job.resultJson = resultJson;
  }
}

export function setJobFail(jobId: string, error: string): void {
  const job = jobMap.get(jobId);
  if (job) {
    job.status = "fail";
    job.stage = "fail";
    job.stageMessage = error;
    job.error = error;
  }
}

export function getJob(jobId: string): JobState | undefined {
  return jobMap.get(jobId);
}

export function debugJobMapSize(): number {
  return jobMap.size;
}
