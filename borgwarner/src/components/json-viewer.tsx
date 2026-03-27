"use client";

import { cn } from "@/lib/utils";

interface JsonViewerProps {
  data: unknown;
  className?: string;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isArrayOfObjects(value: unknown): value is Record<string, unknown>[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every((item) => isPlainObject(item))
  );
}

function getUnionKeys(rows: Record<string, unknown>[]): string[] {
  const set = new Set<string>();
  for (const row of rows) {
    for (const key of Object.keys(row)) set.add(key);
  }
  return Array.from(set).sort();
}

function JsonArrayTable({
  rows,
  depth = 0,
}: {
  rows: Record<string, unknown>[];
  depth?: number;
}) {
  const columns = getUnionKeys(rows);
  const displayRows = rows.slice(0, 100);
  return (
    <div
      className={cn(
        "rounded-md border border-border bg-card/50 overflow-hidden overflow-x-auto",
        depth > 0 && "mt-1"
      )}
    >
      <table className="w-full text-sm border-collapse">
        <thead>
          <tr className="border-b border-border bg-muted/50">
            {columns.map((col) => (
              <th
                key={col}
                className="px-3 py-2 text-left font-medium text-foreground whitespace-nowrap"
              >
                {col}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="text-foreground">
          {displayRows.map((row, i) => (
            <tr
              key={i}
              className="border-b border-border last:border-b-0 hover:bg-muted/30"
            >
              {columns.map((col) => (
                <td key={col} className="px-3 py-1.5 align-top break-words max-w-[200px]">
                  <JsonValue value={row[col]} depth={depth + 1} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length > 100 && (
        <div className="px-3 py-2 text-muted-foreground text-xs border-t border-border">
          ... +{rows.length - 100} more rows
        </div>
      )}
    </div>
  );
}

function JsonValue({
  value,
  depth = 0,
}: {
  value: unknown;
  depth?: number;
}) {
  if (value === null) {
    return <span className="text-muted-foreground">null</span>;
  }
  if (value === undefined) {
    return <span className="text-muted-foreground">—</span>;
  }
  if (typeof value === "boolean") {
    return (
      <span className="text-foreground">
        {value ? "true" : "false"}
      </span>
    );
  }
  if (typeof value === "number") {
    return <span className="text-foreground">{String(value)}</span>;
  }
  if (typeof value === "string") {
    return (
      <span className="text-foreground break-all">&quot;{value}&quot;</span>
    );
  }
  if (isArrayOfObjects(value)) {
    return <JsonArrayTable rows={value} depth={depth} />;
  }
  if (Array.isArray(value)) {
    return (
      <div className="mt-1 space-y-1 pl-4 border-l-2 border-border">
        <span className="text-muted-foreground text-sm">
          [{value.length} items]
        </span>
        {value.slice(0, 20).map((item, i) => (
          <div key={i} className="flex gap-2">
            <span className="text-muted-foreground shrink-0">{i}:</span>
            {isPlainObject(item) ? (
              <JsonObject data={item} depth={depth + 1} />
            ) : (
              <JsonValue value={item} depth={depth + 1} />
            )}
          </div>
        ))}
        {value.length > 20 && (
          <span className="text-muted-foreground text-sm">
            ... +{value.length - 20} more
          </span>
        )}
      </div>
    );
  }
  if (isPlainObject(value)) {
    return <JsonObject data={value} depth={depth} />;
  }
  return (
    <span className="text-muted-foreground">
      {String(value)}
    </span>
  );
}

function JsonObject({
  data,
  depth = 0,
}: {
  data: Record<string, unknown>;
  depth?: number;
}) {
  const entries = Object.entries(data);
  return (
    <div
      className={cn(
        "rounded-md border border-border bg-card/50 overflow-hidden",
        depth > 0 && "mt-1"
      )}
    >
      {entries.map(([key, val]) => (
        <div
          key={key}
          className="flex gap-2 py-1.5 px-3 border-b border-border last:border-b-0 text-sm"
        >
          <span className="font-medium text-foreground shrink-0">{key}:</span>
          <div className="min-w-0 flex-1">
            <JsonValue value={val} depth={depth + 1} />
          </div>
        </div>
      ))}
    </div>
  );
}

export function JsonViewer({ data, className }: JsonViewerProps) {
  if (data === undefined || data === null) {
    return (
      <div className={cn("text-muted-foreground p-4", className)}>
        No data
      </div>
    );
  }
  return (
    <div className={cn("overflow-auto p-4 text-sm", className)}>
      {isPlainObject(data) ? (
        <JsonObject data={data} depth={0} />
      ) : isArrayOfObjects(data) ? (
        <JsonArrayTable rows={data} depth={0} />
      ) : Array.isArray(data) ? (
        <JsonValue value={data} />
      ) : (
        <JsonValue value={data} />
      )}
    </div>
  );
}
