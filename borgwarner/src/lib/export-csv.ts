import Papa from "papaparse";
import type { NormalizedN8n } from "@/lib/normalize-n8n";
import { downloadCsv as downloadCsvBlob } from "@/lib/json-to-csv";

const HEADERS = [
  "Entry Number",
  "Entry type",
  "Summary date",
  "Import date",
  "Country of origin",
  "B/L or AWB No",
  "Line Number",
  "Product Number",
  "Base HTS",
  "Base Trade Note",
  "Base Duty Rate",
  "Entered Value",
  "MPF",
  "HMF",
  "MPF %",
  "HMF %",
  "Additional HTS",
  "Additional HTS Rate",
  "Additional Trade Note",
  "Additional Duty Amount",
] as const;

type CsvHeader = (typeof HEADERS)[number];
type CsvRow = Record<CsvHeader, string>;
type CsvMode = "LINE_ONLY" | "INCLUDE_SUMMARY_FEE_ROWS";

interface CsvOptions {
  mode?: CsvMode;
}

function getCaseInsensitive(
  source: Record<string, unknown> | null | undefined,
  keys: string[]
): unknown {
  if (!source) return undefined;
  const sourceKeys = Object.keys(source);
  for (const key of keys) {
    const found = sourceKeys.find((candidate) => candidate.toLowerCase() === key.toLowerCase());
    if (found) return source[found];
  }
  return undefined;
}

function normalizeText(value: unknown): string {
  if (value == null) return "";
  return String(value).trim();
}

function normalizeNumeric(value: unknown): string {
  if (value == null) return "";
  if (typeof value === "number") return value.toFixed(2);
  const cleaned = String(value).replace(/[$,\s]/g, "").trim();
  if (!cleaned) return "";
  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed)) return cleaned;
  return parsed.toFixed(2);
}

function normalizePercent(value: unknown): string {
  const base = normalizeText(value).replace(/\s+%/g, "%").replace(/[$,]/g, "");
  if (!base) return "";
  if (/free/i.test(base)) return "Free";
  if (base.endsWith("%")) {
    const numeric = Number(base.slice(0, -1));
    return Number.isFinite(numeric) ? `${numeric.toFixed(2)}%` : base;
  }
  const numeric = Number(base);
  return Number.isFinite(numeric) ? `${numeric.toFixed(2)}%` : `${base}%`;
}

function normalizeRate(value: unknown): string {
  const base = normalizeText(value).replace(/\s+%/g, "%").replace(/[$,]/g, "");
  if (!base) return "";
  if (/^free$/i.test(base)) return "Free";
  if (base.endsWith("%")) return normalizePercent(base);
  const numeric = Number(base);
  return Number.isFinite(numeric) ? `${numeric.toFixed(2)}%` : base;
}

function parseLineNumber(value: unknown): number {
  const txt = normalizeText(value);
  const parsed = Number.parseInt(txt, 10);
  return Number.isFinite(parsed) ? parsed : Number.NaN;
}

function getEntrySummaryField(
  entrySummary: Record<string, unknown> | null,
  key: "entryNumber" | "entryType" | "summaryDate" | "importDate" | "countryOfOrigin" | "blOrAwbNo"
): string {
  const map: Record<typeof key, string[]> = {
    entryNumber: ["Entry Number", "entry_number", "Entry_number"],
    entryType: ["Entry type", "entry_type", "Entry_Type"],
    summaryDate: ["Summary date", "Summery date", "summary_date"],
    importDate: ["Import date", "import_date", "Import_Date"],
    countryOfOrigin: ["Country of origin", "county of origin", "country_of_origin"],
    blOrAwbNo: ["B/L or AWB No", "bl_awb_no", "BL_or_AWB_No"],
  };
  return normalizeText(getCaseInsensitive(entrySummary, map[key]));
}

function emptyDutyColumns(row: Omit<CsvRow, "Additional HTS" | "Additional HTS Rate" | "Additional Trade Note" | "Additional Duty Amount">): CsvRow {
  return {
    ...row,
    "Additional HTS": "",
    "Additional HTS Rate": "",
    "Additional Trade Note": "",
    "Additional Duty Amount": "",
  };
}

