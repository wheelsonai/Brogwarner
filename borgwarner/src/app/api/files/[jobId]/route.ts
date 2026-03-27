import { NextRequest, NextResponse } from "next/server";
import { access } from "fs/promises";
import { createReadStream } from "fs";
import { Readable } from "stream";
import { getJob } from "@/lib/job-store";

export const runtime = "nodejs";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ jobId: string }> }
) {
  const { jobId } = await params;
  const job = getJob(jobId);
  if (!job) {
    return NextResponse.json({ error: "Job not found" }, { status: 404 });
  }
  if (!job.localPath) {
    return NextResponse.json(
      { error: "Not Ready", message: "File not available yet or job failed" },
      { status: 409 }
    );
  }
  try {
    await access(job.localPath);
    const fileStream = createReadStream(job.localPath);
    const webStream = Readable.toWeb(fileStream) as ReadableStream<Uint8Array>;
    return new NextResponse(webStream, {
      headers: {
        "Content-Type": "application/pdf",
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("GET /api/files/[jobId] error:", err);
    return NextResponse.json(
      { error: "Failed to stream file" },
      { status: 500 }
    );
  }
}
