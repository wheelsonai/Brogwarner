
import { DocumentProcessorServiceClient } from "@google-cloud/documentai";
import dotenv from "dotenv";
import path from "path";

async function testAuth() {
  const envPath = path.resolve(process.cwd(), ".env.local");
  dotenv.config({ path: envPath });

  const projectId = process.env.DOC_AI_PROJECT_ID;
  const location = process.env.DOC_AI_LOCATION;
  const processorId = process.env.DOC_AI_PROCESSOR_ID;
  const clientEmail = process.env.GCP_SA_CLIENT_EMAIL;
  let privateKey = process.env.GCP_SA_PRIVATE_KEY;

  if (privateKey?.includes("\\n")) {
      privateKey = privateKey.replace(/\\n/g, "\n");
  }

  console.log("Testing auth with:");
  console.log("Project:", projectId);
  console.log("Email:", clientEmail);
  console.log("Processor:", processorId);

  try {
    const client = new DocumentProcessorServiceClient({
      credentials: {
        client_email: clientEmail,
        private_key: privateKey,
      },
    });

    const name = `projects/${projectId}/locations/${location}/processors/${processorId}`;
    console.log("Processor name:", name);

    // Try a simple list call or get call to verify auth
    try {
        const [processor] = await client.getProcessor({ name });
        console.log("✅ Auth successful! Processor display name:", processor.displayName);
    } catch (err: any) {
        console.error("❌ Auth failed during getProcessor call:");
        console.error("Code:", err.code);
        console.error("Details:", err.details);
        console.error("Message:", err.message);
    }
  } catch (err: any) {
    console.error("❌ Failed to initialize client:", err.message);
  }
}

testAuth();
