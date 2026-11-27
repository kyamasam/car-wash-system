"use client";

import * as React from "react";
import { DownloadIcon, FileTextIcon, Trash2Icon } from "lucide-react";

import { useCustomerInvoices, useVoidInvoice } from "@/hooks/billing/use-invoices";
import { useJobCardOptions } from "@/hooks/jobs/use-job-card-options";
import { printInvoice } from "@/lib/print/invoice";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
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
import type { Invoice } from "@/types/billing/invoice";

const PAGE_SIZE = 10;

export function CustomerInvoicesList({ customerId }: { customerId: string }) {
  const [page, setPage] = React.useState(1);
  const [toVoid, setToVoid] = React.useState<Invoice | null>(null);
  const { data, isLoading, isFetching, error } = useCustomerInvoices(customerId, page);
  const { mutate: voidInvoice, isPending: isVoiding } = useVoidInvoice();
  const getPrintOptions = useJobCardOptions();

  const invoices = data?.results ?? [];
  const totalCount = data?.count ?? 0;
  const totalPages = Math.ceil(totalCount / PAGE_SIZE);

  function handleVoid() {
    if (!toVoid) return;
    voidInvoice({ id: toVoid.id }, { onSuccess: () => setToVoid(null) });
  }

  return (
    <div className="rounded-xl border border-border overflow-hidden">
      <div className="flex items-center gap-2 px-5 py-4 border-b border-border bg-muted/30">
        <FileTextIcon className="size-4 text-muted-foreground" />
        <p className="text-sm font-medium">Invoices</p>
        {data && <span className="text-xs text-muted-foreground">({totalCount})</span>}
      </div>

      {isLoading ? (
        <div className="p-4 space-y-3">
          {Array.from({ length: 2 }).map((_, i) => (
            <Skeleton key={i} className="h-10 w-full rounded-md" />
          ))}
        </div>
      ) : error ? (
        <p className="p-5 text-sm text-destructive">Failed to load invoices.</p>
      ) : invoices.length === 0 ? (
        <p className="px-5 py-6 text-sm text-muted-foreground text-center">
          No invoices yet. Select credit sales above to create one.
        </p>
      ) : (
        <table className={`w-full text-sm ${isFetching ? "opacity-60" : ""}`}>
          <thead className="bg-muted/20">
            <tr>
              <th className="text-left px-4 py-3 font-medium text-muted-foreground">Invoice</th>
              <th className="text-left px-4 py-3 font-medium text-muted-foreground hidden sm:table-cell">Issued</th>
              <th className="text-right px-4 py-3 font-medium text-muted-foreground hidden md:table-cell">Total</th>
              <th className="text-right px-4 py-3 font-medium text-muted-foreground">Balance</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {invoices.map((invoice) => {
              const settled = Number(invoice.balance_due) <= 0;
              return (
                <tr key={invoice.id} className="hover:bg-muted/20 transition-colors">
                  <td className="px-4 py-3">
                    <span className="font-mono font-medium">{invoice.invoice_number}</span>
                    <span className="ml-2 text-xs text-muted-foreground">
                      {invoice.jobs.length} sale{invoice.jobs.length === 1 ? "" : "s"}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-muted-foreground hidden sm:table-cell">
                    {new Date(invoice.issued_at).toLocaleDateString()}
                    {invoice.due_date && (
                      <span className="block text-xs">Due {new Date(invoice.due_date).toLocaleDateString()}</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap hidden md:table-cell">
                    KES {Number(invoice.total_amount).toLocaleString()}
                  </td>
                  <td className="px-4 py-3 text-right whitespace-nowrap">
                    {settled ? (
                      <Badge variant="default" className="text-xs">Paid</Badge>
                    ) : (
                      <span className="font-medium">KES {Number(invoice.balance_due).toLocaleString()}</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-1">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => printInvoice(invoice, getPrintOptions(invoice))}
                      >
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
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-border">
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
      )}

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
