import secrets

from django.db import migrations, models

import recommendations.models


def backfill_page_keys(apps, schema_editor):
    """Give every existing recommendation a distinct random page key."""
    Recommendation = apps.get_model("recommendations", "Recommendation")
    batch = []
    for recommendation in Recommendation.objects.all().only("id"):
        recommendation.page_key = secrets.token_hex(32)
        batch.append(recommendation)
        if len(batch) >= 500:
            Recommendation.objects.bulk_update(batch, ["page_key"])
            batch.clear()
    if batch:
        Recommendation.objects.bulk_update(batch, ["page_key"])


class Migration(migrations.Migration):
    dependencies = [
        (
            "recommendations",
            "0005_rename_bookrecommendation_recommendation_and_more",
        ),
    ]

    operations = [
        migrations.AddField(
            model_name="recommendation",
            name="page_key",
            field=models.CharField(max_length=64, null=True),
        ),
        migrations.RunPython(backfill_page_keys, migrations.RunPython.noop),
        migrations.AlterField(
            model_name="recommendation",
            name="page_key",
            field=models.CharField(
                default=recommendations.models.generate_page_key,
                editable=False,
                max_length=64,
                unique=True,
            ),
        ),
    ]
