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
import type { UpdateWorkerPayload, Worker } from "@/types/workers/worker";

interface EditWorkerDialogProps {
  worker: Worker;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (payload: UpdateWorkerPayload) => Promise<void>;
}

const toForm = (worker: Worker) => ({
  name: worker.name,
  phone: worker.phone ?? "",
  joined_at: worker.joined_at ?? "",
  is_commission_eligible: worker.is_commission_eligible,
});

export function EditWorkerDialog({ worker, open, onOpenChange, onSave }: EditWorkerDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        {/* DialogContent unmounts when closed, so the form starts from the saved values on every open. */}
        <EditWorkerForm worker={worker} onClose={() => onOpenChange(false)} onSave={onSave} />
      </DialogContent>
    </Dialog>
  );
}

interface EditWorkerFormProps {
  worker: Worker;
  onClose: () => void;
  onSave: (payload: UpdateWorkerPayload) => Promise<void>;
}

function EditWorkerForm({ worker, onClose, onSave }: EditWorkerFormProps) {
  const [form, setForm] = React.useState(() => toForm(worker));
  const [dirty, setDirty] = React.useState(false);
  const [isSaving, setIsSaving] = React.useState(false);

  function handleChange<K extends keyof ReturnType<typeof toForm>>(field: K, value: ReturnType<typeof toForm>[K]) {
    setForm((f) => ({ ...f, [field]: value }));
    setDirty(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setIsSaving(true);
    try {
      await onSave({
        name: form.name,
        phone: form.phone || null,
        is_commission_eligible: form.is_commission_eligible,
        joined_at: form.joined_at || null,
      });
      onClose();
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <DialogHeader>
        <DialogTitle>Edit worker</DialogTitle>
        <DialogDescription>Update this worker&apos;s details and commission eligibility.</DialogDescription>
      </DialogHeader>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="edit-worker-name">
            Name <span className="text-destructive">*</span>
          </Label>
          <Input
            id="edit-worker-name"
            placeholder="Worker's full name"
            value={form.name}
            onChange={(e) => handleChange("name", e.target.value)}
            required
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="edit-worker-phone">Phone</Label>
          <Input
            id="edit-worker-phone"
            placeholder="e.g. 0712345678"
            value={form.phone}
            onChange={(e) => handleChange("phone", e.target.value)}
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="edit-worker-joined">Joined Date</Label>
        <Input
          id="edit-worker-joined"
          type="date"
          value={form.joined_at}
          onChange={(e) => handleChange("joined_at", e.target.value)}
        />
      </div>

      <div className="flex items-center gap-2">
        <input
          type="checkbox"
          id="edit-worker-commission"
          checked={form.is_commission_eligible}
          onChange={(e) => handleChange("is_commission_eligible", e.target.checked)}
          className="accent-primary w-4 h-4"
        />
        <Label htmlFor="edit-worker-commission" className="cursor-pointer">
          Eligible for commission
        </Label>
      </div>

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" disabled={!dirty || isSaving || !form.name.trim()}>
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
