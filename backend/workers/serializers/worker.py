from decimal import Decimal

from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers
from workers.models import Worker


class WorkerSerializer(serializers.ModelSerializer):
    # Populated by WorkerViewSet.get_queryset annotations; default to 0 on un-annotated instances (create/update).
    total_commission_paid = serializers.SerializerMethodField()
    total_commission_pending = serializers.SerializerMethodField()

    class Meta:
        model = Worker
        fields = "__all__"

    @extend_schema_field(serializers.DecimalField(max_digits=14, decimal_places=2))
    def get_total_commission_paid(self, obj):
        return f"{getattr(obj, 'total_commission_paid', Decimal('0')):.2f}"

    @extend_schema_field(serializers.DecimalField(max_digits=14, decimal_places=2))
    def get_total_commission_pending(self, obj):
        return f"{getattr(obj, 'total_commission_pending', Decimal('0')):.2f}"
