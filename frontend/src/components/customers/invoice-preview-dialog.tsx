"use client";

import * as React from "react";
import { CheckCircleIcon, DownloadIcon } from "lucide-react";

import { renderInvoiceHtml, printInvoice } from "@/lib/print/invoice";
import type { JobCardOptions } from "@/lib/print/job-card";
import { Button } from "@/components/ui/button";
import { WriteGuard } from "@/components/subscriptions/write-guard";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { Invoice } from "@/types/billing/invoice";

interface InvoicePreviewDialogProps {
  invoice: Invoice | null;
  options: JobCardOptions;
  onOpenChange: (open: boolean) => void;
  onMarkPaid?: (invoice: Invoice) => void;
}

/** Renders the printable invoice in an iframe so it can be checked before downloading. */
export function InvoicePreviewDialog({ invoice, options, onOpenChange, onMarkPaid }: InvoicePreviewDialogProps) {
  const html = React.useMemo(() => (invoice ? renderInvoiceHtml(invoice, options) : ""), [invoice, options]);

  return (
    <Dialog open={!!invoice} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-4xl max-h-[95vh] flex flex-col gap-4">
        <DialogHeader>
          <DialogTitle>Invoice {invoice?.invoice_number}</DialogTitle>
          <DialogDescription>Preview of the invoice as it will be printed or saved as PDF.</DialogDescription>
        </DialogHeader>

        <div className="flex-1 min-h-0 rounded-md border border-border bg-white overflow-hidden">
          <iframe
            title={`Invoice ${invoice?.invoice_number ?? ""} preview`}
            srcDoc={html}
            sandbox="allow-same-origin"
            className="w-full h-[70vh] border-0 bg-white"
          />
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
          {onMarkPaid && invoice && Number(invoice.balance_due) > 0 && (
            <WriteGuard>
              <Button variant="outline" onClick={() => onMarkPaid(invoice)}>
                <CheckCircleIcon />
                Mark as paid
              </Button>
            </WriteGuard>
          )}
          <Button onClick={() => invoice && printInvoice(invoice, options)}>
            <DownloadIcon />
            Download
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
