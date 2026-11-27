from users.constants import UserRole


def can_manage_customer_credit(user):
    """Owners, managers and superusers may change a customer's credit settings."""
    if not user or not user.is_authenticated:
        return False
    return user.is_superuser or user.role in (UserRole.OWNER, UserRole.MANAGER)
