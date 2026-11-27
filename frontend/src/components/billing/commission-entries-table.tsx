"use client";

import * as React from "react";
import Link from "next/link";
import { CalendarIcon, CheckIcon, CoinsIcon, Loader2Icon, XIcon } from "lucide-react";
import type { ColumnsType } from "antd/es/table";

import { parseDjangoErrors } from "@/hooks/use-api";
import { useBulkMarkCommissionsPaid, useCommissionEntries } from "@/hooks/billing/use-commissions";
import { useTableParams, type TableParams, type TableParamsPatch } from "@/hooks/use-table-params";
import { useWorkersStore } from "@/stores/workers-store";
import { BaseTable, PAGE_SIZE_OPTIONS } from "@/components/ui/base-table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { SearchCombobox } from "@/components/ui/search-combobox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import type {
  CommissionEntry,
  CommissionEntryStatus,
  CommissionEntrySummaryParams,
  CommissionEntryType,
} from "@/types/billing/commission";

const DEFAULT_PAGE_SIZE = 10;

export const COMMISSION_TYPE_LABEL: Record<CommissionEntryType, string> = {
  earned: "Earned",
  adjustment: "Adjustment",
  reversal: "Reversal",
};

export const COMMISSION_STATUS_LABEL: Record<CommissionEntryStatus, string> = {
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

type DatePreset = "" | "today" | "yesterday" | "this_month" | "custom";
type PayoutFilter = "" | "true" | "false";

const DATE_PRESETS: readonly string[] = ["today", "yesterday", "this_month", "custom"];
const DATE_PARAM = /^\d{4}-\d{2}-\d{2}$/;

const oneOf = <T extends string>(value: string | undefined, allowed: Record<T, unknown>): T | "" =>
  value && value in allowed ? (value as T) : "";

/**
 * Reads the table state from query-style params, ignoring anything malformed. Keys match the API's
 * filter names, so a link like `?status=pending&date_from=2026-11-01&date_to=2026-11-30` just works;
 * `date` holds a preset (today | yesterday | this_month), and date_from/date_to alone imply "custom".
 */
function parseParams(params: TableParams) {
  const customFrom = DATE_PARAM.test(params.date_from ?? "") ? params.date_from : "";
  const customTo = DATE_PARAM.test(params.date_to ?? "") ? params.date_to : "";
  const datePreset: DatePreset = DATE_PRESETS.includes(params.date ?? "")
    ? (params.date as DatePreset)
    : customFrom || customTo
      ? "custom"
      : "";
  const page = Number(params.page);
  const pageSize = Number(params.page_size);
  return {
    worker: params.worker ?? "",
    type: oneOf<CommissionEntryType>(params.type, COMMISSION_TYPE_LABEL),
    status: oneOf<CommissionEntryStatus>(params.status, COMMISSION_STATUS_LABEL),
    hasPayout: (params.has_payout === "true" || params.has_payout === "false" ? params.has_payout : "") as PayoutFilter,
    datePreset,
    customFrom: datePreset === "custom" ? customFrom : "",
    customTo: datePreset === "custom" ? customTo : "",
    page: Number.isInteger(page) && page > 0 ? page : 1,
    pageSize: PAGE_SIZE_OPTIONS.includes(pageSize) ? pageSize : DEFAULT_PAGE_SIZE,
  };
}

const CLEARED_FILTERS: TableParamsPatch = {
  worker: undefined,
  type: undefined,
  status: undefined,
  has_payout: undefined,
  date: undefined,
  date_from: undefined,
  date_to: undefined,
  page: undefined,
};

export function formatMoney(value: string | number) {
  return parseFloat(String(value)).toLocaleString("en-KE", { minimumFractionDigits: 2 });
}

/** YYYY-MM-DD in local time (toISOString would shift the day before 03:00 in Nairobi). */
const toDateParam = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const fromDateParam = (value: string) => new Date(value + "T00:00:00");

function getDateRange(preset: DatePreset, from: string, to: string): { date_from?: string; date_to?: string } {
  const today = new Date();
  switch (preset) {
    case "today":
      return { date_from: toDateParam(today), date_to: toDateParam(today) };
    case "yesterday": {
      const y = new Date(today);
      y.setDate(y.getDate() - 1);
      return { date_from: toDateParam(y), date_to: toDateParam(y) };
    }
    case "this_month":
      return { date_from: toDateParam(new Date(today.getFullYear(), today.getMonth(), 1)), date_to: toDateParam(today) };
    case "custom":
      return { date_from: from || undefined, date_to: to || undefined };
    default:
      return {};
  }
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
          <Link href={`/dashboard/workers/${entry.worker_detail.id}`} className="text-primary hover:underline">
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
    align: "right",
    render: (_, entry) => <span className="font-semibold tabular-nums whitespace-nowrap">{formatMoney(entry.amount)}</span>,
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
        <div className="tabular-nums whitespace-nowrap">
          {formatMoney(entry.job_detail.amount_paid)}
          <p className="text-xs text-muted-foreground/70">of {formatMoney(entry.job_detail.total_amount)}</p>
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
        {COMMISSION_TYPE_LABEL[entry.type]}
      </Badge>
    ),
  },
  {
    title: "Status",
    key: "status",
    render: (_, entry) => (
      <Badge variant={STATUS_VARIANT[entry.status]} className="text-xs">
        {COMMISSION_STATUS_LABEL[entry.status]}
      </Badge>
    ),
  },
  {
    title: "Job #",
    key: "job",
    responsive: ["md"],
    render: (_, entry) =>
      entry.job_detail ? (
        <Link href={`/dashboard/jobs/${entry.job_detail.id}`} className="font-mono text-primary hover:underline whitespace-nowrap">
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
    render: (_, entry) => <span className="text-muted-foreground">{entry.description || muted}</span>,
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

export interface CommissionEntriesTableProps {
  /** Pin the table to one worker: hides the worker filter and column. */
  workerId?: string;
  title?: string;
  /** Allow selecting pending entries and marking them paid in bulk. */
  selectable?: boolean;
  /** Reports the active filters (without pagination), e.g. to drive a summary alongside the table. */
  onFiltersChange?: (filters: CommissionEntrySummaryParams) => void;
  /** Reports the unfiltered entry total (taken while no filters are applied). */
  onCountChange?: (count: number) => void;
  /**
   * Keep filters and pagination in the URL query string so the view can be linked to, e.g. from reports.
   * Use at most one URL-synced table per page, as they would share the same keys.
   */
  syncUrl?: boolean;
  className?: string;
}

export function CommissionEntriesTable(props: CommissionEntriesTableProps) {
  // useSearchParams needs a Suspense boundary in the App Router.
  return (
    <React.Suspense
      fallback={<div className={cn("h-64 rounded-xl border border-border bg-card animate-pulse", props.className)} />}
    >
      <CommissionEntriesTableInner {...props} />
    </React.Suspense>
  );
}

function CommissionEntriesTableInner({
  workerId,
  title = "Commissions",
  selectable = true,
  onFiltersChange,
  onCountChange,
  syncUrl = false,
  className,
}: CommissionEntriesTableProps) {
  const [rawParams, updateParams] = useTableParams(syncUrl);
  const { worker, type, status, hasPayout, datePreset, customFrom, customTo, page, pageSize } = React.useMemo(
    () => parseParams(rawParams),
    [rawParams],
  );
  const [fromOpen, setFromOpen] = React.useState(false);
  const [toOpen, setToOpen] = React.useState(false);
  const [selectedIds, setSelectedIds] = React.useState<Set<string>>(new Set());

  const { workersAll, workersAllLoading, fetchWorkersAll } = useWorkersStore();
  React.useEffect(() => {
    if (!workerId) fetchWorkersAll();
  }, [workerId, fetchWorkersAll]);
  const workerItems = React.useMemo(
    () => workersAll.map((w) => ({ value: w.id, label: w.name, sublabel: w.phone ?? undefined })),
    [workersAll],
  );

  const filters: CommissionEntrySummaryParams = React.useMemo(
    () => ({
      worker: workerId ?? (worker || undefined),
      type: type || undefined,
      status: status || undefined,
      has_payout: hasPayout === "" ? undefined : hasPayout === "true",
      ...getDateRange(datePreset, customFrom, customTo),
    }),
    [workerId, worker, type, status, hasPayout, datePreset, customFrom, customTo],
  );
  const anyFilterActive = !!((!workerId && worker) || type || status || hasPayout || datePreset);

  // An effect event so an inline callback from the parent doesn't re-fire this on every render.
  const reportFilters = React.useEffectEvent((next: CommissionEntrySummaryParams) => onFiltersChange?.(next));
  React.useEffect(() => reportFilters(filters), [filters]);

  /** New filters show different rows, so start over on page 1 with nothing selected. */
  function changeFilters(patch: TableParamsPatch) {
    updateParams({ ...patch, page: undefined });
    setSelectedIds(new Set());
  }

  const { data, isLoading, isFetching, error } = useCommissionEntries({ ...filters, page, page_size: pageSize });
  const entries = data?.results ?? [];
  const totalCount = data?.count ?? 0;

  React.useEffect(() => {
    if (data && !anyFilterActive && !isFetching) onCountChange?.(data.count);
  }, [data, anyFilterActive, isFetching, onCountChange]);

  const markPaid = useBulkMarkCommissionsPaid();
  const markPaidError = markPaid.error ? parseDjangoErrors(markPaid.error).map((e) => e.message).join(" ") : null;

  function handleMarkPaid() {
    markPaid.mutate({ ids: [...selectedIds] }, { onSuccess: () => setSelectedIds(new Set()) });
  }

  function clearFilters() {
    updateParams(CLEARED_FILTERS);
    setSelectedIds(new Set());
  }

  const columns = React.useMemo(
    () => (workerId ? COLUMNS.filter((col) => col.key !== "worker") : COLUMNS),
    [workerId],
  );

  return (
    <div className={cn("rounded-xl border border-border overflow-hidden bg-card", className)}>
      <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between px-4 md:px-5 py-4 border-b border-border bg-muted/30">
        <div className="flex items-center gap-2 shrink-0">
          <CoinsIcon className="size-4 text-muted-foreground" />
          <p className="text-sm font-medium">{title}</p>
          {data && anyFilterActive && <span className="text-xs text-muted-foreground">({totalCount} matching)</span>}
        </div>

        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center xl:justify-end">
          {!workerId && (
            <SearchCombobox
              items={workerItems}
              value={worker}
              onSelect={(v) => changeFilters({ worker: v })}
              placeholder="All workers"
              searchPlaceholder="Search workers..."
              loading={workersAllLoading}
              emptyText="No workers found"
              className="col-span-2 h-9 text-xs sm:w-44"
            />
          )}

          <Select value={type} onValueChange={(v) => changeFilters({ type: v })}>
            <SelectTrigger className="h-9 w-full sm:w-32 text-xs">
              <SelectValue placeholder="All types" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="">All types</SelectItem>
              {Object.entries(COMMISSION_TYPE_LABEL).map(([value, label]) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={status} onValueChange={(v) => changeFilters({ status: v })}>
            <SelectTrigger className="h-9 w-full sm:w-32 text-xs">
              <SelectValue placeholder="All statuses" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="">All statuses</SelectItem>
              {Object.entries(COMMISSION_STATUS_LABEL).map(([value, label]) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={hasPayout} onValueChange={(v) => changeFilters({ has_payout: v })}>
            <SelectTrigger className="h-9 w-full sm:w-36 text-xs">
              <SelectValue placeholder="All payouts" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="">All payouts</SelectItem>
              <SelectItem value="true">Paid out</SelectItem>
              <SelectItem value="false">Not paid out</SelectItem>
            </SelectContent>
          </Select>

          <Select
            value={datePreset}
            onValueChange={(v) =>
              changeFilters(
                v === "custom"
                  ? { date: v }
                  : { date: v, date_from: undefined, date_to: undefined },
              )
            }
          >
            <SelectTrigger className="h-9 w-full sm:w-32 text-xs">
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
            <div className="col-span-2 flex items-center gap-1">
              <Popover open={fromOpen} onOpenChange={setFromOpen}>
                <PopoverTrigger asChild>
                  <Button variant="outline" size="sm" className="h-9 flex-1 sm:flex-none gap-1.5 text-xs">
                    <CalendarIcon className="size-3.5" />
                    {customFrom
                      ? fromDateParam(customFrom).toLocaleDateString("en-KE", { day: "numeric", month: "short" })
                      : "From"}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar
                    mode="single"
                    selected={customFrom ? fromDateParam(customFrom) : undefined}
                    onSelect={(d) => {
                      if (!d) return;
                      changeFilters({ date: "custom", date_from: toDateParam(d) });
                      setFromOpen(false);
                    }}
                    disabled={(d) => (customTo ? d > fromDateParam(customTo) : false)}
                    initialFocus
                  />
                </PopoverContent>
              </Popover>
              <span className="text-xs text-muted-foreground">–</span>
              <Popover open={toOpen} onOpenChange={setToOpen}>
                <PopoverTrigger asChild>
                  <Button variant="outline" size="sm" className="h-9 flex-1 sm:flex-none gap-1.5 text-xs">
                    <CalendarIcon className="size-3.5" />
                    {customTo
                      ? fromDateParam(customTo).toLocaleDateString("en-KE", { day: "numeric", month: "short" })
                      : "To"}
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar
                    mode="single"
                    selected={customTo ? fromDateParam(customTo) : undefined}
                    onSelect={(d) => {
                      if (!d) return;
                      changeFilters({ date: "custom", date_to: toDateParam(d) });
                      setToOpen(false);
                    }}
                    disabled={(d) => (customFrom ? d < fromDateParam(customFrom) : false)}
                    initialFocus
                  />
                </PopoverContent>
              </Popover>
            </div>
          )}

          {anyFilterActive && (
            <Button variant="ghost" size="sm" className="h-9 text-xs" onClick={clearFilters}>
              <XIcon />
              Clear
            </Button>
          )}
        </div>
      </div>

      {selectable && selectedIds.size > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 md:px-5 py-2.5 border-b border-border bg-primary/5 text-sm">
          <span>
            <span className="font-medium">
              {selectedIds.size} {selectedIds.size === 1 ? "entry" : "entries"} selected
            </span>
            {markPaidError && <span className="ml-2 text-xs text-destructive">{markPaidError}</span>}
          </span>
          <div className="flex gap-2">
            <Button variant="ghost" size="sm" disabled={markPaid.isPending} onClick={() => setSelectedIds(new Set())}>
              <XIcon />
              Clear
            </Button>
            <Button size="sm" disabled={markPaid.isPending} onClick={handleMarkPaid}>
              {markPaid.isPending ? <Loader2Icon className="animate-spin" /> : <CheckIcon />}
              Mark as Paid
            </Button>
          </div>
        </div>
      )}

      {error ? (
        <p className="p-5 text-sm text-destructive">Failed to load commissions.</p>
      ) : (
        <BaseTable<CommissionEntry>
          rowKey="id"
          columns={columns}
          dataSource={entries}
          loading={isLoading || isFetching}
          locale={{
            emptyText: (
              <div className="flex flex-col items-center justify-center py-8 text-center">
                <CoinsIcon className="size-8 text-muted-foreground/40 mb-2" />
                <p className="text-sm text-muted-foreground">
                  {anyFilterActive ? "No commissions match these filters." : "No commission entries yet."}
                </p>
              </div>
            ),
          }}
          rowSelection={
            selectable
              ? {
                  selectedRowKeys: [...selectedIds],
                  getCheckboxProps: (entry) => ({
                    disabled: entry.status !== "pending",
                    "aria-label": `Select entry ${entry.id}`,
                  }),
                  onChange: (keys) => setSelectedIds(new Set(keys.map(String))),
                }
              : undefined
          }
          pagination={{
            current: page,
            pageSize,
            total: totalCount,
            onChange: (nextPage, nextSize) => {
              setSelectedIds(new Set());
              const sizeChanged = nextSize !== pageSize;
              updateParams({
                page: sizeChanged || nextPage === 1 ? undefined : String(nextPage),
                page_size: nextSize === DEFAULT_PAGE_SIZE ? undefined : String(nextSize),
              });
            },
          }}
        />
      )}
    </div>
  );
}
