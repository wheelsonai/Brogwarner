import { NextRequest, NextResponse } from "next/server";
import { getJob, debugJobMapSize } from "@/lib/job-store";
import { enrichNormalizedWithPayload } from "@/lib/enrich-from-payload";
import { normalizeN8nResult } from "@/lib/normalize-n8n";
import { debugLog } from "@/lib/debug-log";

export const runtime = "nodejs";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ jobId: string }> }
) {
  const { jobId } = await params;
  const job = getJob(jobId);
  debugLog("getJob", jobId, job ? "found" : "missing", "mapSize", debugJobMapSize());
  if (!job) {
    return NextResponse.json({ error: "Job not found" }, { status: 404 });
  }

  let normalizedResult = null;
  if (job.resultJson != null) {
    normalizedResult =
      job.n8nPayload != null
        ? enrichNormalizedWithPayload(job.resultJson, job.n8nPayload)
        : normalizeN8nResult(job.resultJson);
  }

  return NextResponse.json({
    status: job.status,
    stage: job.stage,
    stageMessage: job.stageMessage,
    fileName: job.fileName,
    fileSize: job.fileSize,
    localPath: job.localPath,
    resultJson: job.resultJson,
    ocrJson: job.ocrJson,
    n8nJson: job.n8nJson,
    hasN8nPayload: job.n8nPayload != null,
    n8nPayloadBytes: job.n8nPayloadBytes ?? null,
    normalizedResult,
    error: job.error,
    createdAt: job.createdAt,
  });
}
