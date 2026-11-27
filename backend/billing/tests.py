from decimal import Decimal

from rest_framework.test import APITestCase

from billing.models import Invoice
from commons.models import Branch, Business
from customers.models import Customer
from jobs.constants import JobStatus
from jobs.models import Job
from users.models import User

INVOICES_URL = "/api/billing/invoices/"
JOBS_URL = "/api/jobs/"


class InvoiceTests(APITestCase):
    def setUp(self):
        with self.captureOnCommitCallbacks(execute=True):
            self.business = Business.objects.create(name="A")
        self.branch = Branch.objects.create(business=self.business, name="A1", code="A1")
        self.other_branch = Branch.objects.create(business=self.business, name="A2", code="A2")
        self.user = User.objects.create_user(
            "a@a.com", "pw", business=self.business, branch=self.branch, phone_number="700000001"
        )
        self.customer = Customer.objects.create(
            business=self.business, branch=self.branch, phone="0711", allow_credit=True, credit_limit=10000
        )
        self.credit_a = self._job(total=Decimal("1000"), paid=Decimal("200"))
        self.credit_b = self._job(total=Decimal("500"))
        self.client.force_authenticate(self.user)

    def _job(self, total=Decimal("100"), paid=Decimal("0"), **kwargs):
        defaults = {"branch": self.branch, "customer": self.customer, "is_credit_sale": True}
        return Job.objects.create(**{**defaults, **kwargs}, total_amount=total, amount_paid=paid)

    def _create(self, jobs, **extra):
        return self.client.post(
            INVOICES_URL, {"customer": str(self.customer.id), "job_ids": [str(j.id) for j in jobs], **extra},
            format="json",
        )

    def test_create_returns_totals_and_sequential_numbers(self):
        response = self._create([self.credit_a, self.credit_b], due_date="2026-12-31", notes="Net 30")
        self.assertEqual(response.status_code, 201, response.content)
        data = response.json()
        self.assertEqual(data["invoice_number"], "INV-000001")
        self.assertEqual(len(data["jobs"]), 2)
        self.assertEqual(Decimal(data["total_amount"]), Decimal("1500"))
        self.assertEqual(Decimal(data["amount_paid"]), Decimal("200"))
        self.assertEqual(Decimal(data["balance_due"]), Decimal("1300"))

        response = self._create([self._job()])
        self.assertEqual(response.json()["invoice_number"], "INV-000002")

    def test_rejects_ineligible_jobs(self):
        other_customer = Customer.objects.create(business=self.business, branch=self.branch, phone="0722")
        ineligible = [
            self._job(is_credit_sale=False),
            self._job(status=JobStatus.CANCELLED),
            self._job(customer=other_customer),
            self._job(branch=self.other_branch),
        ]
        for job in ineligible:
            response = self._create([job])
            self.assertEqual(response.status_code, 400, job)
            self.assertEqual(response.json()["errors"][0]["attr"], "job_ids")
        self.assertFalse(Invoice.objects.exists())

    def test_job_can_only_be_on_one_active_invoice(self):
        first = self._create([self.credit_a]).json()
        response = self._create([self.credit_a, self.credit_b])
        self.assertEqual(response.status_code, 400)
        self.assertIn(first["invoice_number"], response.json()["errors"][0]["detail"])

        self.assertEqual(self.client.delete(f"{INVOICES_URL}{first['id']}/").status_code, 204)
        self.assertEqual(self._create([self.credit_a]).status_code, 201)

    def test_list_by_customer_and_job_invoice_number(self):
        invoice = self._create([self.credit_a]).json()
        other_customer = Customer.objects.create(business=self.business, branch=self.branch, phone="0722")
        Invoice.objects.create(business=self.business, customer=other_customer, invoice_number="INV-999999")

        response = self.client.get(INVOICES_URL, {"customer": self.customer.id})
        self.assertEqual([i["id"] for i in response.json()["results"]], [invoice["id"]])

        jobs = {j["id"]: j for j in self.client.get(JOBS_URL, {"customer": self.customer.id}).json()["results"]}
        self.assertEqual(jobs[str(self.credit_a.id)]["invoice_number"], invoice["invoice_number"])
        self.assertIsNone(jobs[str(self.credit_b.id)]["invoice_number"])
