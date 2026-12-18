import secrets
from datetime import UTC, datetime, timedelta

from django.db import IntegrityError, transaction
from django.utils import timezone
from django.utils.translation import gettext_lazy as _
from drf_spectacular.utils import OpenApiResponse, extend_schema
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import Account
from accounts.serializers import (
    AccountEnvelopeSerializer,
    AccountSerializer,
    WalletChallengeRequestSerializer,
    WalletChallengeResponseSerializer,
    WalletVerifyRequestSerializer,
)
from accounts.throttles import WalletChallengeRateThrottle, WalletVerifyRateThrottle
from accounts.views.auth import CSRF_HEADER_PARAMETER
from accounts.wallet import verify_wallet_signature

WALLET_CHALLENGE_EXPIRY = timedelta(minutes=5)
WALLET_LINK_UNAVAILABLE = _("This wallet address cannot be linked.")
WALLET_ALREADY_LINKED = _("This account already has a linked wallet.")
WALLET_CHALLENGE_MISSING = _("No wallet challenge is pending. Request a new challenge.")
WALLET_CHALLENGE_EXPIRED = _(
    "The wallet challenge has expired. Request a new challenge."
)
WALLET_ADDRESS_MISMATCH = _("The wallet address does not match the challenge.")
WALLET_INVALID_SIGNATURE = _("The wallet signature is invalid.")


def wallet_validation_error(message):
    return ValidationError({"non_field_errors": [message]})


def wallet_linked_to_other_account(account: Account, wallet_address: str) -> bool:
    return (
        Account.objects.filter(wallet_address=wallet_address)
        .exclude(pk=account.pk)
        .exists()
    )


def format_wallet_timestamp(value: datetime) -> str:
    return value.astimezone(UTC).isoformat().replace("+00:00", "Z")


def build_wallet_challenge_message(
    *,
    account: Account,
    wallet_address: str,
    nonce: str,
    issued_at: datetime,
    expires_at: datetime,
) -> str:
    return (
        "Beacon wallet linking\n"
        f"Account: {account.username} (#{account.pk})\n"
        f"Wallet: {wallet_address}\n"
        f"Nonce: {nonce}\n"
        f"Issued at: {format_wallet_timestamp(issued_at)}\n"
        f"Expires at: {format_wallet_timestamp(expires_at)}"
    )


class WalletChallengeView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [WalletChallengeRateThrottle]

    @extend_schema(
        summary="Request a wallet linking challenge",
        description=(
            "Protected endpoint. Returns a one-time message that binds the "
            "account, wallet address, nonce, issued time, and expiry. Sign the "
            "exact message with the wallet, then submit the signature to the "
            "verify endpoint. A new challenge replaces the previous one for the "
            "account. Browser clients using session cookies must send Django's "
            "CSRF token on this unsafe request."
        ),
        request=WalletChallengeRequestSerializer,
        parameters=[CSRF_HEADER_PARAMETER],
        responses={
            200: WalletChallengeResponseSerializer,
            400: OpenApiResponse(
                description="Invalid address, or wallet cannot be linked."
            ),
            403: OpenApiResponse(description="Authentication or CSRF failed."),
            429: OpenApiResponse(description="Wallet challenge throttle exceeded."),
        },
    )
    def post(self, request):
        serializer = WalletChallengeRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        wallet_address = serializer.validated_data["wallet_address"]
        account = request.user

        if account.wallet_address:
            raise wallet_validation_error(WALLET_ALREADY_LINKED)
        if wallet_linked_to_other_account(account, wallet_address):
            raise wallet_validation_error(WALLET_LINK_UNAVAILABLE)

        issued_at = timezone.now()
        expires_at = issued_at + WALLET_CHALLENGE_EXPIRY
        message = build_wallet_challenge_message(
            account=account,
            wallet_address=wallet_address,
            nonce=secrets.token_hex(16),
            issued_at=issued_at,
            expires_at=expires_at,
        )

        # Store the exact message: verify checks the signature against it, so
        # a later profile change (for example a new username) cannot change the
        # text that was signed.
        account.wallet_challenge_message = message
        account.wallet_challenge_address = wallet_address
        account.wallet_challenge_expires_at = expires_at
        account.save(
            update_fields=[
                "wallet_challenge_message",
                "wallet_challenge_address",
                "wallet_challenge_expires_at",
            ]
        )

        return Response(
            WalletChallengeResponseSerializer(
                {"message": message, "expires_at": expires_at}
            ).data
        )


class WalletVerifyView(APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [WalletVerifyRateThrottle]

    @extend_schema(
        summary="Verify a wallet signature and link the wallet",
        description=(
            "Protected endpoint. Verifies the base64 Ed25519 signature over the "
            "stored challenge message for the submitted wallet address. On "
            "success, stores the address on the account, clears the challenge, "
            "and returns the account. A wallet can link to only one account, and "
            "an account can link only one wallet; an existing link cannot be "
            "replaced. Browser clients using session cookies must send Django's "
            "CSRF token on this unsafe request."
        ),
        request=WalletVerifyRequestSerializer,
        parameters=[CSRF_HEADER_PARAMETER],
        responses={
            200: AccountEnvelopeSerializer,
            400: OpenApiResponse(
                description=(
                    "Invalid input, missing or expired challenge, address "
                    "mismatch, invalid signature, or wallet cannot be linked."
                )
            ),
            403: OpenApiResponse(description="Authentication or CSRF failed."),
            429: OpenApiResponse(description="Wallet verify throttle exceeded."),
        },
    )
    def post(self, request):
        serializer = WalletVerifyRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        wallet_address = serializer.validated_data["wallet_address"]
        signature = serializer.validated_data["signature"]

        with transaction.atomic():
            account = Account.objects.select_for_update().get(pk=request.user.pk)

            if account.wallet_address:
                raise wallet_validation_error(WALLET_ALREADY_LINKED)

            if not account.wallet_challenge_message:
                raise wallet_validation_error(WALLET_CHALLENGE_MISSING)

            if (
                account.wallet_challenge_expires_at is None
                or account.wallet_challenge_expires_at <= timezone.now()
            ):
                raise wallet_validation_error(WALLET_CHALLENGE_EXPIRED)

            if account.wallet_challenge_address != wallet_address:
                raise wallet_validation_error(WALLET_ADDRESS_MISMATCH)

            if not verify_wallet_signature(
                wallet_address, account.wallet_challenge_message, signature
            ):
                raise wallet_validation_error(WALLET_INVALID_SIGNATURE)

            if wallet_linked_to_other_account(account, wallet_address):
                raise wallet_validation_error(WALLET_LINK_UNAVAILABLE)

            account.wallet_address = wallet_address
            account.wallet_challenge_message = ""
            account.wallet_challenge_address = ""
            account.wallet_challenge_expires_at = None
            try:
                with transaction.atomic():
                    account.save(
                        update_fields=[
                            "wallet_address",
                            "wallet_challenge_message",
                            "wallet_challenge_address",
                            "wallet_challenge_expires_at",
                        ]
                    )
            except IntegrityError as exc:
                # A concurrent verify linked this address to another account
                # after the check above; the unique constraint is the fallback.
                raise wallet_validation_error(WALLET_LINK_UNAVAILABLE) from exc

        return Response({"account": AccountSerializer(account).data})
