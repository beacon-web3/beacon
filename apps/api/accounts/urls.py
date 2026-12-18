from django.urls import path

from accounts.google_social_views import (
    GoogleSocialAuthCallbackView,
    GoogleSocialAuthStartView,
    SocialProviderListView,
)
from accounts.views import (
    EmailVerificationConfirmView,
    EmailVerificationRequestView,
    LoginView,
    LogoutView,
    MeView,
    PasswordResetConfirmView,
    PasswordResetRequestView,
    SignupView,
    WalletChallengeView,
    WalletVerifyView,
)

urlpatterns = [
    path("signup/", SignupView.as_view(), name="signup"),
    path("login/", LoginView.as_view(), name="login"),
    path("logout/", LogoutView.as_view(), name="logout"),
    path("me/", MeView.as_view(), name="me"),
    path(
        "social/providers/",
        SocialProviderListView.as_view(),
        name="social-providers",
    ),
    path(
        "social/google/start/",
        GoogleSocialAuthStartView.as_view(),
        name="social-google-start",
    ),
    path(
        "social/google/callback/",
        GoogleSocialAuthCallbackView.as_view(),
        name="social-google-callback",
    ),
    path(
        "email-verification/request/",
        EmailVerificationRequestView.as_view(),
        name="email-verification-request",
    ),
    path(
        "email-verification/confirm/",
        EmailVerificationConfirmView.as_view(),
        name="email-verification-confirm",
    ),
    path("password-reset/", PasswordResetRequestView.as_view(), name="password-reset"),
    path(
        "password-reset/confirm/",
        PasswordResetConfirmView.as_view(),
        name="password-reset-confirm",
    ),
    path(
        "wallet/challenge/",
        WalletChallengeView.as_view(),
        name="wallet-challenge",
    ),
    path(
        "wallet/verify/",
        WalletVerifyView.as_view(),
        name="wallet-verify",
    ),
]
