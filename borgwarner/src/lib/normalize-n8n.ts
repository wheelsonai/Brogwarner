import { debugLog } from "@/lib/debug-log";

export type NormalizedN8n = {
  entrySummary: Record<string, unknown> | null;
  lines: Array<Record<string, unknown>>;
  invoice?: unknown;
  rawMaterial?: unknown;
};

function getRoot(resultJson: unknown): Record<string, unknown> | null {
  if (!resultJson) return null;

  if (Array.isArray(resultJson)) {
    const first = resultJson[0];
    return first && typeof first === "object" && !Array.isArray(first)
      ? (first as Record<string, unknown>)
      : null;
  }

  if (typeof resultJson === "object" && resultJson !== null) {
    const obj = resultJson as Record<string, unknown>;

    if (Array.isArray(obj.data)) {
      const first = obj.data[0];
      return first && typeof first === "object" && !Array.isArray(first)
        ? (first as Record<string, unknown>)
        : null;
    }

    if (Array.isArray(obj.body)) {
      const first = obj.body[0];
      return first && typeof first === "object" && !Array.isArray(first)
        ? (first as Record<string, unknown>)
        : null;
    }

    if (typeof obj.body === "object" && obj.body !== null && !Array.isArray(obj.body)) {
      return obj.body as Record<string, unknown>;
    }

    return obj;
  }

  return null;
}

function hasLineNumberKey(obj: Record<string, unknown>): boolean {
  return Object.keys(obj).some((k) => /line[_\s-]*number/i.test(k));
}

export function normalizeN8nResult(resultJson: unknown): NormalizedN8n | null {
  const root = getRoot(resultJson);
  if (!root || typeof root !== "object") return null;

  debugLog("normalize root keys:", Object.keys(root || {}));

  const entrySummary =
    root.entry_summary && typeof root.entry_summary === "object" && !Array.isArray(root.entry_summary)
      ? (root.entry_summary as Record<string, unknown>)
      : null;

  const lines: Array<Record<string, unknown>> = [];
  const lineNo = entrySummary?.Line_No;
  if (Array.isArray(lineNo)) {
    for (const item of lineNo) {
      if (typeof item === "object" && item !== null && !Array.isArray(item)) {
        const inner = Object.values(item)[0];
        if (
          inner &&
          typeof inner === "object" &&
          !Array.isArray(inner) &&
          hasLineNumberKey(inner as Record<string, unknown>)
        ) {
          lines.push(inner as Record<string, unknown>);
        }
      }
    }
  }

  debugLog("normalize entry_summary exists:", !!root?.entry_summary);
  debugLog("normalize lines count:", lines.length);

  return {
    entrySummary,
    lines,
    invoice: root.invoice,
    rawMaterial: root.raw_material,
  };
}
