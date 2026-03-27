import { NextResponse } from "next/server";

export const runtime = "nodejs";

export async function GET() {
  return NextResponse.json({
    has_GCP_PROJECT_ID: !!process.env.GCP_PROJECT_ID,
    has_GCP_SA_CLIENT_EMAIL: !!process.env.GCP_SA_CLIENT_EMAIL,
    has_GCP_SA_PRIVATE_KEY: !!process.env.GCP_SA_PRIVATE_KEY,
    has_DOC_AI_PROJECT_ID: !!process.env.DOC_AI_PROJECT_ID,
    has_DOC_AI_LOCATION: !!process.env.DOC_AI_LOCATION,
    has_DOC_AI_PROCESSOR_ID: !!process.env.DOC_AI_PROCESSOR_ID,
    has_N8N_WEBHOOK_URL: !!process.env.N8N_WEBHOOK_URL,
    node_env: process.env.NODE_ENV,
  });
}
