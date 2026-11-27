export interface Worker {
  id: string;
  branch: string;
  name: string;
  phone: string | null;
  is_commission_eligible: boolean;
  joined_at: string | null;
  created_at: string;
  updated_at: string;
  /** Read-only decimal string; sum of PAID commission entries. "0.00" on create/update responses. */
  readonly total_commission_paid: string;
  /** Read-only decimal string; sum of PENDING commission entries. "0.00" on create/update responses. */
  readonly total_commission_pending: string;
}

export interface WorkerListResponse {
  count: number;
  next: string | null;
  previous: string | null;
  results: Worker[];
}

export interface WorkerListParams {
  search?: string;
  page?: number;
  page_size?: number;
}

export interface WorkerAllParams {
  search?: string;
}

export interface CreateWorkerPayload {
  branch: string;
  name: string;
  phone?: string;
  is_commission_eligible?: boolean;
  joined_at?: string | null;
}

export interface UpdateWorkerPayload {
  name?: string;
  phone?: string | null;
  is_commission_eligible?: boolean;
  joined_at?: string | null;
}
