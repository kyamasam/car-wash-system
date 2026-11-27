import type { PaymentMethod } from "@/types/billing/payment";
import type { PaymentStatus } from "@/types/jobs/job";

export interface InvoiceCustomer {
  id: string;
  name: string | null;
  phone: string;
  email: string | null;
}

export interface InvoiceJobItem {
  id: string;
  service_name: string;
  description: string | null;
  quantity: string;
  length: string | null;
  width: string | null;
  unit_price: string;
  line_total: string;
}

export interface InvoiceJob {
  id: string;
  job_number: string;
  created_at: string;
  plate_number: string | null;
  items: InvoiceJobItem[];
  subtotal: string;
  discount_amount: string;
  total_amount: string;
  amount_paid: string;
  payment_status: PaymentStatus;
}

export interface Invoice {
  id: string;
  invoice_number: string;
  business: string;
  branch: string | null;
  customer: InvoiceCustomer;
  jobs: InvoiceJob[];
  issued_at: string;
  due_date: string | null;
  notes: string | null;
  created_by: string | null;
  /** Summed live from the jobs, so they reflect payments made after issue. */
  total_amount: string;
  amount_paid: string;
  balance_due: string;
  created_at: string;
}

export interface InvoiceListResponse {
  count: number;
  next: string | null;
  previous: string | null;
  results: Invoice[];
}

export interface CreateInvoicePayload {
  customer: string;
  job_ids: string[];
  due_date?: string | null;
  notes?: string;
}

export interface PayInvoicePayload {
  method: PaymentMethod;
  paid_at: string;
  /** Stored on each job's payment as "<invoice>-<job>-<code>". */
  transaction_code?: string;
  payer_phone?: string;
  notes?: string;
}
