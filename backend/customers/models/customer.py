import uuid
from django.db import models
from commons.models import UtilColumnsModel
from customers.constants import VehicleCategory


class Customer(UtilColumnsModel):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    business = models.ForeignKey(
        "commons.Business", on_delete=models.CASCADE, related_name="customers",
    )
    name = models.CharField(max_length=255, blank=True, null=True)
    phone = models.CharField(max_length=20)
    email = models.EmailField(blank=True, null=True)
    notes = models.TextField(blank=True, null=True)
    allow_credit = models.BooleanField(default=False)
    credit_limit = models.DecimalField(
        max_digits=12, decimal_places=2, default=0, help_text="Maximum outstanding credit balance",
    )
    branch = models.ForeignKey(
        "commons.Branch", on_delete=models.SET_NULL, null=True, blank=True, related_name="customers",
        help_text="Branch where the customer was first created",
    )

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["business", "phone"], name="uniq_customer_phone_per_business"),
        ]

    def __str__(self):
        return self.phone


class Vehicle(UtilColumnsModel):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    business = models.ForeignKey(
        "commons.Business", on_delete=models.CASCADE, related_name="vehicles",
    )
    plate_number = models.CharField(max_length=20)
    customer = models.ForeignKey(
        Customer, on_delete=models.SET_NULL, null=True, blank=True, related_name="vehicles"
    )
    vehicle_category = models.CharField(max_length=20, choices=VehicleCategory.choices, blank=True, null=True)
    make = models.CharField(max_length=100, blank=True, null=True)
    model = models.CharField(max_length=100, blank=True, null=True)
    color = models.CharField(max_length=50, blank=True, null=True)
    branch = models.ForeignKey(
        "commons.Branch", on_delete=models.SET_NULL, null=True, blank=True, related_name="vehicles",
        help_text="Branch where the vehicle was first created",
    )

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["business", "plate_number"], name="uniq_vehicle_plate_per_business"),
        ]

    def __str__(self):
        return self.plate_number
