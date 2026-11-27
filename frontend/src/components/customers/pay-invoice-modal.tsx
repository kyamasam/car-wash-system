"use client";

import { usePayInvoice } from "@/hooks/billing/use-invoices";
import { PaymentFormDialog, type PaymentFormValues } from "@/components/jobs/pay-job-modal";
import type { Invoice } from "@/types/billing/invoice";

interface PayInvoiceModalProps {
  invoice: Invoice | null;
  onOpenChange: (open: boolean) => void;
  onSuccess?: (invoice: Invoice) => void;
}

export function PayInvoiceModal({ invoice, onOpenChange, onSuccess }: PayInvoiceModalProps) {
  const { mutate, isPending } = usePayInvoice();

  function handleSubmit({ method, paid_at, transaction_code, payer_phone, notes }: PaymentFormValues) {
    if (!invoice) return;
    mutate(
      { id: invoice.id, method, paid_at, transaction_code, payer_phone, notes },
      {
        onSuccess: (updated) => {
          onOpenChange(false);
          onSuccess?.(updated);
        },
      },
    );
  }

  const unpaidJobs = invoice?.jobs.filter((job) => Number(job.total_amount) > Number(job.amount_paid)).length ?? 0;

  return (
    <PaymentFormDialog
      title={`Mark as paid — ${invoice?.invoice_number ?? ""}`}
      description={`Records a payment for the balance of ${unpaidJobs} sale${unpaidJobs === 1 ? "" : "s"}. A transaction code is saved per sale as ${invoice?.invoice_number ?? "INV"}-<sale>-<code>.`}
      balance={invoice?.balance_due ?? "0"}
      open={!!invoice}
      onOpenChange={onOpenChange}
      submitting={isPending}
      lockAmount
      submitLabel="Mark as paid"
      onSubmit={handleSubmit}
    />
  );
}
