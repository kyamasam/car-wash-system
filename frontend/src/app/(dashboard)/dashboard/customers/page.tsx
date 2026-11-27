"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PlusIcon, UsersIcon, SearchIcon, XIcon, WalletIcon } from "lucide-react";
import type { ColumnsType, SorterResult } from "antd/es/table/interface";
import type { TableProps } from "antd";

import { useCustomersStore } from "@/stores/customers-store";
import { useDebounce } from "@/hooks/use-debounce";
import { useTableParams, type TableParams, type TableParamsPatch } from "@/hooks/use-table-params";
import { useCurrency } from "@/contexts/currency-context";
import { AddCustomerDialog } from "@/components/jobs/add-customer-dialog";
import { Button } from "@/components/ui/button";
import { WriteGuard } from "@/components/subscriptions/write-guard";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { BaseTable, PAGE_SIZE_OPTIONS } from "@/components/ui/base-table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { Customer, CustomerListParams, CustomerOrdering } from "@/types/customers/customer";
import { PageHeader } from "@/components/layout/page-header";

const DEFAULT_PAGE_SIZE = 10;

type BoolFilter = "" | "true" | "false";

const boolFilter = (value: string | undefined): BoolFilter =>
  value === "true" || value === "false" ? value : "";

const toBool = (value: BoolFilter) => (value === "" ? undefined : value === "true");

/** Reads the table state from the URL, ignoring anything malformed. Keys match the API's filter names. */
function parseParams(params: TableParams) {
  const page = Number(params.page);
  const pageSize = Number(params.page_size);
  const ordering: CustomerOrdering | undefined =
    params.ordering === "credit_balance" || params.ordering === "-credit_balance" ? params.ordering : undefined;
  return {
    search: params.search ?? "",
    allowCredit: boolFilter(params.allow_credit),
    hasOutstanding: boolFilter(params.has_outstanding_credit),
    ordering,
    page: Number.isInteger(page) && page > 0 ? page : 1,
    pageSize: PAGE_SIZE_OPTIONS.includes(pageSize) ? pageSize : DEFAULT_PAGE_SIZE,
  };
}

function getColumns(
  formatInCurrency: (amount: number) => string,
  ordering: CustomerOrdering | undefined,
): ColumnsType<Customer> {
  return [
    {
      title: "Name",
      key: "name",
      render: (_, customer) => (
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-full bg-primary/10 text-primary flex items-center justify-center text-xs font-bold shrink-0">
            {(customer.name ?? customer.phone).charAt(0).toUpperCase()}
          </div>
          <Link
            href={`/dashboard/customers/${customer.id}`}
            className="font-medium hover:underline"
            onClick={(e) => e.stopPropagation()}
          >
            {customer.name ?? <span className="text-muted-foreground/50 font-normal">—</span>}
          </Link>
          {customer.allow_credit && (
            <Badge variant="secondary" className="text-xs">
              Credit
            </Badge>
          )}
        </div>
      ),
    },
    {
      title: "Phone",
      key: "phone",
      render: (_, customer) => <span className="text-muted-foreground whitespace-nowrap">{customer.phone}</span>,
    },
    {
      title: "Email",
      key: "email",
      responsive: ["sm"],
      render: (_, customer) => (
        <span className="text-muted-foreground">
          {customer.email ?? <span className="text-muted-foreground/50">—</span>}
        </span>
      ),
    },
    {
      title: "Outstanding credit",
      key: "credit_balance",
      align: "right",
      sorter: true,
      sortOrder: ordering === "credit_balance" ? "ascend" : ordering === "-credit_balance" ? "descend" : null,
      sortDirections: ["descend", "ascend"],
      render: (_, customer) => <CreditUsage customer={customer} formatInCurrency={formatInCurrency} />,
    },
    {
      title: "Added",
      key: "created_at",
      responsive: ["md"],
      render: (_, customer) => (
        <span className="text-muted-foreground whitespace-nowrap">
          {new Date(customer.created_at).toLocaleDateString()}
        </span>
      ),
    },
    {
      title: <span className="sr-only">Actions</span>,
      key: "actions",
      align: "right",
      render: (_, customer) => (
        <Button variant="ghost" size="sm" asChild>
          <Link href={`/dashboard/customers/${customer.id}`} onClick={(e) => e.stopPropagation()}>
            View
          </Link>
        </Button>
      ),
    },
  ];
}

