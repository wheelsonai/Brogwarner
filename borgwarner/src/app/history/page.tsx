import { Suspense } from "react";
import { AppShell } from "@/components/app-shell";
import { HistoryClient } from "@/components/history-client";

function HistoryFallback() {
  return (
    <div className="container mx-auto max-w-7xl p-6 flex items-center justify-center min-h-[50vh]">
      <p className="text-muted-foreground">Loading…</p>
    </div>
  );
}

export default function HistoryPage() {
  return (
    <AppShell>
      <Suspense fallback={<HistoryFallback />}>
        <HistoryClient />
      </Suspense>
    </AppShell>
  );
}
