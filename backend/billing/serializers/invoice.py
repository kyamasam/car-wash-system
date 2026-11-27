from decimal import Decimal

from rest_framework import serializers

from billing.constants import PaymentMethod
from billing.models import Invoice
from customers.models import Customer
from jobs.constants import JobStatus
from jobs.models import Job, JobItem


class _InvoiceCustomerSerializer(serializers.ModelSerializer):
    class Meta:
        model = Customer
        fields = ["id", "name", "phone", "email"]


class _InvoiceJobItemSerializer(serializers.ModelSerializer):
    service_name = serializers.CharField(source="service.name", read_only=True)

    class Meta:
        model = JobItem
        fields = ["id", "service_name", "description", "quantity", "length", "width", "unit_price", "line_total"]


class InvoiceJobSerializer(serializers.ModelSerializer):
    plate_number = serializers.CharField(source="vehicle.plate_number", read_only=True, default=None)
    items = _InvoiceJobItemSerializer(many=True, read_only=True)

    class Meta:
        model = Job
        fields = [
            "id", "job_number", "created_at", "plate_number", "items", "subtotal", "discount_amount",
            "total_amount", "amount_paid", "payment_status",
        ]


class InvoiceSerializer(serializers.ModelSerializer):
    customer = _InvoiceCustomerSerializer(read_only=True)
    jobs = InvoiceJobSerializer(many=True, read_only=True)
    total_amount = serializers.SerializerMethodField()
    amount_paid = serializers.SerializerMethodField()
    balance_due = serializers.SerializerMethodField()

    class Meta:
        model = Invoice
        fields = [
            "id", "invoice_number", "business", "branch", "customer", "jobs", "issued_at", "due_date", "notes",
            "created_by", "total_amount", "amount_paid", "balance_due", "created_at",
        ]

    def _sum(self, obj, field) -> Decimal:
        return sum((getattr(job, field) for job in obj.jobs.all()), Decimal("0"))

    def get_total_amount(self, obj) -> Decimal:
        return self._sum(obj, "total_amount")

    def get_amount_paid(self, obj) -> Decimal:
        return self._sum(obj, "amount_paid")

    def get_balance_due(self, obj) -> Decimal:
        return max(self.get_total_amount(obj) - self.get_amount_paid(obj), Decimal("0"))


class InvoiceCreateSerializer(serializers.Serializer):
    customer = serializers.PrimaryKeyRelatedField(queryset=Customer.objects.all())
    job_ids = serializers.ListField(child=serializers.UUIDField(), min_length=1, max_length=200)
    due_date = serializers.DateField(required=False, allow_null=True)
    notes = serializers.CharField(required=False, allow_null=True, allow_blank=True)

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        # The view narrows these to what the user may see.
        if (customers := self.context.get("customer_queryset")) is not None:
            self.fields["customer"].queryset = customers

    def validate(self, attrs):
        customer = attrs["customer"]
        job_ids = set(attrs["job_ids"])
        jobs = list(self.context["job_queryset"].filter(pk__in=job_ids))
        if len(jobs) != len(job_ids):
            raise serializers.ValidationError({"job_ids": "One or more sales were not found."})

        for job in jobs:
            if job.customer_id != customer.pk:
                raise serializers.ValidationError({"job_ids": f"{job.job_number} belongs to another customer."})
            if not job.is_credit_sale:
                raise serializers.ValidationError({"job_ids": f"{job.job_number} is not a credit sale."})
            if job.status == JobStatus.CANCELLED:
                raise serializers.ValidationError({"job_ids": f"{job.job_number} is cancelled."})

        taken = (
            Invoice.jobs.through.objects.filter(job__in=jobs, invoice__deleted_at__isnull=True)
            .select_related("job", "invoice")
            .first()
        )
        if taken:
            raise serializers.ValidationError(
                {"job_ids": f"{taken.job.job_number} is already on invoice {taken.invoice.invoice_number}."}
            )

        attrs["jobs"] = jobs
        return attrs


class InvoicePaySerializer(serializers.Serializer):
    method = serializers.ChoiceField(choices=PaymentMethod.choices)
    paid_at = serializers.DateTimeField()
    # Stored per job as "<invoice>-<job>-<code>", so leave room for the prefix within the 100-char column.
    transaction_code = serializers.CharField(required=False, allow_null=True, allow_blank=True, max_length=60)
    payer_phone = serializers.CharField(required=False, allow_null=True, allow_blank=True, max_length=20)
    notes = serializers.CharField(required=False, allow_null=True, allow_blank=True)
