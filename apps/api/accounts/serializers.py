import base64
import binascii

from django.conf import settings
from django.contrib.auth import authenticate, get_user_model
from django.contrib.auth.hashers import check_password, make_password
from django.contrib.auth.password_validation import validate_password
from django.contrib.auth.tokens import default_token_generator
from django.contrib.auth.validators import UnicodeUsernameValidator
from django.db import IntegrityError, transaction
from django.db.models import F, Q
from django.utils import timezone
from django.utils.encoding import force_str
from django.utils.http import urlsafe_base64_decode
from django.utils.translation import gettext_lazy as _
from rest_framework import serializers

from accounts.captcha import verify_captcha_token
from accounts.wallet import is_valid_solana_address

Account = get_user_model()

# Precomputed hash of a throwaway password. Unknown-identifier logins run one
# hash comparison against this so response time does not reveal whether an
# identifier exists (user enumeration via timing).
_UNKNOWN_ACCOUNT_DUMMY_HASH = make_password("beacon-unknown-account-dummy")


class AccountSerializer(serializers.ModelSerializer):
    last_login_at = serializers.DateTimeField(source="last_login", read_only=True)

    class Meta:
        model = Account
        fields = [
            "id",
            "email",
            "username",
            "display_name",
            "wallet_address",
            "reputation_score",
            "account_credit",
            "created_at",
            "last_login_at",
        ]
        read_only_fields = fields


class AccountEnvelopeSerializer(serializers.Serializer):
    account = AccountSerializer(read_only=True)


class DetailResponseSerializer(serializers.Serializer):
    detail = serializers.CharField(read_only=True)


class EmailVerificationRequiredSerializer(serializers.Serializer):
    code = serializers.CharField(read_only=True)
    email = serializers.EmailField(read_only=True)


class WalletChallengeRequestSerializer(serializers.Serializer):
    wallet_address = serializers.CharField(max_length=64)

    def validate_wallet_address(self, value: str) -> str:
        value = value.strip()
        if not is_valid_solana_address(value):
            raise serializers.ValidationError(_("Enter a valid Solana wallet address."))
        return value


class WalletChallengeResponseSerializer(serializers.Serializer):
    message = serializers.CharField(read_only=True)
    expires_at = serializers.DateTimeField(read_only=True)


class WalletVerifyRequestSerializer(serializers.Serializer):
    wallet_address = serializers.CharField(max_length=64)
    signature = serializers.CharField()

    def validate_wallet_address(self, value: str) -> str:
        value = value.strip()
        if not is_valid_solana_address(value):
            raise serializers.ValidationError(_("Enter a valid Solana wallet address."))
        return value

    def validate_signature(self, value: str) -> bytes:
        try:
            signature = base64.b64decode(value.strip(), validate=True)
        except binascii.Error, ValueError:
            raise serializers.ValidationError(_("Enter a valid signature.")) from None
        if len(signature) != 64:
            raise serializers.ValidationError(_("Enter a valid signature."))
        return signature


class ValidationErrorSerializer(serializers.Serializer):
    non_field_errors = serializers.ListField(
        child=serializers.CharField(),
        required=False,
        read_only=True,
    )
    captcha_token = serializers.ListField(
        child=serializers.CharField(),
        required=False,
        read_only=True,
    )
    identifier = serializers.ListField(
        child=serializers.CharField(),
        required=False,
        read_only=True,
    )
    wallet_address = serializers.ListField(
        child=serializers.CharField(),
        required=False,
        read_only=True,
    )
    password = serializers.ListField(
        child=serializers.CharField(),
        required=False,
        read_only=True,
    )


class SocialProviderSerializer(serializers.Serializer):
    id = serializers.CharField(read_only=True)
    name = serializers.CharField(read_only=True)
    start_url = serializers.URLField(read_only=True)
    enabled = serializers.BooleanField(read_only=True)


class SocialProviderListSerializer(serializers.Serializer):
    providers = SocialProviderSerializer(many=True, read_only=True)


class GoogleSocialStartSerializer(serializers.Serializer):
    next = serializers.CharField(required=False, allow_blank=True)


class GoogleSocialStartResponseSerializer(serializers.Serializer):
    authorization_url = serializers.URLField(read_only=True)


class CaptchaSerializer(serializers.Serializer):
    captcha_token = serializers.CharField(required=False, allow_blank=True)

    def validate(self, attrs):
        attrs = super().validate(attrs)
        token = attrs.get("captcha_token", "")

        if not verify_captcha_token(token):
            raise serializers.ValidationError(
                {"captcha_token": _("Captcha verification failed.")}
            )

        return attrs


class SignupSerializer(CaptchaSerializer):
    email = serializers.EmailField()
    username = serializers.CharField(max_length=150)
    display_name = serializers.CharField(max_length=150)
    password = serializers.CharField(write_only=True, trim_whitespace=False)
    password_confirmation = serializers.CharField(
        write_only=True, trim_whitespace=False
    )
    username_validator = UnicodeUsernameValidator()

    def validate_email(self, value: str) -> str:
        return value.strip().lower()

    def validate_username(self, value: str) -> str:
        value = value.strip()
        if value.lower() == "me":
            raise serializers.ValidationError(_("This username is reserved."))
        self.username_validator(value)

        return value

    def validate_password(self, value: str) -> str:
        validate_password(value)
        return value

    def validate(self, attrs):
        attrs = super().validate(attrs)

        if attrs["password"] != attrs["password_confirmation"]:
            raise serializers.ValidationError(
                {"password_confirmation": _("Passwords do not match.")}
            )

        attrs["display_name"] = attrs["display_name"].strip()
        if not attrs["display_name"]:
            raise serializers.ValidationError(
                {"display_name": _("Display name cannot be blank.")}
            )

        if Account.objects.filter(email__iexact=attrs["email"]).exists():
            raise serializers.ValidationError(
                {
                    "non_field_errors": _(
                        "An account with this email or username already exists."
                    )
                }
            )

        if Account.objects.filter(username__iexact=attrs["username"]).exists():
            raise serializers.ValidationError(
                {
                    "non_field_errors": _(
                        "An account with this email or username already exists."
                    )
                }
            )

        return attrs

    def save(self) -> Account:
        try:
            return Account.objects.create_user(
                email=self.validated_data["email"],
                username=self.validated_data["username"],
                display_name=self.validated_data["display_name"],
                password=self.validated_data["password"],
            )
        except IntegrityError as exc:
            raise serializers.ValidationError(
                {
                    "non_field_errors": (
                        _("An account with this email or username already exists.")
                    )
                }
            ) from exc


