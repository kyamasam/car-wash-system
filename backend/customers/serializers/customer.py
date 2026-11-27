from rest_framework import serializers
from customers.models import Customer, Vehicle


class BusinessScopedSerializerMixin:
    """Helpers for records unique within the requesting user's business."""

    def _business_id(self):
        if self.instance is not None:
            return self.instance.business_id
        business_id = self.context["request"].user.business_id
        if not business_id:
            raise serializers.ValidationError("Your account is not linked to a business.")
        return business_id

    def _ensure_unique(self, field, value, message):
        qs = self.Meta.model.objects.filter(business_id=self._business_id(), **{field: value})
        if self.instance is not None:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError(message)
        return value


class CustomerSerializer(BusinessScopedSerializerMixin, serializers.ModelSerializer):
    class Meta:
        model = Customer
        fields = "__all__"
        read_only_fields = ["branch", "business"]

    def validate_phone(self, value):
        return self._ensure_unique("phone", value, "A customer with this phone already exists.")


class VehicleSerializer(BusinessScopedSerializerMixin, serializers.ModelSerializer):
    class Meta:
        model = Vehicle
        fields = "__all__"
        read_only_fields = ["branch", "business"]

    def validate_plate_number(self, value):
        return self._ensure_unique("plate_number", value, "A vehicle with this plate number already exists.")

    def validate_customer(self, value):
        if value is not None and value.business_id != self._business_id():
            raise serializers.ValidationError("Customer not found.")
        return value
