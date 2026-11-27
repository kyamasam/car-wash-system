"use client";

import * as React from "react";
import { CheckCircleIcon, DownloadIcon, EyeIcon, FileTextIcon, Trash2Icon } from "lucide-react";

import { useCustomerInvoices, useVoidInvoice } from "@/hooks/billing/use-invoices";
import { useJobCardOptions } from "@/hooks/jobs/use-job-card-options";
import { printInvoice } from "@/lib/print/invoice";
import { InvoicePreviewDialog } from "@/components/customers/invoice-preview-dialog";
import { PayInvoiceModal } from "@/components/customers/pay-invoice-modal";
import { WriteGuard } from "@/components/subscriptions/write-guard";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { BaseTable } from "@/components/ui/base-table";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import type { ColumnsType } from "antd/es/table";
import type { Invoice } from "@/types/billing/invoice";

const DEFAULT_PAGE_SIZE = 10;

interface CustomerInvoicesListProps {
  customerId: string;
  onCountChange?: (count: number) => void;
}

export function CustomerInvoicesList({ customerId, onCountChange }: CustomerInvoicesListProps) {
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(DEFAULT_PAGE_SIZE);
  const [toVoid, setToVoid] = React.useState<Invoice | null>(null);
  const [toPreview, setToPreview] = React.useState<Invoice | null>(null);
  const [toPay, setToPay] = React.useState<Invoice | null>(null);
  const { data, isLoading, isFetching, error } = useCustomerInvoices(customerId, page, pageSize);
  const { mutate: voidInvoice, isPending: isVoiding } = useVoidInvoice();
  const getPrintOptions = useJobCardOptions();

  const invoices = data?.results ?? [];
  const totalCount = data?.count ?? 0;

  React.useEffect(() => {
    if (data) onCountChange?.(data.count);
  }, [data, onCountChange]);

  function handleVoid() {
    if (!toVoid) return;
    voidInvoice(
      { id: toVoid.id },
      {
        onSuccess: () => {
          setToVoid(null);
          // Voided invoices leave the list; step back rather than request a page that no longer exists.
          if (invoices.length === 1 && page > 1) setPage(page - 1);
        },
      },
    );
  }

  const columns: ColumnsType<Invoice> = [
    {
      title: "Invoice",
      key: "invoice",
      render: (_, invoice) => (
        <span className="whitespace-nowrap">
          <button
            type="button"
            className="font-mono font-medium hover:underline underline-offset-4"
            onClick={() => setToPreview(invoice)}
          >
            {invoice.invoice_number}
          </button>
          <span className="ml-2 text-xs text-muted-foreground">
            {invoice.jobs.length} sale{invoice.jobs.length === 1 ? "" : "s"}
          </span>
        </span>
      ),
    },
    {
      title: "Issued",
      key: "issued",
      responsive: ["sm"],
      render: (_, invoice) => (
        <span className="text-muted-foreground whitespace-nowrap">
          {new Date(invoice.issued_at).toLocaleDateString()}
          {invoice.due_date && (
            <span className="block text-xs">Due {new Date(invoice.due_date).toLocaleDateString()}</span>
          )}
        </span>
      ),
    },
    {
      title: "Total",
      key: "total",
      align: "right",
      responsive: ["md"],
      render: (_, invoice) => (
        <span className="whitespace-nowrap">KES {Number(invoice.total_amount).toLocaleString()}</span>
      ),
    },
    {
      title: "Balance",
      key: "balance",
      align: "right",
      render: (_, invoice) =>
        Number(invoice.balance_due) <= 0 ? (
          <Badge variant="default" className="text-xs">Paid</Badge>
        ) : (
          <span className="font-medium whitespace-nowrap">KES {Number(invoice.balance_due).toLocaleString()}</span>
        ),
    },
    {
      title: <span className="sr-only">Actions</span>,
      key: "actions",
      align: "right",
      render: (_, invoice) => (
        <div className="flex justify-end gap-1">
          {Number(invoice.balance_due) > 0 && (
            <WriteGuard>
              <Button variant="outline" size="sm" onClick={() => setToPay(invoice)}>
                <CheckCircleIcon />
                <span className="hidden sm:inline">Mark paid</span>
              </Button>
            </WriteGuard>
          )}
          <Button variant="ghost" size="sm" onClick={() => setToPreview(invoice)}>
            <EyeIcon />
            <span className="hidden sm:inline">View</span>
          </Button>
          <Button variant="outline" size="sm" onClick={() => printInvoice(invoice, getPrintOptions(invoice))}>
            <DownloadIcon />
            <span className="hidden sm:inline">Download</span>
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Void ${invoice.invoice_number}`}
            onClick={() => setToVoid(invoice)}
          >
            <Trash2Icon className="text-destructive" />
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="rounded-xl border border-border overflow-hidden bg-card">
      <div className="flex items-center gap-2 px-4 md:px-5 py-4 border-b border-border bg-muted/30">
        <FileTextIcon className="size-4 text-muted-foreground" />
        <p className="text-sm font-medium">Invoices</p>
      </div>

      {error ? (
        <p className="p-5 text-sm text-destructive">Failed to load invoices.</p>
      ) : (
        <BaseTable<Invoice>
          rowKey="id"
          columns={columns}
          dataSource={invoices}
          loading={isLoading || isFetching}
          locale={{
            emptyText: (
              <p className="py-6 text-sm text-muted-foreground text-center">
                No invoices yet. Select credit sales on the Sales tab to create one.
              </p>
            ),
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

      <InvoicePreviewDialog
        invoice={toPreview}
        options={toPreview ? getPrintOptions(toPreview) : {}}
        onOpenChange={(open) => !open && setToPreview(null)}
        onMarkPaid={(invoice) => {
          setToPreview(null);
          setToPay(invoice);
        }}
      />

      <PayInvoiceModal invoice={toPay} onOpenChange={(open) => !open && setToPay(null)} />

      <AlertDialog open={!!toVoid} onOpenChange={(open) => !open && setToVoid(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Void invoice?</AlertDialogTitle>
            <AlertDialogDescription>
              Void <strong>{toVoid?.invoice_number}</strong>? Its sales can then be added to a new invoice. Payments
              already recorded are not affected.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={handleVoid}
              disabled={isVoiding}
            >
              {isVoiding ? "Voiding..." : "Void"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
