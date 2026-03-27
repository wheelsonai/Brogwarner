import { NextResponse } from "next/server";
import { getJob } from "@/lib/job-store";

export const runtime = "nodejs";

/** GET: download the n8n workflow output (result JSON) for this job. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ jobId: string }> }
) {
  const { jobId } = await params;
  const job = getJob(jobId);
  if (!job) {
    return NextResponse.json({ error: "Job not found" }, { status: 404 });
  }
  if (job.resultJson == null) {
    return NextResponse.json(
      { error: "n8n result not available (job did not complete successfully)" },
      { status: 404 }
    );
  }
  const body = JSON.stringify(job.resultJson, null, 2);
  const filename = `job_${jobId}_n8n_result.json`;
  return new NextResponse(body, {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  });
}
