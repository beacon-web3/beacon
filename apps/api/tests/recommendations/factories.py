import factory
from django.utils import timezone

from accounts.models import Account
from recommendations.models import (
    SUPPORT_AMOUNT_LAMPORTS,
    Badge,
    Bookmark,
    Category,
    CuratorFollow,
    DuplicateReport,
    Recommendation,
    RecommenderParticipant,
    ReputationEvent,
    Support,
    generate_page_key,
)

BASE58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"


def _base58_signature(n: int) -> str:
    """Return an 88-character base58 string (Solana signature shape)."""
    return "".join(BASE58[(n // (58**i)) % 58] for i in range(88))


def _base58_address(n: int) -> str:
    """Return a deterministic valid Solana address (32 bytes, base58)."""
    raw = (n + 1).to_bytes(32, "big")
    leading_zeros = len(raw) - len(raw.lstrip(b"\x00"))
    number = int.from_bytes(raw, "big")
    chars = ""
    while number:
        number, remainder = divmod(number, 58)
        chars = BASE58[remainder] + chars
    return "1" * leading_zeros + chars


class AccountFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = Account

    email = factory.Sequence(lambda n: f"user{n}@example.com")
    username = factory.Sequence(lambda n: f"user{n}")
    display_name = factory.Sequence(lambda n: f"User {n}")
    is_active = True
    wallet_address = factory.Sequence(_base58_address)

    @factory.post_generation
    def password(self, create, extracted, **kwargs):
        # PostGenerationMethodCall is deprecated in factory_boy 4: it would
        # stop persisting the hashed value. Hash explicitly on create (plan
        # 0019); build-strategy callers keep the raw value for inspection.
        if create:
            self.set_password(extracted or "testpass123")
            self.save(update_fields=["password"])
        else:
            self.password = extracted or "testpass123"


class CategoryFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = Category

    name = factory.Sequence(lambda n: f"Category {n}")
    slug = factory.Sequence(lambda n: f"category-{n}")


class RecommendationFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = Recommendation

    creator = factory.SubFactory(AccountFactory)
    content_type = Recommendation.ContentType.BOOK
    page_type = Recommendation.PageType.STANDALONE_WORK
    title = factory.Sequence(lambda n: f"Book Title {n}")
    title_normalized = factory.LazyAttribute(lambda o: o.title.lower())
    creator_names = factory.Sequence(lambda n: f"Creator {n}")
    creator_names_normalized = factory.LazyAttribute(lambda o: o.creator_names.lower())
    status = Recommendation.Status.INACTIVE
    is_canonical = False
    page_key = factory.LazyFunction(generate_page_key)


class DuplicateReportFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = DuplicateReport

    reporter = factory.SubFactory(AccountFactory)
    recommendation = factory.SubFactory(RecommendationFactory)
    suspected_duplicate_of = None
    status = DuplicateReport.Status.PENDING


class RecommenderParticipantFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = RecommenderParticipant

    account = factory.SubFactory(AccountFactory)
    recommendation = factory.SubFactory(RecommendationFactory)
    locked_amount_lamports = 200_000_000
    initial_lock_at = factory.LazyFunction(timezone.now)
    is_active = False


class SupportFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = Support

    supporter = factory.SubFactory(AccountFactory)
    recommendation = factory.SubFactory(RecommendationFactory)
    supporter_number = factory.Sequence(lambda n: n + 1)
    amount_lamports = SUPPORT_AMOUNT_LAMPORTS
    recommendation_cycle_number = 0
    # Support.clean() requires an on-chain signature.
    on_chain_support_transaction = factory.Sequence(_base58_signature)


class BookmarkFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = Bookmark

    account = factory.SubFactory(AccountFactory)
    recommendation = factory.SubFactory(RecommendationFactory)


class CuratorFollowFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = CuratorFollow

    follower = factory.SubFactory(AccountFactory)
    followee = factory.SubFactory(AccountFactory)


class BadgeFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = Badge

    account = factory.SubFactory(AccountFactory)
    recommendation = factory.SubFactory(RecommendationFactory)
    tier = Badge.Tier.BRONZE
    earned_at = factory.LazyFunction(timezone.now)


class ReputationEventFactory(factory.django.DjangoModelFactory):
    class Meta:
        model = ReputationEvent

    account = factory.SubFactory(AccountFactory)
    event_type = ReputationEvent.EventType.DISCOVERY
    points = 10.00
