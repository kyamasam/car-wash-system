"use client";

import * as React from "react";
import { CreditCardIcon, Loader2Icon } from "lucide-react";

import { parseDjangoErrors } from "@/hooks/use-api";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { Customer, UpdateCustomerPayload } from "@/types/customers/customer";

interface CustomerCreditCardProps {
  customer: Customer;
  canManage: boolean;
  onSave: (payload: UpdateCustomerPayload) => Promise<void>;
}

/** Remount with a key built from the saved credit values to reset the form after they change. */
export function CustomerCreditCard({ customer, canManage, onSave }: CustomerCreditCardProps) {
  const [allowCredit, setAllowCredit] = React.useState(customer.allow_credit);
  const [limit, setLimit] = React.useState(customer.credit_limit);
  const [isSaving, setIsSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const dirty =
    allowCredit !== customer.allow_credit || Number(limit || 0) !== Number(customer.credit_limit);
  const limitInvalid = allowCredit && !(Number(limit) > 0);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (limitInvalid) {
      setError("Set a credit limit greater than 0 to allow credit sales.");
      return;
    }
    setIsSaving(true);
    setError(null);
    try {
      await onSave({ allow_credit: allowCredit, credit_limit: limit || 0 });
    } catch (err) {
      setError(parseDjangoErrors(err).map((e) => e.message).join(" "));
    } finally {
      setIsSaving(false);
    }
  }

  const balance = Number(customer.credit_balance ?? 0);
  const savedLimit = Number(customer.credit_limit || 0);
  const usedPct = savedLimit > 0 ? Math.min((balance / savedLimit) * 100, 100) : 0;
  const available = Math.max(savedLimit - balance, 0);

  return (
    <form
      onSubmit={handleSave}
      className="rounded-xl border border-border p-4 md:p-5 grid gap-4 md:grid-cols-12 md:items-center"
    >
      {/* Status */}
      <div className="md:col-span-3 flex items-center justify-between gap-3 md:flex-col md:items-start">
        <div className="flex items-center gap-2">
          <CreditCardIcon className="size-4 text-muted-foreground" />
          <p className="text-sm font-medium text-muted-foreground">Credit</p>
        </div>
        {canManage ? (
          <div className="flex items-center gap-2">
            <Checkbox
              id="allow_credit"
              checked={allowCredit}
              onCheckedChange={(checked) => setAllowCredit(checked === true)}
            />
            <Label htmlFor="allow_credit" className="cursor-pointer text-sm">
              Allow credit sales
            </Label>
          </div>
        ) : (
          <Badge variant={customer.allow_credit ? "default" : "secondary"} className="text-xs">
            {customer.allow_credit ? "Credit allowed" : "No credit"}
          </Badge>
        )}
      </div>

      {/* Stats */}
      <div className="md:col-span-5">
        {customer.allow_credit ? (
          <div className="space-y-2">
            <div className="grid grid-cols-3 gap-3">
              <Stat label="Outstanding" value={`KES ${balance.toLocaleString()}`} strong />
              <Stat label="Limit" value={`KES ${savedLimit.toLocaleString()}`} />
              <Stat label="Available" value={`KES ${available.toLocaleString()}`} />
            </div>
            {savedLimit > 0 && (
              <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden" aria-hidden>
                <div
                  className={cn("h-full rounded-full", usedPct >= 90 ? "bg-destructive" : "bg-primary")}
                  style={{ width: `${usedPct}%` }}
                />
              </div>
            )}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">This customer can&apos;t buy on credit.</p>
        )}
      </div>

      {/* Limit control */}
      <div className="md:col-span-4">
        {canManage ? (
          <div className="space-y-1.5">
            <Label htmlFor="credit_limit">Credit limit (KES)</Label>
            <div className="flex gap-2">
              <Input
                id="credit_limit"
                type="number"
                inputMode="decimal"
                min={0}
                step="0.01"
                placeholder="e.g. 5000"
                value={limit}
                disabled={!allowCredit}
                aria-invalid={limitInvalid}
                onChange={(e) => setLimit(e.target.value)}
              />
              <Button type="submit" variant="outline" disabled={!dirty || isSaving}>
                {isSaving ? <Loader2Icon className="animate-spin" /> : "Save"}
              </Button>
            </div>
            {error ? (
              <p className="text-xs text-destructive">{error}</p>
            ) : (
              <p className="text-xs text-muted-foreground">
                Credit sales are blocked when they would push unpaid credit over this amount.
              </p>
            )}
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">Only owners and managers can change credit settings.</p>
        )}
      </div>
    </form>
  );
}

function Stat({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="min-w-0">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={cn("text-sm md:text-base truncate", strong ? "font-semibold" : "font-medium")}>{value}</p>
    </div>
  );
}
