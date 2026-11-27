"use client";

import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Progress } from "@/components/ui/progress";
import { BaseTable } from "@/components/ui/base-table";
import { cn } from "@/lib/utils";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
} from "recharts";
import type { ColumnsType } from "antd/es/table";
import { useCreditReport } from "@/hooks/reports/use-credit-report";
import type { CreditDebtor, UninvoicedCredit } from "@/types/reports/credit";
import type { ReportFilters } from "@/types/reports/filters";

function fmt(v: string | number) {
  return `KES ${Number(v).toLocaleString("en-KE", { maximumFractionDigits: 0 })}`;
}

function formatPeriod(period: string, granularity: string) {
  const d = new Date(period + "T00:00:00");
  if (granularity === "month") return d.toLocaleDateString("en-KE", { month: "short", year: "numeric" });
  if (granularity === "week") return `W/e ${d.toLocaleDateString("en-KE", { day: "numeric", month: "short" })}`;
  return d.toLocaleDateString("en-KE", { day: "numeric", month: "short" });
}

function formatDate(value: string | null) {
  return value ? new Date(value).toLocaleDateString("en-KE", { day: "numeric", month: "short", year: "numeric" }) : "—";
}

function daysSince(value: string | null) {
  return value ? Math.floor((Date.now() - new Date(value).getTime()) / 86_400_000) : null;
}

function UtilizationBar({ pct }: { pct: number | null }) {
  if (pct === null) return <span className="text-muted-foreground/50">No limit</span>;
  return (
    <div className="flex items-center gap-2 min-w-32">
      <Progress
        value={Math.min(pct, 100)}
        className={cn(
          "h-1.5",
          pct >= 100
            ? "[&>[data-slot=progress-indicator]]:bg-red-500"
            : pct >= 80
              ? "[&>[data-slot=progress-indicator]]:bg-amber-500"
              : "[&>[data-slot=progress-indicator]]:bg-emerald-500",
        )}
      />
      <span className={cn("text-xs tabular-nums w-10 text-right", pct >= 100 && "text-red-600 font-semibold")}>
        {pct.toFixed(0)}%
      </span>
    </div>
  );
}

const DEBTOR_COLUMNS: ColumnsType<CreditDebtor> = [
  {
    title: "Customer",
    key: "customer",
    render: (_, d) => (
      <Link href={`/dashboard/customers/${d.customer_id}`} className="hover:underline">
        <span className="font-medium">{d.name || d.phone}</span>
        {d.name && <span className="block text-xs text-muted-foreground">{d.phone}</span>}
      </Link>
    ),
  },
  {
    title: "Outstanding",
    key: "outstanding",
    align: "right",
    render: (_, d) => <span className="font-semibold whitespace-nowrap">{fmt(d.outstanding)}</span>,
  },
  {
    title: "Limit",
    key: "limit",
    align: "right",
    responsive: ["sm"],
    render: (_, d) => <span className="text-muted-foreground whitespace-nowrap">{fmt(d.credit_limit)}</span>,
  },
  {
    title: "Limit used",
    key: "utilization",
    render: (_, d) => <UtilizationBar pct={d.utilization_pct} />,
  },
  {
    title: "Unpaid sales",
    dataIndex: "unpaid_jobs",
    align: "right",
    responsive: ["md"],
  },
  {
    title: "Oldest unpaid",
    key: "oldest",
    responsive: ["md"],
    render: (_, d) => (
      <span className="whitespace-nowrap">
        {formatDate(d.oldest_unpaid_at)}
        <span className="block text-xs text-muted-foreground">{daysSince(d.oldest_unpaid_at)} days ago</span>
      </span>
    ),
  },
  {
    title: "Last repayment",
    key: "last_repayment",
    responsive: ["lg"],
    render: (_, d) => <span className="whitespace-nowrap text-muted-foreground">{formatDate(d.last_repayment_at)}</span>,
  },
];

