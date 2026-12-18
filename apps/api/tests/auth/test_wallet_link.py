from base64 import b64encode
from datetime import datetime, timedelta

import pytest
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey
from cryptography.hazmat.primitives.serialization import Encoding, PublicFormat
from django.db import IntegrityError, transaction
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APIClient

from accounts.models import Account

from .helpers import VALID_PASSWORD

WALLET_A = "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin"
WALLET_B = "So11111111111111111111111111111111111111112"
BASE58_ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"


def base58_encode(data: bytes) -> str:
    number = int.from_bytes(data, "big")
    chars = ""
    while number:
        number, remainder = divmod(number, 58)
        chars = BASE58_ALPHABET[remainder] + chars
    leading_zeros = len(data) - len(data.lstrip(b"\x00"))
    return "1" * leading_zeros + chars


def make_wallet():
    private_key = Ed25519PrivateKey.generate()
    public_key = private_key.public_key().public_bytes(Encoding.Raw, PublicFormat.Raw)
    return private_key, base58_encode(public_key)


def sign_message(private_key, message: str) -> str:
    return b64encode(private_key.sign(message.encode())).decode()


def request_challenge(api_client, wallet_address: str) -> str:
    response = api_client.post(
        reverse("wallet-challenge"), {"wallet_address": wallet_address}
    )
    assert response.status_code == status.HTTP_200_OK
    return response.data["message"]


def make_account(
    *,
    email="user@example.com",
    username="readerone",
    wallet_address=None,
):
    return Account.objects.create_user(
        email=email,
        username=username,
        display_name="Reader One",
        password=VALID_PASSWORD,
        email_verified_at=timezone.now(),
        wallet_address=wallet_address,
    )


@pytest.mark.django_db
def test_wallet_challenge_requires_authenticated_session(api_client):
    response = api_client.post(
        reverse("wallet-challenge"), {"wallet_address": WALLET_A}
    )

    assert response.status_code == status.HTTP_403_FORBIDDEN


@pytest.mark.django_db
def test_wallet_challenge_requires_csrf_for_authenticated_session():
    make_account()
    csrf_client = APIClient(enforce_csrf_checks=True)

    login_response = csrf_client.post(
        reverse("login"),
        {"identifier": "user@example.com", "password": VALID_PASSWORD},
    )
    assert login_response.status_code == status.HTTP_200_OK
    csrf_token = login_response.cookies["csrftoken"].value

    without_token = csrf_client.post(
        reverse("wallet-challenge"), {"wallet_address": WALLET_A}
    )
    with_token = csrf_client.post(
        reverse("wallet-challenge"),
        {"wallet_address": WALLET_A},
        HTTP_X_CSRFTOKEN=csrf_token,
    )

    assert without_token.status_code == status.HTTP_403_FORBIDDEN
    assert with_token.status_code == status.HTTP_200_OK


@pytest.mark.django_db
def test_wallet_challenge_returns_message_and_stores_challenge(api_client):
    account = make_account()
    api_client.force_login(account)
    before = timezone.now()

    response = api_client.post(
        reverse("wallet-challenge"), {"wallet_address": WALLET_A}
    )

    assert response.status_code == status.HTTP_200_OK
    account.refresh_from_db()
    message = response.data["message"]
    expires_at = datetime.fromisoformat(response.data["expires_at"])

    assert account.wallet_challenge_address == WALLET_A
    assert account.wallet_challenge_message == message
    assert account.wallet_challenge_expires_at == expires_at
    assert (
        before + timedelta(minutes=5)
        <= expires_at
        <= timezone.now() + timedelta(minutes=5)
    )
    assert "Account: readerone" in message
    assert f"#{account.pk}" in message
    assert f"Wallet: {WALLET_A}" in message
    assert "Nonce: " in message
    assert "Issued at: " in message
    assert "Expires at: " in message


