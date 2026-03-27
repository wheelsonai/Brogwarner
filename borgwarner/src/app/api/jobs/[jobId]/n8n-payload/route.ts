import { NextResponse } from "next/server";
import { getJob } from "@/lib/job-store";

export const runtime = "nodejs";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ jobId: string }> }
) {
  const { jobId } = await params;
  const job = getJob(jobId);
  if (!job) {
    return NextResponse.json({ error: "Job not found" }, { status: 404 });
  }
  if (job.n8nPayload == null) {
    return NextResponse.json(
      {
        error:
          "n8n payload not available (job did not reach n8n stage)",
      },
      { status: 409 }
    );
  }
  const body = JSON.stringify(job.n8nPayload, null, 2);
  const filename = `job_${jobId}_n8n_payload.json`;
  return new NextResponse(body, {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
