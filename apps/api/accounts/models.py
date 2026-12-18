from django.contrib.auth.models import AbstractUser
from django.db import models
from django.db.models import Q
from django.db.models.functions import Lower


class Account(AbstractUser):
    email = models.EmailField()
    display_name = models.CharField(max_length=150)
    wallet_address = models.CharField(max_length=64, blank=True, null=True)
    # Reserved schema field (Plan 0018 Phase 6): stores a client-provided
    # profile picture URL; no upload infrastructure yet.
    avatar_url = models.URLField(max_length=2048, blank=True, null=True)
    reputation_score = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    account_credit = models.DecimalField(max_digits=20, decimal_places=9, default=0)
    email_verified_at = models.DateTimeField(blank=True, null=True)
    email_verification_code_hash = models.CharField(max_length=128, blank=True)
    email_verification_code_expires_at = models.DateTimeField(blank=True, null=True)
    email_verification_attempts = models.PositiveSmallIntegerField(default=0)
    wallet_challenge_message = models.TextField(blank=True)
    wallet_challenge_address = models.CharField(max_length=64, blank=True)
    wallet_challenge_expires_at = models.DateTimeField(blank=True, null=True)
    created_at = models.DateTimeField(auto_now_add=True)

    REQUIRED_FIELDS = ["email", "display_name"]

    class Meta:
        ordering = ["-created_at"]
        constraints = [
            models.UniqueConstraint(
                Lower("email"),
                name="accounts_account_email_ci_unique",
            ),
            models.UniqueConstraint(
                Lower("username"),
                name="accounts_account_username_ci_unique",
            ),
            models.UniqueConstraint(
                fields=["wallet_address"],
                condition=Q(wallet_address__isnull=False) & ~Q(wallet_address=""),
                name="accounts_account_wallet_address_unique",
            ),
        ]

    def __str__(self) -> str:
        return self.username
