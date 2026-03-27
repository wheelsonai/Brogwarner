# Implementation Summary

## Yarn commands run

- **Create project:** `npx create-next-app@14 . --typescript --tailwind --eslint --app --src-dir --import-alias "@/*" --use-yarn --no-turbopack`
- **Install dependencies:**  
  `yarn add zustand nuqs react-hook-form @hookform/resolvers zod @tanstack/react-table sonner lucide-react class-variance-authority clsx tailwind-merge tailwindcss-animate papaparse googleapis @google-cloud/documentai`  
  `yarn add -D @types/papaparse`  
  `yarn add @radix-ui/react-slot @radix-ui/react-tooltip`
- **Run dev:** `yarn dev`
- **Build:** `yarn build`
- **Start prod:** `yarn start`
- **Lint:** `yarn lint`

---

## Files created

### App & layout
- `src/app/page.tsx` – redirects `/` to `/dashboard`
- `src/app/layout.tsx` – root layout with `NuqsAdapter`, Sonner `Toaster`, globals
- `src/app/globals.css` – Tailwind + neutral black/white theme (CSS variables)
- `src/app/dashboard/page.tsx` – dashboard route, wraps client in `Suspense`

### API routes
- `src/app/api/jobs/route.ts` – `POST /api/jobs` (multipart PDF, saves local preview PDF to `./.tmp/uploads/<jobId>.pdf`, returns `{ jobId, fileName }`, starts async pipeline)
- `src/app/api/jobs/[jobId]/route.ts` – `GET /api/jobs/[jobId]` (returns job state from jobMap)
- `src/app/api/files/[jobId]/route.ts` – `GET /api/files/[jobId]` (streams local PDF for preview, `Content-Type: application/pdf`, `Cache-Control: no-store`)

### Lib (server-side logic)
- `src/lib/utils.ts` – `cn()` (clsx + tailwind-merge)
- `src/lib/job-store.ts` – in-memory `jobMap` and helpers (`createJob`, `setJobSuccess`, `setJobFail`, `getJob`)
- `src/lib/document-ai.ts` – `processWithDocumentAi(pdfBuffer, mimeType)` using @google-cloud/documentai
- `src/lib/n8n-webhook.ts` – `sendToN8n(envelope)` POST to the specified n8n webhook URL
- `src/lib/process-job.ts` – `runJobPipeline(jobId, fileName, pdfBuffer)` (create job → Doc AI → envelope → n8n → store result)
- `src/lib/json-to-csv.ts` – `jsonToCsv(data)`, `downloadCsv(csv, filename)` using papaparse

### Client state & UI
- `src/store/jobs-store.ts` – Zustand store: `jobIds`, `addJob(jobId)`
- `src/components/ui/button.tsx` – Shadcn-style Button (cva, Radix Slot)
- `src/components/ui/card.tsx` – Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter
- `src/components/ui/input.tsx` – Input
- `src/components/ui/badge.tsx` – Badge (variants: success, destructive, etc.)
- `src/components/ui/tooltip.tsx` – Tooltip (Radix), TooltipProvider, TooltipTrigger, TooltipContent
- `src/components/json-viewer.tsx` – structured JSON viewer (objects as cards, arrays as lists)
- `src/components/dashboard-client.tsx` – main dashboard: upload form, jobs table (TanStack Table), preview panel (iframe + JSON viewer), CSV download

### Config
- `components.json` – Shadcn-style config (new-york, slate, CSS variables)
- `tailwind.config.ts` – theme colors from CSS vars, tailwindcss-animate, custom keyframes (spin-slow, glow-pulse)
- `.env.example` – env var names and example values

---

## Folder structure

