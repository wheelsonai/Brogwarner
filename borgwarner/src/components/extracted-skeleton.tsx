"use client";

import React from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export function ExtractedSkeleton() {
  return (
    <Card className="rounded-2xl border border-border bg-card">
      <CardHeader className="pb-3">
        <CardTitle className="text-base text-foreground">
          <Skeleton className="h-5 w-2/5" />
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="flex flex-wrap gap-2">
          <Skeleton className="h-7 w-28 rounded-full" />
          <Skeleton className="h-7 w-24 rounded-full" />
          <Skeleton className="h-7 w-36 rounded-full" />
        </div>

        <div className="rounded-xl border border-border/60">
          {Array.from({ length: 10 }).map((_, index) => (
            <div
              key={index}
              className={
                index === 9
                  ? "grid grid-cols-2 gap-4 px-3 py-2"
                  : "grid grid-cols-2 gap-4 border-b border-border/60 px-3 py-2"
              }
            >
              <Skeleton className="h-4 w-[30%]" />
              <Skeleton className="h-4 w-[40%]" />
            </div>
          ))}
        </div>

        <div className="rounded-xl border border-border/60 p-3">
          <Skeleton className="h-5 w-1/3" />
          <div className="mt-3 space-y-2">
            <Skeleton className="h-8 w-full" />
            {Array.from({ length: 4 }).map((_, index) => (
              <Skeleton key={index} className="h-7 w-full" />
            ))}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
