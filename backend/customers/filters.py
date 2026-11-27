import django_filters

from customers.models import Customer


class CustomerFilter(django_filters.FilterSet):
    allow_credit = django_filters.BooleanFilter()
    # Needs the credit_balance annotation from CustomerViewSet.get_queryset.
    has_outstanding_credit = django_filters.BooleanFilter(method="filter_has_outstanding_credit")

    class Meta:
        model = Customer
        fields = ["allow_credit", "has_outstanding_credit"]

    def filter_has_outstanding_credit(self, queryset, name, value):
        return queryset.filter(credit_balance__gt=0) if value else queryset.filter(credit_balance__lte=0)
