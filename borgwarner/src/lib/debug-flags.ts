/**
 * Central on/off flags for debug and optional UI.
 * Toggle these to enable logs or dev-only features.
 * No env vars — edit this file and save.
 */

/** Pipeline terminal logs (OCR, n8n, normalize, job create/get). */
export const DEBUG_PIPELINE = false;

/** Show "Download payload (sent to n8n)" / "Download result (from n8n)" in Preview panel. */
export const SHOW_DEBUG_DOWNLOADS = false;

/** Show PDF thumbnails / nav panes in iframe (false = hide for cleaner preview). */
export const SHOW_PDF_THUMBNAILS = false;

/** Show secondary label next to upload button (e.g. "Processing…", "Uploading…"). */
export const SHOW_SECONDARY_PROCESSING_LABEL = false;
