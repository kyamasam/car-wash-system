"use client";

import * as React from "react";
import Link from "next/link";
import { CoinsIcon, ReceiptIcon } from "lucide-react";

import { useCommissionSummary } from "@/hooks/billing/use-commissions";
import { CommissionEntriesTable, formatMoney } from "@/components/billing/commission-entries-table";
import { Skeleton } from "@/components/ui/skeleton";
import type { CommissionEntrySummaryParams } from "@/types/billing/commission";
import { PageHeader } from "@/components/layout/page-header";

export default function CommissionsPage() {
  // Mirrors the table's filters so the summary always describes the rows shown.
  const [filters, setFilters] = React.useState<CommissionEntrySummaryParams | null>(null);
  const { data: summary, isLoading: summaryLoading } = useCommissionSummary(filters ?? {});

  const totalAmount = parseFloat(summary?.total_amount ?? "0");
  const workerTotals = summary?.workers ?? [];

  return (
    <div className="flex flex-col gap-3 md:gap-6 md:p-6">
      <PageHeader title="Commissions" />

      {/* Summary strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
        <div className="rounded-xl border border-border bg-card p-4 flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
            <CoinsIcon className="size-4 text-primary" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Total Amount</p>
            <p className="text-lg font-semibold">{formatMoney(totalAmount)}</p>
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4 flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
            <ReceiptIcon className="size-4 text-primary" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Entries</p>
            <p className="text-lg font-semibold">{summary?.count ?? 0}</p>
          </div>
        </div>
      </div>

      {/* Per-worker totals */}
      {summaryLoading && !summary ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-[76px] w-full rounded-xl" />
          ))}
        </div>
      ) : workerTotals.length > 0 ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          {workerTotals.map((w) => (
            <div key={w.worker_id} className="rounded-xl border border-border bg-card p-4 flex flex-col gap-1 min-w-0">
              <Link href={`/dashboard/workers/${w.worker_id}`} className="text-xs text-primary hover:underline truncate">
                {w.name}
              </Link>
              <p className="text-lg font-semibold tabular-nums">{formatMoney(w.total)}</p>
              <p className="text-xs text-muted-foreground">
                {w.count} {w.count === 1 ? "entry" : "entries"}
              </p>
            </div>
          ))}
        </div>
      ) : null}

      <CommissionEntriesTable title="Commission entries" onFiltersChange={setFilters} />
    </div>
  );
}
