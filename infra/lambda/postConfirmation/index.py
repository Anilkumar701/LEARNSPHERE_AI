"""Cognito Post-Confirmation Lambda: strict role verification + profile sync.

Runs after a user confirms their account (email OTP verified). It implements the
core RBAC rule from the spec:

* ``custom:requested_role == "student"`` -> add the user to the ``Students``
  Cognito group and let the API mark the profile ``active``.
* ``custom:requested_role`` is ``"teacher"`` or ``"admin"`` -> the user is NOT
  added to any privileged group here; the API marks the profile
  ``pending_approval`` until an administrator approves it from the Role
  Approval Queue (which calls ``AdminAddUserToGroup``).

The profile row itself lives in the FastAPI/PostgreSQL store, so this Lambda
upserts it by calling ``POST {SYNC_URL}/api/auth/sync`` with the shared
``INTERNAL_SYNC_SECRET`` (the endpoint derives the status from the role).

Environment variables
---------------------
SYNC_URL               Base URL of the LearnSphere API, e.g. https://api.example.com
INTERNAL_SYNC_SECRET   Shared secret sent in the X-Internal-Secret header.
GROUP_STUDENTS         Students group name (default "Students").
PRIVILEGED_ROLES       Roles that require admin approval, default "teacher,admin".
SYNC_TIMEOUT_SECONDS   HTTP timeout for the profile sync (default 8).

Only the standard library and the Lambda-provided ``boto3`` are used, so no
build step or dependency layer is required.
"""

from __future__ import annotations

import json
import logging
import os
import urllib.error
import urllib.request
from typing import Any

import boto3
from botocore.exceptions import ClientError

logger = logging.getLogger()
logger.setLevel(logging.INFO)

DEFAULT_PRIVILEGED_ROLES = ("teacher", "admin")


def _env_list(name: str, default: tuple[str, ...]) -> tuple[str, ...]:
    raw = os.environ.get(name, "").strip()
    if not raw:
        return default
    return tuple(item.strip().lower() for item in raw.split(",") if item.strip())


def _attributes(event: dict[str, Any]) -> dict[str, str]:
    return {str(k): str(v) for k, v in ((event.get("request") or {}).get("userAttributes") or {}).items()}


def _add_to_group(user_pool_id: str, username: str, group: str) -> None:
    client = boto3.client("cognito-idp", region_name=os.environ.get("AWS_REGION"))
    try:
        client.admin_add_user_to_group(UserPoolId=user_pool_id, Username=username, GroupName=group)
        logger.info("Added %s to group %s", username, group)
    except ClientError as exc:
        code = exc.response.get("Error", {}).get("Code", "")
        # Idempotent: a re-run must not fail the confirmation.
        if code == "ResourceNotFoundException":
            logger.warning("Group %s does not exist in pool %s", group, user_pool_id)
            return
        raise


def _sync_profile(payload: dict[str, Any]) -> None:
    base = os.environ.get("SYNC_URL", "").rstrip("/")
    secret = os.environ.get("INTERNAL_SYNC_SECRET", "")
    if not base:
        logger.warning("SYNC_URL is not set; skipping profile sync.")
        return
    url = f"{base}/api/auth/sync"
    data = json.dumps(payload).encode("utf-8")
    request = urllib.request.Request(
        url,
        data=data,
        method="POST",
        headers={
            "Content-Type": "application/json",
            "X-Internal-Secret": secret,
        },
    )
    timeout = float(os.environ.get("SYNC_TIMEOUT_SECONDS", "8"))
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            logger.info("Profile sync for %s -> HTTP %s", payload.get("email"), response.status)
    except urllib.error.HTTPError as exc:
        logger.error("Profile sync failed (HTTP %s): %s", exc.code, exc.read().decode("utf-8", "replace"))
        raise
    except urllib.error.URLError as exc:
        logger.error("Profile sync unreachable: %s", exc)
        raise


def handler(event: dict[str, Any], _context: Any) -> dict[str, Any]:
    trigger = event.get("triggerSource", "")
    if trigger not in {"PostConfirmation_ConfirmSignUp", "PostConfirmation_ConfirmForgotPassword"}:
        return event

    attributes = _attributes(event)
    user_pool_id = event.get("userPoolId") or os.environ.get("USER_POOL_ID", "")
    username = event.get("userName", "")
    requested_role = (attributes.get("custom:requested_role") or "student").strip().lower()

    privileged = _env_list("PRIVILEGED_ROLES", DEFAULT_PRIVILEGED_ROLES)
    students_group = os.environ.get("GROUP_STUDENTS", "Students")

    # Students are auto-provisioned; privileged roles wait for an admin.
    if requested_role not in privileged:
        if user_pool_id and username:
            _add_to_group(user_pool_id, username, students_group)

    _sync_profile(
        {
            "sub": attributes.get("sub", ""),
            "email": attributes.get("email", ""),
            "full_name": attributes.get("name", ""),
            "requested_role": requested_role,
            "institution_id": attributes.get("custom:institution_id") or None,
            "email_verified": attributes.get("email_verified", "true").lower() == "true",
        }
    )

    return event