@pytest.mark.django_db
def test_wallet_challenge_replaces_previous_challenge(api_client):
    account = make_account()
    api_client.force_login(account)

    first = api_client.post(reverse("wallet-challenge"), {"wallet_address": WALLET_A})
    account.refresh_from_db()
    first_message = account.wallet_challenge_message

    second = api_client.post(reverse("wallet-challenge"), {"wallet_address": WALLET_B})
    account.refresh_from_db()

    assert first.status_code == status.HTTP_200_OK
    assert second.status_code == status.HTTP_200_OK
    assert account.wallet_challenge_message == second.data["message"]
    assert account.wallet_challenge_message != first_message
    assert account.wallet_challenge_address == WALLET_B


@pytest.mark.django_db
def test_wallet_challenge_rejects_invalid_address(api_client):
    account = make_account()
    api_client.force_login(account)

    response = api_client.post(
        reverse("wallet-challenge"), {"wallet_address": "not-a-wallet"}
    )

    assert response.status_code == status.HTTP_400_BAD_REQUEST
    assert "wallet_address" in response.data
    account.refresh_from_db()
    assert account.wallet_challenge_message == ""


@pytest.mark.django_db
def test_wallet_challenge_rejects_address_linked_to_another_account(api_client):
    other = make_account(
        email="other@example.com", username="otherreader", wallet_address=WALLET_A
    )
    account = make_account()
    api_client.force_login(account)

    response = api_client.post(
        reverse("wallet-challenge"), {"wallet_address": WALLET_A}
    )

    assert response.status_code == status.HTTP_400_BAD_REQUEST
    assert response.data["non_field_errors"] == [
        "This wallet address cannot be linked."
    ]
    account.refresh_from_db()
    other.refresh_from_db()
    assert account.wallet_challenge_message == ""
    assert other.wallet_address == WALLET_A


@pytest.mark.django_db
def test_wallet_challenge_rejects_account_with_linked_wallet(api_client):
    account = make_account(wallet_address=WALLET_A)
    api_client.force_login(account)

    response = api_client.post(
        reverse("wallet-challenge"), {"wallet_address": WALLET_B}
    )

    assert response.status_code == status.HTTP_400_BAD_REQUEST
    assert response.data["non_field_errors"] == [
        "This account already has a linked wallet."
    ]
    account.refresh_from_db()
    assert account.wallet_address == WALLET_A
    assert account.wallet_challenge_message == ""


@pytest.mark.django_db
def test_wallet_challenge_is_throttled(api_client, settings):
    settings.AUTH_THROTTLE_RATES = {"auth_wallet_challenge": "1/min"}
    account = make_account()
    api_client.force_login(account)

    first = api_client.post(reverse("wallet-challenge"), {"wallet_address": WALLET_A})
    throttled = api_client.post(
        reverse("wallet-challenge"), {"wallet_address": WALLET_B}
    )

    assert first.status_code == status.HTTP_200_OK
    assert throttled.status_code == status.HTTP_429_TOO_MANY_REQUESTS


@pytest.mark.django_db
def test_wallet_verify_requires_authenticated_session(api_client):
    response = api_client.post(
        reverse("wallet-verify"),
        {"wallet_address": WALLET_A, "signature": "AAAA"},
    )

    assert response.status_code == status.HTTP_403_FORBIDDEN


@pytest.mark.django_db
def test_wallet_verify_requires_csrf_for_authenticated_session():
    _, address = make_wallet()
    make_account()
    csrf_client = APIClient(enforce_csrf_checks=True)

    login_response = csrf_client.post(
        reverse("login"),
        {"identifier": "user@example.com", "password": VALID_PASSWORD},
    )
    assert login_response.status_code == status.HTTP_200_OK
    csrf_token = login_response.cookies["csrftoken"].value
    challenge_response = csrf_client.post(
        reverse("wallet-challenge"),
        {"wallet_address": address},
        HTTP_X_CSRFTOKEN=csrf_token,
    )
    assert challenge_response.status_code == status.HTTP_200_OK

    response = csrf_client.post(
        reverse("wallet-verify"),
        {
            "wallet_address": address,
            "signature": b64encode(b"\x00" * 64).decode(),
        },
    )

    assert response.status_code == status.HTTP_403_FORBIDDEN


