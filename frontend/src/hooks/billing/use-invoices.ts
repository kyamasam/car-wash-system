import { useApiMutation, useApiQuery } from "@/hooks/use-api";
import type { CreateInvoicePayload, Invoice, InvoiceListResponse, PayInvoicePayload } from "@/types/billing/invoice";

export function useCustomerInvoices(customerId: string, page = 1, pageSize = 10) {
  return useApiQuery<InvoiceListResponse>(
    `/billing/invoices/?customer=${customerId}&page=${page}&page_size=${pageSize}`,
    {
      queryKey: ["customer-invoices", customerId, page, pageSize],
      placeholderData: (prev) => prev,
    },
  );
}

// Pass onSuccess to mutate() rather than here: options passed here replace the invalidation.
export function useCreateInvoice() {
  return useApiMutation<Invoice, CreateInvoicePayload>({
    method: "POST",
    url: "/billing/invoices/",
    invalidateQueries: ["customer-invoices", "customer-sales"],
  });
}

export function useVoidInvoice() {
  return useApiMutation<void, { id: string }>({
    method: "DELETE",
    url: ({ id }) => `/billing/invoices/${id}/`,
    invalidateQueries: ["customer-invoices", "customer-sales"],
  });
}

/** Pays the remaining balance of every job on the invoice in one transaction. */
export function usePayInvoice() {
  return useApiMutation<Invoice, PayInvoicePayload & { id: string }>({
    method: "POST",
    url: ({ id }) => `/billing/invoices/${id}/pay/`,
    invalidateQueries: ["customer-invoices", "customer-sales"],
  });
}
