import uuid
from django.conf import settings
from django.db import models
from django.utils import timezone
from commons.models import UtilColumnsModel


class Invoice(UtilColumnsModel):
    """Bills a customer for one or more credit sales. Amounts are read live from the jobs."""

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    business = models.ForeignKey("commons.Business", on_delete=models.CASCADE, related_name="invoices")
    branch = models.ForeignKey(
        "commons.Branch", on_delete=models.SET_NULL, null=True, blank=True, related_name="invoices",
        help_text="Branch that issued the invoice; empty for business-level users",
    )
    customer = models.ForeignKey("customers.Customer", on_delete=models.PROTECT, related_name="invoices")
    invoice_number = models.CharField(max_length=20, editable=False)
    jobs = models.ManyToManyField("jobs.Job", related_name="invoices")
    issued_at = models.DateTimeField(default=timezone.now)
    due_date = models.DateField(blank=True, null=True)
    notes = models.TextField(blank=True, null=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="invoices_created"
    )

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["business", "invoice_number"], name="uniq_invoice_number_per_business"),
        ]

    def __str__(self):
        return self.invoice_number
