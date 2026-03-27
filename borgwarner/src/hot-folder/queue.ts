/**
 * Simple async sequential queue.
 *
 * Items are processed one-at-a-time in FIFO order.
 * If a single item fails, the error is logged and the queue moves to the next.
 */

export interface QueueItem {
  filePath: string;
  fileName: string;
}

type ProcessFn = (item: QueueItem) => Promise<void>;

export class FileQueue {
  private items: QueueItem[] = [];
  private running = false;
  private processFn: ProcessFn;

  constructor(processFn: ProcessFn) {
    this.processFn = processFn;
  }

  /** Add a file to the queue. Processing starts automatically if idle. */
  enqueue(item: QueueItem): void {
    this.items.push(item);
    console.log(
      `[Queue] Enqueued "${item.fileName}" (${this.items.length} pending)`
    );
    if (!this.running) {
      void this.drain();
    }
  }

  /** Number of items waiting (not including the one currently processing). */
  get pending(): number {
    return this.items.length;
  }

  /* ---------------------------------------------------------------- */

  private async drain(): Promise<void> {
    if (this.running) return;
    this.running = true;

    while (this.items.length > 0) {
      const item = this.items.shift()!;
      const startMs = Date.now();
      console.log(`[Queue] Processing "${item.fileName}"...`);

      try {
        await this.processFn(item);
        const elapsedSec = ((Date.now() - startMs) / 1000).toFixed(1);
        console.log(
          `[Queue] ✓ "${item.fileName}" done (${elapsedSec}s)`
        );
      } catch (err) {
        const elapsedSec = ((Date.now() - startMs) / 1000).toFixed(1);
        const message = err instanceof Error ? err.message : String(err);
        console.error(
          `[Queue] ✗ "${item.fileName}" failed (${elapsedSec}s): ${message}`
        );
      }
    }

    this.running = false;
  }
}
