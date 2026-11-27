from decimal import Decimal

from django.db.models import Count, Sum
from django_filters.rest_framework import DjangoFilterBackend
from rest_framework.decorators import action
from rest_framework.filters import OrderingFilter, SearchFilter
from rest_framework.response import Response
from rest_framework.viewsets import ModelViewSet
from drf_spectacular.utils import extend_schema_view, extend_schema, OpenApiParameter
from drf_spectacular.types import OpenApiTypes

from commons.mixins import CustomerBranchScopedMixin
from customers.filters import CustomerFilter
from customers.models import Customer, Vehicle
from customers.serializers import CustomerSerializer, VehicleSerializer
from customers.services.credit import credit_balance_expression

CUSTOMER_LIST_PARAMETERS = [
    OpenApiParameter("search", OpenApiTypes.STR, description="Search by name, phone, or email"),
    OpenApiParameter("allow_credit", OpenApiTypes.BOOL, description="Filter by credit sales allowed"),
    OpenApiParameter(
        "has_outstanding_credit", OpenApiTypes.BOOL, description="Filter by unpaid balance on open credit sales"
    ),
    OpenApiParameter(
        "ordering", OpenApiTypes.STR,
        description="Sort by credit_balance, name or created_at; prefix with - for descending",
    ),
]


@extend_schema_view(
    list=extend_schema(tags=["customers"], parameters=CUSTOMER_LIST_PARAMETERS),
    retrieve=extend_schema(tags=["customers"]),
    create=extend_schema(tags=["customers"]),
    update=extend_schema(tags=["customers"]),
    partial_update=extend_schema(tags=["customers"]),
    destroy=extend_schema(tags=["customers"]),
    list_all=extend_schema(tags=["customers"]),
    credit_summary=extend_schema(tags=["customers"]),
)
class CustomerViewSet(CustomerBranchScopedMixin, ModelViewSet):
    queryset = Customer.objects.order_by("name", "phone")
    serializer_class = CustomerSerializer
    filter_backends = [DjangoFilterBackend, SearchFilter, OrderingFilter]
    filterset_class = CustomerFilter
    search_fields = ["name", "phone", "email"]
    ordering_fields = ["credit_balance", "name", "created_at"]

    def get_queryset(self):
        return super().get_queryset().annotate(credit_balance=credit_balance_expression())

    def filter_queryset(self, queryset):
        # Tie-breakers keep pages stable when many rows share a sort value (e.g. zero balances).
        queryset = super().filter_queryset(queryset)
        return queryset.order_by(*queryset.query.order_by, "name", "id")

    def perform_create(self, serializer):
        serializer.save(branch=self.request.user.branch, business_id=self.request.user.business_id)

    @extend_schema(tags=["customers"], parameters=CUSTOMER_LIST_PARAMETERS)
    @action(detail=False, methods=["get"], url_path="all", url_name="all")
    def list_all(self, request, *args, **kwargs):
        queryset = self.filter_queryset(self.get_queryset())
        serializer = self.get_serializer(queryset, many=True)
        return Response(serializer.data)

    @action(detail=False, methods=["get"], url_path="credit-summary", url_name="credit-summary", pagination_class=None)
    def credit_summary(self, request):
        # Scoped like the list but unfiltered; overpaid (negative) balances don't offset what others owe.
        agg = self.get_queryset().filter(credit_balance__gt=0).aggregate(
            total=Sum("credit_balance"), count=Count("id")
        )
        return Response({
            "total_outstanding": f"{agg['total'] or Decimal('0'):.2f}",
            "customers_with_balance": agg["count"],
        })


@extend_schema_view(
    list=extend_schema(tags=["customers"]),
    retrieve=extend_schema(tags=["customers"]),
    create=extend_schema(tags=["customers"]),
    update=extend_schema(tags=["customers"]),
    partial_update=extend_schema(tags=["customers"]),
    destroy=extend_schema(tags=["customers"]),
    list_all=extend_schema(tags=["customers"]),
)
class VehicleViewSet(CustomerBranchScopedMixin, ModelViewSet):
    queryset = Vehicle.objects.select_related("customer").all()
    serializer_class = VehicleSerializer
    filter_backends = [DjangoFilterBackend, SearchFilter]
    filterset_fields = ["vehicle_category", "customer"]
    search_fields = ["plate_number", "make", "model", "color"]

    def perform_create(self, serializer):
        serializer.save(branch=self.request.user.branch, business_id=self.request.user.business_id)

    @extend_schema(
        tags=["customers"],
        parameters=[
            OpenApiParameter("search", OpenApiTypes.STR, description="Search by plate number, make, model, or color"),
            OpenApiParameter("vehicle_category", OpenApiTypes.STR, description="Filter by vehicle category"),
        ],
    )
    @action(detail=False, methods=["get"], url_path="all", url_name="all")
    def list_all(self, request, *args, **kwargs):
        queryset = self.filter_queryset(self.get_queryset())
        serializer = self.get_serializer(queryset, many=True)
        return Response(serializer.data)
