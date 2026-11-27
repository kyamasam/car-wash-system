from rest_framework.test import APITestCase

from commons.models import Branch, Business
from customers.models import Customer
from jobs.constants import PaymentStatus
from jobs.models import Job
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
