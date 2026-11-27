"use client";

import * as React from "react";
import { Loader2Icon } from "lucide-react";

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
import type { Customer, UpdateCustomerPayload } from "@/types/customers/customer";

interface EditCustomerDialogProps {
  customer: Customer;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (payload: UpdateCustomerPayload) => Promise<void>;
}

const toForm = (customer: Customer) => ({
  name: customer.name ?? "",
  phone: customer.phone,
  email: customer.email ?? "",
  notes: customer.notes ?? "",
});

export function EditCustomerDialog({ customer, open, onOpenChange, onSave }: EditCustomerDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        {/* DialogContent unmounts when closed, so the form starts from the saved values on every open. */}
        <EditCustomerForm customer={customer} onClose={() => onOpenChange(false)} onSave={onSave} />
      </DialogContent>
    </Dialog>
  );
}

interface EditCustomerFormProps {
  customer: Customer;
  onClose: () => void;
  onSave: (payload: UpdateCustomerPayload) => Promise<void>;
}

function EditCustomerForm({ customer, onClose, onSave }: EditCustomerFormProps) {
  const [form, setForm] = React.useState(() => toForm(customer));
  const [dirty, setDirty] = React.useState(false);
  const [isSaving, setIsSaving] = React.useState(false);

  function handleChange(field: keyof ReturnType<typeof toForm>, value: string) {
    setForm((f) => ({ ...f, [field]: value }));
    setDirty(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setIsSaving(true);
    try {
      await onSave({
        name: form.name || null,
        phone: form.phone,
        email: form.email || null,
        notes: form.notes || null,
      });
      onClose();
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <DialogHeader>
        <DialogTitle>Edit customer</DialogTitle>
        <DialogDescription>Update this customer&apos;s contact details and notes.</DialogDescription>
      </DialogHeader>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="edit-phone">
            Phone <span className="text-destructive">*</span>
          </Label>
          <Input
            id="edit-phone"
            placeholder="e.g. 0712345678"
            value={form.phone}
            onChange={(e) => handleChange("phone", e.target.value)}
            required
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="edit-name">Name</Label>
          <Input
            id="edit-name"
            placeholder="Customer name"
            value={form.name}
            onChange={(e) => handleChange("name", e.target.value)}
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="edit-email">Email</Label>
        <Input
          id="edit-email"
          type="email"
          placeholder="customer@email.com"
          value={form.email}
          onChange={(e) => handleChange("email", e.target.value)}
        />
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="edit-notes">Notes</Label>
        <Input
          id="edit-notes"
          placeholder="Any notes about this customer..."
          value={form.notes}
          onChange={(e) => handleChange("notes", e.target.value)}
        />
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={!dirty || isSaving || !form.phone.trim()}>
          {isSaving ? (
            <>
              <Loader2Icon className="animate-spin" />
              Saving...
            </>
          ) : (
            "Save Changes"
          )}
        </Button>
      </DialogFooter>
    </form>
  );
}