@pytest.mark.django_db
def test_wallet_verify_links_wallet_and_consumes_challenge(api_client):
    account = make_account()
    private_key, address = make_wallet()
    api_client.force_login(account)
    message = request_challenge(api_client, address)

    response = api_client.post(
        reverse("wallet-verify"),
        {"wallet_address": address, "signature": sign_message(private_key, message)},
    )

    assert response.status_code == status.HTTP_200_OK
    assert response.data["account"]["wallet_address"] == address
    account.refresh_from_db()
    assert account.wallet_address == address
    assert account.wallet_challenge_message == ""
    assert account.wallet_challenge_address == ""
    assert account.wallet_challenge_expires_at is None

    replay = api_client.post(
        reverse("wallet-verify"),
        {"wallet_address": address, "signature": sign_message(private_key, message)},
    )
    assert replay.status_code == status.HTTP_400_BAD_REQUEST
    account.refresh_from_db()
    assert account.wallet_address == address


@pytest.mark.django_db
def test_wallet_verify_rejects_invalid_signature(api_client):
    account = make_account()
    _, address = make_wallet()
    api_client.force_login(account)
    message = request_challenge(api_client, address)
    signature = b64encode(b"\x00" * 64).decode()

    response = api_client.post(
        reverse("wallet-verify"),
        {"wallet_address": address, "signature": signature},
    )

    assert response.status_code == status.HTTP_400_BAD_REQUEST
    assert response.data["non_field_errors"] == ["The wallet signature is invalid."]
    account.refresh_from_db()
    assert account.wallet_address is None
    assert account.wallet_challenge_message == message


@pytest.mark.django_db
def test_wallet_verify_rejects_signature_from_wrong_key(api_client):
    account = make_account()
    _, address = make_wallet()
    other_key, _ = make_wallet()
    api_client.force_login(account)
    message = request_challenge(api_client, address)

    response = api_client.post(
        reverse("wallet-verify"),
        {
            "wallet_address": address,
            "signature": sign_message(other_key, message),
        },
    )

    assert response.status_code == status.HTTP_400_BAD_REQUEST
    assert response.data["non_field_errors"] == ["The wallet signature is invalid."]
    account.refresh_from_db()
    assert account.wallet_address is None


@pytest.mark.django_db
def test_wallet_verify_rejects_expired_challenge(api_client):
    account = make_account()
    private_key, address = make_wallet()
    api_client.force_login(account)
    message = request_challenge(api_client, address)
    account.wallet_challenge_expires_at = timezone.now() - timedelta(minutes=1)
    account.save(update_fields=["wallet_challenge_expires_at"])

    response = api_client.post(
        reverse("wallet-verify"),
        {"wallet_address": address, "signature": sign_message(private_key, message)},
    )

    assert response.status_code == status.HTTP_400_BAD_REQUEST
    assert response.data["non_field_errors"] == [
        "The wallet challenge has expired. Request a new challenge."
    ]
    account.refresh_from_db()
    assert account.wallet_address is None


@pytest.mark.django_db
def test_wallet_verify_rejects_missing_challenge(api_client):
    account = make_account()
    private_key, address = make_wallet()
    api_client.force_login(account)

    response = api_client.post(
        reverse("wallet-verify"),
        {
            "wallet_address": address,
            "signature": sign_message(private_key, "no challenge"),
        },
    )

    assert response.status_code == status.HTTP_400_BAD_REQUEST
    assert response.data["non_field_errors"] == [
        "No wallet challenge is pending. Request a new challenge."
    ]
    account.refresh_from_db()
    assert account.wallet_address is None


@pytest.mark.django_db
def test_wallet_verify_rejects_address_mismatch(api_client):
    account = make_account()
    _, challenge_address = make_wallet()
    other_key, other_address = make_wallet()
    api_client.force_login(account)
    message = request_challenge(api_client, challenge_address)

    response = api_client.post(
        reverse("wallet-verify"),
        {
            "wallet_address": other_address,
            "signature": sign_message(other_key, message),
        },
    )

    assert response.status_code == status.HTTP_400_BAD_REQUEST
    assert response.data["non_field_errors"] == [
        "The wallet address does not match the challenge."
    ]
    account.refresh_from_db()
    assert account.wallet_address is None