const UNINVOICED_COLUMNS: ColumnsType<UninvoicedCredit> = [
  {
    title: "Job",
    key: "job",
    render: (_, j) => (
      <Link href={`/dashboard/jobs/${j.job_id}`} className="font-mono font-medium whitespace-nowrap hover:underline">
        {j.job_number}
      </Link>
    ),
  },
  {
    title: "Customer",
    key: "customer",
    render: (_, j) => (
      <Link href={`/dashboard/customers/${j.customer_id}`} className="hover:underline">
        {j.customer_name || j.customer_phone}
      </Link>
    ),
  },
  {
    title: "Date",
    key: "date",
    responsive: ["sm"],
    render: (_, j) => <span className="text-muted-foreground whitespace-nowrap">{formatDate(j.created_at)}</span>,
  },
  {
    title: "Total",
    key: "total",
    align: "right",
    responsive: ["md"],
    render: (_, j) => <span className="text-muted-foreground whitespace-nowrap">{fmt(j.total_amount)}</span>,
  },
  {
    title: "Balance",
    key: "balance",
    align: "right",
    render: (_, j) => <span className="font-semibold whitespace-nowrap">{fmt(j.balance)}</span>,
  },
];

interface Props {
  filters: ReportFilters;
}

export function CreditReport({ filters }: Props) {
  const { data, isLoading } = useCreditReport(filters);

  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-28" />
          ))}
        </div>
        <Skeleton className="h-64" />
        <Skeleton className="h-64" />
      </div>
    );
  }

  if (!data) return null;

  const timeData = data.time_series.map((row) => ({
    period: formatPeriod(row.period, data.granularity),
    issued: Number(row.issued),
    repaid: Number(row.repaid),
  }));

  const stats = [
    { label: "Credit Issued", value: fmt(data.credit_issued), hint: "In selected period" },
    { label: "Repaid", value: fmt(data.credit_repaid), hint: "In selected period" },
    {
      label: "Outstanding",
      value: fmt(data.outstanding),
      hint: `As of today · ${data.credit_customers} customer${data.credit_customers === 1 ? "" : "s"}`,
    },
    {
      label: "Uninvoiced",
      value: fmt(data.uninvoiced_total),
      hint: `${data.uninvoiced.length} sale${data.uninvoiced.length === 1 ? "" : "s"} not yet billed`,
    },
  ];

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {stats.map((s) => (
          <Card key={s.label}>
            <CardHeader className="pb-1">
              <CardTitle className="text-xs uppercase tracking-widest text-muted-foreground">{s.label}</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-xl sm:text-3xl font-black">{s.value}</p>
              <p className="text-xs text-muted-foreground mt-1">{s.hint}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-semibold">Issued vs Repaid</CardTitle>
        </CardHeader>
        <CardContent>
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={timeData} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
              <XAxis dataKey="period" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
              <YAxis
                tick={{ fontSize: 11 }}
                tickLine={false}
                axisLine={false}
                tickFormatter={(v) => `${(v / 1000).toFixed(0)}k`}
              />
              <Tooltip
                formatter={(v, name) => [`KES ${Number(v).toLocaleString()}`, name]}
                contentStyle={{ fontSize: 12, borderRadius: 8 }}
              />
              <Legend iconSize={10} wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="issued" name="Issued" fill="#f59e0b" radius={[4, 4, 0, 0]} />
              <Bar dataKey="repaid" name="Repaid" fill="#10b981" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-semibold">Debtors</CardTitle>
        </CardHeader>
        <CardContent>
          <BaseTable<CreditDebtor>
            rowKey="customer_id"
            columns={DEBTOR_COLUMNS}
            dataSource={data.debtors}
            pagination={{ pageSize: 10 }}
            locale={{ emptyText: "No outstanding credit" }}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-semibold">Uninvoiced Credit</CardTitle>
        </CardHeader>
        <CardContent>
          <BaseTable<UninvoicedCredit>
            rowKey="job_id"
            columns={UNINVOICED_COLUMNS}
            dataSource={data.uninvoiced}
            pagination={{ pageSize: 10 }}
            locale={{ emptyText: "Every credit sale is invoiced" }}
          />
        </CardContent>
      </Card>
    </div>
  );
}
