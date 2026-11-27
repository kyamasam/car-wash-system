export interface CreditTimeSeriesItem {
  period: string;
  issued: string;
  repaid: string;
}

export interface CreditDebtor {
  customer_id: string;
  name: string | null;
  phone: string;
  credit_limit: string;
  outstanding: string;
  utilization_pct: number | null;
  unpaid_jobs: number;
  oldest_unpaid_at: string | null;
  last_repayment_at: string | null;
}

export interface UninvoicedCredit {
  job_id: string;
  job_number: string;
  customer_id: string;
  customer_name: string | null;
  customer_phone: string;
  created_at: string | null;
  total_amount: string;
  balance: string;
}

export interface CreditReport {
  start_date: string;
  end_date: string;
  granularity: string;
  credit_issued: string;
  credit_repaid: string;
  outstanding: string;
  credit_customers: number;
  time_series: CreditTimeSeriesItem[];
  debtors: CreditDebtor[];
  uninvoiced_total: string;
  uninvoiced: UninvoicedCredit[];
}
