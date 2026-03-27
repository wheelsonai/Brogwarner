import Papa from "papaparse";
import { normalizeN8nResult, type NormalizedN8n } from "@/lib/normalize-n8n";

interface AnyRecord {
  [key: string]: unknown;
}

function isRecord(value: unknown): value is AnyRecord {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function getRoot(resultJson: unknown): AnyRecord {
  if (Array.isArray(resultJson)) {
    const first = resultJson[0];
    if (isRecord(first)) return first;
    throw new Error("Invalid result shape: array root has no object");
  }
  if (isRecord(resultJson)) return resultJson;
  throw new Error("Invalid result shape: root must be object or array");
}

export function normalizeKey(key: string): string {
  return key
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "");
}

export function cleanNumberLike(v: unknown): unknown {
  if (typeof v !== "string") return v;
  const trimmed = v.trim();
  if (!/\d/.test(trimmed)) return trimmed;
  return trimmed.replace(/[$,]/g, "");
}

function getValueByNormalizedKey(
  source: AnyRecord,
  aliases: string[]
): unknown {
  const aliasSet = new Set(aliases.map((alias) => normalizeKey(alias)));
  for (const [key, value] of Object.entries(source)) {
    if (aliasSet.has(normalizeKey(key))) return value;
  }
  return undefined;
}

function toStringOrEmpty(value: unknown): string {
  if (value == null) return "";
  const cleaned = cleanNumberLike(value);
  return cleaned == null ? "" : String(cleaned);
}

function cleanCsvValue(value: unknown): string {
  if (value == null) return "";
  const raw = String(value).replace(/[$,]/g, "").trim();
  return raw.replace(/\s+%/g, "%");
}

function getCaseInsensitive(
  source: Record<string, unknown>,
  ...keys: string[]
): unknown {
  for (const key of keys) {
    const found = Object.keys(source).find(
      (candidate) => candidate.toLowerCase() === key.toLowerCase()
    );
    if (found) return source[found];
  }
  return undefined;
}

/** Unwrap n8n single-key wrapper (e.g. { add_dutires_01: { ... } }) before reading duty fields. */
function unwrapSingleKeyObject(x: unknown): Record<string, unknown> {
  if (!x || typeof x !== "object" || Array.isArray(x)) return {};
  const o = x as Record<string, unknown>;
  const vals = Object.values(o);
  if (
    vals.length === 1 &&
    vals[0] &&
    typeof vals[0] === "object" &&
    !Array.isArray(vals[0])
  ) {
    return vals[0] as Record<string, unknown>;
  }
  return o;
}

/** Code-only duty: single key with string value (e.g. { add_dutires_01: "9903.88.01" }) => use as Additional HTS. */
function getCodeOnlyHts(obj: unknown): string {
  if (obj == null || typeof obj !== "object" || Array.isArray(obj)) return "";
  const o = obj as Record<string, unknown>;
  const entries = Object.entries(o);
  if (entries.length !== 1) return "";
  const [, val] = entries[0];
  if (typeof val !== "string" || !val.trim()) return "";
  return val.trim();
}

function hasRealLineNumber(line: AnyRecord): boolean {
  const lineNumber = getValueByNormalizedKey(line, [
    "LIne_number",
    "Line_number",
    "line_number",
  ]);
  const text = toStringOrEmpty(lineNumber).trim();
  return text !== "" && text !== "0";
}

export function flattenEntrySummary(entrySummary: AnyRecord): AnyRecord {
  const out: AnyRecord = {};
  for (const [key, value] of Object.entries(entrySummary)) {
    if (normalizeKey(key) === "line_no") continue;
    out[normalizeKey(key)] = cleanNumberLike(value);
  }
  return out;
}

export function extractLines(entrySummary: AnyRecord): AnyRecord[] {
  const lineNoRaw = getValueByNormalizedKey(entrySummary, ["Line_No"]);
  if (!Array.isArray(lineNoRaw)) return [];

  const lines: AnyRecord[] = [];
  for (const item of lineNoRaw) {
    if (!isRecord(item)) continue;
    const firstVal = Object.values(item)[0];
    if (!isRecord(firstVal)) continue;
    if (!hasRealLineNumber(firstVal)) continue;
    lines.push(firstVal);
  }
  return lines;
}

