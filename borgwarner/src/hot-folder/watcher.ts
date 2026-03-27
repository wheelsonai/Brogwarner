/**
 * Hot-Folder Watcher (Process B)
 *
 * Watches INPUT_DIR for new files, processes them through the shared OCR → n8n
 * pipeline, writes the CSV to OUTPUT_DIR, and archives/errors the original.
 *
 * Start:  yarn hot-folder   (or:  npx tsx src/hot-folder/watcher.ts)
 */

import path from "path";
import fs from "fs";
import { readFile, rename, mkdir, writeFile, stat, open } from "fs/promises";
import chokidar from "chokidar";
import dotenv from "dotenv";

// Load .env.local so Document AI / n8n env vars are available
const envPath = path.resolve(process.cwd(), ".env.local");
const envResult = dotenv.config({ path: envPath });
if (envResult.error) {
  console.error(`[ENV] Failed to load ${envPath}:`, envResult.error.message);
  process.exit(1);
}

// ── Env diagnostics ───────────────────────────────────────────────
function envDiagnostics(): void {
  const keys = [
    "DOC_AI_PROJECT_ID",
    "DOC_AI_LOCATION",
    "DOC_AI_PROCESSOR_ID",
    "GCP_PROJECT_ID",
    "GCP_SA_CLIENT_EMAIL",
    "GCP_SA_PRIVATE_KEY",
    "N8N_WEBHOOK_URL",
  ];

  console.log("\n  Environment variables:");
  for (const k of keys) {
    const v = process.env[k];
    if (!v) {
      console.log(`    ${k}: ❌ MISSING`);
      continue;
    }
    if (k === "GCP_SA_PRIVATE_KEY") {
      const hasRealNewlines = v.includes("\n");
      const hasLiteralBackslashN = v.includes("\\n");
      const startsCorrectly = v.trimStart().startsWith("-----BEGIN");
      const endsCorrectly = v.trimEnd().endsWith("-----");
      console.log(
        `    ${k}: ✓ (${v.length} chars, ` +
          `starts="${v.substring(0, 27)}...", ` +
          `realNewlines=${hasRealNewlines}, ` +
          `literalBackslashN=${hasLiteralBackslashN}, ` +
          `validPEM=${startsCorrectly && endsCorrectly})`
      );
    } else {
      console.log(`    ${k}: ✓ ${v}`);
    }
  }
  console.log("");
}
// ──────────────────────────────────────────────────────────────────

import { processDocument } from "@/lib/pipeline-core";
import { FileQueue, type QueueItem } from "./queue";

/* ------------------------------------------------------------------ */
/*  Configuration                                                      */
/* ------------------------------------------------------------------ */

const INPUT_DIR = path.resolve(
  process.cwd(),
  "smoke-test-UploadDoc"
);
const OUTPUT_DIR = path.resolve(
  process.cwd(),
  "smoke-test-CSVOut"
);
const ARCHIVE_DIR = path.join(INPUT_DIR, "Archive");
const ERROR_DIR = path.join(INPUT_DIR, "Error");

/** How long to wait between size-stability checks (ms). */
const STABILITY_INTERVAL_MS = 500;
/** How many consecutive stable reads before we consider the file ready. */
const STABILITY_CHECKS = 3;
/** Max time to wait for a file to finish copying (ms). */
const MAX_WAIT_MS = 60_000;

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

function ts(): string {
  return new Date().toISOString();
}

/**
 * Wait for a file to be fully written / unlocked on Windows.
 * Strategy: poll fs.stat() for size stability, then try fs.open() to confirm
 * the OS lock is released.
 */
