from rest_framework.test import APITestCase

from commons.models import Branch, Business
from customers.models import Customer
from jobs.constants import JobStatus, PaymentStatus
from jobs.models import Job
from services.models import Service, ServicePrice
from users.models import User

JOBS_URL = "/api/jobs/"


class JobCustomerFilterTests(APITestCase):
    def setUp(self):
        with self.captureOnCommitCallbacks(execute=True):
            self.business = Business.objects.create(name="A")
        self.branch = Branch.objects.create(business=self.business, name="A1", code="A1")
        self.user = User.objects.create_user(
            "a@a.com", "pw", business=self.business, branch=self.branch, phone_number="700000001"
        )
        self.customer = Customer.objects.create(business=self.business, branch=self.branch, phone="0711")
        other = Customer.objects.create(business=self.business, branch=self.branch, phone="0722")
        self.paid_credit = Job.objects.create(
            branch=self.branch, customer=self.customer, is_credit_sale=True, payment_status=PaymentStatus.PAID
        )
        self.unpaid_cash = Job.objects.create(branch=self.branch, customer=self.customer)
        Job.objects.create(branch=self.branch, customer=other, is_credit_sale=True)
        self.client.force_authenticate(self.user)

    def _job_ids(self, params):
        response = self.client.get(JOBS_URL, {"customer": self.customer.id, **params})
        self.assertEqual(response.status_code, 200, response.content)
        return {j["id"] for j in response.json()["results"]}

    def test_filter_by_customer(self):
        self.assertEqual(self._job_ids({}), {str(self.paid_credit.id), str(self.unpaid_cash.id)})

    def test_filter_by_credit_sale(self):
        self.assertEqual(self._job_ids({"is_credit_sale": "true"}), {str(self.paid_credit.id)})
        self.assertEqual(self._job_ids({"is_credit_sale": "false"}), {str(self.unpaid_cash.id)})

    def test_filter_by_payment_status(self):
        self.assertEqual(self._job_ids({"payment_status": "unpaid"}), {str(self.unpaid_cash.id)})

    def test_credit_flag_is_read_only(self):
        response = self.client.patch(f"{JOBS_URL}{self.unpaid_cash.id}/", {"is_credit_sale": True}, format="json")
        self.assertIn(response.status_code, (200, 400))
        self.unpaid_cash.refresh_from_db()
        self.assertFalse(self.unpaid_cash.is_credit_sale)


class CreditSaleCreationTests(APITestCase):
    def setUp(self):
        with self.captureOnCommitCallbacks(execute=True):
            self.business = Business.objects.create(name="A")
        self.branch = Branch.objects.create(business=self.business, name="A1", code="A1")
        self.user = User.objects.create_user(
            "a@a.com", "pw", business=self.business, branch=self.branch, phone_number="700000001"
        )
        self.service = Service.objects.create(business=self.business, name="Wash", code="WASH", category="vehicle")
        ServicePrice.objects.create(service=self.service, branch=None, price=600, commission_value=0, commission_type="fixed")
        self.customer = Customer.objects.create(
            business=self.business, branch=self.branch, phone="0711", allow_credit=True, credit_limit=1000
        )
        self.client.force_authenticate(self.user)

    def _sell(self, customer=None, **extra):
        payload = {"collection_method": "walk_in", "is_credit_sale": True, "items": [{"service": str(self.service.id)}]}
        if customer is not None:
            payload["customer_id"] = str(customer.id)
        payload.update(extra)
        return self.client.post(JOBS_URL, payload, format="json")

    def _credit_job(self, total, **fields):
        return Job.objects.create(
            branch=self.branch, customer=self.customer, is_credit_sale=True, total_amount=total, **fields
        )

    def test_credit_sale_within_limit(self):
        response = self._sell(self.customer)
        self.assertEqual(response.status_code, 201, response.content)
        self.assertTrue(response.json()["is_credit_sale"])

    def test_credit_sale_exactly_at_limit(self):
        self._credit_job(400)
        self.assertEqual(self._sell(self.customer).status_code, 201)

    def test_credit_sale_over_limit_is_rejected(self):
        self._credit_job(500)
        response = self._sell(self.customer)
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json()["errors"][0]["attr"], "is_credit_sale")
        self.assertEqual(Job.objects.filter(customer=self.customer).count(), 1)

    def test_discount_counts_toward_sale_amount(self):
        self._credit_job(500)
        self.assertEqual(self._sell(self.customer, discount_amount="100").status_code, 201)

    def test_customer_without_credit_is_rejected(self):
        self.customer.allow_credit = False
        self.customer.save()
        self.assertEqual(self._sell(self.customer).status_code, 400)
        self.assertFalse(Job.objects.exists())

    def test_credit_sale_needs_existing_credit_customer(self):
        self.assertEqual(self._sell().status_code, 400)
        self.assertEqual(self._sell(customer_data={"phone": "0799"}).status_code, 400)
        self.assertFalse(Job.objects.exists())

    def test_settled_cancelled_and_deleted_sales_free_up_credit(self):
        self._credit_job(500, amount_paid=500, payment_status=PaymentStatus.PAID)
        self._credit_job(500, status=JobStatus.CANCELLED)
        deleted = self._credit_job(500)
        deleted.deleted_at = deleted.created_at
        deleted.save()
        self._credit_job(300, amount_paid=300)
        Job.objects.create(branch=self.branch, customer=self.customer, total_amount=900)  # cash sale
        self.assertEqual(self._sell(self.customer).status_code, 201)

    def test_customer_endpoint_reports_credit_balance(self):
        self._credit_job(700, amount_paid=200)
        self._credit_job(100)
        response = self.client.get(f"/api/customers/{self.customer.id}/")
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(float(response.json()["credit_balance"]), 600)
