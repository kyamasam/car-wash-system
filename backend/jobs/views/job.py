from django.db import transaction
from django.db.models import Prefetch
from django.utils import timezone
from django_filters.rest_framework import DjangoFilterBackend
from rest_framework import mixins, status
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.filters import SearchFilter
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.viewsets import GenericViewSet, ModelViewSet
from drf_spectacular.utils import extend_schema_view, extend_schema

from billing.models import Invoice
from commons.mixins import BranchScopedMixin
from customers.models import Customer
from customers.services.credit import ensure_credit_available
from jobs.constants import JobStatus, PaymentStatus
from jobs.filters import JobFilter
from jobs.models import Job, JobItem, JobPhoto
from jobs.permissions import CanDeleteJob, can_manage_deleted_jobs
from jobs.services.job_deletion import soft_delete_job
from jobs.serializers import (
    JobCreateSerializer,
    JobCreditSerializer,
    JobItemSerializer,
    JobPhotoSerializer,
    JobPhotoUploadSerializer,
    JobSerializer,
)


@extend_schema_view(
    list=extend_schema(tags=["jobs"]),
    retrieve=extend_schema(tags=["jobs"]),
    create=extend_schema(tags=["jobs"]),
    update=extend_schema(tags=["jobs"]),
    partial_update=extend_schema(tags=["jobs"]),
    destroy=extend_schema(tags=["jobs"]),
)
class JobViewSet(BranchScopedMixin, ModelViewSet):
    queryset = Job.objects.select_related("branch", "customer", "vehicle", "worker", "deleted_by").prefetch_related(
        "items__service", "photos", "payments", "commission_entries",
        Prefetch("invoices", queryset=Invoice.objects.filter(deleted_at__isnull=True), to_attr="active_invoices"),
    ).order_by('-created_at')
    filter_backends = [DjangoFilterBackend, SearchFilter]
    filterset_class = JobFilter
    search_fields = ["job_number", "customer__phone", "customer__name", "vehicle__plate_number"]

    def get_queryset(self):
        qs = super().get_queryset()
        can_view_deleted = can_manage_deleted_jobs(self.request.user)
        if self.action == "list":
            if can_view_deleted and self.request.query_params.get("deleted") in ("true", "1"):
                return qs.filter(deleted_at__isnull=False)
            return qs.filter(deleted_at__isnull=True)
        # Owners/managers can open a deleted job read-only; every write ignores deleted jobs.
        if self.action == "retrieve" and can_view_deleted:
            return qs
        return qs.filter(deleted_at__isnull=True)

    def get_permissions(self):
        permissions = super().get_permissions()
        if self.action == "destroy":
            permissions.append(CanDeleteJob())
        return permissions

    def get_serializer_class(self):
        if self.action == "create":
            return JobCreateSerializer
        return JobSerializer

    def perform_destroy(self, instance):
        soft_delete_job(instance, user=self.request.user)

    @extend_schema(tags=["jobs"], request=JobCreditSerializer, responses=JobSerializer)
    @action(detail=True, methods=["post"], url_path="credit")
    def set_credit(self, request, pk=None):
        """Mark an existing sale as credit (or back to cash). Its unpaid balance must fit the customer's limit."""
        serializer = JobCreditSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        is_credit_sale = serializer.validated_data["is_credit_sale"]

        job = self.get_object()
        with transaction.atomic():
            job = Job.objects.select_for_update().get(pk=job.pk)
            if is_credit_sale and not job.is_credit_sale:
                if job.status == JobStatus.CANCELLED:
                    raise ValidationError({"is_credit_sale": "A cancelled sale cannot be put on credit."})
                if job.payment_status in (PaymentStatus.PAID, PaymentStatus.REFUNDED):
                    raise ValidationError({"is_credit_sale": "This sale has no balance to put on credit."})
                # Lock the customer so concurrent sales can't both spend the same headroom.
                customer = Customer.objects.select_for_update().get(pk=job.customer_id) if job.customer_id else None
                ensure_credit_available(customer, job.total_amount - job.amount_paid, exclude_job=job)
            elif not is_credit_sale and job.is_credit_sale:
                if job.invoices.filter(deleted_at__isnull=True).exists():
                    raise ValidationError({"is_credit_sale": "Void this sale's invoice before taking it off credit."})

            if job.is_credit_sale != is_credit_sale:
                job.is_credit_sale = is_credit_sale
                job.updated_at = timezone.now()
                job.save(update_fields=["is_credit_sale", "updated_at"])

        return Response(JobSerializer(self.get_queryset().get(pk=job.pk), context=self.get_serializer_context()).data)


@extend_schema_view(
    list=extend_schema(tags=["jobs"]),
    retrieve=extend_schema(tags=["jobs"]),
    create=extend_schema(tags=["jobs"]),
    update=extend_schema(tags=["jobs"]),
    partial_update=extend_schema(tags=["jobs"]),
    destroy=extend_schema(tags=["jobs"]),
)
class JobItemViewSet(BranchScopedMixin, ModelViewSet):
    branch_lookup_field = "job__branch"
    queryset = JobItem.objects.filter(job__deleted_at__isnull=True).select_related("job", "service")
    serializer_class = JobItemSerializer


@extend_schema_view(
    list=extend_schema(tags=["jobs"]),
    retrieve=extend_schema(tags=["jobs"]),
    create=extend_schema(tags=["jobs"], request=JobPhotoUploadSerializer, responses=JobPhotoSerializer(many=True)),
    partial_update=extend_schema(tags=["jobs"]),
    destroy=extend_schema(tags=["jobs"]),
)
class JobPhotoViewSet(
    BranchScopedMixin,
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.UpdateModelMixin,
    mixins.DestroyModelMixin,
    GenericViewSet,
):
    """
    Photos attached to a sale. Upload several at once with a multipart POST:
    `job=<id>` plus one `images` part per file. PATCH edits the caption only.
    """

    branch_lookup_field = "job__branch"
    queryset = JobPhoto.objects.filter(job__deleted_at__isnull=True).select_related("job")
    serializer_class = JobPhotoSerializer
    parser_classes = [MultiPartParser, FormParser, JSONParser]
    filter_backends = [DjangoFilterBackend]
    filterset_fields = ["job"]
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]

    def create(self, request, *args, **kwargs):
        serializer = JobPhotoUploadSerializer(
            data=request.data,
            context={**self.get_serializer_context(), "job_queryset": self._visible_jobs()},
        )
        serializer.is_valid(raise_exception=True)
        with transaction.atomic():
            photos = serializer.save()
        data = JobPhotoSerializer(photos, many=True, context=self.get_serializer_context()).data
        return Response(data, status=status.HTTP_201_CREATED)

    def perform_destroy(self, instance):
        image = instance.image
        instance.delete()
        # Remove the file only once the row is gone for good.
        transaction.on_commit(lambda: image.delete(save=False))

    def _visible_jobs(self):
        user = self.request.user
        qs = Job.objects.filter(deleted_at__isnull=True)
        if user.is_superuser:
            return qs
        if user.branch_id:
            return qs.filter(branch=user.branch_id)
        return qs.filter(branch__business=user.business_id)
