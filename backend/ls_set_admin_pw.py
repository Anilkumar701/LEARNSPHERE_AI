"""Set Anilkumar's permanent Cognito password (run this yourself).

The password is typed at a hidden prompt, so it never appears in a command, a
log, or a file. The script then confirms the account can actually sign in.

Run from the backend directory:

    .\\.venv\\Scripts\\python.exe ls_set_admin_pw.py
"""

import getpass

import boto3
from botocore.exceptions import ClientError

from config import settings
from database import SessionLocal
from models import User

REGION = "ap-south-1"
POOL = "ap-south-1_3ECsnHKnw"
EMAIL = "akum7057@gmail.com"

cog = boto3.client("cognito-idp", region_name=REGION)

pw = getpass.getpass(f"New password for {EMAIL}: ")

cog.admin_set_user_password(UserPoolId=POOL, Username=EMAIL, Password=pw, Permanent=True)
print("cognito: permanent password set")

try:
    cog.admin_add_user_to_group(UserPoolId=POOL, Username=EMAIL, GroupName="Admins")
    print("cognito: Admins group ensured")
except ClientError as exc:
    print("cognito: group note", exc.response["Error"]["Code"])

info = cog.admin_get_user(UserPoolId=POOL, Username=EMAIL)
print("cognito: status", info["UserStatus"])

# Verify the credentials actually sign in (password stays in memory only).
try:
    auth = cog.initiate_auth(
        ClientId=settings.cognito_client_id,
        AuthFlow="USER_PASSWORD_AUTH",
        AuthParameters={"USERNAME": EMAIL, "PASSWORD": pw},
    )
    ok = bool((auth.get("AuthenticationResult") or {}).get("IdToken"))
    print("sign-in check:", "OK (token issued)" if ok else f"challenge {auth.get('ChallengeName')}")
except ClientError as exc:
    print("sign-in check: FAILED", exc.response["Error"]["Code"], str(exc.response["Error"]["Message"])[:120])

db = SessionLocal()
row = db.query(User).filter(User.email == EMAIL).first()
row.full_name = "Anilkumar"
row.role = "admin"
row.requested_role = "admin"
row.status = "active"
row.email_verified = True
row.is_active = True
db.commit()
db.refresh(row)
print(f"local: profile id={row.id} role={row.role} status={row.status}")
db.close()

print("done - sign in at the app with akum7057@gmail.com and this password.")
