"use client";

import * as React from "react";
import Link from "next/link";
import {
  CoinsIcon,
  CalendarIcon,
  ReceiptIcon,
  CheckIcon,
  Loader2Icon,
} from "lucide-react";

import { useBillingStore } from "@/stores/billing-store";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import type {
  CommissionEntry,
  CommissionEntryType,
  CommissionEntryStatus,
} from "@/types/billing/commission";
import { PageHeader } from "@/components/layout/page-header";
import { BaseTable } from "@/components/ui/base-table";
import type { ColumnsType } from "antd/es/table";

const TYPE_LABEL: Record<CommissionEntryType, string> = {
  earned: "Earned",
  adjustment: "Adjustment",
  reversal: "Reversal",
};

const STATUS_LABEL: Record<CommissionEntryStatus, string> = {
  pending: "Pending",
  paid: "Paid",
  void: "Void",
};

const TYPE_VARIANT: Record<CommissionEntryType, React.ComponentProps<typeof Badge>["variant"]> = {
  earned: "default",
  adjustment: "secondary",
  reversal: "destructive",
};

const STATUS_VARIANT: Record<CommissionEntryStatus, React.ComponentProps<typeof Badge>["variant"]> = {
  pending: "outline",
  paid: "default",
  void: "secondary",
};

const DEFAULT_PAGE_SIZE = 10;

function formatMoney(value: string | number) {
  return parseFloat(String(value)).toLocaleString("en-KE", { minimumFractionDigits: 2 });
}

function formatCalculation(entry: CommissionEntry): { label: string; detail: string } | null {
  if (!entry.commission_type || entry.commission_value == null) return null;
  const value = parseFloat(entry.commission_value);
  if (entry.commission_type === "percentage") {
    return {
      label: `${value}%`,
      detail: entry.base_amount != null ? `of ${formatMoney(entry.base_amount)}` : "Percentage",
    };
  }
  return { label: formatMoney(value), detail: "Fixed amount" };
}

const muted = <span className="text-muted-foreground/40">—</span>;

const COLUMNS: ColumnsType<CommissionEntry> = [
  {
    title: "Date",
    key: "date",
    render: (_, entry) => (
      <div className="text-muted-foreground whitespace-nowrap">
        {new Date(entry.earned_at).toLocaleDateString("en-KE", {
          day: "numeric",
          month: "short",
          year: "numeric",
        })}
        <p className="text-xs text-muted-foreground/70">
          {new Date(entry.earned_at).toLocaleTimeString("en-KE", {
            hour: "2-digit",
            minute: "2-digit",
          })}
        </p>
      </div>
    ),
  },
  {
    title: "Worker",
    key: "worker",
    render: (_, entry) =>
      entry.worker_detail ? (
        <>
          <Link
            href={`/dashboard/workers/${entry.worker_detail.id}`}
            className="text-primary hover:underline"
          >
            {entry.worker_detail.name}
          </Link>
          {entry.worker_detail.phone && (
            <p className="text-xs text-muted-foreground/70">{entry.worker_detail.phone}</p>
          )}
        </>
      ) : (
        muted
      ),
  },
  {
    title: "Amount",
    key: "amount",
    render: (_, entry) => (
      <span className="font-semibold tabular-nums">{formatMoney(entry.amount)}</span>
    ),
  },
  {
    title: "Calculation",
    key: "calculation",
    responsive: ["sm"],
    render: (_, entry) => {
      const calc = formatCalculation(entry);
      return calc ? (
        <>
          <Badge variant="outline" className="text-xs tabular-nums">
            {calc.label}
          </Badge>
          <p className="text-xs text-muted-foreground/70 mt-0.5">{calc.detail}</p>
        </>
      ) : (
        muted
      );
    },
  },
  {
    title: "Customer Paid",
    key: "customer_paid",
    responsive: ["md"],
    render: (_, entry) =>
      entry.job_detail ? (
        <div className="tabular-nums">
          {formatMoney(entry.job_detail.amount_paid)}
          <p className="text-xs text-muted-foreground/70">
            of {formatMoney(entry.job_detail.total_amount)}
          </p>
        </div>
      ) : (
        muted
      ),
  },
  {
    title: "Type",
    key: "type",
    responsive: ["sm"],
    render: (_, entry) => (
      <Badge variant={TYPE_VARIANT[entry.type]} className="text-xs">
        {TYPE_LABEL[entry.type]}
      </Badge>
    ),
  },
  {
    title: "Status",
    key: "status",
    responsive: ["sm"],
    render: (_, entry) => (
      <Badge variant={STATUS_VARIANT[entry.status]} className="text-xs">
        {STATUS_LABEL[entry.status]}
      </Badge>
    ),
  },
  {
    title: "Job #",
    key: "job",
    responsive: ["md"],
    render: (_, entry) =>
      entry.job_detail ? (
        <Link
          href={`/dashboard/jobs/${entry.job_detail.id}`}
          className="text-primary hover:underline"
        >
          {entry.job_detail.job_number}
        </Link>
      ) : (
        muted
      ),
  },
  {
    title: "Description",
    key: "description",
    responsive: ["lg"],
    ellipsis: true,
    render: (_, entry) => (
      <span className="text-muted-foreground">{entry.description || muted}</span>
    ),
  },
  {
    title: "Payout",
    key: "payout",
    responsive: ["lg"],
    render: (_, entry) =>
      entry.payout ? (
        <Badge variant="default" className="text-xs">
          Paid Out
        </Badge>
      ) : (
        muted
      ),
  },
];

