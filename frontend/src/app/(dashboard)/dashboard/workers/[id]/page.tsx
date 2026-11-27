"use client";

import * as React from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowLeftIcon,
  BadgePercentIcon,
  CoinsIcon,
  CalendarIcon,
  ClockIcon,
  PencilIcon,
  PhoneIcon,
  Trash2Icon,
  UserPlusIcon,
} from "lucide-react";

import { useWorkersStore } from "@/stores/workers-store";
import { useCommissionSummary } from "@/hooks/billing/use-commissions";
import { CommissionEntriesTable, formatMoney } from "@/components/billing/commission-entries-table";
import { EditWorkerDialog } from "@/components/workers/edit-worker-dialog";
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
import type { UpdateWorkerPayload } from "@/types/workers/worker";
import { PageHeader } from "@/components/layout/page-header";

function WorkerDetailSkeleton() {
  return (
    <div className="flex flex-col gap-3 md:gap-6 md:p-6">
      <Skeleton className="h-8 w-48" />
      <div className="grid grid-cols-12 gap-3 md:gap-6">
        <Skeleton className="col-span-12 lg:col-span-4 h-32 rounded-xl" />
        <Skeleton className="col-span-12 lg:col-span-8 h-32 rounded-xl" />
        <Skeleton className="col-span-12 h-64 rounded-xl" />
      </div>
    </div>
  );
}

export default function WorkerDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();

  const { currentWorker, currentWorkerLoading, currentWorkerError, fetchWorkerById, updateWorker, deleteWorker } =
    useWorkersStore();

  const [isDeleting, setIsDeleting] = React.useState(false);
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [editOpen, setEditOpen] = React.useState(false);

  React.useEffect(() => {
    fetchWorkerById(id);
  }, [id]);

  async function handleSave(payload: UpdateWorkerPayload) {
    const updated = await updateWorker(id, payload);
    useWorkersStore.setState({ currentWorker: updated });
  }

  async function handleDelete() {
    setIsDeleting(true);
    try {
      await deleteWorker(id);
      router.push("/dashboard/workers");
    } finally {
      setIsDeleting(false);
    }
  }

  // The store can still hold the previously viewed worker until this one loads.
  if (currentWorkerLoading || (currentWorker && currentWorker.id !== id && !currentWorkerError)) {
    return <WorkerDetailSkeleton />;
  }

  if (currentWorkerError || !currentWorker) {
    return (
      <div className="flex flex-col gap-4 p-3 sm:p-6">
        <Link href="/dashboard/workers">
          <Button variant="ghost" size="sm">
            <ArrowLeftIcon />
            Back to Workers
          </Button>
        </Link>
        <p className="text-sm text-destructive">{currentWorkerError ?? "Worker not found."}</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 md:gap-6 md:p-6">
      <PageHeader
        back="/dashboard/workers"
        title={currentWorker.name}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => setEditOpen(true)}>
              <PencilIcon className="size-4" />
              <span className="max-sm:sr-only">Edit worker</span>
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="text-destructive hover:text-destructive hover:bg-destructive/10"
              onClick={() => setDeleteOpen(true)}
            >
              <Trash2Icon className="size-4" />
              <span className="max-sm:sr-only">Delete worker</span>
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-12 gap-3 md:gap-6">
        {/* Basic details (read-only; edited via the dialog) */}
        <div className="col-span-12 lg:col-span-4 rounded-xl border border-border p-4 md:p-5 min-w-0">
          <p className="text-sm font-medium text-muted-foreground mb-3">Details</p>
          <dl className="space-y-2 text-sm">
            <DetailRow icon={PhoneIcon} label="Phone">
              {currentWorker.phone ? (
                <span className="font-medium">{currentWorker.phone}</span>
              ) : (
                <span className="text-muted-foreground/50">—</span>
              )}
            </DetailRow>
            <DetailRow icon={BadgePercentIcon} label="Commission">
              {currentWorker.is_commission_eligible ? (
                <Badge variant="default" className="text-xs">Commission eligible</Badge>
              ) : (
                <Badge variant="secondary" className="text-xs">Not commission eligible</Badge>
              )}
            </DetailRow>
            <DetailRow icon={UserPlusIcon} label="Joined">
              {currentWorker.joined_at ? (
                <span className="text-muted-foreground">
                  Joined {new Date(currentWorker.joined_at + "T00:00:00").toLocaleDateString()}
                </span>
              ) : (
                <span className="text-muted-foreground/50">—</span>
              )}
            </DetailRow>
            <DetailRow icon={CalendarIcon} label="Added">
              <span className="text-muted-foreground">
                Added {new Date(currentWorker.created_at).toLocaleDateString()}
              </span>
            </DetailRow>
          </dl>
        </div>

        <div className="col-span-12 lg:col-span-8 min-w-0">
          <WorkerCommissionSummary workerId={id} />
        </div>

        <div className="col-span-12 min-w-0">
          <CommissionEntriesTable workerId={id} syncUrl />
        </div>
      </div>

      <EditWorkerDialog worker={currentWorker} open={editOpen} onOpenChange={setEditOpen} onSave={handleSave} />

      {/* Delete confirmation */}
      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete worker?</AlertDialogTitle>
            <AlertDialogDescription>
              Remove <strong>{currentWorker.name}</strong> permanently? This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={handleDelete}
              disabled={isDeleting}
            >
              {isDeleting ? "Deleting..." : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/** Lifetime pending vs paid commission for one worker; refreshes when entries are marked paid. */
function WorkerCommissionSummary({ workerId }: { workerId: string }) {
  const pending = useCommissionSummary({ worker: workerId, status: "pending" });
  const paid = useCommissionSummary({ worker: workerId, status: "paid" });

  const pendingAmount = Number(pending.data?.total_amount ?? 0);
  const paidAmount = Number(paid.data?.total_amount ?? 0);
  const loading = !pending.data || !paid.data;

  const stats = [
    {
      icon: ClockIcon,
      label: "Owed (pending)",
      value: pendingAmount,
      count: pending.data?.count ?? 0,
      highlight: pendingAmount > 0,
    },
    { icon: BadgePercentIcon, label: "Paid out", value: paidAmount, count: paid.data?.count ?? 0 },
    {
      icon: CoinsIcon,
      label: "Total earned",
      value: pendingAmount + paidAmount,
      count: (pending.data?.count ?? 0) + (paid.data?.count ?? 0),
    },
  ];

  return (
    <div className="rounded-xl border border-border p-4 md:p-5 h-full">
      <p className="text-sm font-medium text-muted-foreground mb-3">Commission</p>
      {pending.error || paid.error ? (
        <p className="text-sm text-destructive">Failed to load commission totals.</p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {stats.map(({ icon: Icon, label, value, count, highlight }) => (
            <div key={label} className="rounded-lg bg-muted/40 p-3 flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                <Icon className="size-4 text-primary" />
              </div>
              <div className="min-w-0">
                <p className="text-xs text-muted-foreground">{label}</p>
                {loading ? (
                  <Skeleton className="h-6 w-20 mt-1" />
                ) : (
                  <>
                    <p className={highlight ? "text-lg font-semibold tabular-nums text-primary" : "text-lg font-semibold tabular-nums"}>
                      KES {formatMoney(value)}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {count} {count === 1 ? "entry" : "entries"}
                    </p>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function DetailRow({
  icon: Icon,
  label,
  children,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-start gap-2 min-w-0">
      <Icon className="size-4 mt-0.5 shrink-0 text-muted-foreground" />
      <dt className="sr-only">{label}</dt>
      <dd className="min-w-0 truncate">{children}</dd>
    </div>
  );
}
