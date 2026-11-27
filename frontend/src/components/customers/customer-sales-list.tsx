"use client";

import * as React from "react";
import Link from "next/link";
import { FileTextIcon, ReceiptIcon, XIcon } from "lucide-react";

import { useApiQuery } from "@/hooks/use-api";
import { CreditSaleBadge, PAYMENT_LABEL } from "@/components/jobs/job-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CreateInvoiceDialog } from "@/components/customers/create-invoice-dialog";
import { BaseTable } from "@/components/ui/base-table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Grid } from "antd";
import type { ColumnsType } from "antd/es/table";
import type { Job, JobListParams, JobListResponse, PaymentStatus } from "@/types/jobs/job";

const DEFAULT_PAGE_SIZE = 10;

const PAYMENT_VARIANT: Record<PaymentStatus, React.ComponentProps<typeof Badge>["variant"]> = {
  unpaid: "destructive",
  partially_paid: "outline",
  paid: "default",
  refunded: "secondary",
};

type SaleType = "" | "credit" | "non_credit";

/** Credit sales that are still open and not yet billed on an active invoice. */
const isInvoiceable = (job: Job) => job.is_credit_sale && job.status !== "cancelled" && !job.invoice_number;

const buildQuery = (params: object): string => {
  const qs = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") qs.set(key, String(value));
  }
  return qs.toString();
};

const COLUMNS: ColumnsType<Job> = [
  {
    title: "Job",
    key: "job",
    render: (_, job) => (
      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <Link href={`/dashboard/jobs/${job.id}`} className="font-mono font-medium whitespace-nowrap hover:underline">
          {job.job_number}
        </Link>
        {job.is_credit_sale && <CreditSaleBadge />}
        {job.invoice_number && (
          <Badge variant="secondary" className="font-mono text-xs">
            {job.invoice_number}
          </Badge>
        )}
      </span>
    ),
  },
  {
    title: "Date",
    key: "date",
    responsive: ["sm"],
    render: (_, job) => (
      <span className="text-muted-foreground whitespace-nowrap">{new Date(job.created_at).toLocaleDateString()}</span>
    ),
  },
  {
    title: "Vehicle",
    key: "vehicle",
    responsive: ["md"],
    render: (_, job) =>
      job.vehicle?.plate_number ? (
        <span className="font-mono text-muted-foreground">{job.vehicle.plate_number}</span>
      ) : (
        <span className="text-muted-foreground/50">—</span>
      ),
  },
  {
    title: "Total",
    key: "total",
    align: "right",
    render: (_, job) => <span className="font-medium whitespace-nowrap">KES {job.total_amount}</span>,
  },
  {
    title: "Paid",
    key: "paid",
    align: "right",
    responsive: ["sm"],
    render: (_, job) => <span className="text-muted-foreground whitespace-nowrap">KES {job.amount_paid}</span>,
  },
  {
    title: "Payment",
    key: "payment",
    render: (_, job) => (
      <Badge variant={PAYMENT_VARIANT[job.payment_status]} className="text-xs whitespace-nowrap">
        {PAYMENT_LABEL[job.payment_status]}
      </Badge>
    ),
  },
];

interface CustomerSalesListProps {
  customerId: string;
  /** Reports the unfiltered sales total (taken while no filters are applied). */
  onCountChange?: (count: number) => void;
}