export default function CommissionsPage() {
  const {
    commissionEntriesList,
    commissionEntriesListLoading,
    fetchCommissionEntries,
    bulkMarkPaid,
    bulkMarkPaidLoading,
    bulkMarkPaidError,
    commissionSummary,
    commissionSummaryLoading,
    fetchCommissionSummary,
  } = useBillingStore();

  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(DEFAULT_PAGE_SIZE);
  const [type, setType] = React.useState<CommissionEntryType | "">("");
  const [status, setStatus] = React.useState<CommissionEntryStatus | "">("");
  const [hasPayout, setHasPayout] = React.useState<"true" | "false" | "">("");
  const [datePreset, setDatePreset] = React.useState<
    "today" | "yesterday" | "this_month" | "custom" | ""
  >("");
  const [customFrom, setCustomFrom] = React.useState("");
  const [customTo, setCustomTo] = React.useState("");
  const [fromOpen, setFromOpen] = React.useState(false);
  const [toOpen, setToOpen] = React.useState(false);

  const [selectedIds, setSelectedIds] = React.useState<Set<string>>(new Set());

  function getDateRange(): { date_from?: string; date_to?: string } {
    if (!datePreset) return {};
    const today = new Date();
    const fmt = (d: Date) => d.toISOString().split("T")[0];
    if (datePreset === "today") {
      return { date_from: fmt(today), date_to: fmt(today) };
    }
    if (datePreset === "yesterday") {
      const y = new Date(today);
      y.setDate(y.getDate() - 1);
      return { date_from: fmt(y), date_to: fmt(y) };
    }
    if (datePreset === "this_month") {
      const start = new Date(today.getFullYear(), today.getMonth(), 1);
      return { date_from: fmt(start), date_to: fmt(today) };
    }
    if (datePreset === "custom") {
      return {
        date_from: customFrom || undefined,
        date_to: customTo || undefined,
      };
    }
    return {};
  }

  function getFilterParams() {
    return {
      type: type || undefined,
      status: status || undefined,
      has_payout: hasPayout !== "" ? hasPayout === "true" : undefined,
      ...getDateRange(),
    };
  }

  function getCurrentParams() {
    return { page, page_size: pageSize, ...getFilterParams() };
  }

  const anyFilterActive = !!(type || status || hasPayout || datePreset);

  function clearFilters() {
    setType("");
    setStatus("");
    setHasPayout("");
    setDatePreset("");
    setCustomFrom("");
    setCustomTo("");
    setPage(1);
  }

  React.useEffect(() => {
    setPage(1);
    setSelectedIds(new Set());
  }, [type, status, hasPayout, datePreset, customFrom, customTo]);

  React.useEffect(() => {
    setSelectedIds(new Set());
  }, [page, pageSize]);

  React.useEffect(() => {
    fetchCommissionEntries(getCurrentParams());
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, pageSize, type, status, hasPayout, datePreset, customFrom, customTo]);

  React.useEffect(() => {
    fetchCommissionSummary(getFilterParams());
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type, status, hasPayout, datePreset, customFrom, customTo]);

  const entries = commissionEntriesList?.results ?? [];
  const totalCount = commissionEntriesList?.count ?? 0;

  const totalAmount = parseFloat(commissionSummary?.total_amount ?? "0");
  const workerTotals = commissionSummary?.workers ?? [];

  async function handleBulkMarkPaid() {
    const ids = Array.from(selectedIds);
    const ok = await bulkMarkPaid(ids);
    if (ok) {
      setSelectedIds(new Set());
      fetchCommissionEntries(getCurrentParams());
      fetchCommissionSummary(getFilterParams());
    }
  }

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
            <p className="text-lg font-semibold">
              {totalAmount.toLocaleString("en-KE", { minimumFractionDigits: 2 })}
            </p>
          </div>
        </div>
        <div className="rounded-xl border border-border bg-card p-4 flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
            <ReceiptIcon className="size-4 text-primary" />
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Entries</p>
            <p className="text-lg font-semibold">{totalCount}</p>
          </div>
        </div>
      </div>

      {/* Filter bar */}
      <div className="flex flex-wrap items-center gap-2">
        <Select
          value={type}
          onValueChange={(v) => setType(v as CommissionEntryType | "")}
        >
          <SelectTrigger className="h-9 w-full sm:w-36 text-xs">
            <SelectValue placeholder="All types" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="">All types</SelectItem>
            <SelectItem value="earned">Earned</SelectItem>
            <SelectItem value="adjustment">Adjustment</SelectItem>
            <SelectItem value="reversal">Reversal</SelectItem>
          </SelectContent>
        </Select>

        <Select
          value={status}
          onValueChange={(v) => setStatus(v as CommissionEntryStatus | "")}
        >
          <SelectTrigger className="h-9 w-full sm:w-32 text-xs">
            <SelectValue placeholder="All statuses" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="">All statuses</SelectItem>
            <SelectItem value="pending">Pending</SelectItem>
            <SelectItem value="paid">Paid</SelectItem>
            <SelectItem value="void">Void</SelectItem>
          </SelectContent>
        </Select>

        <Select
          value={hasPayout}
          onValueChange={(v) => setHasPayout(v as "true" | "false" | "")}
        >
          <SelectTrigger className="h-9 w-full sm:w-32 text-xs">
            <SelectValue placeholder="Payout" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="">All payouts</SelectItem>
            <SelectItem value="true">Paid out</SelectItem>
            <SelectItem value="false">Not paid out</SelectItem>
          </SelectContent>
        </Select>

        <Select
          value={datePreset}
          onValueChange={(v) => {
            setDatePreset(v as typeof datePreset);
            if (v !== "custom") {
              setCustomFrom("");
              setCustomTo("");
            }
          }}
        >
          <SelectTrigger className="h-9 w-full sm:w-36 text-xs">
            <SelectValue placeholder="All dates" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="">All dates</SelectItem>
            <SelectItem value="today">Today</SelectItem>
            <SelectItem value="yesterday">Yesterday</SelectItem>
            <SelectItem value="this_month">This Month</SelectItem>
            <SelectItem value="custom">Custom</SelectItem>
          </SelectContent>
        </Select>

        {datePreset === "custom" && (
          <div className="flex items-center gap-1">
            <Popover open={fromOpen} onOpenChange={setFromOpen}>
              <PopoverTrigger asChild>
                <Button variant="outline" size="sm" className="h-8 gap-1.5 text-xs">
                  <CalendarIcon className="w-3.5 h-3.5" />
                  {customFrom
                    ? new Date(customFrom + "T00:00:00").toLocaleDateString("en-KE", {
                        day: "numeric",
                        month: "short",
                      })
                    : "From"}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="start">
                <Calendar
                  mode="single"
                  selected={customFrom ? new Date(customFrom + "T00:00:00") : undefined}
                  onSelect={(d) => {
                    if (!d) return;
                    setCustomFrom(d.toISOString().split("T")[0]);
                    setFromOpen(false);
                  }}
                  disabled={(d) =>
                    customTo ? d > new Date(customTo + "T00:00:00") : false
                  }
                />
              </PopoverContent>
            </Popover>

            <span className="text-muted-foreground text-xs">to</span>

            <Popover open={toOpen} onOpenChange={setToOpen}>
              <PopoverTrigger asChild>
                <Button variant="outline" size="sm" className="h-8 gap-1.5 text-xs">
                  <CalendarIcon className="w-3.5 h-3.5" />
                  {customTo
                    ? new Date(customTo + "T00:00:00").toLocaleDateString("en-KE", {
                        day: "numeric",
                        month: "short",
                      })
                    : "To"}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="start">
                <Calendar
                  mode="single"
                  selected={customTo ? new Date(customTo + "T00:00:00") : undefined}
                  onSelect={(d) => {
                    if (!d) return;
                    setCustomTo(d.toISOString().split("T")[0]);
                    setToOpen(false);
                  }}
                  disabled={(d) =>
                    customFrom ? d < new Date(customFrom + "T00:00:00") : false
                  }
                  initialFocus
                />
              </PopoverContent>
            </Popover>
          </div>
        )}

        {anyFilterActive && (
          <Button variant="ghost" size="sm" className="h-8 text-xs" onClick={clearFilters}>
            Clear
          </Button>
        )}
      </div>

      {/* Bulk action bar */}
      {selectedIds.size > 0 && (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between rounded-lg border border-primary/30 bg-primary/5 px-3 sm:px-4 py-2.5">
          <p className="text-sm font-medium">
            {selectedIds.size} {selectedIds.size === 1 ? "entry" : "entries"} selected
          </p>
          <div className="flex items-center gap-2">
            {bulkMarkPaidError && (
              <p className="text-xs text-destructive">{bulkMarkPaidError}</p>
            )}
            <Button
              size="sm"
              className="h-8 gap-1.5 text-xs"
              disabled={bulkMarkPaidLoading}
              onClick={handleBulkMarkPaid}
            >
              {bulkMarkPaidLoading ? (
                <Loader2Icon className="size-3.5 animate-spin" />
              ) : (
                <CheckIcon className="size-3.5" />
              )}
              Mark as Paid
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="h-8 text-xs"
              disabled={bulkMarkPaidLoading}
              onClick={() => setSelectedIds(new Set())}
            >
              Clear
            </Button>
          </div>
        </div>
      )}

      {/* Per-worker totals */}
      {commissionSummaryLoading && !commissionSummary ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-[76px] w-full rounded-xl" />
          ))}
        </div>
      ) : workerTotals.length > 0 ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          {workerTotals.map((w) => (
            <div
              key={w.worker_id}
              className="rounded-xl border border-border bg-card p-4 flex flex-col gap-1 min-w-0"
            >
              <Link
                href={`/dashboard/workers/${w.worker_id}`}
                className="text-xs text-primary hover:underline truncate"
              >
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

      {/* Table */}
      <BaseTable<CommissionEntry>
        rowKey="id"
        columns={COLUMNS}
        dataSource={entries}
        loading={commissionEntriesListLoading}
        locale={{
          emptyText: (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <CoinsIcon className="size-10 text-muted-foreground/50 mb-3" />
              <p className="text-sm font-medium text-muted-foreground">
                No commission entries found
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                {anyFilterActive
                  ? "Try adjusting your filters."
                  : "Commission entries will appear here once workers complete jobs."}
              </p>
            </div>
          ),
        }}
        rowSelection={{
          selectedRowKeys: [...selectedIds],
          getCheckboxProps: (entry) => ({
            disabled: entry.status !== "pending",
            "aria-label": `Select entry ${entry.id}`,
          }),
          onChange: (keys) => setSelectedIds(new Set(keys.map(String))),
        }}
        pagination={{
          current: page,
          pageSize,
          total: totalCount,
          onChange: (nextPage, nextSize) => {
            if (nextSize !== pageSize) {
              setPageSize(nextSize);
              setPage(1);
            } else {
              setPage(nextPage);
            }
          },
        }}
      />
    </div>
  );
}
