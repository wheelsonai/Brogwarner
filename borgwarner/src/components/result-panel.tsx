"use client";

import React, { useMemo, useState } from "react";
import {
  useReactTable,
  getCoreRowModel,
  getExpandedRowModel,
  flexRender,
  type ColumnDef,
} from "@tanstack/react-table";
import { ChevronDown, ChevronRight, Copy, FileSearch, Hash, Globe, DollarSign, Search } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { NormalizedN8n } from "@/lib/normalize-n8n";

export interface NormalizedInvoice {
  meta: { invoiceDate?: string; invoiceNumber?: string };
  rows: Array<{ partNumber: string; quantity: string | number; amount: string | number }>;
}

function getByKey(obj: Record<string, unknown>, ...keys: string[]): unknown {
  const keyList = Object.keys(obj);
  for (const k of keys) {
    const found = keyList.find((x) => x.toLowerCase() === k.toLowerCase());
    if (found != null) return obj[found];
  }
  return undefined;
}

/**
 * Normalizes raw invoice from n8n result (result[0].invoice).
 * Safe: never throws; returns empty meta + rows if invoice missing/invalid.
 */
export function normalizeInvoiceData(invoice: unknown): NormalizedInvoice {
  const empty: NormalizedInvoice = { meta: {}, rows: [] };
  if (invoice == null || typeof invoice !== "object" || Array.isArray(invoice)) return empty;
  const inv = invoice as Record<string, unknown>;
  const lineItemRaw = getByKey(inv, "Invoice_line_item");
  const lineItems = Array.isArray(lineItemRaw) ? lineItemRaw : [];
  const meta: NormalizedInvoice["meta"] = {};
  const rows: NormalizedInvoice["rows"] = [];

  for (const item of lineItems) {
    if (item == null || typeof item !== "object" || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;
    for (const key of Object.keys(rec)) {
      const val = rec[key];
      if (key.toLowerCase() === "invoice_invoice_date") {
        meta.invoiceDate = val != null ? String(val).trim() : undefined;
        continue;
      }
      if (key.toLowerCase() === "invoice_invoice_number") {
        meta.invoiceNumber = val != null ? String(val).trim() : undefined;
        continue;
      }
      if (/^product\s+details_/i.test(key) && val != null && typeof val === "object" && !Array.isArray(val)) {
        const rowObj = val as Record<string, unknown>;
        const partNumber = getByKey(rowObj, "Invoice_Part_number", "invoice_part_number");
        const quantity = getByKey(rowObj, "invoice_Quantity", "Invoice_Quantity", "quantity");
        const amount = getByKey(rowObj, "Amount", "amount");
        rows.push({
          partNumber: partNumber != null ? String(partNumber).trim() : "",
          quantity: quantity != null ? (typeof quantity === "number" ? quantity : String(quantity).trim()) : "",
          amount: amount != null ? (typeof amount === "number" ? amount : String(amount).trim()) : "",
        });
      }
    }
  }

  return { meta, rows };
}

function getLineVal(line: Record<string, unknown>, ...keys: string[]): string {
  const keyList = Object.keys(line);
  for (const k of keys) {
    const found = keyList.find((x) => x.toLowerCase() === k.toLowerCase());
    if (found != null) {
      const v = line[found];
      if (v !== undefined && v !== null) return String(v);
    }
  }
  return "";
}

interface ResultPanelProps {
  normalized: NormalizedN8n;
  highlights?: {
    entryNumber?: string | null;
    country?: string | null;
    totalEnteredValue?: string | null;
  };
}

export function ResultPanel({
  normalized,
  highlights,
}: ResultPanelProps) {
  const [lineSearch, setLineSearch] = useState("");
  const [materialsExpanded, setMaterialsExpanded] = useState<Set<number>>(new Set());
  const [materialsUsageFilter, setMaterialsUsageFilter] = useState<Record<number, string>>({});
  const { entrySummary, lines, rawMaterial, invoice } = normalized;
  const materialsList = Array.isArray(rawMaterial) ? rawMaterial : [];
  const invoiceData = useMemo(() => normalizeInvoiceData(invoice), [invoice]);

  const entrySummaryEntries =
    entrySummary && typeof entrySummary === "object"
      ? Object.entries(entrySummary).filter(([key]) => key !== "Line_No")
      : [];
  const totals = entrySummaryEntries.filter(([key]) =>
    /(total|value|amount|duty|tax|fee|mpf|hmf)/i.test(key)
  );
  const groupedKeys = new Set([...totals.map(([key]) => key)]);
  const entryDetails = entrySummaryEntries.filter(([key]) => !groupedKeys.has(key));

  const lineColumns: ColumnDef<Record<string, unknown>>[] = [
    {
      id: "expander",
      header: "",
      cell: ({ row }) => {
        const ad = row.original.additional_duties;
        const hasAd = Array.isArray(ad) && ad.length > 0;
        if (!hasAd) return null;
        return (
          <button
            type="button"
            onClick={row.getToggleExpandedHandler()}
            className="p-1 rounded hover:bg-muted text-foreground"
            aria-label={row.getIsExpanded() ? "Collapse" : "Expand"}
          >
            {row.getIsExpanded() ? (
              <ChevronDown className="h-4 w-4" />
            ) : (
              <ChevronRight className="h-4 w-4" />
            )}
          </button>
        );
      },
    },
    { id: "line_number", header: "Line Number", cell: (c) => getLineVal(c.row.original, "LIne_number", "Line_number") || "—" },
    { id: "product_number", header: "Product Number", cell: (c) => getLineVal(c.row.original, "Product_number", "Product Number") || "—" },
    { id: "base_hts", header: "Base HTS", cell: (c) => getLineVal(c.row.original, "Base_HTS", "Base HTS") || "—" },
    { id: "base_trade_note", header: "Base Trade Note", cell: (c) => getLineVal(c.row.original, "base_trade_note", "Base_trade_note") || "—" },
    { id: "base_duty_rate", header: "Base Duty Rate", cell: (c) => getLineVal(c.row.original, "base_duty_rate", "Base_duty_rate") || "—" },
    { id: "entered_value", header: "Entered Value", cell: (c) => getLineVal(c.row.original, "Entered_Value", "entered_value") || "—" },
    { id: "mpf", header: "MPF", cell: (c) => getLineVal(c.row.original, "MPF", "mpf") || "—" },
    { id: "hmf", header: "HMF", cell: (c) => getLineVal(c.row.original, "HMF", "hmf") || "—" },
    { id: "mpf_percentage", header: "MPF %", cell: (c) => getLineVal(c.row.original, "mpf_percentage", "MPF_percentage") || "—" },
    { id: "hmf_percentage", header: "HMF %", cell: (c) => getLineVal(c.row.original, "hmf_percentage", "HMF_percentage") || "—" },
  ];

  const filteredLines = useMemo(() => {
    const query = lineSearch.trim().toLowerCase();
    if (!query) return lines;
    return lines.filter((line) => {
      const lineNumber = getLineVal(line, "LIne_number", "Line_number").toLowerCase();
      const productNumber = getLineVal(line, "Product_number", "Product Number").toLowerCase();
      return lineNumber.includes(query) || productNumber.includes(query);
    });
  }, [lineSearch, lines]);

  const lineTable = useReactTable({
    data: filteredLines,
    columns: lineColumns,
    getCoreRowModel: getCoreRowModel(),
    getExpandedRowModel: getExpandedRowModel(),
    getRowCanExpand: (row) => {
      const ad = row.original.additional_duties;
      return Array.isArray(ad) && ad.length > 0;
    },
  });

  return (
    <Tabs defaultValue="entry_summary" className="w-full">
      <TabsList className="w-full justify-start">
        <TabsTrigger value="entry_summary">Entry Summary</TabsTrigger>
        <TabsTrigger value="line_items">Line Items</TabsTrigger>
        <TabsTrigger value="invoice">Invoice</TabsTrigger>
        <TabsTrigger value="materials">Materials</TabsTrigger>
      </TabsList>

      <TabsContent value="entry_summary" className="space-y-4">
        <div className="sticky top-0 z-[5] bg-card py-1">
          <div className="flex flex-wrap gap-2">
            <span className="inline-flex items-center gap-1 rounded-full bg-muted px-3 py-1 text-xs">
              <Hash className="h-3 w-3" />
              Entry: {highlights?.entryNumber ?? "—"}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-muted px-3 py-1 text-xs">
              <Globe className="h-3 w-3" />
              Country: {highlights?.country ?? "—"}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-muted px-3 py-1 text-xs tabular-nums">
              <DollarSign className="h-3 w-3" />
              Total: {highlights?.totalEnteredValue ?? "—"}
            </span>
          </div>
        </div>
        <Card className="rounded-xl border border-border/60">
          <CardContent className="p-4">
          {entrySummaryEntries.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border/60 bg-muted/20 px-4 py-10 text-center">
              <FileSearch className="mx-auto mb-2 h-8 w-8 text-muted-foreground/70" />
              <p className="text-sm font-medium text-foreground">No extracted fields yet</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Upload a document to see extracted data here.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <SummarySection title="Entry Details" rows={entryDetails} />
              <SummarySection title="Totals" rows={totals} />
            </div>
          )}
          </CardContent>
        </Card>
      </TabsContent>

      <TabsContent value="line_items" className="space-y-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:max-w-xs">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={lineSearch}
              onChange={(event) => setLineSearch(event.target.value)}
              placeholder="Search line or product..."
              className="pl-9"
            />
          </div>
          <p className="text-xs text-muted-foreground tabular-nums">
            {filteredLines.length} lines
          </p>
        </div>

        {filteredLines.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border/60 bg-muted/20 px-4 py-8 text-center">
            <p className="text-sm font-medium text-foreground">No matching line items</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Try a different line number or product number.
            </p>
          </div>
        ) : (
          <div className="rounded-xl border border-border overflow-x-auto">
            <table className="w-full text-sm border-collapse">
              <thead>
                {lineTable.getHeaderGroups().map((hg) => (
                  <tr key={hg.id} className="border-b border-border bg-muted/50">
                    {hg.headers.map((h) => (
                      <th
                        key={h.id}
                        className="px-3 py-2 text-left font-medium text-foreground whitespace-nowrap"
                      >
                        {flexRender(h.column.columnDef.header, h.getContext())}
                      </th>
                    ))}
                  </tr>
                ))}
              </thead>
              <tbody>
                {lineTable.getRowModel().rows.map((row) => (
                  <React.Fragment key={row.id}>
                    <tr className="border-b border-border hover:bg-muted/30 text-foreground">
                      {row.getVisibleCells().map((cell) => (
                        <td key={cell.id} className="px-3 py-1.5 align-top tabular-nums">
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </td>
                      ))}
                    </tr>
                    {row.getIsExpanded() && (
                      <tr className="bg-muted/30 border-b border-border">
                        <td colSpan={lineColumns.length} className="px-4 py-2">
                          <AdditionalDutiesTable duties={row.original.additional_duties} />
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </TabsContent>

      <TabsContent value="invoice" className="space-y-4">
        <div className="flex flex-wrap gap-3">
          <Card className="rounded-xl border border-border/60 bg-card">
            <CardContent className="p-3">
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Invoice Date</p>
              <p className="mt-0.5 text-sm font-semibold tabular-nums text-foreground">
                {invoiceData.meta.invoiceDate ?? "—"}
              </p>
            </CardContent>
          </Card>
          <Card className="rounded-xl border border-border/60 bg-card">
            <CardContent className="p-3">
              <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Invoice Number</p>
              <p className="mt-0.5 text-sm font-semibold tabular-nums text-foreground">
                {invoiceData.meta.invoiceNumber ?? "—"}
              </p>
            </CardContent>
          </Card>
        </div>
        {invoiceData.rows.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border/60 bg-muted/20 px-4 py-10 text-center">
            <FileSearch className="mx-auto mb-2 h-8 w-8 text-muted-foreground/70" />
            <p className="text-sm font-medium text-foreground">No invoice data returned by extractor</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Invoice line items will appear here when available.
            </p>
          </div>
        ) : (
          <div className="rounded-xl border border-border/60 overflow-hidden">
            <div className="overflow-x-auto max-h-[min(60vh,480px)] overflow-y-auto">
              <table className="w-full text-sm border-collapse">
                <thead className="sticky top-0 z-[1] bg-muted/80 backdrop-blur-sm">
                  <tr className="border-b border-border">
                    <th className="px-3 py-2.5 text-left font-medium text-foreground whitespace-nowrap">
                      Part Number
                    </th>
                    <th className="px-3 py-2.5 text-left font-medium text-foreground whitespace-nowrap">
                      Quantity
                    </th>
                    <th className="px-3 py-2.5 text-left font-medium text-foreground whitespace-nowrap">
                      Amount
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {invoiceData.rows.map((row, idx) => (
                    <tr
                      key={idx}
                      className="border-b border-border/60 hover:bg-muted/30 transition-colors"
                    >
                      <td className="px-3 py-2 align-top text-foreground">{row.partNumber || "—"}</td>
                      <td className="px-3 py-2 align-top tabular-nums text-foreground">{row.quantity ?? "—"}</td>
                      <td className="px-3 py-2 align-top tabular-nums text-foreground">{row.amount ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </TabsContent>

      <TabsContent value="materials" className="space-y-4">
        <MaterialsTabContent
          materialsList={materialsList}
          expanded={materialsExpanded}
          setExpanded={setMaterialsExpanded}
          usageFilter={materialsUsageFilter}
          setUsageFilter={setMaterialsUsageFilter}
        />
      </TabsContent>
    </Tabs>
  );
}

const MATERIAL_KNOWN_COLUMNS = [
  "material",
  "usage",
  "mat_desc",
  "usage_txt",
  "level",
  "scrap",
  "unit",
  "mat_type",
  "status",
  "variant_code",
  "qty",
  "uom",
];

function isRecord(x: unknown): x is Record<string, unknown> {
  return x != null && typeof x === "object" && !Array.isArray(x);
}

function getProductNumber(obj: Record<string, unknown>): string {
  const key = Object.keys(obj).find((k) => k.toLowerCase().startsWith("product_number"));
  return key ? String(obj[key] ?? "") : "";
}

function getUsages(obj: Record<string, unknown>): unknown[] {
  const raw = obj.usages ?? (obj as Record<string, unknown>).Usages;
  return Array.isArray(raw) ? raw : [];
}

function getMaterialDetailRows(obj: Record<string, unknown>): Record<string, unknown>[] {
  const materials = obj.materials ?? obj.details ?? obj.rows;
  if (Array.isArray(materials)) {
    return materials.filter(isRecord);
  }
  const usages = getUsages(obj);
  const asObjects = usages.filter((u): u is Record<string, unknown> => isRecord(u));
  if (asObjects.length === usages.length && asObjects.length > 0) return asObjects;
  return [];
}

function MaterialsTabContent({
  materialsList,
  expanded,
  setExpanded,
  usageFilter,
  setUsageFilter,
}: {
  materialsList: unknown[];
  expanded: Set<number>;
  setExpanded: React.Dispatch<React.SetStateAction<Set<number>>>;
  usageFilter: Record<number, string>;
  setUsageFilter: React.Dispatch<React.SetStateAction<Record<number, string>>>;
}) {
  const products = materialsList
    .filter((item): item is Record<string, unknown> => isRecord(item))
    .map((obj) => {
      const usages = getUsages(obj);
      const usageCount = usages.length;
      const uniqueSet = new Set(usages.map((u) => (typeof u === "object" && u != null ? JSON.stringify(u) : String(u))));
      const uniqueCount = uniqueSet.size;
      const duplicates = Math.max(0, usageCount - uniqueCount);
      const matchedCount = obj.matched_count != null ? Number(obj.matched_count) : null;
      const detailRows = getMaterialDetailRows(obj);
      return {
        productNumber: getProductNumber(obj),
        matchedCount,
        usageCount,
        uniqueCount,
        duplicates,
        usages,
        detailRows,
        hasUsages: usages.length > 0,
        hasDetailRows: detailRows.length > 0,
      };
    });

  const totalProducts = products.length;
  const totalUsageRows = products.reduce((s, p) => s + p.usageCount, 0);
  const totalUniqueUsages = products.reduce((s, p) => s + p.uniqueCount, 0);

  const toggleExpanded = (idx: number) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  const copyUsageIds = (usageIds: string[]) => {
    const text = usageIds.join("\n");
    void navigator.clipboard.writeText(text);
  };

  if (materialsList.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-border/60 bg-muted/20 px-4 py-8 text-center">
        <p className="text-sm font-medium text-foreground">No raw material data</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Card className="rounded-xl border border-border/60 bg-card">
          <CardContent className="p-3">
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Total Products</p>
            <p className="mt-0.5 text-xl font-semibold tabular-nums text-foreground">{totalProducts}</p>
          </CardContent>
        </Card>
        <Card className="rounded-xl border border-border/60 bg-card">
          <CardContent className="p-3">
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">Mapped FG</p>
            <p className="mt-0.5 text-xl font-semibold tabular-nums text-foreground">{totalUsageRows}</p>
          </CardContent>
        </Card>
      </div>

      <div className="space-y-2">
        {products.map((p, idx) => {
          const isOpen = expanded.has(idx);
          const usageFilterVal = usageFilter[idx] ?? "";
          const usageStrings = p.usages.map((u) =>
            typeof u === "object" && u != null && !Array.isArray(u) ? JSON.stringify(u) : String(u ?? "")
          );
          const filteredUsageStrings = usageFilterVal.trim()
            ? usageStrings.filter((s) => s.toLowerCase().includes(usageFilterVal.trim().toLowerCase()))
            : usageStrings;
          const allDetailKeys = p.detailRows.reduce<Set<string>>((set, row) => {
            Object.keys(row).forEach((k) => set.add(k.toLowerCase()));
            return set;
          }, new Set());
          const knownSet = new Set(MATERIAL_KNOWN_COLUMNS.map((c) => c.toLowerCase()));
          const otherKeys = Array.from(allDetailKeys).filter((k) => !knownSet.has(k));
          const columnKeys = [
            ...MATERIAL_KNOWN_COLUMNS.filter((k) => allDetailKeys.has(k)),
            ...otherKeys.sort(),
          ];

          return (
            <Card key={idx} className="rounded-xl border border-border/60 bg-card overflow-hidden transition-shadow duration-200 hover:shadow-md">
              <button
                type="button"
                onClick={() => toggleExpanded(idx)}
                className="flex w-full items-start justify-between gap-3 px-4 py-3 text-left hover:bg-muted/30 transition-colors"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-bold text-foreground truncate">
                    {p.productNumber ? `Part Number - ${p.productNumber}` : "—"}
                  </p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Total IDs: {p.usageCount}
                  </p>
                  {p.hasUsages ? (
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {usageStrings.slice(0, 24).map((s, i) => {
                        const chipLabel = p.productNumber ? `${p.productNumber} - ${i + 1}` : `${i + 1}`;
                        return (
                          <span
                            key={`${idx}-preview-${i}-${s}`}
                            className="inline-flex rounded-full px-2 py-0.5 text-xs font-medium bg-gray-100 text-gray-800 border border-gray-200 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-200 dark:border-gray-700 dark:hover:bg-gray-700"
                          >
                            {chipLabel}
                          </span>
                        );
                      })}
                      {usageStrings.length > 24 && (
                        <span className="inline-flex rounded-md px-2 py-0.5 text-xs font-medium text-muted-foreground bg-muted">
                          +{usageStrings.length - 24} more
                        </span>
                      )}
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground mt-1.5">No usage mapping provided</p>
                  )}
                </div>
                <div className="flex shrink-0 items-center pt-0.5">
                  {isOpen ? (
                    <ChevronDown className="h-5 w-5 text-muted-foreground" />
                  ) : (
                    <ChevronRight className="h-5 w-5 text-muted-foreground" />
                  )}
                </div>
              </button>

              {isOpen && (
                <div className="border-t border-border/60 bg-muted/10 px-4 py-4 space-y-4 overflow-hidden animate-in fade-in duration-200">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">Usage IDs</p>
                    <div className="flex flex-wrap gap-2 items-center">
                      <Input
                        placeholder="Filter usage IDs..."
                        value={usageFilterVal}
                        onChange={(e) => setUsageFilter((prev) => ({ ...prev, [idx]: e.target.value }))}
                        className="h-8 w-48 text-sm"
                      />
                      {usageStrings.length > 0 && (
                        <button
                          type="button"
                          onClick={() => copyUsageIds(usageStrings)}
                          className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-1.5 text-xs font-medium text-foreground hover:bg-muted transition-colors"
                        >
                          <Copy className="h-3.5 w-3.5" />
                          Copy all
                        </button>
                      )}
                    </div>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {filteredUsageStrings.length === 0 ? (
                        <span className="text-sm text-muted-foreground">No material match</span>
                      ) : (
                        filteredUsageStrings.map((s, i) => {
                          const chipLabel = p.productNumber ? `${p.productNumber} - ${i + 1}` : `${i + 1}`;
                          return (
                            <span
                              key={`${idx}-${i}-${s}`}
                              className="inline-flex rounded-full px-2 py-1 text-xs font-medium bg-gray-100 text-gray-800 border border-gray-200 hover:bg-gray-200 dark:bg-gray-800 dark:text-gray-200 dark:border-gray-700 dark:hover:bg-gray-700 animate-in fade-in duration-150"
                              style={{ animationDelay: `${Math.min(i * 12, 120)}ms` }}
                            >
                              {chipLabel}
                            </span>
                          );
                        })
                      )}
                    </div>
                  </div>

                  {p.hasDetailRows ? (
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2 sticky top-0 z-10 bg-muted/95 py-1.5 -mx-1 px-1">
                        Material Details
                      </p>
                      <div className="overflow-x-auto rounded-lg border border-border/60 bg-card" style={{ maxWidth: "100%" }}>
                        <table className="w-full text-sm border-collapse min-w-max">
                          <thead>
                            <tr className="border-b border-border bg-muted/50">
                              {columnKeys.map((col) => (
                                <th
                                  key={col}
                                  className="px-3 py-2 text-left font-medium text-foreground whitespace-nowrap capitalize"
                                >
                                  {col.replace(/_/g, " ")}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {p.detailRows.map((row, ri) => (
                              <tr key={ri} className="border-b border-border/60 hover:bg-muted/30">
                                {columnKeys.map((col) => {
                                  const keyMatch = Object.keys(row).find((k) => k.toLowerCase() === col.toLowerCase());
                                  const val = keyMatch != null ? row[keyMatch] : undefined;
                                  return (
                                    <td key={col} className="px-3 py-1.5 align-top whitespace-nowrap">
                                      {val !== undefined && val !== null ? String(val) : "—"}
                                    </td>
                                  );
                                })}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-lg border border-border/60 bg-muted/20 px-4 py-3 text-center">
                      <p className="text-sm text-muted-foreground">
                        Extractor provided Usage IDs only. Material breakdown not available yet.
                      </p>
                    </div>
                  )}
                </div>
              )}
            </Card>
          );
        })}
      </div>
    </div>
  );
}

function SummarySection({
  title,
  rows,
}: {
  title: string;
  rows: Array<[string, unknown]>;
}) {
  if (rows.length === 0) return null;
  return (
    <details open className="rounded-xl border border-border/60 bg-card">
      <summary className="cursor-pointer list-none border-b border-border/60 px-3 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {title}
      </summary>
      <div>
        {rows.map(([key, value], index) => (
          <div
            key={key}
            className={
              index === rows.length - 1
                ? "grid grid-cols-2 gap-4 px-3 py-2"
                : "grid grid-cols-2 gap-4 border-b border-border/60 px-3 py-2"
            }
          >
            <p className="text-sm text-muted-foreground break-words">{key}</p>
            <p className="text-sm font-medium text-foreground tabular-nums break-words">
              {value !== null && value !== undefined ? String(value) : "—"}
            </p>
          </div>
        ))}
      </div>
    </details>
  );
}

/** Unwrap n8n single-key wrapper (e.g. { add_dutires_01: { ... } }) so we read fields from the inner object. */
function unwrapSingleObject(x: unknown): Record<string, unknown> {
  if (x == null || typeof x !== "object" || Array.isArray(x)) return {};
  const o = x as Record<string, unknown>;
  const vals = Object.values(o);
  if (
    vals.length === 1 &&
    vals[0] != null &&
    typeof vals[0] === "object" &&
    !Array.isArray(vals[0])
  ) {
    return vals[0] as Record<string, unknown>;
  }
  return o;
}

/** Case-insensitive lookup so n8n result keys (e.g. additional_hts, hts_rate) still display */
function getDutyVal(obj: Record<string, unknown>, ...keyVariants: string[]): string {
  const keys = Object.keys(obj);
  for (const variant of keyVariants) {
    const found = keys.find((k) => k.toLowerCase() === variant.toLowerCase());
    if (found != null) {
      const v = obj[found];
      if (v !== undefined && v !== null) return String(v);
    }
  }
  return "";
}

/** Code-only duty: single key with string value (e.g. { add_dutires_01: "9903.88.01" }) => use as Add'l HTS. */
function getCodeOnlyHts(obj: unknown): string {
  if (obj == null || typeof obj !== "object" || Array.isArray(obj)) return "";
  const o = obj as Record<string, unknown>;
  const entries = Object.entries(o);
  if (entries.length !== 1) return "";
  const [, val] = entries[0];
  if (typeof val !== "string" || !val.trim()) return "";
  return val.trim();
}

function AdditionalDutiesTable({ duties }: { duties: unknown }) {
  const list = Array.isArray(duties) ? duties : [];
  const rows = list.map((item) => {
    const raw = item && typeof item === "object" ? (item as Record<string, unknown>) : {};
    const o = unwrapSingleObject(raw);
    let additionalHts = getDutyVal(o, "Additional_hts", "additional_hts");
    if (!additionalHts) additionalHts = getCodeOnlyHts(raw);
    return {
      additionalHts,
      htsRate: getDutyVal(o, "Hts_Rate", "hts_rate"),
      tradeNote: getDutyVal(o, "additional_trade_note", "Additional_trade_note"),
      amount: getDutyVal(o, "amount", "Additional_Duty_Amount", "additional_duty_amount"),
    };
  });
  if (rows.length === 0) return null;
  return (
    <div className="rounded-md border border-border overflow-x-auto bg-card/30">
      <table className="w-full text-sm border-collapse">
        <thead>
          <tr className="border-b border-border bg-muted/50">
            <th className="px-3 py-1.5 text-left font-medium text-foreground whitespace-nowrap">Add&apos;l HTS</th>
            <th className="px-3 py-1.5 text-left font-medium text-foreground whitespace-nowrap">Rate</th>
            <th className="px-3 py-1.5 text-left font-medium text-foreground whitespace-nowrap">Trade note</th>
            <th className="px-3 py-1.5 text-left font-medium text-foreground whitespace-nowrap tabular-nums">Amount</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b border-border text-foreground">
              <td className="px-3 py-1">{r.additionalHts || "—"}</td>
              <td className="px-3 py-1">{r.htsRate || "—"}</td>
              <td className="px-3 py-1">{r.tradeNote || "—"}</td>
              <td className="px-3 py-1 tabular-nums">{r.amount || "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
