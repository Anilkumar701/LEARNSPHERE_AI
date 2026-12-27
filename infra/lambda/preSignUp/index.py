"""Cognito Pre-Sign-Up Lambda: server-side CAPTCHA gate + attribute validation.

This trigger runs *before* Cognito creates an account. It re-verifies the
HMAC-signed CAPTCHA ticket that the API issued after a successful Cloudflare
Turnstile challenge, so a caller cannot bypass the CAPTCHA by hitting the
Cognito API directly. It also validates the requested role and the
Institutional / Employee ID requirement.

The ticket format is defined in ``backend/captcha.py`` and must match exactly:

    base64url(payload_json).hex_hmac_sha256(body)
    payload_json = {"t": issued_at, "x": expires_at, "n": nonce}

Environment variables
---------------------
CAPTCHA_SECRET              Shared HMAC secret (must equal the API's value).
CAPTCHA_REQUIRED            "true"/"false" — when false the ticket check is skipped.
ALLOWED_ROLES               Comma-separated roles, default "student,teacher,admin".
PRIVILEGED_ROLES            Comma-separated roles that need an institution id,
                            default "teacher,admin".

The handler never mutates ``response``; it leaves auto-confirm OFF so Cognito
still emails and verifies the 6-digit OTP.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import time
from typing import Any

DEFAULT_ALLOWED_ROLES = ("student", "teacher", "admin")
DEFAULT_PRIVILEGED_ROLES = ("teacher", "admin")


class CaptchaError(Exception):
    """Raised to reject the sign-up (Cognito returns a generic failure)."""


def _env_flag(name: str, default: bool) -> bool:
    raw = os.environ.get(name)
    if raw is None or raw == "":
        return default
    return raw.strip().lower() in {"1", "true", "yes", "on"}


def _env_list(name: str, default: tuple[str, ...]) -> tuple[str, ...]:
    raw = os.environ.get(name, "").strip()
    if not raw:
        return default
    return tuple(item.strip().lower() for item in raw.split(",") if item.strip())


def _sign(secret: str, body: str) -> str:
    return hmac.new(secret.encode("utf-8"), body.encode("utf-8"), hashlib.sha256).hexdigest()


def verify_ticket(ticket: str, secret: str) -> bool:
    """Validate the ticket signature and expiry. Mirrors ``captcha.verify_ticket``."""
    if not ticket or "." not in ticket:
        return False
    body, _, signature = ticket.partition(".")
    if not hmac.compare_digest(signature, _sign(secret, body)):
        return False
    try:
        padded = body + "=" * (-len(body) % 4)
        data = json.loads(base64.urlsafe_b64decode(padded))
    except (ValueError, json.JSONDecodeError):
        return False
    return int(data.get("x", 0)) >= time.time()


def _request(event: dict[str, Any]) -> dict[str, Any]:
    return event.get("request") or {}


def handler(event: dict[str, Any], _context: Any) -> dict[str, Any]:
    request = _request(event)
    attributes = {str(k): v for k, v in (request.get("userAttributes") or {}).items()}
    metadata = request.get("clientMetadata") or {}

    requested_role = str(
        attributes.get("custom:requested_role") or metadata.get("requested_role") or "student"
    ).strip().lower()

    allowed = _env_list("ALLOWED_ROLES", DEFAULT_ALLOWED_ROLES)
    if requested_role not in allowed:
        raise CaptchaError(f"Role '{requested_role}' is not allowed.")

    privileged = _env_list("PRIVILEGED_ROLES", DEFAULT_PRIVILEGED_ROLES)
    institution_id = str(
        attributes.get("custom:institution_id") or metadata.get("institution_id") or ""
    ).strip()
    if requested_role in privileged and not institution_id:
        raise CaptchaError("An Institutional / Employee ID is required for Teacher and Admin accounts.")

    # Only the self-service sign-up path is CAPTCHA-protected.
    if event.get("triggerSource") == "PreSignUp_SignUp" and _env_flag("CAPTCHA_REQUIRED", True):
        secret = os.environ.get("CAPTCHA_SECRET", "")
        if not secret:
            raise CaptchaError("CAPTCHA_SECRET is not configured on the Pre-Sign-Up Lambda.")
        ticket = str(metadata.get("captcha_ticket") or attributes.get("custom:captcha_ticket") or "")
        if not verify_ticket(ticket, secret):
            raise CaptchaError("CAPTCHA verification failed. Please solve the challenge and try again.")

    return event