function getEntrySummary(resultJson: unknown): AnyRecord {
  const root = getRoot(resultJson);
  const entrySummary = getValueByNormalizedKey(root, ["entry_summary"]);
  if (!isRecord(entrySummary)) throw new Error("Invalid result: missing entry_summary");
  return entrySummary;
}

function isNormalizedN8n(v: unknown): v is NormalizedN8n {
  return (
    v !== null &&
    typeof v === "object" &&
    !Array.isArray(v) &&
    "entrySummary" in v &&
    "lines" in v &&
    Array.isArray((v as NormalizedN8n).lines)
  );
}

/** Build CSV rows from n8n result JSON or from pre-normalized (enriched) result. */
export function buildAdditionalDutiesRows(resultJsonOrNormalized: unknown): AnyRecord[] {
  const normalized = isNormalizedN8n(resultJsonOrNormalized)
    ? resultJsonOrNormalized
    : normalizeN8nResult(resultJsonOrNormalized);
  if (normalized == null) throw new Error("Invalid result for CSV export");
  const entrySummary = normalized.entrySummary ?? {};
  const lines = normalized.lines;

  const rows: AnyRecord[] = [];
  for (const line of lines) {
    const lineNoValue = cleanCsvValue(
      getCaseInsensitive(line, "LIne_number", "Line_number", "line_number")
    );
    const parsedLineNo = Number.parseInt(lineNoValue, 10);
    if (Number.isFinite(parsedLineNo) && parsedLineNo === 0) continue;

    const baseRow = {
      "Entry Number": cleanCsvValue(
        getCaseInsensitive(
          entrySummary,
          "Entry Number",
          "entry_number",
          "Entry_number"
        )
      ),
      "Line Number": lineNoValue,
      "Product Number": cleanCsvValue(
        getCaseInsensitive(line, "Product_number", "Product Number")
      ),
      "Base HTS": cleanCsvValue(
        getCaseInsensitive(line, "Base_HTS", "Base HTS")
      ),
      "Base Trade Note": cleanCsvValue(
        getCaseInsensitive(line, "base_trade_note", "Base_trade_note")
      ),
      "Base Duty Rate": cleanCsvValue(
        getCaseInsensitive(line, "base_duty_rate", "Base_duty_rate")
      ),
      "Entered Value": cleanCsvValue(
        getCaseInsensitive(line, "Entered_Value", "entered_value")
      ),
      MPF: cleanCsvValue(getCaseInsensitive(line, "MPF", "mpf")),
      HMF: cleanCsvValue(getCaseInsensitive(line, "HMF", "hmf")),
      "MPF %": cleanCsvValue(
        getCaseInsensitive(line, "mpf_percentage", "MPF_percentage")
      ),
      "HMF %": cleanCsvValue(
        getCaseInsensitive(line, "hmf_percentage", "HMF_percentage")
      ),
    };

    const dutiesRaw = getValueByNormalizedKey(line, ["additional_duties"]);
    const duties = Array.isArray(dutiesRaw) ? dutiesRaw : [];

    if (duties.length === 0) {
      rows.push({
        ...baseRow,
        "Additional HTS": "",
        "Additional HTS Rate": "",
        "Additional Trade Note": "",
        "Additional Duty Amount": "",
      });
      continue;
    }

    for (const duty of duties) {
      const dutyObj0 = isRecord(duty) ? duty : {};
      const dutyObj = unwrapSingleKeyObject(dutyObj0);
      let additionalHts = cleanCsvValue(
        getValueByNormalizedKey(dutyObj, ["Additional_hts", "additional_hts"])
      );
      if (!additionalHts) additionalHts = cleanCsvValue(getCodeOnlyHts(dutyObj0));
      rows.push({
        ...baseRow,
        "Additional HTS": additionalHts,
        "Additional HTS Rate": cleanCsvValue(
          getValueByNormalizedKey(dutyObj, ["Hts_Rate", "hts_rate"])
        ),
        "Additional Trade Note": cleanCsvValue(
          getValueByNormalizedKey(dutyObj, [
            "additional_trade_note",
            "Additional_trade_note",
          ])
        ),
        "Additional Duty Amount": cleanCsvValue(
          getValueByNormalizedKey(dutyObj, [
            "amount",
            "Additional_Duty_Amount",
            "additional_duty_amount",
          ])
        ),
      });
    }
  }
  return rows;
}

