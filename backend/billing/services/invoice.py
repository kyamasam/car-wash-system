from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from billing.constants import PaymentType
from billing.models import Invoice, Payment
from billing.services.payment import record_payment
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


def invoice_transaction_code(invoice: Invoice, job, code: str) -> str:
    """One M-Pesa/bank code pays every job, so prefix it per job to keep Payment.transaction_code unique."""
    return f"{invoice.invoice_number}-{job.job_number}-{code}"


def pay_invoice(*, invoice: Invoice, user, method, paid_at, transaction_code=None, payer_phone=None,
                notes=None) -> list[Payment]:
    """Pay off the balance of every job on the invoice. Either all payments are recorded or none are."""
    with transaction.atomic():
        jobs = list(invoice.jobs.select_for_update().filter(deleted_at__isnull=True).order_by("created_at"))
        unpaid = [job for job in jobs if job.total_amount - job.amount_paid > 0]
        if not unpaid:
            raise ValidationError({"non_field_errors": ["This invoice is already fully paid."]})

        codes = {job.pk: invoice_transaction_code(invoice, job, transaction_code) for job in unpaid} \
            if transaction_code else {}
        max_length = Payment._meta.get_field("transaction_code").max_length
        if any(len(code) > max_length for code in codes.values()):
            raise ValidationError({"transaction_code": ["Transaction code is too long."]})
        if codes and Payment.objects.filter(transaction_code__in=codes.values()).exists():
            raise ValidationError({"transaction_code": ["This transaction code has already been used."]})

        try:
            payments = [
                record_payment(Payment(
                    job=job,
                    branch_id=job.branch_id,
                    type=PaymentType.PAYMENT,
                    method=method,
                    amount=job.total_amount - job.amount_paid,
                    transaction_code=codes.get(job.pk),
                    payer_phone=payer_phone,
                    paid_at=paid_at,
                    notes=notes or f"Invoice {invoice.invoice_number}",
                    received_by=user,
                ))
                for job in unpaid
            ]
        except IntegrityError:
            # Raised inside atomic(), so every payment recorded so far is rolled back with it.
            raise ValidationError({"transaction_code": ["This transaction code has already been used."]})
    return payments