export function n8nToCsvRows(
  normalized: NormalizedN8n,
  options: CsvOptions = {}
): CsvRow[] {
  const mode: CsvMode = options.mode ?? "LINE_ONLY";
  const entrySummary = normalized.entrySummary ?? null;
  const lines = Array.isArray(normalized.lines) ? normalized.lines : [];

  const rowsWithSortKey: Array<{ lineNumber: number; row: CsvRow }> = [];

  for (const line of lines) {
    const lineObj = line as Record<string, unknown>;
    const lineNumberRaw = getCaseInsensitive(lineObj, ["LIne_number", "Line_number", "line_number"]);
    const lineNumber = parseLineNumber(lineNumberRaw);

    if (!Number.isFinite(lineNumber)) {
      if (mode === "LINE_ONLY") continue;
    } else if (lineNumber === 0) {
      continue;
    }

    const baseRow = {
      "Entry Number": getEntrySummaryField(entrySummary, "entryNumber"),
      "Entry type": getEntrySummaryField(entrySummary, "entryType"),
      "Summary date": getEntrySummaryField(entrySummary, "summaryDate"),
      "Import date": getEntrySummaryField(entrySummary, "importDate"),
      "Country of origin": getEntrySummaryField(entrySummary, "countryOfOrigin"),
      "B/L or AWB No": getEntrySummaryField(entrySummary, "blOrAwbNo"),
      "Line Number": normalizeText(lineNumberRaw),
      "Product Number": normalizeText(getCaseInsensitive(lineObj, ["Product_number", "product_number"])),
      "Base HTS": normalizeText(getCaseInsensitive(lineObj, ["Base_HTS", "base_hts"])),
      "Base Trade Note": normalizeText(getCaseInsensitive(lineObj, ["base_trade_note", "Base_trade_note"])),
      "Base Duty Rate": normalizeRate(getCaseInsensitive(lineObj, ["base_duty_rate", "Base_duty_rate"])),
      "Entered Value": normalizeNumeric(getCaseInsensitive(lineObj, ["Entered_Value", "entered_value"])),
      MPF: normalizeNumeric(getCaseInsensitive(lineObj, ["MPF", "mpf"])),
      HMF: normalizeNumeric(getCaseInsensitive(lineObj, ["HMF", "hmf"])),
      "MPF %": normalizePercent(getCaseInsensitive(lineObj, ["mpf_percentage", "MPF_percentage"])),
      "HMF %": normalizePercent(getCaseInsensitive(lineObj, ["hmf_percentage", "HMF_percentage"])),
    };

    const additionalDuties = Array.isArray(lineObj.additional_duties)
      ? lineObj.additional_duties
      : [];

    if (additionalDuties.length === 0) {
      rowsWithSortKey.push({
        lineNumber: Number.isFinite(lineNumber) ? lineNumber : Number.MAX_SAFE_INTEGER,
        row: emptyDutyColumns(baseRow),
      });
      continue;
    }

    for (const duty of additionalDuties) {
      const dutyObj =
        duty && typeof duty === "object" && !Array.isArray(duty)
          ? (duty as Record<string, unknown>)
          : {};
      rowsWithSortKey.push({
        lineNumber: Number.isFinite(lineNumber) ? lineNumber : Number.MAX_SAFE_INTEGER,
        row: {
          ...baseRow,
          "Additional HTS": normalizeText(
            getCaseInsensitive(dutyObj, ["Additional_hts", "additional_hts"])
          ),
          "Additional HTS Rate": normalizeRate(
            getCaseInsensitive(dutyObj, ["Hts_Rate", "hts_rate"])
          ),
          "Additional Trade Note": normalizeText(
            getCaseInsensitive(dutyObj, [
              "additional_trade_note",
              "Additional_trade_note",
            ])
          ),
          "Additional Duty Amount": normalizeNumeric(
            getCaseInsensitive(dutyObj, [
              "amount",
              "Additional_Duty_Amount",
              "additional_duty_amount",
            ])
          ),
        },
      });
    }
  }

  rowsWithSortKey.sort((a, b) => a.lineNumber - b.lineNumber);
  return rowsWithSortKey.map((item) => item.row);
}

export function n8nToCsv(
  normalized: NormalizedN8n,
  options: CsvOptions = {}
): string {
  const rows = n8nToCsvRows(normalized, options);
  return Papa.unparse(rows, { columns: [...HEADERS] });
}

function sanitizeFilename(name: string): string {
  return name.replace(/[/\\\s]+/g, "_").replace(/^_|_$/g, "") || "export";
}

export function downloadN8nCsv(
  normalized: NormalizedN8n,
  jobId: string,
  options: CsvOptions = {}
): string {
  const csv = n8nToCsv(normalized, {
    mode: options.mode ?? "LINE_ONLY",
  });
  const entryNumber = getEntrySummaryField(normalized.entrySummary ?? null, "entryNumber");
  const filename = entryNumber
    ? `entry_${sanitizeFilename(entryNumber)}.csv`
    : `job_${jobId}.csv`;
  downloadCsvBlob(csv, filename);
  return filename;
}