class LoginSerializer(CaptchaSerializer):
    identifier = serializers.CharField()
    password = serializers.CharField(write_only=True, trim_whitespace=False)
    account: Account

    def validate(self, attrs):
        attrs = super().validate(attrs)
        identifier = attrs["identifier"].strip()
        password = attrs["password"]

        account = (
            Account.objects.filter(
                Q(email__iexact=identifier) | Q(username__iexact=identifier)
            )
            .order_by("id")
            .first()
        )

        if account is None:
            # Burn one hash comparison so timing matches a wrong-password login
            # on an existing account; otherwise the fast path reveals whether
            # the identifier exists.
            check_password(password, _UNKNOWN_ACCOUNT_DUMMY_HASH)
            raise serializers.ValidationError(_("Invalid credentials.")) from None

        self.account = authenticate(username=account.username, password=password)
        if self.account is None:
            raise serializers.ValidationError(_("Invalid credentials."))

        return attrs

    def save(self) -> Account:
        return self.account


class PasswordResetRequestSerializer(CaptchaSerializer):
    email = serializers.EmailField()

    def validate_email(self, value: str) -> str:
        return value.strip().lower()


class EmailVerificationRequestSerializer(CaptchaSerializer):
    email = serializers.EmailField()

    def validate_email(self, value: str) -> str:
        return value.strip().lower()


class EmailVerificationConfirmSerializer(serializers.Serializer):
    email = serializers.EmailField()
    otp = serializers.RegexField(
        r"^\d{6}$",
        error_messages={"invalid": _("Enter a valid verification code.")},
    )
    account: Account

    def validate_email(self, value: str) -> str:
        return value.strip().lower()

    def validate(self, attrs):
        attrs = super().validate(attrs)
        validation_error = None
        with transaction.atomic():
            account = (
                Account.objects.select_for_update()
                .filter(email__iexact=attrs["email"])
                .first()
            )

            if account is None or account.email_verified_at is not None:
                raise serializers.ValidationError(
                    {"otp": _("Invalid verification code.")}
                )

            if not account.email_verification_code_hash:
                raise serializers.ValidationError(
                    {"otp": _("Invalid verification code.")}
                )

            if (
                account.email_verification_attempts
                >= settings.EMAIL_VERIFICATION_MAX_ATTEMPTS
            ):
                raise serializers.ValidationError(
                    {"otp": _("Too many verification attempts. Request a new code.")}
                )

            if (
                account.email_verification_code_expires_at is None
                or account.email_verification_code_expires_at <= timezone.now()
            ):
                self._record_failed_attempt(account)
                validation_error = {"otp": _("Verification code has expired.")}

            elif not check_password(attrs["otp"], account.email_verification_code_hash):
                self._record_failed_attempt(account)
                validation_error = {"otp": _("Invalid verification code.")}

        if validation_error is not None:
            raise serializers.ValidationError(validation_error)

        self.account = account
        return attrs

    def _record_failed_attempt(self, account: Account) -> None:
        Account.objects.filter(pk=account.pk).update(
            email_verification_attempts=F("email_verification_attempts") + 1
        )

    def save(self) -> Account:
        verified_at = timezone.now()
        updated = Account.objects.filter(
            pk=self.account.pk,
            email_verified_at__isnull=True,
            email_verification_code_hash=self.account.email_verification_code_hash,
            email_verification_code_expires_at=self.account.email_verification_code_expires_at,
        ).update(
            email_verified_at=verified_at,
            email_verification_code_hash="",
            email_verification_code_expires_at=None,
            email_verification_attempts=0,
        )
        if updated == 0:
            raise serializers.ValidationError({"otp": _("Invalid verification code.")})

        self.account.email_verified_at = verified_at
        self.account.email_verification_code_hash = ""
        self.account.email_verification_code_expires_at = None
        self.account.email_verification_attempts = 0
        return self.account


class PasswordResetConfirmSerializer(serializers.Serializer):
    uid = serializers.CharField()
    token = serializers.CharField()
    password = serializers.CharField(write_only=True, trim_whitespace=False)

    def validate_password(self, value: str) -> str:
        validate_password(value)
        return value

    def validate(self, attrs):
        attrs = super().validate(attrs)

        try:
            account_id = force_str(urlsafe_base64_decode(attrs["uid"]))
            self.account = Account.objects.get(pk=account_id)
        except (
            TypeError,
            ValueError,
            OverflowError,
            Account.DoesNotExist,
        ):
            raise serializers.ValidationError(
                _("Invalid password reset token.")
            ) from None

        if not default_token_generator.check_token(self.account, attrs["token"]):
            raise serializers.ValidationError(_("Invalid password reset token."))

        return attrs

    def save(self) -> Account:
        self.account.set_password(self.validated_data["password"])
        self.account.save(update_fields=["password"])
        return self.account