export default function CustomersPage() {
  // useSearchParams needs a Suspense boundary in the App Router.
  return (
    <React.Suspense fallback={<div className="h-64 rounded-xl border border-border bg-card animate-pulse md:m-6" />}>
      <CustomersPageInner />
    </React.Suspense>
  );
}

function CustomersPageInner() {
  const router = useRouter();
  const {
    customersList,
    customersListLoading,
    fetchCustomersList,
    creditSummary,
    creditSummaryLoading,
    fetchCreditSummary,
  } = useCustomersStore();
  const { formatInCurrency } = useCurrency();

  const [rawParams, updateParams] = useTableParams(true);
  const { search, allowCredit, hasOutstanding, ordering, page, pageSize } = React.useMemo(
    () => parseParams(rawParams),
    [rawParams],
  );
  const [searchInput, setSearchInput] = React.useState(search);
  const [createOpen, setCreateOpen] = React.useState(false);

  const debouncedSearch = useDebounce(searchInput, 300);
  // Only push once the input has settled, so a stale debounced value can't undo "Clear".
  React.useEffect(() => {
    if (debouncedSearch === searchInput && debouncedSearch !== search) {
      updateParams({ search: debouncedSearch, page: undefined });
    }
  }, [debouncedSearch, searchInput, search, updateParams]);

  const query: CustomerListParams = React.useMemo(
    () => ({
      search: search || undefined,
      allow_credit: toBool(allowCredit),
      has_outstanding_credit: toBool(hasOutstanding),
      ordering,
      page,
      page_size: pageSize,
    }),
    [search, allowCredit, hasOutstanding, ordering, page, pageSize],
  );

  React.useEffect(() => {
    fetchCustomersList(query);
  }, [query, fetchCustomersList]);

  React.useEffect(() => {
    fetchCreditSummary();
  }, [fetchCreditSummary]);

  const anyFilterActive = !!(search || allowCredit || hasOutstanding);

  /** New filters show different rows, so start over on page 1. */
  function changeFilters(patch: TableParamsPatch) {
    updateParams({ ...patch, page: undefined });
  }

  function clearFilters() {
    setSearchInput("");
    changeFilters({ search: undefined, allow_credit: undefined, has_outstanding_credit: undefined });
  }

  const handleTableChange: TableProps<Customer>["onChange"] = (pagination, _filters, sorter, { action }) => {
    if (action === "sort") {
      const { order } = sorter as SorterResult<Customer>;
      changeFilters({
        ordering: order === "ascend" ? "credit_balance" : order === "descend" ? "-credit_balance" : undefined,
      });
      return;
    }
    if (action === "paginate") {
      const nextSize = pagination.pageSize ?? pageSize;
      const nextPage = nextSize !== pageSize ? 1 : (pagination.current ?? 1);
      updateParams({
        page: nextPage === 1 ? undefined : String(nextPage),
        page_size: nextSize === DEFAULT_PAGE_SIZE ? undefined : String(nextSize),
      });
    }
  };

  const customers = customersList?.results ?? [];

  return (
    <div className="flex flex-col gap-3 md:gap-6 md:p-6">
      <PageHeader
        title="Customers"
        primaryAction={{ label: "New Customer", icon: PlusIcon, onClick: () => setCreateOpen(true) }}
      />

      <OutstandingCreditCard
        total={creditSummary ? Number(creditSummary.total_outstanding) : null}
        customerCount={creditSummary?.customers_with_balance ?? 0}
        loading={creditSummaryLoading && !creditSummary}
        formatInCurrency={formatInCurrency}
        onShowCustomers={() =>
          changeFilters({ has_outstanding_credit: "true", ordering: "-credit_balance" })
        }
      />

      <div className="rounded-xl border border-border overflow-hidden bg-card">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between px-4 md:px-5 py-4 border-b border-border bg-muted/30">
          <div className="flex items-center gap-2 shrink-0">
            <UsersIcon className="size-4 text-muted-foreground" />
            <p className="text-sm font-medium">Customers</p>
            {customersList && (
              <span className="text-xs text-muted-foreground">
                ({customersList.count}
                {anyFilterActive ? " matching" : ""})
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center lg:justify-end">
            <div className="relative col-span-2 sm:w-64">
              <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
              <Input
                className="pl-9 h-9"
                placeholder="Search by name, phone or email..."
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
              />
            </div>

            <Select value={allowCredit} onValueChange={(v) => changeFilters({ allow_credit: v })}>
              <SelectTrigger className="h-9 w-full sm:w-36 text-xs">
                <SelectValue placeholder="All customers" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="">All customers</SelectItem>
                <SelectItem value="true">Credit allowed</SelectItem>
                <SelectItem value="false">No credit</SelectItem>
              </SelectContent>
            </Select>

            <Select value={hasOutstanding} onValueChange={(v) => changeFilters({ has_outstanding_credit: v })}>
              <SelectTrigger className="h-9 w-full sm:w-40 text-xs">
                <SelectValue placeholder="Any balance" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="">Any balance</SelectItem>
                <SelectItem value="true">Has outstanding</SelectItem>
                <SelectItem value="false">No outstanding</SelectItem>
              </SelectContent>
            </Select>

            {anyFilterActive && (
              <Button variant="ghost" size="sm" className="h-9 text-xs" onClick={clearFilters}>
                <XIcon />
                Clear
              </Button>
            )}
          </div>
        </div>

        <BaseTable<Customer>
          rowKey="id"
          columns={getColumns(formatInCurrency, ordering)}
          dataSource={customers}
          loading={customersListLoading}
          onChange={handleTableChange}
          onRow={(customer) => ({
            onClick: () => router.push(`/dashboard/customers/${customer.id}`),
            className: "cursor-pointer",
          })}
          locale={{
            emptyText: (
              <div className="flex flex-col items-center justify-center py-12 text-center">
                <UsersIcon className="size-10 text-muted-foreground/50 mb-3" />
                <p className="text-sm font-medium text-muted-foreground">
                  {anyFilterActive ? "No customers match these filters" : "No customers yet"}
                </p>
                {!anyFilterActive && (
                  <>
                    <p className="text-xs text-muted-foreground mt-1 mb-4">Add your first customer to get started.</p>
                    <WriteGuard>
                      <Button size="sm" onClick={() => setCreateOpen(true)}>
                        <PlusIcon />
                        Add Customer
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
            total: customersList?.count ?? 0,
          }}
        />
      </div>

      <AddCustomerDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        onCreated={() => fetchCustomersList(query)}
      />
    </div>
  );
}

function OutstandingCreditCard({
  total,
  customerCount,
  loading,
  formatInCurrency,
  onShowCustomers,
}: {
  total: number | null;
  customerCount: number;
  loading: boolean;
  formatInCurrency: (amount: number) => string;
  onShowCustomers: () => void;
}) {
  return (
    <div className="rounded-xl border border-border bg-card px-4 md:px-5 py-4 flex items-center justify-between gap-4">
      <div className="flex items-center gap-3 min-w-0">
        <div className="size-10 rounded-full bg-primary/10 text-primary flex items-center justify-center shrink-0">
          <WalletIcon className="size-5" />
        </div>
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground">Total outstanding credit</p>
          {loading || total === null ? (
            <div className="h-7 w-32 rounded bg-muted animate-pulse mt-0.5" />
          ) : (
            <p className="text-xl font-semibold tabular-nums">{formatInCurrency(total)}</p>
          )}
          {!loading && total !== null && (
            <p className="text-xs text-muted-foreground/70">
              {customerCount === 0
                ? "No customers owe anything"
                : `Across ${customerCount} customer${customerCount === 1 ? "" : "s"}`}
            </p>
          )}
        </div>
      </div>
      {customerCount > 0 && (
        <Button variant="outline" size="sm" className="shrink-0" onClick={onShowCustomers}>
          View
        </Button>
      )}
    </div>
  );
}

function CreditUsage({
  customer,
  formatInCurrency,
}: {
  customer: Customer;
  formatInCurrency: (amount: number) => string;
}) {
  const balance = Number(customer.credit_balance ?? 0);
  if (!customer.allow_credit && balance <= 0) {
    return <span className="text-muted-foreground/50">—</span>;
  }
  const limit = Number(customer.credit_limit);
  const atLimit = balance >= limit;
  return (
    <div className="whitespace-nowrap tabular-nums">
      <span className={atLimit ? "font-medium text-destructive" : "font-medium"}>{formatInCurrency(balance)}</span>
      {customer.allow_credit && (
        <p className="text-xs text-muted-foreground/70">of {formatInCurrency(limit)}</p>
      )}
    </div>
  );
}
