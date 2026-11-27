import { useApiMutation, useApiQuery } from "@/hooks/use-api";
import type {
  CommissionEntryListParams,
  CommissionEntryListResponse,
  CommissionEntrySummaryParams,
  CommissionSummaryResponse,
} from "@/types/billing/commission";

const buildQuery = (params: object): string => {
  const qs = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") qs.set(key, String(value));
  }
  return qs.toString();
};

export function useCommissionEntries(params: CommissionEntryListParams) {
  return useApiQuery<CommissionEntryListResponse>(`/billing/commission-entries/?${buildQuery(params)}`, {
    queryKey: ["commission-entries", params],
    placeholderData: (prev) => prev,
  });
}

export function useCommissionSummary(params: CommissionEntrySummaryParams) {
  return useApiQuery<CommissionSummaryResponse>(`/billing/commission-entries/summary/?${buildQuery(params)}`, {
    queryKey: ["commission-summary", params],
    placeholderData: (prev) => prev,
  });
}

// Pass onSuccess to mutate() rather than here: options passed here replace the invalidation.
export function useBulkMarkCommissionsPaid() {
  return useApiMutation<void, { ids: string[]; paid_at?: string }>({
    method: "POST",
    url: "/billing/commission-entries/bulk_mark_paid/",
    invalidateQueries: ["commission-entries", "commission-summary"],
  });
}
