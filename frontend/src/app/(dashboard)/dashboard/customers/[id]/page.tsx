"use client";

import * as React from "react";
import { useParams, usePathname, useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeftIcon, Trash2Icon, PlusIcon, CarIcon, PencilIcon, PhoneIcon, MailIcon, StickyNoteIcon, CalendarIcon } from "lucide-react";

import { useCustomersStore } from "@/stores/customers-store";
import { useVehiclesStore } from "@/stores/vehicles-store";
import { AddVehicleDialog } from "@/components/jobs/add-vehicle-dialog";
import { CustomerCreditCard } from "@/components/customers/customer-credit-card";
import { CustomerSalesList } from "@/components/customers/customer-sales-list";
import { CustomerInvoicesList } from "@/components/customers/customer-invoices-list";
import { EditCustomerDialog } from "@/components/customers/edit-customer-dialog";
import { useCurrentUser } from "@/hooks/auth/use-current-user";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { BaseTable } from "@/components/ui/base-table";
import { Badge } from "@/components/ui/badge";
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
import type { ColumnsType } from "antd/es/table";
import type { UpdateCustomerPayload, Vehicle } from "@/types/customers/customer";
import { PageHeader } from "@/components/layout/page-header";
import { cn } from "@/lib/utils";

const VEHICLE_CATEGORY_LABELS: Record<string, string> = {
  saloon: "Saloon",
  suv: "SUV",
  pickup: "Pickup",
  matatu: "Matatu",
  lorry: "Lorry",
  other: "Other",
};

const TABS = ["sales", "invoices", "vehicles"] as const;
type Tab = (typeof TABS)[number];
const TAB_LABELS: Record<Tab, string> = { sales: "Sales", invoices: "Invoices", vehicles: "Vehicles" };
const isTab = (value: string | null): value is Tab => !!value && (TABS as readonly string[]).includes(value);

export default function CustomerDetailPage() {
  // useSearchParams needs a Suspense boundary in the App Router.
  return (
    <React.Suspense fallback={<CustomerDetailSkeleton />}>
      <CustomerDetail />
    </React.Suspense>
  );
}

function CustomerDetailSkeleton() {
  return (
    <div className="flex flex-col gap-3 md:gap-6 md:p-6">
      <Skeleton className="h-8 w-48" />
      <div className="grid grid-cols-12 gap-3 md:gap-6">
        <Skeleton className="col-span-12 lg:col-span-4 h-32 rounded-xl" />
        <Skeleton className="col-span-12 lg:col-span-8 h-32 rounded-xl" />
        <Skeleton className="col-span-12 h-9 w-72 rounded-lg" />
        <Skeleton className="col-span-12 h-64 rounded-xl" />
      </div>
    </div>
  );
}

