"""Category listing: public read-only catalog for filters and forms."""

from django.db.models import Q
from django.utils.translation import gettext_lazy as _
from drf_spectacular.utils import OpenApiParameter, OpenApiResponse, extend_schema
from rest_framework.exceptions import ValidationError as ApiValidationError
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from recommendations.models import Category, Recommendation
from recommendations.serializers import CategoryListSerializer
from recommendations.throttles import RecommendationReadThrottle


class CategoryListView(APIView):
    """GET /api/categories/ — public list of active categories.

    Ordered by name (the model's default ordering). The optional
    ``content_type`` filter returns categories scoped to that content type
    plus unscoped categories (``content_type`` null means the category
    applies to every content type, e.g. a genre like "Fantasy").
    """

    permission_classes = [AllowAny]
    throttle_classes = [RecommendationReadThrottle]

    @extend_schema(
        operation_id="categories_list",
        summary="List categories",
        description=(
            "Public endpoint. Returns active categories ordered by name. "
            "Optional content_type filter includes unscoped categories."
        ),
        parameters=[
            OpenApiParameter(
                name="content_type",
                type=str,
                description=(
                    "Filter by content type (e.g. BOOK), including unscoped "
                    "categories that apply to all content types."
                ),
            )
        ],
        responses={
            200: CategoryListSerializer(many=True),
            400: OpenApiResponse(description="Unknown content type value."),
        },
    )
    def get(self, request):
        queryset = Category.objects.filter(is_active=True).order_by("name")
        content_type = request.query_params.get("content_type")
        if content_type:
            valid_values = {value for value, _ in Recommendation.ContentType.choices}
            if content_type not in valid_values:
                raise ApiValidationError(
                    {"content_type": _("Must be a valid content type.")}
                )
            queryset = queryset.filter(
                Q(content_type=content_type) | Q(content_type__isnull=True)
            )
        return Response(CategoryListSerializer(queryset, many=True).data)
