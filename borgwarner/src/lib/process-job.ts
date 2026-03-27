import {
  setJobSuccess,
  setJobFail,
  getJob,
  updateJob,
} from "@/lib/job-store";
import { processWithDocumentAi } from "@/lib/document-ai";
import { sendToN8n } from "@/lib/n8n-webhook";
import { summarizeDocAi } from "@/lib/debug-ocr";
import { debugLog } from "@/lib/debug-log";

const PIPELINE_TIMEOUT_MS = 120_000;

/** Convert camelCase to snake_case to match Python MessageToDict(..., preserving_proto_field_name=True) */
function toSnakeCase(s: string): string {
  return s.replace(/[A-Z]/g, (c) => "_" + c.toLowerCase());
}

/** Proto reserves "type"; Python MessageToDict emits type_ to avoid keyword. */
function entityOutputKey(key: string): string {
  return key === "type" ? "type_" : toSnakeCase(key);
}

/** Omit default/unset values so output matches Python (smaller payload, same shape). */
function isDefaultValue(key: string, value: unknown): boolean {
  if (value === null || value === undefined || value === "") return true;
  const k = key.toLowerCase();
  if (k === "confidence" && value === 0) return true;
  if (k === "redacted" && value === false) return true;
  if ((k === "layout_type" || k === "layouttype") && value === "LAYOUT_TYPE_UNSPECIFIED") return true;
  if (k === "method" && value === "METHOD_UNSPECIFIED") return true;
  return false;
}

/**
 * Mirror Python MessageToDict(..., preserving_proto_field_name=True):
 * - snake_case keys, with "type" -> "type_" for proto compatibility
 * - omit default/unset values (null, empty, layout_type UNSPECIFIED, confidence 0, etc.) so payload matches Python.
 */
function documentToDictLikePython(obj: unknown): unknown {
  if (obj === null || typeof obj !== "object") return obj;
  if (Array.isArray(obj)) {
    const arr = obj.map(documentToDictLikePython).filter((v) => v !== undefined);
    return arr.length === 0 ? undefined : arr;
  }
  const record = obj as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(record)) {
    const converted = documentToDictLikePython(value);
    if (converted === undefined || converted === "") continue;
    if (isDefaultValue(key, converted)) continue;
    if (Array.isArray(converted) && converted.length === 0) continue;
    if (
      typeof converted === "object" &&
      converted !== null &&
      !Array.isArray(converted) &&
      Object.keys(converted as Record<string, unknown>).length === 0
    )
      continue;
    out[entityOutputKey(key)] = converted;
  }
  return Object.keys(out).length === 0 ? undefined : out;
}

export async function runJobPipeline(
  jobId: string,
  fileName: string,
  pdfBuffer: Buffer
): Promise<void> {
  const timeoutPromise = new Promise<"timeout">((resolve) => {
    setTimeout(() => resolve("timeout"), PIPELINE_TIMEOUT_MS);
  });
  const pipelinePromise = (async () => {
    try {
      updateJob(jobId, {
        stage: "ocr",
        stageMessage: "Running Document AI OCR",
      });
      let ocr: unknown;
      try {
        ocr = await processWithDocumentAi(pdfBuffer, "application/pdf");
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        throw new Error(`OCR: ${message}`);
      }
      updateJob(jobId, { ocrJson: ocr });
      debugLog("[OCR summary]", summarizeDocAi(ocr));
      const fullDoc = ocr;
      const docObj = fullDoc && typeof fullDoc === "object" ? (fullDoc as Record<string, unknown>) : {};
      const ocr_text = typeof docObj.text === "string" ? docObj.text : "";
      const now = new Date();
      const processed_at =
        now.getFullYear().toString() +
        (now.getMonth() + 1).toString().padStart(2, "0") +
        now.getDate().toString().padStart(2, "0") +
        "_" +
        now.getHours().toString().padStart(2, "0") +
        now.getMinutes().toString().padStart(2, "0") +
        now.getSeconds().toString().padStart(2, "0");
      const rawEntities = Array.isArray(docObj.entities) ? docObj.entities : [];
      const entities = rawEntities.map((e) => documentToDictLikePython(e)).filter((e) => e !== undefined);
      const documentai_document = {
        uri: typeof docObj.uri === "string" ? docObj.uri : "",
        mime_type: typeof docObj.mime_type === "string" ? docObj.mime_type : typeof docObj.mimeType === "string" ? docObj.mimeType : "application/pdf",
        entities,
      };
      const payload = {
        file_name: fileName,
        file_id: jobId,
        processed_at,
        ocr_text,
        documentai_document,
      };
      debugLog("[n8n] payload check", {
        jobId,
        hasDocument: !!payload.documentai_document,
        bytes: Buffer.byteLength(JSON.stringify(payload), "utf8"),
      });
      updateJob(jobId, {
        stage: "n8n",
        stageMessage: "Sending payload to n8n",
      });
      updateJob(jobId, {
        n8nPayload: payload,
        n8nPayloadBytes: Buffer.byteLength(JSON.stringify(payload), "utf8"),
      });
      let n8nResult: unknown;
      try {
        n8nResult = await sendToN8n(payload);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        const normalizedMessage = message.replace(/^n8n:\s*/i, "");
        setJobFail(jobId, `n8n: ${normalizedMessage}`);
        return;
      }
      const root =
        Array.isArray(n8nResult) && n8nResult[0] && typeof n8nResult[0] === "object"
          ? (n8nResult[0] as { entry_summary?: { Line_No?: unknown } })
          : (n8nResult as { entry_summary?: { Line_No?: unknown } });
      const lineNo = root?.entry_summary?.Line_No;
      debugLog("[n8n response summary]", {
        hasEntrySummary: !!root?.entry_summary,
        lineNoCount: Array.isArray(lineNo) ? lineNo.length : 0,
        firstLineKey:
          Array.isArray(lineNo) &&
          lineNo[0] &&
          typeof lineNo[0] === "object" &&
          !Array.isArray(lineNo[0])
            ? Object.keys(lineNo[0] as Record<string, unknown>)[0] ?? null
            : null,
      });
      updateJob(jobId, { n8nJson: n8nResult });
      const job = getJob(jobId);
      if (job?.status === "processing") {
        setJobSuccess(jobId, n8nResult);
      }
    } catch (err) {
      const job = getJob(jobId);
      if (job?.status === "processing") {
        const message = err instanceof Error ? err.message : String(err);
        setJobFail(jobId, message);
      }
    }
  })();
  const result = await Promise.race([pipelinePromise.then(() => "done"), timeoutPromise]);
  if (result === "timeout") {
    const job = getJob(jobId);
    if (job?.status === "processing") {
      setJobFail(jobId, "Timeout waiting for OCR/n8n");
    }
  }
}
