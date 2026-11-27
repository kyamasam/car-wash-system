from decimal import Decimal

from django.db.models import DecimalField, ExpressionWrapper, F, OuterRef, Q, Subquery, Sum, Value
from django.db.models.functions import Coalesce
from rest_framework.exceptions import ValidationError

from jobs.constants import JobStatus
from jobs.models import Job

_BALANCE_FIELD = DecimalField(max_digits=12, decimal_places=2)
_UNPAID = ExpressionWrapper(F("total_amount") - F("amount_paid"), output_field=_BALANCE_FIELD)


def _open_credit_jobs():
    """Credit sales that still count against a customer's limit."""
    return Job.objects.filter(is_credit_sale=True, deleted_at__isnull=True).filter(~Q(status=JobStatus.CANCELLED))


def credit_balance_expression():
    """
    Annotation for a Customer queryset: unpaid amount across the customer's open credit sales.
    A subquery, so it stays correct on querysets that already join jobs (e.g. branch scoping).
    """
    balance = (
        _open_credit_jobs()
        .filter(customer=OuterRef("pk"))
        .values("customer")
        .annotate(total=Sum(_UNPAID))
        .values("total")
    )
    return Coalesce(Subquery(balance, output_field=_BALANCE_FIELD), Value(Decimal("0")), output_field=_BALANCE_FIELD)


def outstanding_credit(customer, exclude_job=None) -> Decimal:
    qs = _open_credit_jobs().filter(customer=customer)
    if exclude_job is not None:
        qs = qs.exclude(pk=exclude_job.pk)
    return qs.aggregate(total=Sum(_UNPAID))["total"] or Decimal("0")


def ensure_credit_available(customer, amount, exclude_job=None):
    """Raise unless `customer` may take a credit sale of `amount` without exceeding their limit."""
    if customer is None:
        raise ValidationError({"is_credit_sale": "Select a customer to sell on credit."})
    if not customer.allow_credit:
        raise ValidationError({"is_credit_sale": "This customer is not allowed credit."})
    available = customer.credit_limit - outstanding_credit(customer, exclude_job=exclude_job)
    if amount > available:
        raise ValidationError(
            {"is_credit_sale": f"Exceeds credit limit: KES {max(available, Decimal('0')):,.2f} available, "
                               f"sale is KES {amount:,.2f}."}
        )
