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


class MarkCreditSaleTests(APITestCase):
    def setUp(self):
        with self.captureOnCommitCallbacks(execute=True):
            self.business = Business.objects.create(name="A")
        self.branch = Branch.objects.create(business=self.business, name="A1", code="A1")
        self.user = User.objects.create_user(
            "a@a.com", "pw", business=self.business, branch=self.branch, phone_number="700000001"
        )
        self.customer = Customer.objects.create(
            business=self.business, branch=self.branch, phone="0711", allow_credit=True, credit_limit=1000
        )
        self.client.force_authenticate(self.user)

    def _job(self, total=600, **fields):
        fields.setdefault("customer", self.customer)
        return Job.objects.create(branch=self.branch, total_amount=total, **fields)

    def _mark(self, job, is_credit_sale=True):
        return self.client.post(f"{JOBS_URL}{job.id}/credit/", {"is_credit_sale": is_credit_sale}, format="json")

    def test_mark_within_limit(self):
        job = self._job()
        response = self._mark(job)
        self.assertEqual(response.status_code, 200, response.content)
        self.assertTrue(response.json()["is_credit_sale"])
        job.refresh_from_db()
        self.assertTrue(job.is_credit_sale)

    def test_limit_includes_existing_credit(self):
        self._job(500, is_credit_sale=True)
        response = self._mark(self._job(600))
        self.assertEqual(response.status_code, 400)
        self.assertEqual(response.json()["errors"][0]["attr"], "is_credit_sale")

    def test_only_unpaid_balance_counts(self):
        self._job(500, is_credit_sale=True)
        job = self._job(800, amount_paid=300, payment_status=PaymentStatus.PARTIALLY_PAID)
        self.assertEqual(self._mark(job).status_code, 200)

    def test_customer_without_credit_is_rejected(self):
        self.customer.allow_credit = False
        self.customer.save()
        self.assertEqual(self._mark(self._job()).status_code, 400)

    def test_requires_customer(self):
        self.assertEqual(self._mark(self._job(customer=None)).status_code, 400)

    def test_paid_and_cancelled_sales_are_rejected(self):
        paid = self._job(amount_paid=600, payment_status=PaymentStatus.PAID)
        cancelled = self._job(status=JobStatus.CANCELLED)
        self.assertEqual(self._mark(paid).status_code, 400)
        self.assertEqual(self._mark(cancelled).status_code, 400)

    def test_unmark(self):
        job = self._job(is_credit_sale=True)
        self.assertEqual(self._mark(job, False).status_code, 200)
        job.refresh_from_db()
        self.assertFalse(job.is_credit_sale)


def _image(name="photo.png", size=(4, 4)):
    from io import BytesIO

    from django.core.files.uploadedfile import SimpleUploadedFile
    from PIL import Image

    buf = BytesIO()
    Image.new("RGB", size, "red").save(buf, format="PNG")
    return SimpleUploadedFile(name, buf.getvalue(), content_type="image/png")


class JobPhotoTests(APITestCase):
    PHOTOS_URL = "/api/jobs/photos/"

    def setUp(self):
        import tempfile

        from django.test import override_settings

        media = override_settings(MEDIA_ROOT=tempfile.mkdtemp())
        media.enable()
        self.addCleanup(media.disable)

        with self.captureOnCommitCallbacks(execute=True):
            self.business = Business.objects.create(name="A")
            self.other_business = Business.objects.create(name="B")
        self.branch = Branch.objects.create(business=self.business, name="A1", code="A1")
        other_branch = Branch.objects.create(business=self.other_business, name="B1", code="B1")
        self.user = User.objects.create_user(
            "a@a.com", "pw", business=self.business, branch=self.branch, phone_number="700000001"
        )
        self.job = Job.objects.create(branch=self.branch)
        self.foreign_job = Job.objects.create(branch=other_branch)
        self.client.force_authenticate(self.user)

    def _upload(self, job, *images):
        return self.client.post(self.PHOTOS_URL, {"job": str(job.id), "images": list(images)}, format="multipart")

    def test_upload_multiple_photos(self):
        response = self._upload(self.job, _image("a.png"), _image("b.png"))
        self.assertEqual(response.status_code, 201, response.content)
        self.assertEqual(len(response.json()), 2)
        self.assertEqual(self.job.photos.count(), 2)
        self.assertEqual(self.job.photos.first().uploaded_by, self.user)

        detail = self.client.get(f"{JOBS_URL}{self.job.id}/").json()
        self.assertEqual(len(detail["photos"]), 2)
        self.assertTrue(detail["photos"][0]["image"].endswith(".png"))

    def test_rejects_non_image(self):
        from django.core.files.uploadedfile import SimpleUploadedFile

        bogus = SimpleUploadedFile("x.png", b"not an image", content_type="image/png")
        response = self._upload(self.job, bogus)
        self.assertEqual(response.status_code, 400)
        self.assertEqual(self.job.photos.count(), 0)

    def test_cannot_upload_to_other_business_job(self):
        response = self._upload(self.foreign_job, _image())
        self.assertEqual(response.status_code, 400)
        self.assertEqual(self.foreign_job.photos.count(), 0)

    def test_cannot_upload_to_deleted_job(self):
        from django.utils import timezone

        self.job.deleted_at = timezone.now()
        self.job.save(update_fields=["deleted_at"])
        self.assertEqual(self._upload(self.job, _image()).status_code, 400)

    def test_photo_limit(self):
        from jobs.serializers.job import MAX_PHOTOS_PER_JOB

        self.assertEqual(self._upload(self.job, *[_image(f"{i}.png") for i in range(MAX_PHOTOS_PER_JOB)]).status_code, 201)
        self.assertEqual(self._upload(self.job, _image()).status_code, 400)

    def test_list_filters_by_job_and_scope(self):
        self._upload(self.job, _image())
        from jobs.models import JobPhoto

        JobPhoto.objects.create(job=self.foreign_job, image=_image())
        response = self.client.get(self.PHOTOS_URL)
        self.assertEqual(response.json()["count"], 1)

    def test_delete_photo_removes_file(self):
        import os

        photo_id = self._upload(self.job, _image()).json()[0]["id"]
        path = self.job.photos.get().image.path
        with self.captureOnCommitCallbacks(execute=True):
            response = self.client.delete(f"{self.PHOTOS_URL}{photo_id}/")
        self.assertEqual(response.status_code, 204)
        self.assertFalse(self.job.photos.exists())
        self.assertFalse(os.path.exists(path))

    def test_edit_caption(self):
        photo_id = self._upload(self.job, _image()).json()[0]["id"]
        response = self.client.patch(f"{self.PHOTOS_URL}{photo_id}/", {"caption": "Front bumper"}, format="json")
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(self.job.photos.get().caption, "Front bumper")
