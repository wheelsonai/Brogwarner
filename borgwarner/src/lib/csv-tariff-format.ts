/**
 * Tariff-format CSV builder.
 *
 * Produces exactly 29 columns matching the customer's "Tariff format.xlsx".
 * Used by both Process A (UI download) and Process B (Hot Folder).
 *
 * RULE: If a JSON field is empty/missing, the corresponding CSV cell is "".
 */

import Papa from "papaparse";

/* ------------------------------------------------------------------ */
/*  Column definition (exact order from customer spec)                 */
/* ------------------------------------------------------------------ */

const TARIFF_COLUMNS = [
  "Sl.no",
  "Entry Summary",
  "Entry Summary Line No",
  "Entry Summary Date",
  "Entry Date",
  "Import Date",
  "Country of Origin",
  "Exporting Country",
  "Importer No",
  "Invoice no",
  "Part no",
  "Pat Description",
  "Tariff 1",
  "Tariff Rate1",
  "Duty Amount 1",
  "Tariff 2",
  "Tariff Rate2",
  "Duty Amount 2",
  "Tariff 3",
  "Tariff Rate3",
  "Duty Amount 3",
  "Tariff 4",
  "Tariff Rate4",
  "Duty Amount 4",
  "Tariff 5",
  "Tariff Rate5",
  "Duty Amount 5",
  "Total Duty",
  "Commercial Invoice No",
] as const;

type TariffColumn = (typeof TARIFF_COLUMNS)[number];
type TariffRow = Record<TariffColumn, string>;

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

function isRecord(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

/** Safely get a string value from an object using case-insensitive key matching. */
function getField(
  source: Record<string, unknown> | null | undefined,
  ...keys: string[]
): string {
  if (!source) return "";
  const sourceKeys = Object.keys(source);
  for (const key of keys) {
    const found = sourceKeys.find(
      (k) => k.toLowerCase() === key.toLowerCase()
    );
    if (found !== undefined) {
      const val = source[found];
      if (val === null || val === undefined) return "";
      return String(val).trim();
    }
  }
  return "";
}

/** Normalize key for matching (lowercase, underscores). */
function normalizeKey(k: string): string {
  return k
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "");
}

/* ------------------------------------------------------------------ */
/*  Duty normalization                                                 */
/* ------------------------------------------------------------------ */

interface NormalizedDuty {
  hts: string;
  rate: string;
  amount: string;
}

/**
 * Normalize additional_duties from n8n JSON into a flat array.
 *
 * Supports both formats:
 *   a) Array of wrappers: [{add_dutires_01:{Additional_hts,Hts_Rate,amount,...}}, ...]
 *   b) Single object:     {Additional_hts:..., Hts_Rate:..., amount:...}
 */
function normalizeAdditionalDuties(raw: unknown): NormalizedDuty[] {
  if (!raw) return [];

  // Single object with duty fields directly
  if (isRecord(raw) && !Array.isArray(raw)) {
    const keys = Object.keys(raw);
    const hasDirectFields = keys.some(
      (k) =>
        normalizeKey(k).includes("additional_hts") ||
        normalizeKey(k).includes("hts_rate") ||
        normalizeKey(k) === "amount"
    );
    if (hasDirectFields) {
      return [extractDuty(raw)];
    }
    // It might be a wrapper like { add_dutires_01: { ... } }
    // Check if values are objects
    const innerValues = Object.values(raw).filter(isRecord);
    if (innerValues.length > 0) {
      return innerValues.map(extractDuty);
    }
    return [];
  }

  if (!Array.isArray(raw)) return [];

  const duties: NormalizedDuty[] = [];
  for (const item of raw) {
    if (!isRecord(item)) continue;

    // Check if it's a direct duty object
    const itemKeys = Object.keys(item);
    const isDirectDuty = itemKeys.some(
      (k) =>
        normalizeKey(k).includes("additional_hts") ||
        normalizeKey(k).includes("hts_rate") ||
        normalizeKey(k) === "amount"
    );

    if (isDirectDuty) {
      duties.push(extractDuty(item));
      continue;
    }

    // Wrapper format: { add_dutires_01: { ... } }
    for (const val of Object.values(item)) {
      if (isRecord(val)) {
        duties.push(extractDuty(val));
      } else if (typeof val === "string" && val.trim()) {
        // Code-only duty: { add_dutires_01: "9903.88.01" } → use as HTS
        duties.push({ hts: val.trim(), rate: "", amount: "" });
      }
    }
  }
  return duties;
}

function extractDuty(obj: Record<string, unknown>): NormalizedDuty {
  return {
    hts: getField(obj, "Additional_hts", "additional_hts"),
    rate: getField(obj, "Hts_Rate", "hts_rate"),
    amount: getField(obj, "amount", "Amount", "Additional_Duty_Amount", "additional_duty_amount"),
  };
}