function CustomerDetail() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab");
  const activeTab: Tab = isTab(tabParam) ? tabParam : "sales";

  const [salesCount, setSalesCount] = React.useState<number | null>(null);
  const [invoicesCount, setInvoicesCount] = React.useState<number | null>(null);

  function selectTab(tab: Tab) {
    const params = new URLSearchParams(searchParams.toString());
    if (tab === "sales") params.delete("tab");
    else params.set("tab", tab);
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }

  const {
    currentCustomer,
    currentCustomerLoading,
    currentCustomerError,
    fetchCustomerById,
    updateCustomer,
    deleteCustomer,
  } = useCustomersStore();

  const { vehiclesList, vehiclesListLoading, fetchVehiclesList, deleteVehicle } = useVehiclesStore();
  const { data: currentUser } = useCurrentUser();
  const canManageCredit =
    !!currentUser &&
    (currentUser.role === "owner" || currentUser.role === "manager" || String(currentUser.is_admin) === "true");

  const [isDeleting, setIsDeleting] = React.useState(false);
  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [editOpen, setEditOpen] = React.useState(false);

  const [addVehicleOpen, setAddVehicleOpen] = React.useState(false);
  const [vehicleToDelete, setVehicleToDelete] = React.useState<Vehicle | null>(null);
  const [isDeletingVehicle, setIsDeletingVehicle] = React.useState(false);
  const [vehiclePage, setVehiclePage] = React.useState(1);
  const [vehiclePageSize, setVehiclePageSize] = React.useState(10);

  React.useEffect(() => {
    fetchCustomerById(id);
    fetchVehiclesList({ customer: id, page: 1, page_size: 10 });
  }, [id]);

  function loadVehicles(page: number, pageSize: number) {
    setVehiclePage(page);
    setVehiclePageSize(pageSize);
    fetchVehiclesList({ customer: id, page, page_size: pageSize });
  }

  async function handleSave(payload: UpdateCustomerPayload) {
    const updated = await updateCustomer(id, payload);
    useCustomersStore.setState({ currentCustomer: updated });
  }

  async function handleSaveCredit(payload: UpdateCustomerPayload) {
    const updated = await updateCustomer(id, payload);
    useCustomersStore.setState({ currentCustomer: updated });
  }

  async function handleDelete() {
    setIsDeleting(true);
    try {
      await deleteCustomer(id);
      router.push("/dashboard/customers");
    } finally {
      setIsDeleting(false);
    }
  }

  function handleVehicleCreated() {
    loadVehicles(vehiclePage, vehiclePageSize);
  }

  async function handleDeleteVehicle() {
    if (!vehicleToDelete) return;
    setIsDeletingVehicle(true);
    try {
      await deleteVehicle(vehicleToDelete.id);
      // Step back if that was the last vehicle on a later page.
      const lastOnPage = (vehiclesList?.results.length ?? 0) === 1 && vehiclePage > 1;
      loadVehicles(lastOnPage ? vehiclePage - 1 : vehiclePage, vehiclePageSize);
      setVehicleToDelete(null);
    } finally {
      setIsDeletingVehicle(false);
    }
  }

  if (currentCustomerLoading) {
    return <CustomerDetailSkeleton />;
  }

  if (currentCustomerError || !currentCustomer) {
    return (
      <div className="flex flex-col gap-4 p-3 sm:p-6">
        <Link href="/dashboard/customers">
          <Button variant="ghost" size="sm">
            <ArrowLeftIcon />
            Back to Customers
          </Button>
        </Link>
        <p className="text-sm text-destructive">
          {currentCustomerError ?? "Customer not found."}
        </p>
      </div>
    );
  }

  const vehicles = vehiclesList?.results ?? [];
  const vehicleColumns: ColumnsType<Vehicle> = [
    {
      title: "Plate",
      key: "plate",
      render: (_, vehicle) => <span className="font-mono font-medium whitespace-nowrap">{vehicle.plate_number}</span>,
    },
    {
      title: "Category",
      key: "category",
      responsive: ["sm"],
      render: (_, vehicle) =>
        vehicle.vehicle_category ? (
          <Badge variant="secondary" className="text-xs capitalize">
            {VEHICLE_CATEGORY_LABELS[vehicle.vehicle_category] ?? vehicle.vehicle_category}
          </Badge>
        ) : (
          <span className="text-muted-foreground/50">—</span>
        ),
    },
    {
      title: "Make / Model",
      key: "make_model",
      responsive: ["md"],
      render: (_, vehicle) => (
        <span className="text-muted-foreground">
          {[vehicle.make, vehicle.model].filter(Boolean).join(" ") || (
            <span className="text-muted-foreground/50">—</span>
          )}
        </span>
      ),
    },
    {
      title: "Color",
      key: "color",
      responsive: ["lg"],
      render: (_, vehicle) => (
        <span className="text-muted-foreground">
          {vehicle.color ?? <span className="text-muted-foreground/50">—</span>}
        </span>
      ),
    },
    {
      title: <span className="sr-only">Actions</span>,
      key: "actions",
      align: "right",
      render: (_, vehicle) => (
        <Button
          variant="ghost"
          size="sm"
          className="text-destructive hover:text-destructive hover:bg-destructive/10"
          aria-label={`Remove ${vehicle.plate_number}`}
          onClick={() => setVehicleToDelete(vehicle)}
        >
          <Trash2Icon className="size-3.5" />
        </Button>
      ),
    },
  ];
  const counts: Record<Tab, number | null> = {
    sales: salesCount,
    invoices: invoicesCount,
    vehicles: vehiclesList ? vehiclesList.count : null,
  };

  return (
    <div className="flex flex-col gap-3 md:gap-6 md:p-6">
      <PageHeader
        back="/dashboard/customers"
        title={currentCustomer.name ?? currentCustomer.phone}
        actions={
          <>
            <Button variant="outline" size="sm" onClick={() => setEditOpen(true)}>
              <PencilIcon className="size-4" />
              <span className="max-sm:sr-only">Edit customer</span>
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="text-destructive hover:text-destructive hover:bg-destructive/10"
              onClick={() => setDeleteOpen(true)}
            >
              <Trash2Icon className="size-4" />
              <span className="max-sm:sr-only">Delete customer</span>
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
              <span className="font-medium">{currentCustomer.phone}</span>
            </DetailRow>
            <DetailRow icon={MailIcon} label="Email">
              {currentCustomer.email ?? <span className="text-muted-foreground/50">—</span>}
            </DetailRow>
            <DetailRow icon={StickyNoteIcon} label="Notes">
              {currentCustomer.notes ? (
                <span className="text-muted-foreground line-clamp-2 whitespace-normal">{currentCustomer.notes}</span>
              ) : (
                <span className="text-muted-foreground/50">—</span>
              )}
            </DetailRow>
            <DetailRow icon={CalendarIcon} label="Added">
              <span className="text-muted-foreground">
                {new Date(currentCustomer.created_at).toLocaleDateString()}
              </span>
            </DetailRow>
          </dl>
        </div>

        <div className="col-span-12 lg:col-span-8 min-w-0">
          <CustomerCreditCard
            key={`${currentCustomer.allow_credit}-${currentCustomer.credit_limit}`}
            customer={currentCustomer}
            canManage={canManageCredit}
            onSave={handleSaveCredit}
          />
        </div>

        {/* Section pills */}
        <div className="col-span-12 min-w-0 -mx-4 px-4 md:mx-0 md:px-0 overflow-x-auto">
          <div role="tablist" aria-label="Customer sections" className="inline-flex gap-1 rounded-lg bg-muted p-1">
            {TABS.map((tab) => {
              const active = tab === activeTab;
              return (
                <button
                  key={tab}
                  type="button"
                  role="tab"
                  id={`customer-tab-${tab}`}
                  aria-selected={active}
                  aria-controls={`customer-panel-${tab}`}
                  onClick={() => selectTab(tab)}
                  className={cn(
                    "whitespace-nowrap rounded-md px-3 md:px-4 py-1.5 text-sm font-medium transition-colors",
                    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    active
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {TAB_LABELS[tab]}
                  {counts[tab] !== null && (
                    <span className={cn("ml-1", active ? "text-muted-foreground" : "text-muted-foreground/70")}>
                      ({counts[tab]})
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Panels stay mounted so filters, pages and selections survive tab switches. */}
        <div
          role="tabpanel"
          id="customer-panel-sales"
          aria-labelledby="customer-tab-sales"
          hidden={activeTab !== "sales"}
          className="col-span-12 min-w-0"
        >
          <CustomerSalesList customerId={id} onCountChange={setSalesCount} />
        </div>
        <div
          role="tabpanel"
          id="customer-panel-invoices"
          aria-labelledby="customer-tab-invoices"
          hidden={activeTab !== "invoices"}
          className="col-span-12 min-w-0"
        >
          <CustomerInvoicesList customerId={id} onCountChange={setInvoicesCount} />
        </div>
        <div
          role="tabpanel"
          id="customer-panel-vehicles"
          aria-labelledby="customer-tab-vehicles"
          hidden={activeTab !== "vehicles"}
          className="col-span-12 min-w-0"
        >
          {/* Vehicles */}
          <div className="rounded-xl border border-border overflow-hidden bg-card">
            <div className="flex items-center justify-between px-4 md:px-5 py-4 border-b border-border bg-muted/30">
              <div className="flex items-center gap-2">
                <CarIcon className="size-4 text-muted-foreground" />
                <p className="text-sm font-medium">Vehicles</p>
              </div>
              <Button size="sm" variant="outline" onClick={() => setAddVehicleOpen(true)}>
                <PlusIcon />
                Add Vehicle
              </Button>
            </div>

            <BaseTable<Vehicle>
              rowKey="id"
              columns={vehicleColumns}
              dataSource={vehicles}
              loading={vehiclesListLoading}
              locale={{
                emptyText: (
                  <div className="flex flex-col items-center justify-center py-8 text-center">
                    <CarIcon className="size-8 text-muted-foreground/40 mb-2" />
                    <p className="text-sm text-muted-foreground">No vehicles added yet.</p>
                  </div>
                ),
              }}
              pagination={{
                current: vehiclePage,
                pageSize: vehiclePageSize,
                total: vehiclesList?.count ?? 0,
                onChange: (nextPage, nextSize) =>
                  loadVehicles(nextSize !== vehiclePageSize ? 1 : nextPage, nextSize),
              }}
            />
          </div>
        </div>
      </div>

      <EditCustomerDialog
        customer={currentCustomer}
        open={editOpen}
        onOpenChange={setEditOpen}
        onSave={handleSave}
      />

      {/* Delete customer confirmation */}
      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete customer?</AlertDialogTitle>
            <AlertDialogDescription>
              Remove <strong>{currentCustomer.name ?? currentCustomer.phone}</strong> permanently? This cannot be undone.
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

      {/* Delete vehicle confirmation */}
      <AlertDialog open={!!vehicleToDelete} onOpenChange={(open) => !open && setVehicleToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove vehicle?</AlertDialogTitle>
            <AlertDialogDescription>
              Remove <strong>{vehicleToDelete?.plate_number}</strong> from this customer? This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={handleDeleteVehicle}
              disabled={isDeletingVehicle}
            >
              {isDeletingVehicle ? "Removing..." : "Remove"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Add vehicle dialog */}
      <AddVehicleDialog
        open={addVehicleOpen}
        onOpenChange={setAddVehicleOpen}
        onCreated={handleVehicleCreated}
        defaultCustomerId={id}
      />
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