export function CustomerSalesList({ customerId, onCountChange }: CustomerSalesListProps) {
  const [saleType, setSaleType] = React.useState<SaleType>("");
  const [paymentStatus, setPaymentStatus] = React.useState<PaymentStatus | "">("");
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(DEFAULT_PAGE_SIZE);
  // Kept across pages and filters so sales can be picked from anywhere in the list.
  const [selected, setSelected] = React.useState<Map<string, Job>>(new Map());
  const [invoiceOpen, setInvoiceOpen] = React.useState(false);
  const screens = Grid.useBreakpoint();
  // On phones a set Job width lets the badges wrap under the job number instead of forcing a horizontal scroll.
  const columns = React.useMemo(
    () => COLUMNS.map((col) => (col.key === "job" && !screens.md ? { ...col, width: 130 } : col)),
    [screens.md],
  );

  const params: JobListParams & { page_size: number } = {
    customer: customerId,
    is_credit_sale: saleType === "" ? undefined : saleType === "credit",
    payment_status: paymentStatus || undefined,
    page,
    page_size: pageSize,
  };
  const { data, isLoading, isFetching, error } = useApiQuery<JobListResponse>(`/jobs/?${buildQuery(params)}`, {
    queryKey: ["customer-sales", params],
    placeholderData: (prev) => prev,
  });

  const sales = data?.results ?? [];
  const totalCount = data?.count ?? 0;
  const unfiltered = saleType === "" && paymentStatus === "";

  React.useEffect(() => {
    if (data && unfiltered && !isFetching) onCountChange?.(data.count);
  }, [data, unfiltered, isFetching, onCountChange]);

  const selectedJobs = [...selected.values()];
  const selectedTotal = selectedJobs.reduce((sum, j) => sum + Number(j.total_amount), 0);
  const selectedBalance = selectedJobs.reduce((sum, j) => sum + Number(j.total_amount) - Number(j.amount_paid), 0);

  function updateSelection(jobs: Job[], checked: boolean) {
    setSelected((prev) => {
      const next = new Map(prev);
      for (const job of jobs) {
        if (!job || !isInvoiceable(job)) continue;
        if (checked) next.set(job.id, job);
        else next.delete(job.id);
      }
      return next;
    });
  }

  function changeFilter<T>(setter: (v: T) => void) {
    return (value: T) => {
      setter(value);
      setPage(1);
    };
  }

  return (
    <div className="rounded-xl border border-border overflow-hidden bg-card">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between px-4 md:px-5 py-4 border-b border-border bg-muted/30">
        <div className="flex items-center gap-2">
          <ReceiptIcon className="size-4 text-muted-foreground" />
          <p className="text-sm font-medium">Sales</p>
          {data && !unfiltered && <span className="text-xs text-muted-foreground">({totalCount} matching)</span>}
        </div>
        <div className="flex gap-2">
          <Select value={saleType} onValueChange={changeFilter((v) => setSaleType(v as SaleType))}>
            <SelectTrigger className="h-9 flex-1 sm:flex-none sm:w-36 text-xs">
              <SelectValue placeholder="All sales" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="">All sales</SelectItem>
              <SelectItem value="credit">Credit sales</SelectItem>
              <SelectItem value="non_credit">Non-credit sales</SelectItem>
            </SelectContent>
          </Select>
          <Select
            value={paymentStatus}
            onValueChange={changeFilter((v) => setPaymentStatus(v as PaymentStatus | ""))}
          >
            <SelectTrigger className="h-9 flex-1 sm:flex-none sm:w-36 text-xs">
              <SelectValue placeholder="All payments" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="">All payments</SelectItem>
              <SelectItem value="unpaid">Unpaid</SelectItem>
              <SelectItem value="partially_paid">Partially Paid</SelectItem>
              <SelectItem value="paid">Paid</SelectItem>
              <SelectItem value="refunded">Refunded</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {selected.size > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 md:px-5 py-2.5 border-b border-border bg-primary/5 text-sm">
          <span>
            <span className="font-medium">{selected.size} selected</span>
            <span className="text-muted-foreground">
              {" "}· KES {selectedTotal.toLocaleString()} · balance KES {Math.max(selectedBalance, 0).toLocaleString()}
            </span>
          </span>
          <div className="flex gap-2">
            <Button variant="ghost" size="sm" onClick={() => setSelected(new Map())}>
              <XIcon />
              Clear
            </Button>
            <Button size="sm" onClick={() => setInvoiceOpen(true)}>
              <FileTextIcon />
              Create invoice
            </Button>
          </div>
        </div>
      )}

      {error ? (
        <p className="p-5 text-sm text-destructive">Failed to load sales.</p>
      ) : (
        <BaseTable<Job>
          rowKey="id"
          columns={columns}
          dataSource={sales}
          loading={isLoading || isFetching}
          locale={{
            emptyText: (
              <div className="flex flex-col items-center justify-center py-8 text-center">
                <ReceiptIcon className="size-8 text-muted-foreground/40 mb-2" />
                <p className="text-sm text-muted-foreground">
                  {saleType || paymentStatus ? "No sales match these filters." : "No sales yet."}
                </p>
              </div>
            ),
          }}
          rowSelection={{
            selectedRowKeys: [...selected.keys()],
            preserveSelectedRowKeys: true,
            getCheckboxProps: (job) => ({
              disabled: !isInvoiceable(job),
              "aria-label": `Select ${job.job_number}`,
            }),
            onSelect: (job, checked) => updateSelection([job], checked),
            onSelectAll: (checked, _rows, changeRows) => updateSelection(changeRows, checked),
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
      )}

      <CreateInvoiceDialog
        open={invoiceOpen}
        onOpenChange={setInvoiceOpen}
        customerId={customerId}
        jobs={selectedJobs}
        onCreated={() => setSelected(new Map())}
      />
    </div>
  );
}
