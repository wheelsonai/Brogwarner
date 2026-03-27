/**
 * Shared pipeline service – reusable by both Process A (UI) and Process B (Hot Folder).
 *
 * Orchestrates:  File Buffer  →  Document AI OCR  →  n8n webhook  →  CSV string
 *
 * Has ZERO dependency on the in-memory jobMap so it can run in any Node.js process.
 */

import { processWithDocumentAi } from "@/lib/document-ai";
import { sendToN8n } from "@/lib/n8n-webhook";
import { buildTariffCsv } from "@/lib/csv-tariff-format";
import Papa from "papaparse";

/* ------------------------------------------------------------------ */
/*  Proto helpers (copied from process-job.ts to keep DRY at runtime) */
/* ------------------------------------------------------------------ */

function toSnakeCase(s: string): string {
  return s.replace(/[A-Z]/g, (c) => "_" + c.toLowerCase());
}

function entityOutputKey(key: string): string {
  return key === "type" ? "type_" : toSnakeCase(key);
}

function isDefaultValue(key: string, value: unknown): boolean {
  if (value === null || value === undefined || value === "") return true;
  const k = key.toLowerCase();
  if (k === "confidence" && value === 0) return true;
  if (k === "redacted" && value === false) return true;
  if (
    (k === "layout_type" || k === "layouttype") &&
    value === "LAYOUT_TYPE_UNSPECIFIED"
  )
    return true;
  if (k === "method" && value === "METHOD_UNSPECIFIED") return true;
  return false;
}

