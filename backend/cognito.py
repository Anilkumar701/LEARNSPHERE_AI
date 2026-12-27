"""AWS Cognito operations for the backend "cognito" auth mode.

``boto3`` is imported lazily so the application still runs in the self-contained
"local" auth mode without any AWS SDK installed. Every function here maps to a
real Cognito API call — there is no simulation or dummy fallback.
"""

from __future__ import annotations

from typing import Any

from config import settings

# Cognito User Group names <-> internal role names.
ROLE_TO_GROUP = {"student": "Students", "teacher": "Teachers", "admin": "Admins"}
GROUP_TO_ROLE = {"Students": "student", "Teachers": "teacher", "Admins": "admin"}


class CognitoError(RuntimeError):
    """Raised when a Cognito API call fails."""

    def __init__(self, message: str, code: str = "") -> None:
        super().__init__(message)
        self.code = code


def _wrap(exc: Exception) -> CognitoError:
    if isinstance(exc, ImportError):
        return CognitoError("boto3 is required for Cognito mode. Install it with `pip install boto3`.", "ImportError")
    response = getattr(exc, "response", None)
    if isinstance(response, dict):
        error = response.get("Error", {})
        return CognitoError(str(error.get("Message") or exc), str(error.get("Code") or ""))
    return CognitoError(str(exc))


def _invoke(method: str, **kwargs: Any) -> dict:
    try:
        import boto3  # local import keeps boto3 optional
    except ImportError as exc:  # pragma: no cover - only hit without the optional dep
        raise _wrap(exc) from exc
    try:
        client = boto3.client("cognito-idp", region_name=settings.cognito_region)
        return getattr(client, method)(**kwargs)
    except Exception as exc:  # botocore ClientError and friends
        raise _wrap(exc) from exc


# --- Public (client-facing) flows ------------------------------------------


def sign_up(
    email: str,
    password: str,
    full_name: str,
    role: str,
    institution_id: str | None,
    captcha_ticket: str,
) -> dict:
    attributes = [
        {"Name": "email", "Value": email},
        {"Name": "name", "Value": full_name},
        {"Name": "custom:requested_role", "Value": role},
    ]
    if institution_id:
        attributes.append({"Name": "custom:institution_id", "Value": institution_id})
    # ClientMetadata is forwarded to the Pre-Sign-Up Lambda, which re-checks the ticket.
    return _invoke(
        "sign_up",
        ClientId=settings.cognito_client_id,
        Username=email,
        Password=password,
        UserAttributes=attributes,
        ClientMetadata={
            "captcha_ticket": captcha_ticket or "",
            "requested_role": role,
            "institution_id": institution_id or "",
        },
    )


def confirm_sign_up(email: str, code: str) -> dict:
    return _invoke(
        "confirm_sign_up",
        ClientId=settings.cognito_client_id,
        Username=email,
        ConfirmationCode=code,
    )


def resend_confirmation_code(email: str) -> dict:
    return _invoke("resend_confirmation_code", ClientId=settings.cognito_client_id, Username=email)


def initiate_auth(email: str, password: str) -> dict:
    return _invoke(
        "initiate_auth",
        ClientId=settings.cognito_client_id,
        AuthFlow="USER_PASSWORD_AUTH",
        AuthParameters={"USERNAME": email, "PASSWORD": password},
    )


def forgot_password(email: str) -> dict:
    return _invoke("forgot_password", ClientId=settings.cognito_client_id, Username=email)


def confirm_forgot_password(email: str, code: str, new_password: str) -> dict:
    return _invoke(
        "confirm_forgot_password",
        ClientId=settings.cognito_client_id,
        Username=email,
        ConfirmationCode=code,
        Password=new_password,
    )


# --- Admin operations ------------------------------------------------------


def _username_candidates(user: Any) -> list[str]:
    """Cognito accepts the stored ``sub`` or, for email-as-username pools, the email."""
    candidates: list[str] = []
    for value in (getattr(user, "cognito_sub", None), getattr(user, "email", None)):
        if value and value not in candidates:
            candidates.append(value)
    return candidates


def add_user_to_group(user: Any, group: str) -> None:
    last: CognitoError | None = None
    for username in _username_candidates(user):
        try:
            _invoke(
                "admin_add_user_to_group",
                UserPoolId=settings.cognito_user_pool_id,
                Username=username,
                GroupName=group,
            )
            return
        except CognitoError as exc:
            last = exc
            if exc.code != "UserNotFoundException":
                raise
    raise last or CognitoError("No Cognito username available for this user")


def set_user_enabled(user: Any, enabled: bool) -> None:
    method = "admin_enable_user" if enabled else "admin_disable_user"
    last: CognitoError | None = None
    for username in _username_candidates(user):
        try:
            _invoke(method, UserPoolId=settings.cognito_user_pool_id, Username=username)
            return
        except CognitoError as exc:
            last = exc
            if exc.code != "UserNotFoundException":
                raise
    raise last or CognitoError("No Cognito username available for this user")
