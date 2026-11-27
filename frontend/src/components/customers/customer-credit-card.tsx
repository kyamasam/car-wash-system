"use client";

import * as React from "react";
import { CreditCardIcon, Loader2Icon } from "lucide-react";

import { parseDjangoErrors } from "@/hooks/use-api";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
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

  return (
    <form onSubmit={handleSave} className="rounded-xl border border-border p-5 space-y-4">
      <div className="flex items-center justify-between">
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

      {customer.allow_credit && customer.credit_balance !== null && (
        <p className="text-sm">
          Outstanding:{" "}
          <span className="font-medium">KES {Number(customer.credit_balance).toLocaleString()}</span>
          <span className="text-muted-foreground"> of {Number(customer.credit_limit).toLocaleString()}</span>
        </p>
      )}

      {canManage ? (
        <>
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
            <p className="text-xs text-muted-foreground">
              Credit sales are blocked when they would push unpaid credit over this amount.
            </p>
          </div>

          {error && <p className="text-sm text-destructive">{error}</p>}
        </>
      ) : (
        <div className="text-sm">
          {customer.allow_credit ? (
            <p>
              Credit limit: <span className="font-medium">KES {customer.credit_limit}</span>
            </p>
          ) : (
            <p className="text-muted-foreground">This customer can&apos;t buy on credit.</p>
          )}
          <p className="text-xs text-muted-foreground mt-1">Only owners and managers can change credit settings.</p>
        </div>
      )}
    </form>
  );
}
