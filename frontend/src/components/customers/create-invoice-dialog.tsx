"use client";

import * as React from "react";
import { FileTextIcon, Loader2Icon } from "lucide-react";

import { useCreateInvoice } from "@/hooks/billing/use-invoices";
import { useJobCardOptions } from "@/hooks/jobs/use-job-card-options";
import { printInvoice } from "@/lib/print/invoice";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { Job } from "@/types/jobs/job";

interface CreateInvoiceDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  customerId: string;
  jobs: Job[];
  onCreated: () => void;
}

const fmt = (n: number) => `KES ${n.toLocaleString()}`;

export function CreateInvoiceDialog({ open, onOpenChange, customerId, jobs, onCreated }: CreateInvoiceDialogProps) {
  const [dueDate, setDueDate] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const { mutate, isPending } = useCreateInvoice();
  const getPrintOptions = useJobCardOptions();

  const total = jobs.reduce((sum, j) => sum + Number(j.total_amount), 0);
  const paid = jobs.reduce((sum, j) => sum + Number(j.amount_paid), 0);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    mutate(
      { customer: customerId, job_ids: jobs.map((j) => j.id), due_date: dueDate || null, notes: notes.trim() },
      {
        onSuccess: (invoice) => {
          printInvoice(invoice, getPrintOptions(invoice));
          setDueDate("");
          setNotes("");
          onOpenChange(false);
          onCreated();
        },
      },
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Create invoice</DialogTitle>
          <DialogDescription>
            Bill {jobs.length} credit sale{jobs.length === 1 ? "" : "s"}. The invoice opens for printing or saving as PDF.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="rounded-lg border border-border divide-y divide-border max-h-48 overflow-y-auto text-sm">
            {jobs.map((job) => (
              <div key={job.id} className="flex justify-between gap-3 px-3 py-2">
                <span className="font-mono">{job.job_number}</span>
                <span className="text-muted-foreground whitespace-nowrap">
                  KES {job.total_amount}
                  {Number(job.amount_paid) > 0 && ` · paid ${job.amount_paid}`}
                </span>
              </div>
            ))}
          </div>
          <div className="space-y-1 text-sm">
            <div className="flex justify-between"><span className="text-muted-foreground">Total</span><span>{fmt(total)}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Paid</span><span>{fmt(paid)}</span></div>
            <div className="flex justify-between font-semibold">
              <span>Balance due</span><span>{fmt(Math.max(total - paid, 0))}</span>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="invoice-due">Due date</Label>
            <Input id="invoice-due" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="invoice-notes">Notes</Label>
            <Textarea
              id="invoice-notes"
              placeholder="e.g. Payment terms, Paybill details"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isPending || jobs.length === 0}>
              {isPending ? <Loader2Icon className="animate-spin" /> : <FileTextIcon />}
              Create & download
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
