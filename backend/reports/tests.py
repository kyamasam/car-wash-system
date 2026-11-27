from datetime import timedelta
from decimal import Decimal

from django.utils import timezone
from rest_framework.test import APITestCase

from billing.constants import PaymentMethod, PaymentType
from billing.models import Invoice, Payment
from commons.models import Branch, Business
from customers.models import Customer
from jobs.constants import JobStatus
from jobs.models import Job
from users.models import User

CREDIT_URL = "/api/reports/credit/"


class CreditReportTests(APITestCase):
    def setUp(self):
        with self.captureOnCommitCallbacks(execute=True):
            self.business = Business.objects.create(name="A")
        self.branch = Branch.objects.create(business=self.business, name="A1", code="A1")
        self.other_branch = Branch.objects.create(business=self.business, name="A2", code="A2")
        self.user = User.objects.create_user(
            "a@a.com", "pw", business=self.business, branch=self.branch, phone_number="700000001"
        )
        self.customer = Customer.objects.create(
            business=self.business, branch=self.branch, phone="0711", name="Jane", allow_credit=True,
            credit_limit=Decimal("2000"),
        )
        self.today = timezone.now()
        self.client.force_authenticate(self.user)

    def _credit_job(self, total, paid=0, branch=None, created_at=None, **fields):
        return Job.objects.create(
            branch=branch or self.branch, customer=self.customer, is_credit_sale=True,
            total_amount=Decimal(total), amount_paid=Decimal(paid), created_at=created_at or self.today, **fields,
        )

    def _pay(self, job, amount, type=PaymentType.PAYMENT, paid_at=None):
        return Payment.objects.create(
            job=job, branch=job.branch, type=type, method=PaymentMethod.CASH, amount=Decimal(amount),
            paid_at=paid_at or self.today,
        )

    def _report(self, **params):
        response = self.client.get(CREDIT_URL, params)
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()

    def test_issued_repaid_and_outstanding(self):
        job = self._credit_job(1000, paid=300)
        self._pay(job, 400)
        self._pay(job, 100, type=PaymentType.REFUND)
        self._credit_job(500, created_at=self.today - timedelta(days=60))

        data = self._report(start_date=self.today.date().isoformat(), end_date=self.today.date().isoformat())

        self.assertEqual(Decimal(data["credit_issued"]), Decimal("1000"))
        self.assertEqual(Decimal(data["credit_repaid"]), Decimal("300"))
        # Outstanding ignores the date range, so the old sale still counts.
        self.assertEqual(Decimal(data["outstanding"]), Decimal("1200"))
        self.assertEqual(len(data["time_series"]), 1)
        self.assertEqual(Decimal(data["time_series"][0]["issued"]), Decimal("1000"))
        self.assertEqual(Decimal(data["time_series"][0]["repaid"]), Decimal("300"))

    def test_excludes_cancelled_deleted_cash_and_other_branch(self):
        self._credit_job(100, status=JobStatus.CANCELLED)
        self._credit_job(200, deleted_at=self.today)
        self._credit_job(400, branch=self.other_branch)
        Job.objects.create(branch=self.branch, customer=self.customer, total_amount=Decimal("800"))

        data = self._report()

        self.assertEqual(Decimal(data["credit_issued"]), Decimal("0"))
        self.assertEqual(Decimal(data["outstanding"]), Decimal("0"))
        self.assertEqual(data["debtors"], [])

    def test_debtors_table(self):
        first = self._credit_job(1000, paid=1000)
        self._pay(first, 1000, paid_at=self.today - timedelta(days=2))
        self._credit_job(1500, paid=0)

        [debtor] = self._report()["debtors"]

        self.assertEqual(debtor["customer_id"], str(self.customer.id))
        self.assertEqual(Decimal(debtor["outstanding"]), Decimal("1500"))
        self.assertEqual(debtor["utilization_pct"], 75.0)
        self.assertEqual(debtor["unpaid_jobs"], 1)
        self.assertIsNotNone(debtor["last_repayment_at"])

    def test_uninvoiced_excludes_invoiced_and_paid_jobs(self):
        invoiced = self._credit_job(300)
        pending = self._credit_job(500, paid=200)
        voided = Invoice.objects.create(
            business=self.business, branch=self.branch, customer=self.customer, invoice_number="INV-1",
            deleted_at=self.today,
        )
        voided.jobs.add(pending)
        self._credit_job(700, paid=700)
        invoice = Invoice.objects.create(
            business=self.business, branch=self.branch, customer=self.customer, invoice_number="INV-2"
        )
        invoice.jobs.add(invoiced)

        data = self._report()

        self.assertEqual([j["job_id"] for j in data["uninvoiced"]], [str(pending.id)])
        self.assertEqual(Decimal(data["uninvoiced_total"]), Decimal("300"))


REVENUE_URL = "/api/reports/revenue/"


class RevenueCreditTests(APITestCase):
    setUp = CreditReportTests.setUp
    _credit_job = CreditReportTests._credit_job
    _pay = CreditReportTests._pay

    def _report(self, **params):
        response = self.client.get(REVENUE_URL, params)
        self.assertEqual(response.status_code, 200, response.content)
        return response.json()

    def test_credit_sales_reported_beside_cash_revenue(self):
        job = self._credit_job(1000, paid=400)
        self._pay(job, 400)
        self._credit_job(500, created_at=self.today - timedelta(days=60))

        today = self.today.date().isoformat()
        data = self._report(start_date=today, end_date=today)

        self.assertEqual(Decimal(data["credit_issued"]), Decimal("1000"))
        self.assertEqual(Decimal(data["credit_unpaid"]), Decimal("600"))
        self.assertEqual(data["credit_jobs"], 1)
        # Only the repaid part is revenue.
        self.assertEqual(Decimal(data["gross_revenue"]), Decimal("400"))
        self.assertEqual(Decimal(data["profit"]), Decimal("400"))
        self.assertEqual(Decimal(data["time_series"][0]["credit_issued"]), Decimal("1000"))

    def test_credit_only_period_gets_a_row(self):
        self._credit_job(700)

        data = self._report()

        self.assertEqual(len(data["time_series"]), 1)
        self.assertEqual(Decimal(data["time_series"][0]["total"]), Decimal("0"))
        self.assertEqual(Decimal(data["time_series"][0]["credit_issued"]), Decimal("700"))

    def test_credit_excludes_cancelled_deleted_and_other_branch(self):
        self._credit_job(100, status=JobStatus.CANCELLED)
        self._credit_job(200, deleted_at=self.today)
        self._credit_job(400, branch=self.other_branch)

        data = self._report()

        self.assertEqual(Decimal(data["credit_issued"]), Decimal("0"))
        self.assertEqual(Decimal(data["credit_unpaid"]), Decimal("0"))
        self.assertEqual(data["credit_jobs"], 0)