export function buildInvoiceRows(resultJson: unknown): AnyRecord[] {
  const root = getRoot(resultJson);
  const entrySummary = getEntrySummary(resultJson);
  const entryFields = flattenEntrySummary(entrySummary);
  const invoiceRaw = getValueByNormalizedKey(root, ["invoice"]);
  const invoice = isRecord(invoiceRaw) ? invoiceRaw : {};
  const invoiceItemsRaw = getValueByNormalizedKey(invoice, ["Invoice_line_item"]);
  const invoiceItems = Array.isArray(invoiceItemsRaw) ? invoiceItemsRaw : [];

  return invoiceItems
    .filter(isRecord)
    .map((item) => {
      const normalizedItem: AnyRecord = {};
      for (const [key, value] of Object.entries(item)) {
        normalizedItem[normalizeKey(key)] = cleanNumberLike(value);
      }
      return {
        ...entryFields,
        ...normalizedItem,
      };
    });
}

export function buildRawMaterialSummaryRows(resultJson: unknown): AnyRecord[] {
  const root = getRoot(resultJson);
  const entrySummary = getEntrySummary(resultJson);
  const entryFields = flattenEntrySummary(entrySummary);
  const entryNumber = toStringOrEmpty(entryFields.entry_number);
  const rawMaterial = getValueByNormalizedKey(root, ["raw_material"]);
  const rawList = Array.isArray(rawMaterial) ? rawMaterial : [];

  const rows: AnyRecord[] = [];
  for (const item of rawList) {
    const obj = isRecord(item) ? item : {};
    const productKey = Object.keys(obj).find((key) =>
      key.toLowerCase().startsWith("product_number")
    );
    const productNumber = productKey ? toStringOrEmpty(obj[productKey]) : "";
    const usagesRaw = getValueByNormalizedKey(obj, ["usages"]);
    const usages = Array.isArray(usagesRaw) ? usagesRaw : [];
    const usageValues = usages.map((u) =>
      typeof u === "object" && u != null && !Array.isArray(u)
        ? JSON.stringify(u)
        : String(u ?? "")
    );
    const usageValuesJoined = usageValues.join(", ");
    const uniqueValues = Array.from(new Set(usageValues));
    const uniqueUsageValuesJoined = uniqueValues.join(", ");
    const usageTotal = usages.length;
    const matchedCount = cleanNumberLike(
      getValueByNormalizedKey(obj, ["matched_count"])
    );

    rows.push({
      entry_number: entryNumber,
      product_number: productNumber,
      matched_count: matchedCount == null ? "" : String(matchedCount),
      usage_values: usageValuesJoined,
      unique_usage_values: uniqueUsageValuesJoined,
      usage_total: usageTotal,
    });
  }
  return rows;
}

export function toCsv(rows: AnyRecord[]): string {
  return Papa.unparse(rows);
}

export function downloadCsvText(csv: string, filename: string): void {
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function sanitizeFilename(name: string): string {
  return name
    .trim()
    .replace(/[^\w.-]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "")
    .toLowerCase();
}

export function getEntryNumber(resultJson: unknown): string {
  const entrySummary = getEntrySummary(resultJson);
  const flat = flattenEntrySummary(entrySummary);
  return toStringOrEmpty(flat.entry_number);
}

export function getExportBaseName(resultJson: unknown, jobId: string): string {
  try {
    const entryNumber = getEntryNumber(resultJson);
    if (entryNumber) return `entry_${sanitizeFilename(entryNumber)}`;
  } catch {
    // Fallback handled below.
  }
  return `job_${sanitizeFilename(jobId)}`;
}
