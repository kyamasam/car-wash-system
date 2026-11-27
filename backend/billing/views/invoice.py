from django.db.models import Q
from django_filters.rest_framework import DjangoFilterBackend
from drf_spectacular.utils import extend_schema_view, extend_schema
from rest_framework import status
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.viewsets import ModelViewSet

from billing.serializers import InvoiceCreateSerializer, InvoicePaySerializer, InvoiceSerializer
from billing.services.invoice import active_invoices, create_invoice, pay_invoice, void_invoice
from commons.mixins import BusinessScopedMixin
from customers.models import Customer
from jobs.models import Job


def _branch_scoped(qs, user, branch_field="branch"):
    """Same visibility rules as BranchScopedMixin, for querysets outside the viewset's model."""
    if user.is_superuser:
        return qs
    if user.branch_id:
        return qs.filter(**{branch_field: user.branch_id})
    return qs.filter(**{f"{branch_field}__business": user.business_id})


@extend_schema_view(
    list=extend_schema(tags=["billing"]),
    retrieve=extend_schema(tags=["billing"]),
    create=extend_schema(tags=["billing"], request=InvoiceCreateSerializer, responses=InvoiceSerializer),
    destroy=extend_schema(tags=["billing"]),
)
class InvoiceViewSet(BusinessScopedMixin, ModelViewSet):
    queryset = (
        active_invoices()
        .select_related("customer", "branch")
        .prefetch_related("jobs__items__service", "jobs__vehicle")
        .order_by("-issued_at")
    )
    serializer_class = InvoiceSerializer
    http_method_names = ["get", "post", "delete", "head", "options"]
    filter_backends = [DjangoFilterBackend]
    filterset_fields = ["customer"]

    def create(self, request, *args, **kwargs):
        user = request.user
        customers = Customer.objects.all() if user.is_superuser else Customer.objects.filter(business=user.business_id)
        if user.branch_id and not user.is_superuser:
            customers = customers.filter(Q(branch=user.branch_id) | Q(jobs__branch=user.branch_id)).distinct()
        jobs = _branch_scoped(Job.objects.filter(deleted_at__isnull=True), user)

        serializer = InvoiceCreateSerializer(
            data=request.data, context={**self.get_serializer_context(), "customer_queryset": customers,
                                        "job_queryset": jobs},
        )
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        invoice = create_invoice(
            user=user, customer=data["customer"], jobs=data["jobs"],
            due_date=data.get("due_date"), notes=data.get("notes") or None,
        )
        invoice = self.get_queryset().get(pk=invoice.pk)
        return Response(InvoiceSerializer(invoice, context=self.get_serializer_context()).data,
                        status=status.HTTP_201_CREATED)

    @extend_schema(tags=["billing"], request=InvoicePaySerializer, responses=InvoiceSerializer)
    @action(detail=True, methods=["post"])
    def pay(self, request, pk=None):
        invoice = self.get_object()
        serializer = InvoicePaySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        pay_invoice(
            invoice=invoice, user=request.user, method=data["method"], paid_at=data["paid_at"],
            transaction_code=data.get("transaction_code") or None, payer_phone=data.get("payer_phone") or None,
            notes=data.get("notes") or None,
        )
        invoice = self.get_queryset().get(pk=invoice.pk)
        return Response(InvoiceSerializer(invoice, context=self.get_serializer_context()).data)

    def perform_destroy(self, instance):
        void_invoice(instance)