async function waitForFileReady(filePath: string): Promise<void> {
  const deadline = Date.now() + MAX_WAIT_MS;
  let lastSize = -1;
  let stableCount = 0;

  while (Date.now() < deadline) {
    try {
      const st = await stat(filePath);
      if (st.size === lastSize && st.size > 0) {
        stableCount++;
      } else {
        stableCount = 0;
      }
      lastSize = st.size;

      if (stableCount >= STABILITY_CHECKS) {
        // Confirm we can open the file (catches Windows "File in Use" locks)
        let fd: fs.promises.FileHandle | null = null;
        try {
          fd = await open(filePath, "r");
          return; // File is ready!
        } catch {
          stableCount = 0; // Still locked, keep waiting
        } finally {
          await fd?.close();
        }
      }
    } catch {
      // File may have been moved/deleted while we waited
      stableCount = 0;
    }

    await sleep(STABILITY_INTERVAL_MS);
  }

  throw new Error(
    `Timed out waiting for file to be ready: ${path.basename(filePath)}`
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}



/**
 * Move a file to a target directory, creating the directory if needed.
 * If a file with the same name already exists, appends a timestamp.
 */
async function moveFile(
  srcPath: string,
  destDir: string
): Promise<string> {
  await mkdir(destDir, { recursive: true });
  let destName = path.basename(srcPath);
  let destPath = path.join(destDir, destName);

  // Avoid overwriting existing archived files
  if (fs.existsSync(destPath)) {
    const parsed = path.parse(destName);
    destName = `${parsed.name}_${Date.now()}${parsed.ext}`;
    destPath = path.join(destDir, destName);
  }

  await rename(srcPath, destPath);
  return destPath;
}
/* ------------------------------------------------------------------ */
/*  Master Excel helpers                                               */
/* ------------------------------------------------------------------ */

import ExcelJS from "exceljs";

/**
 * Find the master Excel file in OUTPUT_DIR.
 * The user places exactly one .xlsx file there as the template.
 */
function findMasterExcel(): string | null {
  if (!fs.existsSync(OUTPUT_DIR)) return null;
  const entries = fs.readdirSync(OUTPUT_DIR);
  const xlsxFiles = entries.filter(
    (f) =>
      f.toLowerCase().endsWith(".xlsx") &&
      !f.startsWith(".") &&
      !f.startsWith("~$") // Ignore Excel lock files
  );
  if (xlsxFiles.length === 0) return null;
  // Prefer a file explicitly named "master" if present
  const master = xlsxFiles.find((f) =>
    f.toLowerCase().includes("master")
  );
  return path.join(OUTPUT_DIR, master ?? xlsxFiles[0]);
}

/**
 * Mapping from n8n snake_case keys → display-name header(s).
 *
 * One n8n key can map to MULTIPLE Excel headers (e.g. invoice_no appears
 * in both column J "Invoice no" and column AC "Commercial Invoice No").
 * Values are lowercase normalized forms.
 */
const N8N_KEY_TO_HEADERS: Record<string, string[]> = {
  sl_no: ["sl.no"],
  entry_summary: ["entry summary"],
  entry_summary_line_no: ["entry summary line no"],
  entry_summary_date: ["entry summary date"],
  entry_date: ["entry date"],
  import_date: ["import date"],
  country_of_origin: ["country of origin"],
  exporting_country: ["exporting country"],
  importer_no: ["importer no"],
  invoice_no: ["invoice no", "commercial invoice no"],          // col J + col AC
  invoice_date: ["invoice date"],
  invoice_currency: ["invoice currency", "currency"],           // + col AH
  commercial_invoice_value: [
    "commercial invoice value",
  ],
  commercial_invoice_value_usd: ["commercial invoice value (usd)"],
  entry_invoice_value_usd: ["entry invoice value (usd)"],
  invoice_value_match: [
    "invoice value match",
    "invoice value as per entry commercial value",              // col AK
  ],
  part_no: ["part no"],                                         // col K + col AD (spaceless match handles both)
  part_description: ["part description", "pat description"],    // col L typo + col AE
  entered_value: ["entered value"],
  base_trade_note: ["base trade note"],
  base_duty_rate: ["base duty rate"],
  base_duty_amount: ["base duty amount"],
  base_hts: ["base hts"],
  invoice_quantity: ["invoice quantity", "invoice qty"],         // + col AF
  price_per_part: [
    "price per part",
    "price/part",                                               // col AG
    "price/part in usd",                                        // col AI
  ],
  invoice_amount: ["invoice amount"],
  mpf: ["mpf"],
  hmf: ["hmf"],
  mpf_percentage: ["mpf %"],
  hmf_percentage: ["hmf %"],
  total_entered_value: ["total entered value"],
  total_entered_value_invoice: [
    "total entered value invoice",
    "total invoice value",                                      // col AJ
  ],
  duty_total: ["duty total", "total duty"],                     // + col AB
  tax_total: ["tax total"],
  other_total: ["other total"],
  total_other_fees: ["total other fees"],
  total_amount: ["total amount"],
  other_fee_summary_mpf: ["other fee summary mpf"],
  other_fee_summary_hmf: ["other fee summary hmf"],
  raw_material_matched_count: ["raw material matched count"],
  raw_material_usages: ["raw material usages"],
  bw_fg_used_1: ["bw fg used 1"],
  bw_fg_used_2: ["bw fg used 2"],
  bw_fg_used_3: ["bw fg used 3"],
  bw_fg_used_4: ["bw fg used 4"],
  bw_fg_used_5: ["bw fg used 5"],
  bw_fg_used_6: ["bw fg used 6"],
  bw_fg_used_7: ["bw fg used 7"],
  bw_fg_used_8: ["bw fg used 8"],
  bw_fg_used_9: ["bw fg used 9"],
  bw_fg_used_10: ["bw fg used 10"],
  tariff_1: ["tariff 1"],
  tariff_rate_1: ["tariff rate 1"],
  duty_amount_1: ["duty amount 1"],
  tariff_2: ["tariff 2"],
  tariff_rate_2: ["tariff rate 2"],
  duty_amount_2: ["duty amount 2"],
  tariff_3: ["tariff 3"],
  tariff_rate_3: ["tariff rate 3"],
  duty_amount_3: ["duty amount 3"],
  tariff_4: ["tariff 4"],
  tariff_rate_4: ["tariff rate 4"],
  duty_amount_4: ["duty amount 4"],
  tariff_5: ["tariff 5"],
  tariff_rate_5: ["tariff rate 5"],
  duty_amount_5: ["duty amount 5"],
};

/**
 * Normalize a string for matching: lowercase, replace all non-alphanumeric
 * with space, collapse spaces.
 */
function normalizeForMatch(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Read the ACTUAL header row from the first worksheet.
 *
 * The Excel sheet may have:
 *   Row 1: Merged group headers (e.g. "Entry Summary" spanning many columns)
 *   Row 2: Individual column headers (Sl.no, Entry Date, etc.)
 *
 * Strategy: scan rows 1–5, pick the row with the most UNIQUE non-empty cell values.
 * The real header row will have many unique names, while a merged-group row will
 * have just 1–3 unique values repeated.
 */
function readExcelHeaders(
  sheet: ExcelJS.Worksheet
): { headerRow: number; headers: Array<{ col: number; normalized: string; original: string }> } {
  let bestRow = 1;
  let bestHeaders: Array<{ col: number; normalized: string; original: string }> = [];
  let bestUniqueCount = 0;

  for (let r = 1; r <= Math.min(5, sheet.rowCount); r++) {
    const row = sheet.getRow(r);
    const headers: Array<{ col: number; normalized: string; original: string }> = [];
    const uniqueValues = new Set<string>();

    row.eachCell({ includeEmpty: false }, (cell, colNumber) => {
      const raw = cell.text?.trim() || cell.value?.toString()?.trim() || "";
      if (raw) {
        headers.push({
          col: colNumber,
          normalized: normalizeForMatch(raw),
          original: raw,
        });
        uniqueValues.add(normalizeForMatch(raw));
      }
    });

    // The row with the most unique values is the real header row
    if (uniqueValues.size > bestUniqueCount) {
      bestUniqueCount = uniqueValues.size;
      bestHeaders = headers;
      bestRow = r;
    }
  }

  console.log(`[excel] Detected header row: ${bestRow} (${bestUniqueCount} unique values, ${bestHeaders.length} columns)`);
  return { headerRow: bestRow, headers: bestHeaders };
}

/**
 * Append rows to the master Excel file.
 *
 * Handles EBUSY (file locked by Excel):
 * 1. Try appending (`attemptAppend`)
 * 2. If EBUSY → run VBScript to close workbook (flushes user edits to disk)
 * 3. RETRY `attemptAppend` (reads fresh disk file, avoiding duplicate/stale rows)
 * 4. Reopen file in Excel
 */
async function appendToMasterExcel(
  masterPath: string,
  newRows: Record<string, string>[]
): Promise<number> {
  if (newRows.length === 0) return 0;

  try {
    // 1st Attempt
    return await attemptAppend(masterPath, newRows);
  } catch (err: unknown) {
    const code = (err as { code?: string }).code;
    if (code === "EBUSY" || code === "EPERM") {
      console.warn(`[excel] File locked. Closing workbook → retrying append → reopening...`);
      
      const { execSync } = await import("child_process");
      const fileName = path.basename(masterPath);
      const vbsPath = path.join(__dirname, "close-workbook.vbs");

      // 1. Close workbook (Excel saves user edits to disk)
      try {
        const result = execSync(
          `cscript //nologo "${vbsPath}" "${fileName}"`,
          { encoding: "utf-8", timeout: 15_000 }
        ).trim();
        console.log(`[excel] Close result: ${result}`);
      } catch (closeErr) {
        console.warn(`[excel] Could not close workbook via VBS:`, closeErr);
        throw new Error("Cannot write: Excel has the file locked and VBS close failed.");
      }

      // 2. Wait for file lock release
      await new Promise((resolve) => setTimeout(resolve, 1500));

      // 3. RETRY APPEND — CRITICAL: this reads the fresh disk file
      const appended = await attemptAppend(masterPath, newRows);
      console.log(`[excel] Append successful on retry.`);

      // 4. Reopen
      try {
        execSync(`start "" "${masterPath}"`, { stdio: "ignore", shell: "cmd.exe" });
        console.log(`[excel] Reopened: ${fileName}`);
      } catch {
        console.warn(`[excel] Could not auto-reopen. Please open manually: ${masterPath}`);
      }

      return appended;
    } else {
      throw err;
    }
  }
}

/**
 * The actual read-map-write logic.
 * Reads file from disk, finds first empty row, maps data, applies borders, and saves.
 */
async function attemptAppend(
  masterPath: string,
  newRows: Record<string, string>[]
): Promise<number> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.readFile(masterPath);

  const sheet = workbook.worksheets[0];
  if (!sheet) {
    throw new Error("Master Excel file has no worksheets");
  }

  const { headerRow, headers } = readExcelHeaders(sheet);
  if (headers.length === 0) {
    throw new Error("Master Excel has no headers");
  }

  // ── Find the Sl.No column and determine the next serial number ──
  const slNoHeader = headers.find(
    (h) => h.normalized === "sl no" || h.normalized === "sl.no" || h.normalized === "slno"
  );

  // ── Find the actual first empty row after headers ──
  const maxCol = Math.max(...headers.map((h) => h.col));
  const minCol = Math.min(...headers.map((h) => h.col));
  let firstEmptyRow = headerRow + 1;
  const scanLimit = Math.max(sheet.rowCount + 1, headerRow + 1000);
  
  for (let r = headerRow + 1; r <= scanLimit; r++) {
    const row = sheet.getRow(r);
    let hasData = false;
    for (let c = minCol; c <= maxCol; c++) {
      const val = row.getCell(c).value;
      if (val !== null && val !== undefined && val !== "") {
        hasData = true;
        break;
      }
    }
    if (!hasData) {
      firstEmptyRow = r;
      break;
    }
    firstEmptyRow = r + 1; // keep scanning...
  }

  // Determine next Sl.No by scanning existing data
  let nextSlNo = 1;
  if (slNoHeader) {
    for (let r = headerRow + 1; r < firstEmptyRow; r++) {
      const val = sheet.getRow(r).getCell(slNoHeader.col).value;
      if (val !== null && val !== undefined && val !== "") {
        const num = parseInt(String(val), 10);
        if (!isNaN(num) && num >= nextSlNo) {
          nextSlNo = num + 1;
        }
      }
    }
  }

  // Border style for all data cells
  const thinBorder: Partial<ExcelJS.Borders> = {
    top: { style: "thin" },
    left: { style: "thin" },
    bottom: { style: "thin" },
    right: { style: "thin" },
  };

  let appended = 0;
  let insertRow = firstEmptyRow;

  for (const row of newRows) {
    // Build value lookup with spaced + spaceless forms, including multi-mapping
    const valueLookup: Record<string, string> = {};

    for (const [key, val] of Object.entries(row)) {
      const value = val ?? "";
      const spaced = normalizeForMatch(key);
      const spaceless = spaced.replace(/\s+/g, "");

      valueLookup[spaced] = value;
      valueLookup[spaceless] = value;

      const mappedArr = N8N_KEY_TO_HEADERS[key.toLowerCase().trim()];
      if (mappedArr) {
        for (const mapped of mappedArr) {
          const ms = normalizeForMatch(mapped);
          valueLookup[ms] = value;
          valueLookup[ms.replace(/\s+/g, "")] = value;
        }
      }
    }

    // ── Mapping Fallback: Total Invoice Value ──
    const totalInvNorm = normalizeForMatch("Total Invoice Value");
    if (!valueLookup[totalInvNorm] || valueLookup[totalInvNorm] === "") {
      const fallback = row["invoice_amount"] ?? "";
      if (fallback !== "") {
        valueLookup[totalInvNorm] = fallback;
        valueLookup[totalInvNorm.replace(/\s+/g, "")] = fallback;
      }
    }

    const excelRow = sheet.getRow(insertRow);

    // Fill in mapped values
    for (const header of headers) {
      const spaceless = header.normalized.replace(/\s+/g, "");
      const value = valueLookup[header.normalized] ?? valueLookup[spaceless] ?? "";
      if (value !== "") {
        excelRow.getCell(header.col).value = value;
      }
    }

    // Override Sl.No with sequential counter
    if (slNoHeader) {
      excelRow.getCell(slNoHeader.col).value = nextSlNo;
      nextSlNo++;
    }

    // Apply borders
    for (let c = minCol; c <= maxCol; c++) {
      excelRow.getCell(c).border = thinBorder;
    }

    excelRow.commit();
    appended++;
    insertRow++;
  }

  // Save the workbook (this throws EBUSY if file is locked)
  await workbook.xlsx.writeFile(masterPath);

  return appended;
}

/* ------------------------------------------------------------------ */
/*  Per-file processing                                                */
/* ------------------------------------------------------------------ */

async function processFile(item: QueueItem): Promise<void> {
  const { filePath, fileName } = item;
  console.log(`[${ts()}] Processing: ${fileName}`);

  // 1. Wait for the file to finish copying
  await waitForFileReady(filePath);

  // 2. Read file into buffer
  const fileBuffer = await readFile(filePath);
  console.log(
    `[${ts()}]   Read ${(fileBuffer.length / 1024).toFixed(1)} KB`
  );

  // 3. Determine MIME type (support PDF and common image types)
  const ext = path.extname(fileName).toLowerCase();
  const mimeMap: Record<string, string> = {
    ".pdf": "application/pdf",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".tiff": "image/tiff",
    ".tif": "image/tiff",
    ".gif": "image/gif",
    ".bmp": "image/bmp",
    ".webp": "image/webp",
  };
  const mimeType = mimeMap[ext] || "application/pdf";

  // 4. Run the shared pipeline (OCR → n8n → extract rows)
  const result = await processDocument(fileName, fileBuffer, mimeType);
  const rowCount = result.rows.length;
  console.log(
    `[${ts()}]   Pipeline complete – ${rowCount} row(s) from n8n`
  );

  // 4b. Save raw n8n response as a timestamped text file for auditing
  try {
    await mkdir(OUTPUT_DIR, { recursive: true });
    const baseName = path.parse(fileName).name;
    const timestamp = new Date()
      .toISOString()
      .replace(/[-:]/g, "")
      .replace("T", "_")
      .replace(/\..+$/, "");
    const dumpFileName = `${baseName}_n8n_${timestamp}.txt`;
    const dumpPath = path.join(OUTPUT_DIR, dumpFileName);
    const dumpContent = JSON.stringify(result.n8nResult, null, 2);
    await writeFile(dumpPath, dumpContent, "utf-8");
    console.log(`[${ts()}]   N8N response saved: ${dumpFileName}`);
  } catch (dumpErr) {
    // Non-fatal — log and continue
    console.warn(`[${ts()}]   ⚠ Could not save n8n response dump:`, dumpErr);
  }

  if (rowCount === 0) {
    console.warn(
      `[${ts()}]   ⚠ No rows returned by n8n for "${fileName}", skipping append`
    );
  } else {
    // 5. Find the master Excel file and append rows
    const masterPath = findMasterExcel();
    if (!masterPath) {
      throw new Error(
        `No master .xlsx found in ${OUTPUT_DIR}. ` +
          "Please place the master Excel template in the output folder."
      );
    }

    const appended = await appendToMasterExcel(masterPath, result.rows);
    console.log(
      `[${ts()}]   Appended ${appended} row(s) to: ${path.basename(masterPath)}`
    );
  }

  // 6. Archive the original file
  const archivedPath = await moveFile(filePath, ARCHIVE_DIR);
  console.log(`[${ts()}]   Archived: ${archivedPath}`);
}

/**
 * Wrapper that handles errors and moves failed files to Error folder.
 */
async function processFileWithErrorHandling(
  item: QueueItem
): Promise<void> {
  try {
    await processFile(item);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[${ts()}] ✗ FAILED "${item.fileName}": ${message}`);

    // Move to Error folder (if the source file still exists)
    try {
      if (fs.existsSync(item.filePath)) {
        const errorPath = await moveFile(item.filePath, ERROR_DIR);
        console.error(`[${ts()}]   Moved to error: ${errorPath}`);
      }
    } catch (moveErr) {
      console.error(
        `[${ts()}]   Could not move to error folder:`,
        moveErr
      );
    }

    // Re-throw so the queue logs it as failed
    throw err;
  }
}

/* ------------------------------------------------------------------ */
/*  Main – start watcher                                               */
/* ------------------------------------------------------------------ */

function main(): void {
  console.log("═══════════════════════════════════════════════════════");
  console.log("  Hot-Folder Watcher (Process B)");
  console.log("═══════════════════════════════════════════════════════");
  console.log(`  Input:   ${INPUT_DIR}`);
  console.log(`  Output:  ${OUTPUT_DIR}`);
  console.log(`  Archive: ${ARCHIVE_DIR}`);
  console.log(`  Error:   ${ERROR_DIR}`);
  console.log("═══════════════════════════════════════════════════════");
  envDiagnostics();
  console.log(`[${ts()}] Watching for new files...\n`);

  // Ensure directories exist
  fs.mkdirSync(INPUT_DIR, { recursive: true });
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });

  // Create the sequential queue
  const queue = new FileQueue(processFileWithErrorHandling);

  // Watch for new files (ignoreInitial = true so existing files aren't reprocessed)
  const watcher = chokidar.watch(INPUT_DIR, {
    ignoreInitial: true,
    depth: 0, // Only watch the top-level directory, not subdirs (Archive, Error)
    awaitWriteFinish: false, // We handle write-completion ourselves for Windows compatibility
    ignored: [
      /(^|[\\/])Archive([\\/]|$)/,
      /(^|[\\/])Error([\\/]|$)/,
      /\.tmp$/,
      /~$/,
    ],
  });

  watcher.on("add", (filePath: string) => {
    const fileName = path.basename(filePath);

    // Skip hidden files, temp files, and directories
    if (fileName.startsWith(".") || fileName.startsWith("~")) return;

    console.log(`[${ts()}] Detected: ${fileName}`);
    queue.enqueue({ filePath, fileName });
  });

  watcher.on("error", (error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[${ts()}] Watcher error:`, message);
  });

  // Graceful shutdown
  const shutdown = () => {
    console.log(`\n[${ts()}] Shutting down watcher...`);
    watcher.close().then(() => {
      console.log(`[${ts()}] Watcher closed. Goodbye!`);
      process.exit(0);
    });
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main();
