/**
 * Derive additional_duties from documentai_document.entities and merge into
 * normalized lines so UI and CSV show fee rows (HMF, MPF, etc.) when n8n
 * does not return them.
 */

import type { NormalizedN8n } from "@/lib/normalize-n8n";
import { normalizeN8nResult } from "@/lib/normalize-n8n";

function isRecord(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

function getType(e: Record<string, unknown>): string {
  const t = e.type_ ?? e.type;
  return typeof t === "string" ? t : "";
}

function getMention(e: Record<string, unknown>): string {
  const m = e.mention_text ?? e.mentionText;
  return typeof m === "string" ? m : "";
}

function normalizeKey(k: string): string {
  return k.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_");
}

/** One additional duty row: Add'l HTS, Rate, Trade note, Amount */
interface AdditionalDutyRow {
  Additional_hts: string;
  Hts_Rate: string;
  additional_trade_note: string;
  amount: string;
}

/**
 * From a Line_No entity's properties, build additional_duties rows.
 * Document AI gives: HMF (amount), MPF (amount), hmf_percentage (rate), mpf_percentage (rate),
 * base_trade_note ("501 HARBOR MAINTENANCE FEE (HMF)", "499 MERCHANDISE PROCESSING FEE (MPF)").
 */
function buildAdditionalDutiesFromProperties(
  properties: Array<Record<string, unknown>>
): AdditionalDutyRow[] {
  const rows: AdditionalDutyRow[] = [];
  let tradeNoteHmf = "";
  let tradeNoteMpf = "";
  let rateHmf = "";
  let rateMpf = "";
  let amountHmf = "";
  let amountMpf = "";

  for (const p of properties) {
    const type = getType(p);
    const mention = getMention(p);
    const n = normalizeKey(type);

    if (n.includes("line_number")) {
      continue;
    }
    if (n.includes("base_trade_note") || type === "base_trade_note") {
      if (/501|HARBOR|HMF/i.test(mention)) tradeNoteHmf = mention;
      else if (/499|MERCHANDISE|MPF/i.test(mention)) tradeNoteMpf = mention;
      continue;
    }
    if (n === "hmf_percentage") {
      rateHmf = mention;
      continue;
    }
    if (n === "mpf_percentage") {
      rateMpf = mention;
      continue;
    }
    if (type === "HMF" || n === "hmf") {
      amountHmf = mention;
      continue;
    }
    if (type === "MPF" || n === "mpf") {
      amountMpf = mention;
      continue;
    }
  }

  if (tradeNoteHmf || rateHmf || amountHmf) {
    rows.push({
      Additional_hts: "",
      Hts_Rate: rateHmf,
      additional_trade_note: tradeNoteHmf || "501 HARBOR MAINTENANCE FEE (HMF)",
      amount: amountHmf,
    });
  }
  if (tradeNoteMpf || rateMpf || amountMpf) {
    rows.push({
      Additional_hts: "",
      Hts_Rate: rateMpf,
      additional_trade_note: tradeNoteMpf || "499 MERCHANDISE PROCESSING FEE (MPF)",
      amount: amountMpf,
    });
  }

  return rows;
}

/**
 * Extract line number from a line object (normalized or raw).
 */
function getLineNumberFromLine(line: Record<string, unknown>): string {
  const keys = Object.keys(line);
  for (const key of ["LIne_number", "Line_number", "line_number"]) {
    const found = keys.find((k) => normalizeKey(k) === normalizeKey(key));
    if (found != null) {
      const v = line[found];
      if (v !== undefined && v !== null) return String(v).trim();
    }
  }
  return "";
}

/** Recursively collect all entities with type_ Line_No from the entity tree (including nested properties). */
function collectLineNoEntities(entities: unknown[], out: Record<string, unknown>[]): void {
  for (const e of entities) {
    if (!isRecord(e)) continue;
    const type = getType(e);
    if (normalizeKey(type) === "line_no") {
      out.push(e);
    }
    const props = Array.isArray(e.properties) ? e.properties : [];
    if (props.length > 0) collectLineNoEntities(props, out);
  }
}

/**
 * Build map: line number (e.g. "001") -> additional_duties array
 * by scanning documentai_document.entities for Line_No entities and their properties.
 */
function deriveAdditionalDutiesByLine(entities: unknown[]): Map<string, AdditionalDutyRow[]> {
  const map = new Map<string, AdditionalDutyRow[]>();
  const lineNoList: Record<string, unknown>[] = [];
  collectLineNoEntities(entities, lineNoList);

  const lineNoEntities: Array<{ lineNum: string; duties: AdditionalDutyRow[] }> = [];

  for (const e of lineNoList) {
    const props = Array.isArray(e.properties) ? e.properties : [];
    const propRecords = props.filter(isRecord);

    let lineNum = "";
    for (const p of propRecords) {
      const pt = getType(p);
      if (normalizeKey(pt).includes("line") && normalizeKey(pt).includes("number")) {
        lineNum = getMention(p);
        break;
      }
    }

    const duties = buildAdditionalDutiesFromProperties(propRecords);
    if (duties.length > 0) {
      lineNoEntities.push({
        lineNum: lineNum.trim() || String(lineNoEntities.length + 1).padStart(3, "0"),
        duties,
      });
    }
  }

  lineNoEntities.forEach(({ lineNum, duties }, index) => {
    const key = lineNum || String(index + 1).padStart(3, "0");
    map.set(key, [...duties]);
  });

  return map;
}

/**
 * Enrich normalized result: attach additional_duties to each line using
 * documentai_document.entities from the payload we sent to n8n.
 */
export function enrichNormalizedWithPayload(
  resultJson: unknown,
  n8nPayload: unknown
): NormalizedN8n | null {
  const normalized = normalizeN8nResult(resultJson);
  if (!normalized) return null;

  if (!isRecord(n8nPayload)) return normalized;
  const doc = n8nPayload.documentai_document;
  if (!isRecord(doc)) return normalized;
  const entities = Array.isArray(doc.entities) ? doc.entities : [];
  if (entities.length === 0) return normalized;

  const dutiesByLine = deriveAdditionalDutiesByLine(entities);

  const enrichedLines = normalized.lines.map((line) => {
    const existing = line.additional_duties;
    if (Array.isArray(existing) && existing.length > 0) {
      return line;
    }
    const lineNum = getLineNumberFromLine(line);
    const key = lineNum || String(normalized.lines.indexOf(line) + 1).padStart(3, "0");
    const derived =
      dutiesByLine.get(key) ??
      dutiesByLine.get(key.padStart(3, "0")) ??
      dutiesByLine.get(String(Number(key))) ??
      [];
    if (derived.length === 0) return line;
    return {
      ...line,
      additional_duties: derived,
    };
  });

  return {
    ...normalized,
    lines: enrichedLines,
  };
}
