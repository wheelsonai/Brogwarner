import { DocumentProcessorServiceClient } from "@google-cloud/documentai";

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    console.error("Missing env var", name, "cwd=", process.cwd());
    throw new Error(`OCR: Missing env var ${name}`);
  }
  return value;
}

function getPrivateKey(raw: string): string {
  if (raw.includes("\\n")) return raw.replace(/\\n/g, "\n");
  return raw;
}

export async function processWithDocumentAi(
  pdfBuffer: Buffer,
  mimeType: string
): Promise<unknown> {
  const projectId = requireEnv("DOC_AI_PROJECT_ID");
  const location = requireEnv("DOC_AI_LOCATION");
  const processorId = requireEnv("DOC_AI_PROCESSOR_ID");
  const clientEmail = requireEnv("GCP_SA_CLIENT_EMAIL");
  const privateKey = getPrivateKey(requireEnv("GCP_SA_PRIVATE_KEY"));

  const client = new DocumentProcessorServiceClient({
    credentials: {
      client_email: clientEmail,
      private_key: privateKey,
    },
  });
  const name = `projects/${projectId}/locations/${location}/processors/${processorId}`;
  const rawDocument = {
    content: pdfBuffer,
    mimeType: mimeType || "application/pdf",
  };
  const request = {
    name,
    rawDocument,
  };
  const [result] = await client.processDocument(request);
  const { document } = result;
  if (!document) throw new Error("Document AI returned no document");
  return document;
}
