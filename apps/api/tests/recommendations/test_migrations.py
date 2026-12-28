"""Migration tests for Recommendation.page_key (plan 0023)."""

import re

import pytest
from django.db import connection
from django.db.migrations.executor import MigrationExecutor

from tests.recommendations.factories import AccountFactory

pytestmark = pytest.mark.django_db

OLD_MIGRATION = "0005_rename_bookrecommendation_recommendation_and_more"
NEW_MIGRATION = "0006_recommendation_page_key"


@pytest.mark.django_db(transaction=True)
def test_page_key_migration_backfills_unique_keys_for_existing_rows():
    creator = AccountFactory()

    executor = MigrationExecutor(connection)
    executor.migrate([("recommendations", OLD_MIGRATION)])
    old_apps = executor.loader.project_state([("recommendations", OLD_MIGRATION)]).apps
    OldRecommendation = old_apps.get_model("recommendations", "Recommendation")
    for index in range(3):
        OldRecommendation.objects.create(
            creator_id=creator.pk,
            page_type="STANDALONE_WORK",
            title=f"Book {index}",
            title_normalized=f"book {index}",
            creator_names=f"Author {index}",
            creator_names_normalized=f"author {index}",
        )

    executor = MigrationExecutor(connection)
    executor.migrate([("recommendations", NEW_MIGRATION)])
    new_apps = executor.loader.project_state([("recommendations", NEW_MIGRATION)]).apps
    NewRecommendation = new_apps.get_model("recommendations", "Recommendation")
    keys = list(NewRecommendation.objects.values_list("page_key", flat=True))

    assert len(keys) == 3
    assert all(re.fullmatch(r"[0-9a-f]{64}", key) for key in keys)
    assert len(set(keys)) == 3
