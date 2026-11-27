"use client";

import * as React from "react";
import Link from "next/link";
import { FileTextIcon, ReceiptIcon, XIcon } from "lucide-react";

import { useApiQuery } from "@/hooks/use-api";
import { CreditSaleBadge, PAYMENT_LABEL } from "@/components/jobs/job-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { CreateInvoiceDialog } from "@/components/customers/create-invoice-dialog";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { Job, JobListParams, JobListResponse, PaymentStatus } from "@/types/jobs/job";

const PAGE_SIZE = 10;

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

export function CustomerSalesList({ customerId }: { customerId: string }) {
  const [saleType, setSaleType] = React.useState<SaleType>("");
  const [paymentStatus, setPaymentStatus] = React.useState<PaymentStatus | "">("");
  const [page, setPage] = React.useState(1);
  // Kept across pages and filters so sales can be picked from anywhere in the list.
  const [selected, setSelected] = React.useState<Map<string, Job>>(new Map());
  const [invoiceOpen, setInvoiceOpen] = React.useState(false);

  const params: JobListParams = {
    customer: customerId,
    is_credit_sale: saleType === "" ? undefined : saleType === "credit",
    payment_status: paymentStatus || undefined,
    page,
  };
  const { data, isLoading, isFetching, error } = useApiQuery<JobListResponse>(`/jobs/?${buildQuery(params)}`, {
    queryKey: ["customer-sales", params],
    placeholderData: (prev) => prev,
  });

  const sales = data?.results ?? [];
  const totalCount = data?.count ?? 0;
  const totalPages = Math.ceil(totalCount / PAGE_SIZE);

  const selectable = sales.filter(isInvoiceable);
  const allOnPageSelected = selectable.length > 0 && selectable.every((j) => selected.has(j.id));
  const someOnPageSelected = selectable.some((j) => selected.has(j.id));
  const selectedJobs = [...selected.values()];
  const selectedTotal = selectedJobs.reduce((sum, j) => sum + Number(j.total_amount), 0);
  const selectedBalance = selectedJobs.reduce((sum, j) => sum + Number(j.total_amount) - Number(j.amount_paid), 0);

  function toggle(job: Job, checked: boolean) {
    setSelected((prev) => {
      const next = new Map(prev);
      if (checked) next.set(job.id, job);
      else next.delete(job.id);
      return next;
    });
  }

  function togglePage(checked: boolean) {
    setSelected((prev) => {
      const next = new Map(prev);
      for (const job of selectable) {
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
    <div className="rounded-xl border border-border overflow-hidden">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between px-5 py-4 border-b border-border bg-muted/30">
        <div className="flex items-center gap-2">
          <ReceiptIcon className="size-4 text-muted-foreground" />
          <p className="text-sm font-medium">Sales</p>
          {data && <span className="text-xs text-muted-foreground">({totalCount})</span>}
        </div>
        <div className="flex gap-2">
          <Select value={saleType} onValueChange={changeFilter((v) => setSaleType(v as SaleType))}>
            <SelectTrigger className="h-9 w-full sm:w-36 text-xs">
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
            <SelectTrigger className="h-9 w-full sm:w-36 text-xs">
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
        <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-2.5 border-b border-border bg-primary/5 text-sm">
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

      {isLoading ? (
        <div className="p-4 space-y-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-10 w-full rounded-md" />
          ))}
        </div>
      ) : error ? (
        <p className="p-5 text-sm text-destructive">Failed to load sales.</p>
      ) : sales.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-10 text-center">
          <ReceiptIcon className="size-8 text-muted-foreground/40 mb-2" />
          <p className="text-sm text-muted-foreground">
            {saleType || paymentStatus ? "No sales match these filters." : "No sales yet."}
          </p>
        </div>
      ) : (
        <table className={`w-full text-sm ${isFetching ? "opacity-60" : ""}`}>
          <thead className="bg-muted/20">
            <tr>
              <th className="w-10 pl-4 py-3">
                {selectable.length > 0 && (
                  <Checkbox
                    aria-label="Select credit sales on this page"
                    checked={allOnPageSelected ? true : someOnPageSelected ? "indeterminate" : false}
                    onCheckedChange={(c) => togglePage(c === true)}
                  />
                )}
              </th>
              <th className="text-left px-4 py-3 font-medium text-muted-foreground">Job</th>
              <th className="text-left px-4 py-3 font-medium text-muted-foreground hidden sm:table-cell">Date</th>
              <th className="text-left px-4 py-3 font-medium text-muted-foreground hidden md:table-cell">Vehicle</th>
              <th className="text-right px-4 py-3 font-medium text-muted-foreground">Total</th>
              <th className="text-right px-4 py-3 font-medium text-muted-foreground hidden sm:table-cell">Paid</th>
              <th className="text-left px-4 py-3 font-medium text-muted-foreground">Payment</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {sales.map((job) => (
              <tr key={job.id} className="hover:bg-muted/20 transition-colors">
                <td className="pl-4 py-3">
                  {isInvoiceable(job) && (
                    <Checkbox
                      aria-label={`Select ${job.job_number}`}
                      checked={selected.has(job.id)}
                      onCheckedChange={(c) => toggle(job, c === true)}
                    />
                  )}
                </td>
                <td className="px-4 py-3">
                  <Link href={`/dashboard/jobs/${job.id}`} className="font-mono font-medium hover:underline">
                    {job.job_number}
                  </Link>
                  {job.is_credit_sale && (
                    <span className="ml-2">
                      <CreditSaleBadge />
                    </span>
                  )}
                  {job.invoice_number && (
                    <Badge variant="secondary" className="ml-2 font-mono text-xs">
                      {job.invoice_number}
                    </Badge>
                  )}
                </td>
                <td className="px-4 py-3 text-muted-foreground hidden sm:table-cell">
                  {new Date(job.created_at).toLocaleDateString()}
                </td>
                <td className="px-4 py-3 font-mono text-muted-foreground hidden md:table-cell">
                  {job.vehicle?.plate_number ?? <span className="text-muted-foreground/50">—</span>}
                </td>
                <td className="px-4 py-3 text-right font-medium whitespace-nowrap">KES {job.total_amount}</td>
                <td className="px-4 py-3 text-right text-muted-foreground whitespace-nowrap hidden sm:table-cell">
                  KES {job.amount_paid}
                </td>
                <td className="px-4 py-3">
                  <Badge variant={PAYMENT_VARIANT[job.payment_status]} className="text-xs">
                    {PAYMENT_LABEL[job.payment_status]}
                  </Badge>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-between px-5 py-3 border-t border-border text-sm text-muted-foreground">
          <span>
            Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, totalCount)} of {totalCount}
          </span>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={page <= 1 || isFetching} onClick={() => setPage((p) => p - 1)}>
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={page >= totalPages || isFetching}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </Button>
          </div>
        </div>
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
