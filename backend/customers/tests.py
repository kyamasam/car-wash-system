from rest_framework.exceptions import ValidationError
from rest_framework.test import APITestCase

from commons.models import Branch, Business
from customers.models import Customer, Vehicle
from jobs.models import Job
from jobs.services.job_creation import resolve_customer, resolve_vehicle
from users.constants import UserRole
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


class CustomerCreditSettingsTests(APITestCase):
    def setUp(self):
        with self.captureOnCommitCallbacks(execute=True):
            self.business = Business.objects.create(name="A")
        self.branch = Branch.objects.create(business=self.business, name="A1", code="A1")
        self.users = {
            role: User.objects.create_user(
                f"{role}@a.com", "pw", business=self.business, branch=self.branch,
                role=role, phone_number=f"70000000{i}",
            )
            for i, role in enumerate(
                [UserRole.OWNER, UserRole.MANAGER, UserRole.ATTENDANT, UserRole.CASHIER], start=1
            )
        }
        self.customer = Customer.objects.create(business=self.business, branch=self.branch, phone="0711")
        self.url = f"{CUSTOMERS_URL}{self.customer.id}/"

    def _patch(self, role, data):
        self.client.force_authenticate(self.users[role])
        return self.client.patch(self.url, data, format="json")

    def test_owner_and_manager_can_set_credit(self):
        for role in (UserRole.OWNER, UserRole.MANAGER):
            response = self._patch(role, {"allow_credit": True, "credit_limit": "5000"})
            self.assertEqual(response.status_code, 200, response.content)
            self.customer.refresh_from_db()
            self.assertTrue(self.customer.allow_credit)
            self.assertEqual(self.customer.credit_limit, 5000)
            self._patch(role, {"allow_credit": False, "credit_limit": "0"})

    def test_attendant_and_cashier_cannot_change_credit(self):
        for role in (UserRole.ATTENDANT, UserRole.CASHIER):
            response = self._patch(role, {"allow_credit": True, "credit_limit": "5000"})
            self.assertEqual(response.status_code, 403, response.content)
            self.assertEqual(self._patch(role, {"name": "Jane"}).status_code, 200)
        self.customer.refresh_from_db()
        self.assertFalse(self.customer.allow_credit)

    def test_unchanged_credit_values_do_not_require_permission(self):
        response = self._patch(UserRole.CASHIER, {"name": "Jane", "allow_credit": False, "credit_limit": "0"})
        self.assertEqual(response.status_code, 200, response.content)

    def test_cashier_cannot_create_customer_with_credit(self):
        self.client.force_authenticate(self.users[UserRole.CASHIER])
        response = self.client.post(
            CUSTOMERS_URL, {"phone": "0722", "allow_credit": True, "credit_limit": "100"}, format="json"
        )
        self.assertEqual(response.status_code, 403)

    def test_allow_credit_requires_positive_limit(self):
        for data in ({"allow_credit": True}, {"allow_credit": True, "credit_limit": "0"}):
            response = self._patch(UserRole.OWNER, data)
            self.assertEqual(response.status_code, 400, response.content)

    def test_negative_limit_rejected(self):
        self.assertEqual(self._patch(UserRole.OWNER, {"credit_limit": "-1"}).status_code, 400)

    def test_filter_by_allow_credit(self):
        Customer.objects.create(
            business=self.business, branch=self.branch, phone="0722", allow_credit=True, credit_limit=100
        )
        self.client.force_authenticate(self.users[UserRole.OWNER])
        phones = [c["phone"] for c in self.client.get(f"{CUSTOMERS_URL}all/?allow_credit=true").json()]
        self.assertEqual(phones, ["0722"])


class CustomerCreditListTests(APITestCase):
    def setUp(self):
        with self.captureOnCommitCallbacks(execute=True):
            self.business = Business.objects.create(name="C")
        self.branch = Branch.objects.create(business=self.business, name="C1", code="C1")
        self.user = User.objects.create_user(
            "c@c.com", "pw", business=self.business, branch=self.branch, phone_number="700000010"
        )

        def customer(phone):
            return Customer.objects.create(
                business=self.business, branch=self.branch, phone=phone, allow_credit=True, credit_limit=5000
            )

        self.small, self.large, self.none = customer("0701"), customer("0702"), customer("0703")
        Job.objects.create(branch=self.branch, customer=self.small, is_credit_sale=True, total_amount=500)
        Job.objects.create(
            branch=self.branch, customer=self.large, is_credit_sale=True, total_amount=3000, amount_paid=500
        )
        # Fully paid credit sale: no outstanding balance.
        Job.objects.create(
            branch=self.branch, customer=self.none, is_credit_sale=True, total_amount=800, amount_paid=800
        )
        self.client.force_authenticate(self.user)

    def _phones(self, params):
        return [c["phone"] for c in self.client.get(CUSTOMERS_URL, params).json()["results"]]

    def test_filter_has_outstanding_credit(self):
        self.assertEqual(self._phones({"has_outstanding_credit": "true"}), ["0701", "0702"])
        self.assertEqual(self._phones({"has_outstanding_credit": "false"}), ["0703"])

    def test_order_by_credit_balance(self):
        self.assertEqual(self._phones({"ordering": "-credit_balance"}), ["0702", "0701", "0703"])
        self.assertEqual(self._phones({"ordering": "credit_balance"}), ["0703", "0701", "0702"])

    def test_credit_summary(self):
        data = self.client.get(f"{CUSTOMERS_URL}credit-summary/").json()
        self.assertEqual(data, {"total_outstanding": "3000.00", "customers_with_balance": 2})


class ListPageSizeTests(APITestCase):
    def setUp(self):
        with self.captureOnCommitCallbacks(execute=True):
            self.business = Business.objects.create(name="P")
        self.branch = Branch.objects.create(business=self.business, name="P1", code="P1")
        self.user = User.objects.create_user(
            "p@p.com", "pw", business=self.business, branch=self.branch, phone_number="700000009"
        )
        Customer.objects.bulk_create(
            Customer(business=self.business, branch=self.branch, phone=f"07{i:08d}") for i in range(105)
        )
        self.client.force_authenticate(self.user)

    def test_default_page_size_is_10(self):
        response = self.client.get(CUSTOMERS_URL)
        self.assertEqual(response.json()["count"], 105)
        self.assertEqual(len(response.json()["results"]), 10)

    def test_client_page_size_is_respected(self):
        response = self.client.get(CUSTOMERS_URL, {"page_size": 50, "page": 3})
        self.assertEqual(len(response.json()["results"]), 5)

    def test_page_size_is_capped_at_100(self):
        response = self.client.get(CUSTOMERS_URL, {"page_size": 1000})
        self.assertEqual(len(response.json()["results"]), 100)
