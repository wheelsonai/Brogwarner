/**
 * Server-only: builds the exact JSON payload shape sent to n8n (Brogwarner golden shape).
 * Top-level: array with one object containing entry_summary, invoice, raw_material.
 */

interface GenericRecord {
  [key: string]: unknown;
}

function isRecord(value: unknown): value is GenericRecord {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function getEntities(ocrJson: unknown): GenericRecord[] {
  const root = isRecord(ocrJson) ? ocrJson : {};
  const doc = isRecord(root.document) ? root.document : root;
  const raw = Array.isArray(doc.entities) ? doc.entities : [];
  return raw.filter(isRecord);
}

function getType(entity: GenericRecord): string {
  const t = entity.type ?? entity.type_;
  return typeof t === "string" ? t : "";
}

function getMentionText(entity: GenericRecord): string {
  const v = entity.mentionText ?? entity.mention_text;
  if (typeof v === "string") return v;
  return "";
}

/**
 * Recursively flatten an entity: type_ -> mention_text, nested properties become nested object.
 * Used to build key-value structures from Document AI entities.
 */
function processEntity(entity: GenericRecord): Record<string, unknown> {
  const type = getType(entity);
  const text = getMentionText(entity);
  const rawProps = Array.isArray(entity.properties) ? entity.properties : [];
  const props = rawProps.filter(isRecord);

  if (props.length === 0) {
    return type ? { [type]: text } : {};
  }

  const out: Record<string, unknown> = {};
  if (type && text) out[type] = text;
  for (const p of props) {
    const key = getType(p);
    if (!key) continue;
    const inner = processEntity(p);
    if (Object.keys(inner).length === 1 && inner[key] !== undefined) {
      out[key] = inner[key];
    } else if (Object.keys(inner).length > 0) {
      out[key] = inner;
    }
  }
  return out;
}

const LINE_ITEM_KEYS = [
  "Base_HTS",
  "Entered_Value",
  "LIne_number",
  "MPF",
  "Product_number",
  "additional_duties",
  "base_duty_rate",
  "base_trade_note",
  "mpf_percentage",
  "hmf_percentage",
  "HMF",
  "base_duty_amount",
] as const;

const ENTRY_SUMMARY_LINE_NO = "Line_No";
const INVOICE_LINE_ITEM_KEY = "Invoice_line_item";

function normalizeKeyForMatch(k: string): string {
  return k.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_");
}

function looksLikeLineItem(obj: Record<string, unknown>): boolean {
  const keys = Object.keys(obj).map(normalizeKeyForMatch);
  return (
    keys.some((k) => k.includes("line") && (k.includes("number") || k.includes("no"))) ||
    keys.some((k) => k.includes("base_hts") || k.includes("entered_value"))
  );
}

function looksLikeEntrySummaryField(type: string): boolean {
  const n = normalizeKeyForMatch(type);
  return (
    n.includes("entry") ||
    n.includes("country") ||
    n.includes("date") ||
    n.includes("summary") ||
    n === "line_no"
  );
}

function mapToExactLineItemShape(obj: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const normalizedToOriginal: Record<string, string> = {};
  for (const k of Object.keys(obj)) {
    normalizedToOriginal[normalizeKeyForMatch(k)] = k;
  }
  for (const exact of LINE_ITEM_KEYS) {
    const n = normalizeKeyForMatch(exact);
    const srcKey = normalizedToOriginal[n];
    if (srcKey !== undefined && obj[srcKey] !== undefined) {
      out[exact] = obj[srcKey];
    }
  }
  const addDuties = obj.additional_duties ?? (obj as GenericRecord).additional_duties;
  if (Array.isArray(addDuties)) {
    out.additional_duties = addDuties.map((d) => {
      if (!isRecord(d)) return d;
      return {
        Additional_hts: d.Additional_hts ?? d.additional_hts,
        Hts_Rate: d.Hts_Rate ?? d.hts_rate,
        additional_trade_note: d.additional_trade_note ?? d.additional_trade_note,
        amount: d.amount,
      };
    });
  }
  return out;
}

/**
 * Build the exact n8n payload: array of one object with entry_summary, invoice, raw_material.
 * Golden shape: [{ entry_summary, invoice: { Invoice_line_item: [...] }, raw_material: [] }]
 */
export function buildN8nPayloadFromOcr(ocrJson: unknown): unknown[] {
  const entities = getEntities(ocrJson);
  const entrySummary: Record<string, unknown> = {};
  const lineNoArray: Record<string, unknown>[] = [];
  const invoiceLineItems: unknown[] = [];
  let lineIndex = 0;

  for (const entity of entities) {
    const type = getType(entity);
    const processed = processEntity(entity) as Record<string, unknown>;

    if (
      normalizeKeyForMatch(type).includes("invoice_line_item") ||
      type === INVOICE_LINE_ITEM_KEY
    ) {
      const mapped = mapToExactLineItemShape(processed);
      if (Object.keys(mapped).length > 0) invoiceLineItems.push(mapped);
      continue;
    }

    if (looksLikeLineItem(processed)) {
      lineIndex += 1;
      const lineKey = `LIne_number_${lineIndex}`;
      const mapped = mapToExactLineItemShape(processed);
      lineNoArray.push({ [lineKey]: mapped });
      continue;
    }

    if (type && type !== ENTRY_SUMMARY_LINE_NO) {
      const value = processed[type] ?? getMentionText(entity);
      entrySummary[type] = value;
    }
  }

  if (lineNoArray.length > 0) {
    entrySummary[ENTRY_SUMMARY_LINE_NO] = lineNoArray;
  }

  const invoice = { [INVOICE_LINE_ITEM_KEY]: invoiceLineItems };
  const raw_material: unknown[] = [];

  return [
    {
      entry_summary: entrySummary,
      invoice,
      raw_material,
    },
  ];
}