/* ------------------------------------------------------------------ */
/*  Invoice matching                                                   */
/* ------------------------------------------------------------------ */

interface InvoiceLineItem {
  invoiceNumber: string;
  partNumber: string;
  description: string;
}

function extractInvoiceLineItems(invoiceData: unknown): InvoiceLineItem[] {
  if (!isRecord(invoiceData)) return [];

  const lineItemsRaw =
    invoiceData.Invoice_line_item ??
    invoiceData.invoice_line_item ??
    invoiceData.Invoice_Line_Item;

  if (!Array.isArray(lineItemsRaw)) return [];

  const items: InvoiceLineItem[] = [];
  for (const item of lineItemsRaw) {
    if (!isRecord(item)) continue;
    items.push({
      invoiceNumber: getField(
        item,
        "Invoice_invoice_number",
        "invoice_invoice_number",
        "Invoice_number"
      ),
      partNumber: getField(
        item,
        "Invoice_Part_number",
        "invoice_part_number",
        "Part_number"
      ),
      description: getField(
        item,
        "item_description",
        "Item_description",
        "description"
      ),
    });
  }
  return items;
}

/**
 * Find the commercial invoice number from invoice line items.
 * Returns the first non-empty Invoice_invoice_number found.
 */
function getCommercialInvoiceNo(invoiceItems: InvoiceLineItem[]): string {
  for (const item of invoiceItems) {
    if (item.invoiceNumber) return item.invoiceNumber;
  }
  return "";
}

/**
 * Match a line's Product_number to an invoice line item.
 * Returns matched item or null.
 */
function matchInvoiceLine(
  productNumber: string,
  invoiceItems: InvoiceLineItem[]
): InvoiceLineItem | null {
  if (!productNumber) return null;
  const normalized = normalizeKey(productNumber);

  for (const item of invoiceItems) {
    if (!item.partNumber) continue;
    if (normalizeKey(item.partNumber) === normalized) return item;
  }

  // Relaxed match: check if one contains the other
  for (const item of invoiceItems) {
    if (!item.partNumber) continue;
    const nPart = normalizeKey(item.partNumber);
    if (nPart.includes(normalized) || normalized.includes(nPart)) return item;
  }

  return null;
}

/* ------------------------------------------------------------------ */
/*  Main builder                                                       */
/* ------------------------------------------------------------------ */

/**
 * Get the root object from n8n result JSON.
 * Handles: plain object, array of one object, { data: [...] }, { body: ... }.
 */
function getRoot(resultJson: unknown): Record<string, unknown> | null {
  if (!resultJson) return null;

  if (Array.isArray(resultJson)) {
    const first = resultJson[0];
    return isRecord(first) ? first : null;
  }

  if (isRecord(resultJson)) {
    const obj = resultJson;

    if (Array.isArray(obj.data)) {
      const first = obj.data[0];
      return isRecord(first) ? first : null;
    }
    if (Array.isArray(obj.body)) {
      const first = obj.body[0];
      return isRecord(first) ? first : null;
    }
    if (isRecord(obj.body)) {
      return obj.body as Record<string, unknown>;
    }
    return obj;
  }

  return null;
}

/**
 * Extract entry lines from entry_summary.Line_No.
 *
 * Line_No is an array of wrappers:
 *   [{ "LIne_number_1": { LIne_number: "001", Product_number: "...", ... } }, ...]
 */
function extractLines(
  entrySummary: Record<string, unknown>
): Record<string, unknown>[] {
  const lineNo = entrySummary.Line_No ?? entrySummary.line_no;
  if (!Array.isArray(lineNo)) return [];

  const lines: Record<string, unknown>[] = [];
  for (const wrapper of lineNo) {
    if (!isRecord(wrapper)) continue;

    // Each wrapper has one key like "LIne_number_1" whose value is the line object
    for (const val of Object.values(wrapper)) {
      if (!isRecord(val)) continue;
      // Verify it has a line number field
      const hasLineNum = Object.keys(val).some((k) =>
        /line[_\s-]*number/i.test(k)
      );
      if (hasLineNum) {
        lines.push(val);
      }
    }
  }
  return lines;
}

/**
 * Build CSV rows in the Tariff format from n8n result JSON.
 *
 * @param resultJson  Raw n8n response (array or object)
 * @returns Array of row objects with exact column names
 */
