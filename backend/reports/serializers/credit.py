from rest_framework import serializers


class CreditTimeSeriesItemSerializer(serializers.Serializer):
    period = serializers.CharField()
    issued = serializers.DecimalField(max_digits=14, decimal_places=2)
    repaid = serializers.DecimalField(max_digits=14, decimal_places=2)


class CreditDebtorSerializer(serializers.Serializer):
    customer_id = serializers.UUIDField()
    name = serializers.CharField(allow_null=True)
    phone = serializers.CharField()
    credit_limit = serializers.DecimalField(max_digits=14, decimal_places=2)
    outstanding = serializers.DecimalField(max_digits=14, decimal_places=2)
    utilization_pct = serializers.FloatField(allow_null=True)
    unpaid_jobs = serializers.IntegerField()
    oldest_unpaid_at = serializers.DateTimeField(allow_null=True)
    last_repayment_at = serializers.DateTimeField(allow_null=True)


class UninvoicedCreditSerializer(serializers.Serializer):
    job_id = serializers.UUIDField()
    job_number = serializers.CharField()
    customer_id = serializers.UUIDField()
    customer_name = serializers.CharField(allow_null=True)
    customer_phone = serializers.CharField()
    created_at = serializers.DateTimeField(allow_null=True)
    total_amount = serializers.DecimalField(max_digits=14, decimal_places=2)
    balance = serializers.DecimalField(max_digits=14, decimal_places=2)


class CreditReportSerializer(serializers.Serializer):
    start_date = serializers.CharField()
    end_date = serializers.CharField()
    granularity = serializers.CharField()
    credit_issued = serializers.DecimalField(max_digits=14, decimal_places=2)
    credit_repaid = serializers.DecimalField(max_digits=14, decimal_places=2)
    outstanding = serializers.DecimalField(max_digits=14, decimal_places=2)
    credit_customers = serializers.IntegerField()
    time_series = CreditTimeSeriesItemSerializer(many=True)
    debtors = CreditDebtorSerializer(many=True)
    uninvoiced_total = serializers.DecimalField(max_digits=14, decimal_places=2)
    uninvoiced = UninvoicedCreditSerializer(many=True)
