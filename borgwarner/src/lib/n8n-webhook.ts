import { debugLog } from "@/lib/debug-log";

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    console.error("Missing env var", name, "cwd=", process.cwd());
    throw new Error(`n8n: Missing env var ${name}`);
  }
  return value;
}

const MAX_ATTEMPTS = 4;
const RETRYABLE_STATUSES = new Set([429, 502, 503, 504]);
const RETRYABLE_CODES = new Set([
  "ECONNRESET",
  "ETIMEDOUT",
  "EAI_AGAIN",
  "ENOTFOUND",
]);
const BACKOFF_MS = [1000, 2000, 4000] as const;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getErrorMeta(error: unknown): {
  code?: string;
  message: string;
} {
  const maybe = error as {
    code?: string;
    message?: string;
    cause?: { code?: string };
  };
  const message =
    error instanceof Error
      ? error.message
      : typeof maybe.message === "string"
        ? maybe.message
        : String(error);
  const code = maybe.code ?? maybe.cause?.code;
  return { code, message };
}

async function safeText(res: Response): Promise<string> {
  try {
    return await res.text();
  } catch {
    return "";
  }
}

export async function sendToN8n(n8nPayload: unknown): Promise<unknown> {
  const url = requireEnv("N8N_WEBHOOK_URL");
  const body = JSON.stringify(n8nPayload);

  let lastStatus: number | undefined;
  let lastCode: string | undefined;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 60_000);

    try {
      debugLog("[n8n] sending payload", {
        attempt,
        bytes: Buffer.byteLength(body, "utf8"),
      });

      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
        signal: controller.signal,
      });

      if (res.ok) {
        const json = await res.json();
        return json;
      }

      lastStatus = res.status;
      const retryableStatus = RETRYABLE_STATUSES.has(res.status);
      if (!retryableStatus) {
        throw new Error(`n8n: HTTP ${res.status} ${await safeText(res)}`);
      }
      if (attempt === MAX_ATTEMPTS) {
        throw new Error(`n8n: HTTP ${res.status} after 4 attempts`);
      }

      if (process.env.NODE_ENV !== "production") {
        console.warn(`[n8n] attempt ${attempt} failed`, {
          status: res.status,
          code: undefined,
          message: `HTTP ${res.status}`,
        });
      }
    } catch (error: unknown) {
      const isAbort = error instanceof Error && error.name === "AbortError";
      const { code, message } = getErrorMeta(error);
      lastCode = code;

      if (process.env.NODE_ENV !== "production") {
        console.warn(`[n8n] attempt ${attempt} failed`, {
          status: lastStatus,
          code,
          message: isAbort ? "Request timed out after 60s" : message,
        });
      }

      const retryableCode = !!code && RETRYABLE_CODES.has(code);
      const retryable = isAbort || retryableCode;
      if (!retryable || attempt === MAX_ATTEMPTS) {
        if (isAbort) {
          if (attempt === MAX_ATTEMPTS) {
            throw new Error("n8n: HTTP timeout after 4 attempts");
          }
          throw new Error("n8n: Request timed out after 60s");
        }
        if (attempt === MAX_ATTEMPTS) {
          throw new Error(
            `n8n: HTTP ${String(lastStatus ?? lastCode ?? "unknown")} after 4 attempts`
          );
        }
        throw error instanceof Error ? error : new Error(String(error));
      }
    } finally {
      clearTimeout(timeout);
    }

    const backoff = BACKOFF_MS[Math.min(attempt - 1, BACKOFF_MS.length - 1)];
    await sleep(backoff);
  }

  throw new Error(
    `n8n: HTTP ${String(lastStatus ?? lastCode ?? "unknown")} after 4 attempts`
  );
}