export function buildTariffRows(resultJson: unknown): TariffRow[] {
  const root = getRoot(resultJson);
  if (!root) return [];

  // ── Entry Summary ──────────────────────────────────────────────
  const entrySummary = isRecord(root.entry_summary)
    ? root.entry_summary
    : null;
  if (!entrySummary) return [];

  const entryNumber = getField(
    entrySummary,
    "Entry Number",
    "entry_number",
    "Entry_number"
  );
  const entrySummaryDate = getField(
    entrySummary,
    "Summary date",
    "Summery date",
    "summary_date"
  );
  const entryDate = getField(
    entrySummary,
    "Entry date",
    "entry_date",
    "Entry_Date"
  );
  const importDate = getField(
    entrySummary,
    "Import date",
    "import_date",
    "Import_Date"
  );
  const countryOfOrigin = getField(
    entrySummary,
    "Country of origin",
    "county of origin",
    "country_of_origin"
  );
  const exportingCountry = getField(
    entrySummary,
    "Exporting country",
    "exporting_country",
    "Exporting_country"
  );
  const importerNo = getField(
    entrySummary,
    "Importer no",
    "importer_no",
    "Importer_no"
  );
  const invoiceNo = getField(
    entrySummary,
    "Invoice number",
    "invoice_number",
    "Invoice_number"
  );

  // ── Invoice ────────────────────────────────────────────────────
  const invoiceItems = extractInvoiceLineItems(root.invoice);
  const commercialInvoiceNo = getCommercialInvoiceNo(invoiceItems);

  // ── Lines ──────────────────────────────────────────────────────
  const lines = extractLines(entrySummary);
  if (lines.length === 0) return [];

  const rows: TariffRow[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    // Line number
    const lineNumber = getField(
      line,
      "LIne_number",
      "Line_number",
      "line_number"
    );

    // Skip line 0 (summary row)
    if (lineNumber === "0" || lineNumber === "000") continue;

    // Product number
    const productNumber = getField(
      line,
      "Product_number",
      "product_number"
    );

    // Invoice matching
    const matchedInvoice = matchInvoiceLine(productNumber, invoiceItems);
    const partNo = matchedInvoice?.partNumber || productNumber;
    const patDescription = matchedInvoice?.description || "";

    // ── Tariff/Duty columns (from additional_duties) ─────────
    const dutiesRaw =
      line.additional_duties ?? line.Additional_duties;
    const duties = normalizeAdditionalDuties(dutiesRaw);

    // Fill Tariff 1..5
    const tariffSlots: Array<{ tariff: string; rate: string; amount: string }> =
      [];
    for (let d = 0; d < 5; d++) {
      if (d < duties.length) {
        tariffSlots.push({
          tariff: duties[d].hts,
          rate: duties[d].rate,
          amount: duties[d].amount,
        });
      } else {
        tariffSlots.push({ tariff: "", rate: "", amount: "" });
      }
    }

    // Total Duty = sum of Duty Amount 1..5
    let totalDuty = 0;
    let hasAnyAmount = false;
    for (const slot of tariffSlots) {
      if (slot.amount) {
        const cleaned = slot.amount.replace(/[$,\s]/g, "");
        const num = Number(cleaned);
        if (Number.isFinite(num)) {
          totalDuty += num;
          hasAnyAmount = true;
        }
      }
    }
    const totalDutyStr = hasAnyAmount ? totalDuty.toFixed(2) : "";

    const row: TariffRow = {
      "Sl.no": String(rows.length + 1),
      "Entry Summary": entryNumber,
      "Entry Summary Line No": lineNumber,
      "Entry Summary Date": entrySummaryDate,
      "Entry Date": entryDate,
      "Import Date": importDate,
      "Country of Origin": countryOfOrigin,
      "Exporting Country": exportingCountry,
      "Importer No": importerNo,
      "Invoice no": invoiceNo,
      "Part no": partNo,
      "Pat Description": patDescription,
      "Tariff 1": tariffSlots[0].tariff,
      "Tariff Rate1": tariffSlots[0].rate,
      "Duty Amount 1": tariffSlots[0].amount,
      "Tariff 2": tariffSlots[1].tariff,
      "Tariff Rate2": tariffSlots[1].rate,
      "Duty Amount 2": tariffSlots[1].amount,
      "Tariff 3": tariffSlots[2].tariff,
      "Tariff Rate3": tariffSlots[2].rate,
      "Duty Amount 3": tariffSlots[2].amount,
      "Tariff 4": tariffSlots[3].tariff,
      "Tariff Rate4": tariffSlots[3].rate,
      "Duty Amount 4": tariffSlots[3].amount,
      "Tariff 5": tariffSlots[4].tariff,
      "Tariff Rate5": tariffSlots[4].rate,
      "Duty Amount 5": tariffSlots[4].amount,
      "Total Duty": totalDutyStr,
      "Commercial Invoice No": commercialInvoiceNo,
    };

    rows.push(row);
  }

  return rows;
}

/**
 * Build complete CSV string in Tariff format from n8n result JSON.
 */
export function buildTariffCsv(resultJson: unknown): string {
  const rows = buildTariffRows(resultJson);
  if (rows.length === 0) return "";
  return Papa.unparse(rows, { columns: [...TARIFF_COLUMNS] });
}
