import { DEBUG_PIPELINE } from "@/lib/debug-flags";

export function debugLog(...args: unknown[]) {
  if (DEBUG_PIPELINE) {
    console.log(...args);
  }
}
