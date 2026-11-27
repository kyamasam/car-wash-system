export type VehicleCategory = "saloon" | "suv" | "pickup" | "matatu" | "lorry" | "other";

export interface Vehicle {
  id: string;
  plate_number: string;
  customer: string | null;
  vehicle_category: VehicleCategory | null;
  make: string | null;
  model: string | null;
  color: string | null;
  is_active: boolean;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface VehicleListResponse {
  count: number;
  next: string | null;
  previous: string | null;
  results: Vehicle[];
}

export interface VehicleListParams {
  search?: string;
  vehicle_category?: VehicleCategory;
  customer?: string;
  page?: number;
  page_size?: number;
}

export interface VehicleAllParams {
  search?: string;
  vehicle_category?: VehicleCategory;
}

export interface Customer {
  id: string;
  name: string | null;
  phone: string;
  email: string | null;
  notes: string | null;
  allow_credit: boolean;
  credit_limit: string;
  /** Unpaid amount on open credit sales; null where not provided (e.g. nested in a job). */
  credit_balance: string | null;
  is_active: boolean;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface CustomerListResponse {
  count: number;
  next: string | null;
  previous: string | null;
  results: Customer[];
}

export interface CustomerCreditSummary {
  total_outstanding: string;
  customers_with_balance: number;
}

export type CustomerOrdering = "credit_balance" | "-credit_balance";

export interface CustomerListParams {
  search?: string;
  allow_credit?: boolean;
  has_outstanding_credit?: boolean;
  ordering?: CustomerOrdering;
  page?: number;
  page_size?: number;
}

export interface CustomerAllParams {
  search?: string;
  allow_credit?: boolean;
  has_outstanding_credit?: boolean;
  ordering?: CustomerOrdering;
}

export interface CreateCustomerPayload {
  phone: string;
  name?: string;
  email?: string;
  notes?: string;
}

export interface UpdateCustomerPayload {
  phone?: string;
  name?: string | null;
  email?: string | null;
  notes?: string | null;
  allow_credit?: boolean;
  credit_limit?: string | number;
}

export interface CreateVehiclePayload {
  plate_number: string;
  customer?: string | null;
  vehicle_category?: VehicleCategory | null;
  make?: string | null;
  model?: string | null;
  color?: string | null;
}

export interface UpdateVehiclePayload {
  plate_number?: string;
  customer?: string | null;
  vehicle_category?: VehicleCategory | null;
  make?: string | null;
  model?: string | null;
  color?: string | null;
}