function documentToDictLikePython(obj: unknown): unknown {
  if (obj === null || typeof obj !== "object") return obj;
  if (Array.isArray(obj)) {
    const arr = obj
      .map(documentToDictLikePython)
      .filter((v) => v !== undefined);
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

/* ------------------------------------------------------------------ */
/*  Public interface                                                   */
/* ------------------------------------------------------------------ */

export interface PipelineResult {
  /** CSV string in the Tariff format (used by Process A UI download). */
  csv: string;
  /**
   * Flat row objects from n8n response (used by Process B append-to-master-CSV).
   * N8N now returns an array of flat row objects, each representing one CSV row.
   */
  rows: Record<string, string>[];
  /** Raw JSON returned by n8n. */
  n8nResult: unknown;
  /** The envelope that was POSTed to n8n (needed for enrichment). */
  n8nPayload: unknown;
}

/**
 * Run the full pipeline for a single document.
 *
 * @param fileName  Original filename (e.g. "invoice_01.pdf")
 * @param fileBuffer  Raw file bytes
 * @param mimeType  Defaults to "application/pdf"
 * @returns  CSV string + raw n8n result
 */
export async function processDocument(
  fileName: string,
  fileBuffer: Buffer,
  mimeType = "application/pdf"
): Promise<PipelineResult> {
  /* 1. OCR --------------------------------------------------------- */
  const ocr = await processWithDocumentAi(fileBuffer, mimeType);

  /* 2. Build n8n envelope (identical to process-job.ts) ------------- */
  const docObj =
    ocr && typeof ocr === "object" ? (ocr as Record<string, unknown>) : {};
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
  const entities = rawEntities
    .map((e) => documentToDictLikePython(e))
    .filter((e) => e !== undefined);

  const documentai_document = {
    uri: typeof docObj.uri === "string" ? docObj.uri : "",
    mime_type:
      typeof docObj.mime_type === "string"
        ? docObj.mime_type
        : typeof docObj.mimeType === "string"
          ? docObj.mimeType
          : "application/pdf",
    entities,
  };

  const payload = {
    file_name: fileName,
    file_id: `hotfolder_${Date.now()}`,
    processed_at,
    ocr_text,
    documentai_document,
  };

  /* 3. Send to n8n ------------------------------------------------- */
  const n8nResult = await sendToN8n(payload);

  // ── Debug: log raw n8n response shape ──
  console.log(`[pipeline] n8nResult type: ${typeof n8nResult}, isArray: ${Array.isArray(n8nResult)}`);
  if (Array.isArray(n8nResult)) {
    console.log(`[pipeline] n8nResult.length: ${n8nResult.length}`);
    if (n8nResult.length > 0) {
      const first = n8nResult[0];
      console.log(`[pipeline] first item type: ${typeof first}`);
      if (first && typeof first === "object") {
        console.log(`[pipeline] first item keys: ${Object.keys(first as Record<string, unknown>).join(", ")}`);
        if ("json" in (first as Record<string, unknown>)) {
          const json = (first as Record<string, unknown>).json;
          console.log(`[pipeline] first.json type: ${typeof json}, isArray: ${Array.isArray(json)}`);
          if (json && typeof json === "object" && !Array.isArray(json)) {
            console.log(`[pipeline] first.json keys: ${Object.keys(json as Record<string, unknown>).join(", ")}`);
          }
          if (Array.isArray(json)) {
            console.log(`[pipeline] first.json.length: ${json.length}`);
            if (json.length > 0 && typeof json[0] === "object") {
              console.log(`[pipeline] first.json[0] keys: ${Object.keys(json[0] as Record<string, unknown>).join(", ")}`);
            }
          }
        }
      }
    }
  } else if (n8nResult && typeof n8nResult === "object") {
    console.log(`[pipeline] n8nResult keys: ${Object.keys(n8nResult as Record<string, unknown>).join(", ")}`);
  }

  /* 4. Extract flat rows from n8n response -------------------------- */
  //    n8n now returns [{json: [...rows]}] or [...rows] directly.
  const rows = extractFlatRows(n8nResult);

  // ── Debug: log extracted rows ──
  console.log(`[pipeline] extractFlatRows returned ${rows.length} rows`);
  if (rows.length > 0) {
    console.log(`[pipeline] row[0] keys: ${Object.keys(rows[0]).join(", ")}`);
    console.log(`[pipeline] row[0] sample values:`, JSON.stringify(rows[0]).substring(0, 500));
  }

  /* 5. Build CSV in Tariff format (for Process A UI download) ------- */
  //    If n8n returned flat rows, build CSV from them;
  //    otherwise fall back to buildTariffCsv for legacy format.
  let csv: string;
  if (rows.length > 0) {
    csv = Papa.unparse(rows);
  } else {
    csv = buildTariffCsv(n8nResult);
  }

  return { csv, rows, n8nResult, n8nPayload: payload };
}

/**
 * Extract flat row objects from n8n response.
 *
 * n8n may return:
 *   - [{json: [...rows]}]        (standard n8n wrapper)
 *   - [{json: {rows: [...]}}]    (alternative wrapper)
 *   - [...row objects]           (direct array)
 *   - {rows: [...]}              (object with rows key)
 */
function extractFlatRows(n8nResult: unknown): Record<string, string>[] {
  const coerce = (v: unknown): string =>
    v === null || v === undefined ? "" : String(v);

  const toStringRecord = (obj: Record<string, unknown>): Record<string, string> => {
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(obj)) {
      out[k] = coerce(v);
    }
    return out;
  };

  const isPlainRow = (v: unknown): v is Record<string, unknown> =>
    v !== null && typeof v === "object" && !Array.isArray(v);

  // Direct array of row objects
  if (Array.isArray(n8nResult)) {
    // [{json: [...]}} — standard n8n wrapper
    if (
      n8nResult.length === 1 &&
      isPlainRow(n8nResult[0]) &&
      "json" in n8nResult[0]
    ) {
      const inner = (n8nResult[0] as Record<string, unknown>).json;
      if (Array.isArray(inner)) {
        return inner.filter(isPlainRow).map(toStringRecord);
      }
    }

    // Array of {json: {col1: val1, ...}} — multiple n8n items
    if (
      n8nResult.length > 0 &&
      n8nResult.every(
        (item) => isPlainRow(item) && "json" in item
      )
    ) {
      return n8nResult
        .map((item) => (item as Record<string, unknown>).json)
        .filter(isPlainRow)
        .map(toStringRecord);
    }

    // Plain array of row objects (no wrapper)
    if (n8nResult.every(isPlainRow)) {
      return n8nResult.map(toStringRecord);
    }
  }

  // Object with a rows key
  if (isPlainRow(n8nResult) && Array.isArray((n8nResult as Record<string, unknown>).rows)) {
    return ((n8nResult as Record<string, unknown>).rows as unknown[])
      .filter(isPlainRow)
      .map(toStringRecord);
  }

  return [];
}
