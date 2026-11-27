from decimal import Decimal

from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied

from customers.models import Customer, Vehicle
from customers.permissions import can_manage_customer_credit

CREDIT_FIELDS = ("allow_credit", "credit_limit")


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
    credit_balance = serializers.SerializerMethodField()

    class Meta:
        model = Customer
        fields = "__all__"
        read_only_fields = ["branch", "business"]

    def get_credit_balance(self, obj) -> str | None:
        """Unpaid credit; only set where the queryset is annotated (the customer endpoints)."""
        balance = getattr(obj, "credit_balance", None)
        return None if balance is None else str(balance)

    def validate_phone(self, value):
        return self._ensure_unique("phone", value, "A customer with this phone already exists.")

    def validate_credit_limit(self, value):
        if value < 0:
            raise serializers.ValidationError("Credit limit cannot be negative.")
        return value

    def _current_credit_value(self, field):
        if self.instance is not None:
            return getattr(self.instance, field)
        return Customer._meta.get_field(field).get_default()

    def validate(self, attrs):
        attrs = super().validate(attrs)
        changed = [
            f for f in CREDIT_FIELDS
            if f in attrs and attrs[f] != self._current_credit_value(f)
        ]
        if changed and not can_manage_customer_credit(self.context["request"].user):
            raise PermissionDenied("Only owners and managers can change credit settings.")

        allow_credit = attrs.get("allow_credit", self._current_credit_value("allow_credit"))
        credit_limit = attrs.get("credit_limit", self._current_credit_value("credit_limit"))
        if allow_credit and Decimal(credit_limit or 0) <= 0:
            raise serializers.ValidationError(
                {"credit_limit": "Set a credit limit greater than 0 to allow credit sales."}
            )
        return attrs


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
