import { Suspense } from "react";
import { AppShell } from "@/components/app-shell";
import { DashboardClient } from "@/components/dashboard-client";

function DashboardFallback() {
  return (
    <div className="container mx-auto max-w-7xl p-6 flex items-center justify-center min-h-[50vh]">
      <p className="text-muted-foreground">Loading…</p>
    </div>
  );
}

export default function DashboardPage() {
  return (
    <AppShell>
      <Suspense fallback={<DashboardFallback />}>
        <DashboardClient />
      </Suspense>
    </AppShell>
  );
}
