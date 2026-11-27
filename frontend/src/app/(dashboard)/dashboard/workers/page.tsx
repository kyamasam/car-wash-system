"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PlusIcon, UsersIcon, SearchIcon } from "lucide-react";
import type { ColumnsType } from "antd/es/table";

import { useWorkersStore } from "@/stores/workers-store";
import { useCurrentUser } from "@/hooks/auth/use-current-user";
import { useDebounce } from "@/hooks/use-debounce";
import { useActiveBranch } from "@/contexts/branch-context";
import { useCurrency } from "@/contexts/currency-context";
import { AddWorkerDialog } from "@/components/jobs/add-worker-dialog";
import { Button } from "@/components/ui/button";
import { WriteGuard } from "@/components/subscriptions/write-guard";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { BaseTable } from "@/components/ui/base-table";
import type { Worker } from "@/types/workers/worker";
import { PageHeader } from "@/components/layout/page-header";

const DEFAULT_PAGE_SIZE = 10;

function getColumns(formatInCurrency: (amount: number) => string): ColumnsType<Worker> {
  return [
    {
      title: "Name",
      key: "name",
      render: (_, worker) => (
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-full bg-primary/10 text-primary flex items-center justify-center text-xs font-bold shrink-0">
            {worker.name.charAt(0).toUpperCase()}
          </div>
          <Link
            href={`/dashboard/workers/${worker.id}`}
            className="font-medium hover:underline"
            onClick={(e) => e.stopPropagation()}
          >
            {worker.name}
          </Link>
        </div>
      ),
    },
    {
      title: "Phone",
      key: "phone",
      render: (_, worker) => (
        <span className="text-muted-foreground whitespace-nowrap">
          {worker.phone ?? <span className="text-muted-foreground/50">—</span>}
        </span>
      ),
    },
    {
      title: "Commission",
      key: "commission",
      responsive: ["md"],
      render: (_, worker) => (
        <Badge variant={worker.is_commission_eligible ? "secondary" : "outline"} className="text-xs">
          {worker.is_commission_eligible ? "Eligible" : "Not eligible"}
        </Badge>
      ),
    },
    {
      title: "Commission Paid",
      key: "total_commission_paid",
      align: "right",
      responsive: ["md"],
      render: (_, worker) => {
        const amount = Number(worker.total_commission_paid);
        return (
          <span className={amount > 0 ? "tabular-nums whitespace-nowrap" : "tabular-nums whitespace-nowrap text-muted-foreground"}>
            {formatInCurrency(amount)}
          </span>
        );
      },
    },
    {
      title: "Commission Pending",
      key: "total_commission_pending",
      align: "right",
      responsive: ["md"],
      render: (_, worker) => {
        const amount = Number(worker.total_commission_pending);
        return (
          <span
            className={
              amount > 0
                ? "font-semibold tabular-nums whitespace-nowrap text-primary"
                : "tabular-nums whitespace-nowrap text-muted-foreground"
            }
          >
            {formatInCurrency(amount)}
          </span>
        );
      },
    },
    {
      title: "Joined",
      key: "joined",
      responsive: ["lg"],
      render: (_, worker) =>
        worker.joined_at ? (
          <span className="text-muted-foreground whitespace-nowrap">
            {new Date(worker.joined_at + "T00:00:00").toLocaleDateString()}
          </span>
        ) : (
          <span className="text-muted-foreground/50">—</span>
        ),
    },
    {
      title: <span className="sr-only">Actions</span>,
      key: "actions",
      align: "right",
      render: (_, worker) => (
        <Button variant="ghost" size="sm" asChild>
          <Link href={`/dashboard/workers/${worker.id}`} onClick={(e) => e.stopPropagation()}>
            View
          </Link>
        </Button>
      ),
    },
  ];
}

export default function WorkersPage() {
  const router = useRouter();
  const { data: currentUser } = useCurrentUser();
  const { activeBranch } = useActiveBranch();
  const branchId = activeBranch?.id ?? currentUser?.branch ?? null;
  const { workersList, workersListLoading, fetchWorkersList } = useWorkersStore();
  const { formatInCurrency } = useCurrency();

  const [search, setSearch] = React.useState("");
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(DEFAULT_PAGE_SIZE);
  const [createOpen, setCreateOpen] = React.useState(false);

  const debouncedSearch = useDebounce(search, 300);

  React.useEffect(() => {
    fetchWorkersList({ search: debouncedSearch || undefined, page, page_size: pageSize });
  }, [debouncedSearch, page, pageSize, fetchWorkersList]);

  function handleSearchChange(value: string) {
    setSearch(value);
    setPage(1);
  }

  function handleWorkerCreated() {
    fetchWorkersList({ search: debouncedSearch || undefined, page, page_size: pageSize });
  }

  const workers = workersList?.results ?? [];

  return (
    <div className="flex flex-col gap-3 md:gap-6 md:p-6">
      <PageHeader
        title="Workers"
        primaryAction={
          branchId
            ? { label: "New Worker", icon: PlusIcon, onClick: () => setCreateOpen(true) }
            : undefined
        }
      />

      <div className="rounded-xl border border-border overflow-hidden bg-card">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between px-4 md:px-5 py-4 border-b border-border bg-muted/30">
          <div className="flex items-center gap-2">
            <UsersIcon className="size-4 text-muted-foreground" />
            <p className="text-sm font-medium">Workers</p>
            {workersList && <span className="text-xs text-muted-foreground">({workersList.count})</span>}
          </div>
          <div className="relative w-full sm:max-w-xs">
            <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
            <Input
              className="pl-9 h-9"
              placeholder="Search by name or phone..."
              value={search}
              onChange={(e) => handleSearchChange(e.target.value)}
            />
          </div>
        </div>

        <BaseTable<Worker>
          rowKey="id"
          columns={getColumns(formatInCurrency)}
          dataSource={workers}
          loading={workersListLoading}
          onRow={(worker) => ({
            onClick: () => router.push(`/dashboard/workers/${worker.id}`),
            className: "cursor-pointer",
          })}
          locale={{
            emptyText: (
              <div className="flex flex-col items-center justify-center py-12 text-center">
                <UsersIcon className="size-10 text-muted-foreground/50 mb-3" />
                <p className="text-sm font-medium text-muted-foreground">
                  {search ? "No workers match your search" : "No workers yet"}
                </p>
                {!search && branchId && (
                  <>
                    <p className="text-xs text-muted-foreground mt-1 mb-4">Add your first worker to get started.</p>
                    <WriteGuard>
                      <Button size="sm" onClick={() => setCreateOpen(true)}>
                        <PlusIcon />
                        Add Worker
                      </Button>
                    </WriteGuard>
                  </>
                )}
              </div>
            ),
          }}
          pagination={{
            current: page,
            pageSize,
            total: workersList?.count ?? 0,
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
      </div>

      {branchId && (
        <AddWorkerDialog
          open={createOpen}
          onOpenChange={setCreateOpen}
          onCreated={handleWorkerCreated}
          branchId={branchId}
        />
      )}
    </div>
  );
}
