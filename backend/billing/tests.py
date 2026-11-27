from decimal import Decimal
from unittest import mock

from rest_framework.test import APITestCase

from billing.models import Invoice, Payment
from billing.services import payment as payment_service
from commons.models import Branch, Business
from customers.models import Customer
from jobs.constants import JobStatus, PaymentStatus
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

    def _pay(self, invoice_id, **extra):
        return self.client.post(
            f"{INVOICES_URL}{invoice_id}/pay/",
            {"method": "mpesa", "paid_at": "2026-11-27T10:00:00Z", **extra}, format="json",
        )

    def test_pay_records_balance_of_each_job_with_prefixed_code(self):
        # credit_a's 200 must exist as a Payment, since record_payment recomputes amount_paid from payments.
        payment_service.record_payment(Payment(
            job=self.credit_a, branch=self.branch, method="cash", amount=Decimal("200"),
            paid_at="2026-11-26T10:00:00Z",
        ))
        invoice = self._create([self.credit_a, self.credit_b]).json()
        response = self._pay(invoice["id"], transaction_code="QJK2X3")
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(Decimal(response.json()["balance_due"]), Decimal("0"))

        for job, amount in [(self.credit_a, Decimal("800")), (self.credit_b, Decimal("500"))]:
            job.refresh_from_db()
            self.assertEqual(job.payment_status, PaymentStatus.PAID)
            payment = Payment.objects.get(job=job, method="mpesa")
            self.assertEqual(payment.amount, amount)
            self.assertEqual(payment.transaction_code, f"{invoice['invoice_number']}-{job.job_number}-QJK2X3")
            self.assertEqual(payment.received_by, self.user)

        response = self._pay(invoice["id"])
        self.assertEqual(response.status_code, 400)

    def test_pay_rolls_back_when_any_job_fails(self):
        invoice = self._create([self.credit_a, self.credit_b]).json()
        real_record = payment_service.record_payment
        calls = []

        def fail_on_second(payment):
            calls.append(payment)
            if len(calls) == 2:
                raise RuntimeError("boom")
            return real_record(payment)

        with mock.patch("billing.services.invoice.record_payment", side_effect=fail_on_second):
            with self.assertRaises(RuntimeError):
                self._pay(invoice["id"])

        self.assertEqual(len(calls), 2)
        self.assertFalse(Payment.objects.exists())
        self.credit_a.refresh_from_db()
        self.assertEqual(self.credit_a.amount_paid, Decimal("200"))

    def test_pay_rejects_reused_transaction_code(self):
        invoice = self._create([self.credit_b]).json()
        other = self._job()
        Payment.objects.create(
            job=other, branch=self.branch, method="mpesa", amount=Decimal("100"), paid_at="2026-11-27T09:00:00Z",
            transaction_code=f"{invoice['invoice_number']}-{self.credit_b.job_number}-DUP1",
        )

        response = self._pay(invoice["id"], transaction_code="DUP1")
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json()["errors"][0]["attr"], "transaction_code")
        self.assertEqual(Payment.objects.count(), 1)