```
src/
  app/
    api/
      jobs/
        route.ts              # POST /api/jobs
        [jobId]/
          route.ts            # GET /api/jobs/:jobId
      files/
        [jobId]/
          route.ts            # GET /api/files/:jobId
    dashboard/
      page.tsx
    globals.css
    layout.tsx
    page.tsx
  components/
    ui/
      badge.tsx
      button.tsx
      card.tsx
      input.tsx
      tooltip.tsx
    dashboard-client.tsx
    json-viewer.tsx
  lib/
    document-ai.ts
    job-store.ts
    json-to-csv.ts
    n8n-webhook.ts
    process-job.ts
    utils.ts
  store/
    jobs-store.ts
```

---

## How jobMap works

- **Storage:** In-memory `Map<string, JobState>` in `src/lib/job-store.ts`. No DB; state is lost on server restart.
- **JobState:** `{ status: "processing" | "success" | "fail", stage, fileName, localPath?, resultJson?, error?, createdAt }`
- **Flow:**
  1. `POST /api/jobs` writes the uploaded PDF to `./.tmp/uploads/<jobId>.pdf`, creates a job with `createJob(jobId, fileName)`, stores `localPath`, and kicks off `runJobPipeline(...)` (fire-and-forget).
  2. Pipeline: Document AI OCR → build envelope `{ job_id, file: { name, mime_type }, ocr }` → POST to n8n webhook → on success `setJobSuccess(jobId, resultJson)` (raw n8n response), on any error `setJobFail(jobId, errorMessage)`.
  3. `GET /api/jobs/[jobId]` returns `getJob(jobId)` (the current state).
  4. `GET /api/files/[jobId]` uses `job.localPath` to stream the preview PDF from local temp storage.

---

## How to set .env.local

1. Copy `.env.example` to `.env.local`.
2. Set every value; no secrets are exposed to the client.
3. **GCP_SA_PRIVATE_KEY:** Use the full PEM private key. Preserve newlines (e.g. `\n` in the string or a real multi-line value). The code does `GCP_SA_PRIVATE_KEY.replace(/\\n/g, "\n")` so escaped `\n` in the env string is fine.

Example (replace with your real values):

```env
DOC_AI_PROJECT_ID=myproject001-476105
DOC_AI_LOCATION=us
DOC_AI_PROCESSOR_ID=b92989ebe780eb21
GCP_PROJECT_ID=myproject001-476105
GCP_SA_CLIENT_EMAIL=drive-ocr-bot@myproject001-476105.iam.gserviceaccount.com
GCP_SA_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\nYOUR_KEY_HERE\n-----END PRIVATE KEY-----\n"
```

---

## Limitations

- **jobMap is in-memory:** Jobs disappear after server restart. No persistence to DB or file.
- **Single instance:** Not safe for multiple server instances; each has its own jobMap.
- **No auth:** APIs and dashboard have no authentication; protect in production (e.g. auth middleware, VPN).
- **File size:** 10 MB max per PDF (enforced in `POST /api/jobs` and client validation).
- **Local preview storage:** Uploaded PDFs are written to `./.tmp/uploads` for demo preview and are not cleaned up automatically.
- **n8n webhook:** URL is hardcoded in `src/lib/n8n-webhook.ts`; change there or via env if you need to switch.
- **Document AI:** Uses default v1 client and processor name from env; no custom processor version or region override in code.

---

## Drive removal note

- Google Drive integration was removed for local demo compatibility with personal Gmail accounts (service-account uploads to personal My Drive are restricted without Shared Drives).

---

## How to run locally

1. **Install:** `yarn install` (already done if you followed setup).
2. **Env:** Copy `.env.example` to `.env.local` and fill in real GCP/n8n values.
3. **Dev:** `yarn dev` → open http://localhost:3000 (redirects to `/dashboard`).
4. **Use:** Upload a PDF on the dashboard; job appears in the table; poll updates every 2s; when status is success, use “Preview” to see PDF (iframe) and result JSON; “Download CSV” exports the n8n result as CSV (flattened).

No database or external queue is required; the app runs with the configured env and in-memory job map.
