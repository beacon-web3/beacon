import pytest
from rest_framework.test import APIClient

from tests.recommendations.factories import CategoryFactory

pytestmark = pytest.mark.django_db

URL = "/api/categories/"


class TestCategoryList:
    def test_list_is_public_and_returns_expected_shape(self):
        CategoryFactory(name="Fantasy", slug="fantasy")

        response = APIClient().get(URL)

        assert response.status_code == 200
        assert response.data == [
            {
                "id": response.data[0]["id"],
                "name": "Fantasy",
                "slug": "fantasy",
                "content_type": None,
            }
        ]

    def test_list_is_ordered_by_name(self):
        CategoryFactory(name="Zines", slug="zines")
        CategoryFactory(name="Essays", slug="essays")

        response = APIClient().get(URL)

        assert [item["name"] for item in response.data] == ["Essays", "Zines"]

    def test_list_excludes_inactive_categories(self):
        CategoryFactory(name="Active", slug="active")
        CategoryFactory(name="Retired", slug="retired", is_active=False)

        response = APIClient().get(URL)

        assert [item["slug"] for item in response.data] == ["active"]

    def test_content_type_filter_includes_scoped_and_unscoped(self):
        CategoryFactory(name="Fantasy", slug="fantasy", content_type=None)
        CategoryFactory(name="Books", slug="books", content_type="BOOK")
        CategoryFactory(name="Films", slug="films", content_type="MOVIE")

        response = APIClient().get(URL, {"content_type": "BOOK"})

        assert [item["slug"] for item in response.data] == ["books", "fantasy"]

    def test_content_type_filter_rejects_unknown_value(self):
        response = APIClient().get(URL, {"content_type": "NOPE"})

        assert response.status_code == 400
        assert "content_type" in response.data
