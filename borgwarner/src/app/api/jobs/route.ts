import { NextRequest, NextResponse } from "next/server";
import { mkdir, writeFile } from "fs/promises";
import path from "path";
import { createJob, debugJobMapSize, updateJob } from "@/lib/job-store";
import { runJobPipeline } from "@/lib/process-job";
import { debugLog } from "@/lib/debug-log";

export const runtime = "nodejs";

const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10MB
const ALLOWED_TYPE = "application/pdf";

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const file = formData.get("file");
    if (!file || !(file instanceof File)) {
      return NextResponse.json(
        { error: "No file provided" },
        { status: 400 }
      );
    }
    debugLog("upload file received", {
      name: file.name,
      size: file.size,
      type: file.type,
    });
    if (file.type !== ALLOWED_TYPE) {
      return NextResponse.json(
        { error: "Only PDF files are allowed" },
        { status: 400 }
      );
    }
    if (file.size > MAX_FILE_SIZE) {
      console.warn("upload rejected: file too large", {
        size: file.size,
        max: MAX_FILE_SIZE,
        name: file.name,
      });
      return NextResponse.json(
        { error: "File size must be 10MB or less" },
        { status: 400 }
      );
    }
    const jobId = crypto.randomUUID();
    const fileName = file.name;
    const arrayBuffer = await file.arrayBuffer();
    const pdfBuffer = Buffer.from(arrayBuffer);
    const uploadDir = path.join(process.cwd(), ".tmp", "uploads");
    const localPath = path.join(uploadDir, `${jobId}.pdf`);
    await mkdir(uploadDir, { recursive: true });
    await writeFile(localPath, pdfBuffer);

    createJob(jobId, fileName, file.size);
    updateJob(jobId, { localPath });
    debugLog("createJob", jobId, "mapSize", debugJobMapSize());

    void runJobPipeline(jobId, fileName, pdfBuffer).catch(() => {
      // Errors are stored in jobMap via setJobFail
    });

    return NextResponse.json({ jobId, fileName });
  } catch (err) {
    console.error("POST /api/jobs error:", err);
    return NextResponse.json(
      { error: "Failed to create job" },
      { status: 500 }
    );
  }
}
