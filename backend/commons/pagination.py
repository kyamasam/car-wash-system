from rest_framework.pagination import PageNumberPagination


class StandardPagination(PageNumberPagination):
    """Default page size of 10; clients may request up to 100 per page via ?page_size=."""

    page_size = 10
    page_size_query_param = "page_size"
    max_page_size = 100
