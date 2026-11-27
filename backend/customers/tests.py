from rest_framework.exceptions import ValidationError
from rest_framework.test import APITestCase

from commons.models import Branch, Business
from customers.models import Customer, Vehicle
from jobs.services.job_creation import resolve_customer, resolve_vehicle
from users.models import User

CUSTOMERS_URL = "/api/customers/"
VEHICLES_URL = "/api/customers/vehicles/"


class BusinessScopedUniquenessTests(APITestCase):
    def setUp(self):
        # Trial subscriptions are granted on commit; without them writes get 402.
        with self.captureOnCommitCallbacks(execute=True):
            self.business_a = Business.objects.create(name="A")
            self.business_b = Business.objects.create(name="B")
        self.branch_a = Branch.objects.create(business=self.business_a, name="A1", code="A1")
        self.branch_b = Branch.objects.create(business=self.business_b, name="B1", code="B1")
        self.user_a = User.objects.create_user(
            "a@a.com", "pw", business=self.business_a, branch=self.branch_a, phone_number="700000001"
        )
        self.user_b = User.objects.create_user(
            "b@b.com", "pw", business=self.business_b, branch=self.branch_b, phone_number="700000002"
        )

    def _error_attrs(self, response):
        return [e["attr"] for e in response.json()["errors"]]

    def _post(self, user, url, data):
        self.client.force_authenticate(user)
        return self.client.post(url, data)

    def test_same_phone_and_plate_allowed_across_businesses(self):
        for user in (self.user_a, self.user_b):
            self.assertEqual(self._post(user, CUSTOMERS_URL, {"phone": "0711"}).status_code, 201)
            self.assertEqual(self._post(user, VEHICLES_URL, {"plate_number": "KAA111"}).status_code, 201)

        self.assertEqual(Customer.objects.get(phone="0711", business=self.business_b).branch, self.branch_b)
        self.assertEqual(Vehicle.objects.filter(plate_number="KAA111").count(), 2)

    def test_duplicate_within_business_returns_400(self):
        self._post(self.user_a, CUSTOMERS_URL, {"phone": "0711"})
        self._post(self.user_a, VEHICLES_URL, {"plate_number": "KAA111"})

        response = self._post(self.user_a, CUSTOMERS_URL, {"phone": "0711"})
        self.assertEqual(response.status_code, 400)
        self.assertIn("phone", self._error_attrs(response))
        response = self._post(self.user_a, VEHICLES_URL, {"plate_number": "KAA111"})
        self.assertEqual(response.status_code, 400)
        self.assertIn("plate_number", self._error_attrs(response))

    def test_update_keeping_own_phone_is_allowed(self):
        customer = Customer.objects.create(business=self.business_a, branch=self.branch_a, phone="0711")
        self.client.force_authenticate(self.user_a)
        response = self.client.patch(f"{CUSTOMERS_URL}{customer.id}/", {"phone": "0711", "name": "Jane"})
        self.assertEqual(response.status_code, 200, response.content)

    def test_vehicle_cannot_link_other_business_customer(self):
        other = Customer.objects.create(business=self.business_b, branch=self.branch_b, phone="0711")
        response = self._post(self.user_a, VEHICLES_URL, {"plate_number": "KAA111", "customer": other.id})
        self.assertEqual(response.status_code, 400)
        self.assertIn("customer", self._error_attrs(response))

    def test_other_business_records_not_listed(self):
        Customer.objects.create(business=self.business_b, branch=self.branch_b, phone="0711")
        self.client.force_authenticate(self.user_a)
        self.assertEqual(self.client.get(f"{CUSTOMERS_URL}all/").json(), [])

    def test_job_resolution_creates_records_per_business(self):
        customer_a = resolve_customer(customer_data={"phone": "0711"}, branch=self.branch_a)
        vehicle_a = resolve_vehicle(vehicle_data={"plate_number": "KAA111"}, customer=customer_a, branch=self.branch_a)

        customer_b = resolve_customer(customer_data={"phone": "0711"}, branch=self.branch_b)
        vehicle_b = resolve_vehicle(vehicle_data={"plate_number": "KAA111"}, customer=customer_b, branch=self.branch_b)

        self.assertNotEqual(customer_a.pk, customer_b.pk)
        self.assertNotEqual(vehicle_a.pk, vehicle_b.pk)
        self.assertEqual(customer_b.business, self.business_b)
        self.assertEqual(vehicle_b.customer, customer_b)
        # Same business reuses the existing record
        self.assertEqual(resolve_customer(customer_data={"phone": "0711"}, branch=self.branch_a).pk, customer_a.pk)

    def test_job_resolution_rejects_other_business_ids(self):
        customer_b = Customer.objects.create(business=self.business_b, branch=self.branch_b, phone="0711")
        vehicle_b = Vehicle.objects.create(business=self.business_b, branch=self.branch_b, plate_number="KAA111")

        with self.assertRaises(ValidationError):
            resolve_customer(customer_id=customer_b.id, branch=self.branch_a)
        with self.assertRaises(ValidationError):
            resolve_vehicle(vehicle_id=vehicle_b.id, branch=self.branch_a)
