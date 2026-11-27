from decimal import Decimal

from django.db.models import DecimalField, Q, Sum, Value
from django.db.models.functions import Coalesce
from django_filters.rest_framework import DjangoFilterBackend
from rest_framework.decorators import action
from rest_framework.filters import SearchFilter
from rest_framework.response import Response
from rest_framework.viewsets import ModelViewSet
from drf_spectacular.utils import extend_schema_view, extend_schema, OpenApiParameter
from drf_spectacular.types import OpenApiTypes

from billing.constants import CommissionEntryStatus
from commons.mixins import BranchScopedMixin
from workers.models import Worker
from workers.serializers import WorkerSerializer


@extend_schema_view(
    list=extend_schema(tags=["workers"]),
    retrieve=extend_schema(tags=["workers"]),
    create=extend_schema(tags=["workers"]),
    update=extend_schema(tags=["workers"]),
    partial_update=extend_schema(tags=["workers"]),
    destroy=extend_schema(tags=["workers"]),
    list_all=extend_schema(tags=["workers"]),
)
class WorkerViewSet(BranchScopedMixin, ModelViewSet):
    queryset = Worker.objects.select_related("branch").all()
    serializer_class = WorkerSerializer
    filter_backends = [DjangoFilterBackend, SearchFilter]
    search_fields = ["name", "phone"]

    def get_queryset(self):
        zero = Value(Decimal("0"), output_field=DecimalField(max_digits=14, decimal_places=2))
        return super().get_queryset().annotate(
            total_commission_paid=Coalesce(
                Sum(
                    "commission_entries__amount",
                    filter=Q(commission_entries__status=CommissionEntryStatus.PAID),
                ),
                zero,
            ),
            # Pending on soft-deleted jobs doesn't count (mirrors reports' exclude_deleted_job_commissions)
            total_commission_pending=Coalesce(
                Sum(
                    "commission_entries__amount",
                    filter=Q(
                        commission_entries__status=CommissionEntryStatus.PENDING,
                        commission_entries__job__deleted_at__isnull=True,
                    ),
                ),
                zero,
            ),
        )

    @extend_schema(
        tags=["workers"],
        parameters=[
            OpenApiParameter("search", OpenApiTypes.STR, description="Search by name or phone"),
        ],
    )
    @action(detail=False, methods=["get"], url_path="all", url_name="all")
    def list_all(self, request, *args, **kwargs):
        queryset = self.filter_queryset(self.get_queryset())
        serializer = self.get_serializer(queryset, many=True)
        return Response(serializer.data)
