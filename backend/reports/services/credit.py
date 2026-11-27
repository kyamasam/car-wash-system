from datetime import date
from decimal import Decimal

from django.db.models import Count, Max, Min, Q, Sum
from django.db.models.functions import TruncDay, TruncWeek, TruncMonth

from billing.constants import PaymentType
from billing.models import Invoice, Payment
from customers.services.credit import UNPAID, open_credit_jobs
from .utils import resolve_branch_ids


_TRUNC_MAP = {
    "day": TruncDay,
    "week": TruncWeek,
    "month": TruncMonth,
}


def _period(value) -> str:
    return value.date().isoformat() if hasattr(value, "date") else str(value)


def get_credit_report(user, start_date: date, end_date: date, granularity: str = "day", branch_id=None) -> dict:
    branch_ids = resolve_branch_ids(user, branch_id)
    TruncFn = _TRUNC_MAP.get(granularity, TruncDay)

    credit_jobs = open_credit_jobs().filter(branch__in=branch_ids)
    # Every credit payment, deposit and refund moves amount_paid, so all of them count as repayment.
    credit_payments = Payment.objects.filter(job__in=credit_jobs)

    issued_qs = credit_jobs.filter(created_at__date__range=(start_date, end_date))
    repaid_qs = credit_payments.filter(paid_at__date__range=(start_date, end_date))

    credit_issued = issued_qs.aggregate(total=Sum("total_amount"))["total"] or Decimal("0")
    repaid_totals = repaid_qs.aggregate(
        paid=Sum("amount", filter=~Q(type=PaymentType.REFUND)),
        refunded=Sum("amount", filter=Q(type=PaymentType.REFUND)),
    )
    credit_repaid = (repaid_totals["paid"] or Decimal("0")) - (repaid_totals["refunded"] or Decimal("0"))

    issued_series = {
        _period(row["period"]): row["total"]
        for row in issued_qs.annotate(period=TruncFn("created_at")).values("period").annotate(total=Sum("total_amount"))
    }
    repaid_series = {
        _period(row["period"]): (row["paid"] or Decimal("0")) - (row["refunded"] or Decimal("0"))
        for row in repaid_qs.annotate(period=TruncFn("paid_at")).values("period").annotate(
            paid=Sum("amount", filter=~Q(type=PaymentType.REFUND)),
            refunded=Sum("amount", filter=Q(type=PaymentType.REFUND)),
        )
    }
    time_series = [
        {
            "period": p,
            "issued": issued_series.get(p, Decimal("0")),
            "repaid": repaid_series.get(p, Decimal("0")),
        }
        for p in sorted(set(issued_series) | set(repaid_series))
    ]

    # Outstanding is a point-in-time balance, independent of the date range.
    unpaid_jobs = credit_jobs.alias(balance=UNPAID).filter(balance__gt=0, customer__isnull=False)
    outstanding = unpaid_jobs.aggregate(total=Sum(UNPAID))["total"] or Decimal("0")

    last_repayments = dict(
        credit_payments.exclude(type=PaymentType.REFUND)
        .values("job__customer")
        .annotate(last=Max("paid_at"))
        .values_list("job__customer", "last")
    )
    debtor_rows = (
        unpaid_jobs.values("customer", "customer__name", "customer__phone", "customer__credit_limit")
        .annotate(outstanding=Sum(UNPAID), unpaid_jobs=Count("id"), oldest_unpaid_at=Min("created_at"))
        .order_by("-outstanding")
    )
    debtors = []
    for row in debtor_rows:
        limit = row["customer__credit_limit"] or Decimal("0")
        debtors.append({
            "customer_id": row["customer"],
            "name": row["customer__name"],
            "phone": row["customer__phone"],
            "credit_limit": limit,
            "outstanding": row["outstanding"],
            "utilization_pct": float(row["outstanding"] / limit * 100) if limit else None,
            "unpaid_jobs": row["unpaid_jobs"],
            "oldest_unpaid_at": row["oldest_unpaid_at"],
            "last_repayment_at": last_repayments.get(row["customer"]),
        })

    uninvoiced_qs = (
        # Jobs on a voided invoice still need billing.
        unpaid_jobs.exclude(id__in=Invoice.jobs.through.objects.filter(invoice__deleted_at__isnull=True).values("job_id"))
        .annotate(balance=UNPAID)
        .select_related("customer")
        .order_by("created_at")
    )
    uninvoiced = [
        {
            "job_id": job.id,
            "job_number": job.job_number,
            "customer_id": job.customer_id,
            "customer_name": job.customer.name,
            "customer_phone": job.customer.phone,
            "created_at": job.created_at,
            "total_amount": job.total_amount,
            "balance": job.balance,
        }
        for job in uninvoiced_qs
    ]

    return {
        "start_date": str(start_date),
        "end_date": str(end_date),
        "granularity": granularity,
        "credit_issued": credit_issued,
        "credit_repaid": credit_repaid,
        "outstanding": outstanding,
        "credit_customers": len(debtors),
        "time_series": time_series,
        "debtors": debtors,
        "uninvoiced_total": sum((j["balance"] for j in uninvoiced), Decimal("0")),
        "uninvoiced": uninvoiced,
    }
