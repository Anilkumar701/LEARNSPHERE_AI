"""Cloudflare Turnstile verification plus short-lived, HMAC-signed CAPTCHA tickets.

The browser solves a Turnstile challenge and receives a one-time token. That token
is exchanged here (server-side) for a signed *ticket*. Only a valid ticket is
allowed to trigger sign-up, sign-in, or password reset, so the challenge cannot be
bypassed by calling the API directly.

The same signing scheme is reused by the Cognito Pre-Sign-Up Lambda (see
``infra/lambda/preSignUp``), which verifies the ticket against the shared
``CAPTCHA_SECRET`` before letting Cognito create the account.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import secrets
import time

import httpx

from config import settings


class CaptchaError(Exception):
    """Raised when a CAPTCHA token or ticket cannot be verified."""


def _sign(body: str) -> str:
    return hmac.new(settings.captcha_secret.encode("utf-8"), body.encode("utf-8"), hashlib.sha256).hexdigest()


def issue_ticket(ttl: int | None = None) -> str:
    """Create a signed, self-expiring ticket: ``base64(payload).hmac``."""
    lifetime = ttl or settings.captcha_ticket_ttl_seconds
    payload = {"t": int(time.time()), "x": int(time.time()) + lifetime, "n": secrets.token_hex(8)}
    body = base64.urlsafe_b64encode(json.dumps(payload, separators=(",", ":")).encode("utf-8")).decode("ascii").rstrip("=")
    return f"{body}.{_sign(body)}"


def verify_ticket(ticket: str) -> bool:
    """Validate a ticket's signature and expiry (no network, no state)."""
    if not ticket or "." not in ticket:
        return False
    body, _, signature = ticket.partition(".")
    if not hmac.compare_digest(signature, _sign(body)):
        return False
    try:
        padded = body + "=" * (-len(body) % 4)
        data = json.loads(base64.urlsafe_b64decode(padded))
    except (ValueError, json.JSONDecodeError):
        return False
    return int(data.get("x", 0)) >= time.time()


async def verify_turnstile(token: str, remote_ip: str | None = None) -> bool:
    """Ask Cloudflare whether a Turnstile token is valid.

    When CAPTCHA is disabled (``captcha_required = false``) every token passes so
    the flow still works fully offline during development.
    """
    if not settings.captcha_required:
        return True
    if not token:
        return False
    data = {"secret": settings.turnstile_secret_key, "response": token}
    if remote_ip:
        data["remoteip"] = remote_ip
    try:
        async with httpx.AsyncClient(timeout=8) as client:
            response = await client.post(settings.turnstile_verify_url, data=data)
            response.raise_for_status()
            return bool(response.json().get("success"))
    except (httpx.HTTPError, ValueError):
        return False


async def issue_verified_ticket(token: str, remote_ip: str | None = None) -> str:
    """Verify a Turnstile token and, if valid, return a fresh signed ticket."""
    if not await verify_turnstile(token, remote_ip):
        raise CaptchaError("CAPTCHA verification failed. Please try again.")
    return issue_ticket()


def require_ticket(ticket: str) -> None:
    """Raise :class:`CaptchaError` unless ``ticket`` is a valid, unexpired ticket."""
    if not settings.captcha_required:
        return
    if not verify_ticket(ticket):
        raise CaptchaError("Your security check expired. Please solve the CAPTCHA again.")
