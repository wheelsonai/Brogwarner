import Papa from "papaparse";

function flattenObject(
  obj: unknown,
  prefix = ""
): Record<string, string | number | boolean> {
  if (obj === null || obj === undefined) {
    return prefix ? { [prefix]: "" } : {};
  }
  if (typeof obj !== "object") {
    return prefix ? { [prefix]: obj as string | number | boolean } : {};
  }
  if (Array.isArray(obj)) {
    const rows: Record<string, string | number | boolean>[] = [];
    obj.forEach((item, i) => {
      const flat = flattenObject(item, prefix ? `${prefix}.${i}` : String(i));
      if (Object.keys(flat).length) rows.push(flat);
    });
    return rows.length ? Object.assign({}, ...rows) : {};
  }
  const out: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(obj)) {
    const nextPrefix = prefix ? `${prefix}.${key}` : key;
    const flat = flattenObject(value, nextPrefix);
    Object.assign(out, flat);
  }
  return out;
}

function extractRows(data: unknown): Record<string, string | number | boolean>[] {
  if (Array.isArray(data)) {
    return data.map((item) => flattenObject(item));
  }
  if (typeof data === "object" && data !== null) {
    const flat = flattenObject(data);
    return Object.keys(flat).length ? [flat] : [];
  }
  return [{ value: String(data) }];
}

export function jsonToCsv(data: unknown): string {
  const rows = extractRows(data);
  if (rows.length === 0) return "";
  return Papa.unparse(rows);
}

export function downloadCsv(csv: string, filename: string): void {
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
