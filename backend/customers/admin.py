from django.contrib import admin
from commons.admin_filters import business_filter, branch_filter
from customers.models import Customer, Vehicle


@admin.register(Customer)
class CustomerAdmin(admin.ModelAdmin):
    list_display = ("phone", "name", "email", "allow_credit", "credit_limit", "business", "branch", "created_at")
    list_filter = (business_filter("business"), branch_filter(include_empty=True), "allow_credit")
    list_select_related = ("business", "branch")
    search_fields = ("phone", "name", "email")


@admin.register(Vehicle)
class VehicleAdmin(admin.ModelAdmin):
    list_display = ("plate_number", "vehicle_category", "make", "model", "color", "customer", "business", "branch")
    list_filter = (business_filter("business"), branch_filter(include_empty=True), "vehicle_category")
    list_select_related = ("customer", "business", "branch")
    search_fields = ("plate_number", "make", "model")