@pytest.mark.django_db
def test_wallet_verify_rejects_malformed_input(api_client):
    account = make_account()
    _, address = make_wallet()
    api_client.force_login(account)
    request_challenge(api_client, address)

    bad_address = api_client.post(
        reverse("wallet-verify"),
        {
            "wallet_address": "not-a-wallet",
            "signature": b64encode(b"\x00" * 64).decode(),
        },
    )
    bad_signature = api_client.post(
        reverse("wallet-verify"),
        {"wallet_address": address, "signature": "not-base64!"},
    )
    short_signature = api_client.post(
        reverse("wallet-verify"),
        {"wallet_address": address, "signature": b64encode(b"\x00" * 10).decode()},
    )

    assert bad_address.status_code == status.HTTP_400_BAD_REQUEST
    assert "wallet_address" in bad_address.data
    assert bad_signature.status_code == status.HTTP_400_BAD_REQUEST
    assert "signature" in bad_signature.data
    assert short_signature.status_code == status.HTTP_400_BAD_REQUEST
    assert "signature" in short_signature.data
    account.refresh_from_db()
    assert account.wallet_address is None


@pytest.mark.django_db
def test_wallet_verify_rejects_address_linked_to_another_account(api_client):
    other = make_account(email="other@example.com", username="otherreader")
    account = make_account()
    private_key, address = make_wallet()
    api_client.force_login(account)
    message = request_challenge(api_client, address)
    Account.objects.filter(pk=other.pk).update(wallet_address=address)

    response = api_client.post(
        reverse("wallet-verify"),
        {"wallet_address": address, "signature": sign_message(private_key, message)},
    )

    assert response.status_code == status.HTTP_400_BAD_REQUEST
    assert response.data["non_field_errors"] == [
        "This wallet address cannot be linked."
    ]
    account.refresh_from_db()
    other.refresh_from_db()
    assert account.wallet_address is None
    assert other.wallet_address == address
    assert "otherreader" not in str(response.data)


@pytest.mark.django_db
def test_wallet_verify_rejects_account_with_linked_wallet(api_client):
    account = make_account(wallet_address=WALLET_A)
    private_key, address = make_wallet()
    api_client.force_login(account)
    message = "pending challenge"
    Account.objects.filter(pk=account.pk).update(
        wallet_challenge_message=message,
        wallet_challenge_address=address,
        wallet_challenge_expires_at=timezone.now() + timedelta(minutes=5),
    )

    response = api_client.post(
        reverse("wallet-verify"),
        {"wallet_address": address, "signature": sign_message(private_key, message)},
    )

    assert response.status_code == status.HTTP_400_BAD_REQUEST
    assert response.data["non_field_errors"] == [
        "This account already has a linked wallet."
    ]
    account.refresh_from_db()
    assert account.wallet_address == WALLET_A


@pytest.mark.django_db
def test_wallet_address_unique_constraint_allows_multiple_empty_values():
    _, address = make_wallet()
    first = make_account(email="first@example.com", username="first")
    second = make_account(
        email="second@example.com", username="second", wallet_address=address
    )
    make_account(email="third@example.com", username="third", wallet_address="")
    make_account(email="fourth@example.com", username="fourth", wallet_address="")

    assert first.wallet_address is None
    assert second.wallet_address == address
    with pytest.raises(IntegrityError):
        with transaction.atomic():
            Account.objects.create_user(
                email="fifth@example.com",
                username="fifth",
                display_name="Reader Five",
                password=VALID_PASSWORD,
                wallet_address=address,
            )


@pytest.mark.django_db
def test_wallet_verify_is_throttled(api_client, settings):
    settings.AUTH_THROTTLE_RATES = {"auth_wallet_verify": "1/min"}
    account = make_account()
    api_client.force_login(account)
    payload = {
        "wallet_address": WALLET_A,
        "signature": b64encode(b"\x00" * 64).decode(),
    }

    first = api_client.post(reverse("wallet-verify"), payload)
    throttled = api_client.post(reverse("wallet-verify"), payload)

    assert first.status_code == status.HTTP_400_BAD_REQUEST
    assert throttled.status_code == status.HTTP_429_TOO_MANY_REQUESTS
