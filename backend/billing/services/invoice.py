from django.db import transaction
from django.utils import timezone

from billing.models import Invoice
from commons.models import Business

INVOICE_PREFIX = "INV-"


def active_invoices():
    return Invoice.objects.filter(deleted_at__isnull=True)


def next_invoice_number(business) -> str:
    """Next sequential number for `business`. Call inside a transaction that locks the business row."""
    last = (
        Invoice.objects.filter(business=business, invoice_number__startswith=INVOICE_PREFIX)
        .order_by("-invoice_number")
        .values_list("invoice_number", flat=True)
        .first()
    )
    seq = int(last[len(INVOICE_PREFIX):]) + 1 if last else 1
    return f"{INVOICE_PREFIX}{seq:06d}"


def create_invoice(*, user, customer, jobs, due_date=None, notes=None) -> Invoice:
    with transaction.atomic():
        # Serialise numbering per business so concurrent creates can't take the same number.
        business = Business.objects.select_for_update().get(pk=customer.business_id)
        invoice = Invoice.objects.create(
            business=business,
            branch_id=user.branch_id,
            customer=customer,
            invoice_number=next_invoice_number(business),
            due_date=due_date,
            notes=notes,
            created_by=user,
        )
        invoice.jobs.set(jobs)
    return invoice


def void_invoice(invoice: Invoice) -> None:
    """Soft-delete; its jobs can then be invoiced again."""
    invoice.deleted_at = timezone.now()
    invoice.is_active = False
    invoice.save(update_fields=["deleted_at", "is_active", "updated_at"])
