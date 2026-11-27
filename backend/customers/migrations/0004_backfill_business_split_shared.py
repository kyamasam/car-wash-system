"""
Backfill Customer.business / Vehicle.business.

Previously customers and vehicles were matched globally by phone / plate, so a
single row could be referenced by jobs from several businesses. Each row is
assigned to the business of the branch that created it (or of its earliest
job); every other business referencing it gets its own clone and its jobs are
repointed. Rows with no branch and no jobs are unreachable and are deleted.
"""
from django.db import migrations


def _job_businesses(Job, fk_name, obj):
    """Ordered {business_id: first branch_id} for jobs referencing obj."""
    result = {}
    rows = (
        Job.objects.filter(**{fk_name: obj})
        .order_by("created_at")
        .values_list("branch__business_id", "branch_id")
    )
    for business_id, branch_id in rows:
        result.setdefault(business_id, branch_id)
    return result


def _clone(Model, obj, business_id, branch_id):
    values = {
        f.attname: getattr(obj, f.attname)
        for f in Model._meta.concrete_fields
        if not f.primary_key
    }
    values.update(business_id=business_id, branch_id=branch_id)
    return Model.objects.create(**values)


def _split(Model, Job, fk_name, on_assigned=None):
    """Assign business to each row, cloning per extra business. Returns {(old_pk, business_id): pk}."""
    mapping = {}
    for obj in list(Model.objects.select_related("branch")):
        businesses = _job_businesses(Job, fk_name, obj)
        owner = obj.branch.business_id if obj.branch_id else next(iter(businesses), None)
        if owner is None:
            obj.delete()
            continue

        obj.business_id = owner
        obj.save(update_fields=["business"])
        mapping[(obj.pk, owner)] = obj.pk
        if on_assigned:
            on_assigned(obj)

        for business_id, branch_id in businesses.items():
            if business_id == owner:
                continue
            clone = _clone(Model, obj, business_id, branch_id)
            Job.objects.filter(**{fk_name: obj, "branch__business_id": business_id}).update(**{fk_name: clone})
            mapping[(obj.pk, business_id)] = clone.pk
            if on_assigned:
                on_assigned(clone)
    return mapping


def forwards(apps, schema_editor):
    Customer = apps.get_model("customers", "Customer")
    Vehicle = apps.get_model("customers", "Vehicle")
    Job = apps.get_model("jobs", "Job")

    customer_map = _split(Customer, Job, "customer")

    def fix_vehicle_customer(vehicle):
        """Point the vehicle at a customer from its own business."""
        if not vehicle.customer_id:
            return
        if Customer.objects.filter(pk=vehicle.customer_id, business_id=vehicle.business_id).exists():
            return
        new_customer_id = customer_map.get((vehicle.customer_id, vehicle.business_id))
        if new_customer_id is None:
            new_customer_id = (
                Job.objects.filter(vehicle=vehicle, customer__isnull=False)
                .order_by("created_at")
                .values_list("customer_id", flat=True)
                .first()
            )
        vehicle.customer_id = new_customer_id
        vehicle.save(update_fields=["customer"])

    _split(Vehicle, Job, "vehicle", on_assigned=fix_vehicle_customer)


class Migration(migrations.Migration):

    dependencies = [
        ("customers", "0003_business_fk_nullable"),
        ("jobs", "0005_job_deleted_by"),
    ]

    operations = [
        migrations.RunPython(forwards, migrations.RunPython.noop),
    ]
